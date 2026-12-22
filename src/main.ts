import { geminiBrains } from "./brain/gemini.ts";
import { PracticeRole } from "./brain/practice.ts";
import { ScriptedBrain } from "./brain/scripted.ts";
import { loadConfig } from "./config.ts";
import { createApp } from "./server.ts";

const config = loadConfig(process.env);
const gemini = config.geminiApiKey ? geminiBrains(config.geminiApiKey, config.geminiModel) : undefined;
const newBrain = () => (gemini ? gemini(new PracticeRole()) : new ScriptedBrain());
createApp(config, newBrain).listen(config.port, () => {
  const brain = config.geminiApiKey ? config.geminiModel : "the scripted brain";
  console.log(`Same Page is listening on port ${config.port}, using ${brain}`);
});
