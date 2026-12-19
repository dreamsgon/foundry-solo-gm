import { MODULE_ID } from "./data.mjs";
import { registerCharactermancer, openCharactermancer } from "./charactermancer.mjs";

/*
 * The Wands & Wizards Charactermancer: the shared builder (charactermancer.mjs) with houses, casting styles, schools of
 * magic (chosen in dnd5e's subclass window), wands, Galleons, the spell compendiums and the sheet's house colours.
 * Witches & Snitches houses, styles, backgrounds and spell lists only show when its world setting is on.
 */

const P = id => `${MODULE_ID}.${id}`;
const api = () => game.modules.get(MODULE_ID)?.api;
const wsOn = () => {
  try { return !!game.settings.get(MODULE_ID, "witchesSnitches"); } catch(err) { return false; }
};
const kind = doc => foundry.utils.getProperty(doc, `flags.${MODULE_ID}.kind`);
/** Witches & Snitches spells every character may learn, whatever their school. */
const WS_SHARED_LIST = "Extra Spells (Character Sheet)";

/** A stand-in actor for colouring the window from the picked house before the character exists. */
function previewActor(cm) {
  const house = cm?.picked("species");
  const actor = cm?.actor;
  if ( !house || cm?.isOnSheet(house.uuid) ) return actor ?? { items: [], flags: {} };
  return { items: [house], flags: actor?.flags ?? {} };
}

/** Paint the builder like the sheet: the character's own theme, or the colours of the house being picked. */
function paint(el, cm) {
  const a = api();
  if ( !el || !a?.getTheme || !a.applyTheme ) return;
  try {
    a.applyTheme(el, a.getTheme(previewActor(cm)));
  } catch(err) {
    console.warn(`${MODULE_ID} | Charactermancer theme`, err);
  }
}

/**
 * The spells a character may learn: every Wands & Wizards spell, except those reserved for a school of magic the
 * character doesn't study. Witches & Snitches lists come with the schools whose text names them.
 */
async function spellUuids(actor) {
  const schools = actor.items.filter(i => i.type === "subclass");
  const names = new Set(schools.map(s => s.name.toLowerCase()));
  const lists = new Set([WS_SHARED_LIST.toLowerCase()]);
  for ( const s of schools ) {
    const text = s.system?.description?.value ?? "";
    for ( const m of text.matchAll(/([A-Z][\w'()]*(?: [A-Z(][\w'()]*)*) Spell List(?: \(([^)]*)\))?/g) ) {
      lists.add(`${m[1]} Spell List${m[2] ? ` (${m[2]})` : ""}`.toLowerCase());
      lists.add(`${m[1]} Spell List`.toLowerCase());
    }
  }
  const packs = ["wnw-spells", "wnw-homebrew", ...(wsOn() ? ["ws-spells"] : [])];
  const out = [];
  for ( const id of packs ) {
    const pack = game.packs.get(P(id));
    if ( !pack?.visible ) continue;
    const index = await pack.getIndex({ fields: ["system.level", "system.school", `flags.${MODULE_ID}`] });
    for ( const e of index ) {
      if ( e.type !== "spell" ) continue;
      const only = (e.flags?.[MODULE_ID]?.schoolOfMagic ?? "").toLowerCase();
      if ( only && !names.has(only) && !lists.has(only) && ![...lists].some(l => l.startsWith(only)) ) continue;
      out.push(e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`);
    }
  }
  return out;
}

export const WNW_CHARACTERMANCER = {
  moduleId: MODULE_ID,
  prefix: "WNW",
  icon: "fa-solid fa-hat-wizard",
  cssClasses: ["wnw-cm"],
  strings: {
    StepSpecies: "House",
    StepClass: "Casting Style",
    StepPowers: "Spells",
    ShowHomebrew: "Show W&S",
    AddClass: "Add a casting style",
    AddClassHint: "Learn a second casting style (multiclassing). With gestalt rules on, you are asked whether it is a multiclass or a gestalt style.",
    AddClassGestalt: "This character is gestalt, so the new style is added as a gestalt style.",
    LevelClassHint: "Gain a level in this casting style.",
    NoBackground: "No background",
    SubclassAt: "School of magic at level {n}",
    ShopHint: "Spend your Galleons in Diagon Alley.",
    AbilityHint: "Fixed bonuses from your house are shown. Bonuses you choose yourself are placed in the next windows.",
    ReviewHint: "When you press Create, the character is made and dnd5e's windows open for your house, background and casting style, so you can choose skills, ability increases, your school of magic, hit points and features. Close one to skip it.",
    PowersHint: "Pick the spells your character knows. Every spell in the compendiums is open to you except those kept for a school of magic you don't study, up to the highest level you can cast."
  },
  species: {
    get packs() { return [P("wnw-houses"), ...(wsOn() ? [P("ws-houses")] : [])]; },
    types: ["race"],
    groupVariants: false
  },
  classes: {
    get packs() { return [P("wnw-classes"), ...(wsOn() ? [P("ws-classes")] : [])]; },
    types: ["class"],
    groupVariants: false
  },
  backgrounds: {
    get packs() { return wsOn() ? [P("ws-backgrounds")] : []; },
    types: ["background"],
    groupVariants: false
  },
  // Witches & Snitches houses and styles carry their book's name and can be hidden with the switch above the list.
  homebrewPacks: [P("ws-houses"), P("ws-classes")],
  extraSteps: [{
    id: "wand",
    label: "Wand",
    icon: "fa-solid fa-wand-magic-sparkles",
    packs: [P("wnw-equipment")],
    types: ["equipment"],
    filter: e => kind(e) === "wand",
    groupVariants: false,
    required: false,
    noneLabel: "No wand yet"
  }],
  shopPacks: [P("wnw-equipment"), P("wnw-potions"), P("wnw-homebrew")],
  currency: "gp",
  startingPurse: { name: "Gringotts vault", img: "icons/commodities/currency/coins-assorted-mix-copper-silver-gold.webp", wealth: "4d4 * 10" },
  detailFields: ["gender", "age", "height", "weight", "eyes", "hair", "skin", "alignment"],
  storyPrompts: "Who brought you to the wizarding world: a wizarding family, or a letter out of nowhere? What did the Sorting Hat almost say instead? What do you hope to find at school, and what are you afraid of finding?",
  spellUuids,
  /** The wand goes in hand. */
  async afterBuild(actor) {
    const wand = actor.items.find(i => kind(i) === "wand");
    if ( wand && !wand.system.equipped ) await wand.update({ "system.equipped": true });
  },
  applyTheme(el) {
    el?.classList.add("wnw-themed");
  },
  onRender(el, cm) {
    paint(el, cm);
  }
};

export function registerWnwCharactermancer() {
  registerCharactermancer(WNW_CHARACTERMANCER);
}

/** Open it from a macro: game.modules.get("wands-and-wizards").api.openCharactermancer(actor?) */
export function openWnwCharactermancer(actor = null) {
  return openCharactermancer(WNW_CHARACTERMANCER, actor);
}
