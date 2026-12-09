/**
 * Build the item compendiums from the Mass Effect 5e data repository (rendered docs in docs/<version>/en):
 *   Official: Weapons, Armor, Gear, Mods.
 *   Homebrew Extras: n7.world items credited to an author, plus "ME1 Arsenal": tiered (I-X) weapons, armor and
 *   upgrades by manufacturer, in the style of Mass Effect 1. The ME1 Arsenal stats are our own homebrew.
 *
 * Usage: node tools/build-items.mjs <path-to-masseffect-5e-data> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-items.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));
const { syncPropertyActivities } = await import("../scripts/weapon-props.mjs");
const { ME1_WEAPONS, ME1_ARMOR } = await import("./me1-data.mjs");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.12";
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
const HB_SOURCE = { custom: "ME1 Arsenal (homebrew)", book: "Homebrew", page: "", license: "", rules: "2014", revision: 1 };
const titleCase = s => String(s ?? "").replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());

function clean(html) {
  return String(html ?? "")
    .replace(/<me-distance\s+length="(\d+)"(\s+adj)?(\s+abbr)?\s*\/>/g, (_, n, adj, abbr) => adj ? `${n}-foot` : `${n} ${abbr ? "ft." : "feet"}`)
    .replace(/<me-condition\s+id="([^"]+)"[^>]*\/>/g, "$1")
    .replace(/<me-weight\s+amount="(\d+)"[^>]*\/>/g, "$1 kg")
    .replace(/<me-[a-z-]+[^>]*\/>/g, "")
    .replace(/<nuxt-link[^>]*>([\s\S]*?)<\/nuxt-link>/g, "$1")
    .replace(/<\/?v-[a-z-]+[^>]*>/g, "")
    .replace(/<template[^>]*>|<\/template>/g, "")
    .replace(/<a href="\/[^"]*">([^<]*)<\/a>/g, "$1")
    .replace(/<div class="hr"><\/div>/g, "<hr>")
    .trim();
}
const signed = n => (n >= 0 ? `+${n}` : `${n}`);
const ch = (key, value, type = "add") => ({ key, type, value: String(value), priority: null });
const para = html => /^\s*</.test(html) ? html : `<p>${html}</p>`;

const RARITY = { common: "common", uncommon: "uncommon", rare: "rare", spectre: "veryRare", legendary: "legendary" };
const PROPS = {
  "two-handed": "two", light: "lgt", heavy: "hvy", finesse: "fin", versatile: "ver", thrown: "thr", reach: "rch",
  "burst-fire": "bst", "hip-fire": "hip", "double-tap": "dtp", recoil: "rcl", silent: "quiet", arc: "arc", vented: "vnt"
};
const WEAPON_TYPE = { assault_rifle: "assaultRifle", heavy_pistol: "heavyPistol", smg: "smg", shotgun: "shotgun",
  sniper_rifle: "sniperRifle", melee: "melee", heavy_weapon: "heavyWeapon" };
const WEAPON_LABEL = { assault_rifle: "Assault Rifles", heavy_pistol: "Heavy Pistols", smg: "SMGs", shotgun: "Shotguns",
  sniper_rifle: "Sniper Rifles", melee: "Melee Weapons", heavy_weapon: "Heavy Weapons" };
const ICON = {
  melee: "icons/svg/sword.svg", ranged: "icons/svg/target.svg", heavy: "icons/svg/fire.svg", armor: "icons/svg/shield.svg",
  mod: "icons/svg/clockwork.svg", grenade: "icons/svg/hazard.svg", medigel: "icons/svg/heal.svg", clip: "icons/svg/thrust.svg",
  program: "icons/svg/lightning.svg", gel: "icons/svg/regen.svg", device: "icons/svg/aura.svg", tool: "icons/svg/item-bag.svg"
};
const DAMAGE_TYPES = new Set(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison",
  "psychic", "radiant", "slashing", "thunder"]);
const SKILLS = {
  acrobatics: "acr", athletics: "ath", deception: "dec", electronics: "ele", engineering: "eng", history: "his",
  insight: "ins", intimidation: "itm", investigation: "inv", medicine: "med", perception: "prc", performance: "prf",
  persuasion: "per", science: "sci", "sleight-of-hand": "slt", stealth: "ste", survival: "sur", "vehicle-handling": "veh"
};

/* ---------- Document helpers ---------- */
function effect(owner, name, changes) {
  const _id = id(`${owner}.effect.${name}`);
  return {
    _id, name, img: "icons/svg/upgrade.svg", type: "base", system: { changes }, disabled: false, transfer: true,
    duration: { value: null, units: "seconds", expiry: null, expired: false },
    description: "", origin: null, tint: "#ffffff", statuses: [], sort: 0, flags: {}, _stats: stats(),
    _key: `!items.effects!${owner}.${_id}`
  };
}
const change = (key, value, type = "add") => ({ key, type, value: String(value), priority: null });

function damagePart(d, bonus = "") {
  if ( !d?.dieCount || !d?.dieType ) return null;
  const type = d.type ?? d.tpe;
  const b = [bonus, d.bonus?.type === "flat" ? String(d.bonus.value) : ""].filter(Boolean).join(" + ");
  return { number: d.dieCount, denomination: d.dieType, bonus: b, types: DAMAGE_TYPES.has(type) ? [type] : [],
    custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } };
}

const BASE_ACTIVITY = () => ({
  _id: "me5eactivity0000", sort: 0, name: "", img: "",
  activation: { type: "action", value: 1, override: false, condition: "" },
  consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
  description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false }, effects: [],
  range: { override: false },
  target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
  uses: { spent: 0, recovery: [], max: "" },
  visibility: { requireMagic: false, level: { min: null, max: null } }
});
const ACTIVATION = { action: "action", "bonus-action": "bonus", reaction: "reaction", other: "special" };
const consumeUses = { type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } };

