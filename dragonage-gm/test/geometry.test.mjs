// Runs the module's grid, area, test-parsing, stunt-choice and money logic against a small stand-in for
// Foundry and the dragonage system. node test/geometry.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../scripts/solo-gm-dragonage.js", import.meta.url), "utf8");
const G = 100;
function makeToken(id, name, x, y, { party = false, w = 1, hp = 20, statuses = [], speed = 10, armor = 0, favored = "", flags = {} } = {}) {
  const actor = {
    id, uuid: `Actor.${id}`, name, hasPlayerOwner: party, type: party ? "character" : "npc", statuses: new Set(statuses),
    system: { health: { value: hp, max: 20 }, speed, armor: { rating: armor }, abilities: { stre: { total: 3 }, cons: { total: 2 }, will: { total: 1 } }, statBlock: { favoredStunts: favored } },
    items: [], effects: [],
    getFlag: (m, k) => flags[k] ?? null,
  };
  return { id, name, x: x * G, y: y * G, width: w, height: w, actor, hidden: false };
}
const tokens = [];
// Stunt tables as the system shapes them (ids, names and costs only).
const STUNT_TABLES = {
  combat: [
    { id: "combat.knock-prone", name: "Knock Prone", cost: 2 },
    { id: "combat.defensive-stance", name: "Defensive Stance", cost: 2, effect: { defense: 2 } },
    { id: "combat.mighty-blow", name: "Mighty Blow", cost: 2, effect: { damageDice: 1 } },
    { id: "combat.pierce-armor", name: "Pierce Armor", cost: 2, effect: { pierce: true } },
    { id: "combat.skirmish", name: "Skirmish", cost: 1, variable: true, max: 4 },
    { id: "combat.lightning-attack", name: "Lightning Attack", cost: 3 },
    { id: "combat.lethal-blow", name: "Lethal Blow", cost: 4, effect: { damageDice: 2 } },
  ],
  spell: [
    { id: "spell.skillful-casting", name: "Skillful Casting", cost: 2 },
    { id: "spell.puissant-casting", name: "Puissant Casting", cost: 2 },
    { id: "spell.mighty-spell", name: "Mighty Spell", cost: 3 },
  ],
};
const settings = { yardsPerSquare: 0 };
const ctx = {
  console, Math, Set, Map, Promise, Date, JSON, Number, String, Array, Object, Infinity, performance,
  CONST: { GRID_DIAGONALS: { EQUIDISTANT: 0, EXACT: 1, APPROXIMATE: 2, RECTILINEAR: 3, ALTERNATING_1: 4, ALTERNATING_2: 5, ILLEGAL: 6 } },
  canvas: { grid: { diagonals: 0 }, ready: false },
  Hooks: { once() {}, on() {} },
  CONFIG: { Canvas: { polygonBackends: { move: { testCollision: () => false }, sight: { testCollision: () => false } } }, statusEffects: [], DRAGONAGE: { abilities: {} } },
  game: {
    combat: null, settings: { get: (m, k) => settings[k] }, i18n: { localize: (s) => s },
    dragonage: { dice: {}, combat: {}, stunts: { STUNT_TABLES, availableTables: (a, info) => [info.kind] } },
    actors: { filter: () => [], find: () => null, [Symbol.iterator]: function* () {} },
    scenes: { active: { name: "Test", grid: { size: G, units: "", distance: 2 }, dimensions: { width: 30 * G, height: 30 * G }, tokens: { get contents() { return tokens; } }, getFlag: () => ({ "5,5": "difficult" }) } },
  },
  globalThis: {},
};
vm.createContext(ctx);
vm.runInContext(`${src}\n;globalThis.__t = { yardsOf, squaresFor, footprintDistance, adjacent, areaSquares, areaDocs, route, reach, actionYards, testSpec, abilityKey,
  spellTestOf, coinsOf, splitCp, coinText, cpOf, favoredStunts, chooseStunts, applyTargetsOf, footprint, yardsPerSquare, stepLine, who };`, ctx);
