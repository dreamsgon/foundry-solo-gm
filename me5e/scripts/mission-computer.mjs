import { MODULE_ID } from "./constants.mjs";
import { getMcConfig, registerMcConfigSettings } from "./mc-config.mjs";
import { registerGalaxySettings } from "./mc-galaxy.mjs";

const { DialogV2 } = foundry.applications.api;

const PACKS = {
  codex: ["codex", "homebrew-codex"],
  rules: ["rules"],
  ship: ["starship-ops"],
  weapons: ["weapons"],
  vehicles: ["vehicles"]
};

/** Number of rotating tips, keyed ME5E.MissionComputer.Tips.<n>. */
const TIP_COUNT = 10;

/**
 * Button outlines on the 1600x900 stage, for the left column top to bottom (the right column mirrors them).
 * Each is [polygon points, inner padding for the label]. The hub circle covers the inner ends of the middle rows.
 */
export const SHAPES = [
  [[[505, 300], [797, 300], [797, 348], [470, 348]], 24],
  [[[362, 358], [797, 358], [797, 408], [350, 408], [350, 370]], 120],
  [[[342, 418], [800, 418], [800, 482], [342, 482], [330, 470], [330, 430]], 150],
  [[[350, 492], [797, 492], [797, 542], [362, 542], [350, 530]], 120],
  [[[470, 552], [797, 552], [797, 600], [505, 600]], 24]
];
export const LOWER_SHAPES = [
  [[620, 650], [980, 650], [960, 684], [640, 684]],
  [[640, 694], [960, 694], [980, 728], [620, 728]]
];
export const BACK_SHAPE = [[1262, 810], [1334, 810], [1318, 846], [1246, 846]];

export const LEFT = ["codex", "journal", "squad", "map", "equipment"];
export const RIGHT = ["resume", "rules", "ship", "options", "logout"];
export const LOWER = ["mod", "photo"];

const label = key => game.i18n.localize(`ME5E.MissionComputer.${key}`);
const closeSidebarLessSafe = fn => { try { return fn(); } catch(err) { console.warn(`${MODULE_ID} | Mission Computer`, err); } };

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

function userCharacter() {
  return game.user?.character ?? null;
}

function openPack(ids) {
  const packs = ids.map(id => game.packs?.get(`${MODULE_ID}.${id}`)).filter(Boolean);
  if ( !packs.length ) return ui.notifications?.warn(label("Missing"));
  if ( packs.length === 1 ) return packs[0].render({ force: true });
  return DialogV2.wait({
    window: { title: label("Codex") },
    content: `<p>${label("CodexChoice")}</p>`,
    buttons: packs.map((pack, i) => ({
      action: pack.collection, label: pack.title, default: i === 0,
      callback: () => pack.render({ force: true })
    })),
    rejectClose: false
  });
}

function showSidebarTab(tab, directory) {
  const sidebar = ui.sidebar;
  try {
    if ( typeof sidebar?.changeTab === "function" ) {
      sidebar.changeTab(tab, "primary");
      sidebar.expand?.();
      return;
    }
    if ( typeof sidebar?.activateTab === "function" ) return sidebar.activateTab(tab);
  } catch(err) { console.warn(`${MODULE_ID} | sidebar tab`, err); }
  directory?.render?.({ force: true });
}

function openSheet(actor, tab) {
  const sheet = actor?.sheet;
  if ( !sheet ) return false;
  sheet.render({ force: true });
  if ( tab ) {
    // Switch after the first render has built the tabs.
    setTimeout(() => closeSidebarLessSafe(() => {
      if ( sheet.tabGroups?.primary !== undefined ) sheet.changeTab?.(tab, "primary", { force: true });
    }), 150);
  }
  return true;
}

function panToOwnToken() {
  const actor = userCharacter();
  const token = canvas?.tokens?.placeables?.find(t => t.actor?.id === actor?.id)
    ?? canvas?.tokens?.controlled?.[0];
  if ( !token ) return false;
  canvas.animatePan?.({ x: token.center.x, y: token.center.y, duration: 600 });
  return true;
}

function openSettings(focusModule=false) {
  let app;
  const SettingsConfig = foundry.applications?.settings?.SettingsConfig;
  if ( SettingsConfig ) app = new SettingsConfig();
  else app = game.settings?.sheet;
  if ( !app ) return ui.notifications?.warn(label("Missing"));
  const rendered = app.render({ force: true });
  if ( focusModule ) {
    Promise.resolve(rendered).then(() => closeSidebarLessSafe(() => {
      app.changeTab?.("modules", "categories", { force: true });
      const section = app.element?.querySelector?.(`[data-category="${MODULE_ID}"], [data-tab="${MODULE_ID}"], #${CSS.escape(`category-${MODULE_ID}`)}`);
      section?.scrollIntoView?.({ block: "start" });
    }));
  }
}

