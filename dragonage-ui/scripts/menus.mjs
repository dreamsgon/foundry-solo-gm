/**
 * Dragon Age UI: menu scenes.
 * A scene whose flags hold `dragonage-ui.menu` shows a full-screen page over the canvas instead of a map:
 *   - kind "landing": a title and a column of links to other scenes (the game's main menu, in spirit).
 *   - kind "cast": heroes standing in a row, as on the party selection screen; pick one to see their origin,
 *     with buttons for their character sheet, their journal and their origin's first scene.
 * Everything a menu needs lives in the scene's flag, so the GM can change it from a macro or the API
 * (game.modules.get("dragonage-ui").api.menus). Art is optional: missing full-body images get a drawn silhouette.
 */
const MODULE_ID = "dragonage-ui";
const OVERLAY_ID = "daui-menu";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const loc = (key, fallback) => { const k = `DAUI.Menu.${key}`; const t = game.i18n?.localize?.(k); return t && t !== k ? t : fallback; };

/** The menu data of a scene, or null. */
export function menuOf(scene) {
  const m = scene?.getFlag?.(MODULE_ID, "menu") ?? scene?.flags?.[MODULE_ID]?.menu;
  return m && typeof m === "object" && m.kind ? m : null;
}

/** Find a scene by id, uuid or name. */
function findScene(ref) {
  if (!ref) return null;
  return game.scenes.get(ref) ?? game.scenes.find(s => s.uuid === ref || s.name === ref) ?? null;
}
function findDoc(collection, ref) {
  if (!ref) return null;
  return collection.get(ref) ?? collection.find(d => d.uuid === ref || d.name === ref) ?? null;
}

/* ---------------------------------------------------------------- Placeholder art (original simple shapes) */

/** Emblems by kind: plain shapes, not the games' icons. */
const EMBLEMS = {
  dwarf: '<path d="M12 40h40v6H12zM18 34h28l-4-14H22zM28 8h8v12h-8z"/>',
  human: '<path d="M32 6l22 8v14c0 14-9 24-22 30C19 52 10 42 10 28V14z"/>',
  elf: '<path d="M32 4c14 14 18 30 0 56C14 34 18 18 32 4zM32 14v40" fill-rule="evenodd"/>',
  mage: '<path d="M32 4l6 20 20 0-16 12 6 20-16-12-16 12 6-20L6 24h20z"/>',
  companion: '<circle cx="32" cy="32" r="22"/>'
};
export function emblemSVG(kind) {
  const body = EMBLEMS[kind] ?? EMBLEMS.companion;
  return `<svg class="daui-emblem-svg" viewBox="0 0 64 64" aria-hidden="true">${body}</svg>`;
}

/** A standing silhouette: dwarves shorter and broader, mages with a staff. */
export function figureSVG(kind = "human") {
  const dwarf = kind === "dwarf";
  const elf = kind === "elf";
  const head = dwarf ? 'cx="50" cy="44" r="13"' : `cx="50" cy="30" r="${elf ? 10 : 11}"`;
  const beard = dwarf ? '<path d="M38 48 Q50 74 62 48 Z"/>' : "";
  const ears = elf ? '<path d="M39 28 L30 20 L40 33 Z M61 28 L70 20 L60 33 Z"/>' : "";
  const torso = dwarf
    ? '<path d="M24 62 Q50 52 76 62 L80 128 L20 128 Z"/>'
    : '<path d="M32 46 Q50 38 68 46 L72 120 L28 120 Z"/>';
  const legs = dwarf
    ? '<path d="M26 126 h20 v66 h-22 z M54 126 h20 l2 66 h-22 z"/>'
    : '<path d="M30 118 h18 l-2 78 h-16 z M52 118 h18 l0 78 h-16 z"/>';
  const arms = dwarf
    ? '<path d="M20 64 l-10 54 l10 2 l12 -48 z M80 64 l10 54 l-10 2 l-12 -48 z"/>'
    : '<path d="M31 48 l-11 58 l9 2 l10 -52 z M69 48 l11 58 l-9 2 l-10 -52 z"/>';
  const staff = kind === "mage" ? '<path d="M84 18 h4 v178 h-4 z"/><circle cx="86" cy="16" r="7"/>' : "";
  return `<svg class="daui-figure-svg" viewBox="0 0 100 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <defs><linearGradient id="daui-fig-${kind}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="currentColor" stop-opacity=".75"/><stop offset="1" stop-color="currentColor" stop-opacity=".25"/></linearGradient></defs>
    <g fill="url(#daui-fig-${kind})"><circle ${head}/>${beard}${ears}${torso}${arms}${legs}${staff}</g></svg>`;
}

/* ---------------------------------------------------------------- Rendering */

function close() {
  document.getElementById(OVERLAY_ID)?.remove();
  document.body.classList.remove("daui-menu-open");
}

