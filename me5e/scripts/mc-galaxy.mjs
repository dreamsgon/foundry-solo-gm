/**
 * Mission Computer: Galaxy Map page.
 * A GM-editable star chart. Players see every location the GM has not hidden.
 * Map data lives in the world setting "galaxyMap"; coordinates are stage pixels
 * inside MAP (the SVG viewBox), so no conversion is needed when rendering.
 */
import { MODULE_ID } from "./constants.mjs";

export const GALAXY_PAGE_TITLE_KEY = "ME5E.Galaxy.Title";

/** The map frame in stage pixels. */
export const MAP = { x: 40, y: 140, w: 1080, h: 650 };
const PAD = 22;
const KINDS = ["cluster", "system", "planet", "station", "relay", "region"];
const KIND_RADIUS = { cluster: 20, system: 7, planet: 6, station: 7, relay: 9, region: 0 };
const SIZES = { small: 0.75, medium: 1, large: 1.45, huge: 2.1 };
const LABEL_SIDES = ["auto", "left", "right", "above", "below"];
const LANES = ["dashed", "solid", "hidden"];
const LABEL_MODES = ["always", "hover", "off"];
const LABEL_SIZES = ["small", "medium", "large"];
const REGION_MIN = 30, REGION_MAX = 500;
const MAX_NODES = 500;

export const DEFAULT_STYLE = {
  title: "", tint: "", stars: 800, arms: 3, core: true, rings: true,
  lanes: "dashed", labels: "always", labelSize: "medium", hereLabel: ""
};

const n = (id, name, kind, x, y, description) =>
  ({ id, name, kind, x, y, color: "", description, scene: "", journal: "", hidden: false });

export const DEFAULT_GALAXY = {
  nodes: [
    n("citadel", "The Citadel", "station", 590, 462, "The great station at the heart of the Widow system, where the Council sits and nearly every species keeps an embassy. Politics, trade and rumor all pass through its wards."),
    n("serpent", "Serpent Nebula", "cluster", 462, 372, "A dense, glowing nebula that wraps around the Widow system. Its gas veils the Citadel's approaches and makes the region easy to defend."),
    n("sol", "Sol System", "system", 905, 648, "Humanity's birthplace and its most important system, home to Earth and the long-established Alliance shipyards."),
    n("local", "Local Cluster", "cluster", 985, 548, "The cluster that holds Sol. Humanity's oldest colonies cling close to home here."),
    n("exodus", "Exodus Cluster", "cluster", 832, 452, "An early expansion zone settled by humans soon after the relays opened. Many of the oldest colonies lie within it."),
    n("attican", "Attican Traverse", "cluster", 742, 298, "A wide frontier region on the edge of Council space, where colonies, traders and less lawful interests crowd together."),
    n("horse", "Horse Head Nebula", "cluster", 962, 330, "A dark, dust-heavy nebula far out on the rim, quiet and little visited."),
    n("hades", "Hades Gamma", "cluster", 520, 232, "A remote cluster north of the Citadel, better known for its rumors and its isolation than for any thriving settlement."),
    n("skyllian", "Skyllian Verge", "cluster", 330, 282, "A frontier region where human colonies sit within easy reach of the Terminus Systems, and under constant threat from raiders."),
    n("terminus", "Terminus Systems", "cluster", 202, 430, "The lawless expanse outside Council jurisdiction. Mercenaries, pirates and warlords carve out their own territories here."),
    n("omega", "Omega (Sahrabarik)", "station", 240, 536, "A sprawling station-city built into a hollowed asteroid in the Sahrabarik system. It has no law but whoever currently rules it."),
    n("tuchanka", "Tuchanka (Krogan DMZ)", "planet", 478, 590, "The krogan homeworld, a wrecked, irradiated world that lies inside the demilitarized zone between Council space and the Terminus."),
    n("kepler", "Kepler Verge", "cluster", 358, 672, "A fringe region along the southern edge of explored space, thinly settled and rarely patrolled."),
    n("annos", "Annos Basin", "cluster", 542, 702, "A broad region south of the Citadel that links the Council's worlds to the quieter southern frontier."),
    n("hawking", "Hawking Eta", "cluster", 140, 676, "A distant, little-charted cluster at the far rim of the Terminus. Few crews go there by choice."),
    n("palaven", "Palaven (Apien Crest)", "planet", 702, 574, "The turian homeworld in the Apien Crest, a hard world with weak magnetic shielding and an equally hard society."),
    n("thessia", "Thessia (Athena Nebula)", "planet", 700, 424, "The asari homeworld, set in the Athena Nebula and long regarded as a center of culture and learning."),
    n("rannoch", "Rannoch (Perseus Veil)", "planet", 668, 184, "The quarian and geth homeworld, hidden beyond the Perseus Veil. The quarians were driven off it, and have never stopped wanting it back."),
    n("shrike", "Shrike Abyssal", "cluster", 884, 214, "A dim, treacherous stretch of space on the far rim, charted poorly and avoided by sensible pilots."),
    n("artemis", "Artemis Tau", "cluster", 770, 738, "A cluster on the southern approach to Sol, a useful waypoint for ships travelling between human space and the Council's worlds.")
  ],
  links: [
    ["citadel", "serpent"], ["citadel", "thessia"], ["citadel", "palaven"], ["citadel", "exodus"],
    ["citadel", "hades"], ["citadel", "tuchanka"], ["exodus", "attican"], ["exodus", "local"],
    ["local", "sol"], ["sol", "artemis"], ["artemis", "annos"], ["annos", "palaven"],
    ["annos", "kepler"], ["kepler", "tuchanka"], ["kepler", "hawking"], ["hawking", "terminus"],
    ["terminus", "omega"], ["omega", "tuchanka"], ["terminus", "skyllian"], ["skyllian", "hades"],
    ["hades", "rannoch"], ["rannoch", "attican"], ["attican", "horse"], ["horse", "shrike"],
    ["shrike", "attican"]
  ],
  current: "citadel",
  background: ""
};

