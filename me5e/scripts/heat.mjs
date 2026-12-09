import { MODULE_ID } from "./constants.mjs";

/**
 * Heat & thermal clips.
 * A weapon's heat is stored in flags.me5e-dnd5e.heat = { max, value }. Every attack roll uses 1 heat.
 * At 0 heat the weapon must be reloaded, which uses an action and one Thermal Clip
 * (consumable > ammunition > Thermal Clip) from the inventory.
 * With the "Overheating" heat mode (world setting) there are no clips: the weapon is vented
 * with an action instead, like the original Mass Effect.
 */

export function getHeat(item) {
  const heat = item?.getFlag?.(MODULE_ID, "heat");
  const max = Number(heat?.max) || 0;
  if ( !max ) return null;
  const value = Math.clamp(Number(heat.value ?? max), 0, max);
  return { max, value };
}

function isThermalClip(item) {
  return (item.type === "consumable")
    && ((item.system.type?.subtype === "thermalClip") || /thermal\s*clip/i.test(item.name))
    && ((item.system.quantity ?? 0) > 0);
}

export async function reloadWeapon(item) {
  const heat = getHeat(item);
  const actor = item.actor;
  if ( !heat || !actor ) return;
  if ( heat.value >= heat.max ) return ui.notifications.info(game.i18n.format("ME5E.Heat.AlreadyFull", { item: item.name }));
  const vented = item.system.properties?.has?.("vnt");
  if ( vented || (game.settings.get(MODULE_ID, "heatMode") === "overheat") ) {
    await item.setFlag(MODULE_ID, "heat.value", heat.max);
    return ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: `<p>${game.i18n.format("ME5E.Heat.Vented", { name: actor.name, item: item.name })}</p>`
    });
  }
  const clip = actor.items.find(isThermalClip);
  if ( !clip ) return ui.notifications.warn(game.i18n.format("ME5E.Heat.NoClips", { name: actor.name }));
  await clip.update({ "system.quantity": clip.system.quantity - 1 });
  await item.setFlag(MODULE_ID, "heat.value", heat.max);
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("ME5E.Heat.Reloaded", {
      name: actor.name, item: item.name, clips: clip.system.quantity
    })}</p>`
  });
}

/** Heat an activity costs: 1 per attack, 3 for Burst Fire, more with some ammo mods. */
export function heatCost(activity) {
  const cost = Number(activity?.flags?.[MODULE_ID]?.heatCost);
  return Number.isFinite(cost) && cost > 0 ? cost : (activity?.type === "attack" ? 1 : 0);
}

async function spendHeat(item, cost) {
  const heat = getHeat(item);
  if ( !heat || !item.actor?.isOwner || !cost ) return;
  const value = Math.max(0, heat.value - cost);
  await item.setFlag(MODULE_ID, "heat.value", value);
  if ( value === 0 ) ui.notifications.info(game.i18n.format("ME5E.Heat.NowEmpty", { item: item.name }));
}

function checkHeat(activity) {
  const item = activity?.item;
  const heat = getHeat(item);
  if ( !heat || !item.actor ) return true;
  const cost = heatCost(activity);
  if ( heat.value < Math.max(cost, 1) ) {
    ui.notifications.warn(game.i18n.format(cost > 1 ? "ME5E.Heat.NotEnough" : "ME5E.Heat.Overheated",
      { item: item.name, cost, value: heat.value }));
    return false;
  }
  return true;
}

export function registerHeatHooks() {
  // Block the attack if the weapon doesn't have enough heat left.
  Hooks.on("dnd5e.preRollAttackV2", config => {
    if ( !config.subject?.item || (config.subject.type !== "attack") ) return;
    if ( !checkHeat(config.subject) ) return false;
  });

  // Spend heat once the attack is rolled.
  Hooks.on("dnd5e.rollAttackV2", (rolls, { subject }) => {
    if ( subject?.item ) spendHeat(subject.item, heatCost(subject));
  });

  // Burst Fire and other non-attack activities with a heat cost.
  Hooks.on("dnd5e.preUseActivity", activity => {
    if ( (activity.type === "attack") || !activity.flags?.[MODULE_ID]?.heatCost ) return;
    if ( !checkHeat(activity) ) return false;
  });
  Hooks.on("dnd5e.postUseActivity", activity => {
    if ( (activity.type === "attack") || !activity.flags?.[MODULE_ID]?.heatCost ) return;
    spendHeat(activity.item, heatCost(activity));
  });

  // "Reload" in the inventory context menu.
  Hooks.on("dnd5e.getItemContextOptions", (item, menuItems) => {
    if ( !getHeat(item) || !item.isOwner ) return;
    menuItems.unshift({
      label: (item.system.properties?.has?.("vnt") || (game.settings.get(MODULE_ID, "heatMode") === "overheat"))
        ? "ME5E.Heat.Vent" : "ME5E.Heat.Reload",
      icon: "fa-solid fa-rotate",
      onClick: () => reloadWeapon(item)
    });
  });
}