function attackActivity({ melee = false, bonus = "", threshold = null, parts = [] } = {}) {
  return { ...BASE_ACTIVITY(), type: "attack",
    attack: { ability: "", bonus, critical: { threshold }, flat: false, type: { value: melee ? "melee" : "ranged", classification: "weapon" } },
    damage: { critical: { bonus: "" }, includeBase: true, parts } };
}
/** An activity from an n7.world "action" mechanic (grenades, heavy weapons, programs, medi-gel). */
function mechanicActivity(m, { consume = false, heal = false } = {}) {
  const a = BASE_ACTIVITY();
  a.activation.type = ACTIVATION[m.type] ?? "action";
  if ( consume ) a.consumption.targets = [consumeUses];
  if ( m.range?.short ) a.range = { value: String(m.range.short), units: "ft", override: true };
  if ( m.range?.aoe ) a.target = { prompt: true, override: true,
    template: { contiguous: false, units: "ft", type: m.range.aoe.type === "cube" ? "cube" : m.range.aoe.type === "cone" ? "cone" : "radius",
      size: String(m.range.aoe.type === "sphere" ? m.range.aoe.size : m.range.aoe.size), count: "1" },
    affects: { choice: false, type: "creature" } };
  const parts = (m.damage ?? []).map(d => damagePart(d)).filter(Boolean);
  if ( heal ) {
    const d = m.damage?.[0];
    return { ...a, type: "heal", range: { units: "touch", override: true },
      healing: { number: d?.dieCount ?? null, denomination: d?.dieType ?? null,
        bonus: d?.bonus?.type === "flat" ? String(d.bonus.value) : "", types: ["healing"],
        custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } } };
  }
  if ( m.dc?.save ) return { ...a, type: "save",
    damage: { onSave: "half", parts },
    save: { ability: [m.dc.save], dc: { calculation: "", formula: String(m.dc.base ?? 10) } } };
  if ( parts.length && m.layout === "attack" && !m.range?.aoe ) return { ...a, type: "attack",
    attack: { ability: "", bonus: "", critical: { threshold: null }, flat: false, type: { value: "ranged", classification: "weapon" } },
    damage: { critical: { bonus: "" }, includeBase: false, parts } };
  if ( parts.length ) return { ...a, type: "damage", damage: { critical: { allow: false, bonus: "" }, parts } };
  return { ...a, type: "utility", description: { chatFlavor: String(m.shortDesc ?? "").replace(/<[^>]+>/g, "") },
    roll: { formula: "", name: "", prompt: false, visible: false } };
}
function usesFrom(resource, charges) {
  if ( !resource && !charges ) return { max: "", spent: 0, recovery: [] };
  const max = charges ? String(charges) : resource?.max?.type === "flat" ? String(resource.max.value)
    : resource?.max?.type === "proficiency" ? "@prof" : "1";
  const period = { short: "sr", long: "lr" }[resource?.reset];
  return { max, spent: 0, recovery: period ? [{ period, type: "recoverAll" }] : [] };
}

function item(key, name, type, img, folder, system, { flags = {}, effects = [], source = SOURCE } = {}) {
  const _id = id(key);
  return { _id, name: name.trim(), type, img, folder, system: { source, identified: true, ...system },
    effects: effects.map(e => ({ ...e, _key: `!items.effects!${_id}.${e._id}` })),
    flags: { [MODULE_ID]: flags }, _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}` };
}
const physical = ({ cost = 0, weight = 0, rarity = "", quantity = 1 }) => ({
  quantity, weight: { value: Number(weight) || 0, units: "kg" }, price: { value: Number(cost) || 0, denomination: "cr" },
  rarity: RARITY[rarity] ?? "", attunement: "", equipped: false, container: null
});
const description = html => ({ value: html, chat: "" });

/* ---------- Mechanics shared by armor, programs and devices ---------- */
function equipmentMechanics(owner, mechanics) {
  const effects = [];
  const flags = {};
  let activity = null;
  let uses = null;
  let acBonus = 0;
  for ( const m of mechanics ?? [] ) {
    switch ( m.type ) {
      case "shields":
        flags.shields = { max: (flags.shields?.max ?? 0) + (m.capacity?.value ?? 0), regen: (flags.shields?.regen ?? 0) + (m.regen?.value ?? 0) };
        break;
      case "ac": if ( m.bonus?.type === "flat" ) acBonus += m.bonus.value; break;
      case "resistance":
        effects.push(effect(owner, `Resistance (${m.value})`, [change("system.traits.dr.value", m.value)])); break;
      case "speed-bonus":
        if ( m.bonus?.type === "flat" ) effects.push(effect(owner, "Speed Bonus",
          (m.value ?? ["walk"]).map(s => change(`system.attributes.movement.${s}`, m.bonus.value)))); break;
      case "sense":
        effects.push(effect(owner, m.sense, [change(`system.attributes.senses.ranges.${m.sense}`, m.distance, "upgrade")])); break;
      case "initiative":
        if ( m.effect?.bonus?.type === "flat" ) effects.push(effect(owner, "Initiative Bonus",
          [change("system.attributes.init.bonus", m.effect.bonus.value)])); break;
      case "condition-immunity":
        if ( m.value ) effects.push(effect(owner, `Immunity (${m.value})`, [change("system.traits.ci.value", m.value)])); break;
      case "action": case "bonus-action": case "reaction": case "other":
        if ( m.type === "other" && !m.resource ) break;
        activity ??= mechanicActivity(m, { consume: !!m.resource });
        uses ??= m.resource ? usesFrom(m.resource) : null;
        break;
    }
  }
  return { effects, flags, activity, uses, acBonus };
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
  // Keep parent folders of used folders.
  let grew = true;
  while ( grew ) {
    grew = false;
    for ( const f of folders ) if ( used.has(f._id) && f.folder && !used.has(f.folder) ) { used.add(f.folder); grew = true; }
  }
  for ( const doc of [...folders.filter(f => used.has(f._id)), ...docs] ) {
    const slug = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
    fs.writeFileSync(path.join(SRC, `${slug}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
  }
  await compilePack(SRC, out, { log: false });
  return docs.length;
}
function folderFactory(pack) {
  const list = [];
  const byKey = {};
  const get = (name, parent = null, sort = 0) => {
    const key = `${parent ?? ""}/${name}`;
    if ( byKey[key] ) return byKey[key]._id;
    const _id = id(`${pack}.folder.${key}`);
    const f = { _id, name, type: "Item", folder: parent, sorting: "a", sort, color: null, description: "", flags: {},
      _stats: stats(), _key: `!folders!${_id}` };
    byKey[key] = f;
    list.push(f);
    return _id;
  };
  return { get, list };
}

/* ================================================================== */
/*  Official                                                          */
/* ================================================================== */
const MANUFACTURER = s => titleCase(s).replace(/\bStg\b/, "STG");

