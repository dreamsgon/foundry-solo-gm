/**
 * Build the "Vehicles" (Actor, type vehicle) and "Ship Upgrades" (Item) compendiums from the ME5e data.
 * Usage: node tools/build-vehicles.mjs <path-to-masseffect-5e-data> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-vehicles.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.21";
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

const ICON = {
  vehicle: "systems/dnd5e/icons/svg/actors/vehicle.svg",
  weapon: "systems/dnd5e/icons/svg/items/weapon.svg",
  equipment: "systems/dnd5e/icons/svg/items/equipment.svg",
  feature: "systems/dnd5e/icons/svg/items/feature.svg"
};

/* ---------- Helpers ---------- */
function clean(html) {
  return String(html ?? "")
    .replace(/<me-distance\s+length="(\d+)"\s+adj\s*\/>/g, "$1-foot")
    .replace(/<me-distance\s+length="(\d+)"\s+large\s*\/>/g, "$1 miles")
    .replace(/<me-distance\s+length="(\d+)"[^>]*\/>/g, "$1 meters")
    .replace(/<me-[a-z-]+[^>]*\/>/g, "")
    .replace(/__([A-Za-z])__/g, "$1")
    .replace(/\[x(\d+)\]/g, " × $1")
    .replace(/\s{2,}/g, " ")
    .trim();
}
const plain = html => clean(html).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const titleCase = s => String(s).replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());
const num = v => { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : 0; };
const fmt = n => Number(n).toLocaleString("en-US");

const folder = (pack, name, sort, type) => {
  const _id = id(`${pack}.folder.${name}`);
  return { _id, name, type, folder: null, sorting: "a", sort, color: null, description: "", flags: {}, _stats: stats(),
    _key: `!folders!${_id}` };
};

async function writePack(packName, folders, docs) {
  const SRC = path.join(ROOT, `packs/_source/${packName}`);
  const out = path.join(ROOT, "packs/official", `${packName}${VERSION_SUFFIX}`);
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

const blankDamage = () => ({ number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" },
  scaling: { mode: "", number: null, formula: "" } });
const customPart = (formula, type) => ({ number: null, denomination: null, bonus: "", types: [type].filter(Boolean),
  custom: { enabled: true, formula }, scaling: { mode: "", number: null, formula: "" } });

const actId = (owner, key) => id(`${owner}.activity.${key}`);
const blankActivity = (owner, key, type, activation, extra = {}) => ({
  _id: actId(owner, key), type, name: "", img: "", sort: 0,
  activation: { type: activation.type, value: activation.value ?? 1, override: false, condition: "" },
  consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
  description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false }, effects: [],
  range: { override: false }, target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
  uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } }, ...extra
});

/** Parse "70 (2d6[x10]) piercing damage" / "350 (1d6[x100]) thunder and 250 (1d4[x100]) force damage" into parts. */
function parseDamage(text) {
  return [...String(text).matchAll(/\(\s*([^()[\]]+?)\s*\[x(\d+)\]\s*\)\s+(\w+)/g)].map(m => ({
    dice: m[1].replace(/\s+/g, ""), mult: Number(m[2]), type: m[3].toLowerCase(), formula: `(${m[1].replace(/\s+/g, "")}) * ${m[2]}`
  }));
}

/* ==========================================================================
   Ship upgrades
   ========================================================================== */
const UP_PACK = "ship-upgrades";
const UP_CATEGORY = { SSC: "Scanners (SSC)", Weapons: "Weapons Systems", Drive: "Drive Systems", Helm: "Helm Systems",
  EWS: "Electronic Warfare (EWS)", Special: "Special Systems", "-": "General Ship Systems" };
const upFolders = {};
const upFolderFor = cat => upFolders[cat] ??= folder(UP_PACK, UP_CATEGORY[cat] ?? cat, Object.keys(upFolders).length * 100, "Item");

