import { MODULE_ID, BIRTHSIGNS } from "./constants.mjs";
import { registerCharactermancer, openCharactermancer } from "./charactermancer.mjs";
import { applyTheme } from "./theme.mjs";
import { constellationSVG } from "./sheet-parts.mjs";

/*
 * The Delvebound Charactermancer: the shared builder (charactermancer.mjs) with Delvebound's ancestries, birthsigns,
 * classes, backgrounds, Septims, spell lists and sheet theme.
 */

const P = id => `${MODULE_ID}.${id}`;

export const DELVE_CHARACTERMANCER = {
  moduleId: MODULE_ID,
  prefix: "DELVE",
  icon: "fa-solid fa-scroll",
  cssClasses: ["delve-cm"],
  strings: {
    StepSpecies: "Ancestry",
    StepPowers: "Spells",
    ShopHint: "Spend your starting Septims on extra gear.",
    AbilityHint: "Fixed bonuses from your ancestry and birthsign are shown. Bonuses you choose yourself are placed in the next windows."
  },
  species: {
    packs: [P("ancestries")],
    types: ["race"]
  },
  classes: {
    packs: [P("classes")],
    types: ["class"],
    groupVariants: false
  },
  backgrounds: {
    packs: [P("backgrounds")],
    types: ["background"],
    groupVariants: false
  },
  extraSteps: [{
    id: "birthsign",
    label: "Birthsign",
    icon: "fa-solid fa-star",
    packs: [P("birthsigns")],
    types: ["feat"],
    filter: e => foundry.utils.getProperty(e, "system.type.value") === "birthsign",
    groupVariants: false,
    required: false,
    noneLabel: "No birthsign"
  }],
  shopPacks: [P("equipment")],
  detailFields: ["gender", "age", "height", "weight", "eyes", "hair", "skin", "faith", "alignment"],
  storyPrompts: "Where in Tamriel were you born, and under which sky? Which god or Daedric Prince do you owe? What drove you to the roads and the ruins?",
  /** A birthsign shows its constellation and season above its text. */
  detailExtra(stepId, doc) {
    if ( stepId !== "birthsign" ) return "";
    const key = doc.system?.type?.subtype;
    const sign = BIRTHSIGNS[key];
    if ( !sign ) return "";
    return `<div class="cm-constellation">${constellationSVG(sign)}${sign.season ? `<span>${foundry.utils.escapeHTML(sign.season)}</span>` : ""}</div>`;
  },
  applyTheme(el) {
    applyTheme(el);
  }
};

export function registerDelveCharactermancer() {
  registerCharactermancer(DELVE_CHARACTERMANCER);
}

/** Open it from a macro: game.modules.get("delvebound-dnd5e").api.openCharactermancer(actor?) */
export function openDelveCharactermancer(actor = null) {
  return openCharactermancer(DELVE_CHARACTERMANCER, actor);
}
