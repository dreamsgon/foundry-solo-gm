/**
 * Build the "Expanded Bestiary (Headcanon)" homebrew compendium: NPC actors for canon Mass Effect enemies and
 * creatures that have no official ME5e stat block, plus combatants for the four invented peoples from the
 * Signature Weapons pack (Quillari, Dhorrun, Ossurans, Vethrin). Everything is homebrew written for this module;
 * no text is copied from any wiki or game. Numbers follow the ME5e CR benchmark table (docs data/npc-stats).
 * Usage: node tools/build-bestiary-extended.mjs <data repo> [node_modules dir] [unused]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-bestiary-extended.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const PACK = "bestiary-extended";
const OUT = path.join(ROOT, "packs/homebrew", `${PACK}-0.20`);
const SRC = path.join(ROOT, `packs/_source/${PACK}`);

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});
const SOURCE = { custom: "Expanded Bestiary (headcanon)", book: "Homebrew", page: "", license: "", rules: "2014", revision: 1 };
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const SKILLS = {
  acrobatics: "acr", athletics: "ath", deception: "dec", electronics: "ele", engineering: "eng", history: "his",
  insight: "ins", intimidation: "itm", investigation: "inv", medicine: "med", perception: "prc", performance: "prf",
  persuasion: "per", science: "sci", "sleight-of-hand": "slt", stealth: "ste", survival: "sur", "vehicle-handling": "veh"
};
const ICON = { npc: "systems/dnd5e/icons/svg/actors/npc.svg", feature: "icons/svg/book.svg", action: "icons/svg/sword.svg",
  reaction: "icons/svg/shield.svg", legendary: "icons/svg/daze.svg", weapon: "systems/dnd5e/icons/svg/items/weapon.svg" };
const SIZES = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };
const TOKEN = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };
const HITDIE = { tiny: 4, sm: 6, med: 8, lg: 10, huge: 12, grg: 20 };
const ABNAME = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const NAMEAB = Object.fromEntries(Object.entries(ABNAME).map(([k, v]) => [v.toLowerCase(), k]));

/* ---------- CR benchmark table ---------- */
const STATS_DIR = path.join(DATA_DIR, "data", "npc-stats");
const ROWS = {};
for ( const f of fs.readdirSync(STATS_DIR).filter(f => f.endsWith(".md")) ) {
  const t = fs.readFileSync(path.join(STATS_DIR, f), "utf8");
  const g = k => t.match(new RegExp(`^${k}: '?([^'\\n]+)'?`, "m"))?.[1];
  const crs = g("cr");
  const cr = crs.includes("/") ? Number(crs.split("/")[0]) / Number(crs.split("/")[1]) : Number(crs);
  ROWS[cr] = Object.fromEntries(["profBonus", "ac", "hp", "attack", "damage", "dc", "save", "xp"].map(k => [k, Number(g(k))]));
}

const readSource = dir => Object.fromEntries(fs.readdirSync(path.join(ROOT, "packs/_source", dir))
  .filter(f => f.endsWith(".json")).map(f => JSON.parse(fs.readFileSync(path.join(ROOT, "packs/_source", dir, f), "utf8")))
  .filter(d => d.system?.identifier).map(d => [d.system.identifier, d]));
const POWERS_SRC = readSource("powers");

/* ---------- Document helpers (same shapes as tools/build-bestiary.mjs) ---------- */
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
const baseItem = (_id, name, type, img, system) => ({ _id, name, type, img, folder: null, system, effects: [],
  flags: { [MODULE_ID]: {} }, _stats: stats(), sort: 0, ownership: { default: 0 } });
const description = html => ({ value: html, chat: "" });

function usesFor(e) {
  if ( e.recharge ) return { max: "1", spent: 0, recovery: [{ period: "recharge", type: "recoverAll", formula: String([e.recharge].flat()[0]) }] };
  if ( e.perDay ) return { max: String(e.perDay), spent: 0, recovery: [{ period: "day", type: "recoverAll" }] };
  return { max: "", spent: 0, recovery: [] };
}
const consumeUses = (a, uses) => { if ( uses.max ) a.consumption.targets = [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }]; };

function saveFromText(owner, key, text, activation) {
  const dc = /DC (\d+) (\w+) saving throw/i.exec(text);
  if ( !dc ) return null;
  const ability = NAMEAB[dc[2].toLowerCase()];
  if ( !ability ) return null;
  const parts = [...text.matchAll(/\((\d+)d(\d+)(?:\s*([+-])\s*(\d+))?\)\s+(\w+)\s+damage/gi)]
    .map(m => part(m[1], m[2], m[5].toLowerCase(), m[3] ? `${m[3]}${m[4]}` : ""));
  const area = /(\d+)-?(?:foot|ft\.?)[- ]?(radius|cone|cube|line|sphere)/i.exec(text);
  return blankActivity(owner, key, "save", activation, {
    save: { ability: [ability], dc: { calculation: "", formula: dc[1] } },
    damage: { onSave: /half/i.test(text) ? "half" : "none", parts },
    target: { prompt: true, override: false, affects: { choice: false, type: "creature" },
      template: area ? { type: area[2].toLowerCase(), size: area[1], units: "ft", contiguous: false, count: "" } : { contiguous: false, units: "ft" } }
  });
}

function featureItem(owner, e, kind) {
  const key = `${owner}.${kind}.${e.name}`;
  const text = e.text;
  const activation = kind === "legendary" ? { type: "legendary", value: e.cost ?? 1 }
    : kind === "reaction" ? { type: "reaction" } : kind === "action" ? { type: "action" } : kind === "bonus" ? { type: "bonus" } : null;
  const uses = usesFor(e);
  const activities = {};
  if ( activation ) {
    const a = saveFromText(key, "save", text, activation) ?? blankActivity(key, "use", "utility", activation, {
      description: { chatFlavor: text.replace(/<[^>]+>/g, "") } });
    consumeUses(a, uses);
    activities[a._id] = a;
  }
  const rech = e.recharge ? ` (Recharge ${[e.recharge].flat().join("–")})` : e.perDay ? ` (${e.perDay}/Day)` : "";
  return baseItem(id(key), e.name + (kind === "legendary" && e.cost > 1 ? ` (Costs ${e.cost} Actions)` : "") + rech, "feat",
    ICON[kind === "bonus" ? "action" : kind] ?? ICON.feature, {
      description: description(`<p>${text}</p>`), identifier: e.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), source: SOURCE,
      activities, uses, type: { value: "monster", subtype: "" }, requirements: "", properties: [], advancement: {}
    });
}

function attackItem(owner, e) {
  const key = `${owner}.attack.${e.name}`;
  const ranged = e.rng === "r";
  const [first, ...rest] = e.parts;
  const a = blankActivity(key, "attack", "attack", { type: "action" }, {
    attack: { ability: e.ab, bonus: "", critical: { threshold: null }, flat: false,
      type: { value: ranged ? "ranged" : "melee", classification: "weapon" } },
    damage: { critical: { bonus: "" }, includeBase: true, parts: rest },
    description: { chatFlavor: e.hit.replace(/<[^>]+>/g, "") }
  });
  const uses = usesFor(e);
  consumeUses(a, uses);
  const reach = e.reach ?? 5;
  return baseItem(id(key), e.name, "weapon", ICON.weapon, {
    description: description(`<p><em>${ranged ? "Ranged" : "Melee"} Weapon Attack:</em> ${e.hit}</p>${e.flavor ? `<p>${e.flavor}</p>` : ""}`),
    identifier: e.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), source: SOURCE, quantity: 1, equipped: true, proficient: 1,
    type: { value: "natural", baseItem: "" }, properties: [], uses,
    range: ranged ? { value: e.range?.[0] ?? 60, long: e.range?.[1] ?? 180, units: "ft", reach: null }
      : { value: null, long: null, units: "ft", reach: reach > 5 ? reach : null },
    damage: { base: first, versatile: { number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } } },
    activities: { [a._id]: a }
  });
}

function powerItems(owner, pw) {
  const out = [];
  for ( const [pid, perDay] of pw.list ) {
    const src = POWERS_SRC[pid];
    if ( !src ) throw new Error(`Unknown power ${pid}`);
    const doc = structuredClone(src);
    doc._id = id(`${owner}.power.${pid}`);
    doc.folder = null;
    delete doc._key;
    for ( const ef of doc.effects ?? [] ) delete ef._key;
    const atWill = !perDay;
    doc.system.method = atWill ? "atwill" : "innate";
    doc.system.prepared = 1;
    doc.system.ability = pw.mod;
    if ( !atWill ) {
      doc.system.uses = { max: String(perDay), spent: 0, recovery: [{ period: "day", type: "recoverAll" }] };
      for ( const a of Object.values(doc.system.activities ?? {}) ) {
        a.consumption = { ...a.consumption, spellSlot: false,
          targets: [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }] };
      }
    }
    out.push(doc);
  }
  return out;
}

/* ---------- Spec helpers ---------- */
const F = (name, text, o = {}) => ({ k: "f", name, text, ...o });          // passive feature
const T = (name, text, o = {}) => ({ k: "t", name, text, ...o });          // action without a roll (multiattack, utility)
const B = (name, text, o = {}) => ({ k: "b", name, text, ...o });          // bonus action
const R = (name, text, o = {}) => ({ k: "r", name, text, ...o });          // reaction
const L = (name, text, cost = 1) => ({ k: "l", name, text, cost });        // legendary action
/** Attack: rng "m"/"r", die size, damage type, w = share of the CR row's damage per round, text = rider on a hit. */
const A = (name, rng, die, type, w, text = "", o = {}) => ({ k: "atk", name, rng, die, type, w, text, ...o });
/** Save action: who is affected, save ability, damage (die/type/w, w=0 for none), rider text. */
const S = (name, who, save, die, type, w, text = "", o = {}) => ({ k: "sav", name, who, save, die, type, w, text, ...o });

const FOLDER_ORDER = ["Kett", "Remnant", "Andromeda Wildlife", "Andromeda Factions", "Milky Way Militaries", "Mercenaries & Criminals",
  "Reaper Forces", "Wildlife", "Quillari", "Dhorrun", "Ossurans", "Vethrin", "Amalgamates"];
const MON = [];
const mon = (folder, name, o) => MON.push({ folder, name, ...o });

/* ==========================================================================
   DATA. Fields: cr, size, type (organic|synthetic|synorg), al, acd/hpm (offset and multiplier on the CR row),
   ab (ability scores), sv (save proficiencies), sk (skills), sp (speeds), se (senses), dr/di/dv/ci, sh [max, regen],
   bar [ticks, uses], pw {mod, list [[power id, per day (0 = at will)]]}, dp (damage multiplier), bio, note, e (entries)
   ========================================================================== */

/* ---------------- Kett ---------------- */
mon("Kett", "Kett Wraith", { cr: 2, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.8, ab: { dex: 17, con: 12, int: 8 },
  sk: ["acrobatics", "stealth"], sp: { walk: 40 }, se: { darkvision: 60 }, sh: [10, 5],
  bio: "Wraiths are the kett's fast skirmishers: lean, hooded and quick to strike from the edge of a fight. They slip between cover, cut down whoever is isolated and fall back before the line can close on them.",
  e: [
    F("Shade-Step", "As a bonus action the wraith moves up to 20 feet without provoking opportunity attacks, ending next to a creature that has less than half its hit points if it can."),
    T("Multiattack", "The kett wraith makes two Blade Strike attacks, or one Blade Strike and one Chirp-Pistol attack."),
    A("Blade Strike", "m", 6, "slashing", 0.5, "", { ab: "dex" }),
    A("Chirp-Pistol", "r", 8, "lightning", 0.5, "A shield-stripping bolt: shields take the full damage first, as normal.", { ab: "dex", range: [40, 120] })
  ] });