function upgradeEffect(owner, name, changes) {
  const _id = id(`${owner}.effect.${name}`);
  return {
    _id, name, img: "icons/svg/upgrade.svg", type: "base", system: { changes }, disabled: false, transfer: true,
    duration: { value: null, units: "seconds", expiry: null, expired: false },
    description: "", origin: null, tint: "#ffffff", statuses: [], sort: 0, flags: {}, _stats: stats(),
    _key: `!items.effects!${owner}.${_id}`
  };
}
const change = (key, value) => ({ key, type: "add", value: String(value), priority: null });
/** Movement guess used on vehicles: 1 point of ME5e vehicle "Speed" = 10 ft of movement. */
const FT_PER_SPEED = 10;

function upgrade(u) {
  const key = `upgrade.${u.id}`;
  const _id = id(key);
  const name = u.name.replace(/\.$/, "").trim();
  const text = plain(u.html);
  const changes = [];
  let m;
  if ( (m = /^\+(\d+) AC$/.exec(text)) ) changes.push(change("system.attributes.ac.bonus", m[1]));
  else if ( (m = /^\+(\d+) Speed and/.exec(text)) ) changes.push(change("system.attributes.movement.speeds.fly", Number(m[1]) * FT_PER_SPEED));
  else if ( (m = /^\+(\d+) shields/.exec(text)) ) changes.push(change(`flags.${MODULE_ID}.shields.max`, m[1]));

  const activities = {};
  let uses = { max: "", spent: 0, recovery: [] };
  const dmg = parseDamage(text);
  if ( dmg.length && /damage/.test(text) ) {
    const recharge = /Recharge \((\d)-(\d)\)/.exec(text);
    const reaction = /reaction/.test(text);
    const a = blankActivity(key, "damage", "damage", { type: reaction ? "reaction" : "action" }, {
      damage: { critical: { allow: false, bonus: "" }, parts: dmg.map(d => customPart(d.formula, d.type)) },
      description: { chatFlavor: text }
    });
    if ( recharge ) {
      uses = { max: "1", spent: 0, recovery: [{ period: "recharge", type: "recoverAll", formula: recharge[1] }] };
      a.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
    }
    activities[a._id] = a;
  }
  const prereq = u.prerequisite && u.prerequisite !== "-" ? `<p><em>Prerequisite:</em> ${esc(u.prerequisite)}.</p>` : "";
  const desc = `${clean(u.html)}${prereq}<p><em>Ship system:</em> ${esc(u.system === "-" ? "General" : u.system)}. `
    + `<em>Cost:</em> ${fmt(u.cost)} cr.</p>`
    + (changes.length ? "<p>While this upgrade is equipped on a vehicle, its bonus is applied automatically.</p>" : "");
  return {
    _id, name, type: "equipment", img: ICON.equipment, folder: upFolderFor(u.system)._id,
    system: {
      source: SOURCE, identified: true, quantity: 1, weight: { value: 0, units: "lb" },
      price: { value: Number(u.cost) || 0, denomination: "cr" }, rarity: "", attunement: "", equipped: true,
      container: null, identifier: u.id.replace(/-+$/, ""), description: { value: desc, chat: "" },
      type: { value: "vehicle", baseItem: "" }, armor: { value: null }, properties: [], uses, activities,
      cover: null, crew: { max: null, value: [] }, hp: { value: null, max: null, dt: null, conditions: "" }, speed: { conditions: "", units: "ft", value: null }
    },
    effects: changes.length ? [upgradeEffect(key, name, changes)] : [],
    flags: { [MODULE_ID]: { shipSystem: u.system, prerequisite: u.prerequisite === "-" ? "" : u.prerequisite } },
    _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}`
  };
}

/* ==========================================================================
   Vehicles
   ========================================================================== */
const VEH_PACK = "vehicles";
const vFolders = {};
const vFolderFor = name => vFolders[name] ??= folder(VEH_PACK, name, Object.keys(vFolders).length * 100, "Actor");
const GROUND = ["et-3", "m-080", "m-29-grizzly", "m-35-mako", "m-44-hammerhead"];
const SHUTTLES = ["x-3-m", "a-61-mantis-gunship", "ut-47-kodiak"];
const ENEMY = ["reaper-capital-ship", "reaper-destroyer", "collector-ship"];
const folderName = v => v.id?.startsWith("amalgamate-") ? "Homebrew Craft (Headcanon)" : GROUND.includes(v.id) ? "Ground Vehicles" : SHUTTLES.includes(v.id) ? "Shuttles & Fighters"
  : ENEMY.includes(v.id) ? "Reaper & Enemy Craft" : "Starships";
const SIZE = { large: "lg", huge: "huge", frigate: "grg", cruiser: "grg", carrier: "grg", dreadnought: "grg" };
/** Token footprint in grid squares by ME5e size. */
const TOKEN = { large: 2, huge: 3, frigate: 4, cruiser: 6, carrier: 8, dreadnought: 12 };
const TYPE = v => v.type === "starship" ? "space" : /space/.test(v.subtype || "") ? (/and/.test(v.subtype) ? "space" : "air")
  : /air/.test(v.subtype || "") ? "air" : "land";
const SYSTEM_NAME = { SCC: "SSC" };
const sysName = n => SYSTEM_NAME[n] ?? n;
/** Guess: 1 ME5e Speed point is roughly 6 mph on a planet's surface. */
const MPH_PER_SPEED = 6;

function stationItem(owner, s, index) {
  const key = `${owner}.station.${index}`;
  const _id = id(key);
  const names = (s.type === "combined" ? s.systems : [s.type]).map(sysName);
  const crew = typeof s.crew === "number" ? s.crew : num(s.crew) || 1;
  const label = names.join(" / ");
  const crewText = typeof s.crew === "string" ? s.crew : `${s.crew} crew`;
  return {
    _id, name: `${label} Station`, type: "equipment", img: ICON.equipment, folder: null,
    system: {
      source: SOURCE, identified: true, quantity: 1, weight: { value: 0, units: "lb" }, price: { value: 0, denomination: "cr" },
      rarity: "", attunement: "", equipped: true, container: null, identifier: `station-${index}`,
      description: { value: `<p>Handles the ship's ${esc(names.join(", "))} ${names.length > 1 ? "systems" : "system"}. Staffed by ${esc(crewText)}.</p>`, chat: "" },
      type: { value: "vehicle", baseItem: "" }, armor: { value: null }, properties: [], uses: { max: "", spent: 0, recovery: [] },
      activities: {}, cover: null, crew: { max: crew, value: [] }, hp: { value: null, max: null, dt: null, conditions: "" },
      speed: { conditions: "", units: "ft", value: null }
    },
    effects: [], flags: { [MODULE_ID]: { ship: { systems: names } } }, _stats: stats(), sort: index * 100, ownership: { default: 0 }
  };
}

