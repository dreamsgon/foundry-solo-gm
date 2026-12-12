/**
 * Mission Computer scenes: the menu, Squad, Ship and Galaxy Map built as real scenes.
 * Their art is the scene background, and their buttons and text are drawings and tiles on the canvas.
 * Any tile or drawing on any scene can be given a click action (like Monk's Active Tiles) in its configuration.
 */
import { MODULE_ID } from "./constants.mjs";
import { ACTIONS, getMcConfig } from "./mc-config.mjs";
import {
  LEFT, LOWER, LOWER_SHAPES, RIGHT, SHAPES,
  greetingFor, isCanvasScene, isLandingScene, runMcAction, sceneFor, sceneMode, tipsFor
} from "./mission-computer.mjs";
import { classLine, fleet, squadMembers, speciesName } from "./mc-pages.mjs";
import {
  MAP, addNodeAt, buildGalaxyContext, galaxyCommand, linkDialog, mapToolsDialog, moveNode, readData, saveData
} from "./mc-galaxy.mjs";
import { getShields } from "./resources.mjs";

/** Scene size: the Mission Computer's 1600x900 stage, doubled. */
const S = 2;
const W = 1600 * S, H = 900 * S;
const ART = page => `modules/${MODULE_ID}/icons/mission-computer/${page === "menu" ? "menu" : page === "galaxy" ? "galaxy" : "page"}.webp`;
const HUB = { x: 800, y: 450, r: 108 };
const TIP_INTERVAL = 8000;
const PAGES = ["menu", "character", "ship", "galaxy"];

const label = key => game.i18n.localize(`ME5E.MissionComputer.${key}`);
const L = key => game.i18n.localize(key);
const flagOf = (doc, key) => doc?.flags?.[MODULE_ID]?.[key];

/* -------------------------------------------- */
/*  Click actions                               */
/* -------------------------------------------- */

/** Actions a tile or drawing can run when clicked, for its configuration. */
function triggerChoices() {
  const out = { "": L("ME5E.MCScene.Trigger.None"), menu: label("Title") };
  for ( const [key, name] of Object.entries(ACTIONS) ) if ( key !== "hidden" ) out[key] = L(name);
  return out;
}

/** The click action of a tile or drawing, if it has one. */
function triggerOf(doc) {
  const t = flagOf(doc, "mcTrigger");
  return t?.action ? t : null;
}

/** Run a tile or drawing's click action. */
async function fireTrigger(doc) {
  const t = triggerOf(doc);
  if ( !t ) return;
  if ( t.action === "galaxyNode" ) return showGalaxyNode(t.node);
  if ( t.action === "rebuild" ) return game.user.isGM && buildMissionComputerScenes({ pages: [sceneMode(doc.parent)] });
  if ( t.action === "galaxyEdit" ) return game.user.isGM && mapToolsDialog();
  if ( t.action === "galaxyAdd" ) {
    if ( !game.user.isGM ) return;
    placingNode = true;
    return ui.notifications?.info(L("ME5E.MCScene.Galaxy.PlaceHint"));
  }
  if ( t.action === "customize" ) {
    const { MissionComputerConfig } = await import("./mc-config.mjs");
    return game.user.isGM && new MissionComputerConfig({ tab: t.tab ?? "general" }).render({ force: true });
  }
  return runMcAction(t.action, { uuid: t.uuid ?? "" });
}

/* ---------- hit testing ---------- */

/** A canvas point in the frame of a document's box, with rotation undone. */
function toLocal(doc, w, h, p) {
  const cx = doc.x + (w / 2), cy = doc.y + (h / 2);
  const a = -Math.toRadians(doc.rotation || 0);
  const dx = p.x - cx, dy = p.y - cy;
  return { x: (dx * Math.cos(a)) - (dy * Math.sin(a)) + (w / 2), y: (dx * Math.sin(a)) + (dy * Math.cos(a)) + (h / 2) };
}

function inPolygon(points, x, y) {
  let inside = false;
  for ( let i = 0, j = points.length - 2; i < points.length; j = i, i += 2 ) {
    const xi = points[i], yi = points[i + 1], xj = points[j], yj = points[j + 1];
    if ( ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi) / (yj - yi)) + xi) ) inside = !inside;
  }
  return inside;
}

function hits(obj, p) {
  const doc = obj.document;
  if ( doc.documentName === "Tile" ) {
    const w = Math.abs(doc.width), h = Math.abs(doc.height);
    const q = toLocal(doc, w, h, p);
    return (q.x >= 0) && (q.y >= 0) && (q.x <= w) && (q.y <= h);
  }
  const shape = doc.shape;
  const w = shape.width ?? 0, h = shape.height ?? 0;
  const q = toLocal(doc, w, h, p);
  if ( shape.type === "e" ) {
    const rx = w / 2, ry = h / 2;
    return rx > 0 && ry > 0 && ((((q.x - rx) / rx) ** 2) + (((q.y - ry) / ry) ** 2) <= 1);
  }
  if ( (shape.type === "p") && (shape.points?.length >= 6) ) return inPolygon(shape.points, q.x, q.y);
  return (q.x >= 0) && (q.y >= 0) && (q.x <= w) && (q.y <= h);
}

/** The topmost clickable tile or drawing under a canvas point. */
function triggerAt(p) {
  if ( !canvas?.ready ) return null;
  const objects = [...(canvas.drawings?.placeables ?? []), ...(canvas.tiles?.placeables ?? [])].filter(o => {
    const doc = o.document;
    if ( !triggerOf(doc) ) return false;
    if ( doc.hidden && !game.user.isGM ) return false;
    return o.visible !== false;
  });
  const rank = o => [o.document.elevation ?? 0, o.document.documentName === "Drawing" ? 1 : 0, o.document.sort ?? 0];
  objects.sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    return (rb[0] - ra[0]) || (rb[1] - ra[1]) || (rb[2] - ra[2]);
  });
  return objects.find(o => hits(o, p)) ?? null;
}

/* ---------- hover ---------- */

let hovered = null;

