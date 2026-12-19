/**
 * Charactermancer for dnd5e: the step-by-step character builder and on-sheet Level Up from the Mass Effect 5e and
 * Delvebound modules, for any dnd5e world. charactermancer.mjs is the same file those modules carry.
 *
 * It lists species, classes, backgrounds and gear from dnd5e's own compendiums (the 2024 or 2014 rules, or both)
 * plus, if wanted, every other Item compendium in the world and the world's own items. Gestalt characters are
 * supported when the Gestalt Characters module (gestalt-dnd5e) is on.
 */
import { openCharactermancer, registerCharactermancer } from "./charactermancer.mjs";

const MODULE_ID = "charactermancer-dnd5e";
/** Modules with a Charactermancer of their own: in their worlds this one stays out of the way. */
const OWN_CHARACTERMANCER = ["me5e-dnd5e", "delvebound-dnd5e"];

/** dnd5e's own compendiums, by rules version. */
const SRD = {
  2024: { species: ["dnd5e.origins24"], classes: ["dnd5e.classes24"], backgrounds: ["dnd5e.origins24"], gear: ["dnd5e.equipment24"] },
  2014: { species: ["dnd5e.races"], classes: ["dnd5e.classes"], backgrounds: ["dnd5e.backgrounds"], gear: ["dnd5e.items"] }
};
const ALL_SRD = new Set(Object.values(SRD).flatMap(r => Object.values(r).flat()));

/** Every compendium (game.packs is a Collection, a Map of packs). */
const allPacks = () => Array.from(game.packs?.values?.() ?? []);
const setting = key => { try { return game.settings.get(MODULE_ID, key); } catch(err) { return undefined; } };

/** The Item compendiums to list for one kind of pick. */
function packsFor(kind, types) {
  const rules = setting("rules") ?? "2024";
  const ids = new Set(rules === "both" ? [...SRD[2024][kind], ...SRD[2014][kind]] : SRD[rules]?.[kind] ?? []);
  if ( setting("otherPacks") ?? true ) {
    for ( const pack of allPacks() ) {
      if ( (pack.documentName !== "Item") || ALL_SRD.has(pack.collection) ) continue;
      // A compendium that says which item types it holds is skipped when none of them are wanted.
      const held = pack.metadata.flags?.dnd5e?.types;
      if ( Array.isArray(held) && held.length && !held.some(t => types.includes(t)) ) continue;
      ids.add(pack.collection);
    }
  }
  return [...ids];
}
const otherPacks = () => allPacks().filter(p => (p.documentName === "Item") && !ALL_SRD.has(p.collection)).map(p => p.collection);

const GEAR = ["weapon", "equipment", "consumable", "tool", "loot", "container"];

export const DND5E_CHARACTERMANCER = {
  moduleId: MODULE_ID,
  prefix: "CHARMANCER",
  icon: "fa-solid fa-user-plus",
  cssClasses: ["dnd5e-cm"],
  enabled: () => !OWN_CHARACTERMANCER.some(id => game.modules.get(id)?.active),
  strings: {
    ShowHomebrew: "Show other compendiums"
  },
  species: { types: ["race"], get packs() { return packsFor("species", this.types); } },
  classes: { types: ["class"], get packs() { return packsFor("classes", this.types); } },
  backgrounds: { types: ["background"], get packs() { return packsFor("backgrounds", this.types); } },
  get shopPacks() { return packsFor("gear", GEAR); },
  /** Compendiums other than dnd5e's own count as "homebrew" for the Show other compendiums switch. */
  get homebrewPacks() { return otherPacks(); },
  detailFields: ["gender", "age", "height", "weight", "eyes", "hair", "skin", "faith", "alignment"],
  storyPrompts: "Where did you grow up, and who raised you? What do you believe in? What made you leave home for a life of adventure?"
};

Hooks.once("init", () => {
  if ( game.system.id !== "dnd5e" ) return;
  game.settings.register(MODULE_ID, "rules", {
    name: "CHARMANCER.Settings.Rules.Name", hint: "CHARMANCER.Settings.Rules.Hint",
    scope: "world", config: true, type: String, default: "2024",
    choices: { 2024: "CHARMANCER.Settings.Rules.2024", 2014: "CHARMANCER.Settings.Rules.2014", both: "CHARMANCER.Settings.Rules.Both" }
  });
  game.settings.register(MODULE_ID, "otherPacks", {
    name: "CHARMANCER.Settings.OtherPacks.Name", hint: "CHARMANCER.Settings.OtherPacks.Hint",
    scope: "world", config: true, type: Boolean, default: true
  });
  registerCharactermancer(DND5E_CHARACTERMANCER);
  const module = game.modules.get(MODULE_ID);
  if ( module ) module.api = { openCharactermancer: (actor = null) => openCharactermancer(DND5E_CHARACTERMANCER, actor) };
});
