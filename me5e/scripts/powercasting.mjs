import { MODULE_ID } from "./constants.mjs";
import { POWERCASTING } from "./powercasting-data.mjs";
import { combineGestalt, combineSlots, isGestalt } from "./gestalt.mjs";

/**
 * ME5e powercasting on top of dnd5e spellcasting.
 *
 * - Slot casters (Adept, Vanguard, Explorer, the Experiment's Biotic subclass) use their own ME5e slot tables in place
 *   of the D&D spell slot table. Their class items use the "full" spellcasting progression only so dnd5e treats them as
 *   casters; the hooks below replace the numbers.
 * - Sentinels use pact-style slots (few slots that all share one level) from their own table.
 * - Tech casters (Engineer, Infiltrator, Musician, Tracker, Engi-Knight) spend tech points equal to the power's level
 *   instead of slots, up to their tech point limit. Points refill on a long rest (see main.mjs).
 */

/** The ME5e powercasting entry for a class item, preferring its subclass's entry. */
export function powercastingFor(cls) {
  const sub = cls?.subclass?.system?.identifier;
  return (sub && POWERCASTING[sub]) || POWERCASTING[cls?.system?.identifier] || null;
}

/** All tech point casting an actor has: total points and the highest limit. */
export function techFromClasses(actor) {
  let max = 0;
  let limit = 0;
  // A gestalt character's tech points follow its stronger tech class rather than adding up (or, with the 1.5x
  // variant, add half the other's).
  const gestalt = isGestalt(actor);
  const each = [];
  for ( const cls of actor?.itemTypes?.class ?? [] ) {
    const data = powercastingFor(cls);
    if ( data?.kind !== "points" ) continue;
    const lvl = Math.clamp(cls.system.levels ?? 0, 1, 20);
    each.push(data.points?.[lvl - 1] ?? 0);
    limit = Math.max(limit, data.limit?.[lvl - 1] ?? 0);
  }
  if ( gestalt ) {
    each.sort((a, b) => b - a);
    max = combineGestalt(each[0] ?? 0, each[1] ?? 0);
  } else max = each.reduce((sum, n) => sum + n, 0);
  return { max, limit };
}

/** Is this power cast with tech points rather than slots? */
export function usesTechPoints(item) {
  const actor = item.actor;
  if ( !actor || (item.type !== "spell") || !(item.system.level > 0) ) return false;
  const source = item.system.classIdentifier;
  const classes = actor.itemTypes.class;
  if ( source ) {
    const cls = classes.find(c => c.system.identifier === source);
    return powercastingFor(cls)?.kind === "points";
  }
  // No source class: use tech points when the actor only has tech casting.
  const kinds = new Set(classes.map(c => powercastingFor(c)?.kind).filter(Boolean));
  return kinds.has("points") && !kinds.has("slots") && !kinds.has("pact");
}

const slotTotals = new WeakMap();

const pactTotals = new WeakMap();