/* ---------- Weapons ---------- */
function weaponFromData(w, folderId, { source = SOURCE, keyPrefix = "weapon" } = {}) {
  const melee = w.type === "melee";
  const props = (w.properties ?? []).map(p => PROPS[p]).filter(Boolean);
  const base = damagePart(w.damage) ?? { number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" },
    scaling: { mode: "", number: null, formula: "" } };
  const versatile = w.versatile ? damagePart(w.versatile) : { number: null, denomination: null, bonus: "", types: [],
    custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } };
  const extra = (w.addDamages ?? []).map(d => damagePart(d)).filter(Boolean);
  const act = attackActivity({ melee, parts: extra });
  const heat = Number(w.heat) || 0;
  const head = [w.manufacturer ? `<p><em>${MANUFACTURER(w.manufacturer)}</em>${w.andromeda ? " · Andromeda" : ""}</p>` : "",
    w.author ? `<p><em>Homebrew by ${w.author}.</em></p>` : "", heat ? `<p><strong>Heat:</strong> ${heat}</p>` : ""].join("");
  const doc = item(`${keyPrefix}.${w.id}`, w.name, "weapon", melee ? ICON.melee : ICON.ranged, folderId, {
    description: description(head + clean(w.html)), source, identifier: w.id,
    ...physical(w), proficient: null, cover: null, crewed: false, hp: { value: null, max: null, dt: null, conditions: "" },
    range: melee ? { value: null, long: null, reach: (w.range?.short ?? 5) > 5 ? w.range.short : null, units: "ft" }
      : { value: w.range?.short ?? null, long: w.range?.long ?? null, reach: null, units: "ft" },
    uses: { max: "", spent: 0, recovery: [] }, damage: { base, versatile }, armor: { value: null },
    type: { value: WEAPON_TYPE[w.type] ?? "melee", baseItem: "" }, magicalBonus: null, properties: props,
    activities: { [act._id]: act }, mastery: ""
  }, { source, flags: { ...(heat ? { heat: { max: heat, value: heat } } : {}), slots: w.slots ?? null,
    ...((w.properties ?? []).includes("special") ? { special: true } : {}) } });
  syncPropertyActivities(doc.system);
  return doc;
}

const weapons = load("weapons");
const W = folderFactory("weapons");
const HB = folderFactory("homebrew-items");
const weaponDocs = [];
const homebrewDocs = [];
const hbN7 = HB.get("n7.world Homebrew", null, 0);
for ( const w of weapons ) {
  if ( w.author ) homebrewDocs.push(weaponFromData(w, HB.get(WEAPON_LABEL[w.type], hbN7)));
  else weaponDocs.push(weaponFromData(w, W.get(WEAPON_LABEL[w.type])));
}

/* ---------- Armor ---------- */
const PLACEMENT = { head: "head", chest: "chest", arms: "arms", legs: "legs", body_armor: "body" };
const EQUIP_TYPE = { head: "me5eHead", chest: "me5eChest", arms: "me5eArms", legs: "me5eLegs", body: "me5eBody" };
const PLACEMENT_LABEL = { head: "Head", chest: "Chest", arms: "Arms", legs: "Legs", body: "Body Armor" };
const setBonuses = Object.fromEntries(load("set-bonuses").map(s => [s.id, s]));
function armorDoc({ key, name, placement, weight, rarity, cost, html, mechanics = [], folder, source = SOURCE, extraFlags = {},
  extraEffects = [], acBonus: bonusAc = 0 }) {
  const owner = id(key);
  const { effects, flags, activity, uses, acBonus } = equipmentMechanics(owner, mechanics);
  return item(key, name, "equipment", ICON.armor, folder, {
    description: description(html), identifier: key.split(".").pop(),
    ...physical({ cost, rarity }), armor: { value: null, dex: null, magicalBonus: null }, strength: null,
    type: { value: EQUIP_TYPE[placement], baseItem: "" }, properties: [], proficient: null, cover: null, crewed: false,
    hp: { value: null, max: null, dt: null, conditions: "" }, speed: { value: null, conditions: "" },
    uses: uses ?? { max: "", spent: 0, recovery: [] }, activities: activity ? { [activity._id]: activity } : {}
  }, { source, effects: [...effects, ...extraEffects],
    flags: { armor: { placement, weight, bonus: acBonus + bonusAc }, ...(flags.shields ? { shields: flags.shields } : {}), ...extraFlags } });
}
const A = folderFactory("armor");
const armorDocs = load("armor").map(a => {
  const placement = PLACEMENT[a.placement];
  const set = a.set ? setBonuses[a.set] : null;
  const setHtml = set ? `<h3>${titleCase(a.set)} Set (${set.max} pieces)</h3><ul>${set.bonuses.map(b =>
    `<li><strong>${b.threshold} pieces:</strong> ${clean(b.text)}</li>`).join("")}</ul>` : "";
  const html = `<p><em>${titleCase(a.type)} ${PLACEMENT_LABEL[placement].toLowerCase()} · ${MANUFACTURER(a.manufacturer)}</em></p>`
    + (a.flavor ? `<blockquote>${a.flavor}</blockquote>` : "") + clean(a.html) + setHtml;
  return armorDoc({ key: `armor.${a.id}`, name: a.name, placement, weight: a.type, rarity: a.rarity, cost: a.cost, html,
    mechanics: a.mechanics, folder: A.get(PLACEMENT_LABEL[placement], A.get(titleCase(a.type))),
    extraFlags: a.set ? { set: a.set } : {} });
});

/* ---------- Mods ---------- */
const MOD_HOWTO = "<p><em>To install:</em> put the mod in the inventory of the character who owns the weapon or armor, then "
  + "right-click that weapon or armor and choose <strong>Install Mod</strong>. Right-click again to remove it.</p>";
