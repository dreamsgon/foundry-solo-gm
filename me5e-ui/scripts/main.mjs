/**
 * Mass Effect 5e UI: the ME5e holo look for Foundry's interface (controls, players, scene navigation, hotbar,
 * sidebar, chat, menus, tooltips, notifications, pause, core windows), dnd5e's dialogs (cast, roll, rest and the
 * rest) and chat cards.
 * When the ME5e sheet module (me5e-dnd5e) is on, the theme can follow its "Mass Effect sheet theme", the fonts can
 * follow its Mission Computer, and chat cards can take each speaker's own Sheet Colors.
 */

const MODULE_ID = "me5e-ui";
const SHEETS_ID = "me5e-dnd5e";
const THEMES = ["default", "paragon", "renegade", "asari", "krogan", "turian", "salarian", "quarian", "geth", "cerberus", "amalgamate", "omega"];
const FONTS = ["orbitron", "condensed", "mission"];
const THEME_CLASSES = THEMES.map(t => `me5ui-theme-${t}`);
const FONT_CLASSES = FONTS.map(f => `me5ui-font-${f}`);
const HEX = /^#[0-9a-f]{6}$/i;

const sheetsActive = () => !!game.modules.get(SHEETS_ID)?.active;
const setting = key => { try { return game.settings.get(MODULE_ID, key); } catch(err) { return undefined; } };

function currentTheme() {
  let key = setting("theme") ?? "sheet";
  if ( key === "sheet" ) {
    // The player's own ME5e sheet theme (a built-in one; Alliance is "default" here), else the old device setting.
    const own = sheetsActive() ? game.user?.getFlag?.(SHEETS_ID, "sheetTheme")?.active : null;
    if ( own ) key = own === "alliance" ? "default" : own;
    else {
      try { key = sheetsActive() ? game.settings.get(SHEETS_ID, "sheetTheme") : "default"; } catch(err) { key = "default"; }
    }
  }
  let fonts = setting("fonts") ?? "orbitron";
  if ( (fonts === "mission") && !sheetsActive() ) fonts = "orbitron";
  return { key: THEMES.includes(key) ? key : "default", fonts: FONTS.includes(fonts) ? fonts : "orbitron" };
}

function applyTheme(el) {
  if ( !el?.classList ) return;
  const { key, fonts } = currentTheme();
  el.classList.remove(...THEME_CLASSES, ...FONT_CLASSES, "theme-light");
  el.classList.add("me5ui-themed", `me5ui-theme-${key}`, `me5ui-font-${fonts}`, "themed", "theme-dark");
}

/** The Mission Computer's chosen fonts (ME5e sheet module), for the "Match the Mission Computer" font choice. */
function missionFonts(body) {
  body.style.removeProperty("--mui-mc-display");
  body.style.removeProperty("--mui-mc-body");
  if ( !sheetsActive() ) return;
  let cfg;
  try { cfg = game.settings.get(SHEETS_ID, "mcConfig"); } catch(err) { return; }
  const quote = s => `"${String(s).replace(/["\\]/g, "")}"`;
  if ( cfg?.fonts?.display ) body.style.setProperty("--mui-mc-display", quote(cfg.fonts.display));
  if ( cfg?.fonts?.body ) body.style.setProperty("--mui-mc-body", quote(cfg.fonts.body));
}

/** <body> gets the palette (for tooltips, context menus, notifications, pause); #interface gets the full theme. */
function applyInterface() {
  const body = document.body;
  body.classList.remove("me5ui", ...THEME_CLASSES, ...FONT_CLASSES);
  missionFonts(body);
  if ( !setting("interface") ) return;
  const { key, fonts } = currentTheme();
  body.classList.add("me5ui", `me5ui-theme-${key}`, `me5ui-font-${fonts}`);
  applyTheme(document.getElementById("interface"));
}

/** A holo targeting ring stands in for Foundry's spinning pause icon. */
function themePause(el) {
  if ( !setting("interface") ) return;
  const img = el.querySelector(":scope > img");
  if ( !img ) return;
  const ring = document.createElement("div");
  ring.className = "me5ui-pause-ring";
  ring.innerHTML = '<span class="r1"></span><span class="r2"></span><span class="r3"></span><span class="r4"></span>';
  img.replaceWith(ring);
}

/* -------------------------------------------- */
/*  Speaker colours                             */
/* -------------------------------------------- */

const COLOR_PROPS = { primary: "--mui-primary", secondary: "--mui-secondary", green: "--mui-green", background: "--mui-background" };

/** The speaker's own ME5e Sheet Colors on its chat card (when that's on and the actor has some). */
function paintSpeaker(message, el) {
  for ( const p of Object.values(COLOR_PROPS) ) el.style.removeProperty(p);
  el.classList.remove("me5ui-colors");
  if ( !setting("actorColors") || !sheetsActive() ) return;
  let show = true;
  try { show = game.settings.get(SHEETS_ID, "showSheetColors"); } catch(err) { /* not registered */ }
  if ( !show ) return;
  const actor = message.speakerActor ?? game.actors?.get(message.speaker?.actor);
  const c = actor?.getFlag?.(SHEETS_ID, "sheetColors");
  if ( !c ) return;
  let any = false;
  for ( const [k, p] of Object.entries(COLOR_PROPS) ) {
    if ( HEX.test(c[k] ?? "") ) { el.style.setProperty(p, c[k]); any = true; }
  }
  el.classList.toggle("me5ui-colors", any);
}

