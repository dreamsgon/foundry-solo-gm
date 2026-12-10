/**
 * Rules reference data for Wands & Wizards, transcribed from the Player's Guide.
 */

export const MODULE_ID = "wands-and-wizards";

/* -------------------------------------------- */
/*  Houses                                      */
/* -------------------------------------------- */

export const HOUSES = {
  gryffindor: {
    label: "Gryffindor", school: "Hogwarts", colors: ["#7f0909", "#d3a625"], ink: "#fff6dc", text: "#7f0909",
    motto: "Courage, determination, and chivalry",
    asi: "+1 CON, +1 CHA, +1 to one other ability",
    traits: [
      ["Bravehearted", "Advantage on saving throws against being frightened from any source other than a Dementor."],
      ["True Gryffindor", "In times of dire need, the Sword of Gryffindor may present itself to you."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  hufflepuff: {
    label: "Hufflepuff", school: "Hogwarts", colors: ["#e8b923", "#1f1b14"], ink: "#1f1b14", text: "#6b4f00",
    motto: "Hard work, patience, loyalty, and fair play",
    asi: "+1 CON, +1 WIS, +1 to one other ability",
    traits: [
      ["Steadfast Loyalty", "Advantage on saving throws against any effect that would make you attack or work against a creature you would normally consider an ally."],
      ["Kitchen Trips", "You know how to politely address and interact with magical beings. Oh, and you can get tons of snacks."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  ravenclaw: {
    label: "Ravenclaw", school: "Hogwarts", colors: ["#0e1a40", "#946b2d"], ink: "#f3e6c8", text: "#0e1a40",
    motto: "Wit, learning, and wisdom",
    asi: "+1 INT, +1 WIS, +1 to one other ability",
    traits: [
      ["In-Depth Knowledge", "On an INT or WIS check that adds your proficiency bonus, treat a d20 roll of 5 or lower as a 6."],
      ["Rowena's Library", "You can easily research a topic by enlisting housemates and the books in the Ravenclaw common room."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  slytherin: {
    label: "Slytherin", school: "Hogwarts", colors: ["#1a472a", "#aaaaaa"], ink: "#eef2ee", text: "#1a472a",
    motto: "Ambition, cunning, and resourcefulness",
    asi: "+1 DEX, +1 CHA, +1 to one other ability",
    traits: [
      ["Compromising Information", "On a Charisma check that uses a person's secrets, you are proficient and add double your proficiency bonus."],
      ["A Noble Quality", "You can adopt a persona of importance to blend in among high-ranking officials and prestigious wizards."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  hornedSerpent: {
    label: "Horned Serpent", school: "Ilvermorny", colors: ["#0f5257", "#c9b37e"], ink: "#f2ead3", text: "#0f5257",
    motto: "The mind: house of scholars",
    asi: "+1 INT, +1 CHA, +1 to one other ability",
    traits: [
      ["Scholar's Mind", "Add half your proficiency bonus to any INT or WIS check that doesn't already include it."],
      ["Procedural Thinking", "Stuck on a riddle or logic puzzle, you might subconsciously connect a few dots."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  wampus: {
    label: "Wampus", school: "Ilvermorny", colors: ["#4b2e5e", "#d4a64a"], ink: "#f6ecd6", text: "#4b2e5e",
    motto: "The body: house of warriors",
    asi: "+1 DEX, +1 CON, +1 to one other ability",
    traits: [
      ["Warrior's Endurance", "When you roll 16 or higher on a death saving throw, regain 1 hit point. Once per long rest."],
      ["Contagious Valor", "Your moxie inspires those around you to follow you into battle."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  thunderbird: {
    label: "Thunderbird", school: "Ilvermorny", colors: ["#8c3b12", "#e6c35c"], ink: "#fff3dc", text: "#8c3b12",
    motto: "The soul: house of adventurers",
    asi: "+1 STR, +1 CHA, +1 to one other ability",
    traits: [
      ["Adventurer's Footing", "Moving through nonmagical difficult terrain costs you no extra movement."],
      ["Dependable Bearings", "You have a good sense of direction and easily remember the layout of areas."],
      ["Feat", "You gain one feat of your choice."]
    ]
  },
  pukwudgie: {
    label: "Pukwudgie", school: "Ilvermorny", colors: ["#6b1d2f", "#b8c4cc"], ink: "#f8eef0", text: "#6b1d2f",
    motto: "The heart: house of healers",
    asi: "+1 WIS, +1 CHA, +1 to one other ability",
    traits: [
      ["Healer's Knack", "Add half your proficiency bonus to Wisdom (Medicine) checks to stabilize a creature."],
      ["A Diplomatic Touch", "Assisting a hostile being meaningfully may make them reconsider their hostility."],
      ["Feat", "You gain one feat of your choice."]
    ]
  }
};

export const NO_HOUSE = { label: "Unsorted", colors: ["#3b2a1a", "#c9a45c"], ink: "#f5e9cf", text: "#3b2a1a", traits: [] };

/* -------------------------------------------- */
/*  Casting Styles (classes)                    */
/* -------------------------------------------- */

const ASI = "Ability Score Improvement";
const SOM = "School of Magic Feature";

export const CASTING_STYLES = {
  willpower: {
    label: "Willpower",
    blurb: "An inspirational survivor, with the heart of a warrior.",
    hitDie: "d10", ability: "cha", saves: ["con", "cha"],
    sorceryPoints: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    metamagic: [0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4],
    cantrips: [4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9],
    spells: [3, 4, 5, 6, 8, 8, 10, 11, 13, 14, 15, 15, 17, 17, 18, 18, 20, 20, 20, 20],
    features: {
      1: "Spellcasting, Sorcerous Resilience, School of Magic", 2: "Font of Magic",
      3: "Metamagic, Fierce Spell, Resistant Spell", 4: ASI, 6: SOM, 8: ASI, 9: "Apparition Lessons",
      10: `${SOM}, Metamagic`, 12: ASI, 14: SOM, 16: ASI, 17: "Metamagic", 18: SOM, 19: ASI,
      20: "Signature Spells"
    }
  },
  technique: {
    label: "Technique",
    blurb: "A powerful specialist, with immense control over spells.",
    hitDie: "d6", ability: "wis", saves: ["int", "wis"],
    sorceryPoints: [0, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 17, 18, 19, 20, 22, 23, 24, 25],
    metamagic: [0, 0, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8],
    cantrips: [4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9],
    spells: [4, 5, 6, 7, 10, 11, 12, 13, 16, 17, 18, 18, 21, 21, 22, 22, 25, 25, 25, 25],
    features: {
      1: "Spellcasting, School of Magic", 2: "Font of Magic", 3: "Metamagic, Spell Deflection", 4: ASI,
      5: "Metamagic", 6: SOM, 7: "Metamagic", 8: ASI, 9: "Apparition Lessons, Metamagic", 10: SOM,
      12: `${ASI}, Metamagic`, 14: SOM, 15: "Metamagic", 16: ASI, 18: `${SOM}, Metamagic`, 19: ASI,
      20: "Sorcerous Restoration"
    }
  },
  intellect: {
    label: "Intellect",
    blurb: "A versatile academic, with a solution for every problem.",
    hitDie: "d8", ability: "int", saves: ["dex", "int"],
    sorceryPoints: [0, 2, 3, 4, 4, 5, 6, 7, 7, 8, 9, 10, 10, 11, 12, 13, 13, 14, 15, 15],
    metamagic: [0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3],
    cantrips: [6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
    spells: [6, 8, 10, 12, 16, 18, 20, 22, 26, 28, 30, 30, 34, 34, 36, 36, 40, 40, 40, 40],
    features: {
      1: "Spellcasting, Ritual Casting, School of Magic", 2: "Font of Magic", 3: "Metamagic, Diverse Studies",
      4: ASI, 6: SOM, 7: "Metamagic", 8: ASI, 9: "Apparition Lessons", 10: SOM, 12: ASI, 13: "Metamagic",
      14: SOM, 16: ASI, 18: SOM, 19: ASI, 20: "Arcane Recovery"
    }
  }
};

/* -------------------------------------------- */
/*  Schools of Magic (subclasses)               */
/* -------------------------------------------- */

export const SCHOOLS = {
  charms: { label: "Charms", blurb: "A non-lethal dueling master casting a spell for every situation and enchanting artifacts.", suggested: "Technique or Intellect" },
  jinxes: { label: "Jinxes, Hexes, and Curses", blurb: "A combatant going toe-to-toe with Dark wizards and nullifying ancient curses and harmful magic.", suggested: "Willpower" },
  transfiguration: { label: "Transfiguration", blurb: "An innovator manipulating the elements or shapeshifting into an animal form.", suggested: "Technique" },
  healing: { label: "Healing", blurb: "A skilled professional saving lives through the treatment of magical ailments and injuries.", suggested: "Willpower or Intellect" },
  divination: { label: "Divination", blurb: "A mystic unraveling visions of the future or probing minds for the answers they seek.", suggested: "Willpower or Technique" },
  magizoology: { label: "Magizoology", blurb: "A researcher bonding with fearsome beasts and facing off with dark creatures.", suggested: "Intellect" }
};

/* -------------------------------------------- */
/*  Wands                                       */
/* -------------------------------------------- */

/** d100 wand wood table: [upper bound of the roll, wood]. A roll of 100 reads as "00". */
export const WAND_WOODS = [
  [2, "Acacia"], [6, "Alder"], [9, "Ash"], [11, "Apple"], [13, "Aspen"], [16, "Beech"], [17, "Blackthorn"],
  [19, "Black Walnut"], [22, "Cedar"], [23, "Cherry"], [25, "Chestnut"], [28, "Cypress"], [32, "Dogwood"],
  [34, "Ebony"], [35, "Elder"], [37, "Elm"], [40, "English Oak"], [44, "Fir"], [47, "Hawthorn"], [50, "Hazel"],
  [51, "Holly"], [54, "Hornbeam"], [57, "Larch"], [60, "Laurel"], [63, "Mahogany"], [66, "Maple"], [69, "Pear"],
  [72, "Pine"], [75, "Poplar"], [77, "Red Oak"], [79, "Redwood"], [83, "Rowan"], [85, "Silver Lime"],
  [88, "Spruce"], [91, "Sycamore"], [93, "Vine"], [97, "Walnut"], [99, "Willow"], [100, "Yew"]
];

export const WAND_CORES = {
  unicorn: { label: "Unicorn Hair", lore: "Most consistent magic and the most faithful core; hardest to turn to the Dark Arts, though not the most powerful." },
  dragon: { label: "Dragon Heartstring", lore: "The most power and the most flamboyant spells; learns quickly but can be temperamental and accident-prone." },
  phoenix: { label: "Phoenix Feather", lore: "The rarest core with the greatest range of magic; shows initiative, and its allegiance is hard won." },
  other: { label: "Uncommon Core", lore: "Kelpie hair, Veela hair, Kneazle whisker, coral... less reliable, but sometimes the perfect match for a one-of-a-kind wizard." }
};

export const WAND_FLEXIBILITY = [
  "Unyielding", "Rigid", "Solid", "Reasonably supple", "Slightly springy", "Supple", "Quite flexible",
  "Springy", "Swishy", "Whippy"
];

/* -------------------------------------------- */
/*  Dark Magic Corruption                       */
/* -------------------------------------------- */

export const CORRUPTION_TIERS = [
  { key: "pure", label: "Pure-Hearted", min: 0, dc: 10, alignment: null, boon: null, effect: null },
  { key: "pragmatic", label: "Pragmatic", min: 1, dc: 12, alignment: null, boon: "empowered", effect: null },
  { key: "devious", label: "Devious", min: 5, dc: 16, alignment: "Neutral", boon: null, effect: "mild" },
  { key: "vicious", label: "Vicious", min: 8, dc: 22, alignment: null, boon: "heightened", effect: "severe" },
  { key: "vile", label: "Vile", min: 12, dc: null, alignment: "Dark", boon: "inferi", effect: "severe" }
];

export const CORRUPTION_BOONS = {
  empowered: { label: "Empowered Darkness", text: "Empowered Spell costs 0 sorcery points when used on a Dark spell." },
  heightened: { label: "Heightened Darkness", text: "You can use Heightened Spell on a Dark spell even if it isn't one of your options; it costs 1 sorcery point." },
  inferi: { label: "Inferi Ritual", text: "10 minutes and a 5th-level slot raise a Medium or Small humanoid corpse as an inferius under your command." }
};

export const MILD_EFFECTS = {
  hoarder: { label: "Hoarder", text: "Compelled to gather and carry anything that might protect you from your fears, up to carrying capacity." },
  compulsive: { label: "Compulsive", text: "A compulsive ritual of the HM's choice. Short rests take 1.5 times as long." },
  cough: { label: "Cough", text: "An uncontrollable cough. Disadvantage on Dexterity (Stealth) checks." },
  reckless: { label: "Reckless", text: "The first attack made against you in any combat has advantage." },
  decay: { label: "Scent of Decay", text: "A faint stench of death. Disadvantage on Charisma (Persuasion) checks." },
  mildlyPhobic: { label: "Mildly Phobic", text: "During the first round of combat with your chosen creature type, you are frightened." }
};

export const SEVERE_EFFECTS = {
  phobic: { label: "Phobic", text: "Entering combat with your chosen creature type: WIS save (DC 10 + corruption points) or frightened for 1 minute." },
  jittery: { label: "Jittery", text: "Far too easy to startle. Disadvantage on initiative rolls." },
  pallor: { label: "Unnatural Pallor", text: "Disadvantage on Charisma checks, except Intimidation and Charisma saving throws." },
  paranoid: { label: "Paranoid", text: "Strangers and acquaintances are not 'friendly' to you; beneficial spells only on yourself and your closest allies." },
  crimson: { label: "Crimson Pupils", text: "Disadvantage on attack rolls when facing the sun or a bright light." },
  distracted: { label: "Distracted", text: "Disadvantage on Intelligence ability checks (not Intelligence saving throws)." },
  hallucinations: { label: "Hallucinations", text: "Visions and sourceless whispers. Disadvantage on Wisdom (Perception) checks." },
  sadistic: { label: "Sadistic", text: "After you deal damage, the next attack against you by anyone else has advantage." }
};

/** Order matches the d6 / d8 tables. */
export const MILD_ORDER = ["hoarder", "compulsive", "cough", "reckless", "decay", "mildlyPhobic"];
export const SEVERE_ORDER = ["phobic", "jittery", "pallor", "paranoid", "crimson", "distracted", "hallucinations", "sadistic"];

export const RESTRICTED_SPELLS = [
  { label: "Transmogrify", points: 2 },
  { label: "Crucio", points: 4 },
  { label: "Azreth", points: 7 },
  { label: "Avada Kedavra", points: 11 }
];

/* -------------------------------------------- */
/*  Wizarding Skills                            */
/* -------------------------------------------- */

export const NEW_SKILLS = {
  her: { label: "WNW.Skill.Herbology", ability: "int", fullKey: "herbology", icon: "icons/magic/nature/plant-sprout-snow-green.webp" },
  mth: { label: "WNW.Skill.MagicalTheory", ability: "int", fullKey: "magicalTheory", icon: "icons/sundries/books/book-embossed-jewel-silver-green.webp" },
  mug: { label: "WNW.Skill.MuggleStudies", ability: "int", fullKey: "muggleStudies", icon: "icons/sundries/books/book-embossed-bound-brown.webp" },
  mcr: { label: "WNW.Skill.MagicalCreatures", ability: "wis", fullKey: "magicalCreatures", icon: "icons/environment/creatures/horse-brown.webp" },
  pot: { label: "WNW.Skill.PotionMaking", ability: "wis", fullKey: "potionMaking", icon: "icons/tools/cooking/mortar-herbs-yellow.webp" }
};

/** Standard 5e skills the Wands & Wizards rules retire. */
export const DEPRECATED_SKILLS = ["arc", "nat", "rel", "ani"];

/* -------------------------------------------- */
/*  Magical Pets                                */
/* -------------------------------------------- */

export const PET_KINDS = {
  owl: "Owl", cat: "Cat", toad: "Toad", other: "Other magical pet"
};

/* -------------------------------------------- */

/** What a magical creature is to its witch or wizard. */
export const PET_ROLES = {
  companion: "WNW.Pet.Role.Companion",
  familiar: "WNW.Pet.Role.Familiar",
  pet: "WNW.Pet.Role.Pet"
};

/** Blood status choices. */
export const BLOOD_STATUS = {
  pure: "WNW.Blood.Pure",
  half: "WNW.Blood.Half",
  muggleborn: "WNW.Blood.Muggleborn",
  squib: "WNW.Blood.Squib",
  unknown: "WNW.Blood.Unknown"
};

/**
 * Casting by discipline: each discipline's casting total is a wand bonus plus one ability modifier.
 * The order and abilities follow the Harry Potter 5e character sheet.
 */
export const DISCIPLINE_CASTING = [
  { key: "chm", ability: "dex" },
  { key: "trf", ability: "str" },
  { key: "hea", ability: "int" },
  { key: "jhc", ability: "cha" },
  { key: "div", ability: "wis" }
];

/** Spell disciplines in the order the Spell Book shows them. */
export const BOOK_ORDER = ["chm", "jhc", "trf", "hea", "div"];

/** Wizarding coins, as dnd5e currencies: how many make one Galleon (the gold piece). */
export const COINAGE = {
  cp: { label: "WNW.Coin.Knut", abbreviation: "WNW.Coin.KnutAbbr", conversion: 493 },
  sp: { label: "WNW.Coin.Sickle", abbreviation: "WNW.Coin.SickleAbbr", conversion: 17 },
  gp: { label: "WNW.Coin.Galleon", abbreviation: "WNW.Coin.GalleonAbbr", conversion: 1 },
  pp: { label: "WNW.Coin.Ruby", abbreviation: "WNW.Coin.RubyAbbr", conversion: 0.05 }
};

/* -------------------------------------------- */
/*  Wand advancement (Headmaster's Guide: Treasure)                     */
/* -------------------------------------------- */

/** How bonded a wand is with its witch or wizard. Benefits are not cumulative. */
export const WAND_STATES = {
  dormant: { label: "Dormant", hint: "No preferences yet: the wand is at its most neutral." },
  awakened: { label: "Awakened", hint: "Truly bonded, usually after a life-defining event (most often between levels 8 and 14)." },
  exalted: { label: "Exalted", hint: "Very rare: the wizard is a household name or bears serious influence (levels 15 to 20)." }
};

/** The wand's personality, assigned by the Headmaster when it advances. */
export const WAND_TRAITS = {
  alert: { label: "Alert", backgrounds: "Klutz, Protector",
    awakened: "You have advantage when rolling initiative.",
    exalted: "You and one creature you can see both have advantage when rolling for initiative." },
  caring: { label: "Caring", backgrounds: "Dreamer, Klutz",
    awakened: "When you restore your own or another creature's hit points, you can add a d6 roll to the amount healed. You can't use this ability again until you finish a short or long rest.",
    exalted: "When you restore your own or another creature's hit points, you can add a d12 roll to the amount healed. You can't use this ability again until you finish a short or long rest." },
  clever: { label: "Clever", backgrounds: "Bookworm, Potioneer",
    awakened: "Add one new cantrip to your known spells.",
    exalted: "Add three new cantrips to your known spells." },
  consistent: { label: "Consistent", backgrounds: "Artist, Groundskeeper",
    awakened: "When you roll a 1 on the d20 for an attack roll or an ability check involved with casting a spell, you can reroll the die and must use the new roll.",
    exalted: "When you roll a 1 or 2 on the d20 for an attack roll or an ability check involved with casting a spell, you can reroll the die and must use the new roll." },
  innovative: { label: "Innovative", backgrounds: "Artist, Potioneer",
    awakened: "You can cast a spell with a known metamagic without expending any sorcery points. You can't use this ability again until you finish a short or long rest.",
    exalted: "You can cast a spell with any metamagic from the Sorcerer metamagic list without expending any sorcery points. You can't use this ability again until you finish a short or long rest." },
  logical: { label: "Logical", backgrounds: "Bookworm, Socialite",
    awakened: "When you roll a 1 on the d20 for an ability check, you can reroll the die and must use the new roll.",
    exalted: "When you roll a 1 or 2 on the d20 for an ability check, you can reroll the die and must use the new roll." },
  loyal: { label: "Loyal", backgrounds: "Dreamer, Quidditch Fan",
    awakened: "Your wand will refuse to perform magic for any other caster than you and anyone you designate.",
    exalted: "Your wand will refuse to perform magic for any other caster than you and anyone you designate. If someone disarms you or tries to otherwise take your wand, the wand will issue a zap dealing 1d12 lightning damage." },
  lucky: { label: "Lucky", backgrounds: "Dreamer, Troublemaker",
    awakened: "Whenever you make an attack roll, an ability check, or a saving throw, you can add a d4 roll to the result. You can't use this ability again until you finish a short or long rest.",
    exalted: "Whenever you make an attack roll, an ability check, or a saving throw, you can add a d8 roll to the result. You can't use this ability again until you finish a short or long rest." },
  nonVerbal: { label: "Non-Verbal", backgrounds: "Bookworm, Socialite",
    awakened: "You gain the Subtle Spell metamagic and it does not count against your number of metamagics.",
    exalted: "You gain the Subtle Spell metamagic and it does not count against your number of metamagics. Anyone's attempt to perceive your non-verbal casting is made at disadvantage." },
  powerful: { label: "Powerful", backgrounds: "Quidditch Fan, Protector",
    awakened: "When you deal damage, you can add a d6 roll to the damage. You can't use this ability again until you finish a short or long rest.",
    exalted: "When you deal damage, you can add a d12 roll to the damage. You can't use this ability again until you finish a short or long rest." },
  savage: { label: "Savage", backgrounds: "Quidditch Fan, Socialite",
    awakened: "Whenever you score a critical hit with a spell attack, add one more damage die to your damage roll.",
    exalted: "Whenever you score a critical hit with a spell attack, add three more damage die to your damage roll." },
  skillful: { label: "Skillful", backgrounds: "Potioneer, Troublemaker",
    awakened: "Gain proficiency in one skill of your choice.",
    exalted: "Gain proficiency in two skills of your choice." },
  stubborn: { label: "Stubborn", backgrounds: "Groundskeeper, Protector",
    awakened: "When you roll a 1 on the d20 for a saving throw, you can reroll the die and must use the new roll.",
    exalted: "When you roll a 1 or 2 on the d20 for a saving throw, you can reroll the die and must use the new roll." },
  tough: { label: "Tough", backgrounds: "Groundskeeper, Klutz",
    awakened: "Your hit point maximum increases by an amount equal to your level when you gain this feat. Whenever you gain a level thereafter, your hit point maximum increases by an additional one hit point.",
    exalted: "Your hit point maximum increases by an amount equal to twice your level when you gain this feat. Whenever you gain a level thereafter, your hit point maximum increases by an additional 2 hit points." }
};

/* -------------------------------------------- */
/*  Sheet themes                                */
/* -------------------------------------------- */

/**
 * Colour themes a player can pick for their character's sheet, besides the houses.
 * Header text, accent and glow colours are worked out from the two colours.
 */
export const THEMES = {
  parchment: { label: "WNW.Theme.Preset.Parchment", colors: ["#3b2a1a", "#c9a45c"] },
  midnight: { label: "WNW.Theme.Preset.Midnight", colors: ["#1b1f3b", "#b9a4ff"] },
  rose: { label: "WNW.Theme.Preset.Rose", colors: ["#8e2c48", "#f2c6d0"] },
  forest: { label: "WNW.Theme.Preset.Forest", colors: ["#2f4f2f", "#c8b46a"] },
  ocean: { label: "WNW.Theme.Preset.Ocean", colors: ["#0b4f6c", "#7ad1e0"] },
  ember: { label: "WNW.Theme.Preset.Ember", colors: ["#7a2a0c", "#f0a03c"] },
  silver: { label: "WNW.Theme.Preset.Silver", colors: ["#4a4f57", "#d8dde3"] },
  plum: { label: "WNW.Theme.Preset.Plum", colors: ["#4a1942", "#e0b0d5"] },
  phoenix: { label: "WNW.Theme.Preset.Phoenix", colors: ["#9b1c1c", "#ffb627"] },
  patronus: { label: "WNW.Theme.Preset.Patronus", colors: ["#2b4a6f", "#cfe8ff"] }
};

/** Page backgrounds for the sheet. */
export const PAPERS = {
  parchment: "WNW.Theme.Paper.Parchment",
  aged: "WNW.Theme.Paper.Aged",
  clean: "WNW.Theme.Paper.Clean",
  vellum: "WNW.Theme.Paper.Vellum"
};

/** Body fonts for the sheet. */
export const FONTS = {
  fell: "WNW.Theme.Font.Fell",
  garamond: "WNW.Theme.Font.Garamond"
};
