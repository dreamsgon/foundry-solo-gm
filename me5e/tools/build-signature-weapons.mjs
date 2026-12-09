/**
 * Build the "Signature Weapons (Headcanon)" homebrew compendium: extra weapons for the playable species, four
 * original (non-canon) alien peoples and a few lore-only canon species. Everything here is homebrew, written for
 * this module; no text is copied from any wiki or game.
 * Usage: node tools/build-signature-weapons.mjs <data repo (unused, kept for convention)> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , , MODULES_DIR] = process.argv;
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));
const { syncPropertyActivities } = await import("../scripts/weapon-props.mjs");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const PACK = "signature-weapons";
const OUT = path.join(ROOT, "packs/homebrew", `${PACK}-0.20`);
const SRC = path.join(ROOT, `packs/_source/${PACK}`);

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});
const SOURCE = { custom: "Signature Weapons (headcanon)", book: "Homebrew", page: "", license: "", rules: "2014", revision: 1 };
const ICON = { melee: "icons/svg/sword.svg", ranged: "icons/svg/target.svg", note: "icons/svg/book.svg" };
const TYPES = { ar: "assaultRifle", hp: "heavyPistol", smg: "smg", sg: "shotgun", sn: "sniperRifle", melee: "melee" };
const RARITY = { common: "common", unc: "uncommon", rare: "rare", vrare: "veryRare" };
const PROPS = { two: 1, lgt: 1, hvy: 1, fin: 1, ver: 1, thr: 1, rch: 1, bst: 1, hip: 1, dtp: 1, rcl: 1, quiet: 1, arc: 1, bys: 1, vnt: 1 };
const VENT_NOTE = "Vented: this weapon uses no thermal clips. Spend an action to vent it and restore all of its heat.";

/* ------------------------------------------------------------------ */
/*  Data. [name, type, maker, dice, damage type, range|null, props, heat, price, rarity, kg, rules text, nod, opts]  */
/* ------------------------------------------------------------------ */
const PLAYABLE = [
  ["Angara", [
    ["Veshan Ripple", "smg", "Angaran skirmisher guilds", "2d6", "lightning", [20, 60], "hip,bst,lgt", 6, 17000, "unc", 3,
      "Kin-Link: once per turn, if an ally within 5 feet of the target has hit it since your last turn, add 1d4 lightning damage to your hit.",
      "Nods to the angara's close-knit, kin-first way of fighting and to the lightning-flavoured Andromeda arsenal. The design is original."],
    ["Eshra Scatterlance", "sg", "Angaran artisan houses", "2d6", "force", [15, 30], "two,hip,rcl", 3, 37000, "rare", 9,
      "On a hit, a Large or smaller target makes a DC 12 Strength saving throw or is pushed 5 feet away from you.",
      "Fills the angara's missing shotgun slot with a field-force scattergun. The name and design are original."]
  ]],
  ["Asari", [
    ["Armali Whisper", "smg", "Asari commando workshops", "2d6", "piercing", [25, 75], "quiet,hip,bst,lgt", 5, 17000, "unc", 3,
      "Its reports are muffled by a biotic damping field. Attacks with this weapon never give away your position by sound, and you stay hidden after a miss.",
      "A sound-dampened SMG in the spirit of the asari commando tradition. The weapon itself is original."],
    ["Thessian Lance", "sn", "Asari Republic armories", "2d8", "force", [300, 900], "two", 2, 39000, "rare", 12,
      "If you used a biotic power on the target earlier this turn, add 1d6 force damage on a hit.",
      "Imagines a sniper rifle tuned to resonate with biotic fields, a nod to asari biotic prowess. Original design."],
    ["Nos Astra Carbine", "ar", "Asari Republic armories", "1d10", "force", [90, 270], "two,bst,bys", 8, 36000, "rare", 8,
      "Bypasses Shields: the damage ignores a target's shield points. Burst Fire still costs 3 heat.",
      "A lean, shield-cutting carbine that rounds out the asari's weapon spread. Original design."]
  ]],
  ["Batarian", [
    ["Karshan Dissuader", "hp", "Batarian State Arms", "1d8", "piercing", [60, 180], "lgt,dtp", 7, 15000, "unc", 3,
      "Cowing Report: when you hit a creature that has not yet acted this combat, it has disadvantage on its first attack roll.",
      "Nods to the Hegemony's blunt, state-issue sidearms and its use of intimidation. Original design."],
    ["Skarn Raker", "smg", "Batarian State Arms", "2d6", "piercing", [20, 60], "hip,bst,lgt", 6, 17000, "unc", 3,
      "Close Work: add 1d4 piercing damage to hits against targets within 10 feet.",
      "Inspired by the four-eyed batarian preference for tight, ugly fights. Original design."],
    ["Hegemony Warden", "ar", "Batarian State Arms", "2d6", "piercing", [60, 180], "two,bst", 10, 36000, "rare", 11,
      "Anchored: you gain +1 to attack rolls with this weapon if you did not move this turn.",
      "A sturdy service rifle to sit beside the AT-12 Raider and Kishock harpoon gun. Original design."]
  ]],
  ["Drell", [
    ["Kalahira's Thorn", "sn", "Drell assassin guilds", "2d8", "piercing", [300, 900], "two,quiet", 2, 39000, "rare", 11,
      "Silent. If you attack from hiding and hit, you stay hidden unless the target succeeds on a DC 15 Wisdom (Perception) check.",
      "Invokes Kalahira, the goddess the drell revere, and the drell's reputation as patient assassins. Original design."],
    ["Ilmar Hush", "hp", "Drell assassin guilds", "1d8", "piercing", [60, 180], "quiet,dtp,lgt", 6, 34000, "rare", 3,
      "Opening Shot: once per combat, add 1d6 piercing damage to your first hit against a creature that has not acted yet.",
      "A suppressed pistol for the sort of drell who learned the trade from hanar patrons. Original design."],
    ["Rakhana Kukri", "melee", "Drell assassin guilds", "1d6", "slashing", null, "fin,lgt", 0, 17000, "unc", 2,
      "Unseen Edge: an attack roll of 19 or 20 against a creature that cannot see you is a critical hit.",
      "A quiet blade for close work, in keeping with the drell as stealthy killers. Original design."]
  ]],
  ["Elcor", [
    ["Dar Bulwark", "ar", "Elcor foundry collectives", "2d8", "piercing", [60, 180], "two,hvy,vnt", 8, 38000, "rare", 22,
      `Mounted along the shoulders and braced by a shield-frame. While you hold it you gain +1 AC against ranged attacks. ${VENT_NOTE}`,
      "Elcor are slow, massive quadrupeds, so this heavy rifle is built around standing firm. Original design.", { special: true }],
    ["Deliberate Thunder", "sg", "Elcor foundry collectives", "2d10", "thunder", [15, 30], "two,hvy,hip,rcl", 2, 58000, "vrare", 22,
      "Large or smaller creatures hit by this weapon make a DC 14 Strength saving throw or are knocked prone.",
      "A slow, ponderous cannon of a shotgun, fitting an elcor's measured manner. Original design."],
    ["Patience Rifle", "sn", "Elcor foundry collectives", "3d6", "piercing", [300, 900], "two,hvy", 1, 40500, "rare", 20,
      "If you did not move this turn or on your previous turn, add 1d6 piercing damage on a hit.",
      "Rewards the elcor trait of waiting and thinking before acting. Original design."]
  ]],
  ["Geth", [
    ["Pulse Sidearm", "hp", "Geth Armory", "1d8", "radiant", [60, 180], "lgt,dtp", 8, 34500, "rare", 3,
      "Consensus Lock: you gain +1 to hit a creature that one of your allies has attacked since your last turn.",
      "Fills a gap in the geth lineup (pulse rifle, plasma shotgun, plasma SMG) with a networked pistol. Original design."],
    ["Servo Shear", "melee", "Geth Armory", "1d8", "slashing", null, "fin,lgt", 0, 17000, "unc", 2,
      "On a critical hit, the target makes a DC 12 Strength saving throw or drops one item it is holding.",
      "A last-resort cutting arm for platforms caught in close quarters. Original design."]
  ]],
  ["Hanar", [
    ["Enkindled Glare", "hp", "Hanar enkindler houses", "1d6", "radiant", [60, 180], "lgt,dtp", 8, 14000, "unc", 3,
      "Flare: on a hit, the target makes a DC 10 Constitution saving throw or has disadvantage on its next attack roll before the end of its next turn.",
      "The hanar are bioluminescent and, in canon, do not fight, so a dazzling sidearm is pure headcanon."],
    ["Chorus Spray", "smg", "Hanar enkindler houses", "2d6", "lightning", [15, 45], "hip,bst,lgt,arc", 5, 17000, "unc", 3,
      "Lightning from this weapon arcs to a second creature within 5 feet of the target.",
      "Echoes the hanar's tentacled, bio-electric look. Entirely headcanon."],
    ["Nematocyst Whip", "melee", "Hanar enkindler houses", "1d8", "poison", null, "fin,rch", 0, 36000, "rare", 2,
      "Reach 10 feet. On a hit, the target makes a DC 12 Constitution saving throw or is poisoned until the end of its next turn.",
      "A stinging tendril-whip inspired by jellyfish biology. Entirely headcanon.", { reach: 10 }]
  ]],
  ["Human", [
    ["Rimward Homesteader", "sg", "Outer-colony fabricators", "2d6", "piercing", [15, 30], "two,hip,rcl", 4, 15000, "unc", 9,
      "Frontier Build: when you roll a 1 on a damage die with this weapon, you can reroll it once.",
      "Humans already have plenty of weapons; this adds a rugged colonist's shotgun in the style of the Terminus fringe. Original design."],
    ["Sol Rescue Cutter", "melee", "Alliance rescue corps", "1d8", "slashing", null, "ver", 0, 13000, "unc", 4,
      "Versatile (1d10). Breacher: deals double damage to doors, barricades and other objects.",
      "A rescue axe repurposed as a weapon. Humans are well covered already, so this is a small headcanon addition."]
  ]],
  ["Kett", [
    ["Behemoth Rendhammer", "melee", "Kett exalted forges", "2d8", "bludgeoning", null, "two,hvy", 0, 41000, "rare", 20,
      "Frenzy: while you are at or below half your hit point maximum, add 1d6 bludgeoning damage to your hits.",
      "Built for behemoths, the former krogan whom the kett reshaped. The kett already have many arms; this is a headcanon extension."],
    ["Chosen Brand-Pistol", "hp", "Kett exalted forges", "1d8", "fire", [90, 270], "lgt,dtp", 6, 36000, "rare", 4,
      "Brand: a creature hit takes 1d4 fire damage at the start of its next turn unless it uses its action to douse the flames.",
      "Suggests the weapons of a Chosen, an exalted kett of high standing. Headcanon."],
    ["Ascendant Choir Carbine", "ar", "Kett exalted forges", "2d6", "fire", [90, 270], "two,bst", 8, 38000, "rare", 9,
      "Choir Chord: gain +1 to attack rolls for each other kett within 30 feet of you (maximum +2).",
      "Plays on the kett's collective of exalted voices. Headcanon."]
  ]],
  ["Krogan", [
    ["Rite-Breaker", "hp", "Krogan clan foundries", "1d12", "piercing", [60, 180], "", 3, 38000, "rare", 7,
      "On a hit, the target makes a DC 12 Strength saving throw or is pushed 10 feet.",
      "A hand-cannon sized for krogan hands, a nod to their love of overkill. Original design."],
    ["Rampage Rattler", "smg", "Krogan clan foundries", "2d6", "piercing", [15, 45], "hip,bst,rcl", 6, 36000, "rare", 8,
      "Blood Rage: while you are at or below half your hit point maximum, add +2 to damage rolls with this weapon.",
      "Echoes the krogan blood rage. Original design."],
    ["Ridge-Ripper", "sn", "Krogan clan foundries", "3d6", "piercing", [300, 900], "two,hvy,bys", 1, 42000, "rare", 18,
      "Bypasses Shields: the damage ignores a target's shield points.",
      "A heavy armour-cracker for krogan who prefer the long game occasionally. Original design."]
  ]],
  ["Prothean", [
    ["Vael-ta Needler", "smg", "Prothean arsenal", "2d6", "force", [25, 75], "bst,lgt,vnt", 6, 40000, "rare", 7,
      `Phased Shards: attacks with this weapon ignore half cover. ${VENT_NOTE}`,
      "Extends the Prothean Particle Rifle's technology to a smaller frame. Headcanon.", { special: true }],
    ["Far-Sight Lens", "sn", "Prothean arsenal", "3d6", "radiant", [400, 1200], "two,vnt", 2, 60000, "vrare", 14,
      `Attacks beyond normal range do not have disadvantage. ${VENT_NOTE}`,
      "A VI-linked sniper in the vein of the vanished Protheans' tech. Headcanon.", { special: true }],
    ["Dawn-Cipher Blade", "melee", "Prothean arsenal", "1d10", "force", null, "fin,lgt", 0, 36000, "rare", 3,
      "On a critical hit, the target is pushed 10 feet and makes a DC 13 Constitution saving throw or is stunned until the end of your next turn.",
      "A resonant blade for an empire that thought in cycles. Headcanon."]
  ]],
  ["Quarian", [
    ["Pilgrim's Needle", "sn", "Migrant Fleet workshops", "2d8", "piercing", [300, 900], "two,quiet", 2, 38000, "rare", 12,
      "Tagged Target: you gain +1 to attack rolls against a creature you have scanned or analysed (by a skill check or tech power) since the start of your last turn.",
      "Gives the quarian a sniper that leans on their suit sensors. Original design."],
    ["Flotilla Sparker", "smg", "Migrant Fleet workshops", "2d4", "lightning", [15, 45], "hip,bst,lgt,arc", 8, 15000, "unc", 3,
      "Lightning from this weapon arcs to a second creature within 5 feet of the target.",
      "Follows the quarian taste for arc weapons, such as the Arc Pistol. Original design."],
    ["Hullbreaker Torch", "melee", "Migrant Fleet workshops", "1d8", "fire", null, "lgt", 0, 13500, "unc", 3,
      "Torch-Edge: deals an additional 1d6 fire damage to constructs, synthetics and objects.",
      "A repair torch pressed into a fight, as quarian engineers might. Original design."]
  ]],
  ["Salarian", [
    ["Sevran Chitter", "smg", "Salarian Union armories", "2d6", "piercing", [25, 75], "bst,hip,lgt", 7, 17000, "unc", 3,
      "Hyper-Cycled: you can draw or stow this weapon as a free action.",
      "Plays on salarian speed and hurried metabolism. Original design."],
    ["Ravnosk Tack-Driver", "sn", "Salarian Union armories", "2d6", "piercing", [300, 900], "two,dtp", 3, 38000, "rare", 10,
      "Quick-Cycle: Double Tap attacks with this weapon gain +1 to hit.",
      "Compensates for the salarian preference for fast, decisive shots. Original design."],
    ["Tessara Stiletto", "melee", "Salarian Union armories", "1d4", "piercing", null, "fin,lgt", 0, 15000, "unc", 1,
      "Gap Strike: an attack roll of 19 or 20 against a creature that has not yet acted this combat is a critical hit.",
      "A small blade in keeping with the salarian knack for espionage. Original design."]
  ]],
  ["Turian", [
    ["Palaven Sentinel", "hp", "Turian Hierarchy", "1d8", "piercing", [60, 180], "lgt,dtp", 8, 16000, "unc", 3,
      "Disciplined Cycle: if you roll a natural 1 on an attack roll with this weapon, that attack uses no heat.",
      "A reliable service pistol for the Hierarchy's regimented ranks. Original design."],
    ["Cabal Barker", "smg", "Turian Hierarchy", "2d6", "piercing", [25, 75], "bst,hip,lgt", 5, 15500, "unc", 4,
      "Suppression: a creature that fails the Burst Fire save has its speed reduced by 10 feet until the start of your next turn.",
      "A suppressive SMG in the spirit of turian squad tactics. Original design."],
    ["Invictus Breacher", "sg", "Turian Hierarchy", "2d8", "piercing", [10, 20], "two,hip,rcl", 4, 19000, "unc", 11,
      "Breaching Round: attacks ignore half cover and deal double damage to doors and barricades.",
      "Built for turian breach-and-clear drills. Original design."],
    ["Palaven Honor-Glaive", "melee", "Turian Hierarchy", "1d10", "slashing", null, "two,rch", 0, 34500, "rare", 4,
      "Reach 10 feet. When you hit, you can push the target 5 feet away from you.",
      "A ceremonial-style glaive for turian melee tradition. Original design.", { reach: 10 }]
  ]],
  ["Unshackled AI", [
    ["Kernel Sidearm", "hp", "Self-built hardware", "1d8", "lightning", [60, 180], "lgt,dtp", 8, 34000, "rare", 3,
      "Overwrite: if the target is synthetic or wears powered armour, it makes a DC 12 Constitution saving throw or cannot take reactions until the start of its next turn.",
      "A pistol that lets a free AI disrupt other machines. Headcanon."],
    ["Packet Storm", "smg", "Self-built hardware", "2d6", "lightning", [20, 60], "hip,bst,arc", 6, 36000, "rare", 4,
      "Hardwired: you can fire it without a free hand and it cannot be disarmed.",
      "A burst weapon wired straight into an AI's platform. Headcanon."],
    ["Overflow Breaker", "sg", "Self-built hardware", "2d8", "force", [15, 30], "two,hip,rcl", 4, 38000, "rare", 11,
      "Corrupted Feed: on a hit, the target has disadvantage on its next attack roll.",
      "A shotgun whose blast scrambles targeting sensors. Headcanon."]
  ]],
  ["Volus", [
    ["Closed-Deal Persuader", "hp", "Volus mercantile houses", "1d6", "piercing", [60, 180], "lgt,dtp", 7, 13500, "unc", 2,
      "Compact: you have advantage on Sleight of Hand checks to keep it concealed.",
      "A discreet pocket sidearm for a trader who prefers to settle deals quietly. Entirely headcanon."],
    ["Closing Bid", "sg", "Volus mercantile houses", "2d6", "piercing", [10, 20], "hip,rcl", 3, 17000, "unc", 5,
      "Seal-Safe: the blast never harms your pressure suit or those of adjacent allies. Hard Bargain: add 1d4 damage against a creature that has attacked you since your last turn.",
      "Sized for small hands and tuned for suit safety. Entirely headcanon."],
    ["Haggle-Rod", "melee", "Volus mercantile houses", "1d6", "lightning", null, "lgt", 0, 14000, "unc", 2,
      "On a hit, the target makes a DC 10 Constitution saving throw or cannot take reactions until the start of its next turn.",
      "A shock cane for volus businessmen. Entirely headcanon."]
  ]],
  ["Vorcha", [
    ["Gutter Popper", "hp", "Scrapyard makeshift", "1d8", "piercing", [60, 180], "dtp", 6, 8000, "common", 3,
      "Scrap-Built: on a natural 1 on the attack roll, the weapon jams and loses 2 extra heat.",
      "A patchwork pistol in the spirit of vorcha scavenging. Original design."],
    ["Scrap Spitter", "smg", "Scrapyard makeshift", "2d4", "fire", [15, 45], "hip,bst", 5, 8000, "common", 4,
      "Slag Rounds: a creature that fails the Burst Fire save takes 1d4 fire damage at the start of its next turn.",
      "A scrap-built flame-spitter in the style of vorcha improvisation. Original design."],
    ["Wreck-Cannon", "sg", "Scrapyard makeshift", "2d8", "piercing", [10, 20], "two,hip,rcl,hvy", 2, 19000, "unc", 14,
      "Overpacked: on a natural 20 on the attack roll, add 1d8 damage. On a natural 1 you take 1d6 fire damage.",
      "A shotgun cobbled together from salvage. Original design."],
    ["Hookwrench", "melee", "Scrapyard makeshift", "1d8", "slashing", null, "ver", 0, 6500, "common", 4,
      "Versatile (1d10). Hook: when you hit a Large or smaller creature, it makes a DC 11 Strength saving throw or has its speed reduced to 0 until the start of your next turn.",
      "A tool turned weapon, as scavengers do. Original design."]
  ]],
  ["Yahg", [
    ["Stalker Rail", "sn", "Parnack hunter-crafters", "3d6", "piercing", [300, 900], "two,hvy", 2, 40500, "rare", 20,
      "Predator's Patience: if you were hidden when you made the attack, add 1d6 piercing damage on a hit.",
      "A heavy rifle for the yahg's stalking predator ethos. Original design."],
    ["Ripper Gauntlets", "melee", "Parnack hunter-crafters", "2d6", "slashing", null, "hvy", 0, 37000, "rare", 4,
      "Rending: on a hit, the target takes 1d4 slashing damage at the start of its next turn.",
      "Claw gauntlets sized for towering predators. Original design."],
    ["Parnack Bellow", "sg", "Parnack hunter-crafters", "2d10", "piercing", [15, 30], "two,hvy,hip,rcl", 3, 60000, "vrare", 22,
      "Roaring Blast: creatures hit within 15 feet make a DC 13 Wisdom saving throw or are frightened until the end of your next turn.",
      "A thunderous shotgun that pairs with the yahg's fearsome presence. Original design."]
  ]],
  ["Awakened Collector", [
    ["Hive-Needle", "hp", "Awakened Collector hive", "1d8", "piercing", [60, 180], "lgt,dtp,vnt", 6, 36000, "rare", 4,
      `Seeker Mark: on a hit, the next attack against the target by one of your allies gains +1 to hit. ${VENT_NOTE}`,
      "Gives freed Collectors a sidearm to match their rifle, SMG and sniper rifle. Headcanon.", { special: true }],
    ["Chorus Splinter", "sg", "Awakened Collector hive", "2d8", "force", [15, 30], "two,hip,vnt", 4, 40000, "rare", 14,
      `Dissonance: creatures hit make a DC 12 Constitution saving throw or are deafened until the end of their next turn. ${VENT_NOTE}`,
      "A shotgun that plays on the Collectors' hive-voice. Headcanon.", { special: true }],
    ["Chitin Reaver", "melee", "Awakened Collector hive", "1d10", "slashing", null, "two,rch", 0, 35000, "rare", 5,
      "Reach 10 feet. Barbed: on a hit, the target has its speed reduced by 10 feet until the end of its next turn.",
      "A long bladed limb adapted from Collector biology. Headcanon.", { reach: 10 }]
  ]]
];