mon("Kett", "Kett Fiend", { cr: 4, size: "large", type: "organic", al: "Lawful Evil", hpm: 1.1, ab: { str: 20, dex: 10, con: 18, int: 6, wis: 10, cha: 6 },
  sk: ["athletics", "intimidation"], se: { darkvision: 60 }, sh: [10, 0],
  bio: "A heavily modified kett shock-brute, built to hit hard and take hits harder. Fiends are sent first into a breach, and the rest of the squad fights in the lane that they open.",
  e: [
    F("Charge", "If the fiend moves at least 20 feet in a straight line toward a target and then hits it with Rending Fist, the target takes an extra 2d6 bludgeoning damage and must succeed on a DC {dc} Strength saving throw or be knocked prone."),
    F("Armoured Hide", "Attacks against the fiend from beyond 60 feet have disadvantage unless the attacker has a source of bonus piercing damage."),
    T("Multiattack", "The kett fiend makes two Rending Fist attacks."),
    A("Rending Fist", "m", 10, "bludgeoning", 0.5, "", { reach: 10 })
  ] });

mon("Kett", "Kett Anointed", { cr: 6, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.85, ab: { str: 12, dex: 16, con: 14, int: 13, wis: 14, cha: 16 },
  sv: ["dex", "wis"], sk: ["intimidation", "perception"], se: { darkvision: 60 }, sh: [20, 10],
  bio: "The Anointed hold rank by being chosen, not by being born to it. They lead small kett squads from the second rank, trading fire with a carbine and barking cut-off orders in a harsh formal tongue.",
  e: [
    F("Rally the Choir", "As a bonus action, up to three allied kett within 30 feet that can hear the anointed add 1d4 to their next attack roll or saving throw this round.", {}),
    T("Multiattack", "The kett anointed makes two Pulse Carbine attacks, or one Pulse Carbine attack and one Shock Baton attack."),
    A("Pulse Carbine", "r", 8, "piercing", 0.5, "", { ab: "dex", range: [60, 180] }),
    A("Shock Baton", "m", 8, "lightning", 0.5, "The target cannot take reactions until the start of its next turn.", { ab: "dex" }),
    R("Cover Fire Order", "When an allied kett within 30 feet is hit by an attack, the anointed orders suppressing fire. The attacker has disadvantage on its next attack roll before the end of its next turn.")
  ] });

mon("Kett", "Kett Destined", { cr: 8, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.9, acd: 1, ab: { str: 19, dex: 15, con: 17, int: 12, wis: 12, cha: 15 },
  sv: ["str", "con"], sk: ["athletics", "intimidation"], se: { darkvision: 60 }, sh: [30, 10],
  bio: "Destined are the kett's picked champions, tested against so many opponents that they treat a duel as routine. They wade into a fight with a heavy blade, certain that the outcome was settled long ago.",
  e: [
    F("Unbroken Resolve", "The destined has advantage on saving throws against being frightened or stunned."),
    T("Multiattack", "The kett destined makes two Carfalon Cleave attacks, and can then use Closing Dash if it is available."),
    A("Carfalon Cleave", "m", 10, "slashing", 0.5, "A target that is Large or smaller must succeed on a DC {dc} Strength saving throw or be pushed 10 feet away.", { reach: 5 }),
    S("Closing Dash", "One creature the destined can see within 40 feet", "dex", 8, "bludgeoning", 0.3, "The destined first moves up to 30 feet in a line toward the target. On a failed save, the target is also knocked prone.", { recharge: [5, 6] }),
    R("Deflect Shot", "When the destined is hit by a ranged attack, it adds 3 to its AC against that attack, possibly turning a hit into a miss.")
  ] });

mon("Kett", "Kett Ascendant", { cr: 10, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.9, ab: { str: 12, dex: 14, con: 16, int: 14, wis: 14, cha: 20 },
  sv: ["con", "cha"], sk: ["perception", "intimidation"], se: { darkvision: 60 }, sh: [40, 10], bar: [5, 3],
  pw: { mod: "cha", list: [["throw", 0], ["lift", 0], ["singularity", 2], ["warp", 3]] },
  bio: "Ascendants are kett who bear a biotic gift, and the kett treat them like living relics. They pin and strip their enemies with gravity and then finish them with a stab from a hooked blade.",
  e: [
    F("Innate Powercasting", "The ascendant's innate power ability is Charisma. It can cast the listed powers without needing tech or biotic points."),
    F("Gravity Primer", "Singularity primes every creature it catches. A creature primed this way takes an extra 2d8 force damage when it is hit by another biotic power or by a Hook-Blade critical hit; the primer is then consumed."),
    T("Multiattack", "The kett ascendant makes two Hook-Blade attacks, or casts one power and makes one Hook-Blade attack."),
    A("Hook-Blade", "m", 8, "piercing", 0.5, "", { ab: "dex" }),
    S("Crushing Pulse", "Each creature in a 20-foot radius centred on a point the ascendant can see within 60 feet", "str", 8, "force", 0.7, "A creature that fails is also pulled 10 feet toward the centre of the area.", { recharge: [5, 6] })
  ] });

/* ---------------- Remnant ---------------- */
mon("Remnant", "Remnant Observer", { cr: 0.5, size: "small", type: "synthetic", al: "Lawful Neutral", hpm: 0.7, ab: { str: 6, dex: 16, con: 10, int: 10, wis: 14, cha: 4 },
  sk: ["perception"], sp: { walk: 0, fly: 40 }, hover: true, se: { darkvision: 60 }, sh: [5, 5], ci: ["poisoned", "frightened"], di: ["poison", "psychic"],
  bio: "A small drifting sentinel of the Remnant network that sees without being seen. It paints targets for the heavier machines in the area and stays out of reach while the rest of the nest wakes up.",
  e: [
    F("Network Uplink", "While the observer is alive, other Remnant constructs within 60 feet can see everything it sees, ignore the penalties of darkness and gain +1 to ranged attack rolls against a creature the observer has marked."),
    B("Mark", "One creature within 60 feet is marked until the start of the observer's next turn."),
    A("Arc Lance", "r", 6, "lightning", 1, "", { ab: "dex", range: [40, 120] })
  ] });

mon("Remnant", "Remnant Assembler", { cr: 3, size: "medium", type: "synthetic", al: "Lawful Neutral", hpm: 0.9, ab: { str: 12, dex: 12, con: 16, int: 16, wis: 12, cha: 6 },
  sk: ["engineering"], se: { darkvision: 60 }, sh: [15, 5], ci: ["poisoned", "frightened", "charmed"], di: ["poison", "psychic"],
  bio: "A stub-limbed constructor that mends damaged machines, rebuilds toppled ones and, if given time, builds new ones from salvage. Its own weapon is an afterthought, which it will use only if you reach it.",
  e: [
    F("Salvage Reservoir", "A destroyed Remnant construct within 10 feet of the assembler leaves behind scrap that the assembler can use for Reconstitute."),
    B("Reconstitute", "The assembler restores 2d8 + 3 hit points to a Remnant construct within 15 feet, and removes any one condition from it.", { recharge: [5, 6] }),
    T("Spin Up Observer", "The assembler builds a Remnant Observer in an open space within 10 feet. It acts on its own initiative and stays for up to 1 minute.", { perDay: 2 }),
    A("Arc Emitter", "r", 6, "lightning", 1, "", { ab: "dex", range: [50, 150] })
  ] });

mon("Remnant", "Remnant Nullifier", { cr: 5, size: "medium", type: "synthetic", al: "Lawful Neutral", hpm: 0.8, ab: { str: 14, dex: 14, con: 16, int: 18, wis: 12, cha: 8 },
  sk: ["electronics"], se: { darkvision: 60 }, sh: [30, 10], ci: ["poisoned", "frightened", "charmed"], di: ["poison", "psychic"],
  bio: "A gaunt, tall machine that exists to switch other people's tools off. Where its field reaches, tech misfires, shields flicker and shield regeneration simply stops.",
  e: [
    F("Suppression Field", "At the start of its turn, each creature within 30 feet of the nullifier loses 5 shield points (not blocked by barrier), and shields in that radius cannot regenerate. A creature that tries to use a tech power while in the field must first succeed on a DC {dc} Intelligence saving throw or the power fails and its tech points are still spent."),
    F("Hard Link", "The nullifier has advantage on saving throws against tech powers and against being primed."),
    T("Multiattack", "The Remnant nullifier makes two Null Lance attacks."),
    A("Null Lance", "r", 8, "lightning", 0.5, "", { ab: "dex", range: [60, 180] }),
    S("Collapse Pulse", "Each creature in a 15-foot radius centred on the nullifier", "con", 8, "force", 0.9, "On a failure, the creature is also deafened until the end of its next turn.", { recharge: [5, 6] })
  ] });

mon("Remnant", "Remnant Breach", { cr: 7, size: "large", type: "synthetic", al: "Lawful Neutral", hpm: 1, ab: { str: 20, dex: 14, con: 18, int: 10, wis: 12, cha: 6 },
  sk: ["athletics"], se: { darkvision: 60 }, sh: [30, 10], dr: ["fire"], ci: ["poisoned", "frightened", "charmed"], di: ["poison", "psychic"],
  bio: "Built to take down walls, doors and the people hiding behind them, the Breach is all shoulder, plating and blades. It ploughs through cover rather than going around it.",
  e: [
    F("Breaching Rush", "The breach can move through the space of Medium or smaller creatures and through light cover, destroying any cover that is not made of heavy material. Creatures in its path take 2d6 bludgeoning damage (DC {dc} Dexterity save for half) and are pushed to the nearest free space."),
    T("Multiattack", "The Remnant breach makes two Blade Arm attacks."),
    A("Blade Arm", "m", 10, "slashing", 0.5, "", { reach: 10 }),
    S("Shear Surge", "Each creature in a 20-foot cone", "dex", 8, "lightning", 0.9, "A creature that fails the save also becomes primed (the primer is consumed on the next fire, lightning or force damage it takes).", { recharge: [5, 6] })
  ] });

mon("Remnant", "Remnant Destroyer", { cr: 10, size: "huge", type: "synthetic", al: "Lawful Neutral", hpm: 1, acd: 1, ab: { str: 22, dex: 12, con: 20, int: 12, wis: 14, cha: 6 },
  sv: ["str", "con"], sk: ["perception"], sp: { walk: 30 }, se: { darkvision: 120 }, sh: [40, 10], ci: ["poisoned", "frightened", "charmed"], di: ["poison", "psychic"],
  bio: "A towering walker that exists to turn a fortified position into rubble. It strides toward the loudest fight, raising a pressure beam from its chest that scorches whatever it can see.",
  e: [
    F("Siege Stride", "The destroyer ignores difficult terrain and can step over creatures and objects of size Large or smaller."),
    F("Armoured Plates", "The destroyer has resistance to damage from weapons that do not bypass shields while at least one of its legs is intact."),
    T("Multiattack", "The Remnant destroyer makes two Piston Slam attacks, and uses Pressure Beam if it is available."),
    A("Piston Slam", "m", 12, "bludgeoning", 0.4, "A target that is Large or smaller must succeed on a DC {dc} Strength saving throw or be knocked prone.", { reach: 10 }),
    S("Pressure Beam", "Each creature in a 60-foot line that is 10 feet wide", "dex", 10, "fire", 1.2, "A creature that fails the save is primed for detonation (consumed on the next force or lightning damage).", { recharge: [5, 6] })
  ] });

