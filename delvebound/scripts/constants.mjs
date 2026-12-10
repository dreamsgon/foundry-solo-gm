export const MODULE_ID = "delvebound-dnd5e";

/** Localize a key from this module's namespace. */
export const loc = (key, data) => data
  ? game.i18n.format(`DELVE.${key}`, data)
  : game.i18n.localize(`DELVE.${key}`);

/**
 * UESTRPG attribute names, mapped onto the dnd5e ability keys. The keys stay the same so that every
 * 5e item, class and activity keeps working.
 */
export const ATTRIBUTES = {
  str: { label: "Strength", abbr: "str" },
  dex: { label: "Agility", abbr: "agi" },
  con: { label: "Endurance", abbr: "end" },
  int: { label: "Intelligence", abbr: "int" },
  wis: { label: "Willpower", abbr: "wil" },
  cha: { label: "Personality", abbr: "per" }
};

/**
 * Magicka cost of a spell by its level (index = spell level). Magicka maxima in the UESTRPG class tables match
 * the 5e spell point table, so this is the matching cost table. A world setting can replace it.
 */
export const DEFAULT_MAGICKA_COSTS = [0, 2, 3, 5, 6, 7, 9, 10, 11, 13];

/**
 * The thirteen birthsigns. Each constellation is drawn in a 100x100 box: `stars` are [x, y, size]
 * and `lines` join star indices. `guardian` is the sign that charges it (null for the guardians and the Serpent).
 */
export const BIRTHSIGNS = {
  warrior: {
    guardian: null, season: "Last Seed",
    stars: [[50, 10, 3], [50, 32, 2.4], [30, 44, 2], [70, 44, 2], [50, 58, 2.6], [38, 86, 2], [62, 86, 2], [16, 30, 1.6]],
    lines: [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5], [4, 6], [2, 7]]
  },
  mage: {
    guardian: null, season: "Rain's Hand",
    stars: [[50, 12, 3], [34, 38, 2], [66, 38, 2], [50, 50, 2.6], [28, 74, 2], [72, 74, 2], [50, 90, 1.8]],
    lines: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [3, 5], [3, 6]]
  },
  thief: {
    guardian: null, season: "Evening Star",
    stars: [[22, 18, 2], [44, 30, 2.6], [64, 22, 2], [56, 50, 2.4], [78, 62, 2], [40, 72, 2], [24, 88, 1.8]],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [3, 5], [5, 6]]
  },
  serpent: {
    guardian: null, season: null,
    stars: [[14, 22, 2], [30, 14, 2], [46, 26, 2.2], [42, 46, 2], [58, 58, 2.4], [74, 48, 2], [84, 66, 2], [70, 84, 2.8]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]
  },
  lady: {
    guardian: "warrior", season: "Heartfire",
    stars: [[50, 12, 2.6], [50, 30, 2], [32, 46, 2], [68, 46, 2], [50, 54, 2.2], [30, 88, 2], [70, 88, 2]],
    lines: [[0, 1], [1, 2], [1, 3], [1, 4], [4, 5], [4, 6], [5, 6]]
  },
  steed: {
    guardian: "warrior", season: "Mid Year",
    stars: [[16, 34, 2], [34, 24, 2.4], [58, 30, 2], [80, 22, 2.6], [70, 52, 2], [40, 54, 2], [26, 80, 1.8], [76, 82, 1.8]],
    lines: [[0, 1], [1, 2], [2, 3], [2, 4], [2, 5], [5, 6], [4, 7]]
  },
  lord: {
    guardian: "warrior", season: "First Seed",
    stars: [[50, 10, 2.8], [28, 26, 2], [72, 26, 2], [50, 42, 2.4], [50, 66, 2], [30, 86, 2], [70, 86, 2]],
    lines: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4], [4, 5], [4, 6]]
  },
  apprentice: {
    guardian: "mage", season: "Sun's Height",
    stars: [[24, 20, 2], [50, 14, 2.8], [76, 20, 2], [50, 44, 2.2], [36, 68, 2], [64, 68, 2], [50, 88, 2]],
    lines: [[0, 1], [1, 2], [1, 3], [3, 4], [3, 5], [4, 6], [5, 6]]
  },
  atronach: {
    guardian: "mage", season: "Sun's Dusk",
    stars: [[50, 14, 2.6], [76, 32, 2], [76, 68, 2], [50, 86, 2.6], [24, 68, 2], [24, 32, 2], [50, 50, 1.8]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [6, 3]]
  },
  ritual: {
    guardian: "mage", season: "Morning Star",
    stars: [[50, 10, 2.2], [72, 22, 2], [84, 46, 2.4], [74, 72, 2], [50, 84, 2.2], [26, 72, 2], [16, 46, 2.4], [28, 22, 2], [50, 48, 2.8]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]]
  },
  lover: {
    guardian: "thief", season: "Sun's Dawn",
    stars: [[34, 22, 2.4], [66, 22, 2.4], [20, 40, 2], [50, 40, 2], [80, 40, 2], [36, 62, 2], [64, 62, 2], [50, 84, 2.6]],
    lines: [[0, 2], [0, 3], [1, 3], [1, 4], [2, 5], [4, 6], [5, 7], [6, 7]]
  },
  shadow: {
    guardian: "thief", season: "Second Seed",
    stars: [[60, 14, 2.2], [40, 30, 2], [30, 52, 2.6], [44, 74, 2], [66, 86, 2.2], [56, 50, 1.6]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 3]]
  },
  tower: {
    guardian: "thief", season: "Frostfall",
    stars: [[50, 10, 2.6], [38, 30, 2], [62, 30, 2], [38, 60, 2], [62, 60, 2], [30, 88, 2.2], [70, 88, 2.2]],
    lines: [[0, 1], [0, 2], [1, 3], [2, 4], [1, 2], [3, 4], [3, 5], [4, 6], [5, 6]]
  }
};