const t = ctx.globalThis.__t;
// Values made inside the stand-in come from another realm: compare them as JSON.
const same = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b));

// Distance: 2 yards a square; a diagonal counts as one square unless the scene says otherwise.
assert.equal(t.yardsPerSquare(), 2);
assert.equal(t.yardsOf(3, 3, "1"), 6);
assert.equal(t.yardsOf(3, 3, "1-2"), 8);
assert.equal(t.yardsOf(4, 0, "1"), 8);
assert.equal(t.yardsOf(1, 1, "none"), 4);
// A scene measured in yards sets the scale; the setting overrides it.
ctx.game.scenes.active.grid.units = "yd"; ctx.game.scenes.active.grid.distance = 1;
assert.equal(t.yardsPerSquare(), 1);
settings.yardsPerSquare = 2;
assert.equal(t.yardsPerSquare(), 2);
settings.yardsPerSquare = 0; ctx.game.scenes.active.grid.units = ""; ctx.game.scenes.active.grid.distance = 2;

// Adjacency: next squares (diagonals too) are adjacent, two squares away is not.
const fp = (x, y, w = 1) => ({ x, y, w, h: w });
assert.ok(t.adjacent(fp(0, 0), fp(1, 1)));
assert.ok(!t.adjacent(fp(0, 0), fp(2, 0)));
assert.ok(t.adjacent(fp(0, 0, 2), fp(2, 1)));
assert.equal(t.footprintDistance(fp(0, 0), fp(5, 0)), 10);

// Tests written the way the books write them.
same({ ...t.testSpec("Constitution (Stamina)") }, { ability: "cons", focus: "Stamina", label: "Constitution (Stamina)" });
assert.equal(t.testSpec("perc").ability, "perc");
assert.equal(t.testSpec("Willpower").focus, "");
assert.equal(t.testSpec({ ability: "Dexterity", focus: "Acrobatics" }).label, "Dexterity (Acrobatics)");
assert.throws(() => t.testSpec("Charisma (Persuade)"));
assert.equal(t.abilityKey("Str"), "stre");

// A spell's test line: one or more options, against Spellpower.
const st = t.spellTestOf({ system: { test: "Dexterity (Acrobatics) or Constitution (Stamina) vs. Spellpower" } });
assert.equal(st.options.length, 2);
assert.equal(st.options[1].ability, "cons");
assert.ok(st.spellpower);
assert.equal(t.spellTestOf({ system: { test: "None" } }), null);
assert.equal(t.spellTestOf({ system: { test: "Willpower (Self-Discipline) vs. Spellpower" } }).options[0].focus, "Self-Discipline");

// Money: 1 gp = 100 sp, 1 sp = 100 cp; a bare number is silver, as item costs are.
assert.equal(t.coinsOf("2 gp 50 sp"), 25000);
assert.equal(t.coinsOf(3), 300);
assert.equal(t.coinsOf({ gold: 1, copper: 5 }), 10005);
same({ ...t.splitCp(25005) }, { gold: 2, silver: 50, copper: 5 });
assert.equal(t.coinText(10100), "1 gp 1 sp");
assert.throws(() => t.coinsOf("nothing"));

// Areas in yards.
assert.equal(t.areaSquares({ radius: 4, at: [10, 10] }).squares.length, 16);
tokens.push(makeToken("a", "Ogre", 2, 10, { w: 2, armor: 4, favored: "Lightning Attack, Mighty Blow (2 SP), Knock Prone" }));
tokens.push(makeToken("b", "Duran", 6, 10, { party: true }));
tokens.push(makeToken("c", "Mahariel", 7, 3, { party: true, flags: { aiPlayed: true } }));
const cone = t.areaSquares({ cone: 6, from: "Ogre", toward: [10, 10] });
assert.ok(cone.squares.length >= 4 && cone.squares.length <= 14, `cone squares ${cone.squares.length}`);
const line = t.areaSquares({ line: 12, from: "Ogre", toward: "Duran" });
assert.equal(line.squares.length, 6);
same(t.areaDocs({ line: 12, from: "Ogre", toward: "Duran" }).map((d) => d.name), ["Duran"]);
same(t.areaDocs({ around: 4, from: "Duran" }).map((d) => d.name), []);

