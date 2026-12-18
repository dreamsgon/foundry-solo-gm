import { DEFAULT_MAGICKA_COSTS, MAGICKA_TABLES, MODULE_ID, STUNTED_CLASSES, loc } from "./constants.mjs";
import { combineGestalt, isGestalt } from "./gestalt.mjs";

/**
 * Magicka points in place of spell slots.
 *
 * The UESTRPG class tables give magicka points instead of slots, and their totals equal the slots a 5e caster of
 * that level would have, each priced at the magicka cost of its level (a 1st-level Priest has two 1st-level slots,
 * 2 x 2 = 4 magicka; a 3rd-level Priest has 4 x 2 + 2 x 3 = 14). So dnd5e keeps working out slots from the class
 * progression as usual, and this module turns them into one magicka pool:
 *
 * - Max magicka = the sum of every slot's cost, plus a bonus, or a manual override.
 * - Casting a leveled spell spends magicka equal to the cost of the level it's cast at, and never uses a slot.
 * - The highest level you can cast is still the highest slot level you have.
 * - A long rest restores all magicka.
 *
 * On top of that, from the Basic Rules:
 * - A character whose only spellcasting class has its own magicka table (the sorcerer's is bigger, the nightblade's
 *   stops at 5th level) uses that table instead of the slots.
 * - Items can add magicka with a formula in flags.delvebound-dnd5e.magickaBonus (the Apprentice and Atronach
 *   birthsigns, the Altmer's Highborn trait), or slow its recovery with flags.delvebound-dnd5e.magickaRegen
 *   (a fraction: the Atronach regains half). Sorcerers regain half on a long rest and none on a short one.
 * - A spell of 6th level or higher can be cast once per level until a long rest.
 * - Optional: a short rest restores twice the casting attribute modifier.
 */

const F = `flags.${MODULE_ID}.magicka`;

