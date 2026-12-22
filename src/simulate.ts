import type { Brain } from "./brain/brain.ts";
import { geminiBrains } from "./brain/gemini.ts";
import { PracticeRole } from "./brain/practice.ts";
import { ScriptedBrain } from "./brain/scripted.ts";
import { DEFAULT_GEMINI_MODEL } from "./config.ts";
import { checkDispute } from "./domain/settlement.ts";
import { CallSession } from "./session.ts";
import { settle, summary } from "./settle.ts";
import { askDispute, openTerminal } from "./terminal.ts";

// Typed phone calls. Never uses Twilio credit; uses Gemini only with --ai or --call.
const { ask, close } = openTerminal();

function gemini() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    console.error("GEMINI_API_KEY is empty. Add it to .env, or use: npm run simulate");
    process.exit(1);
  }
  return geminiBrains(key, process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL, (name, { ok, message }) =>
    console.log(`\n  [${name}: ${ok ? "ok" : "rejected"}. ${message}]`),
  );
}

async function talk(brain: Brain, you: string): Promise<void> {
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
  while (!ended) {
    const line = await ask(`${you}: `);
    if (line === undefined) break;
    askedAt = Date.now();
    await session.handle({ type: "prompt", voicePrompt: line, last: true });
  }
}

if (process.argv.includes("--call")) {
  const think = gemini();
  const dispute = await askDispute(ask);
  const problem = checkDispute(dispute);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  } else {
    const settlement = await settle(dispute, think, async (who, brain) => {
      console.log(who === "company" ? "\n--- Call 1: you play the company ---" : "\n--- Call 2: you are yourself ---");
      await talk(brain, who === "company" ? "Company" : "You");
    });
    console.log(`\n${summary(settlement)}`);
  }
} else {
  await talk(process.argv.includes("--ai") ? gemini()(new PracticeRole()) : new ScriptedBrain(), "You");
}
close();