function weaponItem(owner, w, index) {
  const key = `${owner}.weapon.${index}`;
  const _id = id(key);
  const text = plain(w.damage);
  const dmg = parseDamage(w.damage);
  const charges = /\((\d+) charges\)/i.exec(w.name);
  const recharge = /\(Recharge (\d)(?:-(\d))?\)/i.exec(w.name);
  const uses = charges ? { max: charges[1], spent: 0, recovery: [] }
    : recharge ? { max: "1", spent: 0, recovery: [{ period: "recharge", type: "recoverAll", formula: recharge[1] }] }
      : { max: "", spent: 0, recovery: [] };
  const save = /DC (\d+) (\w+) saving throw/i.exec(text);
  const area = /(\d+)-foot-radius/i.exec(text);
  const parts = dmg.map(d => customPart(d.formula, d.type));
  const activation = { type: "action" };
  let a;
  if ( save ) {
    a = blankActivity(key, "save", "save", activation, {
      save: { ability: [save[2].toLowerCase().slice(0, 3)], dc: { calculation: "", formula: save[1] } },
      damage: { onSave: /half/i.test(text) ? "half" : "none", parts },
      target: { prompt: true, override: area ? true : false, affects: { choice: false, type: "creature" },
        template: area ? { type: "sphere", size: area[1], units: "ft", contiguous: false, count: "" } : { contiguous: false, units: "ft" } },
      description: { chatFlavor: text }
    });
  } else {
    a = blankActivity(key, "attack", "attack", activation, {
      attack: { ability: "", bonus: "", critical: { threshold: null }, flat: false, type: { value: "ranged", classification: "weapon" } },
      damage: { critical: { bonus: "" }, includeBase: true, parts: parts.slice(1) },
      description: { chatFlavor: text }
    });
  }
  if ( uses.max ) a.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }];
  const name = w.name.replace(/\s*\((\d+) charges\)/i, "").trim();
  const extra = [charges ? `<p>Carries ${charges[1]} charges.</p>` : "", /bypasses shields/i.test(text) ? "<p>This damage bypasses shields.</p>" : ""].join("");
  return {
    _id, name, type: "weapon", img: ICON.weapon, folder: null,
    system: {
      source: SOURCE, identified: true, quantity: 1, weight: { value: 0, units: "lb" }, price: { value: 0, denomination: "cr" },
      rarity: "", attunement: "", equipped: true, container: null, identifier: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      description: { value: `<p>${esc(text)}</p>${extra}`, chat: "" },
      proficient: 1, type: { value: "siege", baseItem: "" }, properties: [], magicalBonus: null, uses,
      range: { value: null, long: null, reach: null, units: "ft" },
      damage: { base: parts[0] ?? blankDamage(), versatile: blankDamage() },
      activities: { [a._id]: a }, cover: null, crew: { max: null, value: [] },
      hp: { value: null, max: null, dt: null, conditions: "" }, speed: { conditions: "", units: "ft", value: null }
    },
    effects: [], flags: { [MODULE_ID]: {} }, _stats: stats(), sort: 1000 + index * 100, ownership: { default: 0 }
  };
}

