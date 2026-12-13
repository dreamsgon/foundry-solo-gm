// Runs a creature's whole turn (move, attack with stunts, Lightning Attack's extra attack, end of turn)
// against a stand-in for Foundry and the dragonage system, and checks what the helpers did and reported.
// node test/turn.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../scripts/solo-gm-dragonage.js", import.meta.url), "utf8");
const G = 100;
const messages = [];
const calls = [];

function makeActor(id, name, { party = false, hp = 20, armor = 0, speed = 10, favored = "", items = [] } = {}) {
  const flags = {};
  const actor = {
    id, uuid: `Actor.${id}`, name, hasPlayerOwner: party, type: party ? "character" : "npc", statuses: new Set(),
    system: { health: { value: hp, max: hp }, speed, armor: { rating: armor }, defense: 12, abilities: { stre: { total: 3 }, cunn: { total: 2 } }, statBlock: { favoredStunts: favored } },
    items: [], effects: [],
    getFlag: (m, k) => flags[`${m}.${k}`] ?? null,
    setFlag: async (m, k, v) => { flags[`${m}.${k}`] = v; },
    unsetFlag: async (m, k) => { delete flags[`${m}.${k}`]; },
    toggleStatusEffect: async (s, { active } = {}) => { if (active === false) actor.statuses.delete(s); else actor.statuses.add(s); },
    createEmbeddedDocuments: async (type, data) => { actor.effects.push(...data); calls.push(["effect", name, data.map((d) => d.name)]); return data; },
    update: async (u) => { if ("system.health.value" in u) actor.system.health.value = u["system.health.value"]; },
  };
  actor.items = items.map((i, n) => ({ id: `${id}i${n}`, ...i }));
  return actor;
}
function makeToken(id, name, x, y, opts = {}) {
  const actor = makeActor(id, name, opts);
  const t = { id, name, x: x * G, y: y * G, width: 1, height: 1, actor, hidden: false,
    move: async (to) => { const last = [to].flat().at(-1); t.x = last.x; t.y = last.y; calls.push(["move", name, t.x / G, t.y / G]); } };
  return t;
}

const tokens = [
  makeToken("ogre", "Ogre", 2, 2, { hp: 60, favored: "Lightning Attack, Mighty Blow", items: [{ name: "Fists", type: "weapon", system: { equipped: true, ranged: false } }] }),
  makeToken("duran", "Duran", 5, 2, { party: true, hp: 30, armor: 3 }),
  makeToken("leliana", "Leliana", 6, 3, { party: true, hp: 20, armor: 1 }),
];
const byId = Object.fromEntries(tokens.map((t) => [t.id, t]));

// Dice the stand-in system rolls, in order: the first attack doubles (SP 4), the extra attack hits plainly.
const attackRolls = [
  { total: 16, regular: [4, 4], dragon: 4, hit: true },
  { total: 13, regular: [2, 5], dragon: 6, hit: true },
];
const damageRolls = [9, 6];
const targets = new Set();

const STUNT_TABLES = {
  combat: [
    { id: "combat.mighty-blow", name: "Mighty Blow", cost: 2, effect: { damageDice: 1 } },
    { id: "combat.lightning-attack", name: "Lightning Attack", cost: 2 },
    { id: "combat.knock-prone", name: "Knock Prone", cost: 2 },
  ],
};

const combat = {
  id: "c1", round: 1, turn: 0, started: true,
  turns: [], combatants: [],
  get combatant() { return this.turns[this.turn]; },
  async nextTurn() { this.turn = (this.turn + 1) % this.turns.length; if (this.turn === 0) this.round++; },
};
combat.turns = ["ogre", "duran", "leliana"].map((id) => ({ id: `cb-${id}`, tokenId: id, token: byId[id], actor: byId[id].actor, name: byId[id].name, initiative: 10, defeated: false }));
combat.combatants = combat.turns;

const dragonage = {
  dice: {
    async weaponAttack(actor, weapon, { bonus, choice }) {
      const r = attackRolls.shift();
      calls.push(["attack", actor.name, weapon.name, bonus, choice.circumstances.join("+")]);
      const tgt = [...targets].map((id) => byId[id]);
      return { id: `m${messages.length}`, rolls: [{ total: r.total, dice: [{ results: r.regular.map((v) => ({ result: v })) }, { results: [{ result: r.dragon }] }] }],
        flags: { dragonage: { type: "attack", dragon: r.dragon, targets: tgt.map((t) => ({ uuid: t.actor.uuid, name: t.name, defense: 12, hit: r.hit })),
          ...(new Set([...r.regular, r.dragon]).size < 3 ? { stunt: { points: r.dragon, kind: "combat" } } : {}) } } };
    },
    async rollDamage(actor, itemId, { extraDice, pierce }) {
      calls.push(["damage", actor.name, extraDice, pierce]);
      return { flags: { dragonage: { type: "damage", damage: { total: damageRolls.shift() + extraDice * 3, mode: "normal" } } } };
    },
  },
  combat: {
    async applyDamage(actor, amount) {
      const armor = actor.system.armor.rating;
      const taken = Math.max(0, amount - armor);
      actor.system.health.value = Math.max(0, actor.system.health.value - taken);
      return { taken, armor };
    },
  },
  stunts: { STUNT_TABLES, availableTables: () => ["combat"], async resolveStunts({ picks }) { calls.push(["stunts", picks.map((p) => `${p.stunt.name}:${p.sp}`).join(",")]); } },
  circumstances: { detect: () => ({ keys: [] }) },
  effects: { effectData: (d) => d },
};