const ORIGINAL = [
  ["Quillari", "The Quillari are hollow-boned, wind-borne people of the Skein Spires, a chain of needle-like mountains where storms never stop. They live in vertical cities strung between spires and keep their history in sung chains called wind-debts, owed from one nest-clan to the next. They gather around an elder's perch, settle disputes by who can ride a storm front longest, and prize height and airspace over ground. Technology that is light, quiet and flight-balanced is a point of pride.", [
    ["Updraft Lance", "sn", "Skein-Spire nest-clans", "2d8", "piercing", [300, 900], "two", 2, 39000, "rare", 8,
      "Windfall: add 1d6 piercing damage on a hit if you are at least 10 feet above the target.",
      "Original. Built for a people who fight from altitude."],
    ["Pinion Dart-Gun", "smg", "Skein-Spire nest-clans", "2d4", "piercing", [25, 75], "quiet,hip,bst,lgt", 5, 15000, "unc", 2,
      "Flight-Balanced: you have no penalty on attack rolls with this weapon while flying or hovering.",
      "Original. Light, quiet and flight-balanced."],
    ["Talon-Spur Pair", "melee", "Skein-Spire nest-clans", "1d6", "slashing", null, "fin,lgt", 0, 14000, "unc", 1,
      "Dive Strike: if you moved at least 20 feet downward in a straight line before the attack, add 1d6 slashing damage on a hit.",
      "Original. Leg-spur blades for diving attacks."]
  ]],
  ["Dhorrun", "The Dhorrun evolved in lightless ocean trenches and now live in pressure-sealed habitats on an ice-bound moon, hauling salvage out of wrecks. Dense, slow-moving and deeply cooperative, they organise into tide-wright guilds whose members are bound by shared debts and shared dives, and they judge anyone by how well they hold their breath, keep their word and share their catch. Their gear is thick-walled, overbuilt and built to survive crushing depth.", [
    ["Thrum-Gun", "sg", "Tide-wright guilds", "2d8", "thunder", [10, 20], "two,hip,rcl", 3, 38000, "rare", 14,
      "Pressure Wave: on a hit, the target makes a DC 12 Constitution saving throw or is deafened until the end of its next turn.",
      "Original. A pressure-hull weapon for deep-sea salvagers."],
    ["Brine Lance", "melee", "Tide-wright guilds", "1d10", "piercing", null, "two,rch,thr", 0, 35000, "rare", 8,
      "Reach 10 feet. Tethered: after a hit you can use a bonus action to pull the target 10 feet toward you (DC 13 Strength save negates).",
      "Original. A salvage harpoon turned weapon.", { reach: 10 }],
    ["Cavitation Pistol", "hp", "Tide-wright guilds", "1d8", "force", [60, 180], "lgt,dtp", 7, 34000, "rare", 3,
      "Cavitation: you ignore attack-roll penalties from water, smoke or fog, and gain +1 to hit creatures that are underwater.",
      "Original. Designed for fighting in dark water."]
  ]],
  ["Ossurans", "The Ossurans are slow-lived, crystalline-hided beings from a mineral world, whose bodies ring when struck. Their culture is built on resonance: a family is identified by its tone, agreements are sealed by humming together and a lie is said to go out of tune. Shaping and tuning matter more than speed, and they treat memory as something that can be stored in stone. They dislike haste, but once roused they fight with a heavy, ringing patience.", [
    ["Tuning-Fork Carbine", "ar", "Ossuran resonance-halls", "2d6", "thunder", [60, 180], "two,bst", 8, 37000, "rare", 9,
      "Resonance Build: each consecutive hit on the same target during your turn adds +1 damage (maximum +3).",
      "Original. A weapon built around harmonic build-up."],
    ["Sliver Caster", "smg", "Ossuran resonance-halls", "2d6", "piercing", [15, 45], "hip,bst,lgt", 5, 15000, "unc", 3,
      "Splintering: on a critical hit, add 1d6 piercing damage.",
      "Original. Fires crystal slivers."],
    ["Grave-Bell Maul", "melee", "Ossuran resonance-halls", "2d6", "thunder", null, "two,hvy", 0, 37000, "rare", 15,
      "On a hit, the target makes a DC 13 Constitution saving throw or is deafened until the end of its next turn.",
      "Original. Struck like a bell."]
  ]],
  ["Vethrin", "The Vethrin are nocturnal burrowers who talk in flashes of living light across the dark tunnels of their home world. Matriarchal clans hold their warrens by formal duels fought in dim chambers, where a lit-up opponent is a dead one, so duellists learn to fight by sound and heat. Their guest-rites are strict, their grudges long, and their weapons are as likely to blind or dissolve a foe as to shoot it.", [
    ["Glowmoth Spitter", "hp", "Vethrin warren-forges", "1d8", "acid", [60, 180], "lgt,dtp", 6, 34000, "rare", 3,
      "Corrosive: a creature hit has -1 AC until the end of its next turn (does not stack).",
      "Original. Fires glowing acid."],
    ["Fang of the Burrow-Mother", "melee", "Vethrin warren-forges", "1d8", "piercing", null, "fin", 0, 33000, "rare", 3,
      "Lull-Venom: on a hit, the target has disadvantage on Wisdom (Perception) checks until the end of its next turn.",
      "Original. A ceremonial duelling blade."],
    ["Lantern-Burst", "sg", "Vethrin warren-forges", "2d6", "radiant", [15, 30], "two,hip,rcl", 3, 18000, "unc", 12,
      "Flash-Lit: on a hit, the target makes a DC 11 Constitution saving throw or is blinded until the end of its next turn.",
      "Original. A flash weapon for dark tunnels."]
  ]],
  ["Amalgamates (Zxlth'rk)", "Amalgamates do not forge weapons; they grow them. Their arms are cultivated in resonance chambers from living tissue laced with crystal and bio-alloy, and each one is tuned to the harmonics of the Confluence. Most are tools first and weapons second, which suits a people who prefer to defend rather than attack. Grown weapons don't overheat the way machines do; they tire, and recover with rest.", [
    ["Resonance Lance", "sn", "Confluence cultivation chambers", "2d8", "thunder", [300, 900], "two,vnt", 2, 41000, "rare", 10,
      `Harmonic Lock: if another creature linked to you by a confluence (or an ally who hit the target this round) is within 30 feet of the target, add 1d6 thunder damage on a hit. ${VENT_NOTE}`,
      "Original. A grown crystal-and-sinew rifle that fires a tuned pulse of sound.", { special: true }],
    ["Chitin-Shard Caster", "smg", "Confluence cultivation chambers", "2d6", "piercing", [20, 60], "hip,bst,lgt,vnt", 5, 18000, "unc", 3,
      `Shed Plates: the caster flings shards of the wielder's own secreted chitin. While you have temporary hit points from Chitin Plating, add 1 to its damage rolls. ${VENT_NOTE}`,
      "Original. A living sidearm fed by the wielder's own armor plates.", { special: true }],
    ["Spore Censer", "melee", "Confluence cultivation chambers", "1d6", "poison", null, "fin,lgt,rch", 0, 16000, "unc", 2,
      "Calming Cloud: when you hit, you can release spores instead of dealing damage. The target makes a DC 12 Constitution saving throw or is charmed by you until the end of its next turn. An Amalgamate who breathes the spores instead shares one sense with you until the end of your next turn.",
      "Original. A swung censer of cultivated spores, closer to a peacekeeping tool than a weapon."]
  ]]
];

