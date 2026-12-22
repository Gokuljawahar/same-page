import assert from "node:assert/strict";
import { test } from "node:test";
import type { GenerateContentParameters, Part } from "@google/genai";
import { GeminiBrain, type Generate } from "../src/brain/gemini.ts";
import { PracticeRole } from "../src/brain/practice.ts";
import { CallSession } from "../src/session.ts";
import type { Outgoing } from "../src/twilio/messages.ts";

const say = (voicePrompt: string) => ({ type: "prompt", voicePrompt, last: true }) as const;
const spoken = (sent: Outgoing[]) => sent.map((m) => (m.type === "text" ? m.token : "")).join("");
const use = (name: string, args = {}): Part => ({ functionCall: { id: name, name, args }, thoughtSignature: "sig" });

/** Each round is one model response; each part arrives as its own chunk. */
function setup(...rounds: Part[][]) {
  const requests: GenerateContentParameters[] = [];
  const generate: Generate = async (params) => {
    requests.push(structuredClone({ ...params, config: { ...params.config, abortSignal: undefined } }));
    const parts = rounds.shift() ?? [];
    return (async function* () {
      for (const part of parts) yield { candidates: [{ content: { role: "model", parts: [part] } }] };
    })();
  };
  const role = new PracticeRole();
  const brain = new GeminiBrain(role, generate, "test-model");
  const sent: Outgoing[] = [];
  return { role, requests, sent, session: new CallSession(brain, (m) => sent.push(m)) };
}

test("speech is streamed in pieces, without the model's thoughts", async () => {
  const { sent, session, requests } = setup([{ text: "hmm", thought: true }, { text: "How much " }, { text: "was it?" }]);
  await session.handle(say("Acme"));
  assert.deepEqual(sent, [
    { type: "text", token: "How much ", last: false },
    { type: "text", token: "was it?", last: false },
    { type: "text", token: "", last: true },
  ]);
  assert.equal(session.history.at(-1)?.text, "How much was it?");
  const contents = requests[0]?.contents as { role: string }[];
  assert.deepEqual(contents.map((c) => c.role), ["user", "model", "user"]);
});

test("the model cannot record an agreement above the limit", async () => {
  const { role, sent, session, requests } = setup(
    [use("save_case", { company: "Acme", charged: 900, max_pay: 500 })],
    [use("record_agreement", { amount: 600 })],
    [{ text: "That is above your limit." }],
    [use("record_agreement", { amount: 450 })],
    [{ text: "Recorded. Goodbye." }, use("end_call")],
  );
  await session.handle(say("yes, six hundred is fine"));
  assert.equal(role.case.agreed, undefined);
  const last = JSON.stringify(requests[2]?.contents);
  assert.match(last, /above the caller's limit of 500/);
  assert.match(last, /"thoughtSignature":"sig"/);

  await session.handle(say("yes, 450"));
  assert.equal(role.case.agreed, 450);
  assert.match(String(requests[3]?.config?.systemInstruction), /Caller's limit: 500/);
  assert.match(spoken(sent), /Goodbye/);
  assert.deepEqual(sent.at(-1), { type: "end" });
});

test("asking to hang up before saying goodbye still ends the call", async () => {
  const { sent, session } = setup([use("end_call")], [{ text: "Goodbye!" }]);
  await session.handle(say("bye"));
  assert.match(spoken(sent), /Goodbye!/);
  assert.deepEqual(sent.at(-1), { type: "end" });
});

test("saying goodbye ends the call even if the model forgets to hang up", async () => {
  const { sent, session } = setup([{ text: "Good" }, { text: "bye, and good luck!" }]);
  await session.handle(say("thanks"));
  assert.deepEqual(sent.at(-1), { type: "end" });
});

test("an agreement sent together with a hang-up is still recorded", async () => {
  const { role, sent, session } = setup(
    [{ text: "Goodbye!" }, use("record_agreement", { amount: 450 }), use("end_call")],
    [{ text: " Take care." }],
  );
  role.case.open("Acme", 900, 500);
  await session.handle(say("yes, 450"));
  assert.equal(role.case.agreed, 450);
  assert.deepEqual(sent.at(-1), { type: "end" });
});

test("bad tool values are rejected and correcting the case clears the agreement", () => {
  const { role } = setup();
  assert.equal(role.case.agree(10).ok, false);
  assert.equal(role.case.open("Acme", "900", 500).ok, false);
  assert.equal(role.case.open("Acme", 500, 900).ok, false);
  assert.equal(role.case.open("Acme", 900, 500).ok, true);
  assert.equal(role.case.agree(500).ok, true);
  assert.equal(role.case.open("Acme", 900, 400).ok, true);
  assert.equal(role.case.agreed, undefined);
});

test("silence and endless tool calls end in an apology, not dead air", async () => {
  const silent = setup([]);
  await silent.session.handle(say("Acme"));
  assert.match(spoken(silent.sent), /say that again/);

  const loop = setup(...Array.from({ length: 9 }, () => [use("nope")]));
  await loop.session.handle(say("Acme"));
  assert.match(spoken(loop.sent), /say that again/);
  assert.equal(loop.requests.length, 4);
});

test("interrupting mid-reply stops speech and any tool use after it", async () => {
  const sent: Outgoing[] = [];
  let resume!: () => void;
  const paused = new Promise<void>((resolve) => (resume = resolve));
  const role = new PracticeRole();
  const slow = new GeminiBrain(role, async () => (async function* () {
    yield { candidates: [{ content: { parts: [{ text: "Let me save " }] } }] };
    await paused;
    yield { candidates: [{ content: { parts: [use("save_case", { company: "A", charged: 2, max_pay: 1 })] } }] };
  })(), "test-model");
  const live = new CallSession(slow, (m) => sent.push(m));
  const turn = live.handle(say("Acme"));
  while (sent.length === 0) await new Promise((r) => setImmediate(r));
  await live.handle({ type: "interrupt", utteranceUntilInterrupt: "Let me" });
  resume();
  await turn;
  assert.equal(live.history.at(-1)?.text, "Let me");
  assert.equal(role.case.mandate, undefined);
  assert.equal(sent.length, 1);
});