const ctx = {
  console, Math, Set, Map, Promise, Date, JSON, Number, String, Array, Object, Infinity, performance, setTimeout, clearTimeout,
  CONST: { GRID_DIAGONALS: { EQUIDISTANT: 0 } },
  canvas: { ready: false, grid: { diagonals: 0 }, tokens: { setTargets: (ids) => { targets.clear(); ids.forEach((i) => targets.add(i)); } } },
  Hooks: { once() {}, on() {}, off() {} },
  CONFIG: { Canvas: { polygonBackends: { move: { testCollision: () => false }, sight: { testCollision: () => false } } }, statusEffects: [{ id: "prone", name: "Prone" }, { id: "aiming", name: "Aiming" }], DRAGONAGE: { abilities: {} } },
  ChatMessage: {
    async create(d) { const m = { ...d, timestamp: Date.now(), id: `m${messages.length}` }; messages.push(m); return m; },
    getSpeaker: ({ token } = {}) => ({ alias: token?.name ?? "GM" }),
  },
  game: {
    paused: false, combat, dragonage,
    settings: { get: (m, k) => ({ reactionWindowSeconds: 0, yardsPerSquare: 0 })[k] },
    i18n: { localize: (s) => s },
    users: { find: () => null, filter: () => [] },
    actors: { filter: (fn) => tokens.map((t) => t.actor).filter(fn), find: (fn) => tokens.map((t) => t.actor).find(fn) },
    messages: { get contents() { return messages; } },
    togglePause() {},
    scenes: { active: { name: "Ostagar", grid: { size: G, units: "", distance: 2 }, dimensions: { width: 20 * G, height: 20 * G }, tokens: { get contents() { return tokens; }, get: (id) => byId[id] }, getFlag: () => ({}), regions: [], walls: [] } },
  },
  globalThis: {},
};
vm.createContext(ctx);
vm.runInContext(`${src}\n;globalThis.__t = { turn, resume, lastTurn };`, ctx);
const t = ctx.globalThis.__t;

const out = await t.turn("Ogre", [{ approach: "Duran" }, { attack: "Duran" }], { perceive: false, budget: 20 });
const result = JSON.parse(JSON.stringify(out));
console.log(result.lines.join("\n"));

// The Ogre moved next to Duran with its minor action.
assert.match(result.lines[0], /Move: to 4,\d \(\d+ yd\); Duran \d+ yd away, adjacent/);
// The attack doubled: 4 SP, the favored Lightning Attack and Mighty Blow, the extra die in the damage.
assert.match(result.lines[1], /Fists at Duran: hit 16 vs Defense 12 \(doubles, Dragon 4\); 4 SP: Lightning Attack \(2\), Mighty Blow \(2\); 12 damage, took 9/);
// Lightning Attack's extra attack came at once, with no stunts of its own taken from it and no action spent.
assert.match(result.lines[2], /extra attack \(Lightning Attack\): Fists at Duran: hit 13 vs Defense 12; 6 damage, took 3/);
assert.equal(byId.duran.actor.system.health.value, 30 - 9 - 3);
assert.equal(calls.filter((c) => c[0] === "attack").length, 2);
assert.deepEqual(calls.find((c) => c[0] === "stunts"), ["stunts", "Lightning Attack:2,Mighty Blow:2"]);
// The turn ended on Duran, the player's PC, with the board.
assert.equal(result.next, "Round 1, Duran (player's turn, game unpaused)");
assert.ok(result.board.some((l) => /^Duran Health 18\/30 \(player's\)/.test(l)), result.board.join(" | "));
assert.ok(result.resources.startsWith("Duran: Health 18/30"));
assert.equal(combat.turn, 1);

// A second creature turn now is refused: it is Duran's turn.
const refused = JSON.parse(JSON.stringify(await t.turn("Ogre", [{ attack: "Duran" }], { perceive: false, budget: 5 })));
assert.match(refused.lines.at(-1), /ERROR: It is Duran's turn, not Ogre's/);

console.log("turn tests passed");
