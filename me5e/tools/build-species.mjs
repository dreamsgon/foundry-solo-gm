import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-species.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.15";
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
   Species: race items (size, speed, senses, ability increases, traits granted,
   subspecies choice), variants as their own race items, subspecies and traits as
   feat items of the "race" type, and kett exalted lineages.
   ========================================================================== */
const PACK = "species";
const uuid = key => `Compendium.${MODULE_ID}.${PACK}.Item.${id(key)}`;
const powerUuid = slug => `Compendium.${MODULE_ID}.powers.Item.${id(`power.${slug}`)}`;
const featsUuidFolder = null;
const IMG = {
  race: "systems/dnd5e/icons/svg/items/race.svg",
  sub: "systems/dnd5e/icons/svg/items/race.svg",
  trait: "systems/dnd5e/icons/svg/items/feature.svg",
  lineage: "systems/dnd5e/icons/svg/items/feature.svg"
};
const SIZE = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };
const CONDITIONS = { disease: "diseased", diseases: "diseased", poison: "poisoned" };

const species = load("species");
const traits = load("traits");
const lineages = load("edges").filter(e => e.type === "exalted-lineages");
const byId = Object.fromEntries(species.map(s => [s.id, s]));

const folders = {
  species: folder(PACK, "Species", 0), variants: folder(PACK, "Variants", 1000),
  subspecies: folder(PACK, "Subspecies", 2000), traits: folder(PACK, "Species Traits", 3000),
  lineages: folder(PACK, "Exalted Lineages", 4000)
};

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
        else if ( m.model === "traits" ) add(itemGrant(owner, "Trait", (m.set ?? []).map(t => uuid(`trait.${t}`))));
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

function feat(key, name, html, mech, folderId, img, { requirements = "" } = {}) {
  const _id = id(key);
  const r = mechanics(key, mech, name);
  const system = {
    description: description(clean(html)), identifier: key.split(".").pop(), source: SOURCE,
    advancement: r.advancement, activities: r.activities, uses: r.uses ?? { max: "", spent: 0, recovery: [] },
    type: { value: "race", subtype: "" }, requirements, properties: [], crewed: false, enchant: {}, prerequisites: { level: null, repeatable: false }
  };
  const doc = baseItem(_id, name, "feat", img, folderId, system);
  doc.effects = [...r.effects, ...(r.speedFx.length ? [effect(key, "Speed", r.speedFx)] : [])]
    .map(e => ({ ...e, _key: `!items.effects!${_id}.${e._id}` }));
  return doc;
}

const DOCS_OUT = [];
const traitsFor = sid => traits.filter(t => (t.species ?? []).includes(sid));

// Traits
const traitDoc = {};
for ( const t of traits ) {
  const owners = (t.species ?? []).map(s => byId[s]?.name).filter(Boolean);
  const d = feat(`trait.${t.id}`, t.name, t.html, t.mechanics, folders.traits._id, IMG.trait, { requirements: owners.join(", ") });
  traitDoc[t.id] = d;
  DOCS_OUT.push(d);
}
// Exalted lineages
for ( const l of lineages ) {
  const name = l.name === "None" ? "Kett (Unexalted)" : l.name;
  DOCS_OUT.push(feat(`lineage.${l.id}`, name, l.html, l.mechanics, folders.lineages._id, IMG.lineage, { requirements: "Kett" }));
}

function sizeOf(s) {
  const m = /size is (\w+)/i.exec(s.size ?? "");
  return SIZE[m?.[1]?.toLowerCase()] ?? "med";
}

function speciesDescription(s, base) {
  const parts = [];
  if ( s.snippet ) parts.push(`<p><em>${s.snippet}</em></p>`);
  parts.push(clean(s.html));
  for ( const [k, label] of [["age", "Age"], ["alignment", "Alignment"], ["size", "Size"]] ) {
    const v = s[k] ?? base?.[k];
    if ( v ) parts.push(`<p><strong>${label}.</strong> ${v}</p>`);
  }
  const ts = traitsFor(s.id);
  if ( ts.length ) parts.push(`<h3>Traits</h3>${ts.map(t => `<p><strong>${t.name}.</strong> ${clean(t.html).replace(/^<p>|<\/p>$/g, "")}</p>`).join("")}`);
  return parts.join("\n");
}