const LORE = [
  ["Raloi", "Canon says very little about the raloi, so everything here is headcanon: treat them however fits your table. These weapons assume a quick, sleek people who favour precise, quiet technology and low-profile tactics.", [
    ["Raloi Spindle Pistol", "hp", "Raloi artisans", "1d8", "lightning", [60, 180], "lgt,dtp", 6, 34000, "rare", 3,
      "Spindle Charge: on a critical hit, the target cannot take reactions until the start of its next turn.",
      "Raloi are thinly sketched in canon, so this weapon is almost entirely invented."],
    ["Raloi Drift Carbine", "smg", "Raloi artisans", "2d6", "force", [20, 60], "hip,bst,lgt", 5, 17000, "unc", 3,
      "Drift Rounds: on a miss, the shot drifts to a second creature within 5 feet of the target and makes a new attack against it.",
      "Raloi are thinly sketched in canon, so this weapon is almost entirely invented."]
  ]],
  ["Rachni", "Rachni do not use firearms. In this headcanon, the brood grows weapons as living extensions of its own biology and seeds them in the hands of its allies, so they behave more like trained organs than machines. They regrow, spit acid and tire rather than overheat.", [
    ["Brood-Sting Pistol", "hp", "Rachni brood-grown", "1d8", "acid", [60, 180], "lgt,vnt", 6, 34000, "rare", 3,
      `Living Weapon: it heals one expended heat at the start of each of your turns. ${VENT_NOTE}`,
      "Rachni are canonically insectoid hive-minds, but this grown weapon is headcanon.", { special: true }],
    ["Resin Sprayer", "sg", "Rachni brood-grown", "2d6", "acid", [10, 20], "two,hip,vnt", 3, 38000, "rare", 10,
      `Sticky: on a hit, the target has its speed reduced by 10 feet until the end of its next turn. ${VENT_NOTE}`,
      "Headcanon: a biological shotgun for an insectoid hive that does not use guns.", { special: true }],
    ["Brood-Lance", "sn", "Rachni brood-grown", "2d8", "piercing", [300, 900], "two,vnt", 2, 40000, "rare", 12,
      `Bio-Link: add 1d4 damage to a target already hit by an ally this round. ${VENT_NOTE}`,
      "Headcanon: a rachni-grown long-range spine-thrower.", { special: true }]
  ]],
  ["Inusannon and Leviathan-Era Relics", "Deep-sea relics and ancient halls are the stuff of rumour. This headcanon posits that relics from the Inusannon and the Leviathan era can still be found in sealed vaults, slow to wake and hard to understand. They are rare, strange and best treated as plot hooks rather than shop stock.", [
    ["Tidecaller Lance", "sn", "Leviathan-era relic", "3d8", "force", [400, 1200], "two,vnt", 2, 62000, "vrare", 16,
      `Deep Echo: on a hit, the target makes a DC 14 Wisdom saving throw or has disadvantage on its next attack roll. ${VENT_NOTE}`,
      "Headcanon: a relic from the Leviathan era, with little canon behind it.", { special: true }],
    ["Inusannon Relic Blade", "melee", "Inusannon relic", "1d10", "force", null, "fin,ver,bys", 0, 60000, "vrare", 3,
      "Versatile (1d12). Bypasses Shields. Ancient Edge: on a critical hit, the target is pushed 10 feet.",
      "Headcanon: an Inusannon-era blade invented for this module."]
  ]],
  ["Jardaan-Derived Remnant Arms", "The Remnant machines of Andromeda are the heirs of the Jardaan's vanished tech. This headcanon imagines smaller, hand-carried weapons that the Remnant could have built, drawing on the Jardaan style: vented, clip-free and tuned to ancient frequencies.", [
    ["Lattice Skitter", "smg", "Jardaan-pattern Remnant", "2d6", "force", [20, 60], "bst,lgt,vnt", 6, 38000, "rare", 6,
      `Lattice Lock: attacks against a creature you hit last turn gain +1 to hit. ${VENT_NOTE}`,
      "Headcanon: an SMG in the style of the Remnant arsenal (Sweeper, Shadow, Inferno).", { special: true }],
    ["Vault-Tuned Spur", "melee", "Jardaan-pattern Remnant", "1d8", "force", null, "fin,lgt", 0, 36000, "rare", 2,
      "Resonant Spur: on a hit, the target makes a DC 12 Strength saving throw or is knocked prone.",
      "Headcanon: a hand-weapon inspired by Remnant vaults."]
  ]],
  ["Keeper-Scavenged Gear", "Keepers tidy and maintain the Citadel, and in this headcanon they hoard lost things from the maintenance ducts and weld them into odd, patched-together tools that wandering salvagers sometimes buy. Reliable? Rarely. Memorable? Always.", [
    ["Ward-Arm Welder", "melee", "Keeper-scavenged", "1d6", "fire", null, "lgt", 0, 14000, "unc", 3,
      "Tidy Weld: deals an additional 1d4 fire damage to objects and barriers.",
      "Headcanon. Keepers in canon only maintain the Citadel; this is an invented use for their salvage."],
    ["Magpie Pistol", "hp", "Keeper-scavenged", "1d8", "piercing", [60, 180], "dtp", 5, 16000, "unc", 4,
      "Kludge: after each long rest roll a d4. On a 4 the weapon has 2 extra maximum heat until your next long rest. On a 1 it has 2 less.",
      "Headcanon. A patchwork sidearm assembled from lost parts."]
  ]]
];