function setHover(obj) {
  if ( obj === hovered ) return;
  const prev = hovered;
  hovered = obj;
  for ( const [o, on] of [[prev, false], [obj, true]] ) {
    if ( !o || o.destroyed ) continue;
    o._me5eHover = on;
    if ( o.document.documentName === "Drawing" ) o.renderFlags.set({ refreshShape: true, refreshText: true });
    else if ( o.mesh ) {
      if ( on ) {
        const f = new PIXI.ColorMatrixFilter();
        f.brightness(1.35, false);
        o.mesh.filters = [...(o.mesh.filters ?? []), f];
        o._me5eHoverFilter = f;
      } else {
        o.mesh.filters = (o.mesh.filters ?? []).filter(x => x !== o._me5eHoverFilter);
        if ( !o.mesh.filters.length ) o.mesh.filters = null;
      }
    }
  }
  document.body.classList.toggle("me5e-mc-hover", !!obj);
}

/** GMs editing tiles or drawings get Foundry's own handling. */
const editing = () => game.user.isGM && ["DrawingsLayer", "TilesLayer"].includes(canvas.activeLayer?.constructor?.name)
  || ["drawings", "tiles"].includes(canvas.activeLayer?.options?.name);

/** The GM pressed "Add Location": the next click on the Galaxy Map places it. */
let placingNode = false;

function bindCanvas() {
  const view = canvas.app?.view;
  if ( !view || view._me5eTriggers ) return;
  view._me5eTriggers = true;
  let down = null;
  let frame = null;
  const pointAt = event => canvas.canvasCoordinatesFromClient({ x: event.clientX, y: event.clientY });
  view.addEventListener("pointermove", event => {
    if ( frame ) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if ( !canvas.ready || editing() ) return setHover(null);
      setHover(triggerAt(pointAt(event)));
    });
  });
  view.addEventListener("pointerleave", () => setHover(null));
  view.addEventListener("pointerdown", event => {
    down = (event.button === 0) ? { x: event.clientX, y: event.clientY, t: event.timeStamp } : null;
  });
  view.addEventListener("pointerup", event => {
    const start = down;
    down = null;
    if ( !start || (event.button !== 0) || editing() ) return;
    if ( (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) || ((event.timeStamp - start.t) > 800) ) return;
    if ( placingNode ) {
      placingNode = false;
      if ( sceneMode(canvas.scene) !== "galaxy" ) return;
      const p = pointAt(event);
      return addNodeAt({ x: p.x / S, y: p.y / S });
    }
    const target = triggerAt(pointAt(event));
    if ( !target ) return;
    setHover(null);
    fireTrigger(target.document);
  });
}

/* -------------------------------------------- */
/*  Live text and style                         */
/* -------------------------------------------- */

let tipIndex = Math.floor(Math.random() * 1000);
let tipTimer = null;

/** Placeholders a drawing's text can use: shown with this user's own values, and kept up to date. */
function liveValues(doc) {
  const cfg = getMcConfig();
  const tips = tipsFor(cfg);
  const values = {
    title: cfg.title || label("Title"),
    greeting: greetingFor(cfg),
    world: cfg.shipLine || (game.world?.title ?? ""),
    tip: tips.length ? tips[tipIndex % tips.length] : ""
  };
  // The actor the drawing shows: its own link, else the actor its click opens.
  const opens = flagOf(doc, "mcTrigger")?.uuid ?? "";
  const uuid = flagOf(doc, "mcActor") || (/(^|\.)Actor\.[^.]+$/.test(opens) ? opens : "");
  if ( !uuid ) return values;
  let actor = null;
  try { actor = fromUuidSync(uuid); } catch(err) { actor = null; }
  if ( !actor ) return values;
  const sys = actor.system ?? {};
  const hp = sys.attributes?.hp ?? {};
  let shields = { value: 0, max: 0 };
  try { shields = getShields(actor) ?? shields; } catch(err) { /* no shields */ }
  return Object.assign(values, {
    name: actor.name,
    hp: hp.value ?? 0, hpMax: hp.max ?? 0,
    shields: shields.value ?? 0, shieldsMax: shields.max ?? 0,
    ac: sys.attributes?.ac?.value ?? "—",
    level: sys.details?.level ?? "",
    class: classLine(actor),
    species: speciesName(actor)
  });
}

function liveText(template, doc) {
  const values = liveValues(doc);
  return String(template ?? "").replace(/\{(\w+)\}/g, (m, key) => (key in values ? String(values[key]) : m));
}

const LIVE_KEYS = /\{(title|greeting|world|tip|name|hp|hpMax|shields|shieldsMax|ac|level|class|species)\}/;
const isLive = doc => LIVE_KEYS.test(doc.text ?? "");

function refreshLive(filter = () => true) {
  for ( const d of canvas.drawings?.placeables ?? [] ) {
    if ( isLive(d.document) && filter(d.document) ) d.renderFlags.set({ refreshText: true });
  }
}

/** Rotate {tip} text while a scene shows it. */
function startTips() {
  clearInterval(tipTimer);
  tipTimer = null;
  if ( !canvas.drawings?.placeables?.some(d => isLive(d.document) && d.document.text.includes("{tip}")) ) return;
  tipTimer = setInterval(() => {
    tipIndex += 1;
    refreshLive(doc => doc.text.includes("{tip}"));
  }, TIP_INTERVAL);
}

/** Text and hover styling for Mission Computer drawings. */
function patchDrawings() {
  const Drawing = CONFIG.Drawing?.objectClass;
  if ( !Drawing || Drawing.prototype._me5ePatched ) return;
  Drawing.prototype._me5ePatched = true;
  const fillStyle = Drawing.prototype._getFillStyle;
  const textStyle = Drawing.prototype._getTextStyle;
  Drawing.prototype._getFillStyle = function() {
    const style = fillStyle.call(this);
    if ( this._me5eHover && triggerOf(this.document) && this.document.fillType ) {
      style.color = foundry.utils.Color.from(getMcConfig().colors.hover);
      style.alpha = 0.95;
    }
    return style;
  };
  Drawing.prototype._getTextStyle = function() {
    const style = textStyle.call(this);
    const look = flagOf(this.document, "mcStyle");
    if ( look ) {
      style.strokeThickness = 0;
      style.dropShadow = true;
      style.dropShadowColor = look.glow ?? getMcConfig().colors.backdrop;
      style.dropShadowAlpha = 0.55;
      style.dropShadowBlur = Math.max(6, Math.round(this.document.fontSize / 4));
      style.dropShadowDistance = 0;
      if ( look.spacing ) style.letterSpacing = look.spacing;
      if ( look.weight ) style.fontWeight = look.weight;
      if ( look.wrap === false ) style.wordWrap = false;
    }
    if ( this._me5eHover && triggerOf(this.document) && this.document.fillType ) {
      style.fill = getMcConfig().colors.hoverText;
      style.dropShadow = false;
    }
    return style;
  };
}