/* ---------- settings ---------- */

export function registerGalaxySettings() {
  game.settings.register(MODULE_ID, "galaxyMap", {
    name: "ME5E.Galaxy.Setting.Name",
    hint: "ME5E.Galaxy.Setting.Hint",
    scope: "world",
    config: false,
    type: Object,
    default: DEFAULT_GALAXY,
    onChange: () => {
      const app = foundry.applications.instances.get("me5e-mission-computer");
      if ( app?.rendered && app.page === "galaxy" ) app.render();
    }
  });
}

const clone = value => (globalThis.foundry?.utils?.deepClone ?? (v => JSON.parse(JSON.stringify(v))))(value);
const t = key => game.i18n.localize(key);
const f = (key, data) => game.i18n.format(key, data);

export function readData() {
  let data;
  try { data = game.settings.get(MODULE_ID, "galaxyMap"); } catch(err) { data = null; }
  data = clone(data ?? DEFAULT_GALAXY);
  if ( !Array.isArray(data.nodes) ) data.nodes = [];
  if ( !Array.isArray(data.links) ) data.links = [];
  data.current ??= null;
  data.background ??= "";
  data.style = normalizeStyle(data.style);
  return data;
}

const pick = (v, list, fallback) => list.includes(v) ? v : fallback;
const clampNum = (v, lo, hi, fallback) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : fallback;
};
const text = (v, max) => (typeof v === "string" ? v : "").trim().slice(0, max);
const flag = (v, fallback) => (typeof v === "boolean") ? v : fallback;

/** Validate a style object, filling defaults for anything missing or invalid. */
export function normalizeStyle(raw) {
  const o = (raw && typeof raw === "object") ? raw : {};
  const D = DEFAULT_STYLE;
  return {
    title: text(o.title, 80),
    tint: safeColor(o.tint),
    stars: clampNum(o.stars, 0, 1500, D.stars),
    arms: clampNum(o.arms, 2, 6, D.arms),
    core: flag(o.core, D.core),
    rings: flag(o.rings, D.rings),
    lanes: pick(o.lanes, LANES, D.lanes),
    labels: pick(o.labels, LABEL_MODES, D.labels),
    labelSize: pick(o.labelSize, LABEL_SIZES, D.labelSize),
    hereLabel: text(o.hereLabel, 40)
  };
}

function safeImg(v) {
  const s = text(v, 300);
  return /^\s*(javascript|data:text|vbscript):/i.test(s) ? "" : s;
}

/** Shared per-node field sanitizer (dialog, import). Returns null when unusable. */
function cleanNode(raw, fallbackId) {
  if ( !raw || typeof raw !== "object" ) return null;
  const id = String(raw.id ?? fallbackId ?? "").replace(/[^\w-]/g, "").slice(0, 40);
  if ( !id ) return null;
  const kind = pick(raw.kind, KINDS, "system");
  const nd = {
    id, name: text(raw.name, 120) || "?", kind,
    x: clampNum(raw.x, MAP.x + PAD, MAP.x + MAP.w - PAD, MAP.x + MAP.w / 2),
    y: clampNum(raw.y, MAP.y + PAD, MAP.y + MAP.h - PAD, MAP.y + MAP.h / 2),
    color: safeColor(raw.color), description: text(raw.description, 6000),
    scene: text(raw.scene, 200), journal: text(raw.journal, 200), hidden: !!raw.hidden,
    size: pick(raw.size, Object.keys(SIZES), "medium"),
    label: pick(raw.label, LABEL_SIDES, "auto"),
    img: safeImg(raw.img)
  };
  if ( kind === "region" ) {
    nd.rx = clampNum(raw.rx, REGION_MIN, REGION_MAX, 180);
    nd.ry = clampNum(raw.ry, REGION_MIN, REGION_MAX, 110);
  }
  return nd;
}

/** Validate an imported/parsed map. Returns a clean map or null if it is not a galaxy map. */
export function sanitizeGalaxy(raw) {
  if ( !raw || typeof raw !== "object" || !Array.isArray(raw.nodes) ) return null;
  const nodes = [], ids = new Set(), regions = new Set();
  for ( const r of raw.nodes.slice(0, MAX_NODES) ) {
    const nd = cleanNode(r);
    if ( !nd || ids.has(nd.id) ) continue;
    ids.add(nd.id); nodes.push(nd);
    if ( nd.kind === "region" ) regions.add(nd.id);
  }
  const links = [], seen = new Set();
  for ( const l of Array.isArray(raw.links) ? raw.links : [] ) {
    if ( !Array.isArray(l) ) continue;
    const a = String(l[0] ?? ""), b = String(l[1] ?? "");
    const key = [a, b].sort().join("|");
    if ( a === b || !ids.has(a) || !ids.has(b) || regions.has(a) || regions.has(b) || seen.has(key) ) continue;
    seen.add(key); links.push([a, b]);
  }
  return {
    nodes, links,
    current: ids.has(raw.current) ? raw.current : null,
    background: text(raw.background, 300),
    style: normalizeStyle(raw.style)
  };
}

