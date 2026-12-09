import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-rules.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.14";
const DOCS = path.join(DATA_DIR, "docs", fs.readdirSync(path.join(DATA_DIR, "docs")).sort((a, b) =>
  a.localeCompare(b, undefined, { numeric: true })).at(-1), "en");
const load = name => JSON.parse(fs.readFileSync(path.join(DOCS, `${name}.json`), "utf8"));

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});
const SOURCE = { custom: "Mass Effect 5e (n7.world)", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2014", revision: 1 };
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

const SKILLS = {
  acrobatics: "acr", athletics: "ath", deception: "dec", electronics: "ele", engineering: "eng", history: "his",
  insight: "ins", intimidation: "itm", investigation: "inv", medicine: "med", perception: "prc", performance: "prf",
  persuasion: "per", science: "sci", "sleight-of-hand": "slt", stealth: "ste", survival: "sur", "vehicle-handling": "veh"
};
const WEAPONS = ["assaultRifle", "heavyPistol", "smg", "shotgun", "sniperRifle", "melee"];
const ARMOR = { light: "lgt", medium: "med", heavy: "hvy" };


const TOOL_INFO = {
  "armorsmiths-workbench": ["armorsmith", "art", "int"], "brewers-supplies": ["brewer", "art", "int"],
  "chemists-supplies": ["chemist", "art", "int"], "cooks-utensils": ["cook", "art", "wis"],
  "musical-instrument": ["instrument", "music", "cha"], "painters-supplies": ["painter", "art", "dex"],
  "tailors-tools": ["tailor", "art", "dex"], "tinkers-tools": ["tinker", "art", "int"],
  "weaponsmiths-workbench": ["weaponsmith", "art", "int"], "gaming-set": ["gaming", "game", "wis"],
  "disguise-kit": ["disg", "", "cha"], "hacking-tools": ["hacking", "", "int"], "medical-kit": ["medkit", "", "wis"],
  "thieves-tools": ["thief", "", "dex"], "starship-system-drive": ["shipDrive", "starship", "int"],
  "starship-system-ews": ["shipEws", "starship", "int"], "starship-system-helm": ["shipHelm", "starship", "dex"],
  "starship-system-navigation": ["shipNav", "starship", "int"], "starship-system-ssc": ["shipSsc", "starship", "int"],
  "starship-system-weapons": ["shipWeapons", "starship", "dex"]
};
const TOOL_CATEGORY = { artisan: "art", starship: "starship", vehicle: "vehicle", vehicles: "vehicle" };
function toolKey(slug) {
  if ( TOOL_CATEGORY[slug] ) return `tool:${TOOL_CATEGORY[slug]}:*`;
  const info = TOOL_INFO[slug];
  if ( !info ) return null;
  const [key, cat] = info;
  return cat ? `tool:${cat}:${key}` : `tool:${key}`;
}
const toolUuid = slug => `Compendium.${MODULE_ID}.tools.Item.${id(`tool.${slug}`)}`;


/* ---------- HTML cleanup ---------- */
function clean(html) {
  return String(html ?? "")
    .replace(/<me-distance\s+length="(\d+)"(\s+adj)?(\s+abbr)?\s*\/>/g, (_, n, adj, abbr) => adj ? `${n}-foot` : `${n} ${abbr ? "ft." : "feet"}`)
    .replace(/<me-condition\s+id="([^"]+)"[^>]*\/>/g, "$1")
    .replace(/<me-weight\s+amount="(\d+)"[^>]*\/>/g, "$1 lbs.")
    .replace(/<me-[a-z-]+[^>]*\/>/g, "")
    .replace(/<nuxt-link[^>]*>([\s\S]*?)<\/nuxt-link>/g, "$1")
    .replace(/<a href="\/[^"]*">([^<]*)<\/a>/g, "$1")
    .replace(/<div class="hr"><\/div>/g, "<hr>")
    .trim();
}

/* ---------- Advancement helpers ---------- */
function adv(owner, type, name, configuration, { level = 0, hint = "" } = {}) {
  const _id = id(`${owner}.adv.${type}.${name}`);
  const value = type === "Trait" ? { chosen: [] } : {};
  return [_id, { _id, type, name, hint, level, configuration, value, flags: {} }];
}
const trait = (owner, name, grants = [], choices = [], mode = "default") =>
  adv(owner, "Trait", name, { mode, allowReplacements: false, grants, choices });
function asi(owner, { fixed = {}, points = 0, locked = [] }) {
  return adv(owner, "AbilityScoreImprovement", "Ability Score Increase", {
    cap: Math.max(1, ...Object.values(fixed)), fixed: Object.fromEntries(ABILITIES.map(a => [a, fixed[a] ?? 0])),
    locked, points
  });
}