function themeMessage(message, el) {
  if ( !el ) return;
  applyTheme(el);
  paintSpeaker(message, el);
}

/* -------------------------------------------- */

function refresh() {
  applyInterface();
  for ( const app of foundry.applications.instances?.values() ?? [] ) {
    if ( app.element?.classList?.contains("me5ui-themed") ) applyTheme(app.element);
  }
  if ( !setting("chat") ) return;
  document.querySelectorAll(".chat-message.me5ui-themed, .message.me5ui-themed").forEach(el => {
    const message = game.messages?.get(el.dataset.messageId);
    if ( message ) themeMessage(message, el);
    else applyTheme(el);
  });
}

Hooks.once("init", () => {
  if ( game.system.id !== "dnd5e" ) return;
  const withSheets = sheetsActive();
  const themeChoices = {
    ...(withSheets ? { sheet: "ME5EUI.Theme.sheet" } : {}),
    ...Object.fromEntries(THEMES.map(k => [k, `ME5EUI.Theme.${k}`]))
  };
  game.settings.register(MODULE_ID, "theme", {
    name: "ME5EUI.Settings.Theme.Name", hint: "ME5EUI.Settings.Theme.Hint",
    scope: "client", config: true, type: String, default: withSheets ? "sheet" : "default", onChange: refresh,
    choices: themeChoices
  });
  game.settings.register(MODULE_ID, "fonts", {
    name: "ME5EUI.Settings.Fonts.Name", hint: "ME5EUI.Settings.Fonts.Hint",
    scope: "client", config: true, type: String, default: "orbitron", onChange: refresh,
    choices: {
      orbitron: "ME5EUI.Fonts.orbitron",
      condensed: "ME5EUI.Fonts.condensed",
      ...(withSheets ? { mission: "ME5EUI.Fonts.mission" } : {})
    }
  });
  game.settings.register(MODULE_ID, "actorColors", {
    name: "ME5EUI.Settings.ActorColors.Name", hint: "ME5EUI.Settings.ActorColors.Hint",
    scope: "client", config: withSheets, type: Boolean, default: true, onChange: refresh
  });
  game.settings.register(MODULE_ID, "interface", {
    name: "ME5EUI.Settings.Interface.Name", hint: "ME5EUI.Settings.Interface.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(MODULE_ID, "dialogs", {
    name: "ME5EUI.Settings.Dialogs.Name", hint: "ME5EUI.Settings.Dialogs.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(MODULE_ID, "chat", {
    name: "ME5EUI.Settings.Chat.Name", hint: "ME5EUI.Settings.Chat.Hint",
    scope: "client", config: true, type: Boolean, default: true, requiresReload: true
  });

  // Every window that isn't an actor or item sheet. dnd5e's (cast, roll, rest, award, trait
  // pickers...) follow "Theme dialogs"; Foundry's (sidebar tabs and popouts, hotbar, players, settings, core
  // dialogs...) follow "Theme the interface".
  Hooks.on("renderApplicationV2", (app, element) => {
    const el = app.element ?? element;
    const cl = el?.classList;
    if ( !cl ) return;
    // Actor and item sheets keep their own look (the ME5e module themes actor sheets). Every other document
    // window (scene, journal, playlist, folder, roll table, card, effect configs...) is themed.
    if ( cl.contains("me5e-sheet") || (cl.contains("sheet") && (cl.contains("actor") || cl.contains("item"))) ) return;
    // The ME5e Mission Computer and its pages draw their own full-screen look.
    if ( [...cl].some(c => c.startsWith("me5e-mc") || c === "me5e-mission-computer") ) return;
    if ( el.id === "pause" ) themePause(el);
    const key = cl.contains("dnd5e2") ? "dialogs" : "interface";
    if ( setting(key) ) applyTheme(el);
  });
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if ( setting("chat") ) themeMessage(message, html);
  });
});

Hooks.once("ready", () => {
  if ( game.system.id !== "dnd5e" ) return;
  applyInterface();
  // Follow the ME5e module's sheet theme and Mission Computer fonts when they change.
  if ( sheetsActive() ) {
    const keys = [`${SHEETS_ID}.sheetTheme`, `${SHEETS_ID}.mcConfig`, `${SHEETS_ID}.showSheetColors`];
    Hooks.on("clientSettingChanged", key => { if ( keys.includes(key) ) refresh(); });
    Hooks.on("updateSetting", s => { if ( keys.includes(s?.key) ) refresh(); });
    // The player picked another sheet theme (stored on their User).
    Hooks.on("updateUser", (user, changes) => {
      if ( (user === game.user) && foundry.utils.hasProperty(changes, `flags.${SHEETS_ID}.sheetTheme`) ) refresh();
    });
    // A character's Sheet Colors changed: repaint that speaker's chat cards.
    Hooks.on("updateActor", (actor, changes) => {
      if ( !foundry.utils.hasProperty(changes, `flags.${SHEETS_ID}`) && !("flags" in changes && `-=${SHEETS_ID}` in (changes.flags ?? {})) ) return;
      if ( !setting("chat") ) return;
      for ( const message of game.messages ?? [] ) {
        if ( message.speaker?.actor !== actor.id ) continue;
        document.querySelectorAll(`.message[data-message-id="${message.id}"]`).forEach(el => themeMessage(message, el));
      }
    });
  }
});
