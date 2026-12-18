import { MODULE_ID } from "./constants.mjs";
import { applyMods, modBaseline, MELEE_SLOTS, RANGED_SLOTS, SLOT_LIMIT } from "./weapon-props.mjs";

/**
 * Installing mods into weapons and armor, plus the runtime side of weapon properties.
 *
 * A mod is a loot item (type "Mod") with flags.me5e-dnd5e.mod = { type, placement, availability, fx }.
 * Right-click a weapon or armor piece > Install Mod. The mod leaves the inventory and its effects are written onto
 * the item (bonuses, extra damage, heat, properties, shields, AC). Remove Mod puts it back in the inventory.
 */
const WEAPON_TYPE_KEYS = { assaultRifle: "assault_rifle", heavyPistol: "heavy_pistol", smg: "smg", shotgun: "shotgun",
  sniperRifle: "sniper_rifle", melee: "melee", heavyWeapon: "heavy_weapon" };
const ARMOR_PLACEMENTS = { me5eHead: ["head"], me5eChest: ["chest"], me5eArms: ["arms"], me5eLegs: ["legs"],
  me5eBody: ["chest", "arms", "legs"] };

const modData = item => item?.flags?.[MODULE_ID]?.mod;
const installed = item => item.flags?.[MODULE_ID]?.mods ?? [];
const isArmor = item => (item.type === "equipment") && !!ARMOR_PLACEMENTS[item.system.type?.value];
export const canTakeMods = item => (item.type === "weapon") || isArmor(item);

/** Why a mod can't go into an item, or null if it can. */
export function modProblem(item, mod) {
  const data = modData(mod);
  if ( !data ) return "ME5E.Mods.NotAMod";
  const flags = item.flags?.[MODULE_ID] ?? {};
  const mods = installed(item);
  if ( item.type === "weapon" ) {
    if ( !["weapon", "ammo"].includes(data.type) ) return "ME5E.Mods.WrongKind";
    if ( flags.special || (flags.modSlots === 0) ) return "ME5E.Mods.NoMods";
    const melee = item.system.type?.value === "melee";
    if ( !(melee ? MELEE_SLOTS : RANGED_SLOTS).includes(data.placement) ) return "ME5E.Mods.WrongSlot";
    const typeKey = WEAPON_TYPE_KEYS[item.system.type?.value];
    if ( data.availability?.length && typeKey && !data.availability.includes(typeKey) ) return "ME5E.Mods.WrongWeapon";
  } else {
    if ( data.type !== "armor" ) return "ME5E.Mods.WrongKind";
    const places = ARMOR_PLACEMENTS[item.system.type?.value] ?? [];
    if ( (data.placement !== "upgrade") && !places.includes(data.placement) ) return "ME5E.Mods.WrongSlot";
    const weight = flags.armor?.weight;
    if ( data.availability?.length && weight && !data.availability.includes(weight) ) return "ME5E.Mods.WrongArmor";
  }
  const limit = SLOT_LIMIT[data.placement] ?? 1;
  if ( mods.filter(m => m.placement === data.placement).length >= limit ) return "ME5E.Mods.SlotFull";
  return null;
}