/* -------------------------------------------- */
/*  Fitting the view                            */
/* -------------------------------------------- */

/** Show the whole Mission Computer scene in the space between the interface panels. */
function fitView() {
  const scene = canvas?.scene;
  if ( !canvas.ready || !isCanvasScene(scene) ) return;
  const mid = document.getElementById("ui-middle")?.getBoundingClientRect();
  const box = (mid && (mid.width > 400) && (mid.height > 300)) ? mid : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  const { sceneWidth: sw, sceneHeight: sh, sceneX: sx, sceneY: sy } = canvas.dimensions;
  const scale = Math.min(box.width / sw, box.height / sh);
  // canvas.pan centres the window; shift so the scene centres in the free area instead.
  const dx = ((window.innerWidth / 2) - (box.left + (box.width / 2))) / scale;
  const dy = ((window.innerHeight / 2) - (box.top + (box.height / 2))) / scale;
  canvas.pan({ x: sx + (sw / 2) + dx, y: sy + (sh / 2) + dy, scale });
}

/* -------------------------------------------- */
/*  Galaxy locations                            */
/* -------------------------------------------- */

async function showGalaxyNode(id) {
  const data = readData();
  const node = data.nodes.find(n => n.id === id);
  if ( !node || (node.hidden && !game.user.isGM) ) return;
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const byId = new Map(data.nodes.filter(n => game.user.isGM || !n.hidden).map(n => [n.id, n]));
  const linked = (data.links ?? []).filter(([a, b]) => (a === id) || (b === id))
    .map(([a, b]) => byId.get(a === id ? b : a)).filter(Boolean).map(n => esc(n.name));
  const resolve = uuid => { try { return uuid ? fromUuidSync(uuid) : null; } catch(err) { return null; } };
  const journal = resolve(node.journal);
  const scene = resolve(node.scene);
  const kind = L(`ME5E.Galaxy.Kind.${node.kind}`);
  const here = data.current === id ? `<span class="mcs-here">${esc(L("ME5E.Galaxy.YouAreHere"))}</span>` : "";
  const content = `<div class="me5e-mcs-node">
    <p class="mcs-kind">${esc(kind)} ${here}</p>
    ${node.description ? `<p>${esc(node.description)}</p>` : ""}
    ${linked.length ? `<p class="mcs-linked"><strong>${esc(L("ME5E.Galaxy.Links"))}:</strong> ${linked.join(", ")}</p>` : ""}
  </div>`;
  const buttons = [];
  if ( journal ) buttons.push({ action: "journal", label: L("ME5E.MCScene.Galaxy.OpenJournal"), icon: "fa-solid fa-book-open" });
  if ( scene && game.user.isGM ) buttons.push({ action: "travel", label: L("ME5E.MCScene.Galaxy.Travel"), icon: "fa-solid fa-route" });
  if ( game.user.isGM && (data.current !== id) ) buttons.push({ action: "here", label: L("ME5E.MCScene.Galaxy.PartyHere"), icon: "fa-solid fa-location-dot" });
  if ( game.user.isGM ) {
    buttons.push({ action: "edit", label: L("ME5E.Galaxy.Edit"), icon: "fa-solid fa-pen" });
    if ( node.kind !== "region" ) buttons.push({ action: "lanes", label: L("ME5E.MCScene.Galaxy.Lanes"), icon: "fa-solid fa-diagram-project" });
    buttons.push({ action: "hidden", label: L(node.hidden ? "ME5E.MCScene.Galaxy.Reveal" : "ME5E.MCScene.Galaxy.Hide"), icon: node.hidden ? "fa-solid fa-eye" : "fa-solid fa-eye-slash" });
    buttons.push({ action: "delete", label: L("ME5E.MCScene.Galaxy.Delete"), icon: "fa-solid fa-trash" });
  }
  buttons.push({ action: "close", label: L("ME5E.MCScene.Close"), icon: "fa-solid fa-xmark", default: true });
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: node.name || "?", icon: "fa-solid fa-globe" },
    classes: ["me5e-mcs-dialog"],
    content, buttons, rejectClose: false
  });
  if ( choice === "journal" ) {
    if ( journal.documentName === "JournalEntryPage" ) journal.parent.sheet.render(true, { pageId: journal.id });
    else journal.sheet.render(true);
  } else if ( choice === "travel" ) scene.view();
  else if ( choice === "here" ) {
    data.current = id;
    await saveData(data);
  }
  else if ( choice === "lanes" ) await linkDialog(id);
  else if ( ["edit", "hidden", "delete"].includes(choice) ) await galaxyCommand(choice, id);
}

/* -------------------------------------------- */
/*  Building the scenes                         */
/* -------------------------------------------- */

const OWN = () => CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;

/** Push the inner ends of the middle buttons out of the hub circle, so the hub art shows between the columns. */
function clearHub(points, side) {
  const out = [];
  const push = (x, y) => {
    const dy = y - HUB.y;
    if ( Math.abs(dy) < HUB.r ) {
      const edge = Math.sqrt((HUB.r ** 2) - (dy ** 2));
      if ( side === "left" ) x = Math.min(x, HUB.x - edge);
      else x = Math.max(x, HUB.x + edge);
    }
    const last = out.at(-1);
    if ( !last || (Math.abs(last[0] - x) > 0.5) || (Math.abs(last[1] - y) > 0.5) ) out.push([x, y]);
  };
  for ( let i = 0; i < points.length; i++ ) {
    const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
    for ( let k = 0; k < steps; k++ ) push(x1 + ((x2 - x1) * k / steps), y1 + ((y2 - y1) * k / steps));
  }
  // Drop points in the middle of straight runs.
  return out.filter((p, i) => {
    const a = out.at(i - 1), b = out[(i + 1) % out.length];
    return Math.abs(((p[0] - a[0]) * (b[1] - a[1])) - ((p[1] - a[1]) * (b[0] - a[0]))) > 2;
  });
}

