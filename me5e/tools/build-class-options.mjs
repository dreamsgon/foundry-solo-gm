import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-class-options.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.18";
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
   Class Options: the n7.world "edges" (fighting styles, biotic maneuvers,
   commands, training regimens, augments, sneak toxins, tracker affinities,
   reputation benefits...) as feat items, and an ItemChoice advancement on each
   class feature that picks from them. Run after build-classes.mjs.
   ========================================================================== */
const PACK = "class-options";
const uuid = key => `Compendium.${MODULE_ID}.${PACK}.Item.${id(key)}`;
const speciesUuid = key => `Compendium.${MODULE_ID}.species.Item.${id(key)}`;
/** Typos in the source data's trait references. */
const TRAIT_ALIAS = { "thilium-skin": "thulium-skin" };
const powerUuid = slug => `Compendium.${MODULE_ID}.powers.Item.${id(`power.${slug}`)}`;
const lineages = [];
const CONDITIONS = { disease: "diseased", diseases: "diseased", poison: "poisoned" };
const LABEL = {
  "fighting-styles": "Fighting Styles", maneuvers: "Biotic Maneuvers", commands: "Commands", "training-regimens": "Training Regimens",
  "tracker-affinity": "Tracker Affinities", "tracker-affinity-advancement": "Tracker Affinity Improvements", "sneak-toxin": "Sneak Toxins",
  "bastion-tactics": "Bastion Tactics", metabiotics: "Metabiotics", primers: "Primers", "weapon-of-choice": "Weapon of Choice",
  "apex-augments": "Apex Augments", "augment-boosts": "Augment Boosts", "main-augments": "Main Augments",
  "primal-augments": "Primal Augments", "supercharged-augments": "Supercharged Augments", "armiger-fuel": "Armiger Fuel",
  "integrated-weaponry-damage": "Integrated Weaponry Damage", benefits: "Reputation Benefits", "premium-genetics": "Premium Genetics"
};
const SUBTYPE = { "fighting-styles": "fightingStyle", maneuvers: "maneuver" };
const IMG = { benefits: "systems/dnd5e/icons/svg/items/renown.svg", default: "systems/dnd5e/icons/svg/items/feature.svg",
  "fighting-styles": "systems/dnd5e/icons/svg/items/class.svg", maneuvers: "systems/dnd5e/icons/svg/items/class.svg",
  commands: "systems/dnd5e/icons/svg/items/class.svg" };

function itemGrant(owner, name, uuids, level = 0) {
  return adv(owner, "ItemGrant", name, { items: uuids.map(u => ({ uuid: u, optional: false })), optional: false, spell: null }, { level });
}
function itemChoice(owner, name, pool, { count = 1, type = "feat", subtype = "", allowDrops = false, restrictType = "" } = {}) {
  return adv(owner, "ItemChoice", name, {
    allowDrops, choices: { 0: { count, replacement: false } }, pool: pool.map(u => ({ uuid: u })),
    restriction: { level: "", list: [], school: [], subtype, type: restrictType }, sorting: "a", spell: null, type
  });
}

