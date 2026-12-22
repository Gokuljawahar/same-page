import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import twilio from "twilio";
import { WebSocket } from "ws";
import { ScriptedBrain } from "../src/brain/scripted.ts";
import { createApp } from "../src/server.ts";

const token = "test-token";
const app = createApp(
  { authToken: token, publicUrl: "https://example.test", port: 0, geminiModel: "unused", allowedNumbers: [], maxCallSeconds: 60, maxTotalMinutes: 5, maxConcurrentCalls: 1 },
  () => new ScriptedBrain(),
);
const sign = (url: string, params = {}) => twilio.getExpectedTwilioSignature(token, url, params);
let host = "";

before(async () => {
  app.listen(0, "127.0.0.1");
  await once(app, "listening");
  host = `127.0.0.1:${(app.address() as AddressInfo).port}`;
});
after(() => app.close());

const voice = (signature: string) =>
  fetch(`http://${host}/voice`, {
    method: "POST",
    headers: { "x-twilio-signature": signature },
    body: new URLSearchParams({ CallSid: "CA1" }),
  });

test("unsigned and wrongly signed requests are refused", async () => {
  assert.equal((await voice("wrong")).status, 403);
  const ws = new WebSocket(`ws://${host}/relay`);
  const [error] = await once(ws, "error");
  assert.match(error.message, /403/);
});

test("a signed call connects, talks, and holds the only slot", async () => {
  const signature = sign("https://example.test/voice", { CallSid: "CA1" });
  const twiml = await (await voice(signature)).text();
  assert.match(twiml, /<ConversationRelay url="wss:\/\/example\.test\/relay"/);

  const ws = new WebSocket(`ws://${host}/relay`, {
    headers: { "x-twilio-signature": sign("wss://example.test/relay") },
  });
  await once(ws, "open");
  assert.match(await (await voice(signature)).text(), /<Reject reason="busy"/);
  ws.send(JSON.stringify({ type: "setup", callSid: "CA1" }));
  ws.send(JSON.stringify({ type: "prompt", voicePrompt: "Acme", last: true }));
  const [data] = await once(ws, "message");
  assert.match(data.toString(), /How much did they charge/);
  ws.close();
  await once(ws, "close");
});
