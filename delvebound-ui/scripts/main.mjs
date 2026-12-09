/**
 * Delvebound UI: the Delvebound themes for Foundry's interface (controls, players, scene navigation, hotbar,
 * sidebar, chat, menus, tooltips, notifications, core windows), dnd5e's dialogs (cast, roll, rest and the rest)
 * and chat cards.
 * When the Delvebound sheet module (delvebound-dnd5e) is on, this follows its "Sheet theme" and "Sheet fonts"
 * settings and hides its own; alone, it has its own.
 */
import { applyEmblem, loadArtPack } from "./art.mjs";

const MODULE_ID = "delvebound-ui";
const SHEETS_ID = "delvebound-dnd5e";
const THEMES = ["imperial", "daedric", "dwemer", "daggerfall", "morrowind", "oblivion", "skyrim"];
const DARK_THEMES = new Set(["daedric", "daggerfall", "morrowind", "skyrim"]);
const THEME_CLASSES = THEMES.map(t => `delve-theme-${t}`);
const FONT_CLASSES = THEMES.map(t => `delve-font-${t}`);

const sheetsActive = () => !!game.modules.get(SHEETS_ID)?.active;

function currentTheme() {
  const [mod, themeKey, fontsKey] = sheetsActive() ? [SHEETS_ID, "sheetTheme", "sheetFonts"] : [MODULE_ID, "theme", "fonts"];
  let theme, fonts;
  try {
    theme = game.settings.get(mod, themeKey);
    fonts = game.settings.get(mod, fontsKey);
  } catch(err) {
    theme = game.settings.get(MODULE_ID, "theme");
    fonts = game.settings.get(MODULE_ID, "fonts");
  }
  const key = THEMES.includes(theme) ? theme : "imperial";
  let textures = false;
  try { textures = game.settings.get(sheetsActive() ? SHEETS_ID : MODULE_ID, "textures"); } catch(err) {}
  return { key, fonts: THEMES.includes(fonts) ? fonts : key, dark: DARK_THEMES.has(key), textures };
}

function applyTheme(el) {
  if ( !el?.classList ) return;
  const { key, fonts, dark, textures } = currentTheme();
  el.classList.remove(...THEME_CLASSES, ...FONT_CLASSES, "theme-light", "theme-dark");
  el.classList.add("delve-themed", `delve-theme-${key}`, `delve-font-${fonts}`, "themed", dark ? "theme-dark" : "theme-light");
  el.classList.toggle("delve-textures", textures);
}

/** <body> gets the palette (for tooltips, context menus, notifications); #interface gets the full theme. */
function applyInterface() {
  const body = document.body;
  body.classList.remove("delve-ui", "delve-emblem-mono", "delve-textures", ...THEME_CLASSES, ...FONT_CLASSES);
  body.style.removeProperty("--delve-emblem");
  if ( !game.settings.get(MODULE_ID, "interface") ) return;
  const { key, fonts, textures } = currentTheme();
  body.classList.add("delve-ui", `delve-theme-${key}`, `delve-font-${fonts}`);
  body.classList.toggle("delve-textures", textures);
  applyEmblem(MODULE_ID, body, key);
  applyTheme(document.getElementById("interface"));
}

/** The theme's emblem stands in for Foundry's spinning pause icon. */
function themePause(el) {
  if ( !game.settings.get(MODULE_ID, "interface") ) return;
  const img = el.querySelector(":scope > img");
  if ( !img ) return;
  const emblem = document.createElement("div");
  emblem.className = "delve-pause-emblem";
  img.replaceWith(emblem);
}

function refresh() {
  applyInterface();
  for ( const app of foundry.applications.instances?.values() ?? [] ) {
    if ( app.element?.classList?.contains("delve-themed") ) app.render();
  }
  document.querySelectorAll(".chat-message.delve-themed, .message.delve-themed").forEach(applyTheme);
}

Hooks.once("init", () => {
  if ( game.system.id !== "dnd5e" ) return;
  loadArtPack();
  // Alone, the theme and fonts are picked here; with the sheet module, its settings rule and these stay hidden.
  const own = !sheetsActive();
  game.settings.register(MODULE_ID, "theme", {
    name: "DELVEUI.Settings.Theme.Name", hint: "DELVEUI.Settings.Theme.Hint",
    scope: "client", config: own, type: String, default: "imperial", onChange: refresh,
    choices: Object.fromEntries(THEMES.map(k => [k, `DELVEUI.Theme.${k}`]))
  });
  game.settings.register(MODULE_ID, "fonts", {
    name: "DELVEUI.Settings.Fonts.Name", hint: "DELVEUI.Settings.Fonts.Hint",
    scope: "client", config: own, type: String, default: "theme", onChange: refresh,
    choices: { theme: "DELVEUI.Fonts.theme", ...Object.fromEntries(THEMES.map(k => [k, `DELVEUI.Fonts.${k}`])) }
  });
  game.settings.register(MODULE_ID, "textures", {
    name: "DELVEUI.Settings.Textures.Name", hint: "DELVEUI.Settings.Textures.Hint",
    scope: "client", config: false, type: Boolean, default: false, onChange: refresh
  });
  game.settings.register(MODULE_ID, "interface", {
    name: "DELVEUI.Settings.Interface.Name", hint: "DELVEUI.Settings.Interface.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(MODULE_ID, "dialogs", {
    name: "DELVEUI.Settings.Dialogs.Name", hint: "DELVEUI.Settings.Dialogs.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(MODULE_ID, "chat", {
    name: "DELVEUI.Settings.Chat.Name", hint: "DELVEUI.Settings.Chat.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });

  // dnd5e's windows (cast, roll, rest, award, trait pickers...) follow "Theme dialogs"; Foundry's (sidebar tabs and
  // popouts, hotbar, players, settings, core dialogs, and the scene, playlist, cards, folder, journal and other core
  // document sheets) follow "Theme the interface". dnd5e's own sheets are the sheet module's business (the character
  // sheet, item, spell, effect and table sheets); other dnd5e actor sheets keep dnd5e's look.
  Hooks.on("renderApplicationV2", (app, element) => {
    const el = app.element ?? element;
    const cl = el?.classList;
    if ( !cl || cl.contains("delve-sheet") ) return;
    if ( el.id === "pause" ) themePause(el);
    const dnd5e = cl.contains("dnd5e2");
    if ( dnd5e && cl.contains("sheet") ) return;
    if ( cl.contains("sheet") && (app.document instanceof Actor || app.document instanceof Item) ) return;
    if ( game.settings.get(MODULE_ID, dnd5e ? "dialogs" : "interface") ) applyTheme(el);
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if ( game.settings.get(MODULE_ID, "chat") ) applyTheme(html);
  });
});

Hooks.once("ready", async () => {
  if ( game.system.id !== "dnd5e" ) return;
  await loadArtPack();
  applyInterface();
  // The sheet module's theme settings re-render its own windows; follow them here too.
  // (Client settings report changes through "clientSettingChanged".)
  if ( sheetsActive() ) Hooks.on("clientSettingChanged", key => {
    if ( [`${SHEETS_ID}.sheetTheme`, `${SHEETS_ID}.sheetFonts`, `${SHEETS_ID}.textures`].includes(key) ) refresh();
  });
});