mon("Remnant", "Remnant Architect", { cr: 17, size: "gargantuan", type: "synthetic", al: "Lawful Neutral", hpm: 1.1, acd: 1, ab: { str: 24, dex: 12, con: 24, int: 22, wis: 18, cha: 12 },
  sv: ["con", "int", "wis"], sk: ["perception", "engineering"], sp: { walk: 20 }, se: { darkvision: 120 }, sh: [100, 10], ci: ["poisoned", "frightened", "charmed", "stunned"], di: ["poison", "psychic"],
  pw: { mod: "int", list: [["overload", 0], ["sabotage", 3]] },
  bio: "The deep-vault master of a Remnant installation: an enormous, ponderous engine that tends the machinery of an entire complex and decides when to raise a defence. When the Architect wakes, the structure itself fights beside it.",
  e: [
    F("Living Structure", "At the start of each round, the architect can reshape the room: it chooses a 30-foot square and makes it difficult terrain, or raises a wall of plating along its edge (AC 18, 40 hit points). Once per round, it can also open or seal any door in its vault."),
    F("Legendary Resistance", "If the architect fails a saving throw, it can choose to succeed instead (up to 3 times per day).", { }),
    F("Innate Powercasting", "The architect's innate power ability is Intelligence."),
    T("Multiattack", "The Remnant architect makes three attacks: two Piston Fist and one Pressure Beam attack, or it uses Collapse Vault."),
    A("Piston Fist", "m", 12, "bludgeoning", 0.3, "", { reach: 15 }),
    A("Spear Emitter", "r", 10, "lightning", 0.3, "", { ab: "dex", range: [120, 360] }),
    S("Collapse Vault", "Each creature in a 40-foot radius centred on the architect", "dex", 12, "force", 1.1, "A creature that fails is also knocked prone.", { recharge: [5, 6] }),
    L("Detect", "The architect makes a Wisdom (Perception) check."),
    L("Piston Fist", "The architect makes one Piston Fist attack."),
    L("Reshape", "The architect uses Living Structure on a different area.", 2),
    L("Deluge of Arcs", "Each creature the architect chooses within 40 feet takes 14 (4d6) lightning damage (DC {dc} Dexterity save for half).", 3)
  ] });

/* ---------------- Andromeda Wildlife ---------------- */
mon("Andromeda Wildlife", "Adhi", { cr: 0.25, size: "small", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 10, dex: 14, con: 12, int: 2, wis: 12, cha: 4 },
  sk: ["perception", "stealth"], sp: { walk: 30, climb: 30 }, se: { darkvision: 30 },
  bio: "A skittering, six-limbed scavenger that nests in cracked rock and ruined walls. Adhi travel in loose broods and steal anything small and shiny; they bite only when cornered, which is more often than you would expect.",
  e: [
    F("Brood Tactics", "The adhi has advantage on attack rolls against a creature if at least one adhi ally is within 5 feet of it and not incapacitated."),
    A("Nip", "m", 4, "piercing", 1, "", { ab: "dex" })
  ] });

mon("Andromeda Wildlife", "Skkut", { cr: 2, size: "medium", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 14, dex: 16, con: 14, int: 2, wis: 12, cha: 4 },
  sk: ["perception", "stealth"], sp: { walk: 40, burrow: 20 }, se: { darkvision: 60 }, dr: [], ci: [], di: ["poison"],
  bio: "A burrowing ambusher of dry basins that waits just under the dust with its tail-spine raised. It strikes at things that cross its hunting ground and drags the weakened prey down into the sand.",
  e: [
    F("Dust Ambush", "If the skkut is hidden under loose ground and hits a creature that has not noticed it, the attack is a critical hit against a target that is surprised."),
    T("Multiattack", "The skkut makes one Bite attack and one Spine attack."),
    A("Bite", "m", 6, "piercing", 0.5, "", { ab: "dex" }),
    A("Spine", "m", 6, "poison", 0.5, "The target must succeed on a DC {dc} Constitution saving throw or be poisoned until the end of its next turn.", { ab: "dex" })
  ] });

mon("Andromeda Wildlife", "Challyrion", { cr: 6, size: "large", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 20, dex: 14, con: 18, int: 3, wis: 14, cha: 6 },
  sv: ["str", "con"], sk: ["perception", "stealth", "athletics"], sp: { walk: 40, climb: 30 }, se: { darkvision: 60 },
  bio: "A huge, scaled predator that defends its territory with a mix of ambush and sheer weight. It hides in broken terrain, springs onto anything that wanders by and refuses to let go until the thing stops moving.",
  e: [
    F("Pounce", "If the challyrion moves at least 20 feet straight toward a creature and hits it with Claw, the target must succeed on a DC {dc} Strength saving throw or be knocked prone. If it is prone, the challyrion can make one Bite attack as a bonus action."),
    F("Heavy Hide", "The challyrion has resistance to piercing damage."),
    T("Multiattack", "The challyrion makes one Bite attack and one Claw attack."),
    A("Bite", "m", 10, "piercing", 0.5, ""),
    A("Claw", "m", 8, "slashing", 0.5, "", { reach: 10 })
  ] });

/* ---------------- Andromeda Factions ---------------- */
mon("Andromeda Factions", "Roekaar Zealot", { cr: 2, size: "medium", type: "organic", al: "Chaotic Evil", hpm: 0.85, ab: { str: 13, dex: 16, con: 14, int: 10, wis: 12, cha: 14 },
  sk: ["intimidation", "stealth"], se: { darkvision: 60 }, sh: [10, 5],
  bio: "Roekaar are angara hardliners who see every outsider as a threat, and the zealots are the ones who believe it hard enough to strike first. They favour an assault rifle with a worn grip and a speech that always runs long.",
  e: [
    F("Righteous Fury", "While the zealot is below half its hit points, it adds +2 to damage rolls and has advantage on saving throws against being frightened."),
    T("Multiattack", "The zealot makes two attacks with its Kinetic Rifle or Cutlass."),
    A("Kinetic Rifle", "r", 8, "piercing", 0.5, "", { ab: "dex", range: [60, 180] }),
    A("Cutlass", "m", 6, "slashing", 0.5, "", { ab: "dex" })
  ] });

mon("Andromeda Factions", "Roekaar Sniper", { cr: 3, size: "medium", type: "organic", al: "Chaotic Evil", hpm: 0.7, ab: { str: 10, dex: 17, con: 12, int: 12, wis: 15, cha: 10 },
  sk: ["perception", "stealth"], se: { darkvision: 60 }, sh: [15, 5],
  bio: "A patient rifleman who sets up on high ground and picks off the careless. Sniper nests are marked by neat piles of spent casings and a dry sense of humour about the occupants' prospects.",
  e: [
    F("Perch", "While the sniper has not moved on its turn, its ranged attacks ignore half cover and deal an extra 1d6 damage."),
    B("Vanish", "The sniper takes the Hide action as a bonus action, even if it is lightly obscured or only has cover."),
    A("Long Rifle", "r", 10, "piercing", 1, "", { ab: "dex", range: [150, 450] }),
    A("Belt Knife", "m", 4, "slashing", 0.4, "", { ab: "dex" })
  ] });

mon("Andromeda Factions", "Outlaw Gunner", { cr: 0.5, size: "medium", type: "organic", al: "Chaotic Neutral", hpm: 0.8, ab: { str: 12, dex: 14, con: 12, int: 10, wis: 10, cha: 10 },
  sk: ["intimidation"], se: {}, sh: [5, 5],
  bio: "A freelance gun from the fringe colonies. Outlaw gunners fight for payment first and for loyalty second, and rarely stay long when a crew's luck turns.",
  e: [
    F("Hard Cover", "While the gunner is behind half or three-quarters cover, it can use a bonus action to take cover again for +1 AC until the start of its next turn."),
    A("Scrapper Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Pipe Wrench", "m", 4, "bludgeoning", 0.6, "", { ab: "str" })
  ] });

mon("Andromeda Factions", "Outlaw Boss", { cr: 4, size: "medium", type: "organic", al: "Chaotic Evil", hpm: 0.9, ab: { str: 14, dex: 14, con: 16, int: 12, wis: 12, cha: 16 },
  sv: ["con", "cha"], sk: ["intimidation", "persuasion"], se: {}, sh: [15, 5],
  bio: "A crew's chief, usually the person who was meanest the longest. Bosses fight with a heavy shotgun and the full confidence of someone who has talked a lot of people into bad decisions.",
  e: [
    F("Crew Boss", "As a bonus action, the boss can command an allied outlaw within 30 feet to make one weapon attack as a reaction."),
    T("Multiattack", "The boss makes two attacks, using Blast-Cannon, Knuckle-Duster, or both."),
    A("Blast-Cannon", "r", 8, "piercing", 0.5, "A target within 15 feet that is Medium or smaller must succeed on a DC {dc} Strength saving throw or be knocked back 5 feet.", { ab: "str", range: [20, 60] }),
    A("Knuckle-Duster", "m", 6, "bludgeoning", 0.5, "", { ab: "str" })
  ] });

mon("Andromeda Factions", "Angaran Resistance Fighter", { cr: 1, size: "medium", type: "organic", al: "Neutral Good", hpm: 0.8, ab: { str: 11, dex: 15, con: 13, int: 12, wis: 13, cha: 12 },
  sk: ["perception", "stealth"], se: { darkvision: 60 }, sh: [10, 5],
  bio: "Resistance fighters hold out in the ruins of cities taken by the kett, using whatever they can salvage and the loyalty of neighbours. They know every alley and rooftop, and nothing they own is new.",
  e: [
    F("Kin-Link", "Once per turn, the fighter deals an extra 1d4 damage to a target that an allied angara within 5 feet of it hit since the start of the fighter's last turn."),
    A("Salvaged Pulse Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Haft Knife", "m", 4, "slashing", 0.5, "", { ab: "dex" })
  ] });

/* ---------------- Milky Way Militaries ---------------- */
mon("Milky Way Militaries", "Alliance Marine", { cr: 1, size: "medium", type: "organic", al: "Lawful Good", hpm: 0.85, ab: { str: 14, dex: 14, con: 14, int: 10, wis: 12, cha: 10 },
  sk: ["athletics", "perception"], sh: [10, 5],
  bio: "A standard rifleman of the Systems Alliance fleet marines: trained in cover discipline, comfortable in hard armour and always aware of where the squad's medic is.",
  e: [
    F("Squad Drill", "When an ally within 30 feet makes an attack against a creature the marine has already hit this round, the ally gains +1 to the attack roll."),
    A("Service Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Combat Knife", "m", 4, "slashing", 0.4, "", { ab: "str" }),
    T("Frag Grenade", "Each creature in a 10-foot radius centred on a point within 40 feet must make a DC {dc} Dexterity saving throw, taking 7 (2d6) fire damage on a failed save, or half as much on a success.", { perDay: 1 })
  ] });