const mirror = points => points.map(([x, y]) => [1600 - x, y]);

/** A polygon drawing from stage-pixel points. */
function polygon(points, data = {}) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  const w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  return foundry.utils.mergeObject({
    x: Math.round(x * S), y: Math.round(y * S),
    shape: { type: "p", width: Math.round(w * S), height: Math.round(h * S),
      points: points.flatMap(([px, py]) => [Math.round((px - x) * S), Math.round((py - y) * S)]) }
  }, data);
}

/** A rectangle drawing from a stage-pixel box. */
function rect(x, y, w, h, data = {}) {
  return foundry.utils.mergeObject({ x: x * S, y: y * S, shape: { type: "r", width: w * S, height: h * S } }, data);
}

function ellipse(cx, cy, rx, ry, data = {}) {
  return foundry.utils.mergeObject({ x: (cx - rx) * S, y: (cy - ry) * S, shape: { type: "e", width: rx * 2 * S, height: ry * 2 * S } }, data);
}

function theme() {
  const cfg = getMcConfig();
  const fonts = new Set(Object.keys(CONFIG.fontDefinitions ?? {}));
  return {
    cfg, colors: cfg.colors,
    display: fonts.has(cfg.fonts.display) ? cfg.fonts.display : "Orbitron",
    body: fonts.has(cfg.fonts.body) ? cfg.fonts.body : "Archivo"
  };
}

/** A panel-styled button. */
function button(shape, text, trigger, t, { size = 21, sort = 10, hidden = false } = {}) {
  return foundry.utils.mergeObject(shape, {
    fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: t.colors.panel, fillAlpha: 0.34,
    strokeWidth: 3, strokeColor: t.colors.panel, strokeAlpha: 0.95,
    text, fontFamily: t.display, fontSize: Math.round(size * S), textColor: t.colors.text, textAlpha: 1,
    sort, hidden, locked: true,
    flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: trigger, mcStyle: { spacing: 2, wrap: false } } }
  }, { inplace: false });
}

/** Plain text, centred in a stage-pixel box. */
function text(x, y, w, h, value, t, { size = 18, font = "body", color, live = false, actor = null, spacing = 0, sort = 20, trigger = null, weight } = {}) {
  return rect(x, y, w, h, {
    fillType: CONST.DRAWING_FILL_TYPES.NONE, strokeWidth: 0, strokeAlpha: 0,
    text: value, fontFamily: font === "display" ? t.display : t.body, fontSize: Math.round(size * S),
    textColor: color ?? t.colors.text, textAlpha: 1, sort, locked: true,
    flags: { [MODULE_ID]: {
      mcBuilt: true, mcStyle: { spacing: spacing * S, ...(weight ? { weight } : {}) },
      ...(live ? { mcLive: true } : {}), ...(actor ? { mcActor: actor } : {}), ...(trigger ? { mcTrigger: trigger } : {})
    } }
  });
}

/** The page heading and the Back button every page scene has. */
function pageChrome(title, t) {
  return [
    text(500, 28, 600, 64, title, t, { size: 44, font: "display", spacing: 4, weight: "600" }),
    text(500, 92, 600, 30, "{world}", t, { size: 14, live: true, spacing: 4, color: t.colors.text }),
    button(polygon([[1222, 810], [1334, 810], [1318, 846], [1206, 846]]), label("Back"), { action: "menu" }, t, { size: 15 })
  ];
}

/** GM-only buttons on a page scene: hidden drawings, so players never see them. */
function gmButton(x, y, w, labelText, trigger, t) {
  return button(polygon([[x + 12, y], [x + w, y], [x + w - 12, y + 34], [x, y + 34]]), labelText, trigger, t,
    { size: 13, hidden: true });
}

function menuPlan(t) {
  const { cfg } = t;
  const drawings = [
    text(400, 98, 800, 74, "{title}", t, { size: 44, font: "display", live: true, spacing: 4.4, weight: "600" }),
    text(300, 170, 1000, 34, "{greeting}  //  {world}", t, { size: 14, live: true, spacing: 3.9 })
  ];
  const add = (ids, side) => ids.forEach((id, index) => {
    const b = cfg.buttons[id];
    if ( !b || b.action === "hidden" ) return;
    let pts;
    if ( side === "lower" ) pts = LOWER_SHAPES[index];
    else {
      pts = SHAPES[index][0];
      if ( side === "right" ) pts = mirror(pts);
      pts = clearHub(pts, side);
    }
    const name = b.label || L(ACTIONS[b.action]);
    drawings.push(button(polygon(pts), name, { action: b.action, uuid: b.uuid || "" }, t,
      { size: side === "lower" ? 16 : 21 }));
  });
  add(LEFT, "left");
  add(RIGHT, "right");
  add(LOWER, "lower");
  if ( cfg.layout.tips !== false ) {
    drawings.push(polygon([[400, 792], [1200, 792], [1238, 868], [362, 868]], {
      fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: t.colors.panel, fillAlpha: 0.18,
      strokeWidth: 2, strokeColor: t.colors.panel, strokeAlpha: 0.7,
      text: "{tip}", fontFamily: t.body, fontSize: 18 * S, textColor: t.colors.text, sort: 5, locked: true,
      flags: { [MODULE_ID]: { mcBuilt: true, mcLive: true, mcStyle: { spacing: 0 } } }
    }));
  }
  return { drawings, tiles: [] };
}

