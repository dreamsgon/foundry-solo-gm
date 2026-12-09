/**
 * Build the "Ship Facilities" Item compendium (dnd5e Bastion facilities for a starship) and the
 * "Starship Operations" JournalEntry compendium.
 * Usage: node tools/build-ship-ops.mjs <path-to-masseffect-5e-data> [node_modules dir] [module root]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR, ROOT_ARG] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-ship-ops.mjs <data repo> [node_modules dir] [module root]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(ROOT_ARG ?? path.join(path.dirname(new URL(import.meta.url).pathname), ".."));
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.19";

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});
const SOURCE = { custom: "Mass Effect 5e (n7.world), ship rules", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2024", revision: 1 };
const ICONS = "systems/dnd5e/icons/svg/facilities";
const ORDER_ICON = { craft: "craft", empower: "empower", harvest: "harvest", recruit: "recruit", research: "research", trade: "trade" };

/* ---------- UUID lookup in packs/_source ---------- */
function lookup(pack, name) {
  const dir = path.join(ROOT, "packs/_source", pack);
  for ( const f of fs.readdirSync(dir) ) {
    if ( !f.endsWith(".json") ) continue;
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if ( j.name === name && j.system ) return `Compendium.${MODULE_ID}.${pack}.Item.${j._id}`;
  }
  throw new Error(`Item not found: ${pack}/${name}`);
}