mon("Milky Way Militaries", "Turian Legionary", { cr: 1, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.85, ab: { str: 14, dex: 13, con: 15, int: 10, wis: 12, cha: 10 },
  sk: ["athletics", "perception"], sh: [10, 5],
  bio: "A line soldier of the Hierarchy's legions, raised on service and drill. A legionary is rarely fancy, but the whole squad moves as a single mind behind a good sergeant.",
  e: [
    F("Hierarchy Discipline", "The legionary has advantage on saving throws against being frightened while it is within 30 feet of an allied officer."),
    A("Service Carbine", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Plated Elbow", "m", 4, "bludgeoning", 0.4, "", { ab: "str" })
  ] });

mon("Milky Way Militaries", "Batarian Hegemony Soldier", { cr: 1, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.85, ab: { str: 14, dex: 13, con: 14, int: 10, wis: 11, cha: 10 },
  sk: ["intimidation", "perception"], se: { darkvision: 30 }, sh: [10, 5],
  bio: "A rank-and-file trooper of the Hegemony's state army. The four eyes give a wide field of view, and the state indoctrination gives a tendency toward heavy-handedness.",
  e: [
    F("Four-Eyed", "The soldier has advantage on Wisdom (Perception) checks that rely on sight and cannot be flanked by a single creature."),
    A("Raider Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Shock Maul", "m", 6, "lightning", 0.5, "", { ab: "str" })
  ] });

mon("Milky Way Militaries", "C-Sec Officer", { cr: 0.5, size: "medium", type: "organic", al: "Lawful Good", hpm: 0.9, ab: { str: 12, dex: 12, con: 12, int: 10, wis: 14, cha: 12 },
  sk: ["investigation", "perception"], sh: [5, 5],
  bio: "An ordinary Citadel Security patroller, more used to paperwork and crowd control than to firefights. They are quick to call for backup and slow to lose their composure.",
  e: [
    F("Call for Backup", "As an action, the officer calls in two more C-Sec officers, who arrive 1d4 rounds later at the edge of the scene.", { }),
    A("Service Pistol", "r", 8, "piercing", 1, "", { ab: "dex", range: [40, 120] }),
    A("Stun Baton", "m", 4, "lightning", 0.6, "The target must succeed on a DC {dc} Constitution saving throw or be stunned until the end of its next turn.", { ab: "str" })
  ] });

mon("Milky Way Militaries", "Asari Commando", { cr: 4, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.85, ab: { str: 12, dex: 16, con: 14, int: 12, wis: 14, cha: 16 },
  sv: ["dex", "cha"], sk: ["acrobatics", "stealth"], sh: [15, 10], bar: [4, 2],
  pw: { mod: "cha", list: [["lift", 0], ["warp", 3], ["throw", 3]] },
  bio: "The Republic's elite biotic troops, trained in small teams that move fast and strike from several angles. A commando mixes a ruthless blade with crisp, practised biotic work.",
  e: [
    F("Biotic Barrier", "The commando can raise a biotic barrier as a bonus action (see the Barrier tracker; it has 4 ticks and 2 uses per short rest)."),
    F("Primer Chain", "Lift primes a creature; a Warp or Throw used on it before the end of the next turn detonates the prime for an extra 2d8 force damage in a 10-foot radius."),
    T("Multiattack", "The commando makes two Mono-Blade attacks, or one Mono-Blade attack and one Carbine attack."),
    A("Mono-Blade", "m", 8, "slashing", 0.5, "", { ab: "dex" }),
    A("Carbine", "r", 8, "piercing", 0.5, "", { ab: "dex", range: [60, 180] })
  ] });

mon("Milky Way Militaries", "Asari Huntress", { cr: 3, size: "medium", type: "organic", al: "Neutral Good", hpm: 0.8, ab: { str: 12, dex: 17, con: 13, int: 12, wis: 15, cha: 14 },
  sk: ["perception", "stealth", "survival"], sh: [15, 5],
  bio: "A solitary trained huntress who works at the borders of Republic space. She tracks quarry through rough country and hits it with a bow-like launcher, a silent blade and plenty of time.",
  e: [
    F("Tracker", "The huntress has advantage on Wisdom (Survival) checks to track creatures and on initiative rolls."),
    T("Multiattack", "The huntress makes two Mass-Driver Bow attacks, or one Mass-Driver Bow attack and one Huntress Sword attack."),
    A("Mass-Driver Bow", "r", 8, "piercing", 0.55, "", { ab: "dex", range: [120, 360] }),
    A("Huntress Sword", "m", 8, "slashing", 0.45, "", { ab: "dex" })
  ] });

mon("Milky Way Militaries", "Krogan Battlemaster", { cr: 6, size: "medium", type: "organic", al: "Chaotic Neutral", hpm: 1.1, ab: { str: 20, dex: 10, con: 20, int: 10, wis: 12, cha: 14 },
  sv: ["str", "con"], sk: ["athletics", "intimidation"], se: { darkvision: 60 }, sh: [10, 0],
  bio: "A senior krogan fighter who has taken part in more clan wars than there are scars to count. A battlemaster leads from the front, shrugs off the damage that would break lesser troops and expects the others to keep up.",
  e: [
    F("Krogan Regeneration", "The battlemaster regains 5 hit points at the start of each of its turns while it has at least 1 hit point and has not taken fire or necrotic damage since its last turn."),
    F("Blood Rage", "While at half hit points or fewer, the battlemaster has advantage on melee attack rolls and its melee attacks deal an extra 1d6 damage."),
    T("Multiattack", "The krogan battlemaster makes two Warhammer attacks or two Shotgun attacks."),
    A("Warhammer", "m", 10, "bludgeoning", 0.5, "A Large or smaller target must succeed on a DC {dc} Strength saving throw or be knocked prone."),
    A("Shotgun", "r", 8, "piercing", 0.5, "", { ab: "str", range: [20, 60] })
  ] });

mon("Milky Way Militaries", "Quarian Marine", { cr: 2, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.85, ab: { str: 11, dex: 15, con: 13, int: 15, wis: 12, cha: 10 },
  sk: ["electronics", "engineering"], sh: [10, 5],
  bio: "A Flotilla marine in a sealed suit. They scavenge and repair everything they use, and their gear tends to look battered but never fails when it matters.",
  e: [
    F("Suit Seal", "The marine has advantage on saving throws against gas, spores and other airborne effects, and resistance to poison damage."),
    T("Multiattack", "The marine makes two Scattergun attacks or one Scattergun attack and one Combat Drone strike."),
    A("Scattergun", "r", 8, "piercing", 0.55, "", { ab: "dex", range: [30, 90] }),
    A("Combat Drone Strike", "r", 6, "lightning", 0.45, "A small drone dives at a target within 40 feet.", { ab: "int", range: [40, 40] })
  ] });

/* ---------------- Mercenaries & Criminals ---------------- */
mon("Mercenaries & Criminals", "Cerberus Engineer", { cr: 3, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.8, ab: { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 },
  sk: ["electronics", "engineering"], sh: [15, 5],
  pw: { mod: "int", list: [["overload", 0], ["sentry-turret", 1]] },
  bio: "A tech specialist of the Cerberus black-ops cells who leaves tidy turrets and unfriendly code in her wake. Cerberus engineers pick fights on ground they have spent days preparing.",
  e: [
    F("Prepared Ground", "The engineer has advantage on initiative rolls in a location it has had at least one minute to prepare."),
    A("SMG Burst", "r", 6, "piercing", 1, "", { ab: "dex", range: [30, 90] }),
    B("Tool Burn", "A creature the engineer can see within 30 feet must succeed on a DC {dc} Constitution saving throw or have disadvantage on its next attack roll with a weapon that has a heat meter.")
  ] });

mon("Mercenaries & Criminals", "Cerberus Infiltrator", { cr: 5, size: "medium", type: "organic", al: "Lawful Evil", hpm: 0.75, ab: { str: 10, dex: 18, con: 12, int: 15, wis: 14, cha: 10 },
  sv: ["dex", "int"], sk: ["stealth", "electronics", "perception"], sh: [20, 10],
  pw: { mod: "int", list: [["sabotage", 3]] },
  bio: "A Cerberus operative sent in ahead of the strike team, who kills quietly, vanishes loudly and leaves little evidence of who paid for it.",
  e: [
    F("Tactical Cloak", "As a bonus action, the infiltrator becomes invisible for 1 minute or until it attacks or makes a power or takes damage. It can do this once per short rest."),
    F("Ambush Strike", "Once per turn, when it hits with a ranged attack against a creature that cannot see it, the infiltrator deals an extra 3d6 damage."),
    A("Sniper Rifle", "r", 10, "piercing", 1, "", { ab: "dex", range: [150, 450] }),
    A("Combat Knife", "m", 6, "slashing", 0.5, "", { ab: "dex" })
  ] });

mon("Mercenaries & Criminals", "Talon Trooper", { cr: 0.5, size: "medium", type: "organic", al: "Neutral Evil", hpm: 0.8, ab: { str: 13, dex: 13, con: 13, int: 9, wis: 10, cha: 9 },
  sk: ["intimidation"], sh: [5, 5],
  bio: "A foot soldier for a mercenary company that sells ruthlessness by the hour. Talon troopers are cheerful about the work and unenthusiastic about the benefits.",
  e: [
    F("Hired Gun", "The trooper has advantage on attack rolls against a creature that has been hit by an ally since the trooper's last turn."),
    A("Assault Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Rifle Butt", "m", 4, "bludgeoning", 0.5, "", { ab: "str" })
  ] });

mon("Mercenaries & Criminals", "Talon Heavy", { cr: 3, size: "medium", type: "organic", al: "Neutral Evil", hpm: 1, ab: { str: 16, dex: 11, con: 16, int: 9, wis: 11, cha: 9 },
  sk: ["athletics", "intimidation"], sh: [15, 5],
  bio: "The platoon's heavy gunner, slow and expensive and always kept to the second row. When a Talon heavy opens up, the squad takes a step back and lets it work.",
  e: [
    F("Suppressing Fire", "As a bonus action, the heavy can pick a 15-foot cube within 60 feet. Until the start of its next turn, each creature that ends its turn there or enters it takes 7 (2d6) piercing damage (DC {dc} Dexterity save for half)."),
    A("Heavy Blaster", "r", 10, "piercing", 1, "", { ab: "str", range: [40, 120] }),
    A("Armoured Backhand", "m", 6, "bludgeoning", 0.4, "", { ab: "str" })
  ] });

mon("Mercenaries & Criminals", "Shadow Broker Agent", { cr: 4, size: "medium", type: "organic", al: "Neutral Evil", hpm: 0.8, ab: { str: 10, dex: 16, con: 12, int: 16, wis: 14, cha: 14 },
  sk: ["deception", "electronics", "investigation", "stealth"], sh: [15, 5],
  bio: "A field operative of the information broker's network. An agent's ordinary job is to watch, listen and buy; the other job comes up when someone in the network has talked.",
  e: [
    F("Open Ear", "The agent has advantage on Wisdom (Insight) and Intelligence (Investigation) checks against creatures it has been watching for at least an hour."),
    T("Multiattack", "The agent makes two Silenced Pistol attacks or one Silenced Pistol attack and one Data-Spike use."),
    A("Silenced Pistol", "r", 8, "piercing", 0.55, "A creature hit by the attack cannot use reactions until the start of its next turn if it was unaware of the agent.", { ab: "dex", range: [50, 150] }),
    A("Data-Spike", "m", 6, "lightning", 0.45, "The target's shields are drained for 5 points of shield damage in addition.", { ab: "dex" })
  ] });

mon("Mercenaries & Criminals", "Shadow Broker Enforcer", { cr: 8, size: "medium", type: "organic", al: "Neutral Evil", hpm: 0.85, ab: { str: 18, dex: 15, con: 17, int: 12, wis: 14, cha: 14 },
  sv: ["str", "con"], sk: ["intimidation", "perception"], sh: [30, 10],
  bio: "A senior bodyguard and debt collector that the network sends when a message needs to be delivered in person. The enforcer is big, polite and entirely immune to bargaining.",
  e: [
    F("Unmoved", "The enforcer cannot be frightened or charmed while it has shields remaining."),
    T("Multiattack", "The enforcer makes two Shock Gauntlet attacks, and can make a Pistol attack as a bonus action if it did not move."),
    A("Shock Gauntlet", "m", 10, "lightning", 0.4, "", { ab: "str" }),
    A("Heavy Pistol", "r", 10, "piercing", 0.2, "", { ab: "dex", range: [60, 180] }),
    S("Pay Up", "One creature within 30 feet", "wis", 10, "psychic", 0.3, "On a failure, the creature is also frightened until the end of its next turn.", { recharge: [5, 6] })
  ] });

mon("Mercenaries & Criminals", "Vorcha Raider", { cr: 1, size: "medium", type: "organic", al: "Chaotic Evil", hpm: 1, ab: { str: 14, dex: 14, con: 15, int: 7, wis: 10, cha: 6 },
  sk: ["athletics", "survival"], se: { darkvision: 30 },
  bio: "A vorcha mercenary, always ready for a fight and always hungry. Vorcha adapt to injury so quickly that it can be hard to tell when they are actually losing.",
  e: [
    F("Rapid Adaptation", "The raider regains 3 hit points at the start of its turn if it has at least 1 hit point. It gains resistance to the damage type that dealt the most damage to it last turn (until the end of its next turn)."),
    A("Salvage Shotgun", "r", 8, "piercing", 0.6, "", { ab: "dex", range: [20, 60] }),
    A("Claws", "m", 6, "slashing", 0.4, "", { ab: "str" })
  ] });

mon("Mercenaries & Criminals", "Vorcha Berserker", { cr: 3, size: "medium", type: "organic", al: "Chaotic Evil", hpm: 1.1, ab: { str: 17, dex: 14, con: 17, int: 6, wis: 10, cha: 6 },
  sk: ["athletics", "intimidation"], se: { darkvision: 30 },
  bio: "A vorcha who has taken so much damage that more has stopped bothering it. Berserkers are sent in to open fights for the rest of the pack, and the vorcha around them tend to step aside.",
  e: [
    F("Rapid Adaptation", "The berserker regains 5 hit points at the start of its turn if it has at least 1 hit point."),
    F("Bloodied Frenzy", "While at half hit points or fewer, the berserker has advantage on melee attack rolls but attack rolls against it have advantage."),
    T("Multiattack", "The berserker makes two Claws attacks."),
    A("Claws", "m", 8, "slashing", 0.5, "", {})
  ] });

mon("Mercenaries & Criminals", "Raloi Smuggler", { cr: 2, size: "medium", type: "organic", al: "Chaotic Neutral", hpm: 0.8, ab: { str: 9, dex: 17, con: 12, int: 14, wis: 12, cha: 14 },
  sk: ["deception", "sleight-of-hand", "stealth"], se: { darkvision: 60 }, sh: [10, 5],
  bio: "The raloi are described only briefly in the setting, so this block is a pure headcanon sketch: a quick, quiet trader of untraceable goods who prefers slipping away to winning a fight.",
  e: [
    F("Slippery", "The smuggler can take the Disengage action as a bonus action."),
    T("Multiattack", "The smuggler makes two Spindle Pistol attacks."),
    A("Spindle Pistol", "r", 8, "lightning", 0.5, "", { ab: "dex", range: [50, 150] })
  ] });

/* ---------------- Reaper Forces & Thralls ---------------- */
mon("Reaper Forces", "Indoctrinated Trooper", { cr: 0.5, size: "medium", type: "organic", al: "Neutral Evil", hpm: 0.9, ab: { str: 12, dex: 12, con: 12, int: 6, wis: 8, cha: 6 },
  sh: [5, 5], ci: ["frightened", "charmed"],
  bio: "A soldier whose will has been worn away by long exposure to a Reaper's signal. They fight on in their old unit's formation, with the same discipline and none of the instinct for self-preservation.",
  e: [
    F("Numb to Fear", "The trooper cannot be frightened and ignores the penalties of the first condition that would reduce its speed each round."),
    A("Service Rifle", "r", 8, "piercing", 1, "", { ab: "dex", range: [60, 180] }),
    A("Blank Swing", "m", 4, "bludgeoning", 0.5, "", { ab: "str" })
  ] });

mon("Reaper Forces", "Leviathan Thrall", { cr: 3, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.9, ab: { str: 12, dex: 12, con: 14, int: 10, wis: 8, cha: 6 },
  sk: ["perception"], sh: [10, 5], ci: ["charmed"],
  bio: "A dominated being, quiet and loyal to something it cannot describe. A thrall stands guard where it was told to stand and strikes when the sleeper's will tugs on it.",
  e: [
    F("Mind Tether", "If the thrall's controlling entity is within 120 feet, the thrall has advantage on saving throws against being frightened or stunned, and can use its reaction to make one Pale Strike when an ally within 5 feet is hit."),
    F("Whisper Pulse", "Creatures that start their turn within 10 feet of the thrall must succeed on a DC {dc} Wisdom saving throw or have disadvantage on the next attack roll they make before the end of the turn."),
    A("Pale Strike", "m", 8, "psychic", 0.6, "", { ab: "str" }),
    A("Fixed Pistol", "r", 8, "piercing", 0.4, "", { ab: "dex", range: [40, 120] })
  ] });

mon("Reaper Forces", "Reaper Destroyer", { cr: 22, size: "gargantuan", type: "synorg", al: "Neutral Evil", hpm: 1, acd: 1, ab: { str: 28, dex: 8, con: 28, int: 22, wis: 18, cha: 18 },
  sv: ["con", "int", "wis"], sk: ["perception", "intimidation"], sp: { walk: 40 }, se: { darkvision: 120 }, sh: [100, 10], dr: ["fire", "cold", "force"], ci: ["frightened", "charmed", "stunned"], di: ["poison", "psychic"],
  bio: "A legged Reaper-class war machine, towering over buildings. Its beam sets whole streets alight, and the thing is patient, merciless and usually accompanied by smaller thralls.",
  e: [
    F("Legendary Resistance", "If the destroyer fails a saving throw, it can choose to succeed instead (up to 3 times per day)."),
    F("Hardened Carapace", "Attacks against the destroyer from small arms deal half damage to its shields."),
    T("Multiattack", "The Reaper Destroyer makes two Leg Stomp attacks and uses Focused Beam if available, or makes four Leg Stomp attacks."),
    A("Leg Stomp", "m", 12, "bludgeoning", 0.2, "", { reach: 20 }),
    S("Focused Beam", "Each creature in a 120-foot line that is 10 feet wide", "dex", 12, "fire", 1.2, "A creature that fails the save is also primed (fire-primed, consumed on the next lightning, cold or force damage).", { recharge: [5, 6] }),
    L("Stomp", "The destroyer makes one Leg Stomp attack."),
    L("Sweep Fire", "Each creature in a 20-foot radius around a point within 60 feet takes 12 (3d8) fire damage (DC {dc} Dexterity save for half).", 2),
    L("Wake of Dread", "Each creature within 60 feet that can see the destroyer must succeed on a DC {dc} Wisdom saving throw or be frightened until the end of its next turn.", 3)
  ] });

/* ---------------- Wildlife ---------------- */
mon("Wildlife", "Maw Hatchling", { cr: 3, size: "large", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 18, dex: 8, con: 18, int: 2, wis: 10, cha: 4 },
  sk: ["perception"], sp: { walk: 30, burrow: 30 }, se: { blindsight: 60 },
  bio: "A young thresher maw, still small enough to be fought by a squad. It lacks the full-grown beast's acid-spit range, but it still bursts from the ground at impressive speed.",
  e: [
    F("Tremor-Sense", "The hatchling can sense creatures that touch the ground within 60 feet."),
    F("Burst from Below", "If the hatchling emerges from underground and hits a creature, that creature must succeed on a DC {dc} Strength saving throw or be knocked prone."),
    T("Multiattack", "The maw hatchling makes one Bite attack and one Tail Slam attack."),
    A("Bite", "m", 10, "piercing", 0.55, ""),
    A("Tail Slam", "m", 8, "bludgeoning", 0.45, "", { reach: 10 })
  ] });

