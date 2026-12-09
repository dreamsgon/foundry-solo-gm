import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-bestiary.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.20";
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
   Bestiary: NPC actors with stats, shields, attacks (their ME5e weapons copied
   from the Weapons pack), save actions parsed from the text, innate powers
   copied from the Powers pack, reactions and legendary actions.
   ========================================================================== */
const PACK = "bestiary";
const readSource = dir => Object.fromEntries(fs.readdirSync(path.join(ROOT, "packs/_source", dir))
  .filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(ROOT, "packs/_source", dir, f), "utf8")))
  .filter(d => d.system?.identifier).map(d => [d.system.identifier, d]));
const WEAPONS_SRC = readSource("weapons");
const POWERS_SRC = readSource("powers");
const SIZES = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };
const ALIGN = { le: "Lawful Evil", ln: "Lawful Neutral", ce: "Chaotic Evil", ne: "Neutral Evil", nn: "Neutral", u: "Unaligned", tracker: "Any" };
const TYPE = { organic: "organic", synthetic: "synthetic", synorg: "synorg", organic_or_synthetic: "organic" };
const ICON = { organic: "systems/dnd5e/icons/svg/actors/npc.svg", synthetic: "systems/dnd5e/icons/svg/actors/npc.svg",
  synorg: "systems/dnd5e/icons/svg/actors/npc.svg", feature: "icons/svg/book.svg", action: "icons/svg/sword.svg",
  reaction: "icons/svg/shield.svg", legendary: "icons/svg/daze.svg", attack: "systems/dnd5e/icons/svg/items/weapon.svg",
  ranged: "systems/dnd5e/icons/svg/items/weapon.svg" };
const ABILITY_NAME = { strength: "str", dexterity: "dex", constitution: "con", intelligence: "int", wisdom: "wis", charisma: "cha" };
const titleCase = s => String(s).replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());

const bestiary = load("bestiary");
const folders = {};
const folderFor = unit => folders[unit] ??= { ...folder(PACK, titleCase(unit ?? "other").replace("N 7", "N7"), Object.keys(folders).length * 100), type: "Actor" };

const actId = (owner, key) => id(`${owner}.activity.${key}`);
const blankActivity = (owner, key, type, activation, extra = {}) => ({
  _id: actId(owner, key), type, name: "", img: "", sort: 0,
  activation: { type: activation.type, value: activation.value ?? 1, override: false, condition: "" },
  consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
  description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false }, effects: [],
  range: { override: false }, target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
  uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } }, ...extra
});
const part = (number, denomination, type, bonus = "") => ({ number: Number(number), denomination: Number(denomination), bonus,
  types: [type].filter(Boolean), custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } });

function usesFor(e) {
  if ( e.recharge ) return { max: "1", spent: 0, recovery: [{ period: "recharge", type: "recoverAll", formula: String([e.recharge].flat()[0]) }] };
  if ( e.perDay ) return { max: String(e.uses ?? e.perDay), spent: 0, recovery: [{ period: "day", type: "recoverAll" }] };
  return { max: "", spent: 0, recovery: [] };
}
const consumeUses = (a, uses) => { if ( uses.max ) a.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }]; };

/** Parse "DC 14 Dexterity saving throw ... 28 (8d6) necrotic damage ... half" into a save activity. */
function saveFromText(owner, key, text, activation) {
  const dc = /DC (\d+) (\w+) saving throw/i.exec(text);
  if ( !dc ) return null;
  const ability = ABILITY_NAME[dc[2].toLowerCase()];
  if ( !ability ) return null;
  const parts = [...text.matchAll(/\((\d+)d(\d+)(?:\s*([+-])\s*(\d+))?\)\s+(\w+)\s+damage/gi)]
    .map(m => part(m[1], m[2], m[5].toLowerCase(), m[3] ? `${m[3]}${m[4]}` : ""));
  const area = /(\d+)-?(?:foot|ft\.?)[- ]?(radius|cone|cube|line|sphere)/i.exec(text);
  return blankActivity(owner, key, "save", activation, {
    save: { ability: [ability], dc: { calculation: "", formula: dc[1] } },
    damage: { onSave: /half/i.test(text) ? "half" : "none", parts },
    target: { prompt: true, override: false, affects: { choice: false, type: "creature" },
      template: area ? { type: { radius: "radius", sphere: "sphere", cone: "cone", cube: "cube", line: "line" }[area[2].toLowerCase()],
        size: area[1], units: "ft", contiguous: false, count: "" } : { contiguous: false, units: "ft" } }
  });
}

