/**
 * Build the "Codex", "Lore Items" and "Roll Tables" compendiums from tools/lore-data.mjs (and the weapon data for manufacturers).
 * Usage: node tools/build-lore.mjs <path-to-masseffect-5e-data> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-lore.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.17";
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
   Lore: Codex journals, Lore Items and Roll Tables, from tools/lore-data.mjs
   plus the manufacturers named in the weapon data.
   ========================================================================== */
const { CODEX, LORE_ITEMS, LORE_NOD_ITEMS, COST_OF_LIVING, TABLES } = await import("./lore-data.mjs");
const titleCase = s => String(s).replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());

/* ---------- Codex ---------- */
function journal(pack, key, name, pages, sort = 0) {
  const _id = id(`${pack}.${key}`);
  return {
    _id, name, folder: null, sort, flags: {}, ownership: { default: 0 }, categories: [], _stats: stats(), _key: `!journal!${_id}`,
    pages: pages.map(([pname, html], i) => {
      const pid = id(`${pack}.${key}.page.${pname}`);
      return { _id: pid, name: pname, type: "text", title: { show: true, level: 1 }, image: {}, video: { controls: true, volume: 0.5 },
        src: null, system: {}, text: { content: html, format: 1, markdown: "" }, sort: (i + 1) * 100000,
        ownership: { default: -1 }, flags: {}, _stats: stats(), category: null, _key: `!journal.pages!${_id}.${pid}` };
    })
  };
}
const codex = CODEX.map((c, i) => journal("codex", c.key, c.name, c.pages, i * 100));

// Manufacturers, listed with the weapons in the module that they make.
const MAKER = {
  "elkoss-combine": "A volus-owned arms maker that licenses cheap, dependable designs to anyone who pays. Common in militias and colony defense.",
  "systems-alliance": "Standard-issue gear of the Alliance military.",
  "cerberus": "Prototype gear from Cerberus labs, often built on stolen research.",
  "batarian-state-arms": "The Hegemony's state armory. Brutal, durable designs.",
  "geth-armory": "Geth-built weapons, efficient and strange to organic hands.",
  "collectors": "Organic-looking weapons from beyond the Omega 4 relay.",
  "special-tasks-group": "Salarian special-operations designs, precise and quiet.",
  "andromeda-initiative": "Gear built by the Initiative for life in Heleus.",
  "kett": "Kett weapons, often firing energy or living ammunition.",
  "remnant": "Ancient Remnant technology, reverse-engineered and barely understood.",
  "blood-pack": "Krogan and vorcha mercenary hardware: heavy, loud and simple.",
  "quarian": "Quarian designs, compact and made from whatever the Fleet can spare.",
  "turians": "Turian military designs built for discipline and endurance.",
  "krogan": "Krogan-built weapons. Lift with your legs.",
  "asari": "Asari designs, elegant and often biotic-friendly."
};
const weapons = load("weapons");
const makers = {};
for ( const w of weapons ) if ( w.manufacturer && w.manufacturer !== "unknown" ) (makers[w.manufacturer] ??= []).push(w.name);
codex.push(journal("codex", "manufacturers", "Manufacturers", Object.entries(makers).sort().map(([m, list]) => [
  titleCase(m).replace("Ama Lur", "Ama-Lur"),
  `${MAKER[m] ? `<p>${MAKER[m]}</p>` : ""}<p><strong>Weapons in the module:</strong> ${list.sort().join(", ")}.</p>`
]), 600));
codex.push(journal("codex", "cost-of-living", "Cost of Living", [["Lodging and Services",
  `<p>Daily costs in credits (from the ME5e commonplace items list). Food, drinks and street drugs are items in the Lore Items compendium.</p><table><thead><tr><th>Item</th><th>Cost (credits)</th></tr></thead><tbody>${
    COST_OF_LIVING.map(([n, c]) => `<tr><td>${n}</td><td>${c}</td></tr>`).join("")}</tbody></table>`]], 700));

