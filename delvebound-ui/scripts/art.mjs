import { SPELL_SCHOOLS } from "./spell-schools.mjs";
/**
 * Art slots shared by the Delvebound sheet and UI modules.
 *
 * Every slot has a stand-in icon bundled with the module (game-icons.net, CC BY 3.0). If the personal
 * "delvebound-art" pack module is installed and active, its images replace the stand-ins. That pack holds
 * art from the Elder Scrolls games, which is Bethesda's, so it is never bundled with these modules: it is made
 * on your own computer by tools/fetch-game-art.mjs.
 *
 * This file is copied into the UI module by tools/sync-shared.mjs. Edit the copy in src/ only.
 */

export const ART_PACK_ID = "delvebound-art";

/**
 * `icon`: the bundled stand-in (art/icons/<icon>.svg). `source`: the UESP file the pack fetches for this slot.
 * `mono`: the game image is a one-colour sigil, so it is drawn as a mask in the theme's gold like the stand-ins.
 */
export const ART_SLOTS = {
  "emblem-imperial": { icon: "dragon-spiral", source: "MW-banner-Imperial.png" },
  "emblem-daedric": { icon: "daemon-skull", source: "ON-sigil-Daedric Rune.png", mono: true },
  "emblem-dwemer": { icon: "gears", source: "ON-sigil-Clockwork.png", mono: true },
  "emblem-daggerfall": { icon: "castle", source: "DF-logo-D.gif" },
  "emblem-morrowind": { icon: "mushroom-house", source: "MW-banner-House Telvanni.png" },
  "emblem-oblivion": { icon: "magic-gate", source: "OBR-icon-Oblivion Remastered (white).png", mono: true },
  "emblem-skyrim": { icon: "horned-helm", source: "SR-icon-logo-black.png", mono: true },

  "attribute-str": { icon: "biceps", source: "OBR-icon-attribute-Strength.png" },
  "attribute-dex": { icon: "sprint", source: "OBR-icon-attribute-Agility.png" },
  "attribute-con": { icon: "heart-armor", source: "OBR-icon-attribute-Endurance.png" },
  "attribute-int": { icon: "brain", source: "OBR-icon-attribute-Intelligence.png" },
  "attribute-wis": { icon: "meditation", source: "OBR-icon-attribute-Willpower.png" },
  "attribute-cha": { icon: "drama-masks", source: "OBR-icon-attribute-Personality.png" },

  "vital-hp": { icon: "heart-plus", source: "MW-icon-attribute-Health.jpg" },
  "vital-magicka": { icon: "water-drop", source: "MW-icon-attribute-Magicka.jpg" },
  "vital-stamina": { icon: "sprint", source: "MW-icon-attribute-Fatigue.jpg" },

  "school-alteration": { icon: "magic-shield", source: "OBR-icon-magic-Alteration.png" },
  "school-conjuration": { icon: "pentacle", source: "OBR-icon-magic-Conjuration.png" },
  "school-destruction": { icon: "fireball", source: "OBR-icon-magic-Destruction.png" },
  "school-illusion": { icon: "invisible", source: "OBR-icon-magic-Illusion.png" },
  "school-mysticism": { icon: "crystal-ball", source: "OBR-icon-magic-Mysticism.png" },
  "school-necromancy": { icon: "daemon-skull", source: "SKY-icon-magic-Necromancy.png" },
  "school-restoration": { icon: "healing", source: "OBR-icon-magic-Restoration.png" },

  // Birthsigns have no stand-in icon: without the pack the sheet draws the constellation.
  ...Object.fromEntries(["warrior", "mage", "thief", "serpent", "lady", "steed", "lord", "apprentice", "atronach",
    "ritual", "lover", "shadow", "tower"].map(k => [`birthsign-${k}`,
    { icon: null, source: `OBR-birthsign-${k[0].toUpperCase()}${k.slice(1)}.png` }]))
};

/** dnd5e spell schools, folded into the Tamrielic schools, for spells chapter 11 doesn't list. */
export const SCHOOL_MAP = {
  abj: "alteration", trs: "alteration", alt: "alteration",
  con: "conjuration",
  nec: "necromancy",
  evo: "destruction", des: "destruction",
  ill: "illusion", enc: "illusion",
  div: "mysticism", mys: "mysticism",
  res: "restoration"
};

/** The Tamrielic school of a spell: chapter 11's list by name first, then its school key, then healing reads as Restoration. */
export function tamrielicSchool(item) {
  const byName = SPELL_SCHOOLS[item.name?.toLowerCase().replace(/[’]/g, "'").trim()];
  if ( byName ) return byName;
  const key = item.system.school;
  if ( ["alt", "des", "mys", "res"].includes(key) ) return SCHOOL_MAP[key];
  const heals = item.system.activities?.some?.(a => a.type === "heal") ?? false;
  if ( heals ) return "restoration";
  return SCHOOL_MAP[key] ?? null;
}

let pack = {};
let ready = null;

/** Read the art pack's index. Call once at init; later calls return the same promise. */
export function loadArtPack() {
  ready ??= (async () => {
    const mod = game.modules.get(ART_PACK_ID);
    if ( !mod?.active ) return;
    try {
      const res = await fetch(foundry.utils.getRoute(`modules/${ART_PACK_ID}/art.json`));
      const index = await res.json();
      for ( const [key, file] of Object.entries(index.files ?? {}) ) pack[key] = `modules/${ART_PACK_ID}/${file}`;
    } catch(err) {
      console.warn(`Delvebound | Could not read the ${ART_PACK_ID} art index`, err);
    }
  })();
  return ready;
}

/**
 * What to draw for a slot.
 * @param {string} moduleId   The module whose bundled stand-ins to use.
 * @param {string} key        An ART_SLOTS key.
 * @returns {{src: string, mono: boolean, game: boolean}|null}
 */
export function artFor(moduleId, key) {
  const slot = ART_SLOTS[key];
  if ( !slot ) return null;
  if ( pack[key] ) return { src: pack[key], mono: !!slot.mono, game: true };
  if ( !slot.icon ) return null;
  return { src: `modules/${moduleId}/art/icons/${slot.icon}.svg`, mono: true, game: false };
}

/**
 * An inline image for a slot: a full-colour <img> for game art, or a mask in the current text colour for
 * one-colour art, so it follows the theme.
 */
export function artHTML(moduleId, key, cls = "") {
  const art = artFor(moduleId, key);
  if ( !art ) return "";
  const src = foundry.utils.getRoute(art.src);
  if ( !art.mono ) return `<img class="delve-art ${cls}" src="${src}" alt="" draggable="false">`;
  return `<span class="delve-art delve-art-mono ${cls}" style="--delve-art: url('${src}')" aria-hidden="true"></span>`;
}

/** Put the theme's emblem on an element as CSS variables (--delve-emblem and a mono flag class). */
export function applyEmblem(moduleId, el, theme) {
  if ( !el ) return;
  const art = artFor(moduleId, `emblem-${theme}`);
  el.classList.toggle("delve-emblem-mono", !!art?.mono);
  if ( art ) el.style.setProperty("--delve-emblem", `url("${foundry.utils.getRoute(art.src)}")`);
  else el.style.removeProperty("--delve-emblem");
}