/* ------------------------------------------------------------------ */
/*  Builders                                                           */
/* ------------------------------------------------------------------ */
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const folders = [];
function folder(key, name, parent = null, sort = 0, description = "") {
  const _id = id(`${PACK}.folder.${key}`);
  folders.push({ _id, name, type: "Item", folder: parent, sorting: "a", sort, color: null, description, flags: {}, _stats: stats(),
    _key: `!folders!${_id}` });
  return _id;
}

const BASE = () => ({
  _id: "me5eactivity0000", sort: 0, name: "", img: "",
  activation: { type: "action", value: 1, override: false, condition: "" },
  consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
  description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false }, effects: [],
  range: { override: false },
  target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
  uses: { spent: 0, recovery: [], max: "" },
  visibility: { requireMagic: false, level: { min: null, max: null } }
});
const part = (n, d, type) => ({ number: n, denomination: d, bonus: "", types: [type], custom: { enabled: false, formula: "" },
  scaling: { mode: "", number: null, formula: "" } });
const empty = () => ({ number: null, denomination: null, bonus: "", types: [], custom: { enabled: false, formula: "" },
  scaling: { mode: "", number: null, formula: "" } });

const docs = [];
const seen = new Set();
function weapon(folderId, groupKey, row) {
  const [name, tkey, maker, dice, dtype, range, props, heat, price, rar, kg, text, nod, opts = {}] = row;
  const type = TYPES[tkey];
  if ( !type ) throw new Error(`Bad type ${tkey} for ${name}`);
  const melee = type === "melee";
  const plist = props ? props.split(",") : [];
  for ( const p of plist ) if ( !PROPS[p] ) throw new Error(`Bad property ${p} on ${name}`);
  const [num, den] = dice.split("d").map(Number);
  const key = `signature.${groupKey}.${slug(name)}`;
  if ( seen.has(key) ) throw new Error(`Duplicate ${key}`);
  seen.add(key);
  const _id = id(key);
  const act = { ...BASE(), type: "attack",
    attack: { ability: "", bonus: "", critical: { threshold: null }, flat: false, type: { value: melee ? "melee" : "ranged", classification: "weapon" } },
    damage: { critical: { bonus: "" }, includeBase: true, parts: [] } };
  const html = `<p><em>${esc(maker)}</em> · Headcanon</p>${heat ? `<p><strong>Heat:</strong> ${heat}</p>` : ""}`
    + `<p>${esc(text)}</p><p><em>Headcanon/homebrew: ${esc(nod)}</em></p>`;
  const system = {
    source: SOURCE, identified: true, description: { value: html, chat: "" }, identifier: slug(name), quantity: 1,
    weight: { value: kg, units: "kg" }, price: { value: price, denomination: "cr" }, rarity: RARITY[rar], attunement: "",
    equipped: false, container: null, proficient: null, cover: null, crewed: false,
    hp: { value: null, max: null, dt: null, conditions: "" },
    range: melee ? { value: null, long: null, reach: opts.reach ?? null, units: "ft" }
      : { value: range[0], long: range[1], reach: null, units: "ft" },
    uses: { max: "", spent: 0, recovery: [] },
    damage: { base: { ...part(num, den, dtype) }, versatile: empty() },
    armor: { value: null }, type: { value: type, baseItem: "" }, magicalBonus: null, properties: plist,
    activities: { [act._id]: act }, mastery: ""
  };
  if ( plist.includes("ver") ) {
    // Versatile weapons list their two-handed die in the rules text as "Versatile (1dN)".
    const m = text.match(/Versatile \((\d+)d(\d+)\)/);
    if ( m ) system.damage.versatile = part(Number(m[1]), Number(m[2]), dtype);
  }
  syncPropertyActivities(system);
  docs.push({ _id, name, type: "weapon", img: melee ? ICON.melee : ICON.ranged, folder: folderId, system, effects: [],
    flags: { [MODULE_ID]: { ...(heat ? { heat: { max: heat, value: heat } } : {}), slots: opts.slots ?? (melee || ["hp", "smg"].includes(tkey) ? 1 : 2),
      ...(opts.special ? { special: true } : {}) } },
    _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}` });
}

function note(folderId, groupKey, title, html) {
  const _id = id(`signature.${groupKey}.note`);
  docs.push({ _id, name: title, type: "loot", img: ICON.note, folder: folderId, system: {
    source: SOURCE, identified: true, description: { value: html, chat: "" }, identifier: slug(title), quantity: 1,
    weight: { value: 0, units: "kg" }, price: { value: 0, denomination: "cr" }, rarity: "", attunement: "", equipped: false,
    container: null, uses: { max: "", spent: 0, recovery: [] }, type: { value: "", subtype: "" }, properties: []
  }, effects: [], flags: { [MODULE_ID]: {} }, _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}` });
}

