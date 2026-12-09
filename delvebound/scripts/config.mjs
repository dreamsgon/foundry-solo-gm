import { BIRTHSIGNS } from "./constants.mjs";

/**
 * Changes to CONFIG.DND5E for Delvebound. Attribute and "Ancestry" names come from the language file, which
 * overrides dnd5e's own strings; the ability keys (str, dex, con, int, wis, cha) stay the same underneath.
 */
export function configureDND5E() {
  const C = CONFIG.DND5E;

  // Birthsigns are a feature type, so a birthsign's mechanics can live on a feature item with that type.
  C.featureTypes.birthsign = {
    label: "DELVE.Birthsign.Label",
    subtypes: Object.fromEntries(Object.keys(BIRTHSIGNS).map(k => [k, `DELVE.Birthsign.Signs.${k}`]))
  };
}
