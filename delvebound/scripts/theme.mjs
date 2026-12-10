import { MODULE_ID } from "./constants.mjs";
import { actorStyle, applyStyleVars } from "./sheet-style.mjs";

export const THEMES = ["imperial", "daedric", "dwemer", "daggerfall", "morrowind", "oblivion", "skyrim"];
/** Themes drawn dark; the rest are parchment. */
export const DARK_THEMES = new Set(["daedric", "daggerfall", "morrowind", "skyrim"]);
const THEME_CLASSES = THEMES.map(t => `delve-theme-${t}`);
const FONT_CLASSES = THEMES.map(t => `delve-font-${t}`);

/**
 * The theme and font set to draw with. `style` is a character's own sheet style (see sheet-style.mjs): its
 * fields win over this computer's settings, and a character that picks a theme but no fonts gets that theme's fonts.
 */
export function currentTheme(style = {}) {
  const theme = style.theme ?? game.settings.get(MODULE_ID, "sheetTheme");
  const key = THEMES.includes(theme) ? theme : "imperial";
  const fonts = style.fonts ?? (style.theme ? style.theme : game.settings.get(MODULE_ID, "sheetFonts"));
  let textures = false;
  try { textures = game.settings.get(MODULE_ID, "textures"); } catch(err) {}
  if ( typeof style.textures === "boolean" ) textures = style.textures;
  return { key, fonts: THEMES.includes(fonts) ? fonts : key, dark: DARK_THEMES.has(key), textures };
}

/**
 * Give an element the theme's classes. `themed` with theme-dark/theme-light makes Foundry's and dnd5e's own
 * colours (which follow Foundry's theme classes) match the theme too.
 * @param {HTMLElement} el
 * @param {object} [style]  A character's own sheet style, for its sheet and its items' sheets.
 */
export function applyTheme(el, style = {}) {
  if ( !el?.classList ) return;
  const { key, fonts, dark, textures } = currentTheme(style);
  el.classList.remove(...THEME_CLASSES, ...FONT_CLASSES, "theme-light", "theme-dark");
  el.classList.add("delve-themed", `delve-theme-${key}`, `delve-font-${fonts}`, "themed", dark ? "theme-dark" : "theme-light");
  el.classList.toggle("delve-textures", textures);
  applyStyleVars(el, style);
}

/**
 * Item, spell and activity sheets take the theme too. Dialogs and chat cards are the Delvebound UI module's job.
 */
export function registerThemeHooks() {
  Hooks.on("renderApplicationV2", (app, element) => {
    if ( !game.settings.get(MODULE_ID, "themeApps") ) return;
    const el = app.element ?? element;
    const cl = el?.classList;
    if ( !cl?.contains("dnd5e2") || !cl.contains("sheet") || cl.contains("delve-sheet") ) return;
    // Other actor sheets (NPCs, vehicles, groups) keep dnd5e's look: the theme is built for the character sheet.
    if ( app.document instanceof Actor ) return;
    // An owned item's sheet wears its character's style.
    const actor = app.document?.actor ?? app.item?.actor ?? app.activity?.actor ?? null;
    applyTheme(el, actor?.type === "character" ? actorStyle(actor) : {});
  });
}
