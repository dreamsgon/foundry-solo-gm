import { MODULE_ID } from "./constants.mjs";
import { registerCharactermancer, openCharactermancer } from "./charactermancer.mjs";
import { paintSheet } from "./sheet-colors.mjs";
import { getPlayerTheme } from "./sheet-themes.mjs";

/*
 * The Mass Effect 5e Charactermancer: the shared builder (charactermancer.mjs) with ME5e's compendiums, words,
 * credits, power lists, species name tables and holo theme.
 */

const P = id => `${MODULE_ID}.${id}`;
const TABLES = `Compendium.${MODULE_ID}.tables.RollTable`;

/** Species name tables in the Roll Tables compendium, by the start of the species' name. */
const NAME_TABLES = {
  asari: "NP5gI9Jb7uSlmNno",
  batarian: "4qeRd0sKgHEFfgkf",
  drell: "EA1TLOO6t2nxDIJF",
  human: "ZKhkJ8cskxfkpb3w",
  krogan: "AI25hOKhI753tLsp",
  quarian: "R3NkVcSu4Jr1HiD9",
  salarian: "hpqMgkbyAUsN5QeR",
  turian: "Ml0zOzhcisUeIkKQ",
  volus: "3YlhgCOrNVHMISEV",
  elcor: "3YlhgCOrNVHMISEV"
};

export const ME5E_CHARACTERMANCER = {
  moduleId: MODULE_ID,
  prefix: "ME5E",
  icon: "fa-solid fa-user-astronaut",
  cssClasses: ["me5e-cm"],
  strings: {
    StepSpecies: "Species",
    StepPowers: "Powers",
    PowersHint: "Pick the powers your character knows or has ready. Your class's power list is shown, up to the highest level you can use. Tech point casters can use any level up to their tech point limit.",
    NoSpellList: "This class has no power list to pick from.",
    ShowAllLevels: "Show every level",
    ShopHint: "Spend your starting credits on extra gear."
  },
  species: {
    packs: [P("species"), P("homebrew-species")],
    homebrewPacks: [P("homebrew-species")],
    types: ["race"]
  },
  classes: {
    packs: [P("classes"), P("homebrew-classes")],
    homebrewPacks: [P("homebrew-classes")],
    types: ["class"],
    groupVariants: false
  },
  backgrounds: {
    packs: [P("backgrounds")],
    types: ["background"],
    groupVariants: false
  },
  homebrewPacks: [P("homebrew-species"), P("homebrew-classes"), P("homebrew-items"), P("signature-weapons")],
  shopPacks: [P("weapons"), P("armor"), P("gear"), P("mods"), P("homebrew-items")],
  currency: "cr",
  detailFields: ["gender", "age", "height", "weight", "eyes", "hair", "skin"],
  storyPrompts: "Where were you born, and who raised you? Paragon or Renegade at heart? What would make you put the mission ahead of your squad?",
  nameTables: [
    cm => {
      const species = cm.picked("species")?.name?.toLowerCase() ?? "";
      const key = Object.keys(NAME_TABLES).find(k => species.startsWith(k)) ?? "human";
      return `${TABLES}.${NAME_TABLES[key]}`;
    }
  ],
  applyTheme(el) {
    if ( !el ) return;
    el.classList.add("themed", "theme-dark");
    const theme = getPlayerTheme();
    paintSheet(el, theme.colors, theme.font);
  }
};

export function registerME5eCharactermancer() {
  registerCharactermancer(ME5E_CHARACTERMANCER);
}

/** Open it from a macro: game.modules.get("me5e-dnd5e").api.openCharactermancer(actor?) */
export function openME5eCharactermancer(actor = null) {
  return openCharactermancer(ME5E_CHARACTERMANCER, actor);
}