/** Show the menu of the scene on the canvas, if it has one. */
export function render(scene = canvas?.scene) {
  close();
  const menu = menuOf(scene);
  if (!menu) return null;
  const el = document.createElement("section");
  el.id = OVERLAY_ID;
  el.className = `daui-menu daui-menu-${menu.kind}`;
  el.innerHTML = menu.kind === "cast" ? castHTML(menu, scene) : landingHTML(menu, scene);
  document.body.append(el);
  document.body.classList.add("daui-menu-open");
  wire(el, menu, scene);
  return el;
}

function backButton(menu) {
  const home = findScene(menu.home);
  if (!home) return "";
  return `<button type="button" class="daui-menu-back" data-scene="${esc(home.id)}">&lsaquo; ${esc(loc("Back", "Back"))}</button>`;
}

function gmPull(scene) {
  if (!game.user?.isGM || !scene) return "";
  return `<button type="button" class="daui-menu-pull" data-activate="${esc(scene.id)}"
    data-tooltip="${esc(loc("Activate", "Bring everyone here"))}" aria-label="${esc(loc("Activate", "Bring everyone here"))}">&#x2691;</button>`;
}

function landingHTML(menu) {
  const items = (menu.items ?? []).map((it, i) => {
    const sc = findScene(it.scene);
    const missing = !sc;
    return `<li class="daui-landing-item${missing ? " is-missing" : ""}">
      <button type="button" class="daui-landing-link" data-scene="${esc(sc?.id ?? "")}" ${missing ? "disabled" : ""}>
        <span class="daui-landing-num">${["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][i] ?? i + 1}</span>
        <span class="daui-landing-label">${esc(it.label)}</span>
        ${it.hint ? `<span class="daui-landing-hint">${esc(it.hint)}</span>` : ""}
      </button>${gmPull(sc)}
    </li>`;
  }).join("");
  return `<div class="daui-menu-backdrop"></div>
    <div class="daui-landing-mark">${emblemSVG(menu.emblem ?? "human")}</div>
    <div class="daui-landing">
      <header class="daui-landing-head">
        <div class="daui-landing-emblem">${emblemSVG(menu.emblem ?? "human")}</div>
        <h1>${esc(menu.title ?? "Dragon Age")}</h1>
        ${menu.subtitle ? `<p class="daui-landing-sub">${esc(menu.subtitle)}</p>` : ""}
      </header>
      <ol class="daui-landing-list">${items}</ol>
      ${menu.footer ? `<footer class="daui-landing-foot">${esc(menu.footer)}</footer>` : ""}
    </div>`;
}

function memberLine(m) {
  return [m.origin, m.race, m.cls].filter(Boolean).join(" · ");
}

function figureHTML(m, idx) {
  const art = m.img
    ? `<img src="${esc(m.img)}" alt="" loading="lazy">`
    : figureSVG(m.figure ?? m.emblem ?? "human");
  return `<li class="daui-cast-member${m.img ? "" : " is-placeholder"}" data-index="${idx}">
    <button type="button" class="daui-cast-pick" aria-label="${esc(m.name)}">
      <span class="daui-cast-figure">${art}</span>
      <span class="daui-cast-plate"><span class="daui-cast-name">${esc(m.name)}</span>
        <span class="daui-cast-origin">${esc(m.origin ?? "")}</span></span>
    </button></li>`;
}

function castHTML(menu) {
  const groups = (menu.groups ?? []).filter(g => g && g.key);
  const tabs = groups.map((g, i) => `<button type="button" class="daui-cast-tab${i === 0 ? " is-active" : ""}" data-group="${esc(g.key)}">${esc(g.label ?? g.key)}<span class="daui-cast-count">${(g.members ?? []).length}</span></button>`).join("");
  const stages = groups.map((g, i) => {
    const members = g.members ?? [];
    const body = members.length
      ? `<ol class="daui-cast-row" style="--count:${members.length}">${members.map(figureHTML).join("")}</ol>`
      : `<p class="daui-cast-empty">${esc(g.empty ?? loc("Empty", "No one here yet."))}</p>`;
    return `<div class="daui-cast-stage${i === 0 ? " is-active" : ""}" data-group="${esc(g.key)}">${body}</div>`;
  }).join("");
  return `<div class="daui-menu-backdrop"></div>
    <div class="daui-cast">
      <header class="daui-cast-head">${backButton(menu)}<h1>${esc(menu.title ?? "Characters")}</h1>
        <nav class="daui-cast-tabs">${tabs}</nav></header>
      <div class="daui-cast-stages">${stages}</div>
      <aside class="daui-cast-detail" aria-live="polite"><p class="daui-cast-hint">${esc(loc("Pick", "Choose a hero to see their story."))}</p></aside>
    </div>`;
}