/* ---------- Pack writer ---------- */
async function writePack(packName, docs, folders = []) {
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
const folder = (name, sort) => {
  const _id = id(`ship-facilities.folder.${name}`);
  return { _id, name, type: "Item", folder: null, sorting: "a", sort, color: null, description: "", flags: {}, _stats: stats(),
    _key: `!folders!${_id}` };
};

/* ==========================================================================
   Ship facilities
   [name, type, subtype, size, level, order, hirelings, defenders, craft, trade, html]
   ========================================================================== */
const COST = { cramped: [500, 20], roomy: [1000, 45], vast: [3000, 125] };
const SIZE_NOTE = {
  cramped: "Cramped: about 4 squares of deck space",
  roomy: "Roomy: about 16 squares of deck space",
  vast: "Vast: about 36 squares of deck space (a hangar-sized compartment)"
};
const p = (...s) => `<p>${s.join(" ")}</p>`;
const F = {
  basic: folder("Basic Facilities (Ship Compartments)", 0),
  special: folder("Special Facilities (Ship Systems)", 100)
};

const FACILITIES = [
  /* ----- Basic ----- */
  { name: "Crew Quarters", type: "basic", subtype: "bedroom", size: "cramped", level: 5,
    html: p("Bunks, lockers and a shared head. The cheapest way to make a ship feel like a home, and the first thing a crew notices when it is missing.",
      "<strong>Ship effect.</strong> Characters who take a long rest aboard with Crew Quarters installed regain one extra Hit Die, and the crew's morale is easier to keep up (see Disgruntled Crew in the Vehicles rules).") },
  { name: "Captain's Cabin", type: "basic", subtype: "bedroom", size: "cramped", level: 5,
    html: p("A private cabin with a desk, a terminal with encrypted channels and, if the captain has any taste at all, a fish tank full of something calming. Enlarge it and add a couch, a bar and a view.",
      "<strong>Ship effect.</strong> A long rest here gives you a quiet hour to think. Once per long rest you may reroll a failed Intelligence, Wisdom or Charisma check made aboard the ship during the next day, and the cabin counts as a private space for conversations the GM would otherwise treat as overheard.") },
  { name: "Mess Hall", type: "basic", subtype: "diningRoom", size: "roomy", level: 5,
    html: p("Long tables, a serving counter and a wall screen that is always on a news feed. This is where the crew becomes a crew.",
      "<strong>Ship effect.</strong> When the whole party shares a meal in the Mess Hall at the start of a long rest, each character gains Temporary Hit Points equal to their proficiency bonus when the rest ends, and you subtract 1 from the d6 rolled to see how many crew become disgruntled.") },
  { name: "Galley", type: "basic", subtype: "kitchen", size: "cramped", level: 5,
    html: p("A compact kitchen with a food synthesizer, a real stove that nobody is supposed to use, and a cook with opinions about dextro-safe cutlery.",
      "<strong>Ship effect.</strong> The galley feeds the whole crew from ship stores. Meals prepared here count as Mid-Grade Provisions at no cost, and a character proficient with cook's utensils can use them to prepare a meal that grants Advantage on the next Constitution saving throw made before the end of the following day.") },
  { name: "Crew Lounge", type: "basic", subtype: "parlor", size: "roomy", level: 5,
    html: p("A couch, a game table and a vid screen. Off-duty crew come here to argue about the war, play cards and avoid the Mess Hall.",
      "<strong>Ship effect.</strong> Time spent in the lounge counts as a social downtime venue. A character who spends a long rest socializing here can make one Charisma (Persuasion or Performance) check, DC 12, to learn one useful rumor from a crew member's contacts or past.") },
  { name: "Observation Deck", type: "basic", subtype: "courtyard", size: "roomy", level: 5,
    html: p("A glassed-over blister on the hull, the closest thing a ship has to an open courtyard. Stars, a planet's limb, a mass relay flaring in the distance.",
      "<strong>Ship effect.</strong> Quiet reflection here grants Advantage on the next saving throw you make against being Frightened or Charmed before your next long rest. Scenes set on the deck are a perfect place for companion conversations.") },
  { name: "Supply Locker", type: "basic", subtype: "storage", size: "cramped", level: 5,
    html: p("Racks, cages and cargo netting for the small stuff: spare parts, rations, tools, crates of salvage nobody has had time to sort.",
      "<strong>Ship effect.</strong> Gear stored here is safe from boarders until the locker is breached. The party can store up to 10 Mg of loose equipment without counting it against the ship's cargo capacity.") },

  /* ----- Special ----- */
  { name: "Armory", type: "special", subtype: "armory", size: "roomy", level: 5, order: "craft", hirelings: 1,
    craft: ["gear", "Thermal Clip"],
    html: p("Weapon racks, armor lockers and a bench for field maintenance. A quartermaster keeps the stock moving.",
      "<strong>Ship effect.</strong> Counts as a weapon and armor workbench for installing mods. The Armory is also the ship's source of thermal clips.",
      "<strong>Order: Craft.</strong> The quartermaster produces thermal clips or other ammunition. Set the item to craft; the module is stocked for Thermal Clip by default.") },
  { name: "Med Bay", type: "special", subtype: "sanctuary", size: "roomy", level: 5, order: "empower", hirelings: 2,
    html: p("Surgical table, bio-scanners, a medi-gel dispenser and a doctor who has seen worse than you.",
      "<strong>Ship effect.</strong> A character who spends a Hit Die during a short rest aboard regains the maximum for that die (this replaces the Medbay ship upgrade; do not stack them).",
      "<strong>Order: Empower.</strong> The medical staff prepare a Treatment Protocol. Choose one character; until the next Bastion turn they gain Resistance to poison damage and have Advantage on saving throws against being Poisoned, and can regain 1d8 + their proficiency bonus Hit Points once as a Bonus Action (as emergency medi-gel injection).") },
  { name: "Fabricator", type: "special", subtype: "workshop", size: "roomy", level: 5, order: "craft", hirelings: 2,
    craft: ["mods", "Heat Sink"],
    html: p("A compact industrial printer with a polymer feed and a tooling cell. Everything the ship needs can be made here, given time, raw stock and a cranky technician.",
      "<strong>Ship effect.</strong> Counts as a tinker's and armorsmith's workbench.",
      "<strong>Order: Craft.</strong> The technicians fabricate a mod or kit; stocked for Heat Sink by default. Change the item to any mod or gear item your party can afford.") },
  { name: "Engineering Deck", type: "special", subtype: "smithy", size: "vast", level: 5, order: "craft", hirelings: 3,
    craft: ["mods", "Shield Battery"],
    html: p("The beating heart of the ship: coolant lines, power conduits, plasma shunts and the engineers who live among them.",
      "<strong>Ship effect.</strong> Engineers aboard can attempt the System Repair and Restore actions from anywhere on the deck, and a ship with an Engineering Deck regains 10 hit points at the end of each day without anyone doing anything.",
      "<strong>Order: Craft.</strong> Builds shield batteries and similar power hardware. Default: Shield Battery.") },
  { name: "Cargo Hold", type: "special", subtype: "storehouse", size: "vast", level: 5, order: "trade", hirelings: 2,
    trade: { max: 5000, profit: 15 },
    html: p("A bay of lockers, pallet racks and cargo lifts. A purser keeps the manifest and a few contacts at every port.",
      "<strong>Ship effect.</strong> Adds 20 Mg to the ship's cargo capacity.",
      "<strong>Order: Trade.</strong> The purser buys cargo or sells salvage at port. Credits are the gold of the Bastion rules: profits are paid in credits (cr), and the hold can stock up to 5,000 cr of goods at a 15% margin. Salvage Crates from the Lore Items compendium are a good thing to put in here.") },
  { name: "Hydroponics Bay", type: "special", subtype: "garden", size: "roomy", level: 5, order: "harvest", hirelings: 1,
    craft: ["lore-items", "Nutrient Bar", 10],
    html: p("Racks of grow lights and nutrient tanks. Fresh vegetables are a luxury in deep space, and a good herb garden is worth its weight in platinum.",
      "<strong>Ship effect.</strong> The ship needs no resupply of food while the bay is operational. Crew eat well and rarely become disgruntled over rations.",
      "<strong>Order: Harvest.</strong> The botanist harvests produce. Default: ten Nutrient Bars per turn; swap in Dextro Ration Pack or Artisan Meal if you have the seed stock. A garden can also be given the Change order to switch the planted crop.") },
  { name: "Comm Room & Galaxy Map", type: "special", subtype: "library", size: "roomy", level: 5, order: "research", hirelings: 2,
    html: p("A holographic galaxy map, a bank of quantum-entanglement transceivers and a handful of analysts who like their jobs a bit too much.",
      "<strong>Ship effect.</strong> Grants Advantage on Intelligence checks to plot courses, hail ships or look up a world's records while aboard. Messages sent through the QEC are secure unless the other side has a quantum-compromised network.",
      "<strong>Order: Research.</strong> The analysts dig for information and bring back a lead: a rumor, an unclaimed job, the name of someone worth meeting. Roll on the Rumors or Missions tables in the Tables compendium, or let the GM provide something tied to the current arc.") },
  { name: "Brig & Security Station", type: "special", subtype: "barrack", size: "roomy", level: 5, order: "recruit", hirelings: 2, defenders: 4,
    html: p("Holding cells with kinetic barrier doors, a locked armory cabinet and a staging area for the ship's security detachment.",
      "<strong>Ship effect.</strong> Prisoners are held securely. If the ship is boarded, security defenders delay the invaders and give the crew time to react: add 1 to every defender's survival roll during a Bastion Attack.",
      "<strong>Order: Recruit.</strong> The security chief recruits up to four defenders (marines, mercenaries or turian ex-army). They take the form of crew NPCs placed in the Defenders list.") },
  { name: "Research Lab", type: "special", subtype: "laboratory", size: "roomy", level: 9, order: "craft", hirelings: 2,
    craft: ["gear", "Enhanced Medi-gel"],
    html: p("Sample vaults, a clean room and a mass spectrometer that cost more than the party's first ship.",
      "<strong>Ship effect.</strong> Counts as chemist's supplies and a lab for the Science skill. Investigations into samples, artifacts or alien tech aboard have Advantage on the Intelligence (Science) check.",
      "<strong>Order: Craft.</strong> Develops advanced medical or chemical compounds. Default: Enhanced Medi-gel.") },
  { name: "Shuttle Bay", type: "special", subtype: "stable", size: "vast", level: 9, order: "trade", hirelings: 2,
    trade: { max: 2500, profit: 10 },
    html: p("A pressurized bay with docking arms, a launch rail and room for a Kodiak drop shuttle, a Mako or two and a pilot who does not like being called a taxi driver.",
      "<strong>Ship effect.</strong> The bay can hold two small transports (such as a UT-47 Kodiak and an M35 Mako). Ground teams deploy and extract through it in a single action.",
      "<strong>Order: Trade.</strong> The shuttle crews run courier contracts and short-haul cargo for local customers, turning a 10% margin on up to 2,500 cr of goods.") },
  { name: "Gym & Training Room", type: "special", subtype: "trainingArea", size: "roomy", level: 9, order: "recruit", hirelings: 1, defenders: 4,
    html: p("Weights, a sparring ring and a firing range with a holographic target generator. Crew who stay in shape stay alive.",
      "<strong>Ship effect.</strong> A character who trains here for a long rest can swap one tool or weapon proficiency for another that a hireling here knows, the same as downtime Training.",
      "<strong>Order: Recruit.</strong> The trainers recruit up to four defenders, who arrive with basic combat training.") },
  { name: "Defense Battery", type: "special", subtype: "armory", size: "vast", level: 9, order: "empower", hirelings: 2, defenders: 2,
    html: p("The ship's main armament: mass accelerator cannons, GARDIAN point-defense lasers and the gunnery chief who is always certain the next shot will land.",
      "<strong>Ship effect.</strong> Once per day the ship can fire an alpha strike that adds an extra damage die to the first Attack action on a turn. Point-defense lasers shoot down incoming missiles and torpedoes as a reaction.",
      "<strong>Order: Empower.</strong> The gunners calibrate the battery. Until the next Bastion turn, the first starship Attack action in each combat has +2 to hit.") },
  { name: "Intel Room", type: "special", subtype: "trophyRoom", size: "cramped", level: 9, order: "research", hirelings: 1,
    html: p("A sealed room with cork boards, string and a very tired information broker.",
      "<strong>Ship effect.</strong> A character working in the Intel Room has Advantage on Investigation checks to analyze documents, comm logs or surveillance footage.",
      "<strong>Order: Research.</strong> The analyst compiles a dossier on one person, faction or location. When the order completes, the GM reveals a secret, a weakness or a hidden connection.") },
  { name: "AI Core", type: "special", subtype: "archive", size: "cramped", level: 13, order: "research", hirelings: 1,
    html: p("A server vault under heavy guard where the ship's shackled AI thinks. Quarians wince when they walk by; Alliance regulations demand a dozen safeguards.",
      "<strong>Ship effect.</strong> The ship gains a dedicated AI. When the crew takes the Defer action, the AI adds its proficiency bonus to the roll. Treat as the Experimental AI upgrade; do not stack them.",
      "<strong>Order: Research.</strong> The AI runs a long analysis of the data the party has gathered and turns up a hidden pattern or connection that the GM reveals when the order completes.") },
  { name: "Drive Core Room", type: "special", subtype: "observatory", size: "vast", level: 13, order: "empower", hirelings: 3,
    html: p("The eezo drive core hums behind blast glass, a faint blue light flickering across the faces of the engineers who tend it.",
      "<strong>Ship effect.</strong> Adds +1 to the ship's range and +1 to Restore rolls. This does not stack with Auxiliary Power Cells upgrades.",
      "<strong>Order: Empower.</strong> The engineers tune the drive core. Until the next Bastion turn, the ship can take the Burn action (see Ship Actions by Role) one additional time per combat.") },
  { name: "War Room", type: "special", subtype: "warRoom", size: "vast", level: 17, order: "recruit", hirelings: 2, defenders: 6,
    html: p("A holo-table, an encrypted comm array and wall screens showing every theater of the war. Strategy sessions run here.",
      "<strong>Ship effect.</strong> The party can coordinate a fleet or cell operation from the war room. Allied ship captains can be contacted instantly through secure channels.",
      "<strong>Order: Recruit.</strong> The war council recruits up to six defenders, from elite marines to whole squads of volunteers, and the war room's officers keep your reputation in the right circles.") }
];

function facilityItem(f) {
  const _id = id(`ship-facility.${f.name}`);
  const special = f.type === "special";
  const [cost, days] = COST[f.size];
  const note = `<p><em>${SIZE_NOTE[f.size]}. Install cost ${cost.toLocaleString("en-US")} cr and ${days} days (basic facilities and special facilities share the dnd5e size table).${
    special ? ` Requires a captain of level ${f.level}+ (Bastion special facility).` : " Available to the first Bastion basic slots at level 5."}</em></p>`;
  const system = {
    description: { value: `${f.html}${note}`, chat: "" },
    identifier: f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
    source: { ...SOURCE },
    activities: {},
    building: { built: false, size: f.size },
    craft: { item: f.craft ? lookup(f.craft[0], f.craft[1]) : null, quantity: f.craft?.[2] ?? 1 },
    defenders: { value: [], max: f.defenders ?? null },
    disabled: false,
    enlargeable: false,
    free: false,
    hirelings: { value: [], max: f.hirelings ?? null },
    level: f.level,
    order: special ? f.order : "",
    progress: { value: 0, max: null, order: "", paid: false },
    size: f.size,
    trade: {
      creatures: { value: [], max: null },
      pending: { creatures: [], operation: null, stocked: false, value: null },
      profit: f.trade?.profit ?? null,
      stock: { stocked: false, value: 0, max: f.trade?.max ?? null }
    },
    type: { value: f.type, subtype: f.subtype }
  };
  return {
    _id, name: f.name, type: "facility", img: `${ICONS}/${special ? ORDER_ICON[f.order] : "build"}.svg`,
    folder: F[f.type]._id, system, effects: [], flags: { [MODULE_ID]: {} }, _stats: stats(), sort: 0,
    ownership: { default: 0 }, _key: `!items!${_id}`
  };
}
const facilities = FACILITIES.map(facilityItem);

/* ==========================================================================
   Starship Operations journal
   ========================================================================== */
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
  rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const ul = items => `<ul>${items.map(i => `<li>${i}</li>`).join("")}</ul>`;

const PAGES = [];

PAGES.push(["Overview & Crew Roles", `
<p>This supplement adds a layer of play on top of the Vehicles rules (Systems, Crew, Starship Combat, Travel). It does not replace any of them. Everything here is optional, and each page can be used on its own. The goal is to give every player at the table something to do when the ship is the scene, and to make the ship feel like a character with a voice, a temper and a power budget.</p>
<h2>Ship Categories</h2>
<p>The Vehicles rules already define frigates, cruisers, carriers and dreadnoughts. This supplement adds three small numbers to each: its <strong>Power Budget</strong> (how many power points the drive core can route), its <strong>Heat Capacity</strong> (how much waste heat it can hold before something suffers) and its <strong>Crew Stations</strong> (how many players can usefully take a role at once).</p>
${table(["Category", "Power Budget", "Heat Capacity", "Stations", "Notes"], [
  ["Shuttle / fighter", "4", "4", "1-2", "Pilot and gunner share duties"],
  ["Frigate", "6", "6", "4-5", "The Normandy size. Every player can have a post"],
  ["Cruiser", "9", "10", "6", "Needs an NPC crew to fill the gaps"],
  ["Carrier / freighter", "8", "8", "5", "Strong hangar, weak weapons"],
  ["Dreadnought", "12", "14", "8", "Crew of thousands; players run the bridge only"]])}
<h2>Crew Roles</h2>
<p>A role is a job a character takes during a ship encounter. It is a way to organize who does what, not a class feature, so any character can fill any role. A character who is proficient with the matching starship system tool (Helm, Weapons, Drive, EWS, SSC or Navigation) uses it normally. Each role also names a <strong>signature skill</strong> that fits the job. Two characters can share a role; extra hands just give each other the Help action.</p>
${table(["Role", "Station", "Signature skill", "What they do"], [
  ["Captain (Coordinator)", "Anywhere", "Persuasion or Intimidation", "Gives orders, keeps the crew calm, holds the shared pool of command points"],
  ["Pilot", "Helm", "Vehicle Handling", "Flies the ship, evades fire, docks and lands"],
  ["Gunner", "Weapons", "Perception or a weapon skill", "Fires the main guns, runs point defense, picks targets"],
  ["Engineer", "Drive", "Engineering", "Routes power, vents heat, repairs systems"],
  ["Tech Officer (Operator)", "EWS", "Electronics", "Defends against hackers, jams enemies, runs stealth systems"],
  ["Sensor Officer", "SSC", "Investigation or Perception", "Scans, tracks and identifies contacts"],
  ["Navigator", "Navigation", "Science", "Plots jumps and relay routes, keeps the drive core from drifting"],
  ["Medic (Damage Control)", "Med Bay or anywhere", "Medicine", "Patches wounded crew, handles breaches and fires"]])}
<p>On a frigate with four players, the usual split is Captain/Navigator, Pilot, Gunner/Sensor and Engineer/Tech. NPC crew fill in for any unclaimed station but they are slower and less inspired: an NPC at a station rolls d20 with no bonus, as with the existing Defer to VI action.</p>
<h2>Command Points</h2>
<p>The Captain has a pool of command points equal to their Charisma modifier (minimum 1) at the start of each encounter, plus 1 for each station manned by an NPC crew member. A command point can be spent to add 1d6 to any ship roll made by a crewmate, or to let one crewmate use a starship action as a Bonus Action. When the pool is empty, the crew is on their own.</p>
`]);

PAGES.push(["Ship Actions by Role", `
<p>These actions are added to the list in the Starship Combat rules. Each uses the character's action on their turn unless it says otherwise. Skill checks use the DC given; systems upgrades that add to the related roll apply as normal.</p>
<h2>Captain</h2>
${ul([
  "<strong>Rally Order.</strong> Spend a command point. A crewmate gains +1d6 on their next check or attack roll this round.",
  "<strong>Brace for Impact (reaction).</strong> When the ship is hit, spend a command point. Crew aboard make Constitution saves against the shaking with Advantage, and the first attack against the ship has its damage reduced by 10%.",
  "<strong>Hold the Line.</strong> DC 14 Charisma (Persuasion) check. On a success, all disgruntled crew are treated as content for the rest of the encounter."])}
<h2>Pilot</h2>
${ul([
  "<strong>Burn.</strong> Push the engines to the red. The ship moves twice its Speed this turn. Add 1 heat.",
  "<strong>Evasive Pattern.</strong> DC 15 Dexterity (Vehicle Handling). The ship's AC increases by 2 against ranged attacks until your next turn, and enemy missiles attacking the ship have disadvantage. Stacks with Maneuver.",
  "<strong>Dock or Board.</strong> DC 14 Dexterity (Vehicle Handling) to match velocity and clamp on to another vessel, letting boarding parties cross as a Bonus Action."])}
<h2>Gunner</h2>
${ul([
  "<strong>Focus Fire.</strong> Make an Attack against a target you attacked last round. You have +2 to hit.",
  "<strong>Suppressing Barrage.</strong> Spend a point of heat to make an attack at -2 that, on a hit or a miss, forces the target ship's crew to make a DC 12 Wisdom save or lose their Bonus Action.",
  "<strong>Point Defense (reaction).</strong> If you have a GARDIAN system or a manned secondary battery, shoot down an incoming missile or torpedo. DC 15 Dexterity check, or automatic with a GARDIAN upgrade."])}
<h2>Engineer</h2>
${ul([
  "<strong>Reroute.</strong> DC 12 Intelligence (Engineering). Move up to 2 power points between the barriers, weapons and engines buses. On a failure, move only 1 point and add 1 heat.",
  "<strong>Vent Heat.</strong> DC 13 Intelligence (Engineering). Remove 2 heat from the ship's Heat Track. If you have a heat sink installed, remove 3.",
  "<strong>Jury-Rig.</strong> DC 17 Intelligence (Engineering). Bring a disabled system back online at half effectiveness for 3 rounds, no matter how bad the damage."])}
<h2>Tech Officer</h2>
${ul([
  "<strong>Counter-Intrusion (reaction).</strong> DC 14 Intelligence (Electronics). Cancel one Sabotage attempt targeting your ship.",
  "<strong>Spoof.</strong> DC 15 Intelligence (Electronics). Plant a false contact. One enemy attack this round has disadvantage as they target the decoy.",
  "<strong>Silent Running.</strong> Switch the ship to stealth mode (see Power Routing & Heat). Enemies need to beat DC 20 on a Scan to find you."])}
<h2>Sensor Officer</h2>
${ul([
  "<strong>Sweep.</strong> DC 14 Intelligence (Investigation). Reveal the heat profile of every ship in range, and learn how much heat each is carrying.",
  "<strong>Mark Target.</strong> DC 13 Wisdom (Perception). The next friendly attack against the marked ship has +2 to hit."])}
<h2>Navigator</h2>
${ul([
  "<strong>Plot Emergency Jump.</strong> DC 18 Intelligence (Science). You can Flee even if the ship has been Sabotaged, at the cost of 2 heat.",
  "<strong>Relay Approach.</strong> DC 14. You gain Advantage on Navigation checks made to approach a mass relay."])}
<h2>Medic</h2>
${ul([
  "<strong>Triage.</strong> DC 13 Wisdom (Medicine). One crewmate at a station that took damage gets half the damage back as temporary hit points.",
  "<strong>Seal the Breach.</strong> DC 14 Dexterity or Intelligence. End one hull breach or fire."])}
`]);

PAGES.push(["Power Routing & Heat", `
<p>Every ship has a drive core that produces a fixed number of <strong>power points</strong> (its Power Budget). Each round those points sit in three buses: <strong>Barriers</strong> (kinetic barriers and armor), <strong>Weapons</strong> and <strong>Engines</strong>. A ship's crew chooses the split when combat begins, and the Engineer can change it with the Reroute action.</p>
<h2>Default Split</h2>
<p>Divide the Power Budget as evenly as possible between the three buses. Extra points are the Captain's choice. A bus can hold 0 to 4 points. A bus with 0 points is offline.</p>
${table(["Points", "Barriers", "Weapons", "Engines"], [
  ["0", "Offline: no barrier points, Restore does nothing", "Offline: cannot Attack", "Offline: Speed 0, cannot Flee"],
  ["1", "Restore heals half", "-2 to attack rolls", "-1 Speed, -2 to Maneuver"],
  ["2", "Normal", "Normal", "Normal"],
  ["3", "Restore heals +50%; reduce each hit by 10", "+2 to attack rolls", "+1 Speed, +1 to Maneuver"],
  ["4", "As 3, plus Resistance to the first hit each round", "As 3, plus extra damage die", "As 3, plus Advantage on Flee checks"]])}
<h2>Heat</h2>
<p>Every ship has a <strong>Heat Track</strong> equal to its Heat Capacity. Heat is waste energy that the ship must radiate or store in heat sinks, and in the dark of space it has nowhere to go.</p>
<p>At the end of each round, add up heat: <strong>+1 for each bus holding 3 or more points, +1 for each Burn or Suppressing Barrage action, and +1 for any weapon firing a heavy shot.</strong> Then each round, the ship passively sheds 1 heat to its radiators. If the ship has installed heat sink systems, it sheds 1 more.</p>
<p>When Heat equals the capacity, the ship is <strong>Hot</strong>: all rolls made at the Weapons and Engines stations are at disadvantage. When Heat would go over capacity, the ship <strong>Overheats</strong>: roll on the Critical Systems table on the next page and reduce Heat to half capacity. Venting reduces Heat directly.</p>
<h2>Stealth</h2>
<p>A ship that wants to avoid detection can run silent: put 0 or 1 point in Weapons and 1 in Engines, and the Tech Officer takes Silent Running. Stealth ships do not shed heat to radiators (their radiators are retracted) and instead store it. They gain 1 heat per round no matter what; vent at the end of the encounter, or let the ship overheat and give away its position. Stealth systems from Ship Upgrades add to the Tech Officer's check.</p>
<h2>Why It Matters</h2>
<p>Power routing gives the Engineer a reason to be involved every round, and makes decisions meaningful: do you drop barriers to land the killing blow, or put everything into engines to run for the relay? Heat means that doing everything at once is possible, but costs you.</p>
`]);

PAGES.push(["Damage, Shields & Critical Systems", `
<p>This page adds detail to the Starship Combat rules. Barrier points and hit points work as they do there: damage hits barrier points first, then hull.</p>
<h2>Hull Condition</h2>
<p>Track the ship's hull in four conditions based on its hit point total. Each time the ship crosses a threshold for the first time, roll once on the Critical Systems table below.</p>
${table(["Hull remaining", "Condition", "Effect"], [
  ["Over 75%", "Intact", "No effect"],
  ["75% or less", "Scarred", "Crew gain Disadvantage on Stealth checks as the ship leaks plasma"],
  ["50% or less", "Damaged", "Ship loses 1 power point from the Power Budget"],
  ["25% or less", "Crippled", "Ship loses 2 power points and all Critical hits on it are double effect"]])}
<h2>Critical Hits</h2>
<p>A natural 20 on an attack roll against a ship, or any single hit that does damage equal to at least a quarter of the ship's remaining hit points, is a <strong>critical hit</strong>. A critical hit deals normal damage and also strikes a system. Roll on the table.</p>
${table(["d8", "System struck", "Effect while disabled"], [
  ["1", "Helm", "No Maneuver, Hard Maneuver or Evasive Pattern; crew at the helm take half the damage"],
  ["2", "Weapons", "Cannot Attack; point defense offline"],
  ["3", "Drive", "No power rerouting; ship cannot move between systems"],
  ["4", "EWS", "Counter-Intrusion unavailable; enemy Sabotage has Advantage"],
  ["5", "SSC", "Cannot Scan or Sweep; enemy ships have Advantage to hide"],
  ["6", "Navigation", "Cannot Flee or plot jumps"],
  ["7", "Life Support", "Hull breach: every round, crew take 1d6 damage until Seal the Breach or repair"],
  ["8", "Ship facility", "Pick a facility the party has installed (or the GM chooses). It is disabled; in Bastion terms it is shut down until the next Bastion turn, after which it is repaired for free. Nobody can use its order or its effects in the meantime"]])}
<p>Repair works as in the Vehicles rules: System Repair at DC 20 restores a disabled system. The Jury-Rig action brings one back for a few rounds.</p>
<h2>Boarding</h2>
<p>When two ships are docked together, the Dock action opens a link and each side can send boarders. Fighting inside a corridor or compartment is a normal combat encounter. If the ship has a Brig & Security Station facility, its defenders appear as allies; if not, the NPC crew lend whatever help they can. The Bastion Attack rules from the dnd5e system can be used to settle a boarding when the party is away.</p>
<h2>Breaching and Fire</h2>
<p>An internal fire deals 1d6 damage per round to everyone in a compartment until it is put out (Dexterity (Athletics) DC 12, or a fire suppression system). A breach vents the atmosphere: crew without a hardsuit take 2d6 cold damage and fall unconscious in 3 rounds. Sealing the breach is a Medic or Engineer task.</p>
`]);

PAGES.push(["Travel, Relays & Fuel", `
<p>The Travel and Variant sections of the Vehicles rules already describe range, clusters, systems and mass relays. These notes add flavor, decisions and consequences to those jumps without replacing the existing numbers.</p>
<h2>The Drive Core</h2>
<p>An eezo drive core is the heart of an FTL starship: the element zero core surrounds the ship in a mass-lowering field, so that a small amount of thrust moves it much faster. A core can run for years, but every jump charges it with heat and strain. For each full day of FTL travel (2 or more range spent), roll nothing; just add 2 to the ship's Heat Track at the end of the day. A ship that arrives with Heat higher than its capacity must spend a day in orbit venting before it can leave again, or risk overheating in the next fight.</p>
<h2>Relay Jumps</h2>
<p>A mass relay jump is instantaneous from the crew's point of view, but the approach is not. The Navigator makes a DC 12 Intelligence (Science) check to line up with the relay's gravitational well. On a failure, the ship arrives 1d6 hours late and the GM may add an encounter. A natural 1 means the ship arrives in the wrong system, one cluster off the plotted route.</p>
<h2>Customs and Inspection</h2>
<p>Most civilized systems run traffic control at the relay. A ship entering a Council system is scanned for weapons and contraband. A Tech Officer can attempt to spoof the scan (DC 15 Intelligence (Electronics) for a lightly loaded ship, DC 20 with heavy contraband). Failure means a fine of 10% of the ship's cargo value, or a boarding inspection.</p>
<h2>Fuel</h2>
<p>If you use the Variant: Fuel rules, think of the tank as the ship's helium-3 reserve for sublight maneuvering and for the power plant. Eezo drives do not burn fuel for the jump itself. A ship with an Engineering Deck and Hydroponics Bay can spend a long rest scooping gas from a gas giant, recovering charges with the Mining rules.</p>
<h2>Travel Events</h2>
<p>Once per day of travel, the GM may roll a d10 to see if anything happens.</p>
${table(["d10", "Event"], [
  ["1", "Derelict ship drifting in the system. Salvage, survivors, or a trap"],
  ["2", "Pirate ambush at the relay"],
  ["3", "Distress call. Good crew might become disgruntled if ignored"],
  ["4", "Patrol from a local navy demands a scan and a bribe"],
  ["5", "Minor drive fault: add 2 heat"],
  ["6", "Quiet day. Remove 1 heat"],
  ["7", "A broker offers a freight contract in the next system"],
  ["8", "Stranger in the mess hall: a contact who wants to talk"],
  ["9", "Mining rock with unexpected richness: +1 die on the next mining roll"],
  ["10", "Rumor of a score nearby. Use the Comm Room research order"]])}
`]);

PAGES.push(["Ship as Home Base", `
<p>dnd5e 6.1.2 includes the 2024 Bastion rules, and the character sheet has a Bastion tab for facilities. In ME5e the ship <em>is</em> the Bastion. The Ship Facilities compendium is a library of ship compartments and systems sized to those rules: seven basic compartments and sixteen special systems.</p>
<h2>Who Owns the Bastion</h2>
<p>The Bastion belongs to one character, normally the ship's captain, or to each player who has a cabin. Drag facilities from the Ship Facilities compendium onto that character's sheet. Characters get basic facilities at level 5 and special facilities at level 5 (2), 9 (4), 13 (5) and 17 (6), as in the core rules. The Bastion tab will build, enlarge and order facilities for you. Other PCs can hold their own cabins; the captain's ship holds the shared systems.</p>
<h2>Costs</h2>
<p>The dnd5e facility table uses currency units that this module treats as credits (cr). A cramped compartment costs 500 cr and 20 days to build, a roomy one 1,000 cr and 45 days, and a vast one 3,000 cr and 125 days. These are the same numbers each facility item lists. A ship upgrade from the Ship Upgrades list is a separate, much larger purchase.</p>
<h2>Orders on a Ship</h2>
${table(["Order", "On a ship it means", "Example"], [
  ["Craft", "A technician builds one item over the Bastion turn", "Armory makes Thermal Clips; Fabricator makes Heat Sink mods; Research Lab brews Enhanced Medi-gel"],
  ["Harvest", "Grow or gather a supply", "Hydroponics Bay yields Nutrient Bars"],
  ["Recruit", "Add NPC crew or defenders", "Brig, Gym and War Room recruit marines and soldiers"],
  ["Research", "Bring back information", "Comm Room, Intel Room and AI Core return rumors, dossiers and hidden patterns"],
  ["Trade", "Buy cargo or sell salvage for credits", "Cargo Hold and Shuttle Bay run goods and couriers"],
  ["Empower", "Give a crew member or the ship a boon until the next turn", "Med Bay, Defense Battery and Drive Core Room"],
  ["Maintain", "Do nothing special; keep the facility running", "Default when no order is issued"]])}
<h2>Hirelings and Defenders</h2>
<p>Hirelings are the NPC crew. Each facility lists how many it can hold. Create a simple NPC actor for each (a name, a role and no stat block needed) and assign them on the facility's sheet. Defenders are the security team. In a Bastion Attack (a boarding action when the party is away), roll a die for each attack and defenders die on the lowest results, as described in the dnd5e Bastion rules.</p>
<h2>Damage and Repair</h2>
<p>When a ship takes a critical hit on a ship facility (see Damage, Shields & Critical Systems), check the Disabled box on the facility. The next Bastion turn repairs it automatically. If you do not want to wait, an Engineer can use the System Repair action at DC 20 to bring it online sooner.</p>
<h2>Relationship to Ship Upgrades</h2>
<p>Several upgrades in the Ship Upgrades list overlap with facilities: Medbay, Armory, Exonet Array, Luxury Kitchen, Experimental AI and Auxiliary Power Cells. Use one or the other; if you want both, double stacking is not allowed. Facilities cost less and require time and a Bastion level; upgrades are bought with credits and take 8 hours of work.</p>
`]);

PAGES.push(["Quick Reference", `
<h2>Roles at a Glance</h2>
${table(["Role", "Station", "Key actions"], [
  ["Captain", "Anywhere", "Rally Order, Brace for Impact, Hold the Line"],
  ["Pilot", "Helm", "Burn, Evasive Pattern, Dock or Board"],
  ["Gunner", "Weapons", "Focus Fire, Suppressing Barrage, Point Defense"],
  ["Engineer", "Drive", "Reroute, Vent Heat, Jury-Rig"],
  ["Tech Officer", "EWS", "Counter-Intrusion, Spoof, Silent Running"],
  ["Sensor Officer", "SSC", "Sweep, Mark Target"],
  ["Navigator", "Navigation", "Plot Emergency Jump, Relay Approach"],
  ["Medic", "Med Bay", "Triage, Seal the Breach"]])}
<h2>Power Budget and Heat</h2>
${table(["Category", "Power Budget", "Heat Capacity"], [
  ["Shuttle / fighter", "4", "4"], ["Frigate", "6", "6"], ["Cruiser", "9", "10"], ["Carrier", "8", "8"], ["Dreadnought", "12", "14"]])}
<p><strong>Each round:</strong> +1 heat per bus at 3+ points, +1 per Burn or Barrage, -1 passive radiators, -1 more per heat sink. <strong>At capacity:</strong> Hot (disadvantage at Weapons and Engines). <strong>Over capacity:</strong> Overheat; roll on the Critical Systems table; reset heat to half.</p>
<h2>Critical Systems d8</h2>
<p>1 Helm, 2 Weapons, 3 Drive, 4 EWS, 5 SSC, 6 Navigation, 7 Life Support, 8 Ship Facility.</p>
<h2>Facilities Quick List</h2>
${table(["Facility", "Type", "Level", "Order"], FACILITIES.map(f => [f.name, f.type === "special" ? `Special (${f.subtype})` : `Basic (${f.subtype})`, f.level, f.order ?? "-"]))}
<h2>Costs</h2>
<p>Cramped 500 cr / 20 days. Roomy 1,000 cr / 45 days. Vast 3,000 cr / 125 days. Basic facilities are free for the first two slots at level 5.</p>
`]);

function journal() {
  const _id = id("starship-ops.starship-operations");
  return {
    _id, name: "Starship Operations", folder: null, sort: 0, flags: {}, ownership: { default: 0 }, categories: [], _stats: stats(),
    _key: `!journal!${_id}`,
    pages: PAGES.map(([pname, html], i) => {
      const pid = id(`starship-ops.starship-operations.page.${pname}`);
      return { _id: pid, name: pname, type: "text", title: { show: true, level: 1 }, image: {}, video: { controls: true, volume: 0.5 },
        src: null, system: {}, text: { content: html.trim(), format: 1, markdown: "" }, sort: (i + 1) * 100000,
        ownership: { default: -1 }, flags: {}, _stats: stats(), category: null, _key: `!journal.pages!${_id}.${pid}` };
    })
  };
}

console.log([
  `ship-facilities: ${await writePack("ship-facilities", facilities, Object.values(F))} items`,
  `starship-ops: ${await writePack("starship-ops", [journal()])} journal(s), ${PAGES.length} pages`
].join("\n"));