function togglePhotoMode(force) {
  const on = force ?? !document.body.classList.contains("me5e-photo-mode");
  document.body.classList.toggle("hide-ui", on);
  document.body.classList.toggle("me5e-photo-mode", on);
  if ( on ) ui.notifications?.info(game.i18n.format("ME5E.MissionComputer.PhotoToast", { key: keybindingLabel() }), { console: false });
}

function keybindingLabel() {
  try {
    const binding = game.keybindings.get(MODULE_ID, "open")?.[0];
    if ( !binding ) return "Shift+M";
    const mods = (binding.modifiers ?? []).map(m => m === "Shift" ? "Shift" : m);
    const key = binding.key.replace(/^Key/, "").replace(/^Digit/, "");
    return [...mods, key].join("+");
  } catch(err) { return "Shift+M"; }
}

/** The tips the menu rotates through. */
export function tipsFor(cfg = getMcConfig()) {
  const builtin = Array.from({ length: TIP_COUNT }, (_, i) => label(`Tips.${i + 1}`));
  const custom = String(cfg.tips ?? "").split(/\r?\n/).map(t => t.trim()).filter(Boolean);
  if ( cfg.tipsMode === "custom" && custom.length ) return custom;
  if ( cfg.tipsMode === "builtin" ) return builtin;
  return [...custom, ...builtin];
}

/** The greeting under the menu's title, for this user. */
export function greetingFor(cfg = getMcConfig()) {
  const actor = userCharacter();
  const fill = (text, name) => String(text).replaceAll("{name}", name);
  if ( game.user?.isGM ) return cfg.greetingGM || label("GreetingGM");
  if ( actor ) return cfg.greeting ? fill(cfg.greeting, actor.name) : game.i18n.format("ME5E.MissionComputer.Greeting", { name: actor.name });
  return label("GreetingGuest");
}

const PAGES = ["character", "ship", "galaxy"];

/**
 * Go to a part of the Mission Computer: "menu", "character", "ship" or "galaxy". Each part is a scene of its own.
 * If the world doesn't have that scene yet, the GM gets it built; a player is told the GM hasn't set it up.
 * @param {string} page
 */
export async function goToPage(page) {
  let scene = sceneFor(page);
  if ( !scene && game.user.isGM ) {
    const build = game.modules.get(MODULE_ID)?.api?.buildMissionComputerScenes;
    [scene] = (await build?.({ pages: [page] })) ?? [];
  }
  if ( !scene ) return ui.notifications?.info(game.i18n.format("ME5E.MCScene.NoScene", { name: pageName(page) }));
  if ( scene !== canvas?.scene ) return closeSidebarLessSafe(() => scene.view());
}

function pageName(page) {
  const key = { menu: "Title", character: "Squad", ship: "Ship" }[page];
  return key ? label(key) : game.i18n.localize("ME5E.Galaxy.Title");
}

/** Leave the Mission Computer for the active play scene. */
export function resume() {
  const target = playScene();
  if ( target ) return closeSidebarLessSafe(() => target.view());
  ui.notifications?.info(label("NoPlayScene"));
}

/**
 * Run a Mission Computer action, from a clickable tile or drawing. Windows open on top of the scene.
 * @param {string} action
 * @param {object} [options]
 * @param {string} [options.uuid]  The document for "document".
 */
export function runMcAction(action, { uuid = "" } = {}) {
  const run = fn => closeSidebarLessSafe(fn);
  if ( PAGES.includes(action) || (action === "menu") ) return goToPage(action);
  switch ( action ) {
    case "resume": return resume();
    case "codex": return run(() => openPack(PACKS.codex));
    case "journal": return run(() => showSidebarTab("journal", game.journal?.directory));
    case "rules": return run(() => openPack(PACKS.rules));
    case "starshipOps": return run(() => openPack(PACKS.ship));
    case "equipment": return run(() => openEquipment());
    case "scenes": return run(() => openMap());
    case "options": return run(() => openSettings(false));
    case "modSettings": return run(() => openSettings(true));
    case "photo": return run(() => togglePhotoMode(true));
    case "logout": return logout();
    case "document": return openDocument(uuid);
  }
}