/** Mechanics on a species, subspecies, trait or lineage → advancements, effects, activities and notes. */
function mechanics(owner, list, label) {
  const advancement = {};
  const effects = [];
  const add = ([k, v]) => advancement[k] = v;
  const fixed = {};
  const grants = [];
  const activities = {};
  let itemUses = null;
  const ch = { dr: [], di: [], dv: [], ci: [] };
  const sensesFx = [];
  const speedFx = [];
  for ( const m of list ?? [] ) {
    switch ( m.type ) {
      case "asi": fixed[m.ability] = (fixed[m.ability] ?? 0) + (m.amount ?? 1); break;
      case "asi-choice": {
        const pool = Array.isArray(m.limit) ? m.limit : ABILITIES;
        add(asi(`${owner}.choice${Object.keys(advancement).length}`, { points: m.selections ?? m.amount ?? 1,
          locked: ABILITIES.filter(a => !pool.includes(a)) }));
        break;
      }
      case "skill":
        if ( typeof m.value === "string" ) grants.push(`skills:${SKILLS[m.value] ?? m.value}`);
        break;
      case "skill-choice":
        add(trait(owner, "Skill Proficiency", [], [{ count: m.selections ?? 1,
          pool: Array.isArray(m.limit) ? m.limit.map(s => `skills:${SKILLS[s] ?? s}`) : ["skills:*"] }]));
        break;
      case "expertise-choice":
        add(trait(owner, "Expertise", [], [{ count: m.selections ?? 1,
          pool: Array.isArray(m.limit) ? m.limit.map(s => `skills:${SKILLS[s] ?? s}`) : ["skills:*"] }], "expertise"));
        break;
      case "prof-choice":
        add(trait(owner, "Proficiency", [], [{ count: m.selections ?? 1, pool: ["skills:*", "tool:*"] }]));
        break;
      case "tool": { const k = toolKey(m.value); if ( k ) grants.push(k); break; }
      case "tool-choice": {
        const limit = m.limit == null ? null : [m.limit].flat();
        add(trait(owner, "Tool Proficiency", [], [{ count: m.selections ?? 1,
          pool: limit ? limit.map(toolKey).filter(Boolean) : ["tool:*"] }]));
        break;
      }
      case "weapon": grants.push(`weapon:${{ "assault-rifle": "assaultRifle", "heavy-pistol": "heavyPistol", "sniper-rifle": "sniperRifle" }[m.value] ?? m.value}`); break;
      case "weapon-choice":
        add(trait(owner, "Weapon Proficiency", [], [{ count: m.selections ?? 1, pool: WEAPONS.map(w => `weapon:${w}`) }]));
        break;
      case "armor": grants.push(`armor:${ARMOR[m.value] ?? m.value}`); break;
      case "saving-throw":
        if ( !m.effect && m.value ) grants.push(...[m.value].flat().map(a => `saves:${a}`));
        break;
      case "resistance": ch.dr.push(m.value); break;
      case "immunity": ch.di.push(m.value); break;
      case "vulnerability": ch.dv.push(m.value); break;
      case "condition-immunity": if ( !m.note ) ch.ci.push(CONDITIONS[m.value] ?? m.value); break;
      case "sense": sensesFx.push(change(`system.attributes.senses.ranges.${m.sense}`, m.distance, UPGRADE)); break;
      case "speed": speedFx.push(change(`system.attributes.movement.${m.speed}`, m.distance, UPGRADE)); break;
      case "initiative":
        if ( m.effect?.bonus?.type === "flat" ) effects.push(effect(owner, "Initiative", [change("system.attributes.init.bonus", m.effect.bonus.value)]));
        else if ( m.effect?.type === "advantage" ) effects.push(effect(owner, "Initiative", [change("flags.dnd5e.initiativeAdv", 1, "override")]));
        break;
      case "hp":
        if ( m.bonus?.type === "level" ) effects.push(effect(owner, "Hit Point Bonus", [change("system.attributes.hp.bonuses.level", m.bonus.multiplier ?? 1)]));
        break;
      case "ac":
        if ( m.bonus?.type === "flat" ) effects.push(effect(owner, "AC Bonus", [change("system.attributes.ac.bonus", `+${m.bonus.value}`)]));
        break;
      case "natural-armor":
        effects.push(effect(owner, "Natural Armor", [change("system.attributes.ac.calc", "custom", "override"),
          change("system.attributes.ac.formula", `${m.base} + @abilities.${m.mod ?? "dex"}.mod`, "override")]));
        break;
      case "nullify-armor-str-restriction":
        effects.push(effect(owner, "Ignore Armor Strength", [change(`flags.${MODULE_ID}.ignoreArmorStrength`, 1, "override")]));
        break;
      case "natural-weapon": {
        const w = m.value;
        const a = attack(w);
        activities[a._id] = a;
        break;
      }
      case "powers":
        grants.push(null);
        add(itemGrant(owner, "Power", [powerUuid(m.value)]));
        break;
      case "model-choice":
        if ( m.model === "feats" ) add(itemChoice(owner, "Feat", [], { allowDrops: true, type: "feat" }));
        else if ( m.model === "exalted-lineages" ) add(itemChoice(owner, "Exalted Lineage",
          lineages.map(l => uuid(`lineage.${l.id}`)), { type: "feat" }));
        else if ( m.model === "traits" ) add(itemGrant(owner, "Trait", (m.set ?? []).map(t => speciesUuid(`trait.${TRAIT_ALIAS[t] ?? t}`))));
        else if ( m.model === "powers" ) add(itemChoice(owner, m.label ?? "Powers", [], { count: m.selections ?? 1,
          allowDrops: true, type: "spell" }));
        break;
      case "action": case "bonus-action": case "reaction": case "other": {
        const a = utility(m);
        a._id = id(`${owner}.act.${m.name ?? m.type}`);
        a.name = m.name && m.name !== label ? m.name : "";
        if ( !m.resource ) a.consumption.targets = [];
        activities[a._id] = a;
        if ( m.resource ) itemUses ??= uses(m.resource);
        break;
      }
    }
  }
  if ( Object.keys(fixed).length ) add(asi(owner, { fixed, locked: [] }));
  const g = grants.filter(Boolean);
  if ( g.length ) add(trait(owner, "Proficiencies", g));
  const dmg = Object.entries(ch).flatMap(([k, vals]) => vals.map(v => change(`system.traits.${k}.value`, v)));
  if ( dmg.length ) effects.push(effect(owner, "Resistances and Immunities", dmg));
  if ( sensesFx.length ) effects.push(effect(owner, "Senses", sensesFx));
  return { advancement, effects, activities, uses: itemUses, speedFx, sensesFx, fixed };
}