function effect(owner, name, changes) {
  const _id = id(`${owner}.effect.${name}`);
  return {
    _id, name, img: "icons/svg/upgrade.svg", type: "base", system: { changes }, disabled: false, transfer: true,
    duration: { value: null, units: "seconds", expiry: null, expired: false },
    description: "", origin: null, tint: "#ffffff", statuses: [], sort: 0, flags: {}, _stats: stats(),
    _key: `!items.effects!${owner}.${_id}`
  };
}
const ADD = "add";
const UPGRADE = "upgrade";
const change = (key, value, type = ADD) => ({ key, type, value: String(value), priority: null });

const ACTIVATION = { action: "action", "bonus-action": "bonus", reaction: "reaction", other: "special" };
function utility(m) {
  return {
    _id: "me5eactivity0000", sort: 0, name: "", img: "", type: "utility",
    activation: { type: ACTIVATION[m.type] ?? "special", value: 1, override: false, condition: "" },
    consumption: { targets: m.resource ? [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }] : [],
      scaling: { allowed: false, max: "" }, spellSlot: true },
    description: { chatFlavor: String(m.shortDesc ?? "").replace(/<[^>]+>/g, "") },
    duration: { units: "inst", concentration: false, override: false }, effects: [], range: { override: false },
    target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
    uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } },
    roll: { formula: "", name: "", prompt: false, visible: false }
  };
}
function uses(resource) {
  if ( !resource ) return { max: "", spent: 0, recovery: [] };
  const max = resource.max?.type === "flat" ? String(resource.max.value)
    : resource.max?.type === "proficiency" ? "@prof"
    : resource.max?.type === "mod" ? `max(1, @abilities.${resource.max.value}.mod)` : "1";
  const period = { short: "sr", long: "lr", manual: null }[resource.reset ?? "long"];
  return { max, spent: 0, recovery: period ? [{ period, type: "recoverAll" }] : [] };
}


