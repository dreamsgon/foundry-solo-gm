/**
 * Dragon Age UI: a look for the whole of Foundry in the style of each Dragon Age game, in light and dark.
 * Works with the Dragon Age RPG system (id "dragonage"): it sets the system's colour tokens per game, turns on the
 * system's own interface skin, and adds each game's fonts, window shapes, textures and emblem.
 * Everything hangs off classes on <body>, so popouts and new windows follow with no re-render.
 */
import { registerMenus, menus } from "./menus.mjs";
import { registerMaps, maps } from "./maps.mjs";

const MODULE_ID = "dragonage-ui";
const SYSTEM_ID = "dragonage";
export const GAMES = ["origins", "da2", "inquisition", "veilguard"];
const MODES = ["foundry", "light", "dark"];
const GAME_CLASSES = GAMES.map(g => `daui-${g}`);
const PARTS = ["windows", "interface", "chat"];

const get = key => { try { return game.settings.get(MODULE_ID, key); } catch (err) { return undefined; } };

/** Put the module's classes on <body>. */
export function applyLook() {
  const body = document.body;
  if (!body) return;
  const gameKey = GAMES.includes(get("game")) ? get("game") : "origins";
  body.classList.remove(...GAME_CLASSES, ...PARTS.map(p => `daui-${p}`), "daui-colours", "daui-textures", "daui-emblem", "daui-nexus");
  body.classList.add("daui", `daui-${gameKey}`);
  for (const p of PARTS) if (get(p) !== false) body.classList.add(`daui-${p}`);
  if (get("colours") !== false) body.classList.add("daui-colours");
  if (get("textures") !== false) body.classList.add("daui-textures");
  if (get("emblem") !== false) body.classList.add("daui-emblem");
  if (get("nexus") !== false) body.classList.add("daui-nexus");
  // The system's own interface skin maps Foundry's colours to its tokens: keep it on while ours is.
  // Off, it goes back to whatever the system's own "Dragon Age interface" setting says.
  let systemSkin = false;
  try { systemSkin = !!game.settings.get(SYSTEM_ID, "styleInterface"); } catch (err) { /* not registered */ }
  body.classList.toggle("da-ui", get("interface") !== false || systemSkin);
}

/** Light or dark: hand the choice to the system's "Color mode" setting, which sets Foundry's scheme. */
export async function applyMode(mode = get("mode")) {
  if (!MODES.includes(mode)) return;
  const sys = game.settings.settings.get(`${SYSTEM_ID}.colorMode`);
  if (sys) {
    if (game.settings.get(SYSTEM_ID, "colorMode") !== mode) await game.settings.set(SYSTEM_ID, "colorMode", mode);
    return;
  }
  if (mode === "foundry") return;
  document.body.classList.remove("theme-light", "theme-dark");
  document.body.classList.add(`theme-${mode}`);
}

/** Pick a game and mode in one go (for macros): setLook("da2", "dark"). */
export async function setLook(gameKey, mode) {
  if (GAMES.includes(gameKey)) await game.settings.set(MODULE_ID, "game", gameKey);
  if (MODES.includes(mode)) await game.settings.set(MODULE_ID, "mode", mode);
}

function themePause(el) {
  if (get("interface") === false) return;
  const img = el.querySelector(":scope > img");
  if (!img) return;
  const emblem = document.createElement("div");
  emblem.className = "daui-pause-emblem";
  img.replaceWith(emblem);
}

Hooks.once("init", () => {
  if (game.system.id !== SYSTEM_ID) return;
  const reg = (key, data) => game.settings.register(MODULE_ID, key, {
    name: `DAUI.Settings.${key}.name`, hint: `DAUI.Settings.${key}.hint`, scope: "client", config: true, ...data });
  reg("game", { type: String, default: "origins", onChange: applyLook,
    choices: Object.fromEntries(GAMES.map(g => [g, `DAUI.Game.${g}`])) });
  reg("mode", { type: String, default: "foundry", onChange: m => applyMode(m),
    choices: Object.fromEntries(MODES.map(m => [m, `DAUI.Mode.${m}`])) });
  reg("colours", { type: Boolean, default: true, onChange: applyLook });
  reg("textures", { type: Boolean, default: true, onChange: applyLook });
  reg("emblem", { type: Boolean, default: true, onChange: applyLook });
  reg("windows", { type: Boolean, default: true, onChange: applyLook });
  reg("interface", { type: Boolean, default: true, onChange: applyLook });
  reg("chat", { type: Boolean, default: true, onChange: applyLook });
  reg("nexus", { type: Boolean, default: true, onChange: applyLook });
  applyLook();

  Hooks.on("renderApplicationV2", (app, element) => {
    const el = app.element ?? element;
    if (el?.id === "pause") themePause(el);
  });
  // The system's own "Dragon Age interface" setting would take .da-ui off: put it back while ours is on.
  Hooks.on("clientSettingChanged", key => { if (key === `${SYSTEM_ID}.styleInterface`) applyLook(); });

  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { GAMES, setLook, applyLook, menus, maps };
  registerMenus();
  registerMaps();
});

Hooks.once("ready", async () => {
  if (game.system.id !== SYSTEM_ID) return;
  applyLook();
  if (get("mode") !== "foundry") await applyMode();
});