/** The cost table in use: the world setting if valid, otherwise the default. */
export function magickaCosts() {
  let raw;
  try { raw = game.settings.get(MODULE_ID, "magickaCosts"); } catch { raw = null; }
  const parsed = String(raw ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
  if ( (parsed.length === 9) && parsed.every(n => Number.isFinite(n) && (n >= 0)) ) return [0, ...parsed];
  return DEFAULT_MAGICKA_COSTS;
}

/** Magicka cost of casting at a level. */
export const costForLevel = (level, costs=magickaCosts()) => costs[Math.clamp(Number(level) || 0, 0, 9)] ?? 0;

/**
 * Magicka max from an actor's slot table.
 * @param {object} spells   actor.system.spells
 * @param {number[]} costs
 */
export function magickaFromSlots(spells, costs=DEFAULT_MAGICKA_COSTS) {
  let total = 0;
  let maxLevel = 0;
  for ( const [key, slot] of Object.entries(spells ?? {}) ) {
    const max = Number(slot?.override ?? slot?.max) || 0;
    if ( !max ) continue;
    const level = key.startsWith("spell") ? Number(key.slice(5)) : Number(slot.level) || 0;
    if ( !level ) continue;
    total += max * (costs[level] ?? 0);
    maxLevel = Math.max(maxLevel, level);
  }
  return { total, maxLevel };
}

/** The actor's spellcasting classes. */
const casterClasses = actor => Object.values(actor?.classes ?? {})
  .filter(c => (c.system.spellcasting?.progression ?? "none") !== "none" || MAGICKA_TABLES[c.identifier]);

/** Magicka and highest spell level from a class table, when the actor's only caster class has one. */
function fromClassTable(actor) {
  const casters = casterClasses(actor);
  // A gestalt character's magicka follows its stronger caster: the best of its class tables and its slots (which
  // gestalt already takes from the stronger caster alone), plus half the next with the 1.5x variant.
  if ( (casters.length > 1) && isGestalt(actor) ) {
    const options = casters.filter(c => MAGICKA_TABLES[c.identifier]).map(c => {
      const t = MAGICKA_TABLES[c.identifier];
      const i = Math.clamp((c.system.levels ?? 1) - 1, 0, 19);
      return { total: t.points[i], maxLevel: t.level[i] };
    });
    if ( casters.some(c => !MAGICKA_TABLES[c.identifier]) ) options.push(magickaFromSlots(actor?.system?.spells, magickaCosts()));
    options.sort((a, b) => b.total - a.total);
    if ( !options.length ) return null;
    // With the 1.5x variant, half the other caster's magicka is added.
    const [best, next] = options;
    return { ...best, total: combineGestalt(best.total, next?.total ?? 0) };
  }
  if ( casters.length !== 1 ) return null;
  const cls = casters[0];
  const table = MAGICKA_TABLES[cls.identifier];
  if ( !table ) return null;
  const i = Math.clamp((cls.system.levels ?? 1) - 1, 0, 19);
  return { total: table.points[i], maxLevel: table.level[i] };
}

/** Bonus magicka from owned items' magickaBonus formulas. */
function itemBonus(actor) {
  let bonus = 0;
  const data = actor?.getRollData?.() ?? {};
  for ( const item of actor?.items ?? [] ) {
    const formula = item.flags?.[MODULE_ID]?.magickaBonus;
    if ( !formula ) continue;
    try {
      const expr = Roll.replaceFormulaData(String(formula), { ...data, item: item.getRollData?.().item ?? {} }, { missing: 0 });
      bonus += Number(Roll.safeEval(expr)) || 0;
    } catch ( err ) { console.warn(`${MODULE_ID} | Bad magickaBonus on ${item.name}`, err); }
  }
  return bonus;
}

/** Fraction of spent magicka regained on a long rest. */
export function regainFraction(actor) {
  let fraction = 1;
  if ( casterClasses(actor).some(c => STUNTED_CLASSES.includes(c.identifier)) ) fraction *= 0.5;
  for ( const item of actor?.items ?? [] ) {
    const f = Number(item.flags?.[MODULE_ID]?.magickaRegen);
    if ( f > 0 && f < 1 ) fraction *= f;
  }
  return fraction;
}

/** Everything the sheet needs to show an actor's magicka. */
export function getMagicka(actor) {
  const flags = actor?.flags?.[MODULE_ID]?.magicka ?? {};
  const costs = magickaCosts();
  const slots = magickaFromSlots(actor?.system?.spells, costs);
  const { total, maxLevel } = fromClassTable(actor) ?? slots;
  const override = Number(flags.override) || 0;
  const bonus = (Number(flags.bonus) || 0) + itemBonus(actor);
  const max = Math.max(0, (override || total) + bonus);
  const spent = Math.clamp(Number(flags.spent) || 0, 0, max);
  return {
    value: max - spent, max, spent, bonus, override, fromSlots: total, maxLevel,
    show: (max > 0) || !!flags.enabled,
    pct: max ? Math.clamp(Math.round(((max - spent) / max) * 100), 0, 100) : 0
  };
}

/** Levels of 6th or higher already cast since the last long rest. */
const highUsed = actor => new Set(actor?.flags?.[MODULE_ID]?.magicka?.high ?? []);

/** Set remaining magicka (stored as spent, so the max can change underneath it). */
export function setMagicka(actor, value) {
  const { max } = getMagicka(actor);
  return actor.update({ [`${F}.spent`]: max - Math.clamp(Number(value) || 0, 0, max) });
}

export function restoreMagicka(actor) {
  return actor.update({ [`${F}.spent`]: 0, [`${F}.high`]: [] });
}

/** Does this spell cast with magicka? Cantrips, rituals cast as rituals, and innate/at-will spells don't. */
export function usesMagicka(item) {
  if ( !item?.actor || (item.type !== "spell") || !(item.system.level > 0) ) return false;
  if ( !game.settings.get(MODULE_ID, "magickaCasting") ) return false;
  const method = item.system.method ?? item.system.preparation?.mode;
  return ["spell", "pact", "prepared", "always"].includes(method);
}

/** The level a spell is being cast at, from the usage config. */
function castLevel(item, usageConfig) {
  const slot = usageConfig.spell?.slot;
  const fromSlot = slot?.startsWith?.("spell") ? Number(slot.slice(5))
    : slot === "pact" ? Number(item.actor.system.spells?.pact?.level) : NaN;
  if ( Number.isFinite(fromSlot) && fromSlot > 0 ) return fromSlot;
  return item.system.level + (Number(usageConfig.scaling) || 0);
}

export function registerMagickaHooks() {
  Hooks.on("dnd5e.preUseActivity", (activity, usageConfig) => {
    if ( !usesMagicka(activity.item) || (usageConfig.consume === false) ) return;
    if ( usageConfig.consume === true ) usageConfig.consume = { action: true, resources: true };
    usageConfig.consume ??= {};
    usageConfig.consume.spellSlot = false;
  });

  Hooks.on("dnd5e.activityConsumption", (activity, usageConfig, messageConfig, updates) => {
    const item = activity.item;
    if ( !usesMagicka(item) || (usageConfig.consume === false) ) return;
    const actor = item.actor;
    const level = castLevel(item, usageConfig);
    const cost = costForLevel(level);
    const magicka = getMagicka(actor);
    if ( cost > magicka.value ) {
      ui.notifications.warn(loc("Magicka.NotEnough", { item: item.name, cost, remaining: magicka.value }));
      return false;
    }
    const limit = game.settings.get(MODULE_ID, "highLevelLimit");
    const used = highUsed(actor);
    if ( limit && (level >= 6) && used.has(level) ) {
      ui.notifications.warn(loc("Magicka.HighUsed", { level: CONFIG.DND5E.spellLevels[level] }));
      return false;
    }
    foundry.utils.setProperty(updates.actor, `${F}.spent`, magicka.spent + cost);
    if ( limit && (level >= 6) ) foundry.utils.setProperty(updates.actor, `${F}.high`, [...used, level]);
  });

  Hooks.on("dnd5e.preRestCompleted", (actor, result) => {
    const { spent } = getMagicka(actor);
    if ( result.type === "long" ) {
      const regained = Math.max(1, Math.ceil(spent * regainFraction(actor)));
      foundry.utils.setProperty(result.updateData, `${F}.spent`, Math.max(0, spent - regained));
      foundry.utils.setProperty(result.updateData, `${F}.high`, []);
      return;
    }
    // Variant: regaining magicka on a short rest. Sorcerers can't.
    if ( (result.type !== "short") || !spent || !game.settings.get(MODULE_ID, "shortRestMagicka") ) return;
    const casters = casterClasses(actor);
    if ( !casters.length || casters.some(c => STUNTED_CLASSES.includes(c.identifier)) ) return;
    const mod = Math.max(...casters.map(c => actor.system.abilities?.[c.system.spellcasting?.ability]?.mod ?? 0));
    const regained = Math.max(0, 2 * mod);
    if ( regained ) foundry.utils.setProperty(result.updateData, `${F}.spent`, Math.max(0, spent - regained));
  });

  patchUsageDialog();
}

/**
 * The usage dialog lists slot levels with how many slots are left. Relabel them with their magicka cost and grey
 * out levels the caster can't afford.
 */
function patchUsageDialog() {
  const Dialog = globalThis.dnd5e?.applications?.activity?.ActivityUsageDialog;
  if ( !Dialog?.prototype?._prepareScalingContext ) return;
  const original = Dialog.prototype._prepareScalingContext;
  Dialog.prototype._prepareScalingContext = async function(context, options) {
    context = await original.call(this, context, options);
    const item = this.activity?.item;
    if ( !context.spellSlots?.options || context.linkedActivity || !usesMagicka(item) ) return context;
    const actor = item.actor;
    const { value: remaining, maxLevel } = getMagicka(actor);
    const spells = actor.system.spells ?? {};
    const consume = this.config.consume !== false;
    const options_ = [];
    for ( const opt of context.spellSlots.options ) {
      const level = opt.value === "pact" ? Number(spells.pact?.level) : Number(String(opt.value).replace("spell", ""));
      if ( !level || (maxLevel && (level > maxLevel)) ) continue;
      const cost = costForLevel(level);
      if ( options_.some(o => o.level === level) ) continue;
      options_.push({
        ...opt, level,
        label: loc("Magicka.CastAt", { level: CONFIG.DND5E.spellLevels[level], cost, remaining }),
        disabled: consume && (cost > remaining)
      });
    }
    if ( !options_.length ) return context;
    let value = this.config.spell?.slot;
    if ( !options_.some(o => (o.value === value) && !o.disabled) ) value = (options_.find(o => !o.disabled) ?? options_[0]).value;
    if ( value !== this.config.spell?.slot ) {
      this.config.spell ??= {};
      this.config.spell.slot = value;
      const lvl = options_.find(o => o.value === value)?.level ?? item.system.level;
      this.config.scaling = Math.max(0, lvl - item.system.level);
    }
    context.spellSlots.value = value;
    context.spellSlots.options = options_.map(({ level, ...o }) => ({ ...o, selected: o.value === value }));
    context.notes = (context.notes ?? []).filter(n => n.type !== "warn");
    if ( consume && options_.every(o => o.disabled) ) context.notes.push({
      type: "warn", message: loc("Magicka.NotEnough", { item: item.name, cost: costForLevel(item.system.level), remaining })
    });
    return context;
  };
}