/* ---------- Pack writer ---------- */
async function writePack(packName, folders, docs) {
  const SRC = path.join(ROOT, `packs/_source/${packName}`);
  const official = !packName.startsWith("homebrew-");
  const out = path.join(ROOT, "packs", official ? "official" : "homebrew", packName.replace(/^homebrew-/, "") + VERSION_SUFFIX);
  fs.rmSync(SRC, { recursive: true, force: true });
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(SRC, { recursive: true });
  const used = new Set(docs.map(d => d.folder));
  for ( const doc of [...folders.filter(f => used.has(f._id)), ...docs] ) {
    const slug = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    fs.writeFileSync(path.join(SRC, `${slug}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
  }
  await compilePack(SRC, out, { log: false });
  return docs.length;
}

const folder = (pack, name, sort) => {
  const _id = id(`${pack}.folder.${name}`);
  return { _id, name, type: "Item", folder: null, sorting: "a", sort, color: null, description: "", flags: {}, _stats: stats(),
    _key: `!folders!${_id}` };
};
function baseItem(_id, name, type, img, folderId, system, extra = {}) {
  return { _id, name, type, img, folder: folderId, system, effects: [], flags: { [MODULE_ID]: extra.flags ?? {} },
    _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}`, ...extra.doc };
}
const description = html => ({ value: html, chat: "" });


/* ==========================================================================
   Rules: the n7.world Player's Manual (one journal per chapter, one page per
   section), Conditions, Vehicles & Starships, Ship Upgrades and the GM guides.
   Also writes scripts/rules-data.mjs so condition tooltips link to their page.
   ========================================================================== */
const PACK = "rules";
const titleCase = s => String(s).replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());
const jfolder = (name, sort) => ({ ...folder(PACK, name, sort), type: "JournalEntry" });
const F = { manual: jfolder("Player's Manual", 0), reference: jfolder("Reference", 100) };

function journal(key, name, pages, folderId, sort = 0) {
  const _id = id(`journal.${key}`);
  return {
    _id, name, folder: folderId, sort, flags: {}, ownership: { default: 0 }, categories: [], _stats: stats(), _key: `!journal!${_id}`,
    pages: pages.map((p, i) => {
      const pid = id(`journal.${key}.page.${p.key}`);
      return { _id: pid, name: p.name, type: "text", title: { show: true, level: 1 }, image: {}, video: { controls: true, volume: 0.5 },
        src: null, system: {}, text: { content: p.html, format: 1, markdown: "" }, sort: (i + 1) * 100000,
        ownership: { default: -1 }, flags: {}, _stats: stats(), category: null, _key: `!journal.pages!${_id}.${pid}` };
    })
  };
}
const pageUuid = (key, pkey) => `Compendium.${MODULE_ID}.${PACK}.JournalEntry.${id(`journal.${key}`)}.JournalEntryPage.${id(`journal.${key}.page.${pkey}`)}`;

const CHAPTER = { intro: "Introduction", "character-creation": "Character Creation", "beyond-first-level": "Beyond 1st Level",
  "using-ability-scores": "Using Ability Scores", missions: "Missions", equipment: "Equipment", finances: "Finances",
  vehicles: "Vehicles", combat: "Combat", powercasting: "Powercasting", bestiary: "About the Bestiary" };
const manual = Object.fromEntries(load("manual").map(m => [m.id, m]));
const JOURNALS = [];
load("manual-index").forEach((ch, i) => {
  const pages = ch.sections.filter(s => manual[s.id]).map(s => ({ key: s.id, name: manual[s.id].title ?? titleCase(s.id), html: clean(manual[s.id].html) }));
  JOURNALS.push(journal(`manual.${ch.id}`, `${i + 1}. ${CHAPTER[ch.id] ?? titleCase(ch.id)}`, pages, F.manual._id, i * 100));
});

// Conditions
const conditions = load("conditions");
JOURNALS.push(journal("conditions", "Conditions", conditions.map(c => ({ key: c.id, name: c.name, html: clean(c.html) })), F.reference._id, 0));

// Vehicles
const vehicleHtml = v => {
  const rows = [
    ["Type", `${titleCase(v.type)}${v.subtype ? ` (${v.subtype})` : ""}, ${titleCase(v.size)}`], ["Armor Class", v.ac], ["Hit Points", v.hp],
    ["Shield Points", v.sp], ["Speed", v.speed], ["Range", v.range ? `${v.range.distance} ${v.range.units}` : ""],
    ["Crew", v.crew ? `${v.crew.min}–${v.crew.max}` : ""], ["Cargo", v.cargo], ["Challenge", v.cr], ["Cost", titleCase(v.cost ?? "")],
    ["Systems", (v.systems ?? []).map(s => `${(s.systems ?? [s.name ?? s.type]).join(" + ")}${s.crew ? ` (crew ${s.crew})` : ""}`).join("; ")]
  ].filter(([, x]) => x !== undefined && x !== "" && x !== null);
  const weapons = (v.weapons ?? []).map(w => `<li><strong>${w.name}.</strong> ${clean(w.damage)}</li>`).join("");
  return `<table><tbody>${rows.map(([k, x]) => `<tr><th>${k}</th><td>${x}</td></tr>`).join("")}</tbody></table>`
    + (weapons ? `<h3>Weapons</h3><ul>${weapons}</ul>` : "") + clean(v.html);
};
JOURNALS.push(journal("vehicles", "Vehicles & Starships", load("vehicles").map(v => ({ key: v.id, name: v.name, html: vehicleHtml(v) })), F.reference._id, 100));

// Ship upgrades, one page per system
const upgrades = load("ship-upgrades");
const bySystem = {};
for ( const u of upgrades ) (bySystem[u.system] ??= []).push(u);
JOURNALS.push(journal("ship-upgrades", "Ship Upgrades", Object.entries(bySystem).map(([sys, list]) => ({ key: sys, name: sys,
  html: `<table><thead><tr><th>Upgrade</th><th>Prerequisite</th><th>Cost</th><th>Effect</th></tr></thead><tbody>${list.map(u =>
    `<tr><td>${u.name}</td><td>${u.prerequisite ?? "-"}</td><td>${Number(u.cost).toLocaleString("en")}</td><td>${clean(u.html).replace(/^<p>|<\/p>$/g, "")}</td></tr>`).join("")}</tbody></table>` })), F.reference._id, 200));

// GM guides
JOURNALS.push(journal("guides", "GM Guides", load("guide").map(g => ({ key: g.id, name: g.title ?? g.name ?? titleCase(g.id), html: clean(g.html) })), F.reference._id, 300));

const n = await writePack(PACK, Object.values(F), JOURNALS);
fs.writeFileSync(path.join(ROOT, "scripts/rules-data.mjs"), `/* Generated by tools/build-rules.mjs. Do not edit by hand. */
export const CONDITION_REFS = ${JSON.stringify(Object.fromEntries(conditions.map(c => [c.id, pageUuid("conditions", c.id)])), null, 2)};
`);
console.log(`rules: ${n} journals, ${JOURNALS.reduce((t, d) => t + d.pages.length, 0)} pages`);
