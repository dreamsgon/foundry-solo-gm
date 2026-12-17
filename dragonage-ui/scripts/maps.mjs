/**
 * Dragon Age UI: world map scenes.
 * A scene whose flags hold `dragonage-ui.map` is a world map (Thedas, Ferelden...) with two versions of its art,
 * one with place names and one without. A small bar at the top of the map lets the GM switch the labels for
 * everyone, lets anyone go back to a home scene (such as a landing page), and jumps to other maps.
 *   map: { labeled: "<image>", unlabeled: "<image>", labels: true, home: "<scene id or name>",
 *          links: [{ label: "Ferelden", scene: "<scene id or name>" }] }
 * The module ships no map art: point the flag at your own images.
 */
const MODULE_ID = "dragonage-ui";
const BAR_ID = "daui-mapbar";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const loc = (key, fallback) => { const k = `DAUI.Map.${key}`; const t = game.i18n?.localize?.(k); return t && t !== k ? t : fallback; };
const findScene = ref => ref ? (game.scenes.get(ref) ?? game.scenes.find(s => s.uuid === ref || s.name === ref) ?? null) : null;

/** The map data of a scene, or null. */
export function mapOf(scene) {
  const m = scene?.flags?.[MODULE_ID]?.map;
  return m && typeof m === "object" && (m.labeled || m.unlabeled) ? m : null;
}

/** Set a scene's background art, on Foundry's first level where scenes have levels (v14). */
async function setArt(scene, src) {
  const level = scene.levels?.contents?.[0];
  if (level) return level.update({ "background.src": src });
  return scene.update({ "background.src": src });
}

/** Show or hide the place names on a world map (GM). With no `on`, switch them. */
export async function toggleLabels(scene = canvas?.scene, on) {
  const sc = typeof scene === "string" ? findScene(scene) : scene;
  const m = mapOf(sc);
  if (!m || !game.user?.isGM) return null;
  const want = on ?? !(m.labels ?? true);
  const src = want ? (m.labeled || m.unlabeled) : (m.unlabeled || m.labeled);
  await setArt(sc, src);
  await sc.setFlag(MODULE_ID, "map.labels", want);
  return want;
}

/** Make a scene a world map (GM): setMap(scene, { labeled, unlabeled, home }). Shows the labeled art. */
export async function setMap(scene, data) {
  const sc = typeof scene === "string" ? findScene(scene) : scene;
  if (!sc) throw new Error(`${MODULE_ID} | no such scene`);
  const m = { labels: true, ...data };
  await sc.unsetFlag(MODULE_ID, "map");
  await sc.setFlag(MODULE_ID, "map", m);
  await setArt(sc, m.labels ? (m.labeled || m.unlabeled) : (m.unlabeled || m.labeled));
  return sc;
}

function close() { document.getElementById(BAR_ID)?.remove(); }

/** Draw the bar for the scene on the canvas, if it is a world map. */
export function render(scene = canvas?.scene) {
  close();
  const m = mapOf(scene);
  if (!m) return null;
  const home = findScene(m.home);
  const both = m.labeled && m.unlabeled;
  const links = (Array.isArray(m.links) ? m.links : [])
    .map(l => ({ label: l?.label, scene: findScene(l?.scene) }))
    .filter(l => l.scene && l.scene.id !== scene.id);
  if (!home && !links.length && !(both && game.user?.isGM)) return null;
  const on = m.labels ?? true;
  const bar = document.createElement("nav");
  bar.id = BAR_ID;
  bar.className = "daui-mapbar";
  bar.innerHTML = [
    home ? `<button type="button" class="daui-map-home" data-scene="${esc(home.id)}">&lsaquo; ${esc(loc("Back", "Back"))}</button>` : "",
    ...links.map(l => `<button type="button" class="daui-map-link" data-scene="${esc(l.scene.id)}">${esc(l.label || l.scene.navName || l.scene.name)} &rsaquo;</button>`),
    both && game.user?.isGM ? `<button type="button" class="daui-map-labels${on ? " is-on" : ""}" aria-pressed="${on}"
      data-tooltip="${esc(loc("LabelsHint", "Show or hide place names for everyone"))}">${esc(on ? loc("LabelsOn", "Names shown") : loc("LabelsOff", "Names hidden"))}</button>` : ""
  ].join("");
  bar.addEventListener("click", async ev => {
    const t = ev.target.closest("button");
    if (!t) return;
    if (t.dataset.scene) {
      try { await findScene(t.dataset.scene)?.view(); } catch (err) { ui.notifications?.warn(loc("NoView", "You can't open that scene yet.")); }
    } else if (t.classList.contains("daui-map-labels")) {
      t.disabled = true;
      await toggleLabels(scene);
    }
  });
  document.body.append(bar);
  return bar;
}

export function registerMaps() {
  Hooks.on("canvasReady", () => render());
  Hooks.on("canvasTearDown", () => close());
  Hooks.on("updateScene", (scene, change) => {
    if (scene.id === canvas?.scene?.id && foundry.utils.hasProperty(change, `flags.${MODULE_ID}`)) render(scene);
  });
}

export const maps = { setMap, toggleLabels, mapOf, render };