/**
 * The seven weapon categories of chapter 5. Each is a dnd5e weapon type and a weapon proficiency (`prof`).
 */
export const WEAPON_CATEGORIES = {
  blunt: { prof: "blu", ranged: false },
  shortBlade: { prof: "sbl", ranged: false },
  longBlade: { prof: "lbl", ranged: false },
  axe: { prof: "axe", ranged: false },
  polearm: { prof: "pol", ranged: false },
  handToHand: { prof: "h2h", ranged: false },
  marksman: { prof: "mrk", ranged: true }
};

/**
 * Magicka points and highest spell level by class level, from the class tables. Index 0 is 1st level.
 * A character with one of these as their only spellcasting class uses its table; anyone else adds up their slots
 * at magicka cost, which is the book's multiclass table.
 */
export const MAGICKA_TABLES = {
  bard: {
    points: [4, 6, 14, 17, 27, 32, 38, 44, 57, 64, 73, 73, 83, 83, 94, 94, 107, 114, 123, 133],
    level: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9]
  },
  mage: {
    points: [4, 6, 14, 17, 27, 32, 38, 44, 57, 64, 73, 73, 83, 83, 94, 94, 107, 114, 123, 133],
    level: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9]
  },
  necromancer: {
    points: [4, 6, 14, 17, 27, 32, 38, 44, 57, 64, 73, 73, 83, 83, 94, 94, 107, 114, 123, 133],
    level: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9]
  },
  sorcerer: {
    points: [5, 8, 17, 21, 32, 40, 47, 55, 71, 80, 91, 91, 103, 103, 117, 117, 133, 142, 153, 166],
    level: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 9, 9]
  },
  nightblade: {
    points: [4, 6, 14, 17, 27, 32, 38, 44, 57, 64, 64, 64, 64, 64, 64, 64, 64, 64, 64, 64],
    level: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5]
  },
  crusader: {
    points: [0, 4, 5, 6, 10, 14, 15, 17, 22, 27, 29, 32, 35, 38, 41, 44, 50, 57, 60, 64],
    level: [0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5]
  },
  spellsword: {
    points: [0, 4, 5, 6, 10, 14, 15, 17, 22, 27, 29, 32, 35, 38, 41, 44, 50, 57, 60, 64],
    level: [0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5]
  }
};

/** Classes that regain only half their spent magicka on a long rest, and none on a short rest (Stunted Magicka). */
export const STUNTED_CLASSES = ["sorcerer"];
