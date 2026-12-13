// Runs Fortune's pure logic (spend options, prices, bonuses, Shrug It Off, the pool's maximum) against a
// small stand-in for Foundry. node test/fortune.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const src = fs.readFileSync(new URL("../scripts/dragonage-fortune.js", import.meta.url), "utf8");
const settings = { maxFormula: "3 + @level", spendOptions: undefined, shrugRate: 1 };
const ctx = {
  console, Math, JSON, Number, String, Array, Object, Infinity,
  Hooks: { once() {}, on() {} },
  Roll: { replaceFormulaData: (f, d) => f.replace(/@(\w+)/g, (_, k) => String(d[k] ?? 0)), safeEval: (e) => Function(`return (${e})`)() },
  game: { settings: { get: (m, k) => settings[k] } },
  globalThis: {},
};
vm.createContext(ctx);
vm.runInContext(`${src}\n;globalThis.__t = { parseOptions, priceOf, afterBonus, shrugCost, fortuneOf, maxOf, DEFAULT_OPTIONS };`, ctx);
const t = ctx.globalThis.__t;

// Spend options: the defaults, a custom list, and bad JSON falling back to the defaults with a warning.
assert.equal(t.parseOptions(JSON.stringify(t.DEFAULT_OPTIONS)).options.length, 2);
const custom = t.parseOptions('[{"id":"reroll","label":"Re-roll one die","cost":3},{"label":"free","cost":0}]');
assert.equal(custom.options.length, 1);
assert.equal(custom.options[0].effect, "note");
assert.match(t.parseOptions("{nope").error, /not valid JSON/);

// Prices: cost per purchase, and refusal past what is left.
const bonus = t.DEFAULT_OPTIONS[0];
assert.equal(t.priceOf(bonus, 2, 10).cost, 4);
assert.equal(t.priceOf(bonus, 2, 10).amount, 2);
assert.equal(t.priceOf(bonus, 3, 5).ok, false);

// A bonus that turns a failure into a success.
assert.equal(JSON.stringify(t.afterBonus(12, 1, 13)), JSON.stringify({ total: 13, success: true, turned: true }));
assert.equal(t.afterBonus(12, 1, null).success, null);

// Shrug It Off at 1 and 1.5 Fortune per Health.
assert.equal(t.shrugCost(5, 1), 5);
assert.equal(t.shrugCost(5, 1.5), 8);

// The pool: the world formula with the character's level, a per-character override, and a value kept within it.
const flags = {};
const actor = { type: "character", getFlag: (m, k) => flags[k], getRollData: () => ({ level: 2 }) };
assert.equal(t.maxOf(actor), 5);
assert.equal(t.fortuneOf(actor).value, 5);
flags.fortune = { value: 9 };
assert.equal(t.fortuneOf(actor).value, 5);
flags.maxOverride = 12;
assert.equal(t.fortuneOf(actor).value, 9);

console.log("fortune tests passed");
