/**
 * Build the "ME5e Scenes" compendium: one scene for each part of the Mission Computer (menu, Squad, Ship, Galaxy Map).
 * Usage: node tools/build-scenes.mjs <data repo (unused)> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , , MODULES_DIR] = process.argv;
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const PACK = "scenes";
const VERSION_SUFFIX = "-0.26";
const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});

const folderId = id("scene-folder.mission-computer");
const folder = {
  _id: folderId, name: "Mission Computer", type: "Scene", folder: null, sorting: "m", sort: 0, color: "#1f4f86",
  description: "", flags: {}, _stats: stats(), _key: `!folders!${folderId}`
};

/** One scene per part of the Mission Computer. Each shows that part beneath the normal interface. */
const PARTS = [
  { key: "landing-page", name: "Landing Page", navName: "Mission Computer", mode: "menu" },
  { key: "squad", name: "Squad", navName: "Squad", mode: "character" },
  { key: "ship", name: "Ship", navName: "Ship", mode: "ship" },
  { key: "galaxy-map", name: "Galaxy Map", navName: "Galaxy Map", mode: "galaxy" }
];

const scenes = PARTS.map((part, i) => {
  const _id = id(`scene.${part.key}`);
  return {
    _id, name: part.name, navName: part.navName, active: false, navigation: true, navOrder: i,
    width: 1920, height: 1080, padding: 0, backgroundColor: "#050c18",
    background: { src: null },
    grid: { type: 0, size: 100 },
    tokenVision: false, fog: { exploration: false },
    environment: { darknessLevel: 0, globalLight: { enabled: false } },
    initial: { x: 960, y: 540, scale: 1 },
    drawings: [], tokens: [], lights: [], notes: [], sounds: [], regions: [], templates: [], tiles: [], walls: [],
    journal: null, playlist: null, folder: folderId, sort: i * 100,
    flags: { [MODULE_ID]: { missionComputer: part.mode } },
    // Players need to be able to view these scenes to move between the parts.
    ownership: { default: 2 }, _stats: stats(), _key: `!scenes!${_id}`
  };
});

const src = path.join(ROOT, "packs/_source", PACK);
const out = path.join(ROOT, "packs/official", `${PACK}${VERSION_SUFFIX}`);
fs.rmSync(src, { recursive: true, force: true });
fs.mkdirSync(src, { recursive: true });
fs.writeFileSync(path.join(src, `folder-mission-computer-${folderId}.json`), `${JSON.stringify(folder, null, 2)}\n`);
PARTS.forEach((part, i) => fs.writeFileSync(path.join(src, `scene-${part.key}-${scenes[i]._id}.json`), `${JSON.stringify(scenes[i], null, 2)}\n`));
fs.rmSync(out, { recursive: true, force: true });
await compilePack(src, out, { log: false });
console.log(`scenes: ${scenes.length}`);