export async function saveData(data) {
  try { await game.settings.set(MODULE_ID, "galaxyMap", data); }
  catch(err) { console.error(`${MODULE_ID} | galaxy map save failed`, err); ui.notifications?.error(String(err?.message ?? err)); }
}

/* ---------- procedural galaxy backdrop ---------- */

function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const starCache = new Map();
/** Deterministic spiral of star dots, grouped into three paths (size classes). */
export function buildStars(count = DEFAULT_STYLE.stars, armCount = DEFAULT_STYLE.arms) {
  count = clampNum(count, 0, 1500, DEFAULT_STYLE.stars);
  const arms = clampNum(armCount, 2, 6, DEFAULT_STYLE.arms);
  if ( !count ) return [];
  const key = `${count}|${arms}`;
  if ( starCache.has(key) ) return starCache.get(key);
  const rand = mulberry32(5150);
  const gauss = () => (rand() + rand() + rand() - 1.5) * 0.9;
  const cx = MAP.x + MAP.w / 2, cy = MAP.y + MAP.h / 2;
  const rx = MAP.w * 0.52, ry = MAP.h * 0.5;
  const tilt = -0.28, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
  const groups = [[], [], []];
  const push = (x, y, g) => {
    if ( x < MAP.x + 6 || x > MAP.x + MAP.w - 6 || y < MAP.y + 6 || y > MAP.y + MAP.h - 6 ) return;
    groups[g].push(`M${x.toFixed(0)} ${y.toFixed(0)}h0`);
  };
  const spiral = Math.round(count * 0.8);
  for ( let i = 0; i < spiral; i++ ) {
    const arm = i % arms;
    const r = Math.pow(rand(), 0.8);
    const theta = arm * (Math.PI * 2 / arms) + r * 4.1 + gauss() * (0.55 - r * 0.25);
    const px = Math.cos(theta) * r * rx + gauss() * 26 * (1 - r * 0.4);
    const py = Math.sin(theta) * r * ry + gauss() * 20 * (1 - r * 0.4);
    const q = rand();
    push(cx + px * cosT - py * sinT * 0.6, cy + py * cosT + px * sinT * 0.6, q > 0.93 ? 2 : q > 0.6 ? 1 : 0);
  }
  for ( let i = spiral; i < count; i++ ) push(MAP.x + rand() * MAP.w, MAP.y + rand() * MAP.h, rand() > 0.9 ? 1 : 0);
  const out = [
    { d: groups[0].join(""), w: 1.3, o: 0.5 },
    { d: groups[1].join(""), w: 2, o: 0.7 },
    { d: groups[2].join(""), w: 3, o: 0.95 }
  ];
  if ( starCache.size > 8 ) starCache.clear();
  starCache.set(key, out);
  return out;
}

/* ---------- context ---------- */

const safeColor = c => (typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c.trim())) ? c.trim() : "";

/**
 * Pure data shaping. `resolve(uuid)` returns a document-like { name } or null.
 */
