import { MODULE_ID } from "./constants.mjs";

export const THEMES = ["imperial", "daedric", "dwemer", "daggerfall", "morrowind", "oblivion", "skyrim"];
/** Themes drawn dark; the rest are parchment. */
export const DARK_THEMES = new Set(["daedric", "daggerfall", "morrowind", "skyrim"]);
const THEME_CLASSES = THEMES.map(t => `delve-theme-${t}`);
const FONT_CLASSES = THEMES.map(t => `delve-font-${t}`);

/** The theme and font set this computer uses. */
export function currentTheme() {
  const theme = game.settings.get(MODULE_ID, "sheetTheme");
  const key = THEMES.includes(theme) ? theme : "imperial";
  const fonts = game.settings.get(MODULE_ID, "sheetFonts");
  let textures = false;
  try { textures = game.settings.get(MODULE_ID, "textures"); } catch(err) {}
  return { key, fonts: THEMES.includes(fonts) ? fonts : key, dark: DARK_THEMES.has(key), textures };
}

/**
 * Give an element the theme's classes. `themed` with theme-dark/theme-light makes Foundry's and dnd5e's own
 * colours (which follow Foundry's theme classes) match the theme too.
 * @param {HTMLElement} el
 */
export function applyTheme(el) {
  if ( !el?.classList ) return;
  const { key, fonts, dark, textures } = currentTheme();
  el.classList.remove(...THEME_CLASSES, ...FONT_CLASSES, "theme-light", "theme-dark");
  el.classList.add("delve-themed", `delve-theme-${key}`, `delve-font-${fonts}`, "themed", dark ? "theme-dark" : "theme-light");
  el.classList.toggle("delve-textures", textures);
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
    applyTheme(el);
  });
}