// Movement: Speed in yards, half when prone, Run twice Speed, Charge half.
assert.equal(t.actionYards(tokens[1], "move"), 10);
assert.equal(t.actionYards(tokens[1], "run"), 20);
assert.equal(t.actionYards(tokens[1], "charge"), 5);
tokens[1].actor.statuses.add("prone");
assert.equal(t.actionYards(tokens[1], "move"), 5);
assert.equal(t.actionYards(tokens[1], "run"), 0);
tokens[1].actor.statuses.delete("prone");

// Routes: around a hostile creature's space, double cost through difficult terrain at 5,5.
const r = t.route(tokens[1], (f) => f.x === 3 && f.y === 12, { maxYards: 40 });
assert.ok(r && r.yards > 0, "route found");
const rough = t.route(tokens[1], (f) => f.x === 5 && f.y === 5, { maxYards: 40 });
const plain = t.route(tokens[1], (f) => f.x === 6 && f.y === 5, { maxYards: 40 });
assert.equal(rough.yards - plain.yards, 2, "difficult terrain costs double");

// Stunts: the stat block's favored stunts first, then the defaults; Pierce Armor only against armor 3+,
// Knock Prone only against a standing target; never over the points.
const ogre = tokens[0].actor, duran = tokens[1].actor;
const fav = t.favoredStunts(ogre);
same(fav.map((f) => f.name), ["Lightning Attack", "Mighty Blow", "Knock Prone"]);
assert.equal(fav[1].sp, 2);
let pick = t.chooseStunts(ogre, { kind: "combat" }, 5, "auto", { target: duran });
same(pick.picks.map((p) => p.stunt.name), ["Lightning Attack", "Mighty Blow"]);
assert.equal(pick.left, 0);
pick = t.chooseStunts(ogre, { kind: "combat" }, 6, "auto", { target: duran, noLightning: true });
same(pick.picks.map((p) => p.stunt.name), ["Mighty Blow", "Knock Prone", "Defensive Stance"]);
pick = t.chooseStunts(duran, { kind: "combat" }, 4, "auto", { target: ogre });
same(pick.picks.map((p) => p.stunt.name), ["Lethal Blow"]);
pick = t.chooseStunts(duran, { kind: "combat" }, 3, ["Mighty Blow", "Lethal Blow"], { target: ogre });
same(pick.picks.map((p) => p.stunt.name), ["Mighty Blow"]);
assert.ok(pick.notes.some((n) => /Lethal Blow costs 4/.test(n)));
pick = t.chooseStunts(duran, { kind: "spell" }, 3, "auto", { spellTest: true, spellDamage: false });
same(pick.picks.map((p) => p.stunt.name), ["Puissant Casting"]);

// Damage cards: the actors their Apply buttons name.
const card = { content: `<button type="button" data-da-action="apply-damage" data-target-uuid="Scene.x.Token.y.Actor.z" data-mode="normal"></button><button type="button" data-da-action="apply-damage" data-target-uuid="Scene.x.Token.y.Actor.z" data-half="1"></button><button data-da-action="apply-heal" data-target-uuid="Actor.q"></button>` };
same(t.applyTargetsOf(card), ["Scene.x.Token.y.Actor.z"]);

// Readable lines.
assert.equal(t.who({ name: "Genlock", hp: "4/12", conditions: ["prone"], effects: [] }), "Genlock Health 4/12 [prone]");
assert.match(t.stepLine({ attack: "Longsword", target: "Duran", outcome: "hit", total: 15, defense: 12, doubles: true, dragon: 4, sp: 4, stunts: ["Mighty Blow"], damage: 9, taken: 6 }), /hit 15 vs Defense 12 \(doubles, Dragon 4\); 4 SP: Mighty Blow; 9 damage, took 6/);

console.log("geometry tests passed");