export function buildGalaxyContext(data, { isGM = false, state = {}, resolve = () => null } = {}) {
  const edit = !!(isGM && state.edit);
  const style = normalizeStyle(data.style);
  const nodesAll = data.nodes ?? [];
  const visibleAll = isGM ? nodesAll : nodesAll.filter(nd => !nd.hidden);
  const ids = new Set(visibleAll.map(nd => nd.id));
  const byId = new Map(visibleAll.map(nd => [nd.id, nd]));
  const kindOf = nd => pick(nd.kind, KINDS, "system");
  const selected = state.selected && ids.has(state.selected) ? state.selected : null;
  const linkFrom = edit && state.linkFrom && ids.has(state.linkFrom) && kindOf(byId.get(state.linkFrom)) !== "region" ? state.linkFrom : null;
  const current = data.current && ids.has(data.current) ? data.current : null;
  const hereLabel = style.hereLabel || t("ME5E.Galaxy.YouAreHere");

  const common = (nd, kind, x, y) => ({
    id: nd.id, name: nd.name || "?", kind, x, y,
    color: safeColor(nd.color), hidden: !!nd.hidden,
    isCurrent: nd.id === current, isSelected: nd.id === selected, isLinkFrom: nd.id === linkFrom,
    kindLabel: t(`ME5E.Galaxy.Kind.${kind}`)
  });

  const nodes = [], regions = [];
  for ( const nd of visibleAll ) {
    const kind = kindOf(nd);
    const x = Number(nd.x) || 0, y = Number(nd.y) || 0;
    if ( kind === "region" ) {
      regions.push({
        ...common(nd, kind, x, y),
        rx: clampNum(nd.rx, REGION_MIN, REGION_MAX, 180), ry: clampNum(nd.ry, REGION_MIN, REGION_MAX, 110)
      });
      continue;
    }
    const scale = SIZES[nd.size] ?? 1;
    const baseR = KIND_RADIUS[kind];
    const img = safeImg(nd.img);
    const r = baseR * scale;
    const er = img ? Math.max(r, 11) : r;           // effective marker radius
    const side = pick(nd.label, LABEL_SIDES, "auto");
    const dir = side === "auto" ? (x > MAP.x + MAP.w - 190 ? "left" : "right") : side;
    const off = (img ? er : (baseR > 12 ? r * 0.55 : r)) + 9;
    const lab = {
      right: { tx: off, ty: 0, anchor: "start" },
      left: { tx: -off, ty: 0, anchor: "end" },
      above: { tx: 0, ty: -(er + 14), anchor: "middle" },
      below: { tx: 0, ty: er + 12, anchor: "middle" }
    }[dir];
    nodes.push({
      ...common(nd, kind, x, y),
      r: Math.round(er * 10) / 10, scale, inner: Math.round(baseR * 0.55), orbitR: baseR + 4,
      hitR: Math.max(kind === "cluster" ? 26 : 16, Math.ceil(er) + 8),
      img, imgR: Math.round(er), imgD: Math.round(er) * 2, imgRing: Math.round(er) + 1.5,
      isCluster: kind === "cluster", isRelay: kind === "relay",
      isStation: kind === "station", isPlanet: kind === "planet", isSystem: kind === "system",
      labelX: lab.tx, labelY: lab.ty, labelAnchor: lab.anchor,
      hasScene: !!nd.scene, hasJournal: !!nd.journal
    });
  }

  const links = [];
  const seen = new Set();
  for ( const [a, b] of data.links ?? [] ) {
    const A = byId.get(a), B = byId.get(b);
    if ( !A || !B || a === b || kindOf(A) === "region" || kindOf(B) === "region" ) continue;
    const key = [a, b].sort().join("|");
    if ( seen.has(key) ) continue;
    seen.add(key);
    links.push({
      a, b, x1: Number(A.x), y1: Number(A.y), x2: Number(B.x), y2: Number(B.y),
      active: selected === a || selected === b
    });
  }

  let panel = null;
  if ( selected ) {
    const nd = byId.get(selected);
    const kind = kindOf(nd);
    const scene = nd.scene ? resolve(nd.scene) : null;
    const journal = nd.journal ? resolve(nd.journal) : null;
    const linked = links
      .filter(l => l.a === selected || l.b === selected)
      .map(l => byId.get(l.a === selected ? l.b : l.a))
      .map(o => ({ id: o.id, name: o.name }));
    panel = {
      id: nd.id, name: nd.name || "?", kindLabel: t(`ME5E.Galaxy.Kind.${kind}`),
      isRegion: kind === "region",
      description: nd.description ?? "",
      hidden: !!nd.hidden, isCurrent: nd.id === current,
      hasScene: !!scene && isGM, sceneName: scene?.name ?? "",
      hasJournal: !!journal, journalName: journal?.name ?? "",
      linked
    };
  }

  const list = [...nodes, ...regions].sort((p, q) => p.name.localeCompare(q.name))
    .map(nd => ({ id: nd.id, name: nd.name, kindLabel: nd.kindLabel, hidden: nd.hidden, isCurrent: nd.isCurrent }));

  const kindLegend = KINDS.map(k => ({
    kind: k, label: t(`ME5E.Galaxy.Kind.${k}`), isCluster: k === "cluster", isRelay: k === "relay",
    isStation: k === "station", isPlanet: k === "planet", isRegion: k === "region"
  }));

  const showBackdrop = !data.background;
  return {
    isGM, edit, linkMode: !!linkFrom,
    title: style.title, style, hereLabel,
    svgClass: `gx-lanes-${style.lanes} gx-labels-${style.labels} gx-ls-${style.labelSize}`,
    tintStyle: style.tint ? `--gx-tint: ${style.tint}` : "",
    viewBox: `${MAP.x} ${MAP.y} ${MAP.w} ${MAP.h}`,
    map: MAP,
    background: data.background || "",
    showCore: showBackdrop && style.core, showRings: showBackdrop && style.rings,
    stars: showBackdrop ? buildStars(style.stars, style.arms) : [],
    cx: MAP.x + MAP.w / 2, cy: MAP.y + MAP.h / 2,
    nodes, regions, links, panel, list, kindLegend,
    hasNodes: nodes.length + regions.length > 0
  };
}

export async function prepareGalaxyContext(app) {
  app.galaxy ??= { selected: null, edit: false, linkFrom: null };
  const isGM = !!game.user?.isGM;
  const resolve = uuid => { try { return fromUuidSync(uuid) ?? null; } catch(err) { return null; } };
  return buildGalaxyContext(readData(), { isGM, state: app.galaxy, resolve });
}

/* ---------- interaction ---------- */

const DialogV2 = () => foundry.applications.api.DialogV2;
const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

function pickFile(current, callback) {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  try { new FP({ type: "image", current, callback }).render(true); }
  catch(err) { console.warn(`${MODULE_ID} | FilePicker`, err); }
}