/** Cards in a row for the squad or the fleet: portrait tile, name, a line of detail and live vitals. */
function cardsPlan(actors, t, { title, sub, vitals, empty, imageOf = a => a.img }) {
  const subOf = typeof sub === "function" ? sub : () => sub;
  const drawings = pageChrome(title, t);
  const tiles = [];
  const n = Math.min(actors.length, 6);
  if ( !n ) drawings.push(text(300, 400, 1000, 60, empty, t, { size: 20 }));
  const gap = 24;
  const cardW = Math.min(300, (1400 - (gap * (n - 1))) / Math.max(n, 1));
  const left = 800 - (((cardW * n) + (gap * (n - 1))) / 2);
  actors.slice(0, n).forEach((actor, i) => {
    const x = left + (i * (cardW + gap)), y = 170;
    const h = 500;
    const open = { action: "document", uuid: actor.uuid };
    // Card frame: clicking anywhere on the card opens the sheet.
    drawings.push(polygon([[x, y], [x + cardW - 22, y], [x + cardW, y + 22], [x + cardW, y + h], [x, y + h]], {
      fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: t.colors.panel, fillAlpha: 0.2,
      strokeWidth: 3, strokeColor: t.colors.panel, strokeAlpha: 0.85, sort: 1, locked: true,
      flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: open } }
    }));
    const img = imageOf(actor);
    const size = cardW - 40;
    if ( img ) tiles.push({
      texture: { src: img, fit: "cover" }, x: (x + 20) * S, y: (y + 20) * S, width: size * S, height: Math.min(size, 300) * S,
      sort: 2, locked: true, flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: open } }
    });
    const ty = y + 40 + Math.min(size, 300);
    drawings.push(text(x + 10, ty, cardW - 20, 40, "{name}", t, { size: 22, font: "display", actor: actor.uuid, live: true, trigger: open }));
    drawings.push(text(x + 10, ty + 44, cardW - 20, 56, subOf(actor), t, { size: 14, actor: actor.uuid, live: true, trigger: open }));
    drawings.push(text(x + 10, ty + 108, cardW - 20, 70, vitals, t, { size: 16, font: "display", actor: actor.uuid, live: true, trigger: open }));
  });
  return { drawings, tiles };
}

function squadPlan(t) {
  const plan = cardsPlan(squadMembers(t.cfg), t, {
    title: label("Squad"),
    sub: "{species}\n{class}",
    vitals: `${L("ME5E.MCScene.HP")} {hp}/{hpMax}   ${L("ME5E.MC.AC")} {ac}\n${L("ME5E.MCScene.Shields")} {shields}/{shieldsMax}`,
    empty: L("ME5E.MCScene.NoSquad"),
    imageOf: a => (t.cfg.squad.portrait === "token" ? a.prototypeToken?.texture?.src : null) || a.img
  });
  plan.drawings.push(gmButton(1380, 40, 180, L("ME5E.MCScene.Rebuild"), { action: "rebuild" }, t));
  plan.drawings.push(gmButton(1180, 40, 180, L("ME5E.MCScene.Customize"), { action: "customize", tab: "squad" }, t));
  return plan;
}

function shipPlan(t) {
  const plan = cardsPlan(fleet(t.cfg), t, {
    title: label("Ship"),
    sub: a => {
      const kind = a.getFlag?.(MODULE_ID, "vehicle")?.class ?? a.system?.traits?.size ?? "";
      const tag = t.cfg.fleet.taglines?.[a.id] || String(kind).replace(/(^|[\s-])(\w)/g, (m, p, c) => p + c.toUpperCase());
      return [(a.uuid === t.cfg.shipUuid) ? L("ME5E.MC.Ship.Primary") : "", tag].filter(Boolean).join(" · ");
    },
    vitals: `${L("ME5E.MCScene.Hull")} {hp}/{hpMax}\n${L("ME5E.MC.AC")} {ac}`,
    empty: L("ME5E.MCScene.NoShip"),
    imageOf: a => t.cfg.fleet.images?.[a.id] || a.img
  });
  plan.drawings.push(gmButton(1380, 40, 180, L("ME5E.MCScene.Rebuild"), { action: "rebuild" }, t));
  plan.drawings.push(gmButton(1180, 40, 180, L("ME5E.MCScene.Customize"), { action: "customize", tab: "ship" }, t));
  return plan;
}

/** The width of a line of text in stage pixels. */
function measure(value, font, size, spacing = 0) {
  try {
    const style = new PIXI.TextStyle({ fontFamily: font, fontSize: size * S, letterSpacing: spacing * S });
    return PIXI.TextMetrics.measureText(value, style).width / S;
  } catch(err) {
    return value.length * ((size * 0.82) + spacing);
  }
}