function featureItem(owner, e, kind) {
  const key = `${owner}.${kind}.${e.id ?? e.name}`;
  const _id = id(key);
  const text = clean(e.text ?? e.hit ?? "");
  const activation = kind === "legendary" ? { type: "legendary", value: e.cost ?? 1 }
    : kind === "reaction" ? { type: "reaction" } : kind === "action" ? { type: "action" } : null;
  const uses = usesFor(e);
  const activities = {};
  if ( activation ) {
    const a = saveFromText(key, "save", text, activation) ?? blankActivity(key, "use", "utility", activation);
    consumeUses(a, uses);
    activities[a._id] = a;
  }
  const name = e.name ?? titleCase(e.id);
  const rech = e.recharge ? ` (Recharge ${[e.recharge].flat().join("–")})` : e.perDay ? ` (${e.perDay === true ? (e.uses ?? 1) : e.perDay}/Day)` : "";
  return baseItem(_id, name + (kind === "legendary" && e.cost > 1 ? ` (Costs ${e.cost} Actions)` : "") + rech, "feat",
    ICON[kind] ?? ICON.feature, null, {
      description: description(`<p>${text.replace(/^<p>|<\/p>$/g, "")}</p>`), identifier: e.id ?? "", source: SOURCE,
      activities, uses, type: { value: "monster", subtype: "" }, requirements: "", properties: [], advancement: {}
    });
}

function attackItem(owner, e) {
  const key = `${owner}.attack.${e.id}`;
  const _id = id(key);
  const ranged = e.attack === "ranged";
  const [first, ...rest] = (e.damage || []).map(d => part(d.dieCount, d.dieType, d.type, d.mod ? "@mod" : ""));
  const a = blankActivity(key, "attack", "attack", { type: "action" }, {
    attack: { ability: e.mod ?? "", bonus: "", critical: { threshold: null }, flat: false,
      type: { value: ranged ? "ranged" : "melee", classification: "weapon" } },
    damage: { critical: { bonus: "" }, includeBase: true, parts: rest },
    description: { chatFlavor: clean(e.hit ?? e.text ?? "").replace(/<[^>]+>/g, "") }
  });
  const uses = usesFor(e);
  consumeUses(a, uses);
  return baseItem(_id, e.name, "weapon", ranged ? ICON.ranged : ICON.attack, null, {
    description: description([e.target && e.target !== "one" ? `<p><em>Target:</em> ${e.target}.</p>` : "", e.hit ? `<p><em>Hit:</em> ${clean(e.hit)}</p>` : "",
      e.miss ? `<p><em>Miss:</em> ${clean(e.miss)}</p>` : "", e.text ? `<p>${clean(e.text)}</p>` : ""].join("")),
    identifier: e.id, source: SOURCE, quantity: 1, equipped: true, proficient: e.proficient === false ? 0 : 1,
    type: { value: "natural", baseItem: "" }, properties: [], uses,
    range: ranged ? { value: e.range ?? null, long: e.longRange ?? null, units: "ft", reach: null } : { value: null, long: null, units: "ft", reach: e.range && e.range > 5 ? e.range : null },
    damage: { base: first ?? part(1, 4, "bludgeoning"), versatile: { number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } } },
    activities: { [a._id]: a }
  });
}

function weaponRef(owner, e) {
  const src = WEAPONS_SRC[e.weaponId];
  if ( !src ) return null;
  const doc = structuredClone(src);
  doc._id = id(`${owner}.weapon.${e.weaponId}`);
  doc.folder = null;
  doc.system.equipped = true;
  doc.system.proficient = 1;
  delete doc._key;
  for ( const ef of doc.effects ?? [] ) delete ef._key;
  return doc;
}

function powerItems(owner, e) {
  const out = [];
  for ( const p of e.list ?? [] ) {
    const src = POWERS_SRC[p.id];
    if ( !src ) continue;
    const doc = structuredClone(src);
    doc._id = id(`${owner}.power.${p.id}`);
    doc.folder = null;
    delete doc._key;
    for ( const ef of doc.effects ?? [] ) delete ef._key;
    const atWill = p.perDay === "at_will" || !p.perDay;
    doc.system.method = atWill ? "atwill" : "innate";
    doc.system.prepared = 1;
    doc.system.ability = e.mod ?? "";
    if ( !atWill ) {
      doc.system.uses = { max: String(p.perDay), spent: 0, recovery: [{ period: "day", type: "recoverAll" }] };
      for ( const a of Object.values(doc.system.activities ?? {}) ) {
        a.consumption = { ...a.consumption, spellSlot: false,
          targets: [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }] };
      }
    }
    out.push(doc);
  }
  return out;
}

