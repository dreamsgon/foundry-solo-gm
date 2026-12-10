import { MODULE_ID } from "./constants.mjs";
import { tamrielicSchool } from "./art.mjs";

/** Tamrielic school name to the dnd5e school key this module uses for it. */
const KEYS = { alteration: "alt", conjuration: "con", destruction: "des", illusion: "ill", mysticism: "mys",
  necromancy: "nec", restoration: "res" };

/** The dnd5e school key a spell should have under the Tamrielic schools, or null to leave it. */
export function tamrielicSchoolKey(item) {
  if ( item?.type !== "spell" ) return null;
  return KEYS[tamrielicSchool(item)] ?? null;
}

/**
 * When a spell lands on an actor (dragged from a compendium, granted by a class or race), give it its Tamrielic school
 * from chapter 11, so the spellbook groups and filters by the seven schools.
 */
export function registerSchoolHooks() {
  Hooks.on("preCreateItem", (item, data) => {
    if ( (item.type !== "spell") || !item.parent || !game.settings.get(MODULE_ID, "tamrielicSchools") ) return;
    const key = tamrielicSchoolKey(item);
    if ( key && (key !== item.system.school) ) item.updateSource({ "system.school": key });
  });
}
