import { compilePack } from "/tmp/claude-0/tools/node_modules/@foundryvtt/foundryvtt-cli/index.mjs";
import fs from "fs"; import path from "path";
const here = path.dirname(new URL(import.meta.url).pathname);
const src = path.join(here, "src"); const out = path.join(here, "..", "packs");
fs.rmSync(out, { recursive: true, force: true });
for (const name of fs.readdirSync(src)) {
  await compilePack(path.join(src, name), path.join(out, name), { log: false });
  console.log("compiled", name);
}
