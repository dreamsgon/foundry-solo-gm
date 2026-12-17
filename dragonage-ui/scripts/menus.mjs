/**
 * Dragon Age UI: menu scenes.
 * A scene whose flags hold `dragonage-ui.menu` shows a full-screen page over the canvas instead of a map:
 *   - kind "landing": a title and a column of links to other scenes (the game's main menu, in spirit).
 *     `align: "right"` puts the column on the right, to leave the left of a background picture clear.
 *   - kind "cast": heroes standing in a row, as on the party selection screen; pick one to see their origin,
 *     with buttons for their character sheet, their journal and their origin's first scene.
 * Both take `background` (an image path; the GM's Background button sets it) and a cast takes `figureScale`
 * (0.3 to 1.2, how tall the heroes stand in their row).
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
  // Same scale for everyone (feet at y 198), so dwarves stand a head shorter and broader than humans and elves.
  const dwarf = kind === "dwarf", elf = kind === "elf";
  const top = dwarf ? 70 : elf ? 14 : 20;             // crown of the head
  const H = 198 - top;                                // standing height
  const y = f => (top + f * H).toFixed(1);            // a point down the body, as a fraction of height
  const half = dwarf ? 25 : elf ? 15 : 17;            // half the shoulder width
  const hr = dwarf ? 11 : elf ? 9.5 : 10.5;           // head radius
  const cx = 50;
  const head = `<circle cx="${cx}" cy="${(top + hr).toFixed(1)}" r="${hr}"/>`;
  const neck = top + hr * 2;
  const beard = dwarf ? `<path d="M${cx - 10} ${neck - 6} Q${cx} ${neck + 26} ${cx + 10} ${neck - 6} Z"/>` : "";
  const ears = elf ? `<path d="M${cx - 9} ${top + 9} L${cx - 19} ${top + 1} L${cx - 8} ${top + 14} Z M${cx + 9} ${top + 9} L${cx + 19} ${top + 1} L${cx + 8} ${top + 14} Z"/>` : "";
  const waist = y(dwarf ? .62 : .55), hip = y(dwarf ? .66 : .58);
  const torso = `<path d="M${cx - half} ${neck + 3} Q${cx} ${neck - 3} ${cx + half} ${neck + 3} L${cx + half * .8} ${waist} L${cx + half * .9} ${hip} L${cx - half * .9} ${hip} L${cx - half * .8} ${waist} Z"/>`;
  const legW = dwarf ? 10 : 7.5;
  const legs = `<path d="M${cx - legW * 1.6} ${hip} h${legW * 1.3} l-1 ${(198 - hip).toFixed(1)} h-${legW * 1.4} z M${cx + legW * .3} ${hip} h${legW * 1.3} l1.5 ${(198 - hip).toFixed(1)} h-${legW * 1.4} z"/>`;
  const handY = y(dwarf ? .64 : .56);
  const arms = `<path d="M${cx - half} ${neck + 4} l-7 ${(handY - neck).toFixed(1)} l6 2 l8 -${(handY - neck - 12).toFixed(1)} z M${cx + half} ${neck + 4} l7 ${(handY - neck).toFixed(1)} l-6 2 l-8 -${(handY - neck - 12).toFixed(1)} z"/>`;
  const staff = kind === "mage" ? `<path d="M${cx + half + 8} ${top - 4} h3 v${(202 - top).toFixed(1)} h-3 z"/><circle cx="${cx + half + 9.5}" cy="${top - 7}" r="5"/>` : "";
  return `<svg class="daui-figure-svg" viewBox="0 0 100 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
    <defs><linearGradient id="daui-fig-${kind}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="currentColor" stop-opacity=".95"/><stop offset=".55" stop-color="currentColor" stop-opacity=".55"/><stop offset="1" stop-color="currentColor" stop-opacity=".2"/></linearGradient></defs>
    <g fill="url(#daui-fig-${kind})" stroke="currentColor" stroke-opacity=".35" stroke-width=".6">${head}${beard}${ears}${arms}${torso}${legs}${staff}</g></svg>`;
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
  if (menu.kind === "landing" && menu.align === "right") el.classList.add("is-right");
  if (menu.background) el.classList.add("has-background");
  // How much of the hero's column a figure may fill (default 1 = the whole height of the stage).
  if (Number(menu.figureScale) > 0) el.style.setProperty("--fig-scale", String(Math.min(1.2, Number(menu.figureScale))));
  el.innerHTML = (menu.kind === "cast" ? castHTML(menu, scene) : landingHTML(menu, scene)) + bgButton();
  if (menu.background) {
    const bd = el.querySelector(".daui-menu-backdrop");
    bd.classList.add("has-image");
    // A url() in a custom property resolves against the stylesheet that uses it (this module's styles
    // folder), so a path relative to Foundry's data root must be made absolute first.
    const src = /^([a-z]+:|\/)/i.test(menu.background) ? menu.background
      : (foundry.utils?.getRoute?.(menu.background) ?? `/${menu.background}`);
    bd.style.setProperty("--m-image", `url("${encodeURI(src)}")`);
  }
  document.body.append(el);
  document.body.classList.add("daui-menu-open");
  wire(el, menu, scene);
  restore(el, scene);
  return el;
}

/* What was picked on a cast page, so a redraw (a new picture, a renamed sheet) keeps it. */
const picked = { scene: null, group: null, index: null };
function restore(el, scene) {
  if (picked.scene !== scene?.id || picked.group == null) return;
  const { group, index } = picked;
  el.querySelector(`.daui-cast-tab[data-group="${CSS.escape(group)}"]`)?.click();
  if (index != null) el.querySelector(`.daui-cast-stage[data-group="${CSS.escape(group)}"] .daui-cast-member[data-index="${index}"] .daui-cast-pick`)?.click();
}

