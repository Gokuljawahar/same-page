import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import twilio from "twilio";
import { WebSocket } from "ws";
import type { Brain, Turn } from "../src/brain/brain.ts";
import { ConfirmBrain } from "../src/brain/confirm.ts";
import { NegotiatorRole } from "../src/brain/negotiator.ts";
import { ScriptedBrain } from "../src/brain/scripted.ts";
import type { Config } from "../src/config.ts";
import { checkDispute, Settlement, type Dispute } from "../src/domain/settlement.ts";
import { createApp, type OutgoingCalls } from "../src/server.ts";
import { CallSession } from "../src/session.ts";
import { settle, summary } from "../src/settle.ts";
import { placeCall, type CallsApi } from "../src/twilio/outgoing.ts";

const dispute: Dispute = { userName: "Asha", company: "Acme", charged: 900, target: 500, maxPay: 637, reason: "a router I never ordered" };
const say = (voicePrompt: string) => ({ type: "prompt", voicePrompt, last: true }) as const;
const config: Config = {
  authToken: "test-token", publicUrl: "https://example.test", port: 0, geminiModel: "unused",
  phoneNumber: "+14155550100", allowedNumbers: ["+14155550101"],
  maxCallSeconds: 60, maxTotalMinutes: 5, maxConcurrentCalls: 1,
};

test("the model is never told the user's limit", () => {
  const settlement = new Settlement(dispute);
  const role = new NegotiatorRole(settlement);
  const replies = [700, 637, 500].map((n) => settlement.checkOffer(n));
  assert.deepEqual(replies.map((r) => r.ok), [false, true, true]);
  assert.doesNotMatch(role.greeting + role.instructions() + replies[0]?.message + replies[2]?.message, /637/);
  assert.match(role.greeting, /an AI assistant/);
});

test("terms count only if the company heard them read back and they are within the limit", () => {
  const settlement = new Settlement(dispute);
  const role = new NegotiatorRole(settlement);
  const record = (agent: string, total: number) => {
    const history: Turn[] = [{ role: "agent", text: agent }, { role: "caller", text: "Yes" }];
    return role.run("record_terms", { total, reference: " R42 " }, history);
  };
  assert.equal(record("So Asha pays", 500)?.ok, false); // interrupted before the amount
  assert.equal(record("So Asha pays 1,500. Right?", 500)?.ok, false);
  assert.equal(record("So Asha pays 700. Right?", 700)?.ok, false);
  assert.equal(settlement.status, "no agreement");
  assert.equal(record("So Asha pays 500. Right?", 500)?.ok, true);
  assert.deepEqual(settlement.terms, { amount: 500, reference: "R42" });
  assert.equal(settlement.status, "waiting for the user");
});

test("the user's answer must be clear", async () => {
  const settlement = new Settlement(dispute);
  settlement.companyConfirms(500, undefined, "500");
  const session = new CallSession(new ConfirmBrain(settlement), () => {});
  for (const unclear of ["hmm", "yes, no, wait"]) await session.handle(say(unclear));
  assert.equal(settlement.status, "waiting for the user");
  await session.handle(say("Yes"));
  assert.equal(settlement.status, "both confirmed");

  const other = new Settlement(dispute);
  other.companyConfirms(500, undefined, "500");
  await new CallSession(new ConfirmBrain(other), () => {}).handle(say("No"));
  assert.equal(other.status, "declined by the user");
});

test("the user is called only if the company agreed", async () => {
  const called: string[] = [];
  const brain: Brain = { greeting: "", reply: async () => ({}) };
  const settlement = await settle(dispute, () => brain, async (who) => void called.push(who));
  assert.deepEqual(called, ["company"]);
  assert.match(summary(settlement), /Status: no agreement/);
});

test("impossible disputes are refused", () => {
  assert.equal(checkDispute(dispute), undefined);
  assert.ok(checkDispute({ ...dispute, maxPay: 1000 }));
  assert.ok(checkDispute({ ...dispute, target: NaN }));
  assert.ok(checkDispute({ ...dispute, reason: " " }));
});

test("only approved numbers can be called", async () => {
  const calls: CallsApi = { create: () => assert.fail("must not call"), status: async () => "completed" };
  const brain = new ScriptedBrain();
  await assert.rejects(placeCall("+14155550199", brain, config, new Map(), calls), /ALLOWED_NUMBERS/);
  await assert.rejects(placeCall("4155550101", brain, config, new Map(), calls), /must look like/);
});

test("an outgoing call plays its introduction in full and its link works once", async () => {
  const outgoing: OutgoingCalls = new Map();
  const app = createApp(config, () => new ScriptedBrain(), outgoing).listen(0, "127.0.0.1");
  await once(app, "listening");
  const host = `127.0.0.1:${(app.address() as AddressInfo).port}`;
  const sign = (url: string) => twilio.getExpectedTwilioSignature("test-token", url, {});
  let status = "in-progress";
  let path = "";
  const calls: CallsApi = {
    create: async (options) => {
      assert.equal(options.timeLimit, 60);
      path = new URL(options.url).pathname;
      return { sid: "CA1" };
    },
    status: async () => status,
  };
  const settlement = new Settlement(dispute);
  settlement.companyConfirms(500, "R42", "500");
  const done = placeCall("+14155550101", new ConfirmBrain(settlement), config, outgoing, calls, 5);

  const post = (signature: string) =>
    fetch(`http://${host}${path}`, { method: "POST", headers: { "x-twilio-signature": signature } });
  assert.equal((await post("wrong")).status, 403);
  const twiml = await (await post(sign(`https://example.test${path}`))).text();
  assert.match(twiml, /welcomeGreetingInterruptible="none"/);
  assert.match(twiml, /pay 500 instead of 900/);

  const relay = path.replace("voice", "relay");
  const connect = () =>
    new WebSocket(`ws://${host}${relay}`, { headers: { "x-twilio-signature": sign(`wss://example.test${relay}`) } });
  const ws = connect();
  await once(ws, "open");
  ws.send(JSON.stringify(say("yes")));
  await once(ws, "message");
  ws.close();
  await once(ws, "close");
  assert.equal(settlement.status, "both confirmed");

  const [error] = await once(connect(), "error");
  assert.match(error.message, /404/);
  status = "completed";
  assert.equal(await done, "completed");
  assert.equal(outgoing.size, 0);
  app.close();
});