async function openDocument(uuid) {
  if ( !uuid ) return ui.notifications?.warn(label("NoDocument"));
  const pack = game.packs?.get(uuid.replace(/^Compendium\./, ""));
  if ( pack ) return pack.render({ force: true });
  let doc = null;
  try { doc = await fromUuid(uuid); } catch(err) { doc = null; }
  if ( !doc ) return ui.notifications?.warn(label("NoDocument"));
  switch ( doc.documentName ) {
    case "Macro": return doc.execute();
    case "Scene": return doc.view();
    case "JournalEntryPage": return doc.parent?.sheet?.render(true, { pageId: doc.id });
    case "RollTable": return doc.draw();
    case "Playlist": return doc.playing ? doc.stopAll() : doc.playAll();
    case "PlaylistSound": return doc.playing ? doc.parent?.stopSound(doc) : doc.parent?.playSound(doc);
    default: return doc.sheet?.render(true);
  }
}

function openEquipment() {
  const actor = userCharacter();
  if ( actor && actor.type === "character" && openSheet(actor, "inventory") ) return;
  openPack(PACKS.weapons);
}

function openMap() {
  if ( game.user.isGM ) return showSidebarTab("scenes", game.scenes?.directory);
  panToOwnToken();
}

async function logout() {
  let ok = false;
  try {
    ok = await DialogV2.confirm({
      window: { title: label("LogOut") },
      content: `<p>${label("LogOutConfirm")}</p>`,
      rejectClose: false
    });
  } catch(err) { ok = false; }
  if ( ok ) game.logOut?.();
}

/* -------------------------------------------- */
/*  Scenes                                      */
/* -------------------------------------------- */

const SCENE_PAGES = ["menu", "character", "ship", "galaxy"];

/** Which part of the Mission Computer a scene is: "menu", "character", "ship", "galaxy", or null. */
export function sceneMode(scene) {
  const flag = scene?.getFlag?.(MODULE_ID, "missionComputer");
  if ( flag === true ) return "menu";
  return SCENE_PAGES.includes(flag) ? flag : null;
}

/** Is this a Mission Computer scene (any part)? */
export function isLandingScene(scene) {
  return !!sceneMode(scene);
}

/** Is this a Mission Computer scene with its art, buttons and text on the canvas? */
export function isCanvasScene(scene) {
  return !!sceneMode(scene) && !!scene.getFlag?.(MODULE_ID, "mcCanvas");
}

const canView = scene => game.user.isGM || scene.active || scene.testUserPermission?.(game.user, "LIMITED");

/** The scene for a part of the Mission Computer, if the world has one this user can open. */
export function sceneFor(page) {
  const scenes = game.scenes?.filter(s => isCanvasScene(s) && (sceneMode(s) === page) && canView(s)) ?? [];
  return scenes.sort((a, b) => (b.active - a.active) || ((a.navOrder ?? 0) - (b.navOrder ?? 0)) || (a.sort - b.sort))[0] ?? null;
}

/** Where "Resume" goes: the active scene if it's a play scene, else the first play scene in the navigation bar. */
export function playScene() {
  const active = game.scenes?.active;
  if ( active && !isLandingScene(active) && active !== canvas?.scene ) return active;
  return game.scenes?.find(s => s.navigation && !isLandingScene(s) && canView(s) && s !== canvas?.scene) ?? null;
}

/** Shift+M and the Esc menu: to the Mission Computer scene, or from it back to play. */
export function goToMissionComputer() {
  if ( document.body.classList.contains("me5e-photo-mode") ) return togglePhotoMode(false);
  if ( isLandingScene(canvas?.scene) ) return resume();
  return goToPage("menu");
}

/** Older name, kept for macros: every part is a scene now. */
export function openMissionComputer(page = "menu") {
  return goToPage(page);
}

