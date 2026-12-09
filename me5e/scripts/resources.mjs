import { techFromClasses } from "./powercasting.mjs";
import { MODULE_ID, PROGRESSION, barrierUsesForLevel } from "./constants.mjs";

/**
 * Read-only views of the ME5e resources stored in an actor's flags.
 *
 * Stored flags (flags.me5e-dnd5e.*):
 *   shields.value        current shield points
 *   shields.max          manual max (used when no equipped item provides shields, e.g. NPCs)
 *   shields.regen        manual regen
 *   shields.recharging   true while the actor is trying to regenerate in combat
 *   barrier.ticks        current barrier ticks (barrier is active while > 0)
 *   barrier.spent        barrier uses spent since the last short rest
 *   barrier.maxTicks     manual max ticks (NPCs / overrides)
 *   barrier.maxUses      manual uses per short rest (0 = unlimited)
 *   barrier.enabled      show Barrier for actors without a biotic class (species, feats, NPCs)
 *   tech.enabled         show Tech Points for actors without a tech class
 *   reputation.paragon   Paragon score (0-100)
 *   reputation.renegade  Renegade score (0-100)
 *   reputation.paragade  Paragade score (0-100), table extra
 *   reputation.renegon   Renegon score (0-100), table extra
 *   tech.spent           tech points spent since the last long rest
 *   tech.max             manual max tech points (NPCs / overrides)
 */

const flag = (actor, path, fallback = 0) => foundry.utils.getProperty(actor, `flags.${MODULE_ID}.${path}`) ?? fallback;

/** Class levels keyed by class identifier. */
export function classLevels(actor) {
  const levels = {};
  for ( const cls of actor.itemTypes?.class ?? [] ) {
    const id = cls.system.identifier || cls.name.slugify({ strict: true });
    levels[id] = (levels[id] ?? 0) + (cls.system.levels ?? 0);
  }
  return levels;
}

/** Shield stats: equipped items with shield flags win over the manual actor values. */
export function getShields(actor) {
  let itemMax = 0;
  let itemRegen = 0;
  let fromItems = false;
  for ( const item of actor.items ?? [] ) {
    if ( !item.system?.equipped ) continue;
    const s = item.getFlag?.(MODULE_ID, "shields");
    if ( !s || (!s.max && !s.regen) ) continue;
    fromItems = true;
    itemMax += Number(s.max) || 0;
    itemRegen += Number(s.regen) || 0;
  }
  const max = fromItems ? itemMax : Number(flag(actor, "shields.max")) || 0;
  const regen = fromItems ? itemRegen : Number(flag(actor, "shields.regen")) || 0;
  const value = Math.clamp(Number(flag(actor, "shields.value")) || 0, 0, max);
  return { value, max, regen, fromItems, recharging: !!flag(actor, "shields.recharging", false) };
}

/** Barrier stats from Adept / Sentinel / Vanguard levels, or manual values. */
export function getBarrier(actor) {
  const levels = classLevels(actor);
  let maxTicks = 0;
  let biotic = 0;
  for ( const id of ["adept", "sentinel", "vanguard"] ) {
    const lvl = Math.min(levels[id] ?? 0, 20);
    if ( !lvl ) continue;
    biotic += lvl;
    maxTicks = Math.max(maxTicks, PROGRESSION[id].barrierTicks[lvl - 1]);
  }
  const enabled = !!flag(actor, "barrier.enabled", false);
  const manualTicks = Number(flag(actor, "barrier.maxTicks")) || 0;
  const manualUses = Number(flag(actor, "barrier.maxUses")) || 0;
  if ( !maxTicks ) maxTicks = manualTicks;
  const uses = biotic ? barrierUsesForLevel(Math.min(biotic, 20)) : (manualUses || (manualTicks ? Infinity : 0));
  const spent = Number(flag(actor, "barrier.spent")) || 0;
  const ticks = Math.max(0, Number(flag(actor, "barrier.ticks")) || 0);
  return {
    ticks, maxTicks, uses, spent, remaining: Math.max(0, uses - spent), active: ticks > 0, fromClass: biotic > 0,
    enabled, show: (biotic > 0) || enabled, manualUses
  };
}

/** Tech points from Engineer / Infiltrator levels, or manual values. */
export function getTechPoints(actor) {
  let { max, limit } = techFromClasses(actor);
  const fromClass = max > 0;
  const enabled = !!flag(actor, "tech.enabled", false);
  if ( !fromClass ) max = Number(flag(actor, "tech.max")) || 0;
  const spent = Math.clamp(Number(flag(actor, "tech.spent")) || 0, 0, max);
  return { value: max - spent, max, spent, limit, fromClass, enabled, show: fromClass || enabled };
}

/* -------------------------------------------- */
/*  Actions                                     */
/* -------------------------------------------- */