function detailHTML(m) {
  const actor = findDoc(game.actors, m.actor);
  const journal = findDoc(game.journal, m.journal);
  const scene = findScene(m.scene);
  const can = (doc, level) => doc && (game.user.isGM || doc.testUserPermission?.(game.user, level));
  const btn = (cls, label, attrs, ok) => `<button type="button" class="${cls}" ${attrs} ${ok ? "" : "disabled"}>${esc(label)}</button>`;
  return `<div class="daui-cast-card">
      <div class="daui-cast-crest">${emblemSVG(m.emblem ?? "human")}</div>
      <div class="daui-cast-text">
        <h2>${esc(m.name)}</h2>
        <p class="daui-cast-line">${esc(memberLine(m))}</p>
        ${m.blurb ? `<p class="daui-cast-blurb">${esc(m.blurb)}</p>` : ""}
      </div>
      <div class="daui-cast-actions">
        ${btn("daui-cast-sheet", loc("Sheet", "Character sheet"), `data-actor="${esc(actor?.id ?? "")}"`, can(actor, "LIMITED"))}
        ${btn("daui-cast-journal", loc("Journal", "Journal"), `data-journal="${esc(journal?.id ?? "")}"`, can(journal, "LIMITED"))}
        ${scene ? btn("daui-cast-scene", loc("Origin", "Origin story"), `data-scene="${esc(scene.id)}"`, can(scene, "LIMITED") || scene.navigation || game.user.isGM) : ""}
      </div>
    </div>`;
}

async function goTo(id) {
  const sc = findScene(id);
  if (!sc) return;
  try { await sc.view(); } catch (err) { ui.notifications?.warn(loc("NoView", "You can't open that scene yet.")); }
}

function wire(el, menu) {
  el.addEventListener("click", async ev => {
    const t = ev.target.closest("button");
    if (!t || t.disabled) return;
    if (t.dataset.activate) { ev.stopPropagation(); return findScene(t.dataset.activate)?.activate(); }
    if (t.classList.contains("daui-cast-tab")) {
      el.querySelectorAll(".daui-cast-tab, .daui-cast-stage").forEach(n => n.classList.toggle("is-active", n.dataset.group === t.dataset.group));
      el.querySelector(".daui-cast-detail").innerHTML = `<p class="daui-cast-hint">${esc(loc("Pick", "Choose a hero to see their story."))}</p>`;
      el.querySelectorAll(".daui-cast-member").forEach(n => n.classList.remove("is-selected"));
      el.querySelectorAll(".daui-cast-row").forEach(r => r.classList.remove("has-selection"));
      return;
    }
    if (t.classList.contains("daui-cast-pick")) {
      const li = t.closest(".daui-cast-member");
      const stage = t.closest(".daui-cast-stage");
      const group = (menu.groups ?? []).find(g => g.key === stage?.dataset.group);
      const m = group?.members?.[Number(li.dataset.index)];
      if (!m) return;
      el.querySelectorAll(".daui-cast-member").forEach(n => n.classList.toggle("is-selected", n === li));
      el.querySelectorAll(".daui-cast-row").forEach(r => r.classList.remove("has-selection"));
      stage.querySelector(".daui-cast-row")?.classList.add("has-selection");
      el.querySelector(".daui-cast-detail").innerHTML = detailHTML(m);
      return;
    }
    if (t.dataset.actor) return game.actors.get(t.dataset.actor)?.sheet?.render(true);
    if (t.dataset.journal) return game.journal.get(t.dataset.journal)?.sheet?.render(true);
    if (t.dataset.scene) return goTo(t.dataset.scene);
  });
}

/* ---------------------------------------------------------------- API and hooks */

/** Write a menu onto a scene (GM): setMenu(scene, { kind: "landing", title, items: [...] }). */
export async function setMenu(scene, data) {
  const sc = typeof scene === "string" ? findScene(scene) : scene;
  if (!sc) throw new Error(`${MODULE_ID} | no such scene`);
  await sc.unsetFlag(MODULE_ID, "menu");
  return sc.setFlag(MODULE_ID, "menu", data);
}

export function registerMenus() {
  Hooks.on("canvasReady", () => render());
  Hooks.on("canvasTearDown", () => close());
  Hooks.on("updateScene", (scene, change) => {
    if (scene.id === canvas?.scene?.id && foundry.utils.hasProperty(change, `flags.${MODULE_ID}`)) render(scene);
  });
  // Sheets and journals named in a cast may change name or permission: redraw if they do.
  for (const h of ["updateActor", "updateJournalEntry", "createActor", "createJournalEntry"]) {
    Hooks.on(h, () => { if (menuOf(canvas?.scene)?.kind === "cast" && !document.querySelector(`#${OVERLAY_ID} .is-selected`)) render(); });
  }
}

export const menus = { render, close, setMenu, menuOf, figureSVG, emblemSVG };
