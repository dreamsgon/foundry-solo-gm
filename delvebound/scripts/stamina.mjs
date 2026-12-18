import { MODULE_ID, loc } from "./constants.mjs";
import { isGestalt } from "./gestalt.mjs";

/**
 * Stamina, the optional system of the Fighters Guild Training Manual.
 *
 * - Barbarians, monks, rangers, rogues, thieves and warriors have 2 Stamina per level in those classes; crusaders,
 *   nightblades and spellswords 1 per level. A character whose first class is one of them also gets that class's
 *   starting Stamina (2 or 1 more, for the book's 4 or 2 at 1st level); multiclassing into them doesn't.
 * - Items add Stamina with a formula in flags.delvebound-dnd5e.staminaBonus (the Stamina Initiate feat adds 3).
 * - Techniques and perks carry their costs in flags.delvebound-dnd5e.staminaCost, keyed by activity id:
 *   { cost, step }. Using the activity spends cost + step x the scaling chosen in the usage dialog.
 * - Items with flags.delvebound-dnd5e.staminaRestore (Potions of Stamina) restore that formula when used.
 * - A short or long rest restores all Stamina.
 */

const F = `flags.${MODULE_ID}.stamina`;

export const STAMINA_CLASSES = {
  barbarian: 2, monk: 2, ranger: 2, rogue: 2, thief: 2, warrior: 2,
  crusader: 1, nightblade: 1, spellsword: 1
};

export const staminaEnabled = () => {
  try { return game.settings.get(MODULE_ID, "stamina"); } catch { return false; }
};

/** Stamina save DC: 8 + proficiency + the better of Strength and Agility. */
export function staminaDC(actor) {
  const a = actor?.system?.abilities ?? {};
  const prof = actor?.system?.attributes?.prof ?? 0;
  return 8 + prof + Math.max(a.str?.mod ?? 0, a.dex?.mod ?? 0);
}

/** Stamina from class levels. */
export function staminaFromClasses(actor) {
  const classes = Object.values(actor?.classes ?? {});
  let total = 0;
  // A gestalt character's Stamina follows its stronger Stamina class rather than adding up.
  const gestalt = isGestalt(actor);
  for ( const cls of classes ) {
    const own = (STAMINA_CLASSES[cls.identifier] ?? 0) * (cls.system.levels ?? 0);
    total = gestalt ? Math.max(total, own) : total + own;
  }
  // Starting Stamina only when the first class taken has the Stamina feature.
  const originalId = actor?.system?.details?.originalClass;
  const original = actor?.items?.get(originalId) ?? (classes.length === 1 ? classes[0] : null);
  if ( original ) total += STAMINA_CLASSES[original.identifier] ?? 0;
  return total;
}

function itemBonus(actor) {
  let bonus = 0;
  const data = actor?.getRollData?.() ?? {};
  for ( const item of actor?.items ?? [] ) {
    const formula = item.flags?.[MODULE_ID]?.staminaBonus;
    if ( !formula ) continue;
    try {
      bonus += Number(Roll.safeEval(Roll.replaceFormulaData(String(formula), data, { missing: 0 }))) || 0;
    } catch ( err ) { console.warn(`${MODULE_ID} | Bad staminaBonus on ${item.name}`, err); }
  }
  return bonus;
}

/** Everything the sheet needs to show an actor's Stamina. */
export function getStamina(actor) {
  const flags = actor?.flags?.[MODULE_ID]?.stamina ?? {};
  const base = staminaFromClasses(actor);
  const override = Number(flags.override) || 0;
  const manualBonus = Number(flags.bonus) || 0;
  const bonus = manualBonus + itemBonus(actor);
  const max = Math.max(0, (override || base) + bonus);
  const spent = Math.clamp(Number(flags.spent) || 0, 0, max);
  return {
    value: max - spent, max, spent, base, bonus, manualBonus, override, dc: staminaDC(actor),
    show: staminaEnabled() && ((max > 0) || !!flags.enabled),
    pct: max ? Math.clamp(Math.round(((max - spent) / max) * 100), 0, 100) : 0
  };
}

export function setStamina(actor, value) {
  const { max } = getStamina(actor);
  return actor.update({ [`${F}.spent`]: max - Math.clamp(Number(value) || 0, 0, max) });
}

export function restoreStamina(actor) {
  return actor.update({ [`${F}.spent`]: 0 });
}

/** The Stamina an activity costs at a scaling step (0 = base), or null when it costs none. */
export function staminaCost(activity, scaling = 0) {
  const entry = activity?.item?.flags?.[MODULE_ID]?.staminaCost?.[activity.id];
  if ( !entry ) return null;
  return (Number(entry.cost) || 0) + ((Number(entry.step) || 0) * Math.max(0, Number(scaling) || 0));
}

export function registerStaminaHooks() {
  Hooks.on("dnd5e.activityConsumption", (activity, usageConfig, messageConfig, updates) => {
    if ( !staminaEnabled() || (usageConfig.consume === false) ) return;
    const actor = activity.item?.actor;
    const cost = staminaCost(activity, usageConfig.scaling);
    if ( !actor || !cost ) return;
    const stamina = getStamina(actor);
    if ( cost > stamina.value ) {
      ui.notifications.warn(loc("Stamina.NotEnough", { item: activity.item.name, cost, remaining: stamina.value }));
      return false;
    }
    foundry.utils.setProperty(updates.actor, `${F}.spent`, stamina.spent + cost);
  });

  // Potions of Stamina: roll and restore.
  Hooks.on("dnd5e.postUseActivity", async activity => {
    const item = activity.item;
    const formula = item?.flags?.[MODULE_ID]?.staminaRestore;
    const actor = item?.actor;
    if ( !formula || !actor ) return;
    const roll = await new Roll(String(formula), actor.getRollData()).evaluate();
    const { spent } = getStamina(actor);
    await actor.update({ [`${F}.spent`]: Math.max(0, spent - roll.total) });
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: loc("Stamina.Restored", { item: item.name }) });
  });

  Hooks.on("dnd5e.preRestCompleted", (actor, result) => {
    if ( !["short", "long"].includes(result.type) ) return;
    if ( !getStamina(actor).spent ) return;
    foundry.utils.setProperty(result.updateData, `${F}.spent`, 0);
  });

  // Show the cost in the usage dialog.
  Hooks.on("renderActivityUsageDialog", (app, element) => {
    if ( !staminaEnabled() ) return;
    const activity = app.activity;
    const actor = activity?.item?.actor;
    const cost = staminaCost(activity, app.config?.scaling);
    if ( !actor || !cost ) return;
    const root = element instanceof HTMLElement ? element : element?.[0];
    const form = root?.querySelector("form, .window-content") ?? root;
    if ( !form || form.querySelector(".delve-stamina-cost") ) return;
    const { value } = getStamina(actor);
    const note = document.createElement("p");
    note.className = `delve-stamina-cost notification ${cost > value ? "warning" : "info"}`;
    note.textContent = loc("Stamina.CostNote", { cost, remaining: value });
    form.prepend(note);
  });
}