function galaxyPlan(t) {
  const data = readData();
  const ctx = buildGalaxyContext(data, { isGM: true, state: {} });
  const drawings = pageChrome(ctx.title || L("ME5E.Galaxy.Title"), t);
  const tiles = [];
  const hot = t.colors.hover;
  if ( data.background ) tiles.push({
    texture: { src: data.background, fit: "cover" }, x: MAP.x * S, y: MAP.y * S, width: MAP.w * S, height: MAP.h * S,
    sort: 0, locked: true, flags: { [MODULE_ID]: { mcBuilt: true } }
  });
  for ( const r of ctx.regions ) {
    const trigger = { action: "galaxyNode", node: r.id };
    drawings.push(ellipse(r.x, r.y, r.rx, r.ry, {
      fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: r.color || t.colors.panel, fillAlpha: 0.12,
      strokeWidth: 2, strokeColor: r.color || t.colors.panel, strokeAlpha: 0.5, hidden: r.hidden, sort: 2, locked: true,
      flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: trigger } }
    }));
    drawings.push(text(r.x - 150, r.y - 14, 300, 28, r.name.toUpperCase(), t, { size: 13, font: "display", spacing: 2, trigger, sort: 6 }));
  }
  if ( ctx.style.lanes !== "hidden" ) for ( const l of ctx.links ) {
    const a = ctx.nodes.find(nd => nd.id === l.a), b = ctx.nodes.find(nd => nd.id === l.b);
    const current = (data.current === l.a) || (data.current === l.b);
    drawings.push(polygon([[l.x1, l.y1], [l.x2, l.y2]], {
      fillType: CONST.DRAWING_FILL_TYPES.NONE, strokeWidth: current ? 3 : 2,
      strokeColor: current ? hot : "#9cc8ff", strokeAlpha: current ? 0.8 : 0.35,
      hidden: !!(a?.hidden || b?.hidden), sort: 3, locked: true, flags: { [MODULE_ID]: { mcBuilt: true } }
    }));
  }
  const labelsOn = ctx.style.labels !== "off";
  for ( const nd of ctx.nodes ) {
    const trigger = { action: "galaxyNode", node: nd.id };
    const r = Math.max(nd.r, 6);
    const color = nd.isCurrent ? hot : (nd.color || "#e6f3ff");
    if ( nd.isCluster ) drawings.push(ellipse(nd.x, nd.y, r * 0.9, r * 0.9, {
      fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: color, fillAlpha: 0.12, strokeWidth: 0, strokeAlpha: 0,
      hidden: nd.hidden, sort: 4, locked: true, flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: trigger } }
    }));
    if ( nd.img ) tiles.push({
      texture: { src: nd.img }, x: (nd.x - nd.imgR) * S, y: (nd.y - nd.imgR) * S, width: nd.imgD * S, height: nd.imgD * S,
      hidden: nd.hidden, sort: 5, locked: true, flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: trigger } }
    });
    const dot = nd.img ? nd.imgR : Math.min(nd.isCluster ? 5 : r, 9);
    drawings.push(ellipse(nd.x, nd.y, dot + 2, dot + 2, {
      fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: color, fillAlpha: nd.img ? 0 : 0.95,
      strokeWidth: 3, strokeColor: color, strokeAlpha: 0.6, hidden: nd.hidden, sort: 5, locked: true,
      flags: { [MODULE_ID]: { mcBuilt: true, mcTrigger: trigger } }
    }));
    if ( !labelsOn && !nd.isCurrent ) continue;
    // Drawing text is centred in its box, so size the box to the label and place it beside the marker.
    const lines = [nd.name.toUpperCase(), ...(nd.isCurrent ? [ctx.hereLabel.toUpperCase()] : [])];
    const lw = Math.max(...lines.map(l => measure(l, t.display, 12, 1.5))) + 6;
    const lx = nd.labelAnchor === "end" ? nd.x + nd.labelX - lw : nd.labelAnchor === "middle" ? nd.x - (lw / 2) : nd.x + nd.labelX;
    const lh = lines.length > 1 ? 34 : 20;
    const d = text(lx, nd.y + nd.labelY - (lh / 2), lw, lh, lines.join("\n"), t,
      { size: 12, font: "display", spacing: 1.5, trigger, sort: 6, color: nd.isCurrent ? hot : t.colors.text });
    d.hidden = nd.hidden;
    drawings.push(d);
  }
  drawings.push(text(1150, 160, 400, 260, L("ME5E.MCScene.Galaxy.Hint"), t, { size: 16 }));
  drawings.push(gmButton(1380, 40, 180, L("ME5E.MCScene.Galaxy.Edit"), { action: "galaxyEdit" }, t));
  drawings.push(gmButton(1180, 40, 180, L("ME5E.MCScene.Galaxy.Add"), { action: "galaxyAdd" }, t));
  // GMs can drag a location's marker with the Drawings tool to move it.
  for ( const d of drawings ) if ( d.flags?.[MODULE_ID]?.mcTrigger?.action === "galaxyNode" ) d.locked = false;
  return { drawings, tiles };
}

const PLANS = { menu: menuPlan, character: squadPlan, ship: shipPlan, galaxy: galaxyPlan };
const NAMES = { menu: () => getMcConfig().title || label("Title"), character: () => label("Squad"), ship: () => label("Ship"), galaxy: () => L("ME5E.Galaxy.Title") };

async function sceneFolder() {
  const name = label("Title");
  return game.folders.find(f => (f.type === "Scene") && f.getFlag(MODULE_ID, "mcFolder"))
    ?? Folder.create({ name, type: "Scene", color: "#1c3d5e", flags: { [MODULE_ID]: { mcFolder: true } } });
}

/**
 * Build (or rebuild) the Mission Computer scenes. A rebuild replaces only what was built, so tiles and
 * drawings the GM added stay put.
 * @param {object} [options]
 * @param {string[]} [options.pages]   Which parts: "menu", "character", "ship", "galaxy". Each part's scenes are
 *                                      redrawn, and a part with no scene gets one.
 * @param {Scene[]} [options.scenes]   Only redraw these scenes.
 * @returns {Promise<Scene[]>}
 */
const LEVEL_ID = "defaultLevel0000";
const BG_COLOR = "#020812";

/** Give a Mission Computer scene its art, unless the GM has set a background of their own. */
async function ensureBackground(scene, page) {
  const level = scene.firstLevel ?? scene.levels?.contents?.[0];
  if ( !level ) {
    return scene.createEmbeddedDocuments("Level", [{ _id: LEVEL_ID, name: scene.name,
      background: { src: ART(page), color: BG_COLOR } }], { keepId: true });
  }
  if ( level.background?.src ) return;
  return level.update({ "background.src": ART(page), "background.color": BG_COLOR });
}

let buildQueue = Promise.resolve();

export function buildMissionComputerScenes(options = {}) {
  // One build at a time, so two never delete and recreate the same scene's pieces at once.
  const run = buildQueue.then(() => buildScenes(options));
  buildQueue = run.catch(() => null);
  return run;
}

async function buildScenes({ pages = PAGES, scenes: only = null } = {}) {
  if ( !game.user.isGM ) return [];
  pages = pages.filter(p => PAGES.includes(p));
  const t = theme();
  const built = [];
  let folder = null;
  if ( only ) pages = [...new Set(only.map(s => sceneMode(s)))].filter(p => pages.includes(p));
  for ( const page of pages ) {
    const scenes = only ? only.filter(s => sceneMode(s) === page) : game.scenes.filter(s => isCanvasScene(s) && (sceneMode(s) === page));
    if ( !scenes.length && !only ) {
      folder ??= await sceneFolder();
      const scene = await Scene.create({
        name: NAMES[page](), navName: NAMES[page](), navigation: true, navOrder: -100 + PAGES.indexOf(page),
        folder: folder?.id, width: W, height: H, padding: 0,
        // Foundry 14 keeps the background on the scene's level; the old top-level "background" key is ignored.
        levels: [{ _id: LEVEL_ID, name: NAMES[page](), background: { src: ART(page), color: BG_COLOR } }],
        initialLevel: LEVEL_ID,
        grid: { type: CONST.GRID_TYPES.GRIDLESS }, tokenVision: false,
        environment: { darknessLevel: 0 },
        ownership: { default: OWN() },
        flags: { [MODULE_ID]: { missionComputer: page, mcCanvas: true } }
      }, { me5eBuild: true });
      if ( scene ) scenes.push(scene);
    }
    for ( const scene of scenes ) built.push(await buildOne(scene, page, t));
  }
  return built;
}

