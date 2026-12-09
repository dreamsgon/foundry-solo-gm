import { CONDITION_REFS } from "./rules-data.mjs";
import { ME5E_TOOLS } from "./tools-data.mjs";
/**
 * Changes to CONFIG.DND5E that turn the 5e vocabulary into Mass Effect 5e.
 * Everything here mutates the existing config objects in place, because dnd5e data models
 * keep references to them (for example the skills MappingField uses CONFIG.DND5E.skills).
 */

export function configureDND5E() {
  const C = CONFIG.DND5E;

  /* ---------- Skills ---------- */
  // ME5e drops Animal Handling, Arcana, Nature and Religion and adds four skills.
  for ( const key of ["ani", "arc", "nat", "rel"] ) delete C.skills[key];
  Object.assign(C.skills, {
    ele: { label: "ME5E.Skill.Electronics", ability: "int", fullKey: "electronics", icon: "icons/svg/lightning.svg" },
    eng: { label: "ME5E.Skill.Engineering", ability: "int", fullKey: "engineering", icon: "icons/svg/clockwork.svg" },
    sci: { label: "ME5E.Skill.Science", ability: "int", fullKey: "science", icon: "icons/svg/book.svg" },
    veh: { label: "ME5E.Skill.VehicleHandling", ability: "dex", fullKey: "vehicleHandling", icon: "icons/svg/wingfoot.svg" }
  });

  /* ---------- Weapon types & proficiencies ---------- */
  const weaponTypes = {
    assaultRifle: { label: "ME5E.Weapon.AssaultRifle", attack: "ranged" },
    heavyPistol: { label: "ME5E.Weapon.HeavyPistol", attack: "ranged" },
    smg: { label: "ME5E.Weapon.SMG", attack: "ranged" },
    shotgun: { label: "ME5E.Weapon.Shotgun", attack: "ranged" },
    sniperRifle: { label: "ME5E.Weapon.SniperRifle", attack: "ranged" },
    melee: { label: "ME5E.Weapon.Melee", attack: "melee" },
    heavyWeapon: { label: "ME5E.Weapon.HeavyWeapon", attack: "ranged" }
  };
  for ( const key of ["simpleM", "simpleR", "martialM", "martialR"] ) {
    delete C.weaponTypes[key];
    delete C.weaponProficienciesMap[key];
    delete C.weaponTypeMap[key];
  }
  for ( const key of Object.keys(C.weaponProficiencies) ) delete C.weaponProficiencies[key];
  // Individual 5e weapons (longsword, etc.) no longer apply.
  for ( const key of Object.keys(C.weaponIds) ) delete C.weaponIds[key];
  for ( const [key, { label, attack }] of Object.entries(weaponTypes) ) {
    C.weaponTypes[key] = label;
    C.weaponProficiencies[key] = label;
    C.weaponProficienciesMap[key] = key;
    C.weaponTypeMap[key] = attack;
  }

  /* ---------- Item properties ---------- */
  Object.assign(C.itemProperties, {
    arc: { label: "ME5E.Property.Arc" },
    bst: { label: "ME5E.Property.BurstFire" },
    dtp: { label: "ME5E.Property.DoubleTap" },
    hip: { label: "ME5E.Property.HipFire" },
    rcl: { label: "ME5E.Property.Recoil" },
    quiet: { label: "ME5E.Property.Silent" },
    // Physical so that dnd5e copies it onto damage rolls, where the shield logic can see it.
    bys: { label: "ME5E.Property.BypassShields", isPhysical: true },
    vnt: { label: "ME5E.Property.Vented" }
  });
  for ( const key of ["arc", "bst", "dtp", "hip", "rcl", "quiet", "bys", "vnt"] ) C.validProperties.weapon.add(key);
  // 5e-only weapon properties that have no meaning in ME5e.
  for ( const key of ["ada", "amm", "fir", "lod", "rel", "sil", "mgc"] ) C.validProperties.weapon.delete(key);
  C.validProperties.spell.add("bys");
  C.validProperties.feat.add("bys");

  /* ---------- Consumables ---------- */
  C.consumableTypes.ammo.subtypes.thermalClip = "ME5E.ThermalClip";
  if ( C.consumableTypes.ammo.subtypes.energyCell ) delete C.consumableTypes.ammo.subtypes.energyCell;
  C.consumableTypes.medigel = { label: "ME5E.Consumable.Medigel" };
  C.consumableTypes.grenade = { label: "ME5E.Consumable.Grenade" };
  C.consumableTypes.omnigel = { label: "ME5E.Consumable.Omnigel" };

  /* ---------- Armor placements (mix & match), omni-tool programs and mods ---------- */
  for ( const [key, label] of Object.entries({
    me5eHead: "ME5E.Armor.Head", me5eChest: "ME5E.Armor.Chest", me5eArms: "ME5E.Armor.Arms",
    me5eLegs: "ME5E.Armor.Legs", me5eBody: "ME5E.Armor.Body", me5eProgram: "ME5E.Equipment.Program",
    me5eDevice: "ME5E.Equipment.Device"
  }) ) {
    C.miscEquipmentTypes[key] = label;
    C.equipmentTypes[key] = label;
  }
  C.lootTypes.me5eMod = { label: "ME5E.Loot.Mod", subtypes: {
    weapon: "ME5E.Loot.WeaponMod", armor: "ME5E.Loot.ArmorMod", ammo: "ME5E.Loot.AmmoMod" } };

  /* ---------- Tools: ME5e kits, starship systems and vehicles (base items in the Tools compendium) ---------- */
  for ( const key of Object.keys(C.tools) ) delete C.tools[key];
  for ( const [key, { ability, id }] of Object.entries(ME5E_TOOLS) ) C.tools[key] = { ability, id };
  C.toolTypes.starship = "ME5E.Tool.Starship";
  C.toolProficiencies.starship = "ME5E.Tool.Starship";

  /* ---------- Currency: credits only ---------- */
  for ( const key of Object.keys(C.currencies) ) delete C.currencies[key];
  C.currencies.cr = {
    label: "ME5E.Currency.Credits",
    abbreviation: "ME5E.Currency.CreditsAbbr",
    conversion: 1,
    icon: "modules/me5e-dnd5e/icons/currency/credits.svg"
  };
  C.defaultCurrency = "cr";

  /* ---------- Power types (as spell schools) ---------- */
  for ( const [key, label, fullKey] of [["bio", "ME5E.School.Biotic", "biotic"], ["tec", "ME5E.School.Tech", "tech"],
    ["cmb", "ME5E.School.Combat", "combat"]] ) {
    C.spellSchools[key] = { label, fullKey, icon: `modules/me5e-dnd5e/icons/powers/${key}.svg` };
  }

  /* ---------- Creature types (bestiary) ---------- */
  Object.assign(C.creatureTypes, {
    organic: { label: "ME5E.Creature.Organic", plural: "ME5E.Creature.OrganicPl", icon: "systems/dnd5e/icons/svg/items/race.svg", detectAlignment: false },
    synthetic: { label: "ME5E.Creature.Synthetic", plural: "ME5E.Creature.SyntheticPl", icon: "systems/dnd5e/icons/svg/actors/npc.svg", detectAlignment: false },
    synorg: { label: "ME5E.Creature.Synorg", plural: "ME5E.Creature.SynorgPl", icon: "systems/dnd5e/icons/svg/actors/npc.svg", detectAlignment: false }
  });

  /* ---------- Conditions ---------- */
  Object.assign(C.conditionTypes, {
    primedForce: { name: "ME5E.Condition.PrimedForce", img: "icons/svg/aura.svg" },
    primedNecrotic: { name: "ME5E.Condition.PrimedNecrotic", img: "icons/svg/degen.svg" },
    primedFire: { name: "ME5E.Condition.PrimedFire", img: "icons/svg/fire.svg" },
    primedCold: { name: "ME5E.Condition.PrimedCold", img: "icons/svg/ice-aura.svg" },
    primedLightning: { name: "ME5E.Condition.PrimedLightning", img: "icons/svg/lightning.svg" },
    primedRadiant: { name: "ME5E.Condition.PrimedRadiant", img: "icons/svg/sun.svg" },
    lifted: { name: "ME5E.Condition.Lifted", img: "icons/svg/wing.svg" },
    frozen: { name: "ME5E.Condition.Frozen", img: "icons/svg/frozen.svg" },
    indoctrinated: { name: "ME5E.Condition.Indoctrinated", img: "icons/svg/terror.svg" },
    targeting: { name: "ME5E.Condition.Targeting", img: "icons/svg/target.svg" }
  });
  // Tooltips and links for the ME5e conditions point at the Rules compendium.
  for ( const [key, ref] of [["primedForce", "primed"], ["primedNecrotic", "primed"], ["primedFire", "primed"],
    ["primedCold", "primed"], ["primedLightning", "primed"], ["primedRadiant", "primed"], ["lifted", "lifted"], ["frozen", "frozen"],
    ["indoctrinated", "indoctrinated"], ["targeting", "targeting"]] ) {
    if ( CONDITION_REFS[ref] ) C.conditionTypes[key].reference = CONDITION_REFS[ref];
  }
}
