/**
 * Build the "Feats", "Backgrounds" and "Tools" compendiums from the Mass Effect 5e data repository
 * (https://github.com/queryluke/masseffect-5e-data, rendered docs in docs/<version>/en).
 *
 * Usage: node tools/build-feats-backgrounds.mjs <path-to-masseffect-5e-data> [node_modules dir]
 * Items credited to an author go to the homebrew packs (none in the current data, but the split is kept).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-feats-backgrounds.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.11";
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

/* ---------- Tools: ME5e tool kits, also written to scripts/tools-data.mjs for CONFIG.DND5E.tools ---------- */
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

/* ---------- Mechanics → advancements, effects, activities ---------- */
function applyMechanics(owner, mechanics, { isBackground = false } = {}) {
  const advancement = {};
  const effects = [];
  const notes = [];
  let activity = null;
  let itemUses = null;
  const skillGrants = [];
  const toolGrants = [];
  const add = ([k, v]) => advancement[k] = v;
  const fixed = {};

  for ( const m of mechanics ) {
    switch ( m.type ) {
      case "asi": fixed[m.ability] = (fixed[m.ability] ?? 0) + (m.amount ?? 1); break;
      case "asi-choice": {
        const pool = Array.isArray(m.limit) ? m.limit : ABILITIES;
        add(asi(owner, { points: m.selections ?? 1, locked: ABILITIES.filter(a => !pool.includes(a)) }));
        break;
      }
      case "skill":
        if ( typeof m.value === "string" ) skillGrants.push(`skills:${SKILLS[m.value] ?? m.value}`);
        else add(trait(owner, "Skill Proficiencies", [], [{ count: m.selections ?? 1,
          pool: (m.limit ?? Object.keys(SKILLS)).map(s => `skills:${SKILLS[s] ?? s}`) }]));
        break;
      case "skill-choice":
        add(trait(owner, "Skill Choice", [], [{ count: m.selections ?? 1,
          pool: Array.isArray(m.limit) ? m.limit.map(s => `skills:${SKILLS[s] ?? s}`) : ["skills:*"] }]));
        break;
      case "skill-or-expertise":
        add(trait(owner, "Skill or Expertise", [], [{ count: m.selections ?? 1,
          pool: (m.value ?? []).map(s => `skills:${SKILLS[s] ?? s}`) }], "upgrade"));
        break;
      case "tool": {
        const key = toolKey(m.value);
        if ( key ) toolGrants.push(key);
        break;
      }
      case "tool-choice": {
        const limit = m.limit == null ? null : [m.limit].flat();
        const pool = limit ? limit.map(toolKey).filter(Boolean) : ["tool:*"];
        add(trait(owner, "Tool Choice", [], [{ count: m.selections ?? 1, pool }]));
        break;
      }
      case "weapon-choice":
        add(trait(owner, "Weapon Proficiencies", [], [{ count: m.selections ?? 1, pool: WEAPONS.map(w => `weapon:${w}`) }]));
        break;
      case "armor":
        add(trait(owner, "Armor Proficiency", [`armor:${ARMOR[m.value] ?? m.value}`]));
        break;
      case "saving-throw":
        if ( m.valueLookup ) add(trait(owner, "Saving Throw Proficiency", [], [{ count: 1, pool: ["saves:*"] }]));
        else if ( m.value ) add(trait(owner, "Saving Throw Proficiency", [m.value].flat().map(a => `saves:${a}`)));
        break;
      case "initiative":
        if ( m.effect?.bonus?.type === "flat" ) effects.push(effect(owner, "Initiative Bonus",
          [change("system.attributes.init.bonus", m.effect.bonus.value)]));
        break;
      case "speed-bonus":
        if ( m.bonus?.type === "flat" ) effects.push(effect(owner, "Speed Bonus",
          (m.value ?? ["walk"]).map(s => change(`system.attributes.movement.${s}`, m.bonus.value))));
        break;
      case "speed":
        effects.push(effect(owner, `${m.speed} Speed`, [change(`system.attributes.movement.${m.speed}`, m.distance, UPGRADE)]));
        break;
      case "sense":
        effects.push(effect(owner, m.sense, [change(`system.attributes.senses.ranges.${m.sense}`, m.distance, UPGRADE)]));
        break;
      case "hp":
        if ( m.bonus?.type === "level" ) effects.push(effect(owner, "Hit Point Bonus",
          [change("system.attributes.hp.bonuses.level", m.bonus.multiplier ?? 1)]));
        break;
      case "ac":
        if ( m.bonus?.type === "flat" ) effects.push(effect(owner, "AC Bonus", [change("system.attributes.ac.bonus", `+${m.bonus.value}`)]));
        break;
      case "passive":
        if ( m.bonus?.type === "flat" ) effects.push(effect(owner, "Passive Bonus",
          (m.value ?? []).map(s => change(`system.skills.${SKILLS[s] ?? s}.bonuses.passive`, m.bonus.value))));
        break;
      case "action": case "bonus-action": case "reaction": case "other":
        activity ??= utility(m);
        itemUses ??= m.resource ? uses(m.resource) : null;
        break;
      case "skill-check": case "saving-throw-note":
        if ( m.effect?.type === "advantage" ) notes.push(`Advantage on ${(m.value ?? []).join(", ")} checks ${m.effect.note ?? ""}`.trim());
        break;
    }
  }
  if ( Object.keys(fixed).length ) add(asi(owner, { fixed, locked: [] }));
  if ( skillGrants.length || toolGrants.length ) add(trait(owner, isBackground ? "Background Proficiencies" : "Proficiencies",
    [...skillGrants, ...toolGrants]));
  if ( activity && itemUses ) activity.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
  else if ( activity ) activity.consumption.targets = [];
  return { advancement, effects, activity, uses: itemUses, notes };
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

/* ---------- Tools ---------- */
const toolDocs = load("tool-profs").filter(t => TOOL_INFO[t.id]).map(t => {
  const [baseKey, cat, ability] = TOOL_INFO[t.id];
  const _id = id(`tool.${t.id}`);
  return baseItem(_id, t.name, "tool", cat === "starship" ? "icons/svg/clockwork.svg" : "icons/svg/item-bag.svg", null, {
    description: description(clean(t.html)), source: SOURCE, identifier: t.id,
    quantity: 1, weight: { value: 0, units: "lb" }, price: { value: 0, denomination: "cr" }, rarity: "", attunement: "",
    equipped: false, identified: true, ability, bonus: "", chatFlavor: "", proficient: null, properties: [],
    type: { value: cat, baseItem: baseKey }, activities: {}
  });
});
const toolsData = Object.fromEntries(Object.entries(TOOL_INFO).filter(([slug]) => toolDocs.some(d => d.system.identifier === slug))
  .map(([slug, [key, cat, ability]]) => [key, { ability, id: toolUuid(slug), category: cat }]));

/* ---------- Feats ---------- */
const feats = load("feats");
const FEAT_PACK = { official: [], homebrew: [] };
const featFolders = {
  general: folder("feats", "General Feats", 0), species: folder("feats", "Species Feats", 1000)
};
const hbFeatFolders = {
  general: folder("homebrew-feats", "General Feats", 0), species: folder("homebrew-feats", "Species Feats", 1000)
};
for ( const f of feats ) {
  const _id = id(`feat.${f.id}`);
  const homebrew = !!f.author;
  const { advancement, effects, activity, uses: itemUses, notes } = applyMechanics(_id, f.mechanics ?? []);
  const isSpecies = (f.prereq ?? []).some(p => p.type === "species");
  const raw = clean(f.html);
  const phb = /^<p>Player's Handbook, p\. \d+<\/p>$/.test(raw);
  let body = phb ? `<p><em>${f.note ?? ""}</em></p><p>See the ${raw.replace(/<\/?p>/g, "")}.</p>` : raw;
  if ( f.note && !phb ) body = `<p><em>${f.note}</em></p>${body}`;
  if ( notes.length ) body += `<p><strong>Notes:</strong> ${notes.join("; ")}.</p>`;
  if ( homebrew ) body = `<p><em>Homebrew by ${f.author}.</em></p>${body}`;
  const folders = homebrew ? hbFeatFolders : featFolders;
  const doc = baseItem(_id, f.name, "feat", "icons/svg/upgrade.svg", folders[isSpecies ? "species" : "general"]._id, {
    description: description(body), source: SOURCE, identifier: f.id, advancement,
    activities: activity ? { [activity._id]: activity } : {}, uses: itemUses ?? { max: "", spent: 0, recovery: [] },
    type: { value: "feat", subtype: "" }, prerequisites: { level: null, repeatable: false, items: [] }, properties: [],
    requirements: f.prerequisite ?? "", enchant: {}, cover: null, crewed: false
  }, { flags: { slug: f.id } });
  doc.effects = effects.map(e => ({ ...e, _key: `!items.effects!${_id}.${e._id}` }));
  FEAT_PACK[homebrew ? "homebrew" : "official"].push(doc);
}

/* ---------- Background specialties (subgrounds) ---------- */
const edges = load("edges");
const subgrounds = Object.fromEntries(edges.filter(e => e.type === "subgrounds").map(e => [e.id, e]));
const bgFolder = folder("backgrounds", "Backgrounds", 0);
const specFolder = folder("backgrounds", "Specialties", 1000);
const specialtyDocs = {};
function specialty(sg) {
  if ( specialtyDocs[sg.id] ) return specialtyDocs[sg.id];
  const _id = id(`subground.${sg.id}`);
  const { advancement, effects } = applyMechanics(_id, sg.mechanics ?? [], { isBackground: true });
  const grants = Object.values(advancement).flatMap(a => a.configuration.grants ?? []);
  const doc = baseItem(_id, sg.name, "feat", "icons/svg/village.svg", specFolder._id, {
    description: description(clean(sg.html) || `<p>Background specialty: ${sg.name}.</p>`), source: SOURCE,
    identifier: sg.id.replace(/^BG_/, "bg-"), advancement, activities: {}, uses: { max: "", spent: 0, recovery: [] },
    type: { value: "background", subtype: "" }, prerequisites: { level: null, repeatable: false, items: [] }, properties: [],
    requirements: "", enchant: {}, cover: null, crewed: false
  }, { flags: { slug: sg.id, grants } });
  doc.effects = effects;
  return specialtyDocs[sg.id] = doc;
}

/* ---------- Backgrounds ---------- */
const BG_PACK = [];
for ( const b of load("backgrounds") ) {
  const _id = id(`background.${b.id}`);
  const mechanics = (b.mechanics ?? []).filter(m => m.type !== "model-choice");
  const { advancement, effects } = applyMechanics(_id, mechanics, { isBackground: true });
  for ( const m of (b.mechanics ?? []).filter(m => m.model === "subgrounds") ) {
    const ids = m.limits?.find(l => l.attr === "id")?.value ?? [];
    const pool = ids.map(s => subgrounds[s]).filter(Boolean).map(specialty)
      .map((d, i) => ({ uuid: `Compendium.${MODULE_ID}.backgrounds.Item.${d._id}`, sort: i }));
    const [k, v] = adv(_id, "ItemChoice", m.label ?? "Choose a specialty", {
      allowDrops: false, choices: { 0: { count: 1, replacement: false } }, pool,
      restriction: { level: "", list: [], school: "", subtype: "", type: "background" }, sorting: "", spell: null, type: "feat"
    });
    advancement[k] = v;
  }
  const doc = baseItem(_id, b.name, "background", "icons/svg/village.svg", bgFolder._id, {
    description: description(clean(b.html)), source: SOURCE, identifier: b.id, advancement,
    startingEquipment: b.startingCredits ? [{ _id: id(`${_id}.credits`), type: "currency", count: b.startingCredits,
      key: "cr", requiresProficiency: false, group: "", sort: 100000 }] : []
  }, { flags: { slug: b.id } });
  doc.effects = effects;
  BG_PACK.push(doc);
}

/* ---------- Write ---------- */
const results = [];
results.push(`tools: ${await writePack("tools", [], toolDocs)}`);
results.push(`feats: ${await writePack("feats", Object.values(featFolders), FEAT_PACK.official)}`);
if ( FEAT_PACK.homebrew.length ) results.push(`homebrew-feats: ${await writePack("homebrew-feats",
  Object.values(hbFeatFolders), FEAT_PACK.homebrew)}`);
results.push(`backgrounds: ${await writePack("backgrounds", [bgFolder, specFolder], [...BG_PACK, ...Object.values(specialtyDocs)])}`);
fs.writeFileSync(path.join(ROOT, "scripts/tools-data.mjs"), `/* Generated by tools/build-feats-backgrounds.mjs. Do not edit by hand. */
export const ME5E_TOOLS = ${JSON.stringify(toolsData, null, 2)};
`);
console.log(results.join("\n"));
