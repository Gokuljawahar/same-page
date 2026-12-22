import { createInterface } from "node:readline";
import type { Brain } from "./brain/brain.ts";
import { geminiBrains } from "./brain/gemini.ts";
import { ScriptedBrain } from "./brain/scripted.ts";
import { DEFAULT_GEMINI_MODEL } from "./config.ts";
import { CallSession } from "./session.ts";

// A typed phone call. Never uses Twilio credit; uses Gemini only with --ai.
function chooseBrain(): Brain {
  if (!process.argv.includes("--ai")) return new ScriptedBrain();
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.error("GEMINI_API_KEY is empty. Add it to .env, or use: npm run simulate");
    process.exit(1);
  }
  return geminiBrains(key, process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL, (name, { ok, message }) =>
    console.log(`\n  [${name}: ${ok ? "ok" : "rejected"}. ${message}]`),
  )();
}

const brain = chooseBrain();
let ended = false;
let speaking = false;
let askedAt = 0;
const session = new CallSession(brain, (message) => {
  if (message.type === "end") {
    ended = true;
    return;
  }
  if (!speaking) process.stdout.write(`Agent (${Date.now() - askedAt} ms): `);
  speaking = !message.last;
  process.stdout.write(message.token + (message.last ? "\n" : ""));
});
console.log(`Agent: ${brain.greeting}`);
const input = createInterface({ input: process.stdin, output: process.stdout, prompt: "You: " });
let closed = false;
input.on("close", () => (closed = true));
input.prompt();
for await (const line of input) {
  askedAt = Date.now();
  await session.handle({ type: "prompt", voicePrompt: line, last: true });
  if (ended) break;
  // Piped input can finish while a reply is still being written.
  if (!closed) input.prompt();
}
input.close();
