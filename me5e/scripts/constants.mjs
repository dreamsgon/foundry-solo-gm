export const MODULE_ID = "me5e-dnd5e";

/** Localize a key from this module's namespace. */
export const loc = (key, data) => data
  ? game.i18n.format(`ME5E.${key}`, data)
  : game.i18n.localize(`ME5E.${key}`);

/**
 * Class progression columns taken from the n7.world data (v1.4.4), indexed by class level - 1.
 * Classes are matched by their dnd5e identifier (the class item's "Identifier" field).
 */
export const PROGRESSION = {
  adept: {
    barrierTicks: [2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5]
  },
  sentinel: {
    barrierTicks: [3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 8, 8]
  },
  vanguard: {
    barrierTicks: [3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 9, 10]
  },
  engineer: {
    techPoints: [2, 4, 5, 7, 11, 13, 15, 17, 20, 23, 26, 26, 30, 30, 34, 34, 39, 42, 45, 50],
    techPointLimit: [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 6, 6]
  },
  infiltrator: {
    techPoints: [2, 2, 3, 4, 6, 6, 7, 7, 11, 11, 13, 13, 15, 15, 17, 17, 20, 20, 23, 25],
    techPointLimit: [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3]
  }
};

/** Barrier uses by combined Adept + Sentinel + Vanguard level (Barrier feature text). */
export function barrierUsesForLevel(level) {
  if ( level <= 0 ) return 0;
  if ( level >= 17 ) return 6;
  if ( level >= 12 ) return 5;
  if ( level >= 6 ) return 4;
  if ( level >= 3 ) return 3;
  return 2;
}

/** Default shield stats for an armor chest piece, per the Shields rules. */
export const DEFAULT_CHEST_SHIELDS = { max: 5, regen: 5 };