function bgButton() {
  if (!game.user?.isGM) return "";
  return `<button type="button" class="daui-bg-edit" data-tooltip="${esc(loc("EditBackground", "Change background"))}">&#x1F5BC; ${esc(loc("Background", "Background"))}</button>`;
}

/** Open Foundry's file picker for an image and hand the chosen path to `done`. */
function pickImage(current, done) {
  const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
  if (!FP) return;
  new FP({ type: "image", current: current || "", callback: path => done(path) }).render(true);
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

/** The full-body image of a cast member: the actor's own (set by its owner) wins over the one in the menu. */
export function artOf(m) {
  const actor = findDoc(game.actors, m?.actor);
  return actor?.getFlag?.(MODULE_ID, "fullBody") || m?.img || "";
}

/** May this user change a member's picture? The GM always; a player if they own the member's actor. */
function canEditArt(m) {
  if (game.user?.isGM) return true;
  const actor = findDoc(game.actors, m?.actor);
  return !!actor?.isOwner;
}

function figureHTML(m, idx) {
  const img = artOf(m);
  const art = img
    ? `<img src="${esc(img)}" alt="" loading="lazy">`
    : figureSVG(m.figure ?? m.emblem ?? "human");
  const edit = canEditArt(m)
    ? `<button type="button" class="daui-art-edit" data-art="${idx}" data-tooltip="${esc(loc("EditArt", "Change picture"))}" aria-label="${esc(loc("EditArt", "Change picture"))}">&#x270E;</button>`
    : "";
  return `<li class="daui-cast-member${img ? "" : " is-placeholder"}" data-index="${idx}">${edit}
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
        ${artOf(m) ? "" : `<p class="daui-cast-note">${esc(loc("NoArt", "Full-body portrait to come."))}</p>`}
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

function wire(el, menu, scene) {
  el.addEventListener("click", async ev => {
    const t = ev.target.closest("button");
    if (!t || t.disabled) return;
    if (t.dataset.activate) { ev.stopPropagation(); return findScene(t.dataset.activate)?.activate(); }
    if (t.classList.contains("daui-bg-edit")) {
      return pickImage(menu.background, path => scene.setFlag(MODULE_ID, "menu.background", path));
    }
    if (t.dataset.art !== undefined) {
      const stage = t.closest(".daui-cast-stage");
      const gi = (menu.groups ?? []).findIndex(g => g.key === stage?.dataset.group);
      const m = menu.groups?.[gi]?.members?.[Number(t.dataset.art)];
      if (!m) return;
      return pickImage(artOf(m), async path => {
        const actor = findDoc(game.actors, m.actor);
        if (actor?.isOwner) return actor.setFlag(MODULE_ID, "fullBody", path);
        if (!game.user.isGM) return;
        const groups = foundry.utils.deepClone(menu.groups);
        groups[gi].members[Number(t.dataset.art)].img = path;
        return scene.setFlag(MODULE_ID, "menu.groups", groups);
      });
    }
    if (t.classList.contains("daui-cast-tab")) {
      Object.assign(picked, { scene: scene?.id, group: t.dataset.group, index: null });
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
      Object.assign(picked, { scene: scene?.id, group: group.key, index: Number(li.dataset.index) });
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
    Hooks.on(h, () => { if (menuOf(canvas?.scene)?.kind === "cast") render(); });
  }
}

export const menus = { render, close, setMenu, menuOf, artOf, figureSVG, emblemSVG };