mon("Wildlife", "Gas Bag", { cr: 0.25, size: "medium", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 8, dex: 8, con: 12, int: 1, wis: 8, cha: 3 },
  sp: { walk: 0, fly: 20 }, hover: true,
  bio: "A drifting, bladder-bodied creature that fills its sacs with a heavy gas to float. A gas bag will not hurt anyone on purpose, but one pierced overhead tends to spoil a day.",
  e: [
    F("Burst Sacs", "When the gas bag dies, it releases a 10-foot radius cloud. Each creature in it must succeed on a DC {dc} Constitution saving throw or take 4 (1d8) poison damage and be poisoned until the end of its next turn."),
    A("Tendril Lash", "m", 4, "bludgeoning", 1, "", { ab: "str", reach: 10 })
  ] });

mon("Wildlife", "Fishdog", { cr: 0.125, size: "small", type: "organic", al: "Unaligned", hpm: 1, ab: { str: 8, dex: 14, con: 10, int: 2, wis: 12, cha: 6 },
  sk: ["perception"], sp: { walk: 30, swim: 40 }, se: { darkvision: 30 },
  bio: "The name is a joke that stuck: a little amphibious scavenger with a barking call, a flat tail and a surprising amount of curiosity. Fishdogs live around tidal flats and docks and mooch from anyone who feeds them.",
  e: [
    F("Hold Breath", "The fishdog can hold its breath for 15 minutes."),
    A("Nip", "m", 4, "piercing", 1, "", { ab: "dex" })
  ] });

mon("Wildlife", "Kakliosaur", { cr: 5, size: "large", type: "organic", al: "Unaligned", hpm: 1.05, ab: { str: 20, dex: 12, con: 18, int: 2, wis: 12, cha: 6 },
  sv: ["str", "con"], sk: ["perception"], sp: { walk: 40 }, se: { darkvision: 60 },
  bio: "A big salarian-world predator with a bony crest and sharp teeth, built like a charging boulder. In the wild it is a lone hunter that prefers to run its prey down in open terrain.",
  e: [
    F("Trample", "If the kakliosaur moves at least 20 feet in a straight line toward a creature and hits it with Gore, the creature must succeed on a DC {dc} Strength saving throw or be knocked prone. If it is prone, the kakliosaur can make one Bite attack as a bonus action."),
    T("Multiattack", "The kakliosaur makes one Bite attack and one Gore attack."),
    A("Bite", "m", 10, "piercing", 0.5, ""),
    A("Gore", "m", 8, "piercing", 0.5, "")
  ] });

