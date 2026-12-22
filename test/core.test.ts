import assert from "node:assert/strict";
import { test } from "node:test";
import type { Brain } from "../src/brain/brain.ts";
import { ScriptedBrain } from "../src/brain/scripted.ts";
import { CallBudget } from "../src/budget.ts";
import { decide, parseAmount } from "../src/domain/mandate.ts";
import { CallSession } from "../src/session.ts";
import { parseIncoming, type Outgoing } from "../src/twilio/messages.ts";

const spoken = (sent: Outgoing[]) => sent.map((m) => (m.type === "text" ? m.token : "")).join("");
const say = (voicePrompt: string) => ({ type: "prompt", voicePrompt, last: true }) as const;

test("limits are enforced at the boundary", () => {
  const mandate = { company: "Acme", charged: 900, maxPay: 500 };
  assert.equal(decide(mandate, 500), "accept");
  assert.equal(decide(mandate, 500.01), "refuse");
  assert.equal(decide(mandate, NaN), "refuse");
  assert.equal(decide(mandate, -1), "refuse");
});

test("amounts are read from speech", () => {
  assert.equal(parseAmount("it was 1,200.50 rupees."), 1200.5);
  assert.equal(parseAmount("no idea"), undefined);
});

test("bad messages are ignored", () => {
  assert.equal(parseIncoming("{"), undefined);
  assert.equal(parseIncoming("null"), undefined);
  assert.equal(parseIncoming('{"type":"prompt"}'), undefined);
});

test("a whole practice call refuses an over-limit figure, then agrees and ends", async () => {
  const sent: Outgoing[] = [];
  const session = new CallSession(new ScriptedBrain(), (m) => sent.push(m));
  for (const line of ["Acme.", "900", "500", "600"]) await session.handle(say(line));
  assert.match(spoken(sent), /above the limit/);
  await session.handle(say("450"));
  await session.handle(say("that's not right"));
  assert.match(spoken(sent), /correct it/);
  await session.handle(say("400"));
  await session.handle(say("yes"));
  assert.match(spoken(sent), /settled on 400 instead of 900/);
  assert.deepEqual(sent.at(-1), { type: "end" });
});

test("interrupting drops the pending reply and keeps only what was heard", async () => {
  let release!: () => void;
  const brain: Brain = {
    greeting: "Hello there, friend",
    reply: async (_history, _signal, speak) => {
      await new Promise<void>((resolve) => (release = resolve));
      speak("too late");
      return {};
    },
  };
  const sent: Outgoing[] = [];
  const session = new CallSession(brain, (m) => sent.push(m));
  await session.handle({ type: "interrupt", utteranceUntilInterrupt: "Hello" });
  assert.equal(session.history[0]?.text, "Hello");
  const first = session.handle(say("one"));
  await session.handle({ type: "interrupt", utteranceUntilInterrupt: "" });
  release();
  await first;
  assert.deepEqual(sent, []);
});

test("the budget blocks extra calls and never overshoots", () => {
  const budget = new CallBudget({ maxCallSeconds: 60, maxTotalMinutes: 2, maxConcurrentCalls: 1 });
  const finish = budget.start();
  assert.equal(budget.canStart(), false);
  finish(61);
  finish(61);
  assert.equal(budget.canStart(), false);
  assert.throws(() => budget.start());
});
