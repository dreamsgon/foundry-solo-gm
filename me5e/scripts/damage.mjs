import { MODULE_ID } from "./constants.mjs";
import { getBarrier, getShields } from "./resources.mjs";

/**
 * Damage order in ME5e: Barrier (1 tick, -1d8 per hit) -> shields -> temp HP -> HP.
 *
 * - Barrier needs a 1d8 roll, which must be async, so it is rolled in a thin wrapper around
 *   Actor5e#applyDamage before the system calculates anything.
 * - Shields are applied in the synchronous `dnd5e.calculateDamage` hook, so the damage
 *   preview on chat cards already shows the reduced amount.
 * - The resulting flag changes are added to the actor update in `dnd5e.preApplyDamage`.
 */

const IGNORED_TYPES = new Set(["temphp", "maximum"]);
const isDamageEntry = d => (d.value > 0) && !IGNORED_TYPES.has(d.type) && !(d.type in CONFIG.DND5E.healingTypes);

/** Melee weapon attacks, and anything with the "Bypasses Shields" property, skip shields entirely. */
function bypassesShields(options) {
  const message = options.originatingMessage ?? options.origin;
  if ( !(message instanceof ChatMessage) ) return false;
  const activity = message.getAssociatedActivity?.();
  if ( !activity ) return false;
  if ( activity.actionType === "mwak" ) return true;
  return !!activity.item?.system.properties?.has("bys");
}

export function patchApplyDamage() {
  const proto = CONFIG.Actor.documentClass.prototype;
  const original = proto.applyDamage;
  proto.applyDamage = async function(damages, options = {}) {
    try {
      await rollBarrier(this, damages, options);
    } catch(err) {
      console.error(`${MODULE_ID} | Barrier roll failed`, err);
    }
    return original.call(this, damages, options);
  };
}

async function rollBarrier(actor, damages, options) {
  if ( options.only === "healing" ) return;
  const barrier = getBarrier(actor);
  if ( !barrier.active ) return;
  const list = Number.isNumeric(damages) ? [{ value: Number(damages) }] : damages;
  if ( !list.some(isDamageEntry) ) return;
  const roll = await new Roll("1d8").evaluate();
  options[MODULE_ID] = { ...(options[MODULE_ID] ?? {}), barrierRoll: roll.total, barrierTicks: barrier.ticks };
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: game.i18n.format("ME5E.Barrier.Absorb", { name: actor.name, ticks: barrier.ticks - 1 })
  });
}

export function registerDamageHooks() {
  Hooks.on("dnd5e.calculateDamage", (actor, damages, options) => {
    if ( options.only === "healing" ) return;
    const state = options[MODULE_ID] ??= {};
    const entries = damages.filter(isDamageEntry);
    if ( !entries.length ) return;
    state.tookDamage = true;
    let reduced = 0;

    // Barrier
    if ( state.barrierRoll ) {
      let pool = state.barrierRoll;
      for ( const d of entries ) {
        const take = Math.min(pool, d.value);
        d.value -= take;
        pool -= take;
        reduced += take;
      }
      state.barrierAbsorbed = state.barrierRoll - pool;
    }

    // Shields
    const shields = getShields(actor);
    let remaining = shields.value;
    if ( (remaining > 0) && !bypassesShields(options) ) {
      for ( const d of entries ) {
        if ( (d.value <= 0) || (remaining <= 0) || d.properties?.has?.("bys") ) continue;
        if ( d.type === "lightning" ) {
          // Shields are vulnerable to lightning: double it against shields, halve what spills over.
          const doubled = d.value * 2;
          if ( doubled <= remaining ) {
            remaining -= doubled;
            reduced += d.value;
            d.value = 0;
          } else {
            const leftover = Math.floor((doubled - remaining) / 2);
            reduced += d.value - leftover;
            d.value = leftover;
            remaining = 0;
          }
        } else {
          const take = Math.min(remaining, d.value);
          d.value -= take;
          remaining -= take;
          reduced += take;
        }
      }
    }
    state.shieldsAfter = remaining;
    state.shieldsAbsorbed = shields.value - remaining;
    damages.amount -= reduced;
  });

  Hooks.on("dnd5e.preApplyDamage", (actor, amount, updates, options) => {
    const state = options[MODULE_ID];
    if ( !state ) return;
    const path = `flags.${MODULE_ID}`;
    if ( state.shieldsAbsorbed ) updates[`${path}.shields.value`] = state.shieldsAfter;
    if ( state.barrierRoll ) updates[`${path}.barrier.ticks`] = Math.max(0, (state.barrierTicks ?? 1) - 1);
    if ( state.tookDamage ) updates[`${path}.shields.recharging`] = false;
  });
}
