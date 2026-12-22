import { createInterface } from "node:readline";
import { ScriptedBrain } from "./brain/scripted.ts";
import { CallSession } from "./session.ts";

// A typed phone call. Uses no Twilio or AI credit.
const brain = new ScriptedBrain();
let ended = false;
const session = new CallSession(brain, (message) => {
  if (message.type === "text") console.log(`Agent: ${message.token}`);
  else ended = true;
});
console.log(`Agent: ${brain.greeting}`);
const input = createInterface({ input: process.stdin, output: process.stdout, prompt: "You: " });
input.prompt();
for await (const line of input) {
  await session.handle({ type: "prompt", voicePrompt: line, last: true });
  if (ended) break;
  input.prompt();
}
input.close();