/** Draw one scene's part of the Mission Computer, replacing what was drawn before. */
async function buildOne(scene, page, t) {
  await ensureBackground(scene, page);
  const plan = PLANS[page](t);
  await clearBuilt(scene);
  if ( plan.tiles.length ) await scene.createEmbeddedDocuments("Tile", plan.tiles);
  if ( plan.drawings.length ) await scene.createEmbeddedDocuments("Drawing", plan.drawings);
  return scene;
}

/** Remove the tiles and drawings a build made, leaving the GM's own. */
async function clearBuilt(scene) {
  const oldDrawings = scene.drawings.filter(d => flagOf(d, "mcBuilt")).map(d => d.id);
  const oldTiles = scene.tiles.filter(d => flagOf(d, "mcBuilt")).map(d => d.id);
  if ( oldDrawings.length ) await scene.deleteEmbeddedDocuments("Drawing", oldDrawings);
  if ( oldTiles.length ) await scene.deleteEmbeddedDocuments("Tile", oldTiles);
}

/* -------------------------------------------- */
/*  Tile and drawing configuration              */
/* -------------------------------------------- */

function injectTriggerField(app, html) {
  if ( !game.user.isGM ) return;
  const root = html instanceof HTMLElement ? html : html?.[0] ?? app.element;
  const tab = root?.querySelector('.tab[data-tab="position"]') ?? root?.querySelector("form .tab, form");
  if ( !tab || tab.querySelector(".me5e-mc-trigger") ) return;
  const doc = app.document;
  const current = flagOf(doc, "mcTrigger") ?? {};
  if ( current.action === "galaxyNode" ) return;
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const options = Object.entries(triggerChoices())
    .map(([value, name]) => `<option value="${value}" ${value === (current.action ?? "") ? "selected" : ""}>${esc(name)}</option>`).join("");
  const field = document.createElement("fieldset");
  field.className = "me5e-mc-trigger";
  field.innerHTML = `
    <legend>${esc(L("ME5E.MCScene.Trigger.Legend"))}</legend>
    <div class="form-group">
      <label>${esc(L("ME5E.MCScene.Trigger.Action"))}</label>
      <div class="form-fields"><select name="flags.${MODULE_ID}.mcTrigger.action">${options}</select></div>
    </div>
    <div class="form-group">
      <label>${esc(L("ME5E.MCScene.Trigger.Document"))}</label>
      <div class="form-fields"><input type="text" name="flags.${MODULE_ID}.mcTrigger.uuid" value="${esc(current.uuid ?? "")}"
        placeholder="${esc(L("ME5E.MC.Config.DropHere"))}"></div>
    </div>
    <p class="hint">${esc(L("ME5E.MCScene.Trigger.Hint"))}</p>`;
  const input = field.querySelector("input");
  input.addEventListener("drop", event => {
    event.preventDefault();
    const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    const uuid = data?.uuid ?? (data?.pack && data?.id ? `Compendium.${data.pack}.${data.id}` : null);
    if ( !uuid ) return;
    input.value = uuid;
    field.querySelector("select").value = "document";
  });
  tab.append(field);
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/* ---------- older Mission Computer scenes ---------- */

/** Does this scene have the Mission Computer drawn on it yet? */
const isDrawn = scene => scene.drawings.some(d => flagOf(d, "mcBuilt"));

/**
 * Bring a Mission Computer scene that isn't drawn on the canvas (one from before 0.29, or imported from the
 * ME5e Scenes compendium) up to date: it becomes that part's scene, sized and drawn like the built ones. If the
 * part already has a scene, it's a duplicate instead: it leaves the navigation bar and stops being part of the
 * Mission Computer, and nothing is deleted.
 * @returns {Promise<"drawn"|"retired"|null>}
 */
async function adoptScene(scene) {
  const page = sceneMode(scene);
  if ( !page ) return null;
  if ( !isCanvasScene(scene) ) {
    const taken = game.scenes.some(s => (s !== scene) && isCanvasScene(s) && (sceneMode(s) === page));
    if ( taken ) {
      await scene.update({ navigation: false, [`flags.${MODULE_ID}.missionComputer`]: "", [`flags.${MODULE_ID}.mcRetired`]: page });
      return "retired";
    }
    await scene.update({ width: W, height: H, padding: 0, "grid.type": CONST.GRID_TYPES.GRIDLESS, [`flags.${MODULE_ID}.mcCanvas`]: true });
  }
  if ( isDrawn(scene) ) {
    await ensureBackground(scene, page);
    return null;
  }
  await buildMissionComputerScenes({ scenes: [scene] });
  return "drawn";
}

/** Bring every Mission Computer scene in the world up to date, and say which old ones were set aside. */
async function adoptAll() {
  const retired = [];
  for ( const scene of game.scenes.filter(s => sceneMode(s)) ) {
    try { if ( (await adoptScene(scene)) === "retired" ) retired.push(scene.name); }
    catch(err) { console.warn(`${MODULE_ID} | Mission Computer scene ${scene.name}`, err); }
  }
  if ( retired.length ) ui.notifications?.info(game.i18n.format("ME5E.MCScene.Retired", { names: retired.join(", ") }), { permanent: true });
}

const rebuildGalaxy = foundry.utils.debounce(() => buildMissionComputerScenes({ pages: ["galaxy"] }), 400);
const rebuildAll = foundry.utils.debounce(() => buildMissionComputerScenes({
  pages: PAGES.filter(p => game.scenes.some(s => isCanvasScene(s) && (sceneMode(s) === p)))
}), 400);

export function registerMissionComputerScenes() {
  game.settings.register(MODULE_ID, "mcScenesBuilt", { scope: "world", config: false, type: Boolean, default: false });

  Hooks.once("setup", patchDrawings);

  // Choosing a part in a scene's configuration makes that scene the part: it is sized and drawn to match.
  Hooks.on("preUpdateScene", (scene, changes, options) => {
    const key = `flags.${MODULE_ID}.missionComputer`;
    if ( !foundry.utils.hasProperty(changes, key) ) return;
    const to = PAGES.includes(foundry.utils.getProperty(changes, key)) ? foundry.utils.getProperty(changes, key) : null;
    const from = sceneMode(scene);
    if ( to === from ) return;
    options.me5eMode = { from, to };
    if ( !to ) return foundry.utils.setProperty(changes, `flags.${MODULE_ID}.mcCanvas`, false);
    Object.assign(changes, { width: W, height: H, padding: 0 });
    foundry.utils.setProperty(changes, `flags.${MODULE_ID}.mcCanvas`, true);
  });
  Hooks.on("updateScene", async (scene, changes, options, userId) => {
    const change = options.me5eMode;
    if ( !change || (userId !== game.user.id) || !game.user.isGM ) return;
    try {
      if ( change.to ) await buildMissionComputerScenes({ scenes: [scene] });
      else await clearBuilt(scene);
    } catch(err) { console.warn(`${MODULE_ID} | Mission Computer scene`, err); }
  });
  // On the Galaxy Map, a GM dragging a location's marker with the Drawings tool moves the location.
  Hooks.on("preUpdateDrawing", (doc, changes, options) => {
    if ( (flagOf(doc, "mcTrigger")?.action !== "galaxyNode") || !(("x" in changes) || ("y" in changes)) ) return;
    (options.me5eFrom ??= {})[doc.id] = { x: doc.x, y: doc.y };
  });
  Hooks.on("updateDrawing", (doc, changes, options, userId) => {
    const from = options.me5eFrom?.[doc.id];
    if ( !from || (userId !== game.user.id) || !game.user.isGM ) return;
    const node = flagOf(doc, "mcTrigger").node;
    // Several pieces of one location dragged together move it once.
    const moved = (options.me5eMoved ??= new Set());
    if ( moved.has(node) ) return;
    moved.add(node);
    moveNode(node, (doc.x - from.x) / S, (doc.y - from.y) / S);
  });
  // A Mission Computer scene imported from the compendium or a world export gets drawn (or set aside as a duplicate).
  Hooks.on("createScene", async (scene, options, userId) => {
    if ( options.me5eBuild || (userId !== game.user.id) || !game.user.isGM || !sceneMode(scene) ) return;
    try {
      if ( (await adoptScene(scene)) === "retired" ) ui.notifications?.info(game.i18n.format("ME5E.MCScene.Retired", { names: scene.name }));
    } catch(err) { console.warn(`${MODULE_ID} | Mission Computer scene`, err); }
  });
  Hooks.on("renderTileConfig", injectTriggerField);
  Hooks.on("renderDrawingConfig", injectTriggerField);

  Hooks.on("refreshDrawing", drawing => {
    if ( !drawing.text || !isLive(drawing.document) ) return;
    const value = liveText(drawing.document.text, drawing.document);
    if ( drawing.text.text !== value ) drawing.text.text = value;
  });

  Hooks.on("canvasReady", () => {
    hovered = null;
    document.body.classList.remove("me5e-mc-hover");
    bindCanvas();
    startTips();
    if ( isCanvasScene(canvas.scene) ) setTimeout(fitView, 50);
  });
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitView, 200);
  });
  Hooks.on("collapseSidebar", () => setTimeout(fitView, 250));

  // Live text follows the actors it shows and the Mission Computer's settings.
  Hooks.on("updateActor", () => refreshLive());
  Hooks.on("updateItem", item => (item.parent?.documentName === "Actor") && refreshLive());
  Hooks.on("updateUser", () => refreshLive());
  Hooks.on("updateSetting", setting => {
    if ( setting.key === `${MODULE_ID}.mcConfig` ) {
      refreshLive();
      // Button labels, actions and colors are drawn on the scenes, so redraw them.
      if ( (game.user === game.users.activeGM) && game.scenes.some(s => isCanvasScene(s)) ) rebuildAll();
    }
    // The GM's galaxy map edits show up on the Galaxy Map scene.
    if ( (setting.key === `${MODULE_ID}.galaxyMap`) && game.user === game.users.activeGM ) {
      if ( game.scenes.some(s => isCanvasScene(s) && (sceneMode(s) === "galaxy")) ) rebuildGalaxy();
    }
  });

  Hooks.once("ready", async () => {
    const module = game.modules.get(MODULE_ID);
    if ( module ) module.api = Object.assign(module.api ?? {}, { buildMissionComputerScenes });
    if ( game.user !== game.users.activeGM ) return;
    // Older Mission Computer scenes become real ones; scenes built by 0.29.0 get the art they were missing.
    await adoptAll();
    // First run: the GM gets the Mission Computer scenes built for them, once.
    if ( !game.settings.get(MODULE_ID, "mcScenesBuilt") ) {
      try {
        if ( !game.scenes.some(s => isCanvasScene(s)) ) {
          await buildMissionComputerScenes();
          ui.notifications?.info(L("ME5E.MCScene.Built"));
        }
        await game.settings.set(MODULE_ID, "mcScenesBuilt", true);
      } catch(err) {
        console.error(`${MODULE_ID} | building Mission Computer scenes`, err);
      }
    }
    // Then land on the Mission Computer, like everyone else.
    if ( !game.settings.get(MODULE_ID, "landOnMissionComputer") || isLandingScene(canvas?.scene) ) return;
    sceneFor("menu")?.view();
  });
}

/** Internals, for tests. */
export const _testing = { hits, inPolygon, liveText, clearHub, triggerOf, fireTrigger, showGalaxyNode };