function npc(b) {
  const key = `npc.${b.id}`;
  const _id = id(key);
  const items = [];
  const irv = b.irv || {};
  const abilities = Object.fromEntries(ABILITIES.map(a => [a, { value: b.abilityScores?.[a] ?? 10,
    proficient: (b.savingThrows || []).includes(a) ? 1 : 0 }]));
  const skills = Object.fromEntries((b.skills || []).map(s => [SKILLS[s] ?? s, { value: 1 }]));
  const hp = b.hp ?? {};
  const conMod = Math.floor(((b.abilityScores?.con ?? 10) - 10) / 2);
  const hpMax = Math.max(1, Math.floor((hp.dieCount ?? 1) * ((hp.dieType ?? 8) + 1) / 2) + (hp.dieCount ?? 1) * conMod);
  const formula = `${hp.dieCount ?? 1}d${hp.dieType ?? 8}${conMod ? ` ${conMod > 0 ? "+" : "-"} ${Math.abs(conMod * (hp.dieCount ?? 1))}` : ""}`;
  const cr = Number(b.cr) / 1000;

  const E = b.entries ?? {};
  let legendaryText = "";
  for ( const f of E.features ?? [] ) {
    if ( f.list ) { items.push(featureItem(key, f, "feature")); items.push(...powerItems(key, f)); }
    else items.push(featureItem(key, f, "feature"));
  }
  for ( const a of E.actions ?? [] ) {
    if ( typeof a === "string" ) continue;
    if ( a.ref === "weapon" ) { const w = weaponRef(key, a); if ( w ) items.push(w); }
    else if ( a.attack && a.damage ) items.push(attackItem(key, a));
    else if ( a.list ) { items.push(featureItem(key, a, "action")); items.push(...powerItems(key, a)); }
    else items.push(featureItem(key, a, "action"));
  }
  for ( const r of E.reactions ?? [] ) if ( typeof r !== "string" ) items.push(featureItem(key, r, "reaction"));
  const leg = E.legendary;
  const legActions = Array.isArray(leg) ? leg.flatMap(l => l.actions ?? []) : (leg?.actions ?? []);
  legendaryText = Array.isArray(leg) ? leg.map(l => l.text).filter(Boolean).join(" ") : (leg?.text ?? "");
  for ( const l of legActions ) items.push(featureItem(key, l, "legendary"));
  for ( const i of items ) i._key = `!actors.items!${_id}.${i._id}`;
  for ( const i of items ) for ( const ef of i.effects ?? [] ) ef._key = `!actors.items.effects!${_id}.${i._id}.${ef._id}`;
  const powercasting = (E.features ?? []).concat(E.actions ?? []).find(f => f?.list)?.mod ?? "";

  const type = TYPE[b.type] ?? "organic";
  const shields = b.shields ? { max: b.shields.capacity ?? 0, regen: b.shields.regen ?? 0, value: b.shields.capacity ?? 0 } : null;
  const system = {
    abilities, skills,
    attributes: {
      ac: { flat: b.ac, calc: "natural", formula: "" },
      hp: { value: hpMax, max: hpMax, temp: null, tempmax: null, formula },
      movement: { speeds: Object.fromEntries(Object.entries(b.speed ?? { walk: 30 }).filter(([, v]) => typeof v === "number")), units: "ft", hover: false },
      senses: { ranges: Object.fromEntries(Object.entries(b.senses ?? {}).filter(([, v]) => typeof v === "number")), units: "ft", special: "" },
      spellcasting: powercasting
    },
    details: {
      biography: { value: clean(b.html ?? "") + (legendaryText ? `<h3>Legendary Actions</h3><p>${clean(legendaryText)}</p>` : ""), public: "" },
      alignment: ALIGN[b.alignment] ?? "", type: { value: type, subtype: titleCase(b.unit ?? ""), swarm: "", custom: "" },
      cr, environment: ""
    },
    traits: {
      size: SIZES[b.size] ?? "med",
      di: { value: irv.damImm ?? [], bypasses: [], custom: "" }, dr: { value: irv.res ?? [], bypasses: [], custom: "" },
      dv: { value: irv.vul ?? [], bypasses: [], custom: "" }, ci: { value: irv.conImm ?? [], custom: "" },
      languages: { value: [], custom: "" }
    },
    resources: { legact: { value: legActions.length ? 3 : 0, max: legActions.length ? 3 : 0 }, legres: { value: 0, max: 0 }, lair: { value: false, initiative: null } },
    source: { ...SOURCE, custom: b.author ? `Mass Effect 5e homebrew by ${b.author}` : SOURCE.custom }
  };
  const tokenSize = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 }[system.traits.size] ?? 1;
  return {
    _id, name: b.name, type: "npc", img: ICON[type], folder: folderFor(b.unit)._id, system, items, effects: [],
    flags: { [MODULE_ID]: shields ? { shields } : {} },
    prototypeToken: { name: b.name, displayName: 20, actorLink: false, width: tokenSize, height: tokenSize, disposition: -1,
      displayBars: 20, bar1: { attribute: "attributes.hp" }, bar2: { attribute: shields ? "attributes.shields" : null },
      texture: { src: ICON[type] } },
    ownership: { default: 0 }, _stats: stats(), sort: 0, _key: `!actors!${_id}`
  };
}

const actors = bestiary.map(npc);
const n = await writePack(PACK, Object.values(folders), actors);
const stat = { weapons: 0, attacks: 0, saves: 0, powers: 0 };
for ( const a of actors ) for ( const i of a.items ) {
  if ( i.type === "weapon" && i.system.type?.value !== "natural" ) stat.weapons++;
  else if ( i.type === "weapon" ) stat.attacks++;
  else if ( i.type === "spell" ) stat.powers++;
  else if ( Object.values(i.system.activities ?? {}).some(x => x.type === "save") ) stat.saves++;
}
console.log(`bestiary: ${n} NPCs`, stat);
