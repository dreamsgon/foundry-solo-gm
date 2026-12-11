import { MODULE_ID } from "./constants.mjs";
import { ACTIONS, getMcConfig, MissionComputerConfig, registerMcConfigSettings, themeStyle } from "./mc-config.mjs";
import { prepareCharacterContext, prepareShipContext } from "./mc-pages.mjs";
import { activateGalaxy, GALAXY_PAGE_TITLE_KEY, prepareGalaxyContext, registerGalaxySettings } from "./mc-galaxy.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const PACKS = {
  codex: ["codex", "homebrew-codex"],
  rules: ["rules"],
  ship: ["starship-ops"],
  weapons: ["weapons"],
  vehicles: ["vehicles"]
};

/** Partials for the Mission Computer's pages. */
const PAGE_TEMPLATES = {
  character: `modules/${MODULE_ID}/templates/mc/character.hbs`,
  ship: `modules/${MODULE_ID}/templates/mc/ship.hbs`,
  galaxy: `modules/${MODULE_ID}/templates/mc/galaxy.hbs`
};
const PAGE_TITLES = { character: "ME5E.MissionComputer.Squad", ship: "ME5E.MissionComputer.Ship", galaxy: GALAXY_PAGE_TITLE_KEY };

/** Number of rotating tips, keyed ME5E.MissionComputer.Tips.<n>. */
const TIP_COUNT = 10;
const TIP_INTERVAL = 8000;

/** 24x24 line glyphs for the buttons. */
const ICONS = {
  codex: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM8 8h8M8 12h8",
  journal: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  squad: "M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM5 20c0-4 3-6 7-6s7 2 7 6",
  map: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  equipment: "M4 8h16v11H4zM9 8V5h6v3M4 13h16",
  resume: "M8 5l11 7-11 7z",
  rules: "M5 3h14v18H5zM8 8h8M8 12h8M8 16h5",
  ship: "M12 2l4 8v8l-4-3-4 3v-8zM8 14l-4 4M16 14l4 4",
  options: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
  logout: "M9 4H4v16h5M15 8l5 4-5 4M20 12H9",
  mod: "M4 7h16M4 12h16M4 17h16M8 5v4M15 10v4M10 15v4",
  photo: "M3 7h4l2-3h6l2 3h4v13H3zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  back: "M10 6l-6 6 6 6M4 12h16"
};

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

function geometry(points, pad = 0, side = "left") {
  const pts = side === "right" ? points.map(([x, y]) => [1600 - x, y]) : points;
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  return {
    x, y, w, h, box: `${x} ${y} ${w} ${h}`,
    path: `M${pts.map(p => p.join(" ")).join("L")}Z`,
    padIn: side === "right" ? `padding-left:${pad}px` : side === "left" ? `padding-right:${pad}px` : ""
  };
}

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

/** Actions a Mission Computer button, tile or drawing can run. */
const PAGES = ["character", "ship", "galaxy"];

/**
 * Show a part of the Mission Computer: its scene if it has one, else the overlay.
 * @param {string} page            "menu" or a page.
 * @param {MissionComputer} [app]  The overlay that asked, if any.
 */
export function goToPage(page, app = null) {
  const scene = sceneFor(page);
  if ( scene && scene !== canvas?.scene ) {
    closeSidebarLessSafe(() => scene.view());
    return;
  }
  // Already on that part's own scene: the scene is the Mission Computer, so just put the overlay away.
  if ( scene && isCanvasScene(scene) ) return app?.close();
  if ( app ) return app.showPage(page);
  return openMissionComputer(page);
}

/** Leave the Mission Computer: back to the active play scene, or just close the overlay. */
export function resume(app = null) {
  if ( app && !app.embedded ) return app.close();
  if ( !isLandingScene(canvas?.scene) ) return;
  const target = playScene();
  if ( target ) return closeSidebarLessSafe(() => target.view());
  ui.notifications?.info(label("NoPlayScene"));
}

/**
 * Run a Mission Computer action, from a menu button or a clickable tile or drawing.
 * Over a play scene the overlay closes first. On a Mission Computer scene it stays up (it is the scene), and
 * windows open on top of it.
 * @param {string} action
 * @param {object} [options]
 * @param {string} [options.uuid]          The document for "document".
 * @param {MissionComputer} [options.app]  The overlay that asked, if any.
 */
