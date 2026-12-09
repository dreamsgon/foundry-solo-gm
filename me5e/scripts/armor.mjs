import { MODULE_ID } from "./constants.mjs";

/**
 * ME5e mix & match armor.
 * Armor pieces are equipment items whose flags.me5e-dnd5e.armor = { placement, weight, bonus }:
 *   placement: head | chest | arms | legs | body (body = chest + arms + legs, three pieces)
 *   weight: light | medium | heavy
 *   bonus: extra AC printed on the piece
 * Base AC is 10 + the placement table + Dex (max +2 with any medium piece, none with any heavy piece).
 * Applied when the actor wears no regular 5e armor and uses the default/unarmored calculation.
 */
const TABLE = {
  chest: { light: 1, medium: 2, heavy: 3 },
  arms: { light: 0, medium: 1, heavy: 2 },
  legs: { light: 0, medium: 1, heavy: 2 },
  head: { light: 0, medium: 0, heavy: 0 }
};
const PIECES = { body: ["chest", "arms", "legs"], chest: ["chest"], arms: ["arms"], legs: ["legs"], head: ["head"] };
const STRENGTH = { heavy: [0, 13, 15, 16], medium: [0, 0, 12, 13] };

export function armorSummary(actor) {
  const summary = { ac: 0, pieces: 0, heavy: 0, medium: 0, items: [] };
  for ( const item of actor.items ?? [] ) {
    if ( (item.type !== "equipment") || !item.system.equipped ) continue;
    const armor = item.flags?.[MODULE_ID]?.armor;
    if ( !armor?.placement || !PIECES[armor.placement] ) continue;
    const weight = armor.weight in TABLE.chest ? armor.weight : "light";
    for ( const p of PIECES[armor.placement] ) {
      summary.ac += TABLE[p][weight];
      if ( p !== "head" ) {
        summary.pieces++;
        if ( weight === "heavy" ) summary.heavy++;
        if ( weight === "medium" ) summary.medium++;
      }
    }
    summary.ac += Number(armor.bonus) || 0;
    summary.items.push(item);
  }
  summary.dexCap = summary.heavy ? 0 : summary.medium ? 2 : Infinity;
  summary.strength = Math.max(STRENGTH.heavy[Math.min(summary.heavy, 3)], STRENGTH.medium[Math.min(summary.medium, 3)]);
  summary.stealthDisadvantage = (summary.heavy > 0) || (summary.medium >= 3);
  return summary;
}

function applyArmor(actor) {
  const ac = actor.system?.attributes?.ac;
  if ( !ac || ac.equippedArmor || !["default", "unarmored"].includes(ac.calc) ) return;
  const summary = armorSummary(actor);
  if ( !summary.items.length ) return;
  const dexMod = actor.system.abilities?.dex?.mod ?? 0;
  ac.dex = Math.min(dexMod, summary.dexCap);
  ac.armor = 10 + summary.ac;
  ac.base = ac.armor + ac.dex;
  ac.calc = "me5e";
  ac.label = game.i18n.localize("ME5E.Armor.Label");
  ac.formula = "";
  if ( !Number.isFinite(ac.override) ) ac.value = Math.max(ac.min ?? 0, ac.base + (ac.shield ?? 0) + (ac.bonus ?? 0) + (ac.cover ?? 0));
  if ( summary.stealthDisadvantage && actor.system.skills?.ste?.roll ) {
    const roll = actor.system.skills.ste.roll;
    roll.mode = Math.min(roll.mode ?? 0, -1);
  }
  const str = actor.system.abilities?.str?.value ?? 10;
  if ( summary.strength && (str < summary.strength) && actor.system.attributes.movement ) {
    for ( const key of ["walk", "climb", "swim"] ) {
      const v = actor.system.attributes.movement[key];
      if ( Number.isFinite(v) && v > 0 ) actor.system.attributes.movement[key] = Math.max(0, v - 10);
    }
  }
}

export function registerArmorHooks() {
  const cls = CONFIG.Actor.documentClass;
  const original = cls.prototype.prepareDerivedData;
  cls.prototype.prepareDerivedData = function(...args) {
    const result = original.apply(this, args);
    try { applyArmor(this); } catch(err) { console.error(`${MODULE_ID} | armor`, err); }
    return result;
  };
}