function vehicle(v) {
  const key = `vehicle.${v.id}`;
  const _id = id(key);
  const type = TYPE(v);
  const size = SIZE[v.size] ?? "lg";
  const token = TOKEN[v.size] ?? 2;
  const items = [];
  (v.systems ?? []).forEach((s, i) => items.push(stationItem(key, s, i)));
  (v.weapons ?? []).forEach((w, i) => items.push(weaponItem(key, w, i)));
  for ( const i of items ) i._key = `!actors.items!${_id}.${i._id}`;

  const crewMin = num(v.crew?.min);
  const crewMax = num(v.crew?.max);
  const speedFt = (Number(v.speed) || 0) * FT_PER_SPEED;
  const movementKey = type === "land" ? "walk" : "fly";
  const isShip = v.type === "starship";
  const travel = { pace: "normal", paces: {}, speeds: {}, time: 24, units: "mph" };
  if ( !isShip ) travel.speeds[type === "land" ? "land" : "air"] = String((Number(v.speed) || 0) * MPH_PER_SPEED);
  const cargo = num(v.cargo);
  const rangeLabel = v.range ? `${fmt(v.range.distance)} ${v.range.units === "ftlu" ? "FTL units" : v.range.units}` : "";
  const sp = Number(v.sp) || 0;
  const priceValue = typeof v.cost === "number" ? v.cost : null;

  const cr = String(v.cr ?? "");
  const rows = [
    ["Armor Class", v.ac], ["Hit Points", fmt(v.hp)], ["Shield Points", sp ? fmt(sp) : "None"], ["Speed", v.speed],
    rangeLabel && ["Range", rangeLabel], ["Crew", `${v.crew.min} minimum, ${v.crew.max} maximum`],
    ["Cargo", `${v.cargo}`], cr && ["Challenge", cr],
    ["Cost", typeof v.cost === "number" ? `${fmt(v.cost)} cr` : v.cost === "military" ? "Military issue" : "Not for sale"]
  ].filter(Boolean);
  const stationHtml = (v.systems ?? []).map(s => {
    const names = (s.type === "combined" ? s.systems : [s.type]).map(sysName).join(" / ");
    return `<li>${esc(names)} (${esc(typeof s.crew === "string" ? s.crew : `${s.crew} crew`)})</li>`;
  }).join("");
  const weaponHtml = (v.weapons ?? []).map(w => `<li><strong>${esc(w.name)}</strong>: ${esc(plain(w.damage))}</li>`).join("");
  const description = [
    clean(v.html),
    `<h3>Statistics</h3><ul>${rows.map(([k, val]) => `<li><strong>${k}:</strong> ${esc(val)}</li>`).join("")}</ul>`,
    sp ? `<p><strong>Shields.</strong> This vehicle has ${fmt(sp)} shield points. Shields absorb damage before hit points and are tracked in the ME5e shield bar.</p>` : "",
    stationHtml ? `<h3>Systems</h3><ul>${stationHtml}</ul>` : "",
    weaponHtml ? `<h3>Weapons</h3><ul>${weaponHtml}</ul>` : ""
  ].join("");

  const system = {
    attributes: {
      ac: { flat: v.ac, calc: "natural", formula: "" },
      hp: { value: v.hp, max: v.hp, temp: 0, tempmax: 0, dt: null },
      actions: { max: 3, spent: 0, stations: items.some(i => i.type === "equipment") },
      capacity: { cargo: { value: cargo, units: "tn" }, creature: "" },
      price: { value: priceValue, denomination: "cr" },
      movement: { speeds: { [movementKey]: speedFt }, units: "ft", hover: type !== "land" },
      travel
    },
    crew: { max: crewMin, value: [] },
    passengers: { max: Math.max(0, crewMax - crewMin), value: [] },
    details: { type, biography: { value: description, public: "" } },
    traits: { size, dimensions: "" },
    source: { ...SOURCE, custom: v.createdBy ? `Mass Effect 5e homebrew by ${v.createdBy}` : SOURCE.custom }
  };
  return {
    _id, name: v.name, type: "vehicle", img: ICON.vehicle, folder: vFolderFor(folderName(v))._id, system, items, effects: [],
    flags: { [MODULE_ID]: {
      shields: { max: sp, regen: 0, value: sp },
      vehicle: { class: v.size, kind: v.type, speed: v.speed, range: v.range ?? null, challenge: cr,
        crewMaxText: String(v.crew.max), cargoText: String(v.cargo) }
    } },
    prototypeToken: { name: v.name, displayName: 20, actorLink: true, width: token, height: token, disposition: 0,
      displayBars: 20, bar1: { attribute: "attributes.hp" }, bar2: { attribute: sp ? "attributes.shields" : null },
      texture: { src: ICON.vehicle } },
    ownership: { default: 0 }, _stats: stats(), sort: 0, _key: `!actors!${_id}`
  };
}