/** Raise a barrier: spend a use and fill barrier ticks. */
export async function activateBarrier(actor) {
  const b = getBarrier(actor);
  if ( !b.maxTicks ) return ui.notifications.warn(game.i18n.format("ME5E.Barrier.NoTicks", { name: actor.name }));
  if ( b.remaining <= 0 ) return ui.notifications.warn(game.i18n.format("ME5E.Barrier.NoUses", { name: actor.name }));
  await actor.update({
    [`flags.${MODULE_ID}.barrier.ticks`]: b.maxTicks,
    [`flags.${MODULE_ID}.barrier.spent`]: Number.isFinite(b.uses) ? b.spent + 1 : 0
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("ME5E.Barrier.Activated", { name: actor.name, ticks: b.maxTicks })}</p>`
  });
}

export async function endBarrier(actor) {
  return actor.update({ [`flags.${MODULE_ID}.barrier.ticks`]: 0 });
}

/** Start in-combat shield regeneration (after Hide, Dodge, Disengage, or full cover). */
export async function startShieldRecharge(actor) {
  const s = getShields(actor);
  if ( s.value >= s.max ) return ui.notifications.info(game.i18n.format("ME5E.Shields.AlreadyFull", { name: actor.name }));
  // Outside combat, shields come back fully.
  if ( !game.combat?.started || !game.combat.getCombatantsByActor?.(actor)?.length ) {
    return actor.update({ [`flags.${MODULE_ID}.shields.value`]: s.max, [`flags.${MODULE_ID}.shields.recharging`]: false });
  }
  await actor.update({ [`flags.${MODULE_ID}.shields.recharging`]: true });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("ME5E.Shields.RechargeStarted", { name: actor.name })}</p>`
  });
}

/** Called at the start of an actor's turn: regenerate if the recharge wasn't interrupted. */
export async function tickShieldRecharge(actor) {
  const s = getShields(actor);
  if ( !s.recharging ) return;
  const value = Math.min(s.max, s.value + s.regen);
  await actor.update({
    [`flags.${MODULE_ID}.shields.value`]: value,
    [`flags.${MODULE_ID}.shields.recharging`]: value < s.max
  });
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("ME5E.Shields.Regenerated", { name: actor.name, amount: value - s.value, value, max: s.max })}</p>`
  });
}

export async function restoreShields(actor) {
  const s = getShields(actor);
  return actor.update({ [`flags.${MODULE_ID}.shields.value`]: s.max, [`flags.${MODULE_ID}.shields.recharging`]: false });
}

/** Reputation scores (0-100 each). Paragon and Renegade come from the ME5e rules; Paragade and Renegon are table extras. */
export const REPUTATION_TYPES = ["paragon", "renegade"];
export const REPUTATION_BADGES = ["paragade", "renegon"];
/** Paragon and Renegade are 0-100 scores; Paragade / Renegon is a single badge a character either has or not. */
export function getReputation(actor) {
  const rep = {};
  for ( const key of ["paragon", "renegade"] ) rep[key] = Math.clamp(Number(flag(actor, `reputation.${key}`)) || 0, 0, 100);
  const badge = flag(actor, "reputation.badge");
  rep.badge = REPUTATION_BADGES.includes(badge) ? badge : null;
  rep.total = rep.paragon + rep.renegade;
  return rep;
}

/* -------------------------------------------- */
/*  Shields as a token bar                      */
/* -------------------------------------------- */

/** Attribute path (relative to actor.system) that token bars can track for shields. */
export const SHIELD_BAR = "attributes.shields";

/**
 * Expose shields as a derived `system.attributes.shields` ({value, max}) so a token's second bar can show them, and
 * route edits from the token HUD back to the module flags.
 */
export function registerShieldBar() {
  const cls = CONFIG.Actor.documentClass;

  const prepareDerivedData = cls.prototype.prepareDerivedData;
  cls.prototype.prepareDerivedData = function(...args) {
    const result = prepareDerivedData.apply(this, args);
    try {
      if ( ["character", "npc", "vehicle"].includes(this.type) && this.system?.attributes ) {
        const s = getShields(this);
        this.system.attributes.shields = { value: s.value, max: s.max, regen: s.regen };
      }
    } catch(err) {
      console.warn(`${MODULE_ID} | Could not prepare shields for ${this.name}`, err);
    }
    return result;
  };

  const modifyTokenAttribute = cls.prototype.modifyTokenAttribute;
  cls.prototype.modifyTokenAttribute = async function(attribute, value, isDelta, isBar) {
    if ( attribute !== SHIELD_BAR ) return modifyTokenAttribute.call(this, attribute, value, isDelta, isBar);
    const s = getShields(this);
    const next = Math.clamp(Math.round(isDelta ? s.value + value : value), 0, s.max);
    return this.update({ [`flags.${MODULE_ID}.shields.value`]: next });
  };

  // Let the shields be picked as a bar in token configuration.
  for ( const type of ["character", "npc", "vehicle"] ) {
    const tracked = CONFIG.Actor.trackableAttributes?.[type];
    if ( tracked && !tracked.bar.includes(SHIELD_BAR) ) tracked.bar.push(SHIELD_BAR);
  }

  // Flags don't always trigger a bar redraw, so refresh tokens when shields change.
  Hooks.on("updateActor", (actor, changes) => {
    if ( !foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.shields`) ) return;
    for ( const token of actor.getActiveTokens() ) token.renderFlags?.set({ refreshBars: true });
  });
  Hooks.on("updateItem", item => {
    if ( !item.actor || !item.getFlag(MODULE_ID, "shields") ) return;
    for ( const token of item.actor.getActiveTokens() ) token.renderFlags?.set({ refreshBars: true });
  });

  // New NPCs and characters with shields get the shield bar by default.
  Hooks.on("preCreateActor", (actor, data) => {
    if ( !["character", "npc", "vehicle"].includes(actor.type) ) return;
    if ( foundry.utils.getProperty(data, "prototypeToken.bar2.attribute") !== undefined ) return;
    actor.updateSource({ "prototypeToken.bar2.attribute": SHIELD_BAR });
  });
}