/* ---------- Lore items ---------- */
const LF = {
  food: folder("lore-items", "Food", 0), drink: folder("lore-items", "Drinks", 100), drug: folder("lore-items", "Street Drugs", 200),
  gear: folder("lore-items", "Gear and Documents", 300), valuable: folder("lore-items", "Valuables and Trade Goods", 400),
  tech: folder("lore-items", "Tech, Implants and Ops Packs", 500), artifact: folder("lore-items", "Artifacts and Relics", 600),
  keepsake: folder("lore-items", "Keepsakes and Curios", 700)
};
const SVG = "systems/dnd5e/icons/svg";
const LIMG = { food: `${SVG}/items/consumable.svg`, drink: `${SVG}/items/consumable.svg`, drug: `${SVG}/statuses/poisoned.svg`,
  gear: `${SVG}/items/loot.svg`, valuable: `${SVG}/items/loot.svg`, tech: `${SVG}/items/equipment.svg`,
  artifact: `${SVG}/items/renown.svg`, keepsake: `${SVG}/items/loot.svg` };

function act(key, type, extra = {}) {
  return {
    _id: id(`${key}.act`), type, name: "", img: "", sort: 0,
    activation: { type: "action", value: 1, override: false, condition: "" },
    consumption: { targets: [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }], scaling: { allowed: false, max: "" }, spellSlot: true },
    description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false }, effects: [],
    range: { units: "self", override: false }, target: { prompt: false, template: { contiguous: false, units: "ft" }, affects: { choice: false, type: "self" }, override: false },
    uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } }, ...extra
  };
}
const timedEffect = (key, name, changes, seconds, desc) => {
  const ef = effect(key, name, changes.map(([k, v]) => change(k, v, k.startsWith("flags") ? "override" : "add")));
  ef.transfer = false;
  ef.duration = { seconds, units: "seconds", value: seconds, expiry: null, expired: false };
  ef.description = desc;
  return ef;
};

