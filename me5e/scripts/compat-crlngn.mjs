import { MODULE_ID } from "./constants.mjs";

/**
 * Carolingian UI compatibility.
 *
 * Carolingian UI themes every dnd5e sheet with a stylesheet it adds to the page itself, outside Foundry's
 * cascade layers. Styles outside the layers beat every module's own styles (which Foundry puts in the
 * "modules" layer), whatever their selectors, so on ME5e sheets it won wherever the two disagreed: its
 * horizontal sheet tabs pushed the ability row down over the Shields panel, inventory headers turned orange
 * and the header picked up a teal wash.
 *
 * While Carolingian UI's sheet theming is on, this adds a second copy of the ME5e sheet styles beside its
 * stylesheet, outside the layers too, with every selector raised by one ID's weight (":not(#me5e-boost)"
 * matches every element). The ME5e rules then win on ME5e sheets, and every other sheet keeps Carolingian UI's
 * look. The copy goes away when Carolingian UI's sheet theming is turned off.
 */

/** The stylesheets that style ME5e sheets, in load order (the Mission Computer and chat cards aren't affected). */
const SHEET_STYLES = [
  "me5e.css", "npc-base.css", "theme.css", "shapes.css", "layout.css", "sidebar.css", "favorites.css",
  "content.css", "combat.css", "reputation.css", "inventory.css", "npc.css", "vehicle.css", "multi-actor.css",
  "items.css", "sheet-colors.css", "compat-crlngn.css", "fixes.css"
];

const BOOST = ":not(#me5e-boost)";
const TRIGGER = "crlngn-sheets";

let boosted = null;   // The built CSSStyleSheet, once fetched.
let building = null;

/**
 * Split a selector list on its top-level commas.
 * @param {string} text
 * @returns {string[]}
 */
function splitSelectors(text) {
  const out = [];
  let depth = 0, quote = null, start = 0;
  for ( let i = 0; i < text.length; i++ ) {
    const c = text[i];
    if ( quote ) { if ( c === "\\" ) i++; else if ( c === quote ) quote = null; continue; }
    if ( (c === "\"") || (c === "'") ) quote = c;
    else if ( (c === "(") || (c === "[") ) depth++;
    else if ( (c === ")") || (c === "]") ) depth--;
    else if ( (c === ",") && !depth ) { out.push(text.slice(start, i)); start = i + 1; }
  }
  out.push(text.slice(start));
  return out.map(s => s.trim()).filter(Boolean);
}

/**
 * Raise one selector by an ID's weight without changing what it matches.
 * @param {string} sel
 * @returns {string}
 */
export function boostSelector(sel) {
  // :root and html have no ancestor to hang the boost on, so it goes on the element itself.
  const m = sel.match(/^(:root|html)(?=$|[\s.:#[>+~])/);
  if ( m ) return `${m[1]}${BOOST}${sel.slice(m[1].length)}`;
  return `${BOOST} ${sel}`;
}

/**
 * Boost every top-level style rule of a stylesheet, inside @media, @container and @supports too. Nested rules
 * (CSS nesting) take their parent's weight, so they need nothing.
 * @param {CSSRuleList} rules
 */
function boostRules(rules) {
  for ( const rule of rules ) {
    if ( rule instanceof CSSStyleRule ) {
      rule.selectorText = splitSelectors(rule.selectorText).map(boostSelector).join(", ");
    }
    else if ( (rule instanceof CSSGroupingRule) && !(rule instanceof CSSStyleRule) ) boostRules(rule.cssRules);
  }
}

/**
 * Fetch the sheet styles and build the boosted copy.
 * @returns {Promise<CSSStyleSheet|null>}
 */
async function build() {
  // getRoute drops a trailing slash, so build each file's URL in full.
  const url = f => new URL(foundry.utils.getRoute(`modules/${MODULE_ID}/styles/${f}`), window.location.href).href;
  const texts = await Promise.all(SHEET_STYLES.map(async f => {
    try {
      const response = await fetch(url(f));
      if ( response.ok ) return response.text();
      console.warn(`${MODULE_ID} | Couldn't load ${f} for the Carolingian UI sheet fixes (${response.status})`);
    } catch(err) {
      console.warn(`${MODULE_ID} | Couldn't load ${f} for the Carolingian UI sheet fixes`, err);
    }
    return "";
  }));
  // Relative url()s in the files resolve against the styles folder.
  const sheet = new CSSStyleSheet({ baseURL: url(SHEET_STYLES[0]) });
  sheet.replaceSync(texts.join("\n"));
  boostRules(sheet.cssRules);
  if ( !sheet.cssRules.length ) throw new Error("no sheet styles loaded");
  return sheet;
}

/** Add or remove the boosted copy to match Carolingian UI's sheet theming. */
async function sync() {
  const on = document.body.classList.contains(TRIGGER);
  const adopted = document.adoptedStyleSheets;
  if ( !on ) {
    if ( boosted && adopted.includes(boosted) ) document.adoptedStyleSheets = adopted.filter(s => s !== boosted);
    return;
  }
  if ( !boosted ) {
    building ??= build().catch(err => {
      console.warn(`${MODULE_ID} | Couldn't prepare the Carolingian UI sheet fixes`, err);
      return null;
    });
    boosted = await building;
    if ( !boosted ) return;
  }
  if ( document.body.classList.contains(TRIGGER) && !document.adoptedStyleSheets.includes(boosted) ) {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, boosted];
  }
}

/** Watch for Carolingian UI turning its sheet theming on or off. */
export function registerCrlngnCompat() {
  const start = () => {
    sync();
    new MutationObserver(() => sync()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  };
  if ( document.body ) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
}