/* ---------------- Quillari ---------------- */
mon("Quillari", "Quillari Windrunner", { cr: 1, size: "small", type: "organic", al: "Neutral Good", hpm: 0.7, ab: { str: 8, dex: 17, con: 10, int: 12, wis: 14, cha: 12 },
  sk: ["acrobatics", "perception"], sp: { walk: 20, fly: 50 }, hover: true, sh: [10, 5],
  bio: "A light skirmisher of the Skein Spires, hollow-boned and fast in the air. Windrunners carry word between spire-cities, and defend the messages as fiercely as the people who send them.",
  e: [
    F("Hollow Bones", "The windrunner takes no fall damage and has advantage on saving throws against being knocked prone or pushed, but takes 1d4 extra damage from each critical hit."),
    F("Wind-Debt Song", "When an ally within 30 feet hits a creature, the windrunner can hum a short wind-debt line as a reaction: the ally adds 1d4 to the damage roll. The windrunner can do this three times per short rest.", {}),
    T("Multiattack", "The windrunner makes two Pinion Dart-Gun attacks, or one Dart-Gun attack and one Talon-Spur attack."),
    A("Pinion Dart-Gun", "r", 6, "piercing", 0.5, "No penalty on this attack while flying or hovering.", { ab: "dex", range: [25, 75] }),
    A("Talon-Spur", "m", 6, "slashing", 0.5, "If the windrunner moved at least 20 feet downward in a straight line before the hit, the target takes an extra 1d6 slashing damage.", { ab: "dex" })
  ] });

mon("Quillari", "Spire Lancer", { cr: 4, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.7, ab: { str: 9, dex: 18, con: 12, int: 12, wis: 15, cha: 11 },
  sv: ["dex", "wis"], sk: ["perception", "stealth"], sp: { walk: 25, fly: 50 }, hover: true, sh: [15, 5],
  bio: "A sharpshooter of the upper spires, who stays above any fight and fires down at those below. A spire lancer does her best work from a point nobody else can reach, and remembers every debt owed on the way.",
  e: [
    F("High Ground", "While the lancer is at least 10 feet above its target, its ranged attacks deal an extra 1d6 damage and ignore half cover."),
    F("Wind-Reader", "Wind and weather do not affect the lancer's ranged attacks, and she has advantage on Wisdom (Perception) checks in storms."),
    A("Updraft Lance", "r", 10, "piercing", 1, "", { ab: "dex", range: [300, 900] }),
    A("Quill-Knife", "m", 4, "piercing", 0.4, "", { ab: "dex" }),
    R("Catch the Gust", "When a creature moves to within 5 feet of the lancer, she moves up to 20 feet away without provoking.")
  ] });

mon("Quillari", "Storm-Elder Windcaller", { cr: 8, size: "medium", type: "organic", al: "Lawful Good", hpm: 0.9, ab: { str: 8, dex: 16, con: 12, int: 14, wis: 18, cha: 16 },
  sv: ["wis", "cha"], sk: ["insight", "perception", "performance"], sp: { walk: 20, fly: 60 }, hover: true, sh: [30, 10],
  bio: "A senior singer of a nest-clan, who can sing a storm's tempo into a battle. Windcallers keep the long record of wind-debts, and sing a dishonest person right out of the sky.",
  e: [
    F("Debt-Song", "As a bonus action, the windcaller chooses a creature it can see within 60 feet. That creature must succeed on a DC {dc} Wisdom saving throw or owe a debt: it takes 1d6 psychic damage each time it attacks one of the windcaller's allies, until the end of the windcaller's next turn."),
    F("Storm's Favour", "The windcaller has resistance to lightning and thunder damage."),
    T("Multiattack", "The windcaller makes two Pinion Dart-Gun attacks and uses Gale Chorus if it is available."),
    A("Pinion Dart-Gun", "r", 6, "piercing", 0.4, "", { ab: "dex", range: [25, 75] }),
    S("Gale Chorus", "Each creature in a 30-foot radius centred on a point within 90 feet", "str", 8, "thunder", 1.1, "A creature that fails is also pushed 15 feet from the centre and knocked prone.", { recharge: [5, 6] }),
    S("Lightning Tithe", "One creature the windcaller can see within 90 feet", "dex", 10, "lightning", 0.7, "", { perDay: 3 })
  ] });

/* ---------------- Dhorrun ---------------- */
mon("Dhorrun", "Tide-wright Salvager", { cr: 2, size: "medium", type: "organic", al: "Lawful Good", hpm: 1, acd: 1, ab: { str: 16, dex: 10, con: 18, int: 12, wis: 12, cha: 10 },
  sk: ["athletics", "engineering"], sp: { walk: 20, swim: 40 }, se: { darkvision: 120 }, dr: ["bludgeoning"], sh: [10, 5],
  bio: "A salvage diver of the ice-moon guilds, heavy, slow and tireless. A salvager takes what the wreck will give and carries its crewmates' debts as faithfully as its own tools.",
  e: [
    F("Pressure-Bred", "The salvager has resistance to bludgeoning damage and to cold damage, and is not harmed by deep water or vacuum for 1 hour."),
    F("Share the Catch", "When the salvager takes damage while an ally is within 5 feet, it can use a reaction to take half of the damage the ally would take from the same source."),
    A("Cavitation Pistol", "r", 8, "force", 0.5, "You ignore attack-roll penalties from water, smoke or fog.", { ab: "dex", range: [60, 180] }),
    A("Salvage Hook", "m", 8, "piercing", 0.5, "", { ab: "str" })
  ] });

mon("Dhorrun", "Brine Lancer", { cr: 5, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 1.05, acd: 1, ab: { str: 18, dex: 10, con: 18, int: 10, wis: 12, cha: 10 },
  sv: ["str", "con"], sk: ["athletics"], sp: { walk: 20, swim: 40 }, se: { darkvision: 120 }, dr: ["bludgeoning", "cold"], sh: [20, 10],
  bio: "A guild's dock-guard armed with a harpoon-turned-weapon, intended to hold a boarding lane. A brine lancer stands over a hatch with the haft planted and does not give way.",
  e: [
    F("Brace", "While the lancer has not moved on its turn, it has advantage on Strength saving throws and its melee attacks gain +1 to hit."),
    T("Multiattack", "The Dhorrun brine lancer makes two Brine Lance attacks."),
    A("Brine Lance", "m", 10, "piercing", 0.5, "On a hit, the lancer can use its bonus action to pull the target 10 feet toward it (DC {dc} Strength save negates).", { reach: 10 }),
    R("Hold the Hatch", "When a creature moves into a space within the lancer's reach, it can make one Brine Lance attack against it.")
  ] });

mon("Dhorrun", "Tide-wright Guildmaster", { cr: 9, size: "large", type: "organic", al: "Lawful Neutral", hpm: 1.1, acd: 1, ab: { str: 20, dex: 8, con: 20, int: 14, wis: 14, cha: 14 },
  sv: ["str", "con", "wis"], sk: ["athletics", "engineering", "insight"], sp: { walk: 20, swim: 40 }, se: { darkvision: 120 }, dr: ["bludgeoning", "cold"], sh: [30, 10],
  bio: "The eldest of a salvage guild: enormous, patient and wearing more reinforced plating than clothing. A guildmaster's word is a binding contract, and the cost of breaking one is spoken in depth.",
  e: [
    F("Overbuilt", "The guildmaster has advantage on saving throws against being knocked prone, pushed or moved against its will, and its armour cannot be reduced below AC 15."),
    F("Guild Oath", "As a bonus action, the guildmaster names an ally within 30 feet. Until the end of its next turn, the ally has resistance to all damage and the guildmaster takes 5 damage that it cannot reduce."),
    T("Multiattack", "The Dhorrun guildmaster makes two attacks, using Thrum-Gun, Brine Lance, or both."),
    A("Thrum-Gun", "r", 10, "thunder", 0.5, "The target must succeed on a DC {dc} Constitution saving throw or be deafened until the end of its next turn.", { ab: "str", range: [10, 20] }),
    A("Brine Lance", "m", 10, "piercing", 0.5, "", { reach: 10 }),
    S("Pressure Surge", "Each creature in a 20-foot radius centred on the guildmaster", "con", 10, "force", 0.9, "A creature that fails is also pushed 10 feet and knocked prone.", { recharge: [5, 6] })
  ] });

/* ---------------- Ossurans ---------------- */
mon("Ossurans", "Ossuran Resonance Guard", { cr: 3, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 1, acd: 1, ab: { str: 16, dex: 9, con: 18, int: 12, wis: 14, cha: 10 },
  sk: ["perception"], sp: { walk: 25 }, se: { darkvision: 60, tremorsense: 30 }, dr: ["piercing", "slashing"], sh: [15, 5],
  bio: "A hall warden of the resonance-halls, slow-moving and ringing like a bell when struck. Guards hold a position well past the point where it makes sense, because they gave their tone to it.",
  e: [
    F("Crystalline Hide", "The guard has resistance to piercing and slashing damage from non-magical sources and from weapons without the Bypass Shields property. A thunder damage hit makes it ring: the next attack roll it makes before the end of its next turn deals an extra 1d4 thunder damage."),
    T("Multiattack", "The Ossuran guard makes two attacks, using Tuning-Fork Carbine or Sliver Caster."),
    A("Tuning-Fork Carbine", "r", 8, "thunder", 0.5, "Resonance Build: each consecutive hit on the same target this turn adds +1 damage (to a maximum of +3).", { ab: "str", range: [60, 180] }),
    A("Sliver Caster", "r", 6, "piercing", 0.5, "On a critical hit, the target takes an extra 1d6 piercing damage.", { ab: "dex", range: [15, 45] })
  ] });

mon("Ossurans", "Ossuran Chord-Singer", { cr: 6, size: "medium", type: "organic", al: "Neutral Good", hpm: 0.95, acd: 1, ab: { str: 14, dex: 10, con: 18, int: 14, wis: 16, cha: 17 },
  sv: ["con", "wis"], sk: ["insight", "performance"], sp: { walk: 25 }, se: { darkvision: 60, tremorsense: 30 }, dr: ["piercing", "slashing"], sh: [20, 10],
  bio: "A singer whose voice can be felt in the ground a hundred feet away. Chord-singers tune the sound of a battle: they steady friends with a low hum and shatter foes with a clear high note.",
  e: [
    F("Perfect Pitch", "The chord-singer cannot be deafened and has advantage on saving throws against sonic and thunder effects."),
    B("Steadying Hum", "Allies within 30 feet gain 5 temporary hit points and advantage on saving throws against being frightened until the start of the singer's next turn.", { recharge: [5, 6] }),
    T("Multiattack", "The chord-singer makes two Tuning-Fork Carbine attacks or uses Shattering Chord."),
    A("Tuning-Fork Carbine", "r", 8, "thunder", 0.5, "", { ab: "str", range: [60, 180] }),
    S("Shattering Chord", "Each creature in a 30-foot cone", "con", 8, "thunder", 1, "A creature that fails is also deafened until the end of its next turn; a creature that has been deafened by the chord takes 1d8 extra damage if hit by another thunder source before the end of the round.", { recharge: [4, 5, 6] })
  ] });

