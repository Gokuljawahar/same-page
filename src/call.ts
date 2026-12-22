import twilio from "twilio";
import type { Brain } from "./brain/brain.ts";
import { geminiBrains } from "./brain/gemini.ts";
import { ScriptedBrain } from "./brain/scripted.ts";
import { loadConfig } from "./config.ts";
import { checkDispute } from "./domain/settlement.ts";
import { createApp, type OutgoingCalls } from "./server.ts";
import { settle, summary } from "./settle.ts";
import { askDispute, openTerminal } from "./terminal.ts";
import { placeCall } from "./twilio/outgoing.ts";

// Places REAL calls, which use Twilio credit. Each one needs a typed "call".
const config = loadConfig(process.env);
if (!config.accountSid || !config.phoneNumber || !config.geminiApiKey) {
  throw new Error("TWILIO_ACCOUNT_SID, TWILIO_PHONE_NUMBER and GEMINI_API_KEY are needed to place calls");
}
/** Shows the call as it happens: what was heard, what was said, and the delay before speaking. */
function transcribed(brain: Brain): Brain {
  console.log(`Agent: ${brain.greeting}`);
  return {
    greeting: brain.greeting,
    reply: async (history, signal, say) => {
      const askedAt = Date.now();
      let first = 0;
      let text = "";
      console.log(`Heard: ${history.at(-1)?.text}`);
      try {
        return await brain.reply(history, signal, (piece) => {
          first ||= Date.now() - askedAt;
          text += piece;
          say(piece);
        });
      } finally {
        console.log(`Agent (${first} ms${signal.aborted ? ", interrupted" : ""}): ${text}`);
      }
    },
  };
}

const { calls } = twilio(config.accountSid, config.authToken);
const outgoing: OutgoingCalls = new Map();
const server = createApp(config, () => new ScriptedBrain(), outgoing).listen(config.port);
const { ask, close } = openTerminal();

try {
  const dispute = await askDispute(ask);
  const problem = checkDispute(dispute);
  if (problem) throw new Error(problem);
  const numbers = {
    company: (await ask("Number to call as the company: "))?.trim() ?? "",
    user: (await ask("Your own number, to confirm afterwards: "))?.trim() ?? "",
  };
  const think = geminiBrains(config.geminiApiKey, config.geminiModel, (name, { ok, message }) =>
    console.log(`  [${name}: ${ok ? "ok" : "rejected"}. ${message}]`),
  );
  const settlement = await settle(dispute, think, async (who, brain) => {
    const answer = await ask(`\nReal call to ${numbers[who]}, up to ${config.maxCallSeconds} seconds. Type "call" to place it: `);
    if (answer?.trim() !== "call") {
      console.log("Not called.");
      return;
    }
    const status = await placeCall(numbers[who], transcribed(brain), config, outgoing, {
      create: (options) => calls.create(options),
      status: async (sid) => (await calls(sid).fetch()).status,
    });
    console.log(`Call ended: ${status}`);
  });
  console.log(`\n${summary(settlement)}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  close();
  server.close();
}