/** Re-apply every installed mod to the item's baseline. */
async function writeMods(item, mods) {
  const f = item._source.flags?.[MODULE_ID] ?? {};
  const base = f.modBase ?? modBaseline(item._source.system, f);
  const result = applyMods(base, mods);
  const update = {
    "system.properties": result.system.properties,
    "system.damage": result.system.damage,
    "system.range": result.system.range,
    [`flags.${MODULE_ID}.mods`]: mods,
    [`flags.${MODULE_ID}.modBase`]: mods.length ? base : null
  };
  // Activities: replace the whole collection, deleting any that are gone (e.g. Burst Fire removed by a mod).
  for ( const id of Object.keys(item._source.system.activities ?? {}) ) {
    if ( !(id in result.system.activities) ) update[`system.activities.-=${id}`] = null;
  }
  for ( const [id, act] of Object.entries(result.system.activities) ) update[`system.activities.${id}`] = act;
  if ( result.flags.heat ) {
    update[`flags.${MODULE_ID}.heat.max`] = result.flags.heat.max;
    update[`flags.${MODULE_ID}.heat.value`] = Math.min(Number(f.heat?.value ?? result.flags.heat.max), result.flags.heat.max);
  }
  if ( result.flags.armor ) update[`flags.${MODULE_ID}.armor`] = result.flags.armor;
  if ( result.flags.shields ) update[`flags.${MODULE_ID}.shields`] = result.flags.shields;
  await item.update(update);

  // Actor-level effects from armor mods live on one "Mods" effect on the armor, so they apply only while it's worn.
  const old = item.effects.filter(e => e.getFlag(MODULE_ID, "modEffect")).map(e => e.id);
  if ( old.length ) await item.deleteEmbeddedDocuments("ActiveEffect", old);
  if ( result.actorChanges.length ) await item.createEmbeddedDocuments("ActiveEffect", [{
    name: game.i18n.format("ME5E.Mods.EffectName", { item: item.name }), img: "icons/svg/clockwork.svg", type: "base",
    transfer: true, system: { changes: result.actorChanges }, flags: { [MODULE_ID]: { modEffect: true } }
  }]);
}

export async function installMod(item, mod) {
  const problem = modProblem(item, mod);
  if ( problem ) return ui.notifications.warn(game.i18n.format(problem, { item: item.name, mod: mod.name }));
  const data = modData(mod);
  const source = mod.toObject();
  delete source._id;
  source.system.quantity = 1;
  const entry = { name: mod.name, img: mod.img, placement: data.placement, type: data.type, fx: data.fx ?? {}, source };
  await writeMods(item, [...installed(item), entry]);
  if ( (mod.system.quantity ?? 1) > 1 ) await mod.update({ "system.quantity": mod.system.quantity - 1 });
  else await mod.delete();
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: item.actor }),
    content: `<p>${game.i18n.format("ME5E.Mods.Installed", { mod: entry.name, item: item.name })}</p>` });
}

export async function removeMod(item, index) {
  const mods = [...installed(item)];
  const [entry] = mods.splice(index, 1);
  if ( !entry ) return;
  await writeMods(item, mods);
  if ( item.actor && entry.source ) await item.actor.createEmbeddedDocuments("Item", [entry.source]);
  ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: item.actor }),
    content: `<p>${game.i18n.format("ME5E.Mods.Removed", { mod: entry.name, item: item.name })}</p>` });
}

export async function chooseMod(item) {
  const options = item.actor.items.filter(i => modData(i)).map(m => ({ mod: m, problem: modProblem(item, m) }));
  const usable = options.filter(o => !o.problem);
  if ( !usable.length ) return ui.notifications.warn(game.i18n.format("ME5E.Mods.NoneFit", { item: item.name }));
  const content = `<div class="me5e-mod-choice">${usable.map(({ mod }, i) => `<label style="display:flex;gap:.5rem;align-items:center">
    <input type="radio" name="mod" value="${mod.id}" ${i ? "" : "checked"}>
    <img src="${mod.img}" width="24" height="24"> ${mod.name}
    <span style="opacity:.7">(${modData(mod).placement})</span></label>`).join("")}</div>`;
  const id = await foundry.applications.api.DialogV2.prompt({
    window: { title: game.i18n.format("ME5E.Mods.InstallTitle", { item: item.name }) },
    content, ok: { label: "ME5E.Mods.Install", callback: (event, button) => button.form.elements.mod.value }
  }).catch(() => null);
  const mod = id && item.actor.items.get(id);
  if ( mod ) return installMod(item, mod);
}

/* -------------------------------------------- */
/*  Weapon property runtime                     */
/* -------------------------------------------- */