mon("Ossurans", "Grave-Bell Warden", { cr: 11, size: "large", type: "organic", al: "Lawful Neutral", hpm: 1.05, acd: 1, ab: { str: 21, dex: 8, con: 22, int: 12, wis: 16, cha: 14 },
  sv: ["str", "con", "wis"], sk: ["perception", "intimidation"], sp: { walk: 25 }, se: { darkvision: 60, tremorsense: 60 }, dr: ["piercing", "slashing", "bludgeoning"], di: ["thunder"], sh: [50, 10],
  bio: "A crystalline hall-warden of the highest rank, who swings an enormous bell-maul like a ram. Its strike rings out through the whole hall, and the Ossuran who made the vow rarely has to land more than three of them.",
  e: [
    F("Ringing Hide", "The warden has resistance to bludgeoning, piercing and slashing damage and is immune to thunder damage. Each time it takes damage while shields are down, it emits a ring: creatures within 10 feet must succeed on a DC {dc} Constitution saving throw or be deafened until the end of their next turn."),
    F("Legendary Resistance", "If the warden fails a saving throw, it can choose to succeed instead (up to 2 times per day)."),
    T("Multiattack", "The Grave-Bell warden makes two Grave-Bell Maul attacks."),
    A("Grave-Bell Maul", "m", 12, "thunder", 0.5, "A target must succeed on a DC {dc} Constitution saving throw or be deafened until the end of its next turn.", { reach: 10 }),
    S("Toll of Ages", "Each creature in a 40-foot radius centred on the warden", "con", 10, "thunder", 1.1, "A creature that fails is also knocked prone and cannot hear for 1 minute.", { recharge: [5, 6] }),
    L("Toll", "The warden strikes the ground; each creature within 10 feet must succeed on a DC {dc} Strength saving throw or fall prone.", 2),
    L("Maul Swing", "The warden makes one Grave-Bell Maul attack.")
  ] });

/* ---------------- Vethrin ---------------- */
mon("Vethrin", "Vethrin Warren Skulker", { cr: 1, size: "medium", type: "organic", al: "Neutral", hpm: 0.8, ab: { str: 11, dex: 16, con: 12, int: 11, wis: 14, cha: 12 },
  sk: ["perception", "stealth"], sp: { walk: 30, burrow: 20 }, se: { blindsight: 30, darkvision: 120 }, sh: [10, 5],
  bio: "A scout of the dark tunnels, whose skin flickers with light-speech that can only be seen at close range. Skulkers speak in pulses, not words, and a whole patrol can agree on a plan in the time it takes you to blink.",
  e: [
    F("Light-Speech", "The skulker can communicate silently with other Vethrin within 60 feet that can see its lightpatterns. Vethrin allies within 30 feet cannot be surprised while the skulker is aware of the danger."),
    F("Light Sensitive", "While in bright light, the skulker has disadvantage on attack rolls and Wisdom (Perception) checks that rely on sight."),
    A("Glowmoth Spitter", "r", 8, "acid", 0.6, "The target has -1 AC until the end of its next turn (does not stack).", { ab: "dex", range: [60, 180] }),
    A("Burrow-Fang", "m", 6, "piercing", 0.4, "", { ab: "dex" })
  ] });

mon("Vethrin", "Vethrin Lantern Duelist", { cr: 5, size: "medium", type: "organic", al: "Lawful Neutral", hpm: 0.85, ab: { str: 12, dex: 18, con: 14, int: 12, wis: 16, cha: 14 },
  sv: ["dex", "wis"], sk: ["acrobatics", "perception", "stealth"], sp: { walk: 35, burrow: 20 }, se: { blindsight: 30, darkvision: 120 }, sh: [20, 10],
  bio: "A formal duellist of a matriarchal warren, who fights in darkness and values grace more than speed. A Lantern duellist's skin flares only to throw the opponent off, and only once.",
  e: [
    F("Dark Duel", "While the duellist and its target are both in dim light or darkness, the duellist has advantage on attack rolls against it."),
    F("Light Sensitive", "While in bright light, the duellist has disadvantage on attack rolls and Wisdom (Perception) checks that rely on sight."),
    T("Multiattack", "The duellist makes two Fang of the Burrow-Mother attacks, or one Fang and one Glowmoth Spitter attack."),
    A("Fang of the Burrow-Mother", "m", 8, "piercing", 0.5, "On a hit, the target has disadvantage on Wisdom (Perception) checks until the end of its next turn.", { ab: "dex" }),
    A("Glowmoth Spitter", "r", 8, "acid", 0.5, "", { ab: "dex", range: [60, 180] }),
    S("Lantern-Burst", "Each creature in a 15-foot cone", "con", 6, "radiant", 0.6, "A creature that fails is also blinded until the end of its next turn.", { recharge: [5, 6] })
  ] });

mon("Vethrin", "Vethrin Warren Matriarch", { cr: 10, size: "large", type: "organic", al: "Lawful Neutral", hpm: 1, ab: { str: 16, dex: 17, con: 18, int: 14, wis: 18, cha: 20 },
  sv: ["dex", "wis", "cha"], sk: ["intimidation", "insight", "perception"], sp: { walk: 35, burrow: 30 }, se: { blindsight: 60, darkvision: 120 }, sh: [40, 10],
  bio: "The head of a warren and, by right of duel, every other Vethrin in it. She commands with a language of light that her kin read at once, and fights with a long ceremonial blade and a surprising amount of generosity toward guests.",
  e: [
    F("Warren Command", "As a bonus action, the matriarch signals up to three Vethrin allies within 60 feet, each of which can use its reaction to move up to half its speed or make one weapon attack."),
    F("Light Sensitive", "While in bright light, the matriarch has disadvantage on attack rolls and Wisdom (Perception) checks that rely on sight."),
    T("Multiattack", "The Vethrin matriarch makes three attacks, using Fang of the Burrow-Mother, Glowmoth Spitter, or both."),
    A("Fang of the Burrow-Mother", "m", 10, "piercing", 0.33, "On a hit, the target must succeed on a DC {dc} Constitution saving throw or have disadvantage on Wisdom (Perception) checks and attack rolls until the end of its next turn.", { ab: "dex", reach: 10 }),
    A("Glowmoth Spitter", "r", 8, "acid", 0.33, "", { ab: "dex", range: [60, 180] }),
    S("Matriarch's Flare", "Each creature in a 30-foot radius centred on the matriarch", "con", 8, "radiant", 0.8, "A creature that fails is also blinded until the end of its next turn.", { recharge: [5, 6] })
  ] });

/* ---------------- Amalgamates (Zxlth'rk) ---------------- */
const AMAL_FEATS = [
  F("Resonance Link", "Allied Amalgamates within 30 feet of this creature share its senses. None of them can be surprised while at least one of them is aware of the danger, and an ally gains advantage on Wisdom (Perception) checks while within 30 feet of another Amalgamate."),
  F("Panoramic Sight", "Its many tracking eyes give it advantage on Wisdom (Perception) checks that rely on sight, and attack rolls against it never gain advantage from flanking or from the attacker being hidden from it.")
];
const CHITIN_PLATING = R("Chitin Plating", "When the creature is hit by an attack, it can secrete a layer of chitin to gain +2 AC against that attack, possibly turning a hit into a miss. Until the end of its next turn it also gains 5 temporary hit points.", { recharge: [5, 6] });

mon("Amalgamates", "Amalgamate Envoy", { cr: 0.5, size: "medium", type: "organic", al: "Lawful Good", hpm: 0.9, ab: { str: 10, dex: 14, con: 12, int: 14, wis: 14, cha: 16 },
  sk: ["insight", "perception", "persuasion"], sp: { walk: 30 }, se: { darkvision: 60 }, sh: [5, 5],
  bio: "A delegate of the Confluence: a lean, grey-mottled being with an elongated chitin head, luminous veins and several eyes. In talks it speaks in layered harmonies and trills; in danger it escorts the talking party out in good order.",
  e: [
    ...AMAL_FEATS, CHITIN_PLATING,
    F("Camouflage", "The envoy has advantage on Dexterity (Stealth) checks while standing still against a surface, as its skin changes pattern to match."),
    B("Flash Signal", "Bioluminescent veins burst with light. Each creature within 15 feet that can see the envoy must succeed on a DC {dc} Constitution saving throw or be blinded until the end of the envoy's next turn.", { recharge: [5, 6] }),
    A("Resonance Lance", "r", 6, "force", 1, "", { ab: "dex", range: [40, 120] }),
    A("Carapace Spike", "m", 4, "piercing", 0.5, "", { ab: "dex" })
  ] });

mon("Amalgamates", "Khy'trix'al Mender", { cr: 3, size: "medium", type: "organic", al: "Lawful Good", hpm: 0.85, ab: { str: 10, dex: 14, con: 14, int: 17, wis: 16, cha: 14 },
  sv: ["int", "wis"], sk: ["medicine", "science", "insight"], sp: { walk: 30 }, se: { darkvision: 60 }, sh: [15, 10],
  pw: { mod: "wis", list: [["first-aid", 0], ["guidance", 0], ["stimulant-pack", 3]] },
  bio: "A Khy'trix'al, or Mender of Paths: the healer and bio-engineer of a confluence. A mender patches wounds with grown tissue and stores its tools in compartments in its carapace.",
  e: [
    ...AMAL_FEATS, CHITIN_PLATING,
    F("Innate Powercasting", "The mender's innate power ability is Wisdom."),
    B("Grafting Pulse", "The mender touches an ally or a willing creature within 5 feet, which regains 2d8 + 3 hit points and ends one condition affecting it (blinded, deafened, poisoned or stunned).", { recharge: [5, 6] }),
    T("Spore Cloud", "The mender releases a 15-foot radius cloud centred on itself. Allies within it regain 1d6 hit points and gain advantage on saving throws against being poisoned until the start of the mender's next turn.", { perDay: 3 }),
    A("Spore Censer", "r", 6, "poison", 1, "On a hit, the target must succeed on a DC {dc} Constitution saving throw or be poisoned until the end of its next turn.", { ab: "dex", range: [30, 90] }),
    A("Grafting Needle", "m", 4, "piercing", 0.5, "", { ab: "dex" })
  ] });

mon("Amalgamates", "Confluence Cell", { cr: 4, size: "large", type: "organic", al: "Lawful Neutral", hpm: 1, ab: { str: 12, dex: 15, con: 14, int: 14, wis: 16, cha: 12 },
  sv: ["wis"], sk: ["perception"], sp: { walk: 30 }, se: { darkvision: 60 }, sh: [15, 10], dr: ["bludgeoning", "piercing", "slashing"],
  bio: "A small working group of Amalgamates, their minds joined by resonance, played as one creature with a cluster of bodies. The cell works in tight coordination: it surrounds, shares sight and falls back as one when its numbers thin.",
  e: [
    ...AMAL_FEATS,
    F("Shared Senses", "The cell cannot be surprised and ignores penalties from being blinded or deafened as long as it has at least half its hit points."),
    F("Swarm-Like", "The cell can occupy another creature's space and move through any opening wide enough for a Small creature. It cannot regain hit points or gain temporary hit points through any means other than Rejoin."),
    F("Dispersed Bodies", "While the cell has half its hit points or fewer, its attacks deal one fewer die of damage (minimum 1)."),
    B("Rejoin", "The cell regains 2d8 hit points as scattered members rejoin the working group.", { recharge: [5, 6] }),
    A("Chitin-Shard Caster", "r", 8, "piercing", 0.5, "", { ab: "dex", range: [30, 90] }),
    A("Many Hands", "m", 8, "slashing", 0.5, "The cell makes two such attacks if it began its turn adjacent to the target.", { ab: "dex" })
  ] });

