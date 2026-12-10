import { BIRTHSIGNS, WEAPON_CATEGORIES } from "./constants.mjs";

/**
 * Changes to CONFIG.DND5E for Delvebound. Attribute and "Ancestry" names come from the language file, which
 * overrides dnd5e's own strings; the ability keys (str, dex, con, int, wis, cha) stay the same underneath.
 */
export function configureDND5E() {
  const C = CONFIG.DND5E;

  // Birthsigns are a feature type, so a birthsign's mechanics can live on a feature item with that type.
  // Class options from the Basic Rules that dnd5e has no subtype for (it already has Metamagic, Eldritch Invocation
  // and Defensive Tactic).
  for ( const key of ["dragonShout", "combatTactic", "warTactic", "draconicTactic", "assassinPoison", "elementalImbuement",
    "arcaneImbuement", "debilitatingStrike"] ) C.featureTypes.class.subtypes[key] ??= `DELVE.FeatureType.${key}`;

  // Fighters Guild Training Manual: Perks by category, and Weapon Techniques.
  C.featureTypes.perk = {
    label: "DELVE.Perk.Label",
    subtypes: Object.fromEntries(["combat", "defense", "support", "utility", "weapon"].map(k => [k, `DELVE.Perk.${k}`]))
  };
  C.featureTypes.technique = { label: "DELVE.Technique.Label" };

  C.featureTypes.birthsign = {
    label: "DELVE.Birthsign.Label",
    subtypes: Object.fromEntries(Object.keys(BIRTHSIGNS).map(k => [k, `DELVE.Birthsign.Signs.${k}`]))
  };

  // Weapon categories from chapter 5: each is a weapon type with a proficiency of the same name. Simple and martial
  // stay, so the system's own weapons keep working next to the Tamrielic ones.
  for ( const [type, { prof, ranged }] of Object.entries(WEAPON_CATEGORIES) ) {
    C.weaponTypes[type] = `DELVE.Weapon.${type}`;
    if ( C.weaponTypeMap ) C.weaponTypeMap[type] = ranged ? "ranged" : "melee";
    C.weaponProficiencies[prof] = `DELVE.Weapon.${type}`;
    C.weaponProficienciesMap[type] = prof;
  }

  // The seven Tamrielic schools. Conjuration, Illusion and Necromancy keep dnd5e's keys; the other four are new.
  const schoolIcon = name => `systems/dnd5e/icons/svg/schools/${name}.svg`;
  const schools = {
    alt: { fullKey: "alteration", icon: schoolIcon("transmutation") },
    con: { fullKey: "conjuration", icon: schoolIcon("conjuration") },
    des: { fullKey: "destruction", icon: schoolIcon("evocation") },
    ill: { fullKey: "illusion", icon: schoolIcon("illusion") },
    mys: { fullKey: "mysticism", icon: schoolIcon("divination") },
    nec: { fullKey: "necromancy", icon: schoolIcon("necromancy") },
    res: { fullKey: "restoration", icon: schoolIcon("abjuration") }
  };
  for ( const [key, { fullKey, icon }] of Object.entries(schools) ) {
    C.spellSchools[key] = { ...(C.spellSchools[key] ?? {}), label: `DELVE.School.${fullKey}`, fullKey, icon };
  }

  // Languages from chapter 4, in its three groups. Thieves' cant stays.
  const group = (label, keys) => ({ label, selectable: false,
    children: Object.fromEntries(keys.map(k => [k, `DELVE.Language.${k}`])) });
  C.languages = {
    standard: group("DELVE.Language.Common", ["tamrielic", "altmeris", "bosmeri", "dunmeri", "jel", "nordic", "orcish",
      "taagra", "yoku"]),
    exotic: group("DELVE.Language.Rare", ["akaviri", "aldmeris", "ayleidoon", "chimeris", "daedric", "dovahzul", "dugutach",
      "dwemeris", "ehlnofex", "falmeris", "hist", "kothir", "nedic", "bretic", "colovian", "nibenean", "pyandonean", "sload",
      "tsaesci"]),
    beast: group("DELVE.Language.Beast", ["centurian", "faerie", "giantish", "goblin", "harpy", "impish", "nymph", "spriggan"]),
    ...(C.languages.cant ? { cant: C.languages.cant } : {})
  };

  // Septims are the coin of the realm; the gold piece takes their name.
  if ( C.currencies.gp ) Object.assign(C.currencies.gp, { label: "DELVE.Currency.Septim", abbreviation: "DELVE.Currency.SeptimAbbr" });
}