export function registerPowercastingHooks() {
  /* ---------- Slot casters ---------- */
  Hooks.on("dnd5e.computeSpellProgression", (progression, actor, cls) => {
    const data = powercastingFor(cls);
    if ( !actor || (data?.kind !== "slots") ) return;
    const lvl = Math.clamp(cls.system.levels ?? 0, 1, 20);
    const own = {};
    for ( const [level, column] of Object.entries(data.slots ?? {}) ) own[level] = column[lvl - 1] ?? 0;
    const prev = slotTotals.get(actor);
    let totals;
    if ( !prev ) totals = own;
    // A gestalt character's slots follow its stronger slot caster rather than adding up (or, with the 1.5x variant,
    // add half the other's at each level).
    else if ( isGestalt(actor) ) totals = combineSlots(own, prev);
    else {
      totals = { ...prev };
      for ( const [level, n] of Object.entries(own) ) totals[level] = (totals[level] ?? 0) + n;
    }
    slotTotals.set(actor, totals);
    progression.spell = Math.max(progression.spell ?? 0, 1);
    return false;
  });

  Hooks.on("dnd5e.prepareSpellSlots", (spells, actor) => {
    const totals = actor && slotTotals.get(actor);
    if ( !totals ) return;
    slotTotals.delete(actor);
    const model = CONFIG.DND5E.spellcasting.spell;
    for ( let level = 1; level < Object.keys(CONFIG.DND5E.spellLevels).length; level++ ) {
      const slot = spells[`spell${level}`] ??= { value: 0 };
      slot.label = model.getLabel?.({ level }) ?? CONFIG.DND5E.spellLevels[level];
      slot.level = level;
      slot.type = "spell";
      slot.max = Number.isNumeric(slot.override) ? Math.max(parseInt(slot.override), 0) : (totals[level] ?? 0);
    }
    return false;
  });

  /* ---------- Sentinel pact slots ---------- */
  Hooks.on("dnd5e.computePactProgression", (progression, actor, cls) => {
    const data = powercastingFor(cls);
    if ( !actor || (data?.kind !== "pact") ) return;
    const lvl = Math.clamp(cls.system.levels ?? 0, 1, 20);
    const prev = pactTotals.get(actor) ?? { slots: 0, level: 0 };
    pactTotals.set(actor, {
      slots: prev.slots + (data.numSlots?.[lvl - 1] ?? 0),
      level: Math.max(prev.level, data.slotLevel?.[lvl - 1] ?? 0)
    });
    progression.pact = Math.max(progression.pact ?? 0, 1);
    return false;
  });

  Hooks.on("dnd5e.preparePactSlots", (spells, actor) => {
    const totals = actor && pactTotals.get(actor);
    if ( !totals ) return;
    pactTotals.delete(actor);
    const model = CONFIG.DND5E.spellcasting.pact;
    const slot = spells.pact ??= { value: 0 };
    slot.type = "pact";
    slot.label = model.label;
    slot.max = Number.isNumeric(slot.override) ? Math.max(parseInt(slot.override), 0) : totals.slots;
    slot.level = slot.max ? totals.level : 0;
    slot.value = Math.clamp(slot.value, 0, slot.max) || 0;
    return false;
  });

  /* ---------- Tech points ---------- */
  patchUsageDialog();

  Hooks.on("dnd5e.preUseActivity", (activity, usageConfig) => {
    if ( !usesTechPoints(activity.item) ) return;
    if ( usageConfig.consume !== false ) {
      if ( usageConfig.consume === true ) usageConfig.consume = { action: true, resources: true };
      usageConfig.consume ??= {};
      usageConfig.consume.spellSlot = false;
    }
  });

  Hooks.on("dnd5e.activityConsumption", (activity, usageConfig, messageConfig, updates) => {
    const item = activity.item;
    if ( !usesTechPoints(item) || (usageConfig.consume === false) ) return;
    const actor = item.actor;
    const cost = item.system.level + (usageConfig.scaling ?? 0);
    const { max, limit } = techFromClasses(actor);
    const spent = Number(actor.getFlag(MODULE_ID, "tech.spent")) || 0;
    if ( cost > limit ) {
      ui.notifications.warn(game.i18n.format("ME5E.Tech.OverLimit", { item: item.name, cost, limit }));
      return false;
    }
    if ( spent + cost > max ) {
      ui.notifications.warn(game.i18n.format("ME5E.Tech.NotEnough", { item: item.name, cost, remaining: max - spent }));
      return false;
    }
    foundry.utils.setProperty(updates.actor, `flags.${MODULE_ID}.tech.spent`, spent + cost);
  });
}

/**
 * Tech casters have no slots, so the usage dialog would offer nothing to upcast with. Replace its slot list with the
 * levels the caster can afford in tech points (one point per level, up to their tech point limit). dnd5e turns the
 * chosen "slot" into the scaling, and the consumption hook above charges the points.
 */
function patchUsageDialog() {
  const Dialog = globalThis.dnd5e?.applications?.activity?.ActivityUsageDialog;
  if ( !Dialog?.prototype?._prepareScalingContext ) return;
  const original = Dialog.prototype._prepareScalingContext;
  Dialog.prototype._prepareScalingContext = async function(context, options) {
    context = await original.call(this, context, options);
    const item = this.activity?.item;
    if ( !context.spellSlots || context.linkedActivity || !usesTechPoints(item) ) return context;
    const actor = item.actor;
    const base = item.system.level;
    const { max, limit } = techFromClasses(actor);
    const remaining = max - (Number(actor.getFlag(MODULE_ID, "tech.spent")) || 0);
    const top = Math.min(limit, Object.keys(CONFIG.DND5E.spellLevels).length - 1);
    const spells = actor.system.spells ?? {};
    const consume = this.config.consume !== false;
    const choices = [];
    for ( let level = base; level <= Math.max(base, top); level++ ) {
      const key = `spell${level}`;
      if ( !spells[key] ) continue;
      choices.push({
        value: key,
        label: game.i18n.format("ME5E.Tech.CastAt", { level: CONFIG.DND5E.spellLevels[level], cost: level, remaining }),
        disabled: consume && ((level > limit) || (level > remaining)),
        level
      });
    }
    if ( !choices.length ) return context;
    let value = this.config.spell?.slot;
    if ( !choices.some(c => c.value === value && !c.disabled) ) value = (choices.find(c => !c.disabled) ?? choices[0]).value;
    if ( value !== this.config.spell?.slot ) {
      this.config.spell ??= {};
      this.config.spell.slot = value;
      this.config.scaling = Math.max(0, (spells[value]?.level ?? base) - base);
    }
    context.spellSlots.value = value;
    context.spellSlots.options = choices.map(({ level, ...c }) => ({ ...c, selected: c.value === value }));
    context.notes = (context.notes ?? []).filter(n => n.type !== "warn");
    if ( consume && choices.every(c => c.disabled) ) context.notes.push({
      type: "warn", message: game.i18n.format("ME5E.Tech.NotEnough", { item: item.name, cost: base, remaining })
    });
    return context;
  };
}