const isWeaponLimit = l => !l || l.model === "weapon" || l.models?.includes("weapon") || l.type === "melee";
function me5eModFx(m) {
  const fx = { changes: [] };
  const add = (k, n) => { if ( n ) fx[k] = (fx[k] ?? 0) + n; };
  const armorMod = m.type === "armor";
  for ( const k of m.mechanics ?? [] ) {
    const flat = k.bonus?.type === "flat" ? k.bonus.value : 0;
    switch ( k.type ) {
      case "attack-augment": {
        if ( !isWeaponLimit(k.attackLimit) ) break;
        const hit = k.augmentTypes?.includes("hit");
        const dmg = k.augmentTypes?.includes("damage");
        if ( armorMod ) {
          // Armor mods that boost weapon attacks become actor bonuses.
          const kinds = k.attackLimit?.type === "melee" ? ["mwak"] : ["mwak", "rwak"];
          for ( const w of kinds ) {
            if ( hit && flat ) fx.changes.push(ch(`system.bonuses.${w}.attack`, signed(flat)));
            if ( dmg && flat ) fx.changes.push(ch(`system.bonuses.${w}.damage`, signed(flat)));
          }
          break;
        }
        if ( hit ) add("attack", flat);
        if ( dmg ) add("damage", flat);
        if ( k.crit ) fx.crit = k.crit;
        if ( k.dieIncrease ) add("dieStep", k.dieIncrease);
        break;
      }
      case "weapon-heat-increase":
        add("heatAdd", k.value ?? 0);
        add("heatPct", Math.round((k.multiplier ?? 0) * 100));
        break;
      case "adjust-weapon-props":
        fx.addProps = (k.add ?? []).map(p => PROPS[p]).filter(Boolean);
        fx.removeProps = (k.remove ?? []).map(p => PROPS[p]).filter(Boolean);
        break;
      case "weapon-augment": {
        const d = k.addDamage?.[0];
        if ( k.toggle ) {
          (fx.conditional ??= []).push({ label: `${k.name ?? m.name} (on)`, damageType: k.damageType ?? null,
            number: d?.dieCount ?? null, denomination: d?.dieType ?? null, type: d?.type ?? null,
            heatCost: Math.max(0, (k.heatConsumption ?? 1) - 1), attack: k.hitBonus ?? 0 });
          break;
        }
        if ( k.damageType ) fx.damageType = k.damageType;
        if ( d ) (fx.dice ??= []).push({ number: d.dieCount, denomination: d.dieType, type: d.type });
        if ( k.heatConsumption ) add("heatCost", k.heatConsumption - 1);
        if ( k.shortRangeMax ) fx.rangeMax = { value: k.shortRangeMax, long: k.longRangeMax ?? null };
        if ( k.shortRangeMultiplier ) add("rangePct", Math.round((k.shortRangeMultiplier - 1) * 100));
        add("attack", k.hitBonus ?? 0);
        break;
      }
      case "shields": add("shields", k.capacity?.value ?? 0); add("regen", k.regen?.value ?? 0); break;
      case "ac": add("ac", flat); break;
      case "resistance": case "poison": fx.changes.push(ch("system.traits.dr.value", k.value)); break;
      case "speed-bonus": for ( const s of k.value ?? ["walk"] ) fx.changes.push(ch(`system.attributes.movement.${s}`, flat)); break;
      case "sense": fx.changes.push(ch(`system.attributes.senses.ranges.${k.sense}`, k.distance, "upgrade")); break;
      case "initiative": if ( k.effect?.type === "advantage" ) fx.changes.push(ch("system.attributes.init.roll.mode", 1)); break;
      case "skill-check": {
        const sk = SKILLS[k.value];
        if ( sk && k.effect?.type === "bonus" && k.effect.bonus?.type === "flat" )
          fx.changes.push(ch(`system.skills.${sk}.bonuses.check`, k.effect.bonus.value));
        break;
      }
      case "condition-immunity": if ( !k.note ) fx.changes.push(ch("system.traits.ci.value", k.value)); break;
      case "hp": if ( k.bonus?.type === "level" ) fx.changes.push(ch("system.attributes.hp.bonuses.level", 1)); break;
    }
  }
  if ( !fx.changes.length ) delete fx.changes;
  return fx;
}
const M = folderFactory("mods");
const modDocs = load("mods").map(m => {
  const subtype = m.placement === "ammo" ? "ammo" : m.type;
  const html = `<p><em>${titleCase(m.type)} mod · ${titleCase(m.placement)} · ${MANUFACTURER(m.manufacturer)}</em></p>`
    + `<p><strong>Fits:</strong> ${(m.availability ?? []).map(titleCase).join(", ")}</p>`
    + (m.flavor ? `<blockquote>${m.flavor}</blockquote>` : "") + clean(m.html) + MOD_HOWTO;
  return item(`mod.${m.id}`, m.name, "loot", ICON.mod, M.get(titleCase(m.placement), M.get(`${titleCase(m.type)} Mods`)), {
    description: description(html), identifier: m.id, ...physical(m), type: { value: "me5eMod", subtype }, properties: []
  }, { flags: { mod: { type: m.type, placement: m.placement, availability: m.availability, fx: me5eModFx(m) } } });
});

/* ---------- Gear ---------- */
const G = folderFactory("gear");
const { ME5E_TOOLS } = await import(path.join(ROOT, "scripts/tools-data.mjs"));
const knownTools = new Set(Object.values(ME5E_TOOLS).map(t => t.id));
const gearDocs = [];
for ( const g of load("gear") ) {
  const subs = g.subsets?.length ? g.subsets : [g];
  for ( const s of subs ) {
    const m = s.mechanics?.[0] ?? g.mechanics?.[0];
    const html = para(clean(s.html ?? g.html));
    const base = { ...physical({ cost: s.cost ?? g.cost, weight: g.weight, rarity: s.rarity ?? g.rarity }), identifier: s.id ?? g.id,
      description: description(html) };
    switch ( g.type ) {
      case "grenade": case "medi_gel": case "omni_gel": case "ammo": {
        const heal = g.type === "medi_gel";
        const act = m ? mechanicActivity(m, { consume: true, heal }) : null;
        const [value, subtype] = { grenade: ["grenade", ""], medi_gel: ["medigel", ""], omni_gel: ["omnigel", ""],
          ammo: ["ammo", /thermal/i.test(g.name) ? "thermalClip" : ""] }[g.type];
        gearDocs.push(item(`gear.${s.id ?? g.id}`, s.name ?? g.name, "consumable",
          { grenade: ICON.grenade, medi_gel: ICON.medigel, omni_gel: ICON.gel, ammo: ICON.clip }[g.type],
          G.get({ grenade: "Grenades & Mines", medi_gel: "Medi-gel", omni_gel: "Supplies", ammo: "Supplies" }[g.type]), {
            ...base, type: { value, subtype }, properties: [], magicalBonus: null, damage: { base: { number: null, denomination: null,
              bonus: "", types: [], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } },
              replace: false },
            uses: act ? { max: "1", spent: 0, recovery: [], autoDestroy: true } : { max: "", spent: 0, recovery: [] },
            activities: act ? { [act._id]: act } : {}
          }));
        break;
      }
      case "heavy_weapon": {
        const act = m ? mechanicActivity(m, { consume: true }) : attackActivity();
        gearDocs.push(item(`gear.${g.id}`, g.name, "weapon", ICON.heavy, G.get("Heavy Weapons"), {
          ...base, proficient: null, cover: null, crewed: false, hp: { value: null, max: null, dt: null, conditions: "" },
          range: { value: m?.range?.short ?? null, long: null, reach: null, units: "ft" },
          uses: usesFrom(m?.resource, g.charges), armor: { value: null },
          damage: { base: { number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" },
            scaling: { mode: "", number: null, formula: "" } }, versatile: { number: null, denomination: null, bonus: "", types: [],
            custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } } },
          type: { value: "heavyWeapon", baseItem: "" }, magicalBonus: null, properties: ["two"], activities: { [act._id]: act }, mastery: ""
        }));
        break;
      }
      case "omni_tool_program": case "device": case "shield": {
        const owner = id(`gear.${s.id ?? g.id}`);
        const { effects, flags, activity, uses, acBonus } = equipmentMechanics(owner, s.mechanics ?? g.mechanics);
        const shield = g.type === "shield";
        if ( acBonus && !shield ) effects.push(effect(owner, "AC Bonus", [change("system.attributes.ac.bonus", `+${acBonus}`)]));
        gearDocs.push(item(`gear.${s.id ?? g.id}`, s.name ?? g.name, "equipment",
          shield ? ICON.armor : g.type === "device" ? ICON.device : ICON.program,
          G.get({ omni_tool_program: "Omni-tool Programs", device: "Shield Generators", shield: "Shields" }[g.type]), {
            ...base, armor: { value: shield ? acBonus : null, dex: null, magicalBonus: null }, strength: null,
            type: { value: shield ? "shield" : g.type === "device" ? "me5eDevice" : "me5eProgram", baseItem: "" },
            properties: [], proficient: null, cover: null, crewed: false, hp: { value: null, max: null, dt: null, conditions: "" },
            speed: { value: null, conditions: "" }, uses: uses ?? { max: "", spent: 0, recovery: [] },
            activities: activity ? { [activity._id]: activity } : {}
          }, { effects, flags: flags.shields ? { shields: flags.shields } : {} }));
        break;
      }
      case "tool": {
        if ( g.subType !== "gaming_set" ) break; // kits are in the Tools compendium
        gearDocs.push(item(`gear.${g.id}`, g.name, "tool", ICON.tool, G.get("Games"), {
          ...base, ability: "wis", bonus: "", chatFlavor: "", proficient: null, properties: [],
          type: { value: "game", baseItem: "gaming" }, activities: {}
        }));
        break;
      }
    }
  }
}

