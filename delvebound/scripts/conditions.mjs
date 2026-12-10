/**
 * The Legionnaire's Guide to Cyrodiil's twelve conditions (Appendix A), added to dnd5e's condition list so they can be
 * put on tokens from the token HUD and on actors from the sheet's effects tab. Each one links to its rules page.
 *
 * dnd5e builds its status effects from CONFIG.DND5E.conditionTypes on "i18nInit", after every module's "init", so adding
 * them in "init" is enough. Only the parts dnd5e can apply by itself are automated (halved speed, disadvantage on all
 * attribute checks, Chilled's -1 AC, Frozen's incapacitation and Intoxicated's poisoning); the rest is in the rules text
 * and is applied by the GM.
 */

/** Each condition's page in the GM Guide's "Tamrielic Conditions" journal (ids are fixed by the pack build). */
const JOURNAL = "Compendium.delvebound-dnd5e.rules.JournalEntry.hNYx4c1GVxs1smMt.JournalEntryPage";
const PAGES = {
  bleeding: "OwGHqvFgVELjtiTJ",
  burning: "aqJ11KZxiCTvXhGz",
  camouflaged: "VOpUyMKrJr7nDBIQ",
  chilled: "2JJAmd4VZDE9p0NZ",
  dazed: "GsCviB11PtR5IQ8S",
  frenzied: "OEU3kBaphCzrfAUZ",
  frozen: "zuHCEPHRBOp0x4XS",
  hysterical: "48GwF1DLHiiDzUXQ",
  intoxicated: "oMnwNBkDEF1pWBse",
  rallied: "FT0AqKW9Qb7AI9qH",
  staggered: "bGBhN7dCcvty3G0P",
  weakened: "SR0Svgu82rlytV7a"
};
const reference = id => `${JOURNAL}.${PAGES[id]}`;

/** New conditions. Bleeding and Burning already exist in dnd5e: they keep their icons and get this reference. */
const CONDITIONS = {
  camouflaged: { img: "icons/svg/cowled.svg" },
  chilled: { img: "icons/svg/ice-aura.svg", halfMovement: true, checkDisadvantage: true,
    changes: [{ key: "system.attributes.ac.bonus", mode: 2, value: "-1" }] },
  dazed: { img: "icons/svg/daze.svg", checkDisadvantage: true },
  frenzied: { img: "icons/svg/explosion.svg" },
  frozen: { img: "icons/svg/frozen.svg", noMovement: true, statuses: ["incapacitated"] },
  hysterical: { img: "icons/svg/terror.svg" },
  intoxicated: { img: "icons/svg/tankard.svg", statuses: ["poisoned"] },
  rallied: { img: "icons/svg/upgrade.svg" },
  staggered: { img: "icons/svg/downgrade.svg" },
  weakened: { img: "icons/svg/degen.svg" }
};

const cap = s => s[0].toUpperCase() + s.slice(1);

export function registerConditions() {
  const types = CONFIG.DND5E?.conditionTypes;
  const effects = CONFIG.DND5E?.conditionEffects;
  if ( !types || !effects ) return;
  for ( const [id, c] of Object.entries(CONDITIONS) ) {
    if ( types[id] ) continue; // a later dnd5e or another module defines it: keep theirs
    types[id] = { name: `DELVE.Condition.${cap(id)}`, img: c.img, reference: reference(id), pseudo: true,
      ...(c.statuses ? { statuses: c.statuses } : {}), ...(c.changes ? { changes: c.changes } : {}) };
    if ( c.halfMovement ) effects.halfMovement?.add(id);
    if ( c.noMovement ) effects.noMovement?.add(id);
    if ( c.checkDisadvantage ) effects.abilityCheckDisadvantage?.add(id);
  }
  for ( const id of ["bleeding", "burning"] ) {
    if ( types[id] ) types[id].reference = reference(id);
  }
  effects.abilityCheckDisadvantage?.add("burning");
}