/* ---------- Run ---------- */
/* Homebrew craft (headcanon), written for this module. */
const HOMEBREW_VEHICLES = [
  {
    id: "amalgamate-seedship", name: "Amalgamate Seedship", type: "starship", subtype: false, size: "frigate",
    ac: 17, hp: 1500, sp: 400, speed: 9, range: { distance: 7, units: "ftlu" }, crew: { min: 5, max: 30 }, cargo: 14,
    systems: [{ type: "combined", crew: 1, systems: ["Helm", "Navigation"] }, { type: "SCC", crew: 1 },
      { type: "Weapons", crew: 1 }, { type: "Drive", crew: 2 }],
    weapons: [
      { name: "Harmonic Spines (12 charges)", damage: "210 (6d6[x10]) thunder damage. This damage bypasses shields." },
      { name: "Crystal Lattice Lances", damage: "110 (2d10[x10]) radiant damage" }
    ],
    cr: "11+", cost: "not for sale",
    html: "<p><em>Headcanon/homebrew: an Amalgamate (Zxlth'rk) living ship, not an official ME5e vessel.</em></p>"
      + "<p>Amalgamate ships are grown, not built. A seedship starts as a cultivated core in a shielded growth chamber and is coaxed into shape over years: a hull of layered chitin and bio-alloy, threaded with glowing veins that carry light-signals between its parts, and studded with crystal eyes that serve as its sensors. Its crew are linked to it and to one another through resonance, so orders pass as shared intent rather than spoken commands.</p>"
      + "<p><strong>Living Hull.</strong> At the end of each hour of rest, the seedship regains 50 hit points while its crew tends it, up to its maximum. It can't regain hit points this way after a critical hit to its Drive until that system is repaired.</p>"
      + "<p><strong>Resonant Crew.</strong> The crew can't be surprised while at their stations, and a crew member can take the Help action for another station's check from anywhere aboard.</p>"
      + "<p><strong>Quiet Drive.</strong> The seedship's drive runs cold and hums rather than burns. Scans to detect it at range are made with disadvantage.</p>"
  },
  {
    id: "amalgamate-pollen-skiff", name: "Amalgamate Pollen Skiff", type: "transport", subtype: "air and space", size: "huge",
    ac: 19, hp: 300, sp: 60, speed: 11, range: { distance: 1500, units: "km" }, crew: { min: 1, max: 8 }, cargo: 3,
    systems: [{ type: "combined", crew: 1, systems: ["Helm", "SCC"] }],
    weapons: [{ name: "Spore Dispersal Pods (6 charges)", damage: "Each creature in a 20-foot-radius sphere makes a DC 15 Constitution saving throw or is poisoned for 1 minute. A creature can repeat the save at the end of each of its turns." }],
    cr: 6, cost: "not for sale",
    html: "<p><em>Headcanon/homebrew: an Amalgamate (Zxlth'rk) living shuttle, not an official ME5e vessel.</em></p>"
      + "<p>A small grown craft shaped like a seed pod, used to ferry delegates and work crews between a seedship and the ground. Its pilot rests a hand on a sensory pad in the cockpit wall and flies it by feel. The skiff carries no real guns; its spore pods are meant to calm or disperse a crowd, not to kill.</p>"
      + "<p><strong>Living Hull.</strong> At the end of each hour of rest, the skiff regains 10 hit points while its crew tends it, up to its maximum.</p>"
  }
];