export function runMcAction(action, { uuid = "", app = null } = {}) {
  const then = fn => {
    if ( app && !app.embedded ) app.close();
    closeSidebarLessSafe(fn);
  };
  if ( PAGES.includes(action) || (action === "menu") ) return goToPage(action, app);
  switch ( action ) {
    case "resume": return resume(app);
    case "codex": return then(() => openPack(PACKS.codex));
    case "journal": return then(() => showSidebarTab("journal", game.journal?.directory));
    case "rules": return then(() => openPack(PACKS.rules));
    case "starshipOps": return then(() => openPack(PACKS.ship));
    case "equipment": return then(() => openEquipment());
    case "scenes": return then(() => openMap());
    case "options": return then(() => openSettings(false));
    case "modSettings": return then(() => openSettings(true));
    case "photo": return then(() => togglePhotoMode(true));
    case "logout": return logout();
    case "document": return openDocument(uuid, app);
  }
}

async function openDocument(uuid, app) {
  if ( !uuid ) return ui.notifications?.warn(label("NoDocument"));
  const closeFirst = () => { if ( app && !app.embedded ) app.close(); };
  const pack = game.packs?.get(uuid.replace(/^Compendium\./, ""));
  if ( pack ) { closeFirst(); return pack.render({ force: true }); }
  let doc = null;
  try { doc = await fromUuid(uuid); } catch(err) { doc = null; }
  if ( !doc ) return ui.notifications?.warn(label("NoDocument"));
  switch ( doc.documentName ) {
    case "Macro": closeFirst(); return doc.execute();
    // Another scene replaces this one, so there is nothing to close first.
    case "Scene": closeFirst(); return doc.view();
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
/*  Application                                 */
/* -------------------------------------------- */

export class MissionComputer extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "me5e-mission-computer",
    classes: ["me5e-mc"],
    tag: "div",
    window: { frame: false, positioned: false },
    position: { width: "auto", height: "auto" },
    actions: {
      press(event, target) { this.#press(target.dataset.slot); },
      back() { this.#back(); },
      pickCharacter(event, target) { this.characterId = target.dataset.id; this.render(); },
      pickShip(event, target) { this.shipId = target.dataset.id; this.render(); },
      openSheet(event, target) { openSheet(game.actors.get(target.dataset.id), target.dataset.tab); },
      async setPrimaryShip(event, target) {
        if ( !game.user.isGM ) return;
        const actor = game.actors.get(target.dataset.id);
        if ( !actor ) return;
        const stored = foundry.utils.deepClone(game.settings.get(MODULE_ID, "mcConfig") ?? {});
        stored.shipUuid = actor.uuid;
        await game.settings.set(MODULE_ID, "mcConfig", stored);
      },
      importShip() { openPack(PACKS.vehicles); },
      customize(event, target) {
        if ( !game.user.isGM ) return;
        new MissionComputerConfig({ tab: target.dataset.tab }).render({ force: true });
      }
    }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/mission-computer.hbs` }
  };

  /** "menu", or one of the pages: "character", "ship", "galaxy". */
  page = "menu";

  /** Shown as part of a Mission Computer scene, beneath Foundry's interface, rather than over everything. */
  embedded = false;
  #observer = null;
  characterId = null;
  shipId = null;

  #tips = [];
  #tipIndex = 0;
  #tipTimer = null;
  #resizeHandler = () => this.#fit();
  #focusOnRender = true;

  /** Show a page, or the menu. */
  showPage(page) {
    this.page = page in PAGE_TEMPLATES ? page : "menu";
    this.#focusOnRender = true;
    return this.render({ force: true });
  }

  #back() {
    if ( this.page !== "menu" ) return this.goTo("menu");
    if ( this.embedded ) return resume(this);
    this.close();
  }

  /**
   * Show a part of the Mission Computer. When that part has a scene of its own, switch to the scene
   * (it opens there); otherwise show it right here.
   */
  goTo(page) {
    return goToPage(page, this);
  }

  /** A menu button was pressed: do whatever the GM set that position to do. */
  #press(slot) {
    const button = getMcConfig().buttons[slot];
    if ( !button ) return;
    return runMcAction(button.action, { uuid: button.uuid, app: this });
  }

  /* ---------- rendering ---------- */

  async _prepareContext(options) {
    const cfg = getMcConfig();
    const subtitle = greetingFor(cfg);

    const make = (ids, side) => ids.map((id, index) => {
      const shape = side === "lower" ? geometry(LOWER_SHAPES[index], 0, "lower") : geometry(SHAPES[index][0], SHAPES[index][1], side);
      const button = cfg.buttons[id];
      const text = button.label || game.i18n.localize(ACTIONS[button.action]);
      return { id, side, index, label: text, hidden: button.action === "hidden", ...shape };
    }).filter(b => !b.hidden);

    this.#tips = tipsFor(cfg);
    if ( this.#tipIndex >= this.#tips.length || options.isFirstRender ) this.#tipIndex = Math.floor(Math.random() * this.#tips.length);

    const context = {
      title: cfg.title || label("Title"),
      subtitle,
      world: cfg.shipLine || (game.world?.title ?? ""),
      rootStyle: themeStyle(cfg),
      layoutClass: Object.entries(cfg.layout).filter(([, on]) => !on).map(([k]) => `no-${k}`).join(" "),
      isGM: !!game.user?.isGM,
      hasBackground: !!cfg.background,
      page: this.page,
      isMenu: this.page === "menu",
      left: make(LEFT, "left"),
      right: make(RIGHT, "right"),
      lower: make(LOWER, "lower"),
      back: { id: "back", label: label(this.page === "menu" ? "Back" : "BackToMenu"), icon: ICONS.back, ...geometry(BACK_SHAPE, 0, "lower") },
      tip: this.#tips[this.#tipIndex] ?? ""
    };
    if ( this.page !== "menu" ) {
      const pageButton = Object.values(cfg.buttons).find(b => b.action === this.page && b.label);
      context.pageTitle = pageButton?.label || game.i18n.localize(PAGE_TITLES[this.page]);
      context.pageSub = context.world;
      context.pageTemplate = PAGE_TEMPLATES[this.page];
      context.isCharacter = this.page === "character";
      context.isShip = this.page === "ship";
      context.isGalaxy = this.page === "galaxy";
      context.customizeTab = { character: "squad", ship: "ship" }[this.page] ?? null;
      try {
        if ( context.isCharacter ) context.character = prepareCharacterContext(this);
        else if ( context.isShip ) context.ship = prepareShipContext(this);
        else if ( context.isGalaxy ) {
          context.galaxy = await prepareGalaxyContext(this);
          if ( context.galaxy?.title ) context.pageTitle = context.galaxy.title;
        }
      } catch(err) {
        console.error(`${MODULE_ID} | Mission Computer page`, err);
      }
    }
    return context;
  }

  async _onFirstRender(context, options) {
    await super._onFirstRender?.(context, options);
    window.addEventListener("resize", this.#resizeHandler);
    try {
      this.#observer = new ResizeObserver(this.#resizeHandler);
      for ( const el of [document.getElementById("ui-middle"), document.getElementById("sidebar")] ) if ( el ) this.#observer.observe(el);
    } catch(err) { /* resize event still works */ }
    this.element.addEventListener("keydown", event => this.#onKey(event));
    // Clicking empty space keeps keyboard focus inside the overlay, so Escape and the arrows still work.
    this.element.addEventListener("pointerdown", event => {
      if ( event.target.closest("button, a, input, select, textarea, [tabindex]:not(.mc-root)") ) return;
      this.element.querySelector(".mc-root")?.focus({ preventScroll: true });
    });
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    const el = this.element;
    this.#place();
    this.#fit();
    clearInterval(this.#tipTimer);
    if ( this.page === "menu" ) {
      this.#tipTimer = setInterval(() => this.#rotateTip(), TIP_INTERVAL);
      // Like the original, pointing at a button selects it.
      for ( const b of el.querySelectorAll(".mc-root.is-menu button.mc-btn") ) {
        b.addEventListener("pointerenter", () => b.focus({ preventScroll: true }));
      }
    }
    if ( this.page === "galaxy" ) {
      const root = el.querySelector(".mc-page-galaxy");
      if ( root ) closeSidebarLessSafe(() => activateGalaxy(this, root));
    }
    if ( this.#focusOnRender ) {
      this.#focusOnRender = false;
      const first = this.page === "menu"
        ? (el.querySelector(`[data-slot="${this.#slotFor("resume")}"]`) ?? el.querySelector(".mc-btn[data-slot]"))
        : (el.querySelector(".mc-pick.is-active") ?? el.querySelector(".mc-back"));
      first?.focus({ preventScroll: true });
    }
  }

  #slotFor(action) {
    const buttons = getMcConfig().buttons;
    return Object.keys(buttons).find(k => buttons[k].action === action) ?? "";
  }

  _onClose(options) {
    clearInterval(this.#tipTimer);
    window.removeEventListener("resize", this.#resizeHandler);
    this.#observer?.disconnect();
    this.#observer = null;
    return super._onClose?.(options);
  }

  /**
   * As part of a scene, sit just beneath Foundry's interface so the sidebar, scene navigation, controls and
   * hotbar stay usable on top of it. As an overlay, sit above everything.
   */
  #place() {
    const el = this.element;
    if ( !el ) return;
    el.classList.toggle("is-embedded", this.embedded);
    const ui = document.getElementById("interface");
    if ( this.embedded && ui && el.nextElementSibling !== ui ) ui.before(el);
    else if ( !this.embedded && el.parentElement !== document.body ) document.body.append(el);
  }

  /** Scale the fixed 1600x900 stage into the space it has: the canvas area between the interface panels, or the window. */
  #fit() {
    const stage = this.element?.querySelector(".mc-stage");
    if ( !stage ) return;
    let { left, top, right, bottom } = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
    if ( this.embedded ) {
      const rectOf = id => {
        const el = document.getElementById(id);
        if ( !el || el.offsetParent === null ) return null;
        const r = el.getBoundingClientRect();
        return (r.width > 0 && r.height > 0) ? r : null;
      };
      const mid = rectOf("ui-middle");
      if ( mid && mid.width > 400 && mid.height > 300 ) ({ left, top, right, bottom } = mid);
      else {
        const sidebar = rectOf("sidebar") ?? rectOf("ui-right");
        if ( sidebar && sidebar.left > window.innerWidth / 2 ) right = sidebar.left;
        const controls = rectOf("ui-left") ?? rectOf("controls");
        if ( controls && controls.right < window.innerWidth / 3 ) left = controls.right;
      }
      // Keep clear of the scene navigation bar and the hotbar when they sit inside that area.
      const nav = rectOf("navigation") ?? rectOf("scene-navigation");
      if ( nav && nav.bottom < top + (bottom - top) / 3 ) top = Math.max(top, nav.bottom);
      const hotbar = rectOf("hotbar");
      if ( hotbar && hotbar.top > top + (bottom - top) * 2 / 3 ) bottom = Math.min(bottom, hotbar.top);
    }
    const w = Math.max(320, right - left), h = Math.max(200, bottom - top);
    const scale = Math.min(w / 1600, h / 900);
    stage.style.setProperty("--mc-scale", scale.toFixed(4));
    stage.style.left = `${left + w / 2}px`;
    stage.style.top = `${top + h / 2}px`;
  }

  #rotateTip() {
    const text = this.element?.querySelector(".mc-tip-text");
    if ( !text || this.#tips.length < 2 ) return;
    this.#tipIndex = (this.#tipIndex + 1) % this.#tips.length;
    text.classList.add("is-out");
    setTimeout(() => {
      text.textContent = this.#tips[this.#tipIndex];
      text.classList.remove("is-out");
    }, 350);
  }

  #onKey(event) {
    if ( event.defaultPrevented ) return;
    if ( event.key === "Escape" ) {
      // Leave Escape alone while typing in a field or when a dialog above us has focus.
      if ( event.target.closest?.("input, textarea, select") ) return;
      event.preventDefault();
      event.stopPropagation();
      return this.#back();
    }
    if ( this.page !== "menu" ) return;
    const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if ( !dir ) return;
    event.preventDefault();
    const buttons = Array.from(this.element.querySelectorAll("button.mc-btn"));
    const current = document.activeElement?.closest?.("button.mc-btn");
    if ( !current ) return buttons[0]?.focus();
    const c = center(current);
    let best = null;
    for ( const b of buttons ) {
      if ( b === current ) continue;
      const p = center(b);
      const dx = p.x - c.x, dy = p.y - c.y;
      const along = dx * dir[0] + dy * dir[1];
      if ( along <= 4 ) continue;
      const across = Math.abs(dx * dir[1]) + Math.abs(dy * dir[0]);
      const score = along + across * 2.2;
      if ( !best || score < best.score ) best = { b, score };
    }
    best?.b.focus();
  }
}

function center(el) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

let instance = null;

const SCENE_PAGES = ["menu", "character", "ship", "galaxy"];

/**
 * Which part of the Mission Computer a scene shows: "menu", "character", "ship", "galaxy", or null.
 * Set in the scene's configuration; a scene simply named "Landing Page" shows the menu.
 */
export function sceneMode(scene) {
  if ( !scene ) return null;
  const flag = scene.getFlag?.(MODULE_ID, "missionComputer");
  if ( flag === true ) return "menu";
  if ( SCENE_PAGES.includes(flag) ) return flag;
  return /^\s*landing\s*page\s*$/i.test(scene.name ?? "") ? "menu" : null;
}

/** Is this a Mission Computer scene (any part)? */
export function isLandingScene(scene) {
  return !!sceneMode(scene);
}

/** Is this a Mission Computer scene built as a real scene (its art, buttons and text are on the canvas)? */
export function isCanvasScene(scene) {
  return !!sceneMode(scene) && !!scene.getFlag?.(MODULE_ID, "mcCanvas");
}

const canView = scene => game.user.isGM || scene.active || scene.testUserPermission?.(game.user, "LIMITED");

/** The scene that shows a part of the Mission Computer, if the world has one this user can open. */
export function sceneFor(page) {
  const scenes = game.scenes?.filter(s => sceneMode(s) === page && canView(s)) ?? [];
  // Real Mission Computer scenes come before older ones that draw the menu over an empty canvas.
  return scenes.sort((a, b) => (isCanvasScene(b) - isCanvasScene(a)) || (b.active - a.active)
    || ((a.navOrder ?? 0) - (b.navOrder ?? 0)) || (a.sort - b.sort))[0] ?? null;
}

/** Where "Resume" goes: the active scene if it's a play scene, else the first play scene in the navigation bar. */
export function playScene() {
  const active = game.scenes?.active;
  if ( active && !isLandingScene(active) && active !== canvas?.scene ) return active;
  return game.scenes?.find(s => s.navigation && !isLandingScene(s) && canView(s) && s !== canvas?.scene) ?? null;
}

export function openMissionComputer(page = "menu", { embedded = false } = {}) {
  if ( document.body.classList.contains("me5e-photo-mode") ) togglePhotoMode(false);
  if ( !instance || instance.state === ApplicationV2.RENDER_STATES?.CLOSED ) instance = new MissionComputer();
  instance.embedded = embedded;
  return instance.showPage(page);
}

/** Shift+M and the Esc menu: go to the Mission Computer scene if there is one, else open it over the screen. */
function goToMissionComputer() {
  if ( document.body.classList.contains("me5e-photo-mode") ) return togglePhotoMode(false);
  if ( isLandingScene(canvas?.scene) ) {
    const target = playScene();
    if ( target ) return target.view();
  }
  const scene = sceneFor("menu");
  if ( scene && scene !== canvas?.scene ) return scene.view();
  if ( instance?.rendered && !instance.embedded ) return instance.close();
  return openMissionComputer();
}

export function registerMissionComputer() {
  registerMcConfigSettings();
  registerGalaxySettings();
  foundry.applications.handlebars.loadTemplates(Object.values(PAGE_TEMPLATES));
  // Bundled fonts (SIL OFL), also offered to Foundry's text tools and editors.
  const fontPath = `modules/${MODULE_ID}/fonts`;
  CONFIG.fontDefinitions ??= {};
  CONFIG.fontDefinitions.Orbitron ??= { editor: true, fonts: [{ urls: [`${fontPath}/Orbitron-latin.woff2`], weight: "400 900" }] };
  CONFIG.fontDefinitions.Archivo ??= { editor: true, fonts: [{ urls: [`${fontPath}/Archivo-latin.woff2`], weight: "400 700" }] };

  game.settings.register(MODULE_ID, "showMissionComputer", {
    name: "ME5E.Settings.MissionComputer.Name",
    hint: "ME5E.Settings.MissionComputer.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    // The Landing Page scene is the main way in now; popping up on every login is opt-in.
    default: false
  });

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
    if ( module ) module.api = Object.assign(module.api ?? {}, { openMissionComputer, goToMissionComputer, isLandingScene, sceneMode, sceneFor, runMcAction });
    if ( isLandingScene(canvas?.scene) ) return;
    // Everyone starts on the Mission Computer's own scene, like a game's main menu. Resume takes them on to play.
    const landing = game.settings.get(MODULE_ID, "landOnMissionComputer") ? sceneFor("menu") : null;
    if ( landing ) return landing.view();
    if ( game.settings.get(MODULE_ID, "showMissionComputer") ) goToMissionComputer();
  });

  // Mission Computer scenes show their part of it whenever they are viewed, beneath the normal interface.
  Hooks.on("canvasReady", cnv => {
    const mode = sceneMode(cnv?.scene);
    if ( mode && !isCanvasScene(cnv.scene) ) openMissionComputer(mode, { embedded: true });
    else if ( instance?.rendered && instance.embedded ) instance.close();
  });

  // Players must be able to open Mission Computer scenes to move between the parts.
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

  // A choice in Scene configuration to make any scene show a part of the Mission Computer.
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
    const current = sceneMode(scene) && scene?.getFlag(MODULE_ID, "missionComputer") ? sceneMode(scene) : "";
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
