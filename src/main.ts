import { ScriptedBrain } from "./brain/scripted.ts";
import { loadConfig } from "./config.ts";
import { createApp } from "./server.ts";

const config = loadConfig(process.env);
createApp(config, () => new ScriptedBrain()).listen(config.port, () => {
  console.log(`Same Page is listening on port ${config.port}`);
});