export function registerMissionComputer() {
  registerMcConfigSettings();
  registerGalaxySettings();
  // Bundled fonts (SIL OFL), also offered to Foundry's text tools and editors.
  const fontPath = `modules/${MODULE_ID}/fonts`;
  CONFIG.fontDefinitions ??= {};
  CONFIG.fontDefinitions.Orbitron ??= { editor: true, fonts: [{ urls: [`${fontPath}/Orbitron-latin.woff2`], weight: "400 900" }] };
  CONFIG.fontDefinitions.Archivo ??= { editor: true, fonts: [{ urls: [`${fontPath}/Archivo-latin.woff2`], weight: "400 700" }] };

  game.settings.register(MODULE_ID, "landOnMissionComputer", {
    name: "ME5E.Settings.LandOnMissionComputer.Name",
    hint: "ME5E.Settings.LandOnMissionComputer.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.keybindings.register(MODULE_ID, "open", {
    name: "ME5E.MissionComputer.Keybinding",
    hint: "ME5E.MissionComputer.KeybindingHint",
    editable: [{ key: "KeyM", modifiers: ["Shift"] }],
    onDown: () => { goToMissionComputer(); return true; },
    restricted: false,
    precedence: CONST.KEYBINDING_PRECEDENCE?.NORMAL
  });

  Hooks.once("ready", () => {
    const module = game.modules.get(MODULE_ID);
    if ( module ) module.api = Object.assign(module.api ?? {}, { openMissionComputer, goToMissionComputer, goToPage, isLandingScene, sceneMode, sceneFor, runMcAction });
    if ( isLandingScene(canvas?.scene) || !game.settings.get(MODULE_ID, "landOnMissionComputer") ) return;
    // The GM's client first brings the scenes up to date (see mc-scenes.mjs), then lands.
    if ( game.user === game.users.activeGM ) return;
    // Everyone starts on the Mission Computer's scene, like a game's main menu. Resume takes them on to play.
    sceneFor("menu")?.view();
  });

  // Players must be able to open Mission Computer scenes to move between them.
  const letPlayersView = (scene, changes) => {
    const mode = foundry.utils.getProperty(changes, `flags.${MODULE_ID}.missionComputer`);
    if ( !mode ) return;
    const level = foundry.utils.getProperty(changes, "ownership.default") ?? scene.ownership?.default ?? 0;
    if ( level < CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER ) foundry.utils.setProperty(changes, "ownership.default", CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER);
  };
  Hooks.on("preCreateScene", (scene, data) => {
    const changes = foundry.utils.deepClone(data);
    letPlayersView(scene, changes);
    if ( changes.ownership?.default !== data.ownership?.default ) scene.updateSource({ "ownership.default": changes.ownership.default });
  });
  Hooks.on("preUpdateScene", (scene, changes) => letPlayersView(scene, changes));

  // A choice in Scene configuration to make any scene one of the Mission Computer's scenes.
  Hooks.on("renderSceneConfig", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0] ?? app.element;
    if ( !root || root.querySelector(".me5e-landing-field") ) return;
    const scene = app.document;
    const anchor = root.querySelector('[name="navigation"]')?.closest(".form-group")
      ?? root.querySelector('[name="name"]')?.closest(".form-group")
      ?? root.querySelector('[data-tab="basics"] .form-group, .tab[data-tab] .form-group');
    if ( !anchor ) return;
    const group = document.createElement("div");
    group.className = "form-group me5e-landing-field";
    const current = sceneMode(scene) ?? "";
    const options = [["", "SceneNone"], ["menu", "SceneMenu"], ["character", "SceneSquad"], ["ship", "SceneShip"], ["galaxy", "SceneGalaxy"]]
      .map(([value, key]) => `<option value="${value}" ${value === current ? "selected" : ""}>${label(key)}</option>`).join("");
    group.innerHTML = `
      <label>${label("LandingScene")}</label>
      <div class="form-fields">
        <select name="flags.${MODULE_ID}.missionComputer">${options}</select>
      </div>
      <p class="hint">${label("LandingSceneHint")}</p>`;
    anchor.after(group);
  });

  // Entry in the Esc menu.
  Hooks.on("renderMainMenu", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0] ?? app.element;
    if ( !root || root.querySelector(".me5e-mc-menu") ) return;
    const list = root.querySelector("menu") ?? root.querySelector("ul") ?? root;
    const item = document.createElement(list.tagName === "MENU" || list.tagName === "UL" ? "li" : "div");
    // Built like Foundry's own entries (icon and heading), so it matches the rest of the menu.
    item.className = "menu-item flexrow me5e-mc-menu";
    item.setAttribute("role", "button");
    item.tabIndex = 0;
    item.innerHTML = `<i class="fa-solid fa-satellite-dish" inert></i><h2>${label("Title")}</h2>`;
    const open = event => {
      event.preventDefault();
      event.stopPropagation();
      app.close?.();
      goToMissionComputer();
    };
    item.addEventListener("click", open);
    item.addEventListener("keydown", event => { if ( (event.key === "Enter") || (event.key === " ") ) open(event); });
    list.prepend(item);
  });
}