const opt = (value, current, label) => `<option value="${value}" ${value === current ? "selected" : ""}>${esc(label)}</option>`;
const row = (label, field, hint = "") => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${field}</div>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}</div>`;

async function nodeDialog(node, title) {
  const kinds = KINDS.map(k => opt(k, node.kind, t(`ME5E.Galaxy.Kind.${k}`))).join("");
  const sizes = Object.keys(SIZES).map(k => opt(k, node.size ?? "medium", t(`ME5E.Galaxy.Size.${k}`))).join("");
  const sides = LABEL_SIDES.map(k => opt(k, node.label ?? "auto", t(`ME5E.Galaxy.LabelSide.${k}`))).join("");
  const color = safeColor(node.color);
  const content = `<fieldset class="me5e-gx-form" style="display:grid;gap:8px;border:0;padding:0;margin:0">
    ${row(t("ME5E.Galaxy.Field.Name"), `<input type="text" name="name" value="${esc(node.name)}" autofocus required>`)}
    ${row(t("ME5E.Galaxy.Field.Kind"), `<select name="kind">${kinds}</select>`)}
    <div class="form-group"><label>${esc(t("ME5E.Galaxy.Field.Color"))}</label><div class="form-fields"><input type="color" name="color" value="${color || "#7fc4ff"}"><label class="checkbox"><input type="checkbox" name="defaultColor" ${color ? "" : "checked"}> ${esc(t("ME5E.Galaxy.Field.DefaultColor"))}</label></div></div>
    ${row(t("ME5E.Galaxy.Field.Size"), `<select name="size">${sizes}</select>`)}
    ${row(t("ME5E.Galaxy.Field.LabelSide"), `<select name="label">${sides}</select>`)}
    ${row(t("ME5E.Galaxy.Field.Img"), `<input type="text" name="img" value="${esc(node.img)}" placeholder="icons/svg/mystery-man.svg">`, t("ME5E.Galaxy.Field.ImgHint"))}
    ${row(t("ME5E.Galaxy.Field.RegionRx"), `<input type="number" name="rx" min="${REGION_MIN}" max="${REGION_MAX}" step="5" value="${clampNum(node.rx, REGION_MIN, REGION_MAX, 180)}">`, t("ME5E.Galaxy.Field.RegionHint"))}
    ${row(t("ME5E.Galaxy.Field.RegionRy"), `<input type="number" name="ry" min="${REGION_MIN}" max="${REGION_MAX}" step="5" value="${clampNum(node.ry, REGION_MIN, REGION_MAX, 110)}">`)}
    <div class="form-group stacked"><label>${esc(t("ME5E.Galaxy.Field.Description"))}</label><textarea name="description" rows="4">${esc(node.description)}</textarea></div>
    ${row(t("ME5E.Galaxy.Field.Scene"), `<input type="text" name="scene" value="${esc(node.scene)}" placeholder="Scene.xxxxxxxx">`)}
    ${row(t("ME5E.Galaxy.Field.Journal"), `<input type="text" name="journal" value="${esc(node.journal)}" placeholder="JournalEntry.xxxxxxxx">`)}
    ${row(t("ME5E.Galaxy.Field.Hidden"), `<input type="checkbox" name="hidden" ${node.hidden ? "checked" : ""}>`)}
  </fieldset>`;
  let out = null;
  try {
    out = await DialogV2().input({
      window: { title }, content, rejectClose: false,
      ok: { label: t("ME5E.Galaxy.Save"), icon: "fa-solid fa-check" }
    });
  } catch(err) { console.warn(`${MODULE_ID} | galaxy dialog`, err); }
  if ( !out ) return null;
  const kind = pick(out.kind, KINDS, "system");
  const res = {
    name: text(out.name, 120) || node.name || t("ME5E.Galaxy.NewNode"),
    kind,
    color: out.defaultColor ? "" : safeColor(out.color),
    size: pick(out.size, Object.keys(SIZES), "medium"),
    label: pick(out.label, LABEL_SIDES, "auto"),
    img: safeImg(out.img),
    description: text(out.description, 6000),
    scene: text(out.scene, 200),
    journal: text(out.journal, 200),
    hidden: !!out.hidden
  };
  if ( kind === "region" ) {
    res.rx = clampNum(out.rx, REGION_MIN, REGION_MAX, 180);
    res.ry = clampNum(out.ry, REGION_MIN, REGION_MAX, 110);
  }
  return res;
}

async function styleDialog(style) {
  const sel = (name, list, cur, key) => `<select name="${name}">${list.map(k => opt(k, cur, t(`ME5E.Galaxy.${key}.${k}`))).join("")}</select>`;
  const content = `<fieldset class="me5e-gx-form" style="display:grid;gap:8px;border:0;padding:0;margin:0">
    ${row(t("ME5E.Galaxy.Style.Title"), `<input type="text" name="title" maxlength="80" value="${esc(style.title)}" placeholder="${esc(t("ME5E.Galaxy.Title"))}">`)}
    <div class="form-group"><label>${esc(t("ME5E.Galaxy.Style.Tint"))}</label><div class="form-fields"><input type="color" name="tint" value="${style.tint || "#2a6fb8"}"><label class="checkbox"><input type="checkbox" name="defaultTint" ${style.tint ? "" : "checked"}> ${esc(t("ME5E.Galaxy.Style.ThemeTint"))}</label></div></div>
    ${row(t("ME5E.Galaxy.Style.Stars"), `<input type="number" name="stars" min="0" max="1500" step="50" value="${style.stars}">`)}
    ${row(t("ME5E.Galaxy.Style.Arms"), `<input type="number" name="arms" min="2" max="6" step="1" value="${style.arms}">`)}
    ${row(t("ME5E.Galaxy.Style.Core"), `<input type="checkbox" name="core" ${style.core ? "checked" : ""}>`)}
    ${row(t("ME5E.Galaxy.Style.Rings"), `<input type="checkbox" name="rings" ${style.rings ? "checked" : ""}>`)}
    ${row(t("ME5E.Galaxy.Style.Lanes"), sel("lanes", LANES, style.lanes, "Lanes"))}
    ${row(t("ME5E.Galaxy.Style.Labels"), sel("labels", LABEL_MODES, style.labels, "Labels"))}
    ${row(t("ME5E.Galaxy.Style.LabelSize"), sel("labelSize", LABEL_SIZES, style.labelSize, "Size"))}
    ${row(t("ME5E.Galaxy.Style.HereLabel"), `<input type="text" name="hereLabel" maxlength="40" value="${esc(style.hereLabel)}" placeholder="${esc(t("ME5E.Galaxy.YouAreHere"))}">`)}
  </fieldset>`;
  let out = null;
  try {
    out = await DialogV2().input({
      window: { title: t("ME5E.Galaxy.Style.DialogTitle") }, content, rejectClose: false,
      ok: { label: t("ME5E.Galaxy.Save"), icon: "fa-solid fa-check" }
    });
  } catch(err) { console.warn(`${MODULE_ID} | galaxy style dialog`, err); }
  if ( !out ) return null;
  return normalizeStyle({
    title: out.title, tint: out.defaultTint ? "" : out.tint, stars: out.stars, arms: out.arms,
    core: !!out.core, rings: !!out.rings, lanes: out.lanes, labels: out.labels,
    labelSize: out.labelSize, hereLabel: out.hereLabel
  });
}

function exportMap(data) {
  const json = JSON.stringify(data, null, 2);
  try {
    if ( foundry.utils.saveDataToFile ) return foundry.utils.saveDataToFile(json, "application/json", "galaxy-map.json");
  } catch(err) { console.warn(`${MODULE_ID} | saveDataToFile`, err); }
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: "galaxy-map.json" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function importMap() {
  return new Promise(resolve => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: ".json,application/json" });
    input.addEventListener("change", async () => {
      try {
        const file = input.files?.[0];
        if ( !file ) return resolve(null);
        if ( file.size > 4e6 ) throw new Error("file too large");
        resolve(sanitizeGalaxy(JSON.parse(await file.text())) ?? false);
      } catch(err) { console.warn(`${MODULE_ID} | galaxy import`, err); resolve(false); }
    }, { once: true });
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.click();
  });
}

async function confirm(title, content) {
  try { return await DialogV2().confirm({ window: { title }, content: `<p>${content}</p>`, rejectClose: false }); }
  catch(err) { return false; }
}

function openJournal(uuid) {
  try {
    const doc = fromUuidSync(uuid);
    if ( !doc ) return;
    if ( doc.documentName === "JournalEntryPage" ) doc.parent.sheet.render(true, { pageId: doc.id });
    else doc.sheet.render(true);
  } catch(err) { console.warn(`${MODULE_ID} | open journal`, err); }
}

async function viewScene(app, uuid) {
  try {
    const scene = fromUuidSync(uuid);
    if ( !scene ) return ui.notifications?.warn(t("ME5E.Galaxy.SceneMissing"));
    // On a Mission Computer scene the new scene replaces this one; closing first would flash an empty canvas.
    if ( !app.embedded ) await app.close();
    await scene.view();
  } catch(err) { console.warn(`${MODULE_ID} | view scene`, err); }
}

async function dropData(event) {
  try {
    const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
    const d = TE?.getDragEventData?.(event);
    if ( d && Object.keys(d).length ) return d;
  } catch(err) { /* fall through */ }
  try { return JSON.parse(event.dataTransfer.getData("text/plain")); } catch(err) { return null; }
}

/* ---------- app-free GM commands ---------- */

const BLANK_NODE = () => ({ name: "", kind: "system", color: "", description: "", scene: "", journal: "", hidden: false, size: "medium", label: "auto", img: "" });
const clampPos = (x, y) => ({
  x: Math.round(Math.min(MAP.x + MAP.w - PAD, Math.max(MAP.x + PAD, x))),
  y: Math.round(Math.min(MAP.y + MAP.h - PAD, Math.max(MAP.y + PAD, y)))
});
const mutateData = async fn => { const data = readData(); const r = await fn(data); await saveData(data); return r; };

/** Look up a galaxy node by id. */
export function nodeById(id) { return readData().nodes.find(o => o.id === id) ?? null; }

/** Run one GM command (edit, delete, current, hidden, background, clear-background, settings, export, import, clear, reset). */
export async function galaxyCommand(act, id = null) {
  if ( !game.user?.isGM ) return;
  switch ( act ) {
    case "edit": {
      const nd = nodeById(id);
      if ( !nd ) return;
      const out = await nodeDialog(nd, t("ME5E.Galaxy.EditNode"));
      if ( out ) await mutateData(data => { const o = data.nodes.find(o => o.id === id); if ( o ) Object.assign(o, out); });
      return;
    }
    case "delete": {
      const nd = nodeById(id);
      if ( !nd ) return;
      if ( !(await confirm(t("ME5E.Galaxy.DeleteTitle"), f("ME5E.Galaxy.DeleteConfirm", { name: esc(nd.name) }))) ) return;
      await mutateData(data => {
        data.nodes = data.nodes.filter(o => o.id !== id);
        data.links = data.links.filter(([a, b]) => a !== id && b !== id);
        if ( data.current === id ) data.current = null;
      });
      return;
    }
    case "current": return void await mutateData(data => { data.current = id; });
    case "hidden": return void await mutateData(data => { const nd = data.nodes.find(o => o.id === id); if ( nd ) nd.hidden = !nd.hidden; });
    case "background": return pickFile(readData().background, path => mutateData(data => { data.background = path; }));
    case "clear-background": return void await mutateData(data => { data.background = ""; });
    case "settings": {
      const style = await styleDialog(readData().style);
      if ( style ) await mutateData(d => { d.style = style; });
      return;
    }
    case "export": return exportMap(readData());
    case "import": {
      const map = await importMap();
      if ( map === null ) return;
      if ( map === false ) return void ui.notifications?.error(t("ME5E.Galaxy.ImportInvalid"));
      if ( !(await confirm(t("ME5E.Galaxy.ImportTitle"), f("ME5E.Galaxy.ImportConfirm", { count: map.nodes.length }))) ) return;
      await saveData(map);
      return;
    }
    case "clear": {
      if ( !(await confirm(t("ME5E.Galaxy.ClearTitle"), esc(t("ME5E.Galaxy.ClearConfirm")))) ) return;
      const data = readData();
      await saveData({ nodes: [], links: [], current: null, background: data.background, style: data.style });
      return;
    }
    case "reset": {
      if ( !(await confirm(t("ME5E.Galaxy.ResetTitle"), esc(t("ME5E.Galaxy.ResetConfirm")))) ) return;
      await saveData(clone(DEFAULT_GALAXY));
    }
  }
}

/** Pick which locations a node has lanes to. */
export async function linkDialog(id) {
  if ( !game.user?.isGM ) return;
  const data = readData();
  const node = data.nodes.find(o => o.id === id);
  if ( !node || node.kind === "region" ) return;
  const linked = other => data.links.some(([a, b]) => (a === id && b === other) || (a === other && b === id));
  const others = data.nodes.filter(o => o.id !== id && o.kind !== "region")
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const boxes = others.map(o => `<label class="checkbox"><input type="checkbox" name="${esc(o.id)}" ${linked(o.id) ? "checked" : ""}> ${esc(o.name)}</label>`).join("");
  const content = `<p class="hint">${esc(t("ME5E.Galaxy.LinkHint"))}</p><div class="me5e-gx-form" style="display:grid;gap:4px;max-height:50vh;overflow:auto">${boxes}</div>`;
  let out = null;
  try {
    out = await DialogV2().input({
      window: { title: f("ME5E.Galaxy.LinkDialog", { name: node.name }) }, content, rejectClose: false,
      ok: { label: t("ME5E.Galaxy.Save"), icon: "fa-solid fa-check" }
    });
  } catch(err) { console.warn(`${MODULE_ID} | galaxy link dialog`, err); }
  if ( !out ) return;
  await mutateData(d => {
    d.links = d.links.filter(([a, b]) => a !== id && b !== id);
    for ( const o of others ) if ( out[o.id] ) d.links.push([id, o.id]);
  });
}

/** Add a node at a stage position; resolves to the new id or null. */
export async function addNodeAt(pos) {
  if ( !game.user?.isGM ) return null;
  const { x, y } = clampPos(Number(pos?.x) || 0, Number(pos?.y) || 0);
  const out = await nodeDialog(BLANK_NODE(), t("ME5E.Galaxy.NewNode"));
  if ( !out ) return null;
  const id = foundry.utils.randomID();
  let added = false;
  await mutateData(data => { if ( data.nodes.length < MAX_NODES ) { data.nodes.push({ id, ...out, x, y }); added = true; } });
  return added ? id : null;
}

/** Nudge a node by stage units. */
export async function moveNode(id, dx, dy) {
  if ( !game.user?.isGM || (!dx && !dy) ) return;
  const nd = nodeById(id);
  if ( !nd ) return;
  const { x, y } = clampPos(nd.x + (dx || 0), nd.y + (dy || 0));
  await mutateData(data => { const o = data.nodes.find(o => o.id === id); if ( o ) { o.x = x; o.y = y; } });
}

/** GM dialog with the map-wide tools. */
export async function mapToolsDialog() {
  if ( !game.user?.isGM ) return;
  const data = readData();
  const btn = (action, label, extra = {}) => ({ action, label, callback: () => action, ...extra });
  const buttons = [
    btn("settings", t("ME5E.Galaxy.MapStyle")),
    btn("background", t("ME5E.Galaxy.Background"))
  ];
  if ( data.background ) buttons.push(btn("clear-background", t("ME5E.Galaxy.ClearBackground")));
  buttons.push(
    btn("export", t("ME5E.Galaxy.Export")),
    btn("import", t("ME5E.Galaxy.Import")),
    btn("clear", t("ME5E.Galaxy.Clear")),
    btn("reset", t("ME5E.Galaxy.Reset")),
    btn("close", t("ME5E.Galaxy.CloseTools"), { default: true })
  );
  let act = null;
  try {
    act = await DialogV2().wait({ window: { title: t("ME5E.Galaxy.MapTools") }, content: "", buttons, rejectClose: false });
  } catch(err) { console.warn(`${MODULE_ID} | galaxy tools dialog`, err); }
  if ( !act || act === "close" ) return;
  await galaxyCommand(act);
}

export function activateGalaxy(app, root) {
  if ( !root ) return;
  const state = (app.galaxy ??= { selected: null, edit: false, linkFrom: null });
  state._abort?.abort();
  const ac = state._abort = new AbortController();
  const { signal } = ac;
  const isGM = !!game.user?.isGM;
  const edit = isGM && state.edit;
  const svg = root.querySelector("svg.gx-svg");
  let suppressClick = false;

  const select = id => { state.selected = id; app.render(); };
  const mutate = async fn => { const data = readData(); const r = await fn(data); await saveData(data); return r; };

  // Escape cancels link mode before the app can close.
  app.element?.addEventListener("keydown", event => {
    if ( event.key !== "Escape" || app.page !== "galaxy" ) return;
    if ( state.linkFrom ) { event.preventDefault(); event.stopPropagation(); state.linkFrom = null; app.render(); }
  }, { capture: true, signal });

  const toStage = event => {
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return {
      x: Math.round(Math.min(MAP.x + MAP.w - PAD, Math.max(MAP.x + PAD, pt.x))),
      y: Math.round(Math.min(MAP.y + MAP.h - PAD, Math.max(MAP.y + PAD, pt.y)))
    };
  };

  // Node interaction
  for ( const g of root.querySelectorAll(".gx-node, .gx-region") ) {
    const id = g.dataset.id;
    const isRegion = g.classList.contains("gx-region");
    const activate = () => {
      if ( suppressClick ) return;
      if ( edit && state.linkFrom ) {
        const from = state.linkFrom;
        if ( isRegion ) return;
        state.linkFrom = null;
        if ( from === id ) return app.render();
        return void mutate(data => {
          const i = data.links.findIndex(([a, b]) => (a === from && b === id) || (a === id && b === from));
          if ( i >= 0 ) data.links.splice(i, 1); else data.links.push([from, id]);
        });
      }
      select(id);
    };
    g.addEventListener("click", event => { event.stopPropagation(); activate(); }, { signal });
    g.addEventListener("keydown", event => {
      if ( event.key === "Enter" || event.key === " " ) { event.preventDefault(); activate(); }
    }, { signal });
    g.addEventListener("pointerenter", () => g.classList.add("is-hot"), { signal });
    g.addEventListener("pointerleave", () => g.classList.remove("is-hot"), { signal });

    if ( !edit ) continue;
    // Drag to move
    g.addEventListener("pointerdown", event => {
      if ( event.button !== 0 || state.linkFrom ) return;
      const start = { x: event.clientX, y: event.clientY };
      let moved = false, pos = null;
      try { g.setPointerCapture(event.pointerId); } catch(err) { /* ignore */ }
      const move = ev => {
        if ( !moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5 ) return;
        moved = true;
        g.classList.add("is-dragging");
        pos = toStage(ev);
        g.setAttribute("transform", `translate(${pos.x} ${pos.y})`);
        for ( const l of root.querySelectorAll(`line[data-a="${id}"]`) ) { l.setAttribute("x1", pos.x); l.setAttribute("y1", pos.y); }
        for ( const l of root.querySelectorAll(`line[data-b="${id}"]`) ) { l.setAttribute("x2", pos.x); l.setAttribute("y2", pos.y); }
      };
      const up = async () => {
        g.removeEventListener("pointermove", move);
        g.removeEventListener("pointerup", up);
        g.removeEventListener("pointercancel", up);
        g.classList.remove("is-dragging");
        if ( !moved || !pos ) return;
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 60);
        await mutate(data => { const nd = data.nodes.find(o => o.id === id); if ( nd ) { nd.x = pos.x; nd.y = pos.y; } });
      };
      g.addEventListener("pointermove", move);
      g.addEventListener("pointerup", up);
      g.addEventListener("pointercancel", up);
    }, { signal });
    // Drop a Scene / Journal
    g.addEventListener("dragover", event => { event.preventDefault(); g.classList.add("is-drop"); }, { signal });
    g.addEventListener("dragleave", () => g.classList.remove("is-drop"), { signal });
    g.addEventListener("drop", async event => {
      event.preventDefault(); event.stopPropagation();
      g.classList.remove("is-drop");
      const d = await dropData(event);
      if ( !d?.uuid ) return;
      const type = d.type ?? "";
      const key = type === "Scene" ? "scene" : (type === "JournalEntry" || type === "JournalEntryPage") ? "journal" : null;
      if ( !key ) return;
      await mutate(data => { const nd = data.nodes.find(o => o.id === id); if ( nd ) nd[key] = d.uuid; });
    }, { signal });
  }

  // Empty space: add a node
  if ( edit && svg ) {
    svg.addEventListener("click", async event => {
      if ( event.target.closest(".gx-node, .gx-region") ) return;
      if ( state.linkFrom ) { state.linkFrom = null; return app.render(); }
      const pos = toStage(event);
      const id = await addNodeAt(pos);
      if ( id ) state.selected = id;
    }, { signal });
  } else if ( svg ) {
    svg.addEventListener("click", () => { if ( state.selected ) select(null); }, { signal });
  }

  // Buttons
  root.addEventListener("click", async event => {
    const el = event.target.closest("[data-gx]");
    if ( !el || !root.contains(el) ) return;
    event.preventDefault();
    const act = el.dataset.gx;
    const id = state.selected;
    switch ( act ) {
      case "pick": return select(el.dataset.id);
      case "deselect": return select(null);
      case "scene": return void viewScene(app, readData().nodes.find(o => o.id === id)?.scene);
      case "journal": return openJournal(readData().nodes.find(o => o.id === id)?.journal);
      case "toggle-edit": if ( !isGM ) return; state.edit = !state.edit; state.linkFrom = null; return app.render();
    }
    if ( !isGM ) return;
    switch ( act ) {
      case "link": if ( readData().nodes.find(o => o.id === id)?.kind === "region" ) return; state.linkFrom = id; return app.render();
      case "delete": case "import": case "clear": case "reset":
        state.selected = null; state.linkFrom = null;
        return galaxyCommand(act, id);
      default: return galaxyCommand(act, id);
    }
  }, { signal });
}