const vehicles = [...load("vehicles"), ...HOMEBREW_VEHICLES].map(vehicle);
// Weapon ranges aren't in the data. Guess: ground and air craft fight at 600/2,400 ft; starships at ship scale.
for ( const v of vehicles ) {
  const ship = v.system.details?.type === "space" && (v.prototypeToken?.width ?? 0) >= 4;
  for ( const it of v.items.filter(i => i.type === "weapon") ) {
    it.system.range = ship ? { value: null, long: null, reach: null, units: "spec" }
      : { value: 600, long: 2400, reach: null, units: "ft" };
    for ( const a of Object.values(it.system.activities ?? {}) ) a.range = { override: false };
  }
}
for ( const v of vehicles ) {
  if ( HOMEBREW_VEHICLES.some(h => id(`vehicle.${h.id}`) === v._id) ) {
    v.system.source = { ...SOURCE, custom: "Homebrew (headcanon)", book: "Homebrew", license: "" };
  }
}
const nV = await writePack(VEH_PACK, Object.values(vFolders), vehicles);
const upgrades = load("ship-upgrades").map(upgrade);
const nU = await writePack(UP_PACK, Object.values(upFolders), upgrades);

const count = (docs, folders) => Object.fromEntries(Object.values(folders).map(f => [f.name, docs.filter(d => d.folder === f._id).length]));
console.log(`vehicles: ${nV}`, count(vehicles, vFolders));
console.log(`ship-upgrades: ${nU}`, count(upgrades, upFolders), "with effects:", upgrades.filter(u => u.effects.length).length);