function loreItem([name, cat, price, desc, mech, lore]) {
  const key = `lore.${name}`;
  const _id = id(key);
  const html = `<p>${desc}</p>${lore ? `<p><em>${lore}</em></p>` : ""}`;
  const fromCommonplace = ["food", "drink", "drug"].includes(cat) && !lore && !/Dextro|Quarian|Serrice|Ryncol|Varren|Reversal|Psyotics/.test(name);
  const system = {
    description: description(html), identifier: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, ""),
    source: { ...SOURCE, custom: fromCommonplace ? "Mass Effect 5e v1.30 (commonplace items)" : "Mass Effect setting (module homebrew)" },
    quantity: 1, weight: { value: cat === "valuable" ? 0.1 : 0.2, units: "kg" }, price: { value: price, denomination: "cr" },
    rarity: cat === "artifact" ? (price >= 10000 || price === 0 ? "rare" : "uncommon") : price >= 1000 ? "uncommon" : "", identified: true, properties: []
  };
  const effects = [];
  const flags = lore ? { lore } : {};
  let type;
  if ( mech?.type === "equip" ) {
    type = "equipment";
    system.type = { value: "trinket", baseItem: "" };
    system.equipped = false;
    system.armor = { value: null, dex: null, magicalBonus: null };
    if ( mech.shields ) flags.shields = mech.shields;
    if ( mech.changes?.length ) {
      const ef = effect(key, name, mech.changes.map(([k, v]) => change(k, v)));
      ef.transfer = true;
      effects.push(ef);
    }
  } else if ( ["food", "drink", "drug", "tech"].includes(cat) || mech ) {
    type = "consumable";
    system.type = { value: cat === "drug" ? "poison" : ["food", "drink"].includes(cat) ? "food" : "trinket", subtype: "" };
    const persistent = ["artifact"].includes(cat) && !mech?.uses;
    system.uses = { max: persistent ? "" : String(mech?.uses ?? 1), spent: 0,
      recovery: mech?.recharge ? [{ period: mech.recharge, type: "recoverAll" }] : [], autoDestroy: !persistent && !mech?.recharge && cat !== "artifact" };
    const activities = {};
    let a;
    if ( mech?.type === "effect" ) {
      const ef = timedEffect(key, mech.name, mech.changes, mech.duration, html);
      effects.push(ef);
      a = act(key, "utility", { effects: [{ _id: ef._id }] });
    } else if ( mech?.type === "save" ) {
      const ef = timedEffect(key, `${name}: ${mech.status}`, [], mech.duration, html);
      ef.statuses = [mech.status];
      effects.push(ef);
      const target = mech.area
        ? { prompt: true, override: false, affects: { choice: false, type: "creature" }, template: { type: "radius", size: String(mech.area), units: "ft", contiguous: false, count: "" } }
        : mech.target ? { prompt: true, override: false, affects: { choice: false, type: "creature", count: "1" }, template: { contiguous: false, units: "ft" } }
        : { prompt: false, template: { contiguous: false, units: "ft" }, affects: { choice: false, type: "self", count: "1" }, override: false };
      a = act(key, "save", { save: { ability: [mech.ability], dc: { calculation: "", formula: String(mech.dc) } },
        damage: { onSave: "none", parts: [] }, effects: [{ _id: ef._id, onSave: false }], target,
        range: mech.area ? { value: mech.area === 60 ? "" : "30", units: mech.area === 60 ? "self" : "ft", override: false }
          : mech.target ? { value: "30", units: "ft", override: false } : { units: "self", override: false } });
      if ( mech.activation === "special" ) { a.activation.type = "special"; a.consumption.targets = []; }
    } else if ( mech?.type === "heal" ) {
      const [n, d, bonus] = mech.formula;
      a = act(key, "heal", { healing: { number: n, denomination: d, bonus, types: ["healing"], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } },
        range: { value: "5", units: "ft", override: false }, target: { prompt: false, override: false, affects: { choice: false, type: "creature", count: "1" }, template: { contiguous: false, units: "ft" } } });
    } else {
      a = act(key, "utility");
      if ( persistent ) a.consumption.targets = [];
    }
    activities[a._id] = a;
    system.activities = activities;
  } else {
    type = "loot";
    system.type = { value: cat === "valuable" ? (/Sample|Shard/.test(name) ? "material" : "treasure") : cat === "artifact" ? "treasure" : "gear", subtype: "" };
  }
  const doc = baseItem(_id, name, type, LIMG[cat], LF[cat]._id, system, { flags });
  doc.effects = effects.map(e => ({ ...e, _key: `!items.effects!${_id}.${e._id}` }));
  return doc;
}
const loreItems = [...LORE_ITEMS, ...LORE_NOD_ITEMS].map(loreItem);

/* ---------- Roll tables ---------- */
const TF = {
  names: { ...folder("tables", "Names", 0), type: "RollTable" }, worlds: { ...folder("tables", "Worlds", 100), type: "RollTable" },
  missions: { ...folder("tables", "Missions and Rumors", 200), type: "RollTable" }, misc: { ...folder("tables", "Places, Ships and Loot", 300), type: "RollTable" }
};
const tableFolder = n => n.startsWith("Names") || n === "Quarian Ships" ? TF.names : n.startsWith("Planet") ? TF.worlds
  : /Mission|News|Rumor|Headline|War/.test(n) ? TF.missions : TF.misc;
const tables = TABLES.map(t => {
  const _id = id(`table.${t.name}`);
  return {
    _id, name: t.name, img: "icons/svg/d20-grey.svg", description: t.note ?? "", folder: tableFolder(t.name)._id,
    formula: `1d${t.results.length}`, replacement: true, displayRoll: true, sort: 0, ownership: { default: 0 }, flags: {},
    _stats: stats(), _key: `!tables!${_id}`,
    results: t.results.map((r, i) => {
      const rid = id(`table.${t.name}.${i}`);
      return { _id: rid, type: "text", name: r, description: r, img: "icons/svg/d20-black.svg", range: [i + 1, i + 1], weight: 1,
        drawn: false, flags: {}, _stats: stats(), _key: `!tables.results!${_id}.${rid}` };
    })
  };
});

const out = [
  `codex: ${await writePack("codex", [], codex)} journals`,
  `lore-items: ${await writePack("lore-items", Object.values(LF), loreItems)} items`,
  `tables: ${await writePack("tables", Object.values(TF), tables)} tables`
];
console.log(out.join("\n"));
