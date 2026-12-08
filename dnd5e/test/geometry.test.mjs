// Runs the module's grid, area, damage-parsing and coin logic against a small stand-in for Foundry.
// node test/geometry.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../scripts/solo-dm-5e.js", import.meta.url), "utf8");
const G = 100;
function makeToken(id, name, x, y, { party = false, size = "med", w = 1, hp = 10, statuses = [], speed = 30, reach = 5 } = {}) {
  const actor = {
    name, hasPlayerOwner: party, type: party ? "character" : "npc", statuses: new Set(statuses),
    system: { attributes: { hp: { value: hp, max: 10, temp: 0 }, movement: { speeds: { walk: speed } } }, traits: { size } },
    items: [{ name: "Claw", type: "weapon", system: { range: { reach }, activities: { getByType: () => [{ type: "attack", attack: { type: { value: "melee" } }, range: { reach }, item: { system: {} } }] } } }],
    getFlag: () => null,
  };
  return { id, name, x: x * G, y: y * G, width: w, height: w, actor, hidden: false };
}
const tokens = [];
const ctx = {
  console, Math, Set, Map, Promise, Date, JSON, Number, String, Array, Object, Infinity,
  CONST: { GRID_DIAGONALS: { EQUIDISTANT: 0, EXACT: 1, APPROXIMATE: 2, RECTILINEAR: 3, ALTERNATING_1: 4, ALTERNATING_2: 5, ILLEGAL: 6 } },
  canvas: { grid: { diagonals: 0 }, ready: false },
  Hooks: { once() {}, on() {} },
  CONFIG: {
    Canvas: { polygonBackends: { move: { testCollision: () => false }, sight: { testCollision: () => false } } },
    DND5E: { actorSizes: { tiny: {}, sm: {}, med: {}, lg: {}, huge: {}, grg: {} }, damageTypes: { fire: {}, cold: {}, slashing: {} }, healingTypes: { healing: {} },
      abilities: { str: { label: "Strength" }, dex: { label: "Dexterity" }, con: { label: "Constitution" }, int: { label: "Intelligence" }, wis: { label: "Wisdom" }, cha: { label: "Charisma" } },
      skills: { prc: { label: "Perception" }, ste: { label: "Stealth" }, ins: { label: "Insight" } } },
    statusEffects: [],
  },
  game: {
    combat: null, settings: { get: (m, k) => (k === "rulesVersion" ? "modern" : undefined) }, i18n: { localize: (s) => s },
    scenes: { active: { name: "Test", grid: { size: G }, dimensions: { width: 20 * G, height: 20 * G }, tokens: { get contents() { return tokens; } }, getFlag: () => ({ "5,5": "difficult" }) } },
  },
  globalThis: {},
};
vm.createContext(ctx);
vm.runInContext(src + "\n;globalThis.__t = { feetOf, footprintDistance, inReach, areaSquares, areaDocs, route, reach, parseDamage, coinsOf, splitCp, cpOf, statOf, provokedBy, footprint, rollMode: typeof rollMode };", ctx);
const t = ctx.globalThis.__t;

// Distance under 5-5-5 and 5/10.
assert.equal(t.feetOf(3, 3, "5"), 15);
assert.equal(t.feetOf(3, 3, "5-10"), 20);
assert.equal(t.feetOf(2, 0, "5"), 10);
assert.equal(t.feetOf(1, 1, "none"), 10);

// A 20-foot sphere at an intersection covers an 8x8 block under 5-5-5.
assert.equal(t.areaSquares({ sphere: 20, at: [10, 10] }).squares.length, 64);

// A 15-foot cone from a Medium creature toward the east.
tokens.push(makeToken("a", "Dragon", 2, 10, { size: "lg", w: 2 }));
tokens.push(makeToken("b", "Nell", 6, 10, { party: true }));
tokens.push(makeToken("c", "Bram", 7, 3, { party: true }));
const cone = t.areaSquares({ cone: 15, from: "Dragon", toward: [10, 10] });
assert.ok(cone.squares.length >= 6 && cone.squares.length <= 12, `cone squares ${cone.squares.length}`);
assert.ok(cone.squares.some(([x, y]) => x === 4 && (y === 10 || y === 11)), "cone starts at the creature's edge");
const line = t.areaSquares({ line: 30, from: "Dragon", toward: "Nell" });
assert.equal(line.squares.length, 6);
assert.equal(JSON.stringify(t.areaDocs({ line: 30, from: "Dragon", toward: "Nell" }).map((d) => d.name)), JSON.stringify(["Nell"]));
const emanation = t.areaSquares({ emanation: 5, from: "Nell" });
assert.equal(emanation.squares.length, 8);
assert.equal(t.areaSquares({ cube: 10, at: [1, 1] }).squares.length, 4);

// Reach: Nell walks to Bram; difficult terrain at 5,5 costs double.
const r = t.reach("Nell", "Bram");
assert.equal(r.reachable, true, JSON.stringify(r));
assert.ok(r.feet >= 25 && r.feet <= 35, `feet ${r.feet}`);
const viaDifficult = t.reach("Nell", [5, 5]);
assert.equal(viaDifficult.feet, 30, `difficult square costs double: ${viaDifficult.feet}`);

// Leaving a hostile's reach provokes it.
const prov = t.provokedBy(tokens[1], [[6, 10], [7, 10], [8, 10]]);
assert.equal(prov.length, 0);
tokens.push(makeToken("d", "Goblin", 7, 11));
const prov2 = t.provokedBy(tokens[1], [[6, 10], [6, 9], [6, 8]]);
assert.equal(JSON.stringify(prov2.map((p) => p.name)), JSON.stringify(["Goblin"]));

// Damage specs.
assert.deepEqual(JSON.parse(JSON.stringify(t.parseDamage("2d6 fire"))), [{ formula: "2d6", type: "fire" }]);
assert.deepEqual(JSON.parse(JSON.stringify(t.parseDamage("2d6[fire] + 1d6[cold]"))), [{ formula: "2d6", type: "fire" }, { formula: "1d6", type: "cold" }]);
assert.deepEqual(JSON.parse(JSON.stringify(t.parseDamage("1d8 + 3"))), [{ formula: "1d8 + 3", type: "" }]);

// Coins.
assert.equal(t.coinsOf("1 gp 5 sp"), 150);
assert.equal(t.coinsOf(2), 200);
assert.equal(t.cpOf({ pp: 1, gp: 2, ep: 1, sp: 3, cp: 4 }), 1284);
assert.deepEqual({ ...t.splitCp(1284) }, { gp: 12, sp: 8, cp: 4 });

// Statistics by name.
assert.deepEqual({ ...t.statOf("Dexterity") }, { kind: "save", key: "dex" });
assert.deepEqual({ ...t.statOf("perception", "check") }, { kind: "skill", key: "prc" });
assert.deepEqual({ ...t.statOf("concentration") }, { kind: "save", key: "concentration" });

console.log("geometry tests passed");