mon("Amalgamates", "Amalgamate Biotic", { cr: 7, size: "medium", type: "organic", al: "Neutral Good", hpm: 0.9, ab: { str: 10, dex: 14, con: 14, int: 15, wis: 16, cha: 18 },
  sv: ["wis", "cha"], sk: ["perception", "insight"], sp: { walk: 30 }, se: { darkvision: 60 }, sh: [25, 10], bar: [4, 3],
  pw: { mod: "cha", list: [["lift", 0], ["pull", 0], ["singularity", 2], ["warp", 3]] },
  bio: "Biotics are very rare among the Amalgamates, and a gifted one is kept near the heart of a confluence. Its veins glow brighter when it sings, and the harmony of its voice becomes a tide of dark energy.",
  e: [
    ...AMAL_FEATS, CHITIN_PLATING,
    F("Biotic Barrier", "The Amalgamate can raise a barrier as a bonus action (4 ticks, 3 uses per short rest)."),
    F("Innate Powercasting", "The Amalgamate's innate power ability is Charisma."),
    F("Primer Harmony", "Lift and Singularity prime the creatures they catch. Warp detonating a primed creature deals an extra 2d8 force damage in a 10-foot radius."),
    T("Multiattack", "The Amalgamate makes two Resonance Lance attacks or casts one power and makes one Resonance Lance attack."),
    A("Resonance Lance", "r", 8, "force", 0.5, "", { ab: "dex", range: [60, 180] }),
    S("Harmonic Wave", "Each creature in a 30-foot cone", "str", 8, "force", 0.9, "A creature that fails is also pushed 10 feet and cannot hear for 1 round.", { recharge: [5, 6] })
  ] });

mon("Amalgamates", "Synthmorph Guardian", { cr: 9, size: "large", type: "synorg", al: "Lawful Neutral", hpm: 1.1, acd: 2, ab: { str: 22, dex: 10, con: 22, int: 10, wis: 14, cha: 8 },
  sv: ["str", "con"], sk: ["athletics", "perception"], sp: { walk: 30 }, se: { darkvision: 60 }, sh: [30, 10], dr: ["bludgeoning", "piercing", "slashing"], ci: ["frightened"],
  bio: "A synthmorph: an Amalgamate reinforced with chitin and bio-alloy plates, grown for heavy labour and the defence of a confluence's grown ships and habitats. The guardian is imposing on purpose and rarely does more than it must.",
  e: [
    ...AMAL_FEATS, CHITIN_PLATING,
    F("Bio-Alloy Plating", "The guardian has resistance to non-magical bludgeoning, piercing and slashing damage and does not take extra damage from critical hits against it while it has shields."),
    F("Hold the Line", "Enemies within 10 feet of the guardian have their speed reduced by 10 feet, and creatures that start their turn adjacent to it must succeed on a DC {dc} Strength saving throw to willingly move away from it."),
    T("Multiattack", "The synthmorph guardian makes two Slam attacks, or one Slam and one Resonance Lance attack."),
    A("Slam", "m", 12, "bludgeoning", 0.45, "A Large or smaller target must succeed on a DC {dc} Strength saving throw or be knocked prone.", { reach: 10 }),
    A("Resonance Lance", "r", 8, "force", 0.35, "", { ab: "str", range: [60, 180] }),
    S("Plate-Burst", "Each creature in a 15-foot radius centred on the guardian", "str", 10, "force", 0.8, "A creature that fails is also pushed 10 feet.", { recharge: [5, 6] })
  ] });

/* ==========================================================================
   Assembly
   ========================================================================== */
const avgDie = d => (d + 1) / 2;
const folderDocs = Object.fromEntries(FOLDER_ORDER.map((name, i) => {
  const _id = id(`${PACK}.folder.${name}`);
  return [name, { _id, name, type: "Actor", folder: null, sorting: "a", sort: i * 100, color: null, description: "", flags: {},
    _stats: stats(), _key: `!folders!${_id}` }];
}));
const table = [];

function build(m) {
  const row = ROWS[m.cr];
  if ( !row ) throw new Error(`No CR row for ${m.name}`);
  const key = `npc.${PACK}.${m.name}`;
  const _id = id(key);
  const prof = row.profBonus;
  const mod = Math.max(0, row.attack - prof);
  const dc = row.dc;
  const sub = s => s.replace(/\{dc\}/g, String(dc));
  const dp = m.dp ?? 1;

  // Ability scores: flavour values, with attack and power abilities pinned to the CR row.
  const score = { ...Object.fromEntries(ABILITIES.map(a => [a, 10])), ...m.ab };
  const pinned = {};
  const pin = (a, v, why) => { if ( pinned[a] !== undefined && pinned[a] !== v ) throw new Error(`${m.name}: ${a} pinned twice (${why})`); pinned[a] = v; score[a] = v; };
  for ( const e of m.e ) if ( e.k === "atk" ) { e.ab ??= e.rng === "r" ? "dex" : "str"; pin(e.ab, 10 + 2 * mod, "attack"); }
  if ( m.pw ) pin(m.pw.mod, 10 + 2 * Math.max(0, dc - 8 - prof), "power");
  const conMod = Math.floor((score.con - 10) / 2);

  const hpTarget = row.hp * (m.hpm ?? 1);
  const die = HITDIE[m.size] ?? 8;
  const n = Math.max(1, Math.round(hpTarget / (avgDie(die) + conMod)));
  const hpMax = Math.max(1, Math.floor(n * avgDie(die)) + n * conMod);
  const formula = `${n}d${die}${conMod ? ` ${conMod > 0 ? "+" : "-"} ${Math.abs(conMod * n)}` : ""}`;
  const ac = row.ac + (m.acd ?? 0);

  const items = [];
  let dprCheck = 0;
  const chosen = {};
  for ( const e of m.e ) {
    if ( e.k === "f" ) items.push(featureItem(key, { ...e, text: sub(e.text) }, "feature"));
    else if ( e.k === "t" ) items.push(featureItem(key, { ...e, text: sub(e.text) }, "action"));
    else if ( e.k === "b" ) items.push(featureItem(key, { ...e, text: sub(e.text) }, "bonus"));
    else if ( e.k === "r" ) items.push(featureItem(key, { ...e, text: sub(e.text) }, "reaction"));
    else if ( e.k === "l" ) items.push(featureItem(key, { ...e, text: sub(e.text) }, "legendary"));
    else if ( e.k === "atk" ) {
      const D = row.damage * dp * e.w;
      const count = Math.max(1, Math.round((D - mod) / avgDie(e.die)));
      const avg = Math.floor(count * avgDie(e.die)) + mod;
      const hit = `Hit: ${avg} (${count}d${e.die}${mod ? ` + ${mod}` : ""}) ${e.type} damage.${e.text ? ` ${sub(e.text)}` : ""}`;
      items.push(attackItem(key, { ...e, hit, parts: [part(count, e.die, e.type, "@mod")] }));
      chosen[e.name] = avg;
    } else if ( e.k === "sav" ) {
      const D = row.damage * dp * e.w;
      const count = e.w > 0 ? Math.max(1, Math.round(D / avgDie(e.die))) : 0;
      const avg = Math.floor(count * avgDie(e.die));
      const body = `${e.who} must make a DC ${dc} ${ABNAME[e.save]} saving throw${count ? `, taking ${avg} (${count}d${e.die}) ${e.type} damage on a failed save, or half as much on a success` : ""}.${e.text ? ` ${sub(e.text)}` : ""}`;
      items.push(featureItem(key, { name: e.name, text: body, recharge: e.recharge, perDay: e.perDay }, "action"));
      chosen[e.name] = avg;
    } else throw new Error(`bad entry in ${m.name}`);
  }
  if ( m.pw ) items.push(...powerItems(key, m.pw));
  if ( !items.some(i => i.type === "weapon") ) throw new Error(`${m.name}: no attack`);
  for ( const i of items ) i._key = `!actors.items!${_id}.${i._id}`;
  for ( const i of items ) for ( const ef of i.effects ?? [] ) ef._key = `!actors.items.effects!${_id}.${i._id}.${ef._id}`;
  const ids = items.map(i => i._id);
  if ( new Set(ids).size !== ids.length ) throw new Error(`${m.name}: duplicate item ids`);

  const hasLeg = m.e.some(e => e.k === "l");
  const size = SIZES[m.size];
  const abilities = Object.fromEntries(ABILITIES.map(a => [a, { value: score[a], proficient: (m.sv ?? []).includes(a) ? 1 : 0 }]));
  const skills = Object.fromEntries((m.sk ?? []).map(s => [SKILLS[s] ?? s, { value: 1 }]));
  const sh = m.sh ? { max: m.sh[0], regen: m.sh[1], value: m.sh[0] } : null;
  const flags = {};
  if ( sh ) flags.shields = sh;
  if ( m.bar ) flags.barrier = { enabled: true, maxTicks: m.bar[0], maxUses: m.bar[1] };
  const crText = m.cr === 0.5 ? "1/2" : m.cr === 0.25 ? "1/4" : m.cr === 0.125 ? "1/8" : String(m.cr);
  const bio = `<p>${m.bio}</p><p><strong>CR</strong> ${crText} (${row.xp.toLocaleString("en-US")} XP)</p>`
    + `<p><em>Headcanon/homebrew: this is not an official ME5e stat block. ${m.note ?? "The statistics are original, built from the ME5e CR benchmark table."}</em></p>`;
  const system = {
    abilities, skills,
    attributes: {
      ac: { flat: ac, calc: "natural", formula: "" },
      hp: { value: hpMax, max: hpMax, temp: null, tempmax: null, formula },
      movement: { speeds: m.sp ?? { walk: 30 }, units: "ft", hover: !!m.hover },
      senses: { ranges: m.se ?? {}, units: "ft", special: "" },
      spellcasting: m.pw?.mod ?? ""
    },
    details: {
      biography: { value: bio, public: "" }, alignment: m.al, type: { value: m.type, subtype: m.folder, swarm: "", custom: "" },
      cr: m.cr, environment: ""
    },
    traits: {
      size,
      di: { value: m.di ?? [], bypasses: [], custom: "" }, dr: { value: m.dr ?? [], bypasses: [], custom: "" },
      dv: { value: m.dv ?? [], bypasses: [], custom: "" }, ci: { value: m.ci ?? [], custom: "" },
      languages: { value: [], custom: "" }
    },
    resources: { legact: { value: hasLeg ? 3 : 0, max: hasLeg ? 3 : 0 }, legres: { value: 0, max: 0 }, lair: { value: false, initiative: null } },
    source: SOURCE
  };
  const tk = TOKEN[size] ?? 1;
  table.push([m.folder, m.name, m.cr, ac, row.ac, hpMax, row.hp, sh?.max ?? 0, Object.values(chosen).join("/")]);
  return {
    _id, name: m.name, type: "npc", img: ICON.npc, folder: folderDocs[m.folder]._id, system, items, effects: [],
    flags: { [MODULE_ID]: flags },
    prototypeToken: { name: m.name, displayName: 20, actorLink: false, width: tk, height: tk, disposition: -1, displayBars: 20,
      bar1: { attribute: "attributes.hp" }, bar2: { attribute: sh ? "attributes.shields" : null }, texture: { src: ICON.npc } },
    ownership: { default: 0 }, _stats: stats(), sort: 0, _key: `!actors!${_id}`
  };
}

const actors = MON.map(build);
const names = actors.map(a => a.name);
if ( new Set(names).size !== names.length ) throw new Error("duplicate actor names");
fs.rmSync(SRC, { recursive: true, force: true });
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(SRC, { recursive: true });
const used = new Set(actors.map(a => a.folder));
for ( const doc of [...Object.values(folderDocs).filter(f => used.has(f._id)), ...actors] ) {
  const slug = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  fs.writeFileSync(path.join(SRC, `${slug}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
}
await compilePack(SRC, OUT, { log: false });
const counts = {};
for ( const a of MON ) counts[a.folder] = (counts[a.folder] ?? 0) + 1;
console.log(`bestiary-extended: ${actors.length} NPCs`, counts);
if ( process.env.TABLE ) for ( const r of table ) console.log(r.join(" | "));