/* ================================================================== */
/*  Homebrew: ME1 Arsenal (the original Mass Effect 1 items)          */
/* ================================================================== */
const TIERS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const TIER_RARITY = ["common", "common", "uncommon", "uncommon", "rare", "rare", "rare", "spectre", "spectre", "legendary"];
const TIER_PRICE = [1500, 3000, 6000, 10000, 16000, 24000, 34000, 48000, 66000, 90000];
const TIER_NOTE = "<p><em>ME1 Arsenal (homebrew).</em> The Mass Effect 1 armory converted to ME5e: every model comes in "
  + "tiers I to X. As a guide, tiers I-II suit levels 1-4, III-IV levels 5-8, V-VII levels 9-14, VIII-IX levels 15-18 and "
  + "X levels 19-20. Stats are derived from each model's ME1 damage, heat and accuracy.</p>";
const ME1 = HB.get("ME1 Arsenal", null, 1000);
const round50 = n => Math.round(n / 50) * 50;
const round5 = n => Math.round(n / 5) * 5;
const lerp = (a, b, t) => a + ((b - a) * t);
const RANGED = ["assault_rifle", "heavy_pistol", "shotgun", "sniper_rifle", "smg"];

/* ---------- Weapons ---------- */
const ME1_TYPE = {
  heavy_pistol: { dice: [[1, 6], [1, 8], [1, 10], [2, 6], [2, 8]], heat: [6, 12], props: ["light", "double-tap"],
    range: { short: 60, long: 180 }, price: 1, weight: 2 },
  shotgun: { dice: [[2, 6], [2, 8], [2, 10], [3, 8], [3, 10]], heat: [2, 6], props: ["two-handed", "hip-fire", "recoil"],
    range: { short: 15, long: 30 }, price: 1.2, weight: 4 },
  assault_rifle: { dice: [[1, 10], [2, 6], [2, 8], [2, 10], [3, 8]], heat: [6, 14], props: ["two-handed", "burst-fire"],
    range: { short: 60, long: 180 }, price: 1.4, weight: 5 },
  sniper_rifle: { dice: [[2, 6], [2, 8], [2, 10], [2, 12], [3, 10]], heat: [1, 4], props: ["two-handed"],
    range: { short: 300, long: 900 }, price: 1.5, weight: 6 }
};
const ME1_SINGULAR = { heavy_pistol: "Pistol", shotgun: "Shotgun", assault_rifle: "Assault Rifle", sniper_rifle: "Sniper Rifle" };
const ME1_NAME_COUNT = {};
for ( const list of Object.values(ME1_WEAPONS) ) for ( const w of list ) ME1_NAME_COUNT[w[0]] = (ME1_NAME_COUNT[w[0]] ?? 0) + 1;
for ( const [type, list] of Object.entries(ME1_WEAPONS) ) {
  const cfg = ME1_TYPE[type];
  const dMin = Math.min(...list.map(w => w[2]));
  const dMax = Math.max(...list.map(w => w[2]));
  const oMin = Math.min(...list.map(w => w[4]));
  const oMax = Math.max(...list.map(w => w[4]));
  for ( const [name, maker, dI, dX, oI, oX, aI, aX] of list ) {
    const di = Math.min(4, Math.floor(((dI - dMin) / ((dMax - dMin) || 1)) * 5));
    const [number, denomination] = cfg.dice[di];
    const dmgMax = Math.min(3, Math.max(1, Math.round(((dX / dI) - 1) * 3)));
    const heatI = Math.round(lerp(cfg.heat[0], cfg.heat[1], (oI - oMin) / ((oMax - oMin) || 1)));
    const acc = (aI + aX) / 2;
    const accMod = acc >= 85 ? 2 : acc >= 70 ? 1 : acc >= 40 ? 0 : -1;
    const spectre = maker === "Spectre Gear";
    const geth = maker === "Geth Armory";
    const master = /Master/.test(name);
    const props = [...cfg.props, ...(maker === "Rosenkov Materials" ? ["heavy"] : [])];
    const folder = HB.get(maker, HB.get(WEAPON_LABEL[type], ME1));
    TIERS.forEach((tier, i) => {
      const t = i / 9;
      const dmgBonus = Math.round(dmgMax * t);
      const atk = accMod + Math.floor(i / 4);
      const heat = Math.max(1, Math.round(heatI * lerp(1, oX / oI, t)));
      const rarity = spectre ? TIER_RARITY[Math.min(9, i + 2)] : TIER_RARITY[i];
      const notes = [];
      if ( geth ) notes.push("Geth Armory weapons accept no mods or upgrades.");
      if ( spectre ) notes.push("Spectre gear: sold only to Spectres.");
      if ( master ) notes.push("Scores a critical hit on a 19 or 20.");
      if ( props.includes("heavy") ) notes.push("Rosenkov's heavy frame: disadvantage on attacks with Strength under 15.");
      const html = `<p><em>${maker} · ${titleCase(type.replace("_", " "))} · Tier ${tier}</em></p>`
        + `<p><strong>Heat:</strong> ${heat}. <strong>Attack:</strong> ${signed(atk)}. <strong>Damage:</strong> ${number}d${denomination}${dmgBonus ? ` + ${dmgBonus}` : ""}.`
        + ` <strong>Mods:</strong> ${geth ? "none" : "2 upgrades and 1 ammo"}.</p>`
        + `<p><em>ME1 stats (tier I to X):</em> damage ${dI}-${dX}, shots before overheating ${oI}-${oX}, accuracy ${aI}-${aX}.</p>`
        + (notes.length ? `<p>${notes.join(" ")}</p>` : "") + TIER_NOTE;
      const w = { id: `${type}-${name}-${tier}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: `${name}${ME1_NAME_COUNT[name] > 1 ? ` ${ME1_SINGULAR[type]}` : ""} ${tier}`, type,
        damage: { dieCount: number, dieType: denomination, type: "piercing" }, heat, properties: props, range: cfg.range,
        cost: round50(TIER_PRICE[i] * cfg.price * (1 + (di * 0.1)) * (spectre ? 1.5 : 1)), weight: cfg.weight, rarity, html };
      const doc = weaponFromData(w, folder, { source: HB_SOURCE, keyPrefix: "me1" });
      if ( dmgBonus ) doc.system.damage.base.bonus = String(dmgBonus);
      const main = doc.system.activities.me5eactivity0000;
      if ( atk ) main.attack.bonus = String(atk);
      if ( master ) main.attack.critical.threshold = 19;
      doc.flags[MODULE_ID].tier = i + 1;
      if ( geth ) doc.flags[MODULE_ID].modSlots = 0;
      syncPropertyActivities(doc.system);
      homebrewDocs.push(doc);
    });
  }
}

/* ---------- Armor ---------- */
for ( const [weight, list] of Object.entries(ME1_ARMOR) ) {
  const dpMax = Math.max(...list.map(a => a[1]));
  const weightFolder = HB.get(`${titleCase(weight)} Armor`, HB.get("Armor", ME1));
  for ( const [name, dp, sh, tbp] of list ) {
    const single = / X$/.test(name);
    const capX = Math.min(35, Math.max(5, round5(sh / 15)));
    const tough = dp >= 0.85 * dpMax;
    const folder = single ? weightFolder : HB.get(name, weightFolder);
    const tierList = single ? [9] : TIERS.map((_, i) => i);
    for ( const i of tierList ) {
      const tier = TIERS[i];
      const cap = Math.max(5, round5(capX * lerp(0.5, 1, i / 9)));
      const regen = 5 + ((sh >= 300) && (i >= 4) ? 5 : 0);
      const ac = tough && (i >= 5) ? 1 : 0;
      const hardened = (tbp >= 38) && (i >= 6);
      const key = `me1.armor.${weight}-${name}-${single ? "x" : tier}`.toLowerCase().replace(/[^a-z0-9.]+/g, "-");
      const owner = id(key);
      const html = `<p><em>${titleCase(weight)} body armor · ${single ? "Unique" : `Tier ${tier}`}</em></p>`
        + `<p>Body armor (chest, arms and legs). <strong>Shields:</strong> ${cap} capacity, ${regen} regen.`
        + `${ac ? " <strong>+1 AC</strong> (heavy plating, tier VI and up)." : ""}`
        + `${hardened ? " <strong>Tech/biotic protection:</strong> +1 to Wisdom saving throws." : ""}`
        + " <strong>Mods:</strong> 2 armor upgrades.</p>"
        + `<p><em>ME1 stats at max tier:</em> damage protection ${dp}, shields ${sh}, tech/biotic protection ${tbp}.</p>` + TIER_NOTE;
      homebrewDocs.push(armorDoc({ key, name: `${name} ${titleCase(weight)} Armor${single ? "" : ` ${tier}`}`, placement: "body", weight,
        rarity: single ? "legendary" : TIER_RARITY[i],
        cost: round50(TIER_PRICE[i] * { light: 1, medium: 1.4, heavy: 1.8 }[weight] * (single ? 1.5 : 1)), html, folder,
        source: HB_SOURCE, acBonus: ac, extraFlags: { shields: { max: cap, regen }, tier: i + 1 },
        extraEffects: hardened ? [effect(owner, "Tech/Biotic Protection", [change("system.abilities.wis.bonuses.save", 1)])] : [] }));
    }
  }
}

/* ---------- Upgrades ---------- */
const AMMO_DIE = i => (i < 3 ? 4 : i < 7 ? 6 : 8);
const GROUP = i => (i < 3 ? 0 : i < 7 ? 1 : 2);
const dice = (n, d, type) => [{ number: n, denomination: d, type }];
const cond = (label, d, type) => [{ label, number: 1, denomination: d, type }];
// [name, kind ("ammo"|"weapon"|"armor"|"grenade"), first tier index, last tier index, (i) => fx, (i) => extra note]
const ME1_UPGRADES = [
  ["Anti-Personnel Rounds", "ammo", 0, 2, i => ({ conditional: cond("Anti-Personnel Rounds (vs organics)", AMMO_DIE(i), "piercing") })],
  ["Armor Piercing Rounds", "ammo", 0, 2, i => ({ conditional: cond("Armor Piercing Rounds (vs synthetics)", AMMO_DIE(i), "piercing") })],
  ["Chemical Rounds", "ammo", 0, 2, i => ({ dice: dice(1, AMMO_DIE(i), "poison") })],
  ["Hammerhead Rounds", "ammo", 0, 2, () => ({}), () => "On a hit, a Large or smaller target is pushed 5 feet away from you."],
  ["Phasic Rounds", "ammo", 0, 2, () => ({ addProps: ["bys"], damage: -1 }), () => "Shots pass through shields, at -1 damage."],
  ["Radioactive Rounds", "ammo", 0, 2, i => ({ dice: dice(1, AMMO_DIE(i), "necrotic") }),
    () => "A creature hit has -1 on its power attack rolls until the start of your next turn."],
  ["Cryo Rounds", "ammo", 3, 6, i => ({ dice: dice(1, AMMO_DIE(i), "cold") }), () => "A creature hit has its speed reduced by 10 feet until the start of your next turn."],
  ["Incendiary Rounds", "ammo", 3, 6, i => ({ dice: dice(1, AMMO_DIE(i), "fire") })],
  ["Polonium Rounds", "ammo", 3, 6, i => ({ dice: dice(1, AMMO_DIE(i), "poison") })],
  ["Proton Rounds", "ammo", 3, 6, () => ({ addProps: ["bys"] }), () => "Shots pass through shields."],
  ["Shredder Rounds", "ammo", 3, 6, i => ({ conditional: cond("Shredder Rounds (vs organics)", AMMO_DIE(i), "piercing") })],
  ["Tungsten Rounds", "ammo", 3, 6, i => ({ conditional: cond("Tungsten Rounds (vs synthetics)", AMMO_DIE(i), "piercing") })],
  ["High Explosive Rounds", "ammo", 7, 9, i => ({ dice: dice(1, AMMO_DIE(i), "thunder"), heatCost: 1 }),
    () => "Each attack uses 1 extra heat. A Large or smaller target hit is pushed 10 feet."],
  ["Inferno Rounds", "ammo", 7, 9, i => ({ dice: dice(1, AMMO_DIE(i), "fire") }), () => "On a critical hit the target is primed (fire)."],
  ["Sledgehammer Rounds", "ammo", 7, 9, i => ({ dice: dice(1, AMMO_DIE(i), "force"), heatPct: -20 }),
    () => "A Large or smaller target hit is pushed 10 feet."],
  ["Snowblind Rounds", "ammo", 7, 9, i => ({ dice: dice(1, AMMO_DIE(i), "cold"), removeProps: ["dtp"] }),
    () => "A creature hit has -2 on attack rolls until the start of your next turn."],
  ["Harpoon Rounds", "ammo", 0, 9, i => ({ dice: dice(1, [4, 4, 4, 6, 6, 6, 6, 8, 8, 10][i], "piercing") })],

  ["Combat Sensor", "weapon", 0, 2, () => ({ changes: [ch("system.skills.prc.bonuses.check", 1)] })],
  ["Combat Scanner", "weapon", 3, 6, () => ({ changes: [ch("system.skills.prc.bonuses.check", 2)] })],
  ["Combat Optics", "weapon", 7, 9, () => ({ attack: 1, changes: [ch("system.skills.prc.bonuses.check", 3)] })],
  ["Improved Sighting", "weapon", 0, 2, () => ({ attack: 1 })],
  ["Heat Sink", "weapon", 0, 2, i => ({ heatPct: [20, 25, 30][i] })],
  ["Frictionless Materials", "weapon", 7, 9, () => ({ damage: 1, heatPct: 30 })],
  ["High Caliber Barrel", "weapon", 0, 2, () => ({ damage: 1, heatPct: -20 })],
  ["Rail Extension", "weapon", 3, 6, () => ({ damage: 2, heatPct: -20 })],
  ["Scram Rail", "weapon", 7, 9, () => ({ damage: 3, heatPct: -10 })],
  ["Recoil Damper", "weapon", 0, 2, () => ({ attack: 1 })],
  ["Kinetic Stabilizer", "weapon", 3, 6, () => ({ attack: 1, damage: 1 })],
  ["Kinetic Coil", "weapon", 7, 9, () => ({ attack: 2, damage: 1 })],
  ["Hyper Rail", "weapon", 0, 9, i => ({ dieStep: i < 5 ? 1 : 2, heatPct: -50 }), () => "Bigger damage dice, but half the heat."],

  ["Armor Plating", "armor", 0, 9, i => ({ changes: ["bludgeoning", "piercing", "slashing"].map(t =>
    ch(`system.traits.dm.amount.${t}`, -[1, 2, 3][GROUP(i)])) })],
  ["First Aid Interface", "armor", 0, 9, () => ({}), i => `When you start your turn with half your hit points or fewer, you regain ${[1, 2, 3][GROUP(i)]} hit points.`],
  ["Stimulant Pack", "armor", 0, 9, i => ({ changes: [ch("system.attributes.init.bonus", [1, 2, 3][GROUP(i)])] })],
  ["Ablative Coating", "armor", 0, 9, i => ({ changes: [GROUP(i) === 2 ? ch("system.traits.dr.value", "piercing")
    : ch("system.traits.dm.amount.piercing", -[2, 3][GROUP(i)])] })],
  ["Energized Plating", "armor", 0, 9, i => ({ changes: [ch("system.traits.dm.amount.lightning", -[2, 3, 4][GROUP(i)])] })],
  ["Hardened Weave", "armor", 0, 9, i => ({ changes: [ch("system.abilities.str.bonuses.save", [1, 1, 2][GROUP(i)])] })],
  ["Medical Interface", "armor", 0, 9, i => ({ changes: [ch("system.traits.dm.amount.poison", -[2, 3, 4][GROUP(i)])] }),
    i => `When you start your turn with half your hit points or fewer, you regain ${[2, 3, 4][GROUP(i)]} hit points.`],
  ["Medical Exoskeleton", "armor", 0, 9, i => ({ changes: GROUP(i) ? [ch("system.traits.dr.value", "poison")] : [ch("system.traits.dm.amount.poison", -3)] }),
    i => `When you start your turn with half your hit points or fewer, you regain ${[3, 4, 5][GROUP(i)]} hit points.`],
  ["Kinetic Buffer", "armor", 0, 9, () => ({ shields: 5, changes: [ch("system.attributes.init.bonus", 1)] })],
  ["Kinetic Exoskeleton", "armor", 0, 9, i => ({ shields: [5, 10, 15][GROUP(i)], regen: 5 })],
  ["Motorized Joints", "armor", 0, 9, i => ({ changes: [ch("system.bonuses.mwak.damage", `+${[1, 2, 3][GROUP(i)]}`)] })],
  ["Exoskeleton", "armor", 0, 9, i => ({ changes: [ch("system.bonuses.mwak.damage", `+${[1, 2, 3][GROUP(i)]}`),
    ch("system.abilities.str.bonuses.save", 1)] })],
  ["Combat Exoskeleton", "armor", 0, 9, i => ({ changes: [ch("system.bonuses.mwak.damage", `+${[2, 2, 3][GROUP(i)]}`),
    ch("system.abilities.str.bonuses.save", 1), ch("system.abilities.con.bonuses.save", 1)] })],
  ["Shock Absorbers", "armor", 0, 9, i => ({ changes: [ch("system.abilities.str.bonuses.save", [1, 2, 2][GROUP(i)])] }),
    () => "Helps you keep your footing against shoves, lifts and blasts."],
  ["Shield Battery", "armor", 0, 9, i => ({ shields: [5, 5, 10][GROUP(i)] })],
  ["Shield Modulator", "armor", 0, 9, i => ({ shields: [5, 10, 15][GROUP(i)] })],
  ["Shield Interface", "armor", 0, 9, i => ({ shields: [10, 15, 20][GROUP(i)] })],
  ["Shield Regenerator", "armor", 0, 9, i => ({ regen: [5, 5, 10][GROUP(i)] })],
  ["Energized Weave", "armor", 0, 9, () => ({ regen: 5, changes: [ch("system.abilities.str.bonuses.save", 1)] })],
  ["Hazard Seals", "armor", 0, 9, () => ({ shields: 5 }), () => "Sealed against hostile environments: advantage on saves against extreme heat, cold and vacuum."],
  ["Pressurized Seals", "armor", 0, 9, i => ({ changes: [ch("system.traits.dm.amount.poison", -[1, 2, 3][GROUP(i)])] }),
    () => "Sealed against hostile environments: advantage on saves against extreme heat, cold and vacuum."],
  ["Toxic Seals", "armor", 0, 9, i => ({ changes: [GROUP(i) === 2 ? ch("system.traits.dr.value", "poison")
    : ch("system.traits.dm.amount.poison", -[2, 3][GROUP(i)])] })],

  ["Cryo Explosive", "grenade", 0, 9, i => ({ dice: dice(1, AMMO_DIE(i), "cold") }), () => "Creatures that fail the save have their speed halved until the end of their next turn."],
  ["Fusion Explosive", "grenade", 0, 9, i => ({ dice: dice(1, AMMO_DIE(i), "poison") })],
  ["High Explosive", "grenade", 0, 9, i => ({ dice: dice(1, AMMO_DIE(i), "thunder") }), () => "The blast radius grows by 5 feet."],
  ["Incendiary Explosive", "grenade", 0, 9, i => ({ dice: dice(1, AMMO_DIE(i), "fire") })],
  ["Anti-Thorian Gas", "grenade", 9, 9, () => ({}), () => "Thorian-infected creatures caught in the blast are knocked unconscious instead of taking damage."]
];

function describeFx(fx) {
  const out = [];
  if ( fx.attack ) out.push(`${signed(fx.attack)} to attack rolls`);
  if ( fx.damage ) out.push(`${signed(fx.damage)} to damage rolls`);
  for ( const d of fx.dice ?? [] ) out.push(`+${d.number}d${d.denomination} ${d.type} damage`);
  for ( const c of fx.conditional ?? [] ) out.push(`+${c.number}d${c.denomination} ${c.type} damage with the "${c.label}" attack`);
  if ( fx.dieStep ) out.push(`damage dice ${fx.dieStep > 0 ? "up" : "down"} ${Math.abs(fx.dieStep)} size${Math.abs(fx.dieStep) > 1 ? "s" : ""}`);
  if ( fx.heatPct ) out.push(`${signed(fx.heatPct)}% heat capacity`);
  if ( fx.heatCost ) out.push(`+${fx.heatCost} heat per attack`);
  if ( fx.addProps?.includes("bys") ) out.push("bypasses shields");
  if ( fx.removeProps?.includes("dtp") ) out.push("loses Double Tap");
  if ( fx.shields ) out.push(`+${fx.shields} shield capacity`);
  if ( fx.regen ) out.push(`+${fx.regen} shield regen`);
  for ( const c of fx.changes ?? [] ) {
    const [, a, b, cc] = c.key.split(".");
    if ( c.key.startsWith("system.traits.dm.amount.") ) out.push(`reduce ${cc} damage you take by ${-Number(c.value)}`);
    else if ( c.key === "system.traits.dr.value" ) out.push(`resistance to ${c.value} damage`);
    else if ( c.key.startsWith("system.skills.prc") ) out.push(`${signed(Number(c.value))} to Wisdom (Perception) checks`);
    else if ( c.key === "system.attributes.init.bonus" ) out.push(`${signed(Number(c.value))} to initiative`);
    else if ( c.key.startsWith("system.abilities.") ) out.push(`${signed(Number(c.value))} to ${b.toUpperCase()} saving throws`);
    else if ( c.key === "system.bonuses.mwak.damage" ) out.push(`${c.value} to melee weapon damage`);
  }
  return out.length ? `${out.join(", ")}.` : "";
}

for ( const [name, kind, first, last, fxFn, noteFn] of ME1_UPGRADES ) {
  const group = { ammo: "Ammo Upgrades", weapon: "Weapon Upgrades", armor: "Armor Upgrades", grenade: "Grenade Upgrades" }[kind];
  const folder = HB.get(name, HB.get(group, ME1));
  for ( let i = first; i <= last; i++ ) {
    const tier = TIERS[i];
    const fx = fxFn(i);
    const note = noteFn?.(i) ?? "";
    const text = describeFx(fx);
    const single = first === last;
    const slot = kind === "ammo" ? "ammo slot" : kind === "grenade" ? "equip it: it upgrades all your grenades" : "upgrade slot";
    const html = `<p><em>${titleCase(kind)} upgrade · ${single ? "Unique" : `Tier ${tier}`} · ${slot}</em></p>`
      + `<p>${[text.charAt(0).toUpperCase() + text.slice(1), note].filter(Boolean).join(" ")}</p>`
      + (kind === "grenade" ? "<p>Only one grenade upgrade works at a time.</p>" : MOD_HOWTO) + TIER_NOTE;
    const key = `me1.upgrade.${name}-${tier}`.toLowerCase().replace(/[^a-z0-9.]+/g, "-");
    const base = { description: description(html), identifier: key.split(".").pop(),
      ...physical({ cost: round50(TIER_PRICE[i] * 0.4), rarity: TIER_RARITY[i] }) };
    if ( kind === "grenade" ) {
      homebrewDocs.push(item(key, `${name}${single ? "" : ` ${tier}`}`, "equipment", ICON.grenade, folder, {
        ...base, armor: { value: null, dex: null, magicalBonus: null }, strength: null, type: { value: "me5eDevice", baseItem: "" },
        properties: [], proficient: null, cover: null, crewed: false, hp: { value: null, max: null, dt: null, conditions: "" },
        speed: { value: null, conditions: "" }, uses: { max: "", spent: 0, recovery: [] }, activities: {}
      }, { source: HB_SOURCE, flags: { grenadeMod: fx, tier: i + 1 } }));
      continue;
    }
    homebrewDocs.push(item(key, `${name}${single ? "" : ` ${tier}`}`, "loot", ICON.mod, folder, {
      ...base, type: { value: "me5eMod", subtype: kind === "ammo" ? "ammo" : kind }, properties: []
    }, { source: HB_SOURCE, flags: { tier: i + 1, mod: {
      type: kind === "armor" ? "armor" : "weapon", placement: kind === "ammo" ? "ammo" : "upgrade",
      availability: kind === "armor" ? ["light", "medium", "heavy"] : RANGED, fx } } }));
  }
}

/* ---------- Write ---------- */
const results = [
  `weapons: ${await writePack("weapons", W.list, weaponDocs)}`,
  `armor: ${await writePack("armor", A.list, armorDocs)}`,
  `gear: ${await writePack("gear", G.list, gearDocs)}`,
  `mods: ${await writePack("mods", M.list, modDocs)}`,
  `homebrew-items: ${await writePack("homebrew-items", HB.list, homebrewDocs)}`
];
console.log(results.join("\n"));