const gPlayable = folder("playable", "Playable Species", null, 100000, "<p>Signature weapons that fill the gaps in each playable species' arsenal. All headcanon.</p>");
const gOriginal = folder("original", "Original Peoples (Non-Canon)", null, 200000,
  "<p>Four alien peoples invented for this module. They are not from Mass Effect.</p>");
const gLore = folder("lore", "Lore-Only Species (Headcanon)", null, 300000,
  "<p>Weapons imagined for canon species and relics that are not playable. All headcanon.</p>");

const counts = {};
PLAYABLE.forEach(([name, rows], i) => {
  const f = folder(`playable.${slug(name)}`, name, gPlayable, (i + 1) * 1000);
  rows.forEach(r => weapon(f, `playable.${slug(name)}`, r));
  counts[`Playable / ${name}`] = rows.length;
});
ORIGINAL.forEach(([name, sketch, rows], i) => {
  const f = folder(`original.${slug(name)}`, name, gOriginal, (i + 1) * 1000, `<p>${esc(sketch)}</p>`);
  note(f, `original.${slug(name)}`, `About the ${name} (Original People)`,
    `<p>${esc(sketch)}</p><p><em>Headcanon/homebrew: the ${esc(name)} are an original creation and are not part of Mass Effect.</em></p>`);
  rows.forEach(r => weapon(f, `original.${slug(name)}`, r));
  counts[`Original / ${name}`] = rows.length;
});
LORE.forEach(([name, sketch, rows], i) => {
  const f = folder(`lore.${slug(name)}`, name, gLore, (i + 1) * 1000, `<p>${esc(sketch)}</p>`);
  note(f, `lore.${slug(name)}`, `About ${name} (Headcanon)`, `<p>${esc(sketch)}</p><p><em>Headcanon/homebrew note for this group of weapons.</em></p>`);
  rows.forEach(r => weapon(f, `lore.${slug(name)}`, r));
  counts[`Lore / ${name}`] = rows.length;
});

/* ---------- Write ---------- */
fs.rmSync(SRC, { recursive: true, force: true });
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(SRC, { recursive: true });
for ( const doc of [...folders, ...docs] ) {
  const s = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60);
  fs.writeFileSync(path.join(SRC, `${s}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
}
await compilePack(SRC, OUT, { log: false });
const nWeapons = docs.filter(d => d.type === "weapon").length;
console.log(Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join("\n"));
console.log(`weapons: ${nWeapons}, notes: ${docs.length - nWeapons}, folders: ${folders.length}`);