function patchRecoil() {
  // Recoil: use Strength or Dexterity, like finesse.
  const Weapon = CONFIG.Item.dataModels?.weapon;
  const desc = Weapon && Object.getOwnPropertyDescriptor(Weapon.prototype, "availableAbilities");
  if ( !desc?.get ) return;
  Object.defineProperty(Weapon.prototype, "availableAbilities", {
    configurable: true,
    get() {
      if ( this.properties?.has("rcl") ) return new Set([CONFIG.DND5E.defaultAbilities.meleeAttack,
        CONFIG.DND5E.defaultAbilities.rangedAttack]);
      return desc.get.call(this);
    }
  });
}

export function registerModHooks() {
  patchRecoil();

  Hooks.on("dnd5e.getItemContextOptions", (item, menuItems) => {
    if ( !item.isOwner || !item.actor || !canTakeMods(item) ) return;
    if ( item.actor.items.some(i => modData(i)) ) menuItems.push({
      label: "ME5E.Mods.Install", icon: "fa-solid fa-screwdriver-wrench", group: "action",
      onClick: () => chooseMod(item)
    });
    installed(item).forEach((m, i) => menuItems.push({
      label: game.i18n.format("ME5E.Mods.RemoveNamed", { mod: m.name }), icon: "fa-solid fa-eject", group: "action",
      onClick: () => removeMod(item, i)
    }));
  });

  // Heavy: disadvantage on attacks with Strength under 15.
  Hooks.on("dnd5e.preRollAttackV2", config => {
    const item = config.subject?.item;
    if ( (item?.type !== "weapon") || !item.system.properties?.has("hvy") ) return;
    const str = item.actor?.system.abilities?.str?.value ?? 10;
    if ( str < 15 ) {
      const roll = config.rolls?.[0];
      if ( roll ) foundry.utils.setProperty(roll, "options.disadvantage", true);
    }
  });

  // Arc: half the damage leaps to one more creature within 5 ft.
  Hooks.on("dnd5e.rollDamageV2", (rolls, { subject } = {}) => {
    const item = subject?.item;
    if ( (item?.type !== "weapon") || !item.system.properties?.has("arc") ) return;
    const total = rolls.reduce((n, r) => n + (r.total ?? 0), 0);
    ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor: item.actor }),
      content: `<p>${game.i18n.format("ME5E.Property.ArcChat", { item: item.name, damage: Math.floor(total / 2) })}</p>` });
  });

  // ME1 grenade upgrades: an equipped upgrade adds its dice to every grenade's damage.
  Hooks.on("dnd5e.preRollDamageV2", config => {
    const item = config.subject?.item;
    if ( (item?.type !== "consumable") || (item.system.type?.value !== "grenade") || !item.actor ) return;
    const upgrade = item.actor.items.find(i => i.system.equipped && i.getFlag(MODULE_ID, "grenadeMod"));
    const roll = config.rolls?.[0];
    if ( !upgrade || !roll ) return;
    for ( const d of upgrade.getFlag(MODULE_ID, "grenadeMod").dice ?? [] ) {
      roll.parts ??= [];
      roll.parts.push(`${d.number}d${d.denomination}[${d.type}]`);
    }
  });

}

/**
 * Install mods straight from compendium items, without taking them from the inventory or posting
 * to chat (used by the character importer).
 * @param {Item5e} item     An embedded weapon or armor item.
 * @param {Item5e[]} mods   Mod items (not consumed).
 */
export async function installModsQuietly(item, mods) {
  const entries = [...installed(item)];
  for ( const mod of mods ) {
    if ( modProblem(item, mod) ) continue;
    const data = modData(mod);
    const source = mod.toObject();
    delete source._id;
    source.system.quantity = 1;
    entries.push({ name: mod.name, img: mod.img, placement: data.placement, type: data.type, fx: data.fx ?? {}, source });
  }
  if ( entries.length > installed(item).length ) await writeMods(item, entries);
}