const DIE = (n, d) => `${n}d${d}`;
function attack(w) {
  const _id = id(`natural.${w.name}`);
  const dmg = w.damage ?? {};
  return {
    _id, type: "attack", name: w.name, img: "", sort: 0,
    activation: { type: "action", value: 1, override: false, condition: "" },
    attack: { ability: w.damageModOverride === "noMod" ? "" : "", bonus: "", critical: { threshold: null }, flat: false,
      type: { value: w.type === "natural-ranged" ? "ranged" : "melee", classification: "weapon" } },
    consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
    damage: { critical: { bonus: "" }, includeBase: false, parts: dmg.dieCount ? [{
      number: dmg.dieCount, denomination: dmg.dieType, bonus: w.damageModOverride === "noMod" ? "" : "@mod",
      types: [dmg.type].filter(Boolean), custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } }] : [] },
    description: { chatFlavor: (w.notes ?? []).join(" ") },
    duration: { units: "inst", concentration: false, override: false }, effects: [],
    range: { value: String(w.range?.short ?? 5), long: w.range?.long ? String(w.range.long) : "", units: "ft", override: false },
    target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false, count: "1", type: "creature" }, override: false },
    uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } }
  };
}

function feat(key, name, html, mech, folderId, img, { requirements = "", featType = "race", subtype = "" } = {}) {
  const _id = id(key);
  const r = mechanics(key, mech, name);
  const system = {
    description: description(clean(html)), identifier: key.split(".").pop(), source: SOURCE,
    advancement: r.advancement, activities: r.activities, uses: r.uses ?? { max: "", spent: 0, recovery: [] },
    type: { value: featType, subtype }, requirements, properties: [], crewed: false, enchant: {}, prerequisites: { level: null, repeatable: false }
  };
  const doc = baseItem(_id, name, "feat", img, folderId, system);
  doc.effects = [...r.effects, ...(r.speedFx.length ? [effect(key, "Speed", r.speedFx)] : [])]
    .map(e => ({ ...e, _key: `!items.effects!${_id}.${e._id}` }));
  return doc;
}


const edges = load("edges").filter(e => LABEL[e.type]);
const folders = Object.fromEntries(Object.keys(LABEL).map((t, i) => [t, folder(PACK, LABEL[t], i * 100)]));
const DOCS_OUT = [];
const byType = {};
for ( const e of edges ) {
  const key = `option.${e.id}`;
  let html = e.html ?? "";
  if ( e.type === "benefits" && e.threshold ) {
    const side = Object.keys(e.prereq ?? {})[0];
    html = `<p><strong>Requires:</strong> ${e.threshold} ${side ? side[0].toUpperCase() + side.slice(1) : ""} reputation${e.prereq?.[side]?.within ? ` (and the other within ${e.prereq[side].within})` : ""}.</p>${html}`;
  }
  const d = feat(key, e.name, html, e.mechanics ?? [], folders[e.type]._id, IMG[e.type] ?? IMG.default,
    { featType: "class", subtype: SUBTYPE[e.type] ?? "", requirements: LABEL[e.type].replace(/s$/, "") });
  d.flags[MODULE_ID].edgeType = e.type;
  (byType[e.type] ??= []).push(uuid(key));
  DOCS_OUT.push(d);
}
const n = await writePack(PACK, Object.values(folders), DOCS_OUT);

/* ---------- Hook the options into the class features ---------- */
const features = Object.fromEntries(load("class-features").map(f => [f.id, f]));
let patched = 0;
for ( const [packName, outDir] of [["classes", "packs/official/classes-0.18"], ["homebrew-classes", "packs/homebrew/classes-0.18"]] ) {
  const SRC = path.join(ROOT, "packs/_source", packName);
  if ( !fs.existsSync(SRC) ) continue;
  let changed = false;
  for ( const file of fs.readdirSync(SRC).filter(f => f.endsWith(".json")) ) {
    const doc = JSON.parse(fs.readFileSync(path.join(SRC, file), "utf8"));
    const f = doc.type === "feat" && features[doc.system?.identifier];
    if ( !f ) continue;
    const choices = (f.mechanics ?? []).filter(m => m.type === "model-choice" && (byType[m.model] || m.model === "powers"));
    if ( !choices.length ) continue;
    doc.system.advancement = Object.fromEntries(Object.entries(doc.system.advancement ?? {})
      .filter(([, a]) => !a.flags?.[MODULE_ID]?.option));
    for ( const m of choices ) {
      const [k, a] = m.model === "powers"
        ? itemChoice(`${doc.system.identifier}.${m.model}`, m.label ?? "Powers", [], { count: m.selections ?? 1, allowDrops: true, type: "spell" })
        : itemChoice(`${doc.system.identifier}.${m.model}`, LABEL[m.model], byType[m.model], { count: m.selections ?? 1, type: "feat" });
      a.flags = { [MODULE_ID]: { option: true } };
      doc.system.advancement[k] = a;
    }
    fs.writeFileSync(path.join(SRC, file), `${JSON.stringify(doc, null, 2)}\n`);
    changed = true;
    patched++;
  }
  if ( changed ) {
    fs.rmSync(path.join(ROOT, outDir), { recursive: true, force: true });
    await compilePack(SRC, path.join(ROOT, outDir), { log: false });
  }
}
console.log(`class-options: ${n} options in ${Object.keys(byType).length} groups; ${patched} class features now offer a choice`);
