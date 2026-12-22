import { geminiBrains } from "./brain/gemini.ts";
import { ScriptedBrain } from "./brain/scripted.ts";
import { loadConfig } from "./config.ts";
import { createApp } from "./server.ts";

const config = loadConfig(process.env);
const newBrain = config.geminiApiKey
  ? geminiBrains(config.geminiApiKey, config.geminiModel)
  : () => new ScriptedBrain();
createApp(config, newBrain).listen(config.port, () => {
  const brain = config.geminiApiKey ? config.geminiModel : "the scripted brain";
  console.log(`Same Page is listening on port ${config.port}, using ${brain}`);
});