// Subspecies (feat items) grouped by parent species
const subsOf = {};
for ( const s of species.filter(s => s.type === "subspecies") ) {
  const parent = byId[s.species];
  const group = parent?.subspecies?.name ?? "";
  const label = s.name.includes(parent?.name ?? "###") ? s.name : `${group ? `${group}: ` : ""}${s.name}`;
  const d = feat(`sub.${s.id}`, label, speciesDescription(s, parent), s.mechanics, folders.subspecies._id, IMG.sub,
    { requirements: parent?.name ?? "" });
  d.system.type.subtype = "";
  const tg = traitsFor(s.id).map(t => uuid(`trait.${t.id}`));
  if ( tg.length ) { const [k, v] = itemGrant(`sub.${s.id}`, "Traits", tg); d.system.advancement[k] = v; }
  (subsOf[s.species] ??= []).push(uuid(`sub.${s.id}`));
  DOCS_OUT.push(d);
}

// Species and variants (race items)
for ( const s of species.filter(s => !s.type || s.type === "variant") ) {
  const base = s.type === "variant" ? byId[s.species] : null;
  const name = base ? (s.name.toLowerCase().includes(base.name.toLowerCase()) ? s.name : `${base.name} (${s.name})`) : s.name;
  let mech = s.mechanics ?? [];
  if ( base && !mech.some(m => m.type.startsWith("asi")) ) mech = [...mech, ...(base.mechanics ?? []).filter(m => m.type.startsWith("asi"))];
  if ( base && !mech.some(m => m.type === "speed") ) mech = [...mech, ...(base.mechanics ?? []).filter(m => m.type === "speed")];
  const key = `species.${s.id}`;
  const speeds = {};
  for ( const m of mech.filter(m => m.type === "speed") ) speeds[m.speed] = m.distance;
  const r = mechanics(key, mech.filter(m => m.type !== "speed"), name);
  const advancement = { ...r.advancement };
  const [sk, sv] = adv(key, "Size", "Size", { sizes: [sizeOf(s.size ? s : base ?? s)] }, { level: 1, hint: s.size ?? base?.size ?? "" });
  advancement[sk] = sv;
  const tg = traitsFor(s.id).map(t => uuid(`trait.${t.id}`));
  if ( tg.length ) { const [k, v] = itemGrant(key, "Traits", tg); advancement[k] = v; }
  if ( s.subspecies && subsOf[s.id]?.length ) {
    const [k, v] = itemChoice(key, s.subspecies.name, subsOf[s.id], { type: "feat" });
    advancement[k] = v;
  }
  let html = speciesDescription(s, base);
  if ( s.subspecies?.html ) html += `<h3>${s.subspecies.name}</h3>${clean(s.subspecies.html)}`;
  const system = {
    description: description(html), identifier: s.id, source: SOURCE, advancement,
    movement: { speeds, units: "ft", hover: false, ignoredDifficultTerrain: [] },
    senses: { ranges: {}, units: "ft", special: "" },
    type: { value: s.id === "geth" || s.id === "unshackled-ai" ? "construct" : "humanoid", subtype: (base ?? s).name, custom: "" }
  };
  const doc = baseItem(id(key), name, "race", IMG.race, base ? folders.variants._id : folders.species._id, system,
    { flags: { group: s.group ?? base?.group ?? "", galaxy: s.galaxy ?? base?.galaxy ?? "" } });
  doc.effects = r.effects.map(e => ({ ...e, _key: `!items.effects!${doc._id}.${e._id}` }));
  DOCS_OUT.push(doc);
}

const n = await writePack(PACK, Object.values(folders), DOCS_OUT);
console.log(`species: ${n} (${DOCS_OUT.filter(d => d.type === "race").length} species/variants, ${Object.values(subsOf).flat().length} subspecies, ${traits.length} traits, ${lineages.length} lineages)`);
