// Solo DM Helpers 5E — called by Claude from the GM client through the Foundry API, for a solo
// D&D 5E game on the dnd5e system. A port of Solo GM Helpers (PF2e) to dnd5e 6.x.
// Every action helper syncs the canvas first: a GM tab running in the background
// stalls canvas animations, so token positions read stale until the ticker is pumped.

const MODULE = "solo-dm-5e";
const HIT = new Set(["hit", "critical"]);

// A step that cannot run as written; turn() skips it with a line and goes on. replan: the rest of the
// turn depends on it, so turn() stops there unended and Claude chooses another action.
class StepSkip extends Error {
  constructor(message, { replan = false } = {}) {
    super(message);
    this.replan = replan;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sync() {
  if (!canvas?.ready) return;
  const t = performance.now();
  for (let i = 0; i < 200; i++) canvas.app.ticker.update(t + i * 50);
}

function scene() {
  const s = game.scenes.active;
  if (!s) throw new Error("No active scene");
  return s;
}

// The rules version the dnd5e system is set to: "modern" (2024) or "legacy" (2014).
function rulesVersion() {
  try { return game.settings.get("dnd5e", "rulesVersion") ?? "modern"; } catch { return "modern"; }
}

// A token on the active scene by its token name or its actor's name ("Nell" or "Nell Fenwick"):
// exact names first, then names that start with the given text.
function tok(name) {
  if (name && typeof name !== "string") return name.document ?? name;
  const tokens = scene().tokens.contents;
  const pick = (list, what) => {
    if (list.length === 1) return list[0];
    if (list.length > 1) throw new Error(`"${name}" ${what} ${list.map((t) => t.name).join(", ")}; give the token name`);
    return null;
  };
  const low = name.toLowerCase();
  return pick(tokens.filter((t) => t.name === name), "names more than one token:")
    ?? pick(tokens.filter((t) => t.actor?.name === name), "is the actor of")
    ?? pick(tokens.filter((t) => t.name.toLowerCase().startsWith(low) || t.actor?.name.toLowerCase().startsWith(low)), "matches")
    ?? (() => { throw new Error(`No token "${name}" on ${scene().name}`); })();
}

// Party side: every player-owned token, the AI-played PC included.
function isParty(tokenDoc) {
  return tokenDoc.actor?.hasPlayerOwner ?? false;
}

// The player's to play: party tokens except an actor flagged solo-dm-5e.aiPlayed, which Claude runs.
function isPlayers(tokenDoc) {
  return isParty(tokenDoc) && !tokenDoc.actor.getFlag(MODULE, "aiPlayed");
}

function gridPos(tokenDoc) {
  const g = scene().grid.size;
  return [Math.round(tokenDoc.x / g), Math.round(tokenDoc.y / g)];
}

function distance(a, b) {
  return footprintDistance(footprint(tok(a)), footprint(tok(b)));
}

// ---------------------------------------------------------------------------
// Conditions and effects as dnd5e keeps them: conditions are status effects on the actor
// (actor.statuses), exhaustion is a number, and spells and features add Active Effects.

const QUIET_STATUSES = new Set(["concentrating", "bloodied"]);

function statusLabel(id) {
  const s = CONFIG.statusEffects.find((e) => e.id === id);
  return s ? game.i18n.localize(s.name ?? s.label ?? id) : id;
}

function hasStatus(actor, id) {
  return !!actor?.statuses?.has(id);
}

function conditionsOf(actor) {
  if (!actor) return [];
  const out = [...(actor.statuses ?? [])].filter((s) => s !== "exhaustion" && !QUIET_STATUSES.has(s)).map(statusLabel);
  const ex = actor.system.attributes?.exhaustion;
  if (ex) out.push(`Exhaustion ${ex}`);
  if (actor.statuses?.has("concentrating")) {
    const on = actor.concentration?.effects?.map?.((e) => e.name.replace(/^Concentrating:?\s*/i, "")) ?? [];
    out.push(`Concentrating${on.length ? ` (${[...on].join(", ")})` : ""}`);
  }
  return out;
}

// Temporary effects that are not plain conditions (spells, features, potions).
function effectsOf(actor) {
  if (!actor) return [];
  return (actor.temporaryEffects ?? actor.appliedEffects ?? [])
    .filter((e) => !e.statuses?.size && !e.disabled)
    .map((e) => e.name);
}

function hpOf(actor) {
  return actor?.system.attributes?.hp ?? null;
}

function summarize(tokenDoc) {
  const a = tokenDoc.actor;
  const hp = hpOf(a);
  const combatant = game.combat?.combatants.find((c) => c.tokenId === tokenDoc.id);
  const death = a?.type === "character" && hp?.value === 0 ? a.system.attributes.death : null;
  return {
    name: tokenDoc.name,
    pc: isParty(tokenDoc),
    ai: isParty(tokenDoc) && !isPlayers(tokenDoc),
    hp: hp ? `${hp.value}/${hp.max}${hp.temp ? ` +${hp.temp} temp` : ""}` : null,
    conditions: conditionsOf(a),
    effects: effectsOf(a),
    death: death ? `death saves ${death.success ?? 0} successes, ${death.failure ?? 0} failures` : null,
    at: gridPos(tokenDoc),
    defeated: combatant?.defeated ?? false,
  };
}

function state() {
  sync();
  const c = game.combat;
  const current = c?.combatant?.token;
  return {
    scene: scene().name,
    paused: game.paused,
    round: c?.round ?? null,
    turn: c?.combatant?.name ?? null,
    waitingOnPlayer: current ? isPlayers(current) : false,
    order: c?.turns.map((t) => `${t.name}${t.defeated ? " (defeated)" : ""}: ${t.initiative}`) ?? [],
    board: scene().tokens.contents.map((t) => ({
      ...summarize(t),
      distanceFromCurrent: current && current.id !== t.id ? distance(current, t) : null,
    })),
  };
}

function assertTurn(name) {
  sync();
  const current = game.combat?.combatant?.token;
  const wanted = tok(name);
  if (!current || current.id !== wanted.id) {
    throw new Error(`It is ${game.combat?.combatant?.name ?? "nobody"}'s turn, not ${wanted.name}'s`);
  }
  if (isPlayers(wanted)) throw new Error(`${wanted.name} is the player's; Claude does not act for them`);
  return wanted;
}

// ---------------------------------------------------------------------------
// The turn's action economy, kept by the helpers because dnd5e does not count it: movement in feet
// (speed, plus speed again for each Dash), one action, one bonus action, and whether the creature
// Disengaged. Keyed by combat, round and turn, so a new turn starts fresh.

const turnStates = new Map();

function turnKey() {
  const c = game.combat;
  return c ? `${c.id}:${c.round}:${c.turn}` : "none";
}

function turnState(tokenDoc) {
  const key = `${turnKey()}:${tokenDoc.id}`;
  if (!turnStates.has(key)) {
    if (turnStates.size > 200) turnStates.clear();
    turnStates.set(key, { moved: 0, dashes: 0, action: null, bonus: null, reaction: null, disengaged: false, attacks: 0 });
  }
  return turnStates.get(key);
}

// Spends the action, bonus action or reaction a step names. "free" and null spend nothing.
// A second action or bonus action in one turn is refused (Action Surge: {as: "action", surge: true}).
function spend(tokenDoc, as, what, { surge = false } = {}) {
  if (!as || as === "free" || !game.combat) return;
  const ts = turnState(tokenDoc);
  if (!["action", "bonus", "reaction"].includes(as)) throw new StepSkip(`"${as}" is not action, bonus, reaction or free`);
  if (ts[as] && !(as === "action" && surge)) throw new StepSkip(`${tokenDoc.name} already used its ${as === "bonus" ? "bonus action" : as} this turn (${ts[as]})`, { replan: true });
  ts[as] = ts[as] && surge ? `${ts[as]}; ${what} (Action Surge)` : what;
}

function economyLine(tokenDoc) {
  if (!game.combat) return "";
  const ts = turnState(tokenDoc);
  const speed = speedsOf(tokenDoc.actor).walk;
  const budget = speed * (1 + ts.dashes);
  return `movement ${ts.moved}/${budget} ft${ts.dashes ? ` (Dash x${ts.dashes})` : ""}; action: ${ts.action ?? "unused"}; bonus action: ${ts.bonus ?? "unused"}${ts.disengaged ? "; Disengaged" : ""}`;
}

// ---------------------------------------------------------------------------
// Terrain. The adventure maps carry no terrain data, so difficult terrain and water are marked per
// square on the scene flag flags.solo-dm-5e.terrain = {"x,y": "difficult" | "water"}.

const TERRAIN_KINDS = new Set(["difficult", "water"]);

function terrainMap(s = scene()) {
  return s.getFlag(MODULE, "terrain") ?? {};
}

function squaresOf(spec) {
  // spec: [x, y], [[x, y], ...], or {from: [x1, y1], to: [x2, y2]} (inclusive rectangle)
  if (spec?.from && spec?.to) {
    const [x1, y1] = spec.from, [x2, y2] = spec.to;
    const out = [];
    for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++)
      for (let y = Math.min(y1, y2); y <= Math.max(y1, y2); y++) out.push([x, y]);
    return out;
  }
  if (Array.isArray(spec) && typeof spec[0] === "number") return [spec];
  return [spec].flat(1).flatMap((s) => squaresOf(s));
}

// Marks squares as terrain on the active scene. kind null clears them.
async function markTerrain(kind, spec) {
  if (kind !== null && !TERRAIN_KINDS.has(kind)) throw new Error(`Terrain is one of ${[...TERRAIN_KINDS].join(", ")}, or null to clear`);
  const s = scene();
  const map = { ...terrainMap(s) };
  const squares = squaresOf(spec);
  for (const [x, y] of squares) {
    if (kind) map[`${x},${y}`] = kind;
    else delete map[`${x},${y}`];
  }
  await s.unsetFlag(MODULE, "terrain");
  await s.setFlag(MODULE, "terrain", map);
  return `${squares.length} squares ${kind ?? "cleared"} on ${s.name}`;
}

// ---------------------------------------------------------------------------
// Grid distance by the scene's diagonal rule (Foundry's "Grid Diagonals" setting): 5 feet per
// diagonal (the 5E default), 5/10 alternating (the DMG variant), 10/5, or no diagonals.

function diagonalRule() {
  const D = CONST.GRID_DIAGONALS ?? {};
  let d = canvas?.grid?.diagonals;
  if (d === undefined) { try { d = game.settings.get("core", "gridDiagonals"); } catch { d = 0; } }
  if (d === D.ALTERNATING_1 || d === D.EXACT || d === D.APPROXIMATE) return "5-10";
  if (d === D.ALTERNATING_2) return "10-5";
  if (d === D.RECTILINEAR || d === D.ILLEGAL) return "none";
  return "5";
}

// Feet for a gap of dx by dy squares under the diagonal rule.
function feetOf(dx, dy, rule = diagonalRule()) {
  const diag = Math.min(dx, dy), straight = Math.max(dx, dy) - diag;
  if (rule === "5") return (straight + diag) * 5;
  if (rule === "5-10") return (straight + diag + Math.floor(diag / 2)) * 5;
  if (rule === "10-5") return (straight + diag + Math.ceil(diag / 2)) * 5;
  return (dx + dy) * 5;
}

// Squares between the nearest squares of two footprints, across and down (adjacent is 1).
function footprintGap(a, b) {
  return {
    dx: Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)),
    dy: Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)),
  };
}

// Distance in feet between the nearest squares of two footprints (adjacent is 5 ft).
function footprintDistance(a, b) {
  const { dx, dy } = footprintGap(a, b);
  return feetOf(dx, dy);
}

// Whether footprint b is within `reach` feet of footprint a. Under the 5/10 rule a 10-foot reach
// still covers two squares straight diagonally, as the DMG's variant intends.
function inReach(a, b, reach) {
  const { dx, dy } = footprintGap(a, b);
  return footprintDistance(a, b) <= reach || (reach === 10 && dx === 2 && dy === 2);
}

function footprint(tokenDoc, at) {
  const g = scene().grid.size;
  const [x, y] = at ?? [Math.round(tokenDoc.x / g), Math.round(tokenDoc.y / g)];
  return { x, y, w: Math.max(1, Math.round(tokenDoc.width)), h: Math.max(1, Math.round(tokenDoc.height)) };
}

function center(fp) {
  const g = scene().grid.size;
  return { x: (fp.x + fp.w / 2) * g, y: (fp.y + fp.h / 2) * g };
}

function wallBetween(a, b, type = "move") {
  return CONFIG.Canvas.polygonBackends[type].testCollision(a, b, { type, mode: "any" });
}

// A dead creature: the dead status, a defeated combatant, or a creature (not a PC) at 0 HP.
function isDead(t) {
  return hasStatus(t.actor, "dead") || !!game.combat?.combatants.find((c) => c.tokenId === t.id)?.defeated
    || (hpOf(t.actor)?.max > 0 && hpOf(t.actor).value <= 0 && !isParty(t));
}

// A PC at 0 HP.
function isDown(t) {
  const hp = hpOf(t.actor);
  return hp?.max > 0 && hp.value <= 0;
}

function isIncapacitated(actor) {
  return ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"].some((s) => hasStatus(actor, s));
}

function isHostile(mover, other) {
  return isParty(mover) !== isParty(other);
}

// ---------------------------------------------------------------------------
// Reach: the real cost for a creature to get somewhere, routed around walls and enemies, under the
// scene's diagonal rule, with difficult terrain and water (1 extra foot per foot, 2 in difficult water
// without a swim speed). A hostile creature's space blocks unless it is two sizes larger or smaller;
// under the 2024 rules any other creature's space a creature moves through is difficult terrain.

function speedsOf(actor) {
  const m = actor?.system.attributes?.movement ?? {};
  const sp = m.speeds ?? m;
  const n = (k) => Number(sp?.[k]) || 0;
  return { walk: n("walk"), swim: n("swim"), climb: n("climb"), fly: n("fly"), burrow: n("burrow"), hover: !!m.hover };
}

function sizeIndex(actor) {
  const keys = Object.keys(CONFIG.DND5E?.actorSizes ?? {});
  const i = keys.indexOf(actor?.system.traits?.size ?? "med");
  return i < 0 ? keys.indexOf("med") : i;
}

// Least-cost route from the mover's square to the goal, or null when nothing is reachable within maxFeet.
// mode "fly" ignores terrain and water and uses the fly speed; walls still block.
// share: the mover may end in a square an ally occupies.
// visit: called with each square reached (x, y, feet, whether the mover could end there).
function route(mover, goalTest, { maxFeet = 300, mode = "walk", share = false, visit } = {}) {
  const s = scene();
  const rule = diagonalRule();
  const terrain = terrainMap(s);
  const speeds = speedsOf(mover.actor);
  const start = footprint(mover);
  const cols = Math.ceil(s.dimensions.width / s.grid.size);
  const rows = Math.ceil(s.dimensions.height / s.grid.size);
  const modern = rulesVersion() === "modern";
  const mySize = sizeIndex(mover.actor);
  // Dead creatures are no obstacle, in combat or out, and a PC's route ignores creatures GM-hidden from the party.
  const others = s.tokens.contents.filter((t) => t.id !== mover.id && !isDead(t) && !(isParty(mover) && t.hidden));
  const blocked = new Set(), occupied = new Set();
  for (const o of others) {
    const fp = footprint(o);
    const passable = !isHostile(mover, o) || Math.abs(sizeIndex(o.actor) - mySize) >= 2 || isIncapacitated(o.actor);
    for (let dx = 0; dx < fp.w; dx++)
      for (let dy = 0; dy < fp.h; dy++) {
        occupied.add(`${fp.x + dx},${fp.y + dy}`);
        if (!passable) blocked.add(`${fp.x + dx},${fp.y + dy}`);
      }
  }
  const footSquares = (x, y) => {
    const out = [];
    for (let dx = 0; dx < start.w; dx++) for (let dy = 0; dy < start.h; dy++) out.push(`${x + dx},${y + dy}`);
    return out;
  };
  const stepCost = (x, y) => {
    let difficult = false, water = false;
    for (const k of footSquares(x, y)) {
      const t = mode === "fly" ? null : terrain[k];
      if (t === "difficult") difficult = true;
      if (t === "water") water = true;
      if (modern && occupied.has(k)) difficult = true;
    }
    return { difficult, water };
  };

  const key = (x, y, p) => `${x},${y},${p}`;
  const dist = new Map([[key(start.x, start.y, 0), 0]]);
  const prev = new Map();
  const open = [[0, start.x, start.y, 0]];
  const collisionCache = new Map();
  const dirs = rule === "none" ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  let found = null;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, x, y, p] = open.shift();
    if (d > (dist.get(key(x, y, p)) ?? Infinity)) continue;
    const here = { x, y, w: start.w, h: start.h };
    const endable = d === 0 || share || !footSquares(x, y).some((k) => occupied.has(k));
    visit?.(x, y, d, endable);
    if (endable && goalTest(here)) { found = key(x, y, p); break; }
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx + start.w > cols || ny + start.h > rows) continue;
      if (footSquares(nx, ny).some((k) => blocked.has(k))) continue;
      const ck = `${x},${y}>${nx},${ny}`;
      let hit = collisionCache.get(ck);
      if (hit === undefined) {
        hit = wallBetween(center(here), center({ x: nx, y: ny, w: start.w, h: start.h }));
        collisionCache.set(ck, hit);
      }
      if (hit) continue;
      const diagonal = dx !== 0 && dy !== 0;
      const base = stepBase(diagonal, p, rule);
      const { difficult, water } = stepCost(nx, ny);
      const extra = (difficult ? base : 0) + (water && !speeds.swim ? base : 0);
      const nd = d + base + extra;
      if (nd > maxFeet) continue;
      const np = diagonal ? 1 - p : p;
      const nk = key(nx, ny, np);
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        prev.set(nk, key(x, y, p));
        open.push([nd, nx, ny, np]);
      }
    }
  }
  if (!found) return null;
  const squares = [];
  for (let k = found; k; k = prev.get(k)) squares.unshift(k.split(",").slice(0, 2).map(Number));
  return { squares, mode, ...pathCost(squares, speeds, stepCost, mode, rule) };
}

function stepBase(diagonal, p, rule) {
  if (!diagonal) return 5;
  if (rule === "5-10") return p ? 10 : 5;
  if (rule === "10-5") return p ? 5 : 10;
  return 5;
}

// Feet along a path of squares, split into runs on land, in water and in the air.
function pathCost(squares, speeds, stepCost, mode, rule = diagonalRule()) {
  const runs = [];
  let feet = 0, p = 0;
  for (let i = 1; i < squares.length; i++) {
    const [ax, ay] = squares[i - 1], [bx, by] = squares[i];
    const diagonal = ax !== bx && ay !== by;
    const base = stepBase(diagonal, p, rule);
    if (diagonal) p = 1 - p;
    const { difficult, water } = stepCost(bx, by);
    const kind = mode === "fly" ? "fly" : water ? (speeds.swim ? "swim" : "swim-slow") : difficult ? "difficult" : "land";
    const cost = base + (difficult ? base : 0) + (water && !speeds.swim ? base : 0);
    feet += cost;
    if (runs.at(-1)?.kind === kind) runs.at(-1).feet += cost;
    else runs.push({ kind, feet: cost });
  }
  return { feet, runs };
}

// The step cost function route() uses, for costing part of a route afterwards.
function stepCostFor(mover, mode) {
  const terrain = terrainMap();
  const modern = rulesVersion() === "modern";
  const occupied = new Set(scene().tokens.contents.filter((o) => o.id !== mover.id && !isDead(o)).flatMap((o) => {
    const fp = footprint(o), out = [];
    for (let dx = 0; dx < fp.w; dx++) for (let dy = 0; dy < fp.h; dy++) out.push(`${fp.x + dx},${fp.y + dy}`);
    return out;
  }));
  const w = Math.max(1, Math.round(mover.width)), h = Math.max(1, Math.round(mover.height));
  return (x, y) => {
    let difficult = false, water = false;
    for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++) {
        const k = `${x + dx},${y + dy}`;
        const t = mode === "fly" ? null : terrain[k];
        if (t === "difficult") difficult = true;
        if (t === "water") water = true;
        if (modern && occupied.has(k)) difficult = true;
      }
    return { difficult, water };
  };
}

// The feet of movement a creature has left this turn (its speed, plus speed again per Dash, minus
// what it has moved). Out of combat: its speed.
function movementLeft(tokenDoc, mode = "walk") {
  const sp = speedsOf(tokenDoc.actor);
  const speed = mode === "fly" ? sp.fly : sp.walk;
  if (!game.combat) return speed;
  const ts = turnState(tokenDoc);
  return Math.max(0, speed * (1 + ts.dashes) - ts.moved);
}

function bestRoute(t, goalTest, opts = {}) {
  const walk = route(t, goalTest, opts);
  const fly = speedsOf(t.actor).fly ? route(t, goalTest, { ...opts, mode: "fly" }) : null;
  return fly && (!walk || fly.feet < walk.feet) ? fly : walk;
}

// The melee reach of a creature's attack by item name, or its longest melee reach; 5 ft by default.
function meleeReachOf(actor, label) {
  const reaches = [];
  for (const item of actor.items) {
    if (label && item.name.toLowerCase() !== String(label).toLowerCase()) continue;
    for (const a of item.system.activities?.getByType?.("attack") ?? []) {
      if (attackKind(a) !== "melee") continue;
      reaches.push(a.range?.reach ?? item.system.range?.reach ?? 5);
    }
  }
  return reaches.length ? Math.max(...reaches) : 5;
}

// "melee" or "ranged" for an attack activity (and attack mode: a thrown weapon attacks at range).
function attackKind(activity, mode) {
  if (mode && String(mode).startsWith("thrown")) return "ranged";
  const v = activity.attack?.type?.value || activity.item.system.attackType || [...(activity.validAttackTypes ?? [])][0];
  return v === "ranged" ? "ranged" : "melee";
}

// How a creature gets to a target (token name) or a square ([x, y]): feet, the route, and whether it
// can get there with the movement it has left (dash: count one Dash more). Answers before any chase is narrated.
function reach(moverName, goal, { dash = 0, reach: reachFt, with: label } = {}) {
  sync();
  const mover = tok(moverName);
  const speeds = speedsOf(mover.actor);
  let goalTest, goalLabel;
  if (Array.isArray(goal)) {
    goalTest = (fp) => fp.x === goal[0] && fp.y === goal[1];
    goalLabel = `square ${goal.join(",")}`;
  } else {
    const target = tok(goal);
    const tfp = footprint(target);
    const r = reachFt ?? meleeReachOf(mover.actor, label);
    goalTest = (fp) => inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp));
    goalLabel = `within ${r} ft of ${target.name}`;
  }
  const res = bestRoute(mover, goalTest);
  const out = { mover: mover.name, goal: goalLabel, speeds, from: gridPos(mover) };
  if (!res) return { ...out, reachable: false, why: "no route within 300 ft (walls, enemies or terrain)" };
  const left = movementLeft(mover, res.mode) + dash * (res.mode === "fly" ? speeds.fly : speeds.walk);
  const runText = res.runs
    .map((r) => `${r.feet} ft ${r.kind === "swim-slow" ? "swimming without a swim speed (double cost)" : r.kind === "swim" ? `swimming (swim ${speeds.swim})` : r.kind === "fly" ? `flying (fly ${speeds.fly})` : r.kind === "difficult" ? "through difficult terrain (double cost)" : "on land"}`)
    .join(", then ");
  const speed = res.mode === "fly" ? speeds.fly : speeds.walk;
  return {
    ...out,
    feet: res.feet,
    movementLeft: left,
    reachable: res.feet <= left,
    dashesNeeded: res.feet <= left ? 0 : speed ? Math.ceil((res.feet - left) / speed) : Infinity,
    provokes: provokedBy(mover, res.squares).map((p) => p.name),
    route: runText || "already there",
    path: res.squares,
  };
}

// The squares a creature can end on with the movement it has left nearest a square it cannot get to.
function nearestOpen(t, x, y, feet) {
  const best = new Map();
  route(t, () => false, { maxFeet: feet, visit: (sx, sy, d, ok) => {
    const k = `${sx},${sy}`;
    if (ok && !(best.get(k) <= d)) best.set(k, d);
  } });
  const near = [...best].map(([k, d]) => ({ k, d, off: Math.hypot(...k.split(",").map((v, i) => v - [x, y][i])) }))
    .sort((a, b) => a.off - b.off).slice(0, 4);
  return near.map((n) => `${n.k} (${n.d} ft)`).join(", ") || "none";
}

// Hostile creatures whose reach the mover leaves along a path of squares: each could make an
// Opportunity Attack with its reaction. A creature that Disengaged, or a reactor that is incapacitated
// or dead, provokes nothing.
function provokedBy(mover, squares) {
  if (!squares?.length || squares.length < 2) return [];
  if (game.combat && turnState(mover).disengaged) return [];
  const w = Math.max(1, Math.round(mover.width)), h = Math.max(1, Math.round(mover.height));
  const out = [];
  for (const o of scene().tokens.contents) {
    if (o.id === mover.id || !isHostile(mover, o) || isDead(o) || o.hidden || isIncapacitated(o.actor) || isDown(o)) continue;
    const ofp = footprint(o);
    const r = meleeReachOf(o.actor);
    for (let i = 1; i < squares.length; i++) {
      const a = { x: squares[i - 1][0], y: squares[i - 1][1], w, h }, b = { x: squares[i][0], y: squares[i][1], w, h };
      if (inReach(ofp, a, r) && !inReach(ofp, b, r)) { out.push({ name: o.name, doc: o, at: squares[i - 1] }); break; }
    }
  }
  return out;
}

// Moves a creature on its turn along a wall-aware route, refusing a move its movement left cannot cover.
// dash: take the Dash action first (as: "bonus" for Cunning Action or Nimble Escape).
// A move that leaves the reach of one of the player's PCs announces it with an Opportunity Attack prompt.
async function move(name, x, y, why = "", { share = false, dash = false, as = "action" } = {}) {
  const t = assertTurn(name);
  if (dash) await dashStep(t, as);
  const g = scene().grid.size;
  const goal = (fp) => fp.x === x && fp.y === y;
  const res = bestRoute(t, goal, { share });
  const left = () => movementLeft(t, res?.mode ?? "walk");
  if (!res) throw new StepSkip(`${t.name} has no route to ${x},${y}: walls or closed doors are in the way. Nearest squares it can reach with ${left()} ft left: ${nearestOpen(t, x, y, left())}`, { replan: true });
  if (res.feet > left()) {
    throw new StepSkip(`${t.name} needs ${res.feet} ft to reach ${x},${y}; ${left()} ft of movement left${turnState(t).dashes ? "" : " (Dash doubles it)"}. Nearest squares it can reach: ${nearestOpen(t, x, y, left())}`, { replan: true });
  }
  const provokes = provokedBy(t, res.squares);
  const theirs = provokes.filter((p) => isPlayers(p.doc));
  const prompt = theirs.length ? `${t.name} leaves ${theirs.map((p) => p.name).join(" and ")}'s reach: Opportunity Attack?` : "";
  const held = await announce(t, `moves${why ? ` ${why}` : ""}.`, { prompt });
  if (held) return held;
  const waypoints = res.squares.slice(1).map(([px, py]) => ({ x: px * g, y: py * g }));
  // The route is already wall-checked square by square; Foundry's own constraint stops tokens short at door frames.
  if (waypoints.length) await t.move(waypoints, { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
  await sleep(300);
  sync();
  // Foundry can still halt an animated move partway (hidden tab, door frames); the checked route stands, so place it.
  if (gridPos(t)[0] !== x || gridPos(t)[1] !== y) {
    await t.move({ x: x * g, y: y * g, action: "displace" });
    await sleep(300);
    sync();
  }
  const [ax, ay] = gridPos(t);
  if (ax !== x || ay !== y) throw new Error(`${t.name} stopped at ${ax},${ay}, not ${x},${y}`);
  if (game.combat) turnState(t).moved += res.feet;
  const others = provokes.filter((p) => !isPlayers(p.doc)).map((p) => p.name);
  return { ...summarize(t), feet: res.feet, movementLeft: left(), ...(provokes.length ? { provokes: provokes.map((p) => p.name) } : {}), ...(others.length ? { note: `provoked ${others.join(", ")} (Claude decides their Opportunity Attacks: SoloDM.reactionAttack)` } : {}) };
}

async function dashStep(t, as = "action") {
  spend(t, as, "Dash");
  turnState(t).dashes++;
  return { dash: `${t.name} Dashes (${as === "bonus" ? "bonus action" : "action"}): ${movementLeft(t)} ft of movement left` };
}

// Moves a creature toward a target on its turn: along the best route, stopping as soon as the target
// is within its reach, or as far as its movement left carries it. Measures and moves in one call.
// with: the attack it means to make, whose reach counts (a longsword's 5 ft, not a glaive's 10).
async function approach(name, target, { reach: reachFt, with: label, why = "", share = false, dash = false, as = "action" } = {}) {
  const t = assertTurn(name);
  if (dash) await dashStep(t, as);
  const tgt = tok(target);
  const tfp = footprint(tgt);
  const r = reachFt ?? meleeReachOf(t.actor, label);
  const goalTest = (fp) => inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp));
  const res = bestRoute(t, goalTest, { share });
  if (!res) throw new StepSkip(`${t.name} has no route to ${tgt.name} within 300 ft`, { replan: true });
  const result = (moved) => {
    const fp = footprint(t);
    const feet = footprintDistance(fp, tfp);
    return { ...moved, target: tgt.name, feetToTarget: feet, inReach: inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp)) };
  };
  if (res.squares.length === 1) return result({ ...summarize(t), feet: 0, movementLeft: movementLeft(t) });
  // The furthest square along the route the movement left covers, never one a living token stands in.
  const speeds = speedsOf(t.actor), cost = stepCostFor(t, res.mode);
  const left = movementLeft(t, res.mode);
  const taken = new Set(scene().tokens.contents.filter((o) => o.id !== t.id && !isDead(o)).flatMap((o) => {
    const fp = footprint(o), out = [];
    for (let dx = 0; dx < fp.w; dx++) for (let dy = 0; dy < fp.h; dy++) out.push(`${fp.x + dx},${fp.y + dy}`);
    return out;
  }));
  const free = ([x, y]) => {
    for (let dx = 0; dx < Math.max(1, Math.round(t.width)); dx++)
      for (let dy = 0; dy < Math.max(1, Math.round(t.height)); dy++) if (taken.has(`${x + dx},${y + dy}`)) return false;
    return true;
  };
  for (let k = res.squares.length - 1; k > 0; k--) {
    const sq = res.squares[k];
    if (pathCost(res.squares.slice(0, k + 1), speeds, cost, res.mode).feet > left) continue;
    if (!share && !free(sq)) continue;
    const moved = await move(name, sq[0], sq[1], why || `toward ${tgt.name}`, { share });
    return moved.held ? moved : result(moved);
  }
  return result({ ...summarize(t), feet: 0, movementLeft: left, note: "no square along the route within its movement" });
}

// ---------------------------------------------------------------------------
// Perception: what each PC can actually see right now, by that PC's own vision
// (walls, doors, light, darkvision). Run before describing any area.

const DOOR_STATE = { 0: "closed", 1: "open", 2: "locked" };

async function perceive(names) {
  sync();
  const s = scene();
  const pcs = names ? [names].flat().map(tok) : s.tokens.contents.filter(isParty);
  const before = canvas.tokens.controlled.map((t) => t.id);
  const report = { scene: s.name, tokenVision: s.tokenVision, pcs: {} };
  try {
    for (const pc of pcs) {
      pc.object.control({ releaseOthers: true });
      canvas.perception.update({ initializeVision: true, refreshVision: true });
      sync();
      // Vision is tested twice: Foundry's own test, and a line of sight from this token through no
      // sight-blocking wall. A token without vision of its own (a familiar with sight off) leaves the
      // GM client seeing everything, so Foundry's test alone would list rooms behind walls.
      const eye = pc.object.center;
      const clear = (p) => !CONFIG.Canvas.polygonBackends.sight.testCollision(eye, p, { type: "sight", mode: "any" });
      const inSight = (t) => {
        const c = t.object.center, r = t.object.w / 3;
        return [c, { x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y - r }, { x: c.x - r, y: c.y + r }, { x: c.x + r, y: c.y + r }].some(clear);
      };
      const sees = s.tokens.contents
        .filter((t) => t.id !== pc.id && t.object && !t.hidden)
        .filter((t) => canvas.visibility.testVisibility(t.object.center, { tolerance: t.object.w / 3, object: t.object }) && inSight(t))
        .map((t) => ({ name: t.name, pc: isParty(t), at: gridPos(t), feet: footprintDistance(footprint(pc), footprint(t)) }));
      const doors = canvas.walls.placeables
        .filter((w) => w.document.door === 1 || (w.document.door === 2 && w.document.ds === 1))
        .filter((w) => {
          // A door's center lies inside its wall; test it and a point nudged 30 px toward the PC.
          const c = pc.object.center, dx = c.x - w.center.x, dy = c.y - w.center.y, len = Math.hypot(dx, dy) || 1;
          const near = { x: w.center.x + (dx / len) * 30, y: w.center.y + (dy / len) * 30 };
          return canvas.visibility.testVisibility([w.center, near], { tolerance: 20 }) && clear(near);
        })
        .map((w) => ({ state: DOOR_STATE[w.document.ds], at: [Math.floor(w.center.x / s.grid.size), Math.floor(w.center.y / s.grid.size)] }));
      // GM-hidden tokens in this PC's view (hazards, lurkers): for Claude's eyes, revealed only when perceived in play.
      // Tested by position: Foundry reports a hidden token itself as never visible.
      const hiddenInView = s.tokens.contents
        .filter((t) => t.hidden && t.object)
        .filter((t) => canvas.visibility.testVisibility(t.object.center, { tolerance: t.object.w / 3 }) && inSight(t))
        .map((t) => ({ name: t.name, at: gridPos(t), feet: footprintDistance(footprint(pc), footprint(t)) }));
      report.pcs[pc.name] = { at: gridPos(pc), sees, doors, hiddenInView, ...(pc.sight?.enabled === false ? { note: "no vision on its token: walls only, light and darkness not tested" } : {}) };
    }
  } finally {
    canvas.tokens.releaseAll();
    for (const id of before) canvas.tokens.get(id)?.control({ releaseOthers: false });
    canvas.perception.update({ initializeVision: true, refreshVision: true });
    sync();
  }
  return report;
}

// perceive() as one line per PC, for results that come back with other calls.
async function perceiveLines(names) {
  const r = await perceive(names);
  return Object.entries(r.pcs).map(([pc, v]) => {
    const sees = v.sees.map((s) => `${s.name} ${s.feet} ft`).join(", ") || "nobody";
    const doors = v.doors.map((d) => `${d.state} door at ${d.at.join(",")}`).join(", ");
    const hidden = v.hiddenInView.map((s) => `${s.name} ${s.feet} ft`).join(", ");
    return `${pc} at ${v.at.join(",")} sees ${sees}${doors ? `; ${doors}` : ""}${hidden ? `; GM-hidden in view: ${hidden}` : ""}${v.note ? ` (${v.note})` : ""}`;
  });
}

function setTargets(names) {
  const ids = [names].flat().filter(Boolean).map((n) => tok(n).id);
  canvas.tokens.setTargets(ids);
}

// Hold: the player's "Hold!" macro sets a flag on their user; "Go" clears it.
function holder() {
  return game.users.find((u) => !u.isGM && u.getFlag(MODULE, "hold")) ?? null;
}

async function clearHold() {
  for (const u of game.users.filter((u) => !u.isGM && u.getFlag(MODULE, "hold"))) await u.unsetFlag(MODULE, "hold");
  return "Hold cleared";
}

// Announces a creature's next action in chat, then waits out the reaction window.
// Returns null to proceed, or a held result if the player pressed Hold before or during the window.
// prompt names a reaction they could take here ("Shield?", "Opportunity Attack?"); it is shown in the
// announcement and the window is doubled so they have time to press Hold. A prompted window also keeps
// listening for LATE_HOLD_MS after it closes, so a Hold! pressed a moment late still stops the action.
const LATE_HOLD_MS = 2000;
async function announce(token, text, { prompt = "" } = {}) {
  const tokenDoc = typeof token === "string" ? tok(token) : token;
  const already = holder();
  if (already) return { held: true, by: already.name, before: text };
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ token: tokenDoc }),
    content: `<p><strong>${tokenDoc.name}:</strong> ${text}${prompt ? ` <em>(${prompt} Hold! to react.)</em>` : ""}</p>`,
  });
  const ms = (game.settings.get(MODULE, "reactionWindowSeconds") ?? 4) * 1000 * (prompt ? 2 : 1) + (prompt ? LATE_HOLD_MS : 0);
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await sleep(250);
    const h = holder();
    if (h) {
      await ChatMessage.create({ content: `<p><em>Held for ${h.name} before: ${text}</em></p>` });
      return { held: true, by: h.name, before: text };
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Damage. dnd5e applies a list of damage descriptions ({value, type, properties}), with the target's
// resistances, immunities and vulnerabilities, through actor.applyDamage. The helpers keep a snapshot
// of hit points before each application, so undoDamage can put them back.

function damagesOf(rolls) {
  return [rolls].flat().filter(Boolean).map((r) => ({ value: Math.max(0, r.total), type: r.options?.type ?? "", properties: new Set(r.options?.properties ?? []) }));
}

function damageTotal(damages) {
  return damages.reduce((n, d) => n + d.value, 0);
}

function damageTypes(damages) {
  return [...new Set(damages.map((d) => d.type).filter(Boolean))];
}

function storeDamages(damages) {
  return damages.map((d) => ({ value: d.value, type: d.type, properties: [...(d.properties ?? [])] }));
}

function loadDamages(stored) {
  return stored.map((d) => ({ value: d.value, type: d.type, properties: new Set(d.properties ?? []) }));
}

// "2d6 fire", "2d6[fire] + 1d6[cold]", {formula, type}, or a list of them, as [{formula, type}].
function parseDamage(spec) {
  if (!spec) return [];
  if (Array.isArray(spec)) return spec.flatMap(parseDamage);
  if (typeof spec === "object") return [{ formula: String(spec.formula), type: spec.type ?? "" }];
  const s = String(spec).trim();
  if (/\[[a-z]+\]/i.test(s)) {
    return s.split(/\s*\+\s*(?=[^\]]*(?:\[|$))/).map((part) => {
      const m = part.match(/^(.*?)\s*\[([a-z]+)\]\s*$/i);
      return m ? { formula: m[1], type: m[2].toLowerCase() } : { formula: part, type: "" };
    });
  }
  const m = s.match(/^(.*?)\s+([a-z]+)$/i);
  if (m && (CONFIG.DND5E.damageTypes[m[2].toLowerCase()] || CONFIG.DND5E.healingTypes[m[2].toLowerCase()])) return [{ formula: m[1], type: m[2].toLowerCase() }];
  return [{ formula: s, type: "" }];
}

// Rolls damage from a formula spec and posts it as one chat message. crit doubles the dice.
async function rollDamage(spec, speakerDoc, flavor = "", { crit = false } = {}) {
  const DamageRoll = CONFIG.Dice.DamageRoll;
  const rolls = [];
  for (const p of parseDamage(spec)) {
    const r = new DamageRoll(p.formula, {}, { type: p.type, isCritical: crit });
    await r.evaluate();
    rolls.push(r);
  }
  const speaker = speakerDoc ? ChatMessage.getSpeaker({ token: speakerDoc }) : { alias: "DM" };
  let msg = null;
  try { msg = await ChatMessage.create({ type: "damage", rolls, speaker, flavor, system: { targets: [] } }); }
  catch { msg = await ChatMessage.create({ rolls, speaker, flavor }); }
  return { rolls, damages: damagesOf(rolls), messageId: msg?.id ?? null, total: rolls.reduce((n, r) => n + r.total, 0) };
}

// Hit point snapshots taken before the helpers apply damage or healing, so undoDamage can restore them.
let lastApplied = [];
function snapshot(doc) {
  const hp = hpOf(doc.actor);
  const death = doc.actor.system.attributes?.death;
  return { tokenId: doc.id, sceneId: doc.parent.id, name: doc.name, at: Date.now(), hp: { value: hp?.value, temp: hp?.temp ?? 0 }, death: death ? { success: death.success ?? 0, failure: death.failure ?? 0 } : null };
}

// Applies damage descriptions to a token with a multiplier (0.5 for a successful save against half
// damage). reduce: feet off the total first (Deflect Attacks). crit: a critical hit, for the death save
// rule. Then the upkeep dnd5e leaves to the DM: a creature's Concentration save (rolled by the GM
// client for anything not the player's), and a downed PC's failed death saves.
async function applyTo(doc, damages, { multiplier = 1, reduce = 0, crit = false, label = "", held = null } = {}) {
  const actor = doc.actor;
  const before = snapshot(doc);
  let list = damages;
  if (reduce) {
    let left = reduce;
    list = damages.map((d) => {
      const cut = Math.min(left, d.value);
      left -= cut;
      return { ...d, value: d.value - cut };
    });
  }
  await actor.applyDamage(list, { multiplier });
  lastApplied = [...lastApplied.filter((e) => Date.now() - e.at < 600000).slice(-30), { ...before, damages: storeDamages(damages), multiplier, crit, label }];
  await sleep(150);
  sync();
  const hpAfter = hpOf(actor);
  const lost = (before.hp.value + before.hp.temp) - ((hpAfter?.value ?? 0) + (hpAfter?.temp ?? 0));
  const notes = [];
  if (lost > 0 && !isPlayers(doc) && actor.concentration?.effects?.size && hpAfter?.value > 0) notes.push(await concentrationFor(doc, lost));
  if (lost > 0 && actor.type === "character" && before.hp.value === 0) notes.push(await downedHit(doc, lost, crit));
  else if (actor.type === "character" && before.hp.value > 0 && hpAfter?.value === 0) {
    const overflow = Math.max(0, damageTotal(list) * multiplier - before.hp.value - before.hp.temp);
    if (overflow >= hpAfter.max) notes.push(`${doc.name} takes ${overflow} damage past 0 HP, at least its HP maximum: instant death`);
    else notes.push(`${doc.name} drops to 0 HP: unconscious and making death saves`);
  }
  return { ...summarize(doc), ...(notes.filter(Boolean).length ? { notes: notes.filter(Boolean) } : {}) };
}

// A creature's Concentration save after damage, rolled from its token's actor; a failure ends it.
async function concentrationFor(doc, damage) {
  const actor = doc.actor;
  const dc = actor.getConcentrationDC?.(damage) ?? Math.max(10, Math.floor(damage / 2));
  const rolls = await actor.rollConcentration({ target: dc }, { configure: false }, { data: { speaker: ChatMessage.getSpeaker({ token: doc }) } });
  const r = rolls?.[0];
  if (!r) return `${doc.name}: Concentration save DC ${dc} not rolled`;
  const ok = r.isSuccess ?? r.total >= dc;
  if (!ok) await actor.endConcentration();
  return `${doc.name} Concentration save ${r.total} vs DC ${dc}: ${ok ? "holds" : "lost, concentration ended"}`;
}

// Damage to a PC already at 0 HP: one failed death save, two for a critical hit; damage at least its
// HP maximum kills outright.
async function downedHit(doc, damage, crit) {
  const actor = doc.actor;
  const death = actor.system.attributes.death;
  const max = hpOf(actor).max;
  if (damage >= max) {
    await actor.update({ "system.attributes.death.failure": 3 });
    return `${doc.name} took ${damage} damage at 0 HP, at least its HP maximum: dead`;
  }
  const failures = Math.min(3, (death.failure ?? 0) + (crit ? 2 : 1));
  await actor.update({ "system.attributes.death.failure": failures });
  return `${doc.name} took damage at 0 HP: ${crit ? "two failed death saves (critical hit)" : "one failed death save"}, ${failures}/3${failures >= 3 ? ", dead" : ""}`;
}

// Puts back the hit points (and death saves) a token had before the last damage the helpers applied
// to it. That damage is held again, so applyHeld or continueTurn({apply}) lands it once a late reaction
// is resolved.
async function undoDamage(name) {
  const t = tok(name);
  const e = lastApplied.findLast((x) => x.tokenId === t.id);
  if (!e) throw new Error(`No damage applied by the helpers to ${t.name} to undo`);
  await t.actor.update({
    "system.attributes.hp.value": e.hp.value, "system.attributes.hp.temp": e.hp.temp,
    ...(e.death ? { "system.attributes.death.success": e.death.success, "system.attributes.death.failure": e.death.failure } : {}),
  }, { dnd5e: { concentrationCheck: false } });
  lastApplied = lastApplied.filter((x) => x !== e);
  heldDamage = [...heldDamage.filter((h) => h.tokenId !== t.id), { tokenId: t.id, sceneId: e.sceneId, damages: e.damages, multiplier: e.multiplier, crit: e.crit, name: t.name, label: e.label }];
  await sleep(300);
  sync();
  return `${t.name}: damage undone -> ${who(summarize(t))}; held again: applyHeld or continueTurn({apply}) lands it once the reaction is resolved`;
}

// Damage held at a reaction window. applyHeld lands it: halve (Uncanny Dodge) and reduce (Deflect
// Attacks: {Nell: 9}, or a number for every target) by token name, skip for none.
let heldDamage = [];
async function applyHeld({ halve = [], reduce = 0, skip = [], multiplier } = {}) {
  if (!heldDamage.length) return "No held damage";
  const out = [];
  for (const h of heldDamage) {
    const t = game.scenes.get(h.sceneId)?.tokens.get(h.tokenId);
    if (!t) { out.push(`${h.name}: token is gone`); continue; }
    if ([skip].flat().includes(t.name)) { out.push(`${t.name}: skipped`); continue; }
    let mult = multiplier ?? h.multiplier;
    if ([halve].flat().includes(t.name)) mult *= 0.5;
    if (!mult) { out.push(`${t.name}: no damage (x0)`); continue; }
    const cut = typeof reduce === "number" ? reduce : (reduce?.[t.name] ?? 0);
    const after = await applyTo(t, loadDamages(h.damages), { multiplier: mult, reduce: cut, crit: h.crit, label: h.label });
    out.push(`${who(after)}${after.notes ? ` (${after.notes.join("; ")})` : ""}`);
  }
  heldDamage = [];
  return out;
}

// A public d20 roll against a DC in Foundry chat (a flat check, for a rule that calls for one).
async function flat(dc, label = "", speaker) {
  const roll = await new Roll("1d20").evaluate();
  const ok = roll.total >= dc;
  await roll.toMessage({ speaker: speaker ?? { alias: "DM" }, flavor: `d20 vs DC ${dc}${label ? ` (${label})` : ""}: <strong>${ok ? "success" : "failure"}</strong>` });
  return { dc, total: roll.total, success: ok };
}

// ---------------------------------------------------------------------------
// Attacks. An item by name (a weapon, a monster's Bite or Claw) with an attack activity. Advantage
// and disadvantage that dnd5e leaves to the DM are worked out from conditions and position, and each
// one is named in the result:
//   attacker: blinded, frightened, poisoned, prone, restrained (disadvantage); invisible, hiding (advantage)
//   target: blinded, paralyzed, petrified, restrained, stunned, unconscious (advantage); prone (advantage
//     within 5 ft, disadvantage beyond); invisible, hiding, dodging (disadvantage)
//   ranged: beyond normal range, or a hostile creature within 5 ft that is not incapacitated (disadvantage)
// A hit on a paralyzed or unconscious target from within 5 ft is a critical hit.
// adv / dis add a source (Pack Tactics, Reckless Attack, a reaction); auto: false turns the list off.

function itemNamed(actor, label, { types } = {}) {
  const low = String(label).toLowerCase();
  const items = actor.items.filter((i) => !types || types.includes(i.type));
  return items.find((i) => i.name === label) ?? items.find((i) => i.name.toLowerCase() === low)
    ?? items.find((i) => i.name.toLowerCase().startsWith(low)) ?? null;
}

function activitiesOf(item) {
  const a = item?.system.activities;
  return a ? [...(a.contents ?? a.values?.() ?? a)] : [];
}

function attackActivity(actor, label, activityName) {
  const item = itemNamed(actor, label);
  if (!item) return { error: `has no item "${label}" (attacks: ${actor.items.filter((i) => activitiesOf(i).some((a) => a.type === "attack")).map((i) => i.name).join(", ") || "none"})` };
  const acts = activitiesOf(item).filter((a) => a.type === "attack");
  const activity = activityName ? acts.find((a) => a.name.toLowerCase() === activityName.toLowerCase()) : acts[0];
  if (!activity) return { error: `has no attack on "${item.name}"${activityName ? ` named "${activityName}"` : ""}` };
  return { item, activity };
}

function acOf(actor) {
  return actor?.system.attributes?.ac?.value ?? 10;
}

function rollMode(a, t, activity, { mode, adv = [], dis = [], auto = true } = {}) {
  const advs = [adv].flat().filter(Boolean).map((x) => (x === true ? "given" : x));
  const diss = [dis].flat().filter(Boolean).map((x) => (x === true ? "given" : x));
  const kind = attackKind(activity, mode);
  const feet = footprintDistance(footprint(a), footprint(t));
  let autoCrit = false;
  if (auto) {
    const A = a.actor, T = t.actor;
    for (const s of ["blinded", "frightened", "poisoned", "prone", "restrained"]) if (hasStatus(A, s)) diss.push(`${a.name} ${s}`);
    for (const s of ["invisible", "hiding"]) if (hasStatus(A, s)) advs.push(`${a.name} ${s}`);
    for (const s of ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"]) if (hasStatus(T, s)) advs.push(`${t.name} ${s}`);
    if (hasStatus(T, "prone")) (feet <= 5 ? advs : diss).push(`${t.name} prone${feet <= 5 ? " within 5 ft" : " beyond 5 ft"}`);
    for (const s of ["invisible", "hiding"]) if (hasStatus(T, s)) diss.push(`${t.name} ${s}`);
    if (hasStatus(T, "dodging") && !isIncapacitated(T)) diss.push(`${t.name} dodging`);
    if (kind === "ranged") {
      const short = activity.item.system.range?.value ?? activity.range?.value;
      if (short && feet > short) diss.push(`beyond normal range (${short} ft)`);
      const close = scene().tokens.contents.find((o) => o.id !== a.id && isHostile(a, o) && !isDead(o) && !isIncapacitated(o.actor) && !o.hidden
        && footprintDistance(footprint(a), footprint(o)) <= 5);
      if (close) diss.push(`${close.name} within 5 ft of ${a.name}`);
    }
    autoCrit = feet <= 5 && (hasStatus(T, "paralyzed") || hasStatus(T, "unconscious"));
  }
  return { advs, diss, kind, feet, autoCrit };
}

// Range and reach for an attack: null when the attack can be made, or why not.
function attackRangeProblem(a, t, activity, mode) {
  const kind = attackKind(activity, mode);
  const feet = footprintDistance(footprint(a), footprint(t));
  if (kind === "melee") {
    const r = activity.range?.reach ?? activity.item.system.range?.reach ?? 5;
    if (!inReach(footprint(a), footprint(t), r) || wallBetween(center(footprint(a)), center(footprint(t)))) return `${t.name} is ${feet} ft from ${a.name}, out of reach (${r} ft) for ${activity.item.name}`;
    return null;
  }
  const long = activity.item.system.range?.long || activity.range?.long || activity.item.system.range?.value || activity.range?.value;
  if (long && feet > long) return `${t.name} is ${feet} ft from ${a.name}, beyond ${activity.item.name}'s long range (${long} ft)`;
  if (wallBetween(center(footprint(a)), center(footprint(t)), "sight")) return `a wall blocks ${a.name}'s line of sight to ${t.name}`;
  return null;
}

function outcomeOf(roll, ac, { autoCrit = false } = {}) {
  if (!roll) return "unknown";
  if (roll.isFumble) return "critical miss";
  if (roll.isCritical) return "critical";
  if (roll.total >= ac) return autoCrit ? "critical" : "hit";
  return "miss";
}

// hitPrompt: a reaction triggered by the hit itself (Shield): a window after the attack roll hits and
// before damage is rolled; continueTurn({acBonus: 5}) then rechecks the hit against AC + 5.
// onDamage: a reaction triggered by taking damage (Uncanny Dodge, Deflect Attacks), in a window between
// the damage roll and its application. declared: the player said ahead of time they take it, so the
// window stops the turn without waiting for Hold!.
// acBonus, with reaction naming it: a declared reaction that raises AC against this attack and has no
// effect on the sheet; the hit is judged against AC plus the bonus.
// outOfTurn: a reaction attack (reactionAttack), allowed when it is not the attacker's turn.
// downed: attack a PC who is down even though others stand; without it the attack stops the turn.
// mode: the attack mode ("thrown", "twoHanded", "offhand"); activity: the attack's name on the item.
async function attack(attacker, target, label, { prompt = "", onDamage = "", hitPrompt = "", declared = false, acBonus = 0, reaction = "", outOfTurn = false, downed = false, mode, activity: activityName, adv, dis, auto = true, as } = {}) {
  const a = outOfTurn ? creatureTok(attacker) : assertTurn(attacker);
  const t = tok(target);
  if (isDead(t)) throw new StepSkip(`${t.name} is already dead or defeated (HP ${hpOf(t.actor)?.value ?? "?"})`);
  if (!downed && isParty(t) && isDown(t)) {
    const up = scene().tokens.contents.filter((o) => isParty(o) && !o.hidden && o.actor?.type === "character" && !isDown(o));
    if (up.length) throw new StepSkip(`${t.name} is down and ${up.map((o) => o.name).join(", ")} ${up.length === 1 ? "stands" : "stand"}: choose a new target, or {downed: true} to attack anyway`, { replan: true });
  }
  if (hasStatus(t.actor, "coverTotal")) throw new StepSkip(`${t.name} has total cover and cannot be targeted`);
  const found = attackActivity(a.actor, label, activityName);
  if (found.error) throw new StepSkip(`${a.name} ${found.error}`);
  const { item, activity } = found;
  if (item.type === "weapon" && item.system.quantity === 0) throw new StepSkip(`${a.name} has no ${item.name} left`);
  const problem = attackRangeProblem(a, t, activity, mode);
  if (problem) throw new StepSkip(problem);
  if (outOfTurn) spend(a, "reaction", `${item.name} at ${t.name}`);
  else if (as) spend(a, as, `${item.name}`);
  else if (game.combat && !turnState(a).action) turnState(a).action = "Attack";
  setTargets(t);
  const m = rollMode(a, t, activity, { mode, adv, dis, auto });
  const modeText = m.advs.length && m.diss.length ? "advantage and disadvantage cancel" : m.advs.length ? "advantage" : m.diss.length ? "disadvantage" : "";
  const held = await announce(a, `${outOfTurn ? "reacts: " : ""}${!outOfTurn && turnState(a).attacks ? "attacks again" : "attacks"} ${t.name} with ${item.name}${modeText ? ` (${modeText})` : ""}.`, { prompt });
  if (held) return held;
  if (acBonus) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: t }), content: `<p><strong>${t.name}:</strong> ${reaction || "a reaction"} (+${acBonus} AC against this attack).</p>` });
  const ac = acOf(t.actor) + acBonus;
  const rolls = await activity.rollAttack({ advantage: m.advs.length > 0, disadvantage: m.diss.length > 0, attackMode: mode, target: ac }, { configure: false }, {});
  const roll = rolls?.[0];
  if (!roll) throw new StepSkip(`dnd5e rolled nothing for ${a.name}'s ${item.name} (check ammunition and that the item is equipped)`);
  if (!outOfTurn && game.combat) turnState(a).attacks++;
  // Attacking gives away a hiding creature's position.
  if (hasStatus(a.actor, "hiding")) await a.actor.toggleStatusEffect("hiding", { active: false });
  const outcome = outcomeOf(roll, ac, { autoCrit: m.autoCrit });
  const result = { attacker: a.name, target: t.name, attack: item.name, total: roll.total, d20: roll.d20?.total ?? null, ac, outcome,
    ...(m.advs.length ? { advantage: m.advs } : {}), ...(m.diss.length ? { disadvantage: m.diss } : {}), ...(acBonus ? { recheck: `against AC ${ac} with ${reaction || "the reaction"} (+${acBonus})` } : {}) };
  if (!HIT.has(outcome)) return result;
  if (hitPrompt) {
    const text = `${item.name} ${outcome === "critical" ? "critically hits" : "hits"} ${t.name} (${roll.total}).`;
    const hitHeld = declared ? await declaredStop(a, text, hitPrompt) : await announce(a, text, { prompt: hitPrompt });
    if (hitHeld) {
      heldHit = { attackerId: a.id, targetId: t.id, sceneId: t.parent.id, label: item.name, activityId: activity.id, itemId: item.id, total: roll.total, natural: roll.d20?.total ?? null, crit: outcome === "critical", fumble: !!roll.isFumble, autoCrit: m.autoCrit, mode, name: t.name, onDamage };
      return { ...result, ...hitHeld, hitHeld: true };
    }
  }
  return attackDamage(a, t, activity, outcome, result, { onDamage, declared, mode });
}

// The damage half of an attack: rolled for the outcome, then applied after the damage window.
async function attackDamage(a, t, activity, outcome, result, { onDamage = "", declared = false, mode } = {}) {
  const crit = outcome === "critical";
  const rolls = await activity.rollDamage({ isCritical: crit, attackMode: mode }, { configure: false }, {});
  const damages = damagesOf(rolls);
  result.damage = damageTotal(damages);
  if (!rolls?.length) return { ...result, targetAfter: null, note: "no damage roll" };
  const held = await damageWindow(a, `${activity.item.name} hits ${t.name} for ${result.damage} ${damageTypes(damages).join(" and ")} damage${crit ? " (critical hit)" : ""}.`, onDamage, declared && !!onDamage);
  if (held) {
    heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, damages: storeDamages(damages), multiplier: 1, crit, name: t.name, label: activity.item.name }];
    return { ...result, ...held, damageHeld: true };
  }
  result.targetAfter = await applyTo(t, damages, { crit, label: activity.item.name });
  return result;
}

// Posts the damage about to land and waits the doubled window; returns a held result or null.
async function damageWindow(sourceDoc, text, ask, declared = false) {
  if (!ask) return null;
  if (declared) return declaredStop(sourceDoc, text, ask);
  return announce(sourceDoc, text, { prompt: ask });
}

// A reaction the player declared ahead of time: posts the moment and stops as if they had pressed Hold!.
async function declaredStop(sourceDoc, text, ask) {
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: sourceDoc }), content: `<p><strong>${sourceDoc.name}:</strong> ${text} <em>(${ask} declared)</em></p>` });
  return { held: true, by: "a declared reaction", before: text };
}

// An attack that hit and was held before its damage (hitPrompt: Shield and other reactions triggered by
// a hit). resolveHit rechecks it against the target's AC as it is now plus acBonus (Shield's +5 when no
// effect carries it), and rolls and applies the damage if it still hits.
let heldHit = null;

async function resolveHit(acBonus = 0) {
  if (!heldHit) return null;
  const h = heldHit;
  heldHit = null;
  const s = game.scenes.get(h.sceneId);
  const a = s?.tokens.get(h.attackerId), t = s?.tokens.get(h.targetId);
  if (!a || !t) return { attack: h.label, target: h.name, outcome: "token gone" };
  const ac = acOf(t.actor) + acBonus;
  const outcome = h.fumble ? "critical miss" : h.crit ? "critical" : h.total >= ac ? (h.autoCrit ? "critical" : "hit") : "miss";
  const result = { attacker: a.name, target: t.name, attack: h.label, total: h.total, ac, outcome, recheck: `against AC ${ac} now${acBonus ? ` (${acBonus > 0 ? "+" : ""}${acBonus} for the reaction)` : ""}` };
  if (!HIT.has(outcome)) return result;
  const activity = a.actor.items.get(h.itemId)?.system.activities?.get(h.activityId);
  if (!activity) return { ...result, note: "the attack's item is gone; roll damage by hand" };
  setTargets(t);
  return attackDamage(a, t, activity, outcome, result, { onDamage: h.onDamage, mode: h.mode });
}

// A token Claude may act for out of its own turn: anything but the player's PCs.
function creatureTok(name) {
  sync();
  const t = tok(name);
  if (isPlayers(t)) throw new Error(`${t.name} is the player's; Claude does not act for them`);
  return t;
}

// A creature's reaction attack outside its own turn (an Opportunity Attack): the same as attack, with
// no turn check, and it spends the creature's reaction. Returns the result with its readable line.
async function reactionAttack(creature, target, label, opts = {}) {
  const r = await attack(creature, target, label, { ...opts, outOfTurn: true });
  return { line: stepLine(r), ...r };
}

// ---------------------------------------------------------------------------
// Saving throws. Creatures and Claude's PC roll from their token's actor (rollSavingThrow), so the
// sheet's bonuses and advantages count. A paralyzed, petrified, stunned or unconscious creature fails
// Strength and Dexterity saves automatically. The player rolls their own PCs' saves from a request card.

const AUTO_FAIL = ["paralyzed", "petrified", "stunned", "unconscious"];

function abilityKey(name) {
  if (!name) return null;
  const n = String(name).toLowerCase();
  const abilities = CONFIG.DND5E.abilities;
  if (abilities[n]) return n;
  for (const [k, v] of Object.entries(abilities)) {
    const label = game.i18n.localize(v.label ?? "").toLowerCase();
    if (label === n || (v.fullKey && v.fullKey === n) || label.startsWith(n)) return k;
  }
  return n.slice(0, 3);
}

function skillKey(name) {
  if (!name) return null;
  const n = String(name).toLowerCase();
  const skills = CONFIG.DND5E.skills;
  if (skills[n]) return n;
  for (const [k, v] of Object.entries(skills)) {
    const label = game.i18n.localize(v.label ?? "").toLowerCase();
    if (label === n || (v.fullKey && v.fullKey === n) || label.replace(/\s+/g, "") === n.replace(/\s+/g, "")) return k;
  }
  return null;
}

// A statistic by name: {kind: "save" | "check" | "skill", key}. "dex", "Dexterity", "perception", "prc",
// "concentration", "death".
function statOf(stat, kind = "save") {
  const s = String(stat ?? "").toLowerCase();
  if (s === "concentration" || s === "death") return { kind: "save", key: s };
  const skill = skillKey(s);
  if (skill && kind !== "save") return { kind: "skill", key: skill };
  if (skill && !CONFIG.DND5E.abilities[s] && !abilityKey(s)) return { kind: "skill", key: skill };
  return { kind, key: abilityKey(s) };
}

async function rollSaveFor(doc, ability, dc, { advantage = false, disadvantage = false, secret = false, flavor, origin } = {}) {
  const key = abilityKey(ability);
  const auto = ["str", "dex"].includes(key) ? AUTO_FAIL.find((s) => hasStatus(doc.actor, s)) : null;
  if (auto) {
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: doc }), content: `<p><strong>${doc.name}</strong> fails the ${CONFIG.DND5E.abilities[key]?.label ? game.i18n.localize(CONFIG.DND5E.abilities[key].label) : key} save automatically (${auto}).</p>` });
    return { total: null, outcome: "failure", auto };
  }
  const message = { data: { speaker: ChatMessage.getSpeaker({ token: doc }), ...(flavor ? { flavor } : {}), ...(origin ? { system: origin } : {}) } };
  if (secret) message.rollMode = CONST.DICE_ROLL_MODES?.PRIVATE ?? "gmroll";
  const rolls = await doc.actor.rollSavingThrow({ ability: key, target: dc, advantage, disadvantage }, { configure: false }, message);
  const r = rolls?.[0];
  if (!r) return { total: null, outcome: null, error: `no ${key} save` };
  const ok = r.isSuccess ?? r.total >= dc;
  return { total: r.total, d20: r.d20?.total ?? null, outcome: ok ? "success" : "failure", messageId: r.parent?.id ?? null, ...(r.d20?.total === 20 ? { natural: 20 } : r.d20?.total === 1 ? { natural: 1 } : {}) };
}

// legendary: "auto" spends a Legendary Resistance on every failed save while any are left; otherwise a
// failure with some left says so, and legendaryResistance(name) spends one afterwards.
async function rollSaves(docs, ability, dc, opts = {}) {
  const out = {};
  for (const d of docs) {
    out[d.name] = await rollSaveFor(d, ability, dc, opts);
    const lr = d.actor.system.resources?.legres;
    if (out[d.name].outcome !== "failure" || !(lr?.value > 0)) continue;
    if (opts.legendary === "auto") {
      const line = await legendaryResistance(d.name, out[d.name].messageId).catch((e) => e.message);
      out[d.name] = { ...out[d.name], outcome: "success", legendary: line };
    } else out[d.name].legendary = `Legendary Resistance ${lr.value}/${lr.max} left: SoloDM.legendaryResistance("${d.name}") turns this failure into a success`;
  }
  return out;
}

// Spends a use of Legendary Resistance on a creature's failed save (its last one, or the save message
// given), the way the save card's button does. After the save was resolved, its damage and riders are
// Claude's to take back (undoDamage, condition).
async function legendaryResistance(name, messageId) {
  const t = creatureTok(name);
  const lr = t.actor.system.resources?.legres;
  if (!lr?.value) throw new Error(`${t.name} has no Legendary Resistance left`);
  const msg = messageId ? game.messages.get(messageId) : game.messages.contents.findLast((m) => m.type === "save" && m.speaker?.token === t.id && !m.system?.resisted);
  if (msg && t.actor.system.resistSave) await t.actor.system.resistSave(msg);
  else await t.actor.update({ "system.resources.legres.spent": (lr.spent ?? 0) + 1 });
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: t }), content: `<p><strong>${t.name}</strong> uses Legendary Resistance: the failed save becomes a success.</p>` });
  return `${t.name}: Legendary Resistance used, ${t.actor.system.resources.legres.value}/${lr.max} left`;
}

const ONSAVE = { half: 0.5, none: 0, full: 1 };

// Damage and riders by each target's save. rolls: {name: {total, outcome}}; docs: the targets.
// s: {ability, dc, label, damage (formula spec) or damages (rolled), onSave ("half", "none", "full"),
// multipliers ({success, failure} to override), riders ({failure: [...], success: [...]}), onDamage}.
async function resolveSaves(source, s, rolls, docs) {
  const byName = new Map(docs.map((d) => [d.name, d]));
  const result = { save: s.label ?? s.ability, dc: s.dc, outcomes: {} };
  let damages = s.damages ?? null;
  if (!damages && s.damage) damages = (await rollDamage(s.damage, source, s.label ?? "")).damages;
  if (damages) result.damage = damageTotal(damages);
  const onSave = ONSAVE[s.onSave ?? "half"] ?? 0.5;
  const mults = Object.fromEntries(Object.entries(rolls).map(([n, r]) => [n, s.multipliers?.[r.outcome] ?? (r.outcome === "success" ? onSave : 1)]));
  // The damage reaction window: riders still apply, the damage waits for applyHeld().
  let dmgHeld = null;
  if (damages && s.onDamage && source && Object.values(mults).some((m) => m > 0)) {
    dmgHeld = await damageWindow(source, `${s.label ?? "The effect"} deals ${result.damage} ${damageTypes(damages).join(" and ")} damage.`, s.onDamage, s.declared);
    if (dmgHeld) heldDamage = Object.entries(mults).map(([n, m]) => ({ tokenId: byName.get(n).id, sceneId: byName.get(n).parent.id, damages: storeDamages(damages), multiplier: m, name: n, label: s.label }));
  }
  for (const [name, r] of Object.entries(rolls)) {
    const out = (result.outcomes[name] = { total: r.total, outcome: r.outcome ?? r.error, ...(r.auto ? { auto: r.auto } : {}), ...(r.legendary ? { legendary: r.legendary } : {}) });
    const t = byName.get(name);
    if (damages && r.outcome) {
      const mult = mults[name];
      out.multiplier = mult;
      if (mult > 0 && !dmgHeld) {
        const after = await applyTo(t, damages, { multiplier: mult, label: s.label });
        if (after.notes) out.notes = after.notes;
      }
    }
    const riders = s.riders?.[r.outcome];
    if (riders) out.riders = await applyRiders(t, riders, { from: source });
    if (s.effects && r.outcome) out.effects = await s.effects(t, r.outcome);
    out.after = summarize(t);
  }
  return dmgHeld ? { ...result, ...dmgHeld, damageHeld: true } : result;
}

// Targets of a save: a list of names, or an area ({cone, sphere, cube, line, emanation}; see area()).
function saveTargets(spec, from) {
  if (spec && !Array.isArray(spec) && typeof spec === "object" && AREA_SHAPES.some((k) => k in spec)) return areaDocs({ from, ...spec });
  return docsOf(spec ?? []);
}

function docsOf(names) {
  return [names].flat().filter(Boolean).map((n) => (typeof n === "string" ? tok(n) : n.document ?? n));
}

// The player's saves for a set of their PCs: a request card each, then waited for (up to `timeout`
// seconds; a running turn returns {running} meanwhile). A roll already in chat since `since` counts.
async function playerSaves(j, pcs, ability, dc, { label, since = Date.now(), quiet = false, timeout = 900, hideDC = false } = {}) {
  const seen = await waitForRoll(pcs, ability, { since, timeout: 0, kind: "save" });
  if (seen.waitingOn.length && !quiet) await requestRoll(seen.waitingOn, ability, { dc, label, kind: "save", showDC: !hideDC });
  if (j) j.waitingFor = `${pcs.join(", ")}: ${ability} save`;
  const deadline = Date.now() + timeout * 1000;
  let w;
  do w = await waitForRoll(pcs, ability, { since, timeout: 40, kind: "save" });
  while (!w.done && !w.held && Date.now() < deadline);
  if (j) j.waitingFor = null;
  return w;
}

async function saveStep(j, creature, s) {
  const ability = s.ability ?? s.stat;
  const docs = saveTargets(s.area ?? s.on ?? s.pcs ?? s.pc, creature);
  const names = docs.map((d) => d.name);
  if (s.as) spend(creature, s.as, s.label ?? "a save effect");
  const held = s.quiet ? null : await announce(creature, s.text ?? `${s.label ?? "uses an ability"}: ${names.join(", ") || "nobody"}, DC ${s.dc} ${ability} save.`);
  if (held) return held;
  if (!docs.length) return { save: s.label ?? ability, dc: s.dc, outcomes: {}, note: "nobody in the area" };
  // The player rolls their own PCs' saves; the GM client rolls everyone else's, creatures included.
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    const w = await playerSaves(j, pcs, ability, s.dc, { label: s.label ?? creature.name, since: s.since ?? j.rollsFrom ?? Date.now(), quiet: s.quiet, timeout: s.timeout ?? 900, hideDC: s.hideDC });
    if (!w.done) return { save: s.label ?? ability, stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, s.dc, { secret: s.secret, advantage: s.advantage, disadvantage: s.disadvantage, flavor: s.label, legendary: s.legendary }));
  return resolveSaves(creature, { ...s, ability }, rolls, docs);
}

// Saves outside a creature's turn, rolled by the GM client from each token's own actor: the player's
// save spell against creatures, a trap, a curse. Targets are names or an area. The player's own PCs
// are left out (their saves go through requestRoll). Returns one readable line.
async function save(targets, ability, dc, { damage, onSave = "half", multipliers, riders, label, secret = false, from, advantage, disadvantage, legendary } = {}) {
  sync();
  const source = from ? tok(from) : null;
  const docs = saveTargets(targets, source);
  const theirs = docs.filter(isPlayers);
  if (theirs.length) throw new Error(`${theirs.map((d) => d.name).join(", ")}: the player rolls their own saves (requestRoll)`);
  const rolls = await rollSaves(docs, ability, dc, { secret, advantage, disadvantage, flavor: label, legendary });
  return stepLine(await resolveSaves(source, { ability, dc, damage, onSave, multipliers, riders, label }, rolls, docs));
}

// ---------------------------------------------------------------------------
// Spells and features. cast() and use() run an item's activity through dnd5e (which spends the spell
// slot, the item's uses, a Legendary Action, and starts Concentration), then resolve what the card
// leaves undone, by the activity:
//   attack: the attack against the one target, with advantage worked out as for attack(), then damage;
//   save: each target's save (the player's PCs from a request card, everyone else rolled), damage by
//     outcome (half, none or full on a success, as the activity says), and the activity's effects on
//     each target that failed (or on all, for an effect marked to apply on a save);
//   heal: the healing roll, applied to each target;
//   damage: applied to each target;
//   anything else: the activity's effects on the targets.
// targets: token names; area: an area from the caster instead ({sphere, at}, {cone, toward}, ...).
// level: the slot to cast at (a number, or "pact"); activity: the activity's name when there are several.

function castsLeft(actor, spell, slot) {
  const level = spell.system.level ?? 0;
  if (level === 0) return null;
  const method = spell.system.method ?? spell.system.preparation?.mode;
  const uses = spell.system.uses;
  if (["innate", "atwill"].includes(method)) return uses?.max ? uses.value : null;
  if (uses?.max && !slot) return uses.value;
  const key = slot ?? (method === "pact" ? "pact" : `spell${level}`);
  const s = actor.system.spells?.[key];
  return s?.max ? s.value : null;
}

function slotLine(actor, spell, slot) {
  const level = spell.system.level ?? 0;
  if (level === 0) return "cantrip, nothing spent";
  const method = spell.system.method ?? spell.system.preparation?.mode;
  const uses = spell.system.uses;
  if (uses?.max && (["innate", "atwill"].includes(method) || !slot)) return `uses: ${uses.value}/${uses.max} left`;
  const key = slot ?? (method === "pact" ? "pact" : `spell${level}`);
  const s = actor.system.spells?.[key];
  return s?.max ? `${key === "pact" ? "pact slot" : `level ${key.replace("spell", "")} slot`}: ${s.value}/${s.max} left` : null;
}

function slotKeyOf(level) {
  if (level == null) return undefined;
  return level === "pact" ? "pact" : `spell${level}`;
}

// Applies an activity's effects to a target, as dnd5e's effect buttons do: a copy of each effect,
// tied to the caster's Concentration when the spell needs it.
async function applyActivityEffects(activity, doc, { outcome, usage } = {}) {
  const out = [];
  const caster = activity.actor;
  const concentration = usage?.system?.concentration ? caster?.effects.get(usage.system.concentration) : [...(caster?.concentration?.effects ?? [])].at(-1);
  for (const entry of activity.effects ?? []) {
    const effect = entry.effect ?? activity.item.effects.get(entry._id);
    if (!effect) continue;
    if (activity.type === "save" && outcome === "success" && !entry.onSave) continue;
    const data = foundry.utils.mergeObject(effect.toObject(), {
      disabled: false, transfer: false,
      origin: activity.item.uuid,
      flags: { dnd5e: { dependentOn: activity.requiresConcentration ? concentration?.uuid : undefined } },
    });
    delete data._id;
    try {
      const changes = data.system?.changes ?? data.changes;
      if (changes && ActiveEffect.implementation.forApplication) {
        const prepared = await ActiveEffect.implementation.forApplication(changes, activity, doc.actor);
        if (data.system?.changes) data.system.changes = prepared; else data.changes = prepared;
      }
    } catch (err) { console.warn(`${MODULE} | effect changes`, err); }
    const old = doc.actor.effects.filter((e) => e.name === data.name && e.origin === data.origin);
    if (old.length) await doc.actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));
    const [made] = await doc.actor.createEmbeddedDocuments("ActiveEffect", [data]);
    if (made && activity.requiresConcentration && concentration?.addDependent) await concentration.addDependent(made).catch(() => {});
    out.push(`${made?.name ?? data.name} on ${doc.name}`);
  }
  return out;
}

async function activate(caster, itemName, { targets = [], area: areaSpec, level, activity: activityName, prompt = "", spell = false, as, outOfTurn = false, adv, dis, hideDC = false, legendary } = {}, j = null) {
  const c = outOfTurn ? creatureTok(caster) : assertTurn(caster);
  const item = itemNamed(c.actor, itemName, spell ? { types: ["spell"] } : {});
  if (!item) throw new StepSkip(`${c.name} has no ${spell ? "spell" : "item or feature"} "${itemName}"`);
  const acts = activitiesOf(item).filter((a) => !a.isRider);
  const activity = activityName ? acts.find((a) => a.name.toLowerCase() === String(activityName).toLowerCase()) : acts[0];
  if (!activity) throw new StepSkip(`${item.name} has no activity${activityName ? ` "${activityName}"` : ""} (has: ${acts.map((a) => a.name).join(", ") || "none"})`);
  const slot = item.type === "spell" ? slotKeyOf(level) : undefined;
  const label = item.name;
  const docs = areaSpec ? areaDocs({ from: c, ...areaSpec }) : docsOf(targets);
  const names = docs.map((d) => d.name);
  const nothingLeft = (why) => ({ caster: c.name, spell: label, verb: item.type === "spell" ? "cast" : "used", cast: false, note: why, slot: item.type === "spell" ? slotLine(c.actor, item, slot) : null });
  if (item.type === "spell" && castsLeft(c.actor, item, slot) === 0) return nothingLeft(`not cast: no ${slot ?? "slot or use"} left for it`);
  if (item.type !== "spell" && item.system.uses?.max && item.system.uses.value === 0) return nothingLeft(`not used: no uses left${item.system.uses.recovery?.some?.((r) => r.period === "recharge") ? " (it has not recharged)" : ""}`);
  const kind = activity.activation?.type;
  const economy = as ?? (["action", "bonus", "reaction"].includes(kind) ? kind : null);
  if (economy) spend(c, economy, label);
  const held = await announce(c, `${item.type === "spell" ? "begins casting" : "uses"} ${label}${names.length ? ` at ${names.join(", ")}` : ""}.`, { prompt });
  if (held) return held;
  canvas.tokens.setTargets(docs.map((d) => d.id));
  const usageConfig = { subsequentActions: false, create: { measuredTemplate: false }, ...(slot ? { spell: { slot } } : {}) };
  const res = await activity.use(usageConfig, { configure: false }, { create: true });
  if (!res) return nothingLeft(`not ${item.type === "spell" ? "cast" : "used"}: dnd5e refused it (no slot, use or resource left, or the item is not usable now)`);
  const usage = res.message ?? null;
  const live = (usage?.getAssociatedActivity?.({ scaled: true })) ?? activity;
  const result = { caster: c.name, spell: label, verb: item.type === "spell" ? "cast" : "used", activity: activity.name, kind: activity.type, message: usage?.id ?? null, slot: item.type === "spell" ? slotLine(c.actor, item, slot) : (item.system.uses?.max ? `uses: ${item.system.uses.value}/${item.system.uses.max} left` : null) };
  const castAt = Date.now();
  const origin = usage ? { origin: usage.id, ...(live.messageSources ?? {}) } : undefined;

  if (activity.type === "attack") {
    if (docs.length !== 1) return { ...result, note: "an attack takes one target; nothing rolled" };
    const t = docs[0];
    const problem = attackRangeProblem(c, t, live);
    if (problem) return { ...result, note: problem };
    const m = rollMode(c, t, live, { adv, dis });
    const ac = acOf(t.actor);
    const rolls = await live.rollAttack({ advantage: m.advs.length > 0, disadvantage: m.diss.length > 0, target: ac }, { configure: false }, origin ? { data: { system: { origin: usage.id } } } : {});
    const roll = rolls?.[0];
    const outcome = outcomeOf(roll, ac, { autoCrit: m.autoCrit });
    Object.assign(result, { target: t.name, total: roll?.total, ac, outcome, ...(m.advs.length ? { advantage: m.advs } : {}), ...(m.diss.length ? { disadvantage: m.diss } : {}) });
    if (HIT.has(outcome)) {
      const crit = outcome === "critical";
      const drolls = await live.rollDamage({ isCritical: crit }, { configure: false }, {});
      const damages = damagesOf(drolls);
      result.damage = damageTotal(damages);
      const heldDmg = await damageWindow(c, `${label} hits ${t.name} for ${result.damage} ${damageTypes(damages).join(" and ")} damage${crit ? " (critical hit)" : ""}.`, "");
      if (heldDmg) { heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, damages: storeDamages(damages), multiplier: 1, crit, name: t.name, label }]; return { ...result, ...heldDmg, damageHeld: true }; }
      result.targetAfter = await applyTo(t, damages, { crit, label });
      const fx = await applyActivityEffects(live, t, { usage });
      if (fx.length) result.effect = fx.join("; ");
    }
    return result;
  }

  if (activity.type === "save" && docs.length) {
    const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
    const dc = live.save?.dc?.value;
    const pcs = docs.filter(isPlayers).map((d) => d.name);
    let rolls = {};
    if (pcs.length) {
      const w = await playerSaves(j, pcs, ability, dc, { label, since: castAt - 2000, hideDC });
      if (!w.done) return { ...result, stopped: w.held ? "held" : "no roll", ...(w.held ? { held: true, by: w.by } : {}), saveResult: { save: label, stopped: w.held ? "held" : "no roll", rolls: w.rolls, waitingOn: w.waitingOn }, resumeWith: [{ resolveActivity: { caster: c.name, item: item.name, activityId: activity.id, usage: usage?.id, targets: names, since: castAt - 2000 } }] };
      rolls = { ...w.rolls };
    }
    Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, dc, { flavor: label, origin, legendary }));
    result.saveResult = await resolveActivitySaves(c, live, usage, rolls, docs);
    return result;
  }

  if ((activity.type === "heal" || activity.type === "damage") && docs.length) {
    const drolls = await live.rollDamage({}, { configure: false }, {});
    const damages = damagesOf(drolls);
    result.damage = damageTotal(damages);
    if (activity.type === "heal") {
      result.healing = true;
      result.healed = [];
      for (const d of docs) {
        const after = await applyTo(d, damages.map((x) => ({ ...x, type: x.type || "healing" })), { label });
        result.healed.push(who(after));
      }
    } else {
      result.hit = [];
      for (const d of docs) result.hit.push(who(await applyTo(d, damages, { label })));
    }
  }
  if (docs.length && activity.type !== "save") {
    const fx = [];
    for (const d of docs) fx.push(...(await applyActivityEffects(live, d, { usage })));
    if (fx.length) result.effect = fx.join("; ");
  }
  return result;
}

// A save activity's saves already rolled: damage by outcome, then effects on those who failed.
async function resolveActivitySaves(c, live, usage, rolls, docs) {
  const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
  const dc = live.save?.dc?.value;
  let damages = null;
  if (live.damage?.parts?.length) {
    const drolls = await live.rollDamage({}, { configure: false }, usage ? { data: { system: { origin: usage.id } } } : {});
    damages = damagesOf(drolls);
  }
  return resolveSaves(c, {
    ability, dc, label: live.item.name, damages, onSave: live.damage?.onSave ?? "half",
    effects: async (t, outcome) => applyActivityEffects(live, t, { outcome, usage }),
  }, rolls, docs);
}

// The resumeWith step of a cast or use held while the player's saves were waited on.
async function resolveActivityStep(j, spec) {
  const c = tok(spec.caster);
  const item = itemNamed(c.actor, spec.item);
  const live = item?.system.activities?.get(spec.activityId);
  if (!live) return { save: spec.item, note: "the item or activity is gone; resolve by hand" };
  const usage = spec.usage ? game.messages.get(spec.usage) : null;
  const docs = docsOf(spec.targets);
  const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
  const dc = live.save?.dc?.value;
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    const w = await playerSaves(j, pcs, ability, dc, { label: item.name, since: spec.since, quiet: true });
    if (!w.done) return { save: item.name, stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, dc, { flavor: item.name }));
  return resolveActivitySaves(c, live, usage, rolls, docs);
}

async function cast(caster, spellName, opts = {}) {
  return activate(caster, spellName, { ...opts, spell: true });
}

async function use(creature, itemName, opts = {}) {
  return activate(creature, itemName, opts);
}

// ---------------------------------------------------------------------------
// Conditions, effects and riders.

// Sets a condition (a dnd5e status: "prone", "frightened", "grappled", ...) on tokens. value null or 0
// removes it; no value adds it. Exhaustion takes a level: condition(names, "exhaustion", 2).
async function condition(names, id, value) {
  const docs = docsOf(names);
  const key = String(id).toLowerCase();
  if (!CONFIG.statusEffects.some((s) => s.id === key) && key !== "exhaustion") throw new Error(`"${id}" is not a dnd5e condition or status (${CONFIG.statusEffects.map((s) => s.id).join(", ")})`);
  for (const doc of docs) {
    if (key === "exhaustion") {
      const level = value === null ? 0 : typeof value === "number" ? value : (doc.actor.system.attributes.exhaustion ?? 0) + 1;
      await doc.actor.update({ "system.attributes.exhaustion": Math.clamp(level, 0, CONFIG.DND5E.conditionTypes.exhaustion?.levels ?? 6) });
    } else await doc.actor.toggleStatusEffect(key, { active: !(value === null || value === 0) });
  }
  const levelText = key === "exhaustion" && typeof value === "number" ? ` ${value}` : "";
  return `${key}${levelText}${value === null || value === 0 ? " removed" : ""} on ${docs.map((d) => d.name).join(", ")}`;
}

// An Active Effect by name: one on the source's items (a spell or feature's own effect), the world's
// items, or the dnd5e compendiums (the ActiveEffect "effects" pack, then spells and features).
async function effectNamed(effectName, from) {
  const want = effectName.toLowerCase();
  const pick = (effects) => effects.find((e) => e.name.toLowerCase() === want);
  if (from) {
    const a = actorNamed(from);
    for (const i of a.items) { const e = pick([...i.effects]); if (e) return e; }
    const item = itemNamed(a, effectName);
    if (item?.effects.size) return [...item.effects][0];
  }
  for (const i of game.items) { const e = pick([...i.effects]); if (e) return e; }
  for (const pack of game.packs.filter((p) => p.documentName === "ActiveEffect")) {
    const hit = (await pack.getIndex()).find((e) => e.name.toLowerCase() === want);
    if (hit) return pack.getDocument(hit._id);
  }
  for (const pack of game.packs.filter((p) => p.documentName === "Item" && p.metadata.packageName === "dnd5e")) {
    const hit = (await pack.getIndex()).find((e) => e.name.toLowerCase() === want && ["spell", "feat", "consumable"].includes(e.type));
    if (hit) {
      const item = await pack.getDocument(hit._id);
      if (item.effects.size) return [...item.effects][0];
    }
  }
  return null;
}

// Adds an effect to each named token, replacing an existing copy so durations restart. from: the
// creature whose spell or feature it is (its own effect is used, and it is the effect's origin).
async function applyEffect(names, effectName, { from } = {}) {
  const effect = await effectNamed(effectName, from);
  if (!effect) throw new Error(`No effect named "${effectName}" on ${from ?? "the world's items"} or in the dnd5e compendiums`);
  const list = docsOf(names);
  const on = [];
  for (const doc of list) {
    const actor = doc.actor;
    const old = actor.effects.filter((e) => e.name === effect.name);
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));
    const data = foundry.utils.mergeObject(effect.toObject(), { disabled: false, transfer: false, ...(effect.parent?.uuid ? { origin: effect.parent.uuid } : {}) });
    delete data._id;
    const [made] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
    const there = made && actor.effects.get(made.id);
    if (!there) throw new Error(`${effect.name} did not stay on ${doc.name}`);
    on.push(`${doc.name} (${there.duration?.label || "no duration"})`);
  }
  return `${effect.name} on ${on.join(", ")}`;
}

async function removeEffect(names, effectName) {
  const out = [];
  for (const doc of docsOf(names)) {
    const hit = doc.actor.effects.filter((e) => e.name.toLowerCase() === effectName.toLowerCase());
    if (hit.length) await doc.actor.deleteEmbeddedDocuments("ActiveEffect", hit.map((e) => e.id));
    out.push(`${doc.name}: ${hit.length ? `${effectName} removed` : `no ${effectName}`}`);
  }
  return out;
}

// Riders: "prone" (a condition), {condition, value}, {effect, from}, {ongoing: {...}} (see ongoing()).
async function applyRiders(targetNames, riders = [], { from } = {}) {
  const done = [];
  for (const rider of [riders].flat().filter(Boolean)) {
    const r = typeof rider === "string" ? { condition: rider } : rider;
    if (r.condition) done.push(await condition(targetNames, r.condition, r.value));
    else if (r.effect) done.push(await applyEffect(targetNames, r.effect, { from: r.from ?? (from ? from.name : undefined) }));
    else if (r.ongoing) done.push(await ongoing(targetNames, { ...r.ongoing, source: r.ongoing.source ?? from?.name }));
  }
  return done;
}

// ---------------------------------------------------------------------------
// Ongoing effects that dnd5e leaves to the DM: damage at the start or end of a creature's turns, and
// the repeated save that ends an effect ("a creature can repeat the save at the end of each of its
// turns, ending the effect on itself on a success"). Kept on the actor's flag and run as turns change:
// for creatures and Claude's PC by the helpers; for the player's PCs the damage is applied and the save
// requested from them, and their roll, when it lands, ends the effect on a success.
//   ongoing("Nell", {label: "Hold Person", save: {ability: "wis", dc: 13}, ends: {condition: "paralyzed"}})
//   ongoing("Bram", {label: "Acid", damage: "2d4 acid", at: "start", rounds: 2})
// at: when the damage lands ("start" or "end" of its turn); the save is at the end of its turn unless
// save.at says "start". rounds: it ends by itself after that many of its turns. ends: what is removed
// when it ends ({condition}, {effect}, or a list). ongoing(names, label, null) removes one.

function ongoingOf(actor) {
  return actor?.getFlag(MODULE, "ongoing") ?? [];
}

async function ongoing(names, spec, remove) {
  const out = [];
  for (const doc of docsOf(names)) {
    const list = ongoingOf(doc.actor);
    if (remove === null || spec === null) {
      const label = typeof spec === "string" ? spec : spec?.label;
      const next = list.filter((o) => o.label !== label);
      await doc.actor.unsetFlag(MODULE, "ongoing");
      if (next.length) await doc.actor.setFlag(MODULE, "ongoing", next);
      out.push(`${label} removed from ${doc.name}`);
      continue;
    }
    if (!spec.label) throw new Error("An ongoing effect needs a label");
    const entry = { label: spec.label, damage: spec.damage ?? null, at: spec.at ?? "start", save: spec.save ? { ability: abilityKey(spec.save.ability), dc: spec.save.dc, at: spec.save.at ?? "end" } : null,
      rounds: spec.rounds ?? null, ends: spec.ends ?? null, source: spec.source ?? null };
    const next = [...list.filter((o) => o.label !== entry.label), entry];
    await doc.actor.unsetFlag(MODULE, "ongoing");
    await doc.actor.setFlag(MODULE, "ongoing", next);
    out.push(`${entry.label} on ${doc.name}${entry.damage ? `: ${entry.damage} at the ${entry.at} of its turns` : ""}${entry.save ? `; DC ${entry.save.dc} ${entry.save.ability} save at the ${entry.save.at} of its turns ends it` : ""}${entry.rounds ? `; ends after ${entry.rounds} of its turns` : ""}`);
  }
  return out.join("; ");
}

async function endOngoing(doc, entry, why) {
  const list = ongoingOf(doc.actor).filter((o) => o.label !== entry.label);
  await doc.actor.unsetFlag(MODULE, "ongoing");
  if (list.length) await doc.actor.setFlag(MODULE, "ongoing", list);
  const removed = [];
  for (const e of [entry.ends].flat().filter(Boolean)) {
    if (e.condition) { await condition(doc, e.condition, null); removed.push(e.condition); }
    if (e.effect) { await removeEffect(doc, e.effect); removed.push(e.effect); }
  }
  return `${entry.label} ends on ${doc.name} (${why})${removed.length ? `: ${removed.join(", ")} removed` : ""}`;
}

// Runs a token's ongoing effects for the start or end of its turn. Returns one line per thing done.
async function runOngoing(doc, when) {
  const lines = [];
  if (!doc?.actor || isDead(doc)) return lines;
  for (const entry of ongoingOf(doc.actor)) {
    if (entry.damage && entry.at === when) {
      const r = await rollDamage(entry.damage, null, `${entry.label} on ${doc.name}`);
      const after = await applyTo(doc, r.damages, { label: entry.label });
      lines.push(`${entry.label}: ${r.total} damage -> ${who(after)}${after.notes ? ` (${after.notes.join("; ")})` : ""}`);
    }
    if (entry.save && entry.save.at === when) {
      if (isPlayers(doc)) {
        await requestRoll([doc.name], entry.save.ability, { dc: entry.save.dc, label: `${entry.label}: a success ends it`, kind: "save" });
        const list = ongoingOf(doc.actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: Date.now() - 2000 } : o));
        await doc.actor.unsetFlag(MODULE, "ongoing");
        await doc.actor.setFlag(MODULE, "ongoing", list);
        lines.push(`${entry.label}: save requested from ${doc.name} (DC ${entry.save.dc} ${entry.save.ability}); a success ends it when it lands`);
      } else {
        const r = await rollSaveFor(doc, entry.save.ability, entry.save.dc, { flavor: `${entry.label}: repeat save` });
        lines.push(r.outcome === "success" ? `${entry.label}: save ${r.total ?? "auto"} vs DC ${entry.save.dc}, ${await endOngoing(doc, entry, "saved")}` : `${entry.label}: save ${r.total ?? `auto-fail (${r.auto})`} vs DC ${entry.save.dc}, it continues`);
      }
    }
    if (when === "end" && entry.rounds) {
      const left = entry.rounds - 1;
      if (left <= 0) lines.push(await endOngoing(doc, entry, "its duration ran out"));
      else {
        const list = ongoingOf(doc.actor).map((o) => (o.label === entry.label ? { ...o, rounds: left } : o));
        await doc.actor.unsetFlag(MODULE, "ongoing");
        await doc.actor.setFlag(MODULE, "ongoing", list);
      }
    }
  }
  return lines;
}

// Prolongs an effect on a token by `rounds` (default 1): its duration grows.
async function prolong(name, what, { rounds = 1 } = {}) {
  const t = tok(name);
  const want = String(what).toLowerCase();
  const effect = t.actor.effects.find((e) => e.name.toLowerCase() === want);
  if (!effect) {
    const entry = ongoingOf(t.actor).find((o) => o.label.toLowerCase() === want && o.rounds);
    if (entry) {
      const list = ongoingOf(t.actor).map((o) => (o === entry ? { ...o, rounds: o.rounds + rounds } : o));
      await t.actor.unsetFlag(MODULE, "ongoing");
      await t.actor.setFlag(MODULE, "ongoing", list);
      return `${entry.label} on ${t.name}: ${entry.rounds + rounds} of its turns left`;
    }
    throw new Error(`Nothing called "${what}" to prolong on ${t.name}`);
  }
  const d = effect.duration ?? {};
  const add = { rounds, turns: rounds, seconds: rounds * 6, minutes: rounds / 10, hours: rounds / 600, days: rounds / 14400 }[d.units];
  if (add == null || !Number.isFinite(d.value)) throw new Error(`${effect.name} lasts ${d.label || d.units || "?"}; nothing to prolong`);
  await effect.update({ "duration.value": d.value + add });
  return `${effect.name} on ${t.name}: ${t.actor.effects.get(effect.id)?.duration?.label ?? ""}`;
}

// ---------------------------------------------------------------------------
// Ending turns.

// Unpauses for everyone. The world loads paused, and the player cannot move or act while it is.
async function unpause() {
  if (game.paused) game.togglePause(false, { broadcast: true });
  return !game.paused;
}

// Ends a creature's turn. Stops on whoever is next and reports whether it is the player's turn,
// with the board as seen from the next combatant so no separate state read is needed.
// With perceive (default on), a turn that passes to the player also returns what each of their PCs sees.
async function endTurn(name, { perceive: look = true } = {}) {
  const me = assertTurn(name);
  const h = holder();
  if (h) return { held: true, by: h.name, before: "end of turn" };
  const since = turnChangeLines.length;
  // Just after a new round starts, an advance can be undone by the round's own late updates; the
  // tracker is read back and advanced once more if it did not move.
  const from = `${game.combat.round}/${game.combat.turn}`;
  const moved = () => `${game.combat.round}/${game.combat.turn}` !== from;
  await game.combat.nextTurn();
  await sleep(400);
  if (!moved()) { await game.combat.nextTurn(); await sleep(400); }
  if (!moved()) throw new Error(`The combat tracker did not advance past ${me.name}`);
  sync();
  const next = game.combat.combatant?.token;
  // The turn change's upkeep (ongoing damage and repeated saves) runs from the updateCombat hook.
  await sleep(200);
  await turnChangeWork;
  const upkeep = turnChangeLines.slice(since);
  // Read before the unpause below, so a pause a trigger or door made is reported, not hidden.
  const alerts = takeAlerts();
  const waitingOnPlayer = next ? isPlayers(next) : false;
  if (next && isParty(next) && isDown(next) && !isDead(next)) {
    const d = next.actor.system.attributes.death;
    if ((d?.failure ?? 0) < 3 && (d?.success ?? 0) < 3) alerts.push(`${next.name} is at 0 HP: ${waitingOnPlayer ? "the player rolls a death save" : `roll its death save: SoloDM.deathSave("${next.name}")`} (${d?.success ?? 0} successes, ${d?.failure ?? 0} failures)`);
  }
  if (waitingOnPlayer) await unpause();
  const { board, order } = state();
  const out = { round: game.combat.round, turn: game.combat.combatant?.name, waitingOnPlayer, paused: game.paused, upkeep, ...(alerts.length ? { alerts } : {}), order, board: boardLines(board) };
  if (next && isParty(next)) out.resources = resources(next)[0];
  if (look && waitingOnPlayer) out.sees = await perceiveLines();
  return out;
}

// A death save for Claude's PC (or a creature with death saves), rolled from its sheet.
async function deathSave(name) {
  const t = creatureTok(name);
  const rolls = await t.actor.rollDeathSave({}, { configure: false }, {});
  const r = rolls?.[0];
  await sleep(300);
  const d = t.actor.system.attributes.death;
  return `${t.name} death save ${r?.total ?? "?"}: ${d.success ?? 0} successes, ${d.failure ?? 0} failures -> ${who(summarize(t))}`;
}

// Solo DM whispers since the last report (triggers that fired, doors that paused the game, held
// damage) and whether the game is paused, so a pause made mid-combat is seen. endTurn returns them.
let lastAlertAt = Date.now();
function takeAlerts() {
  const out = game.messages.contents
    .filter((m) => (m.timestamp ?? 0) > lastAlertAt && m.speaker?.alias === "Solo DM" && !m.getFlag(MODULE, "upkeep"))
    .map((m) => m.content.replace(/<[^>]+>/g, "").trim());
  lastAlertAt = Date.now();
  if (game.paused) out.push("the game is paused");
  return out;
}

// One readable line per token. Script results come back through Claude in Chrome, which cuts off
// anything nested more than about three levels deep, so results that matter are flat strings.
function who(s) {
  const tags = [...(s.conditions ?? []), ...(s.effects ?? [])];
  return `${s.name} ${s.hp ?? ""}${tags.length ? ` [${tags.join(", ")}]` : ""}${s.death ? ` (${s.death})` : ""}`;
}

function boardLines(board) {
  return board.map((b) => `${who(b)}${b.pc ? (b.ai ? " (Claude's)" : " (player's)") : ""} at ${b.at.join(",")}${b.distanceFromCurrent != null ? `, ${b.distanceFromCurrent} ft` : ""}${b.defeated ? " DEFEATED" : ""}`);
}

// ---------------------------------------------------------------------------
// A whole creature turn in one call. Steps run in order; each announces and waits out the reaction
// window, and a Hold stops the turn there. The turn ends itself and returns who is next and the board.
// It runs as a job in the GM tab: when it outlasts `budget` seconds (a save waiting on the player's
// roll, a long turn) the call returns {running: true} and SoloDM.resume() picks it up.
//
// Steps:
//   {move: [x, y], why, dash}                 {approach: target, with, dash}
//   {attack: target, with: "Scimitar", mode, adv, dis, prompt, hitPrompt, onDamage, onHit: [riders], onCrit: [riders]}
//   {cast: "Spell", targets, area, level, prompt}      {use: "Fire Breath", targets, area, activity}
//   {save: {on, area, ability, dc, damage: "2d6 fire", onSave: "half", label, text, riders: {failure: [...], success: [...]}, legendary}}
//   {effect: "Bless", on: names, from}       {condition: "prone", on: names, value}
//   {ongoing: {label, damage, at, save, rounds, ends}, on: names}
//   {dash: true, as}   {disengage: true, as}   {dodge: true}   {actionSurge: true}   {say: "text"}
// Any step may carry ifHit: true (runs only if the last attack hit) and as: "action" | "bonus" | "free"
// (what it spends; attacks spend the Attack action by themselves, a Multiattack's attacks included).
// Riders: "prone" (a condition), {condition, value}, {effect}, {ongoing}.

let job = null;

// A step as written, for skipped and failed lines.
function stepName(s) {
  if (s.move) return `move to ${s.move.join(",")}`;
  if (s.approach) return `approach ${s.approach}`;
  if (s.attack || s.strike) return `attack ${s.with ?? "?"} at ${s.attack ?? s.strike}`;
  if (s.cast) return `cast ${s.cast}${s.targets?.length ? ` at ${[s.targets].flat().join(", ")}` : ""}`;
  if (s.use) return `use ${s.use}`;
  if (s.save) return `save ${s.save.label ?? s.save.ability ?? ""}`.trim();
  if (s.resolveActivity) return `saves against ${s.resolveActivity.item}`;
  if (s.effect) return `effect ${s.effect}`;
  if (s.condition) return `condition ${s.condition}`;
  if (s.ongoing) return `ongoing ${s.ongoing.label}`;
  if (s.dash) return "Dash";
  if (s.disengage) return "Disengage";
  if (s.dodge) return "Dodge";
  if (s.say) return "say";
  return JSON.stringify(s);
}

function stepLine(r) {
  if (!r) return "";
  if (r.damageHeld) return `${stepLine({ ...r, held: false, damageHeld: false })} -- HELD by ${r.by} before the damage landed; SoloDM.applyHeld() or continueTurn({apply}) once the reaction is resolved`;
  if (r.hitHeld) return `${stepLine({ ...r, held: false, hitHeld: false })} -- HELD by ${r.by} after the hit, before damage; apply the reaction (Shield: continueTurn({acBonus: 5})), then continueTurn() rechecks the hit against the target's AC as it is then`;
  if (r.held && !r.spell) return `HELD by ${r.by} before: ${r.before}`;
  if (r.skipped) return `SKIPPED ${stepName(r.skipped)}: ${r.why}`;
  if (r.failed) return `FAILED ${stepName(r.failed)}: ${r.why}; turn stopped, not ended`;
  if (r.dash || r.disengage || r.dodge) return r.dash ?? r.disengage ?? r.dodge;
  if (r.movementLeft != null && r.feet != null) return `${r.feet ? `moved to ${r.at.join(",")} (${r.feet} ft, ${r.movementLeft} ft left)` : `stayed at ${r.at.join(",")}`}${r.target ? `; ${r.target} ${r.feetToTarget} ft away, ${r.inReach ? "in reach" : "NOT in reach"}` : ""}${r.provokes ? `; left the reach of ${r.provokes.join(", ")}` : ""}${r.note ? ` (${r.note})` : ""}`;
  if (r.attack) {
    let s = `${r.attack} at ${r.target}: ${r.outcome}${r.total != null ? ` ${r.total} vs AC ${r.ac}` : ""}`;
    if (r.advantage) s += ` (advantage: ${r.advantage.join(", ")})`;
    if (r.disadvantage) s += ` (disadvantage: ${r.disadvantage.join(", ")})`;
    if (r.recheck) s += ` (rechecked ${r.recheck})`;
    if (r.damage != null) s += `, ${r.damage} damage`;
    for (const x of [...(r.riders ?? []), ...(r.critRiders ?? [])]) s += `; ${x}`;
    if (r.targetAfter) s += ` -> ${who(r.targetAfter)}${r.targetAfter.notes ? ` (${r.targetAfter.notes.join("; ")})` : ""}`;
    if (r.note) s += ` (${r.note})`;
    return s;
  }
  if (r.spell) {
    let s = `${r.verb ?? "cast"} ${r.spell}`;
    if (r.cast === false) return `${s}: ${r.note}${r.slot ? `; ${r.slot}` : ""}`;
    if (r.outcome) s += ` at ${r.target}: ${r.outcome}${r.total != null ? ` ${r.total} vs AC ${r.ac}` : ""}`;
    if (r.advantage) s += ` (advantage: ${r.advantage.join(", ")})`;
    if (r.disadvantage) s += ` (disadvantage: ${r.disadvantage.join(", ")})`;
    if (r.damage != null) s += `, ${r.damage} ${r.healing ? "healing" : "damage"}`;
    if (r.targetAfter) s += ` -> ${who(r.targetAfter)}`;
    if (r.healed?.length) s += `; healed: ${r.healed.join(", ")}`;
    if (r.hit) s += `; applied: ${r.hit.join(", ")}`;
    if (r.saveResult) s += `; ${stepLine(r.saveResult)}`;
    if (r.resumeWith) s += `; ${r.by ? `HELD by ${r.by}, ` : ""}continueTurn picks up at the saves, the spell is not cast again`;
    if (r.effect) s += `; ${r.effect}`;
    if (r.note) s += ` (${r.note})`;
    if (r.slot) s += `; ${r.slot}`;
    return s;
  }
  if (r.save) {
    if (r.note) return `${r.save}: ${r.note}`;
    if (r.stopped) return `${r.save}: stopped (${r.stopped}); rolled: ${Object.keys(r.rolls ?? {}).join(", ") || "none"}; waiting on ${(r.waitingOn ?? []).join(", ")}`;
    return `${r.save} DC ${r.dc}${r.damage != null ? `, ${r.damage} damage rolled` : ""}: ` +
      Object.entries(r.outcomes).map(([n, o]) => `${n} ${o.outcome} ${o.total ?? (o.auto ? `(auto-fail, ${o.auto})` : "")}${o.multiplier != null ? ` x${o.multiplier}` : ""}${(o.riders ?? []).map((x) => `; ${x}`).join("")}${(o.effects ?? []).map((x) => `; ${x}`).join("")}${o.legendary ? `; ${o.legendary}` : ""} -> ${who(o.after)}${o.notes ? ` (${o.notes.join("; ")})` : ""}`).join(" | ");
  }
  if (r.effect) return r.effect;
  if (r.condition) return r.condition;
  if (r.ongoing) return r.ongoing;
  if (r.said) return `said: ${r.said}`;
  return JSON.stringify(r);
}

function turnReport(name, j, extra) {
  const out = { creature: name, lines: j.log.map(stepLine), ...extra };
  if (extra.error && !j.log.at(-1)?.failed) out.lines.push(`ERROR: ${extra.error}; turn stopped, not ended`);
  try { const e = economyLine(tok(name)); if (e && !extra.turnEnded) out.economy = e; } catch {}
  if (extra.next) {
    const n = extra.next;
    for (const u of n.upkeep ?? []) out.lines.push(`turn change: ${u}`);
    for (const a of n.alerts ?? []) out.lines.push(`ALERT: ${a}`);
    out.next = `Round ${n.round}, ${n.turn}${n.waitingOnPlayer ? " (player's turn, game unpaused)" : ""}`;
    out.order = n.order;
    out.board = n.board;
    if (n.sees) out.sees = n.sees;
    if (n.resources) out.resources = n.resources;
  }
  return out;
}

const REPLAN = "turn not ended: choose another action with SoloDM.continueTurn({steps}), or continueTurn() for the steps that were left, or SoloDM.endTurn";

async function runStep(j, name, me, step, steps, i, ctx) {
  if (step.move) return move(name, step.move[0], step.move[1], step.why ?? "", { share: step.share, dash: step.dash, as: step.as ?? "action" });
  if (step.approach) {
    // The reach that counts is the attack's that follows at the same target, unless the step names one.
    const next = steps.slice(i + 1).find((s) => (s.attack ?? s.strike) === step.approach);
    return approach(name, step.approach, { reach: step.reach, with: step.with ?? next?.with, why: step.why, share: step.share, dash: step.dash, as: step.as ?? "action" });
  }
  if (step.attack || step.strike) {
    const target = step.attack ?? step.strike;
    const r = await attack(name, target, step.with, { prompt: step.prompt, onDamage: step.onDamage, hitPrompt: step.hitPrompt, declared: step.declared, acBonus: step.acBonus, reaction: step.reaction, downed: step.downed, mode: step.mode, activity: step.activity, adv: step.adv, dis: step.dis, auto: step.auto, as: step.as });
    if (!r.held || r.damageHeld || r.hitHeld) {
      ctx.lastHit = HIT.has(r.outcome);
      if (ctx.lastHit && step.onHit) r.riders = await applyRiders(target, step.onHit, { from: me });
      if (r.outcome === "critical" && step.onCrit) r.critRiders = await applyRiders(target, step.onCrit, { from: me });
      if (r.riders || r.critRiders) r.targetAfter = summarize(tok(target));
    }
    return r;
  }
  if (step.cast || step.use) {
    return activate(name, step.cast ?? step.use, { targets: step.targets ?? [], area: step.area, level: step.level, activity: step.activity, prompt: step.prompt, spell: !!step.cast, as: step.as, adv: step.adv, dis: step.dis, hideDC: step.hideDC, legendary: step.legendary }, j);
  }
  if (step.save) return saveStep(j, me, step.save);
  if (step.resolveActivity) return resolveActivityStep(j, step.resolveActivity);
  if (step.effect) { if (step.as) spend(me, step.as, step.effect); return { effect: await applyEffect(step.on, step.effect, { from: step.from ?? name }) }; }
  if (step.condition) { if (step.as) spend(me, step.as, step.condition); return { condition: await condition(step.on, step.condition, step.value) }; }
  if (step.ongoing) return { ongoing: await ongoing(step.on, { ...step.ongoing, source: step.ongoing.source ?? name }) };
  if (step.dash) return dashStep(me, step.as ?? "action");
  if (step.actionSurge) { turnState(me).action = null; return { dash: `${me.name} uses Action Surge: one more action this turn` }; }
  if (step.disengage) { spend(me, step.as ?? "action", "Disengage"); turnState(me).disengaged = true; return { disengage: `${me.name} Disengages: its movement provokes no Opportunity Attacks this turn` }; }
  if (step.dodge) {
    spend(me, step.as ?? "action", "Dodge");
    await me.actor.toggleStatusEffect("dodging", { active: true });
    return { dodge: `${me.name} Dodges: attacks against it have disadvantage and it has advantage on Dex saves until its next turn (remove "dodging" then)` };
  }
  if (step.say) { await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: me }), content: `<p>${step.say}</p>` }); return { said: step.say }; }
  throw new Error(`Unknown step ${JSON.stringify(step)}`);
}

async function runTurn(j, name, steps, { end = true, perceive: look = true, lastHit = null } = {}) {
  const me = assertTurn(name);
  j.rollsFrom = Date.now();
  const ctx = { lastHit };
  // A creature that Dodged drops it when its own turn comes round again.
  if (hasStatus(me.actor, "dodging") && !j.log.length) await me.actor.toggleStatusEffect("dodging", { active: false });
  for (const [i, step] of steps.entries()) {
    if (step.ifHit && !ctx.lastHit) { j.log.push({ skipped: step, why: "last attack missed" }); continue; }
    let r;
    try {
      r = await runStep(j, name, me, step, steps, i, ctx);
    } catch (e) {
      // A step that cannot run as written (no such attack or spell, out of reach, a move beyond its
      // movement) is skipped with a line saying why, and the turn goes on. Anything else stops the turn
      // unended, with a line, and the rest of the steps wait for continueTurn.
      if (e instanceof StepSkip) {
        j.log.push({ skipped: step, why: e.message });
        if (step.attack || step.strike) ctx.lastHit = false;
        if (e.replan || step.cast || step.use) {
          j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
          return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
        }
        continue;
      }
      j.log.push({ failed: step, why: e.message });
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: "error", error: e.message, turnEnded: false, then: "fix the cause, then SoloDM.continueTurn({steps}) or end the turn" });
    }
    j.log.push(r);
    if (step.save || r?.saveResult) j.rollsFrom = Date.now();
    if (r?.cast === false) {
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
    }
    if (r?.held || r?.stopped) {
      // A Hold before an action leaves that action to run on continueTurn; one at the damage window
      // comes after the action, so the turn continues from the next step.
      const rest = r.resumeWith ? [...r.resumeWith, ...steps.slice(i + 1)] : steps.slice(r.damageHeld || r.hitHeld ? i + 1 : i);
      j.cont = { name, steps: rest, end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: r.held ? "held" : r.stopped, turnEnded: false, ...(r.damageHeld ? { damageHeld: heldDamage.map((h) => `${h.name} x${h.multiplier}`) } : {}), then: "resolve the reaction, then SoloDM.continueTurn({apply})" });
    }
  }
  if (!end) return turnReport(name, j, { turnEnded: false, board: boardLines(state().board) });
  const next = await endTurn(name, { perceive: look });
  if (next.held) return turnReport(name, j, { stopped: "held before end of turn", turnEnded: false });
  return turnReport(name, j, { turnEnded: true, next });
}

async function resume(budget = 40) {
  if (!job) return "No creature turn has run";
  await Promise.race([job.promise, sleep(budget * 1000)]);
  if (job.done) return job.result;
  return { running: true, creature: job.name, lines: job.log.map(stepLine), waitingFor: job.waitingFor, then: "call SoloDM.resume()" };
}

// The last creature turn's raw step results, for detail the readable lines leave out.
function lastTurn() {
  return job ? { creature: job.name, done: job.done, log: job.log } : null;
}

async function turn(name, steps, { end = true, budget = 40, perceive: look = true, lastHit = null, log = [] } = {}) {
  if (job && !job.done) throw new Error(`${job.name}'s turn is still running; call SoloDM.resume()`);
  const j = { name, log: [...log], done: false, waitingFor: null, cont: null };
  j.promise = runTurn(j, name, steps, { end, perceive: look, lastHit })
    .then((r) => { j.result = r; })
    .catch((e) => { j.result = turnReport(name, j, { error: e.message, turnEnded: false }); })
    .finally(() => { j.done = true; });
  job = j;
  return resume(budget);
}

// Picks up a held turn once the reaction is resolved: applies held damage (`apply`: true, or
// applyHeld options such as {halve: ["Nell"]}), clears the Hold, and runs the rest of the turn.
// `steps` replaces the remaining steps when the reaction changed the creature's plan. An attack held
// after its hit (hitPrompt) is rechecked first, against the target's AC as it is now plus `acBonus`
// (Shield's +5 when no effect on the sheet carries it), and its damage rolled and applied if it still hits.
async function continueTurn({ apply, steps, acBonus = 0, budget = 40 } = {}) {
  if (!job?.done || !job.cont) throw new Error("No held creature turn to continue");
  if (apply) await applyHeld(apply === true ? {} : apply);
  if (heldDamage.length) throw new Error(`Damage is still held for ${heldDamage.map((h) => h.name).join(", ")}: continueTurn({apply: true}) or applyHeld({skip}) first`);
  await clearHold();
  const c = job.cont;
  const log = [];
  let lastHit = c.lastHit;
  if (heldHit) {
    const r = await resolveHit(acBonus);
    log.push(r);
    lastHit = HIT.has(r.outcome);
    if (r.damageHeld) {
      job.log.push(r);
      return turnReport(c.name, { log }, { stopped: "held", turnEnded: false, damageHeld: heldDamage.map((h) => `${h.name} x${h.multiplier}`), then: "resolve the reaction, then SoloDM.continueTurn({apply})" });
    }
  }
  return turn(c.name, steps ?? c.steps, { end: c.end, perceive: c.perceive, lastHit, budget, log });
}

// ---------------------------------------------------------------------------
// The player's rolls. Claude posts the request and waits in the same turn for the roll to land in chat,
// instead of ending its turn and waiting for them to say they rolled.
// A Claude in Chrome script call is cut off at 45 seconds, so every wait returns within `timeout`
// (default 40 s); a wait that comes back not done is simply called again.

// Party members by name for rolls: their token on the active scene, or, on a scene without one
// (the overland map), the actor itself as {name, id: null, actor}.
function pcDocsOf(names) {
  return [names].flat().map((n) => {
    if (typeof n !== "string") return n.document ?? n;
    try { return tok(n); } catch (err) {
      const party = game.actors.filter((a) => a.hasPlayerOwner && a.type === "character");
      const actor = party.find((a) => a.name === n) ?? party.find((a) => a.name.toLowerCase().startsWith(n.toLowerCase()));
      if (!actor) throw err;
      return { name: actor.name, id: null, actor };
    }
  });
}

// Posts a roll request for the PCs: dnd5e's request card (a button per PC, rolled by the player who
// owns it, the result linked on the card) for a save or a skill check; an inline roll for a plain
// ability check. kind: "save" (default for an ability) or "check". The DC goes to the roll as its
// target; whether the player sees it is dnd5e's "Challenge Visibility" setting (hideDC: an inline
// check leaves it out).
async function requestRoll(pcs, statistic, { dc, kind, label = "", hideDC = false, showDC } = {}) {
  const docs = pcDocsOf(pcs);
  const st = statOf(statistic, kind ?? "save");
  const since = Date.now() - 2000;
  const ids = [];
  const flavor = `${label ? `${label}: ` : ""}`;
  if (showDC === false) hideDC = true;
  if (st.kind === "save" || st.kind === "skill") {
    const isSave = st.kind === "save";
    const ability = isSave ? (st.key === "concentration" ? "con" : st.key) : null;
    const name = isSave ? game.i18n.localize(CONFIG.DND5E.abilities[ability]?.label ?? ability) : game.i18n.localize(CONFIG.DND5E.skills[st.key]?.label ?? st.key);
    const msg = await ChatMessage.create({
      type: "request",
      flavor: `${flavor}${name} ${isSave ? "saving throw" : "check"}${dc != null && !hideDC ? ` (DC ${dc})` : ""}`,
      speaker: { alias: "DM" },
      system: {
        button: { icon: isSave ? "fa-solid fa-shield-heart" : "fa-solid fa-dice-d20", label: `Roll ${name}${isSave ? " save" : ""}` },
        data: isSave ? { ability, ...(dc != null ? { target: dc } : {}) } : { skill: st.key, ...(dc != null ? { target: dc } : {}) },
        handler: isSave ? "save" : "skill",
        targets: docs.map((d) => ({ actor: d.actor.uuid })),
      },
    });
    ids.push(msg.id);
  } else {
    for (const d of docs) {
      const msg = await ChatMessage.create({ speaker: { actor: d.actor.id, alias: "DM" }, content: `<p>${label ? `<strong>${label}</strong> — ` : ""}${d.name}: [[/check ability=${st.key}${dc != null ? ` dc=${dc}` : ""}${hideDC ? " hideDC=true" : ""}]]</p>` });
      ids.push(msg.id);
    }
  }
  return { since, message: ids[0], messages: ids, pcs: docs.map((d) => d.name), statistic: st.key, kind: st.kind, dc: dc ?? null };
}

// The statistic a roll message was made with: a save's ability ("dex", or "concentration", "death"),
// a check's skill ("prc") or tool, or its ability. null for anything else.
function messageStat(msg) {
  const s = msg.system ?? {};
  if (msg.type === "save") return { kind: "save", key: s.type === "concentration" ? "concentration" : s.type === "death" ? "death" : s.ability };
  if (msg.type === "check") return { kind: s.skill ? "skill" : "check", key: s.skill ?? s.tool ?? s.ability, ability: s.ability, initiative: s.type === "initiative" };
  return null;
}

function statMatches(found, wanted, kind) {
  if (!found) return false;
  if (kind === "save" && found.kind !== "save") return false;
  if (kind && kind !== "save" && found.kind === "save") return false;
  if (!wanted) return true;
  const w = statOf(wanted, kind ?? "save");
  if (w.key === "concentration" && found.key === "con" && found.kind === "save") return true;
  return found.key === w.key || (found.ability && found.ability === w.key && found.kind !== "skill");
}

// Waits for each PC's roll of `statistic` (null for any roll) made since `since`, from a request card,
// their sheet, or an inline roll. Rolls already in chat count, so calling again after a timeout picks
// up where it left off. kind: "save" or "check" narrows it.
// Heroic Inspiration: a failed roll by a PC who has it gets `rerollGrace` seconds, and a newer roll of
// the same statistic replaces it.
async function waitForRoll(pcs, statistic = null, { since = Date.now() - 60000, timeout = 40, kind = null, rerollGrace = 5 } = {}) {
  const docs = pcDocsOf(pcs);
  const rolls = {};
  const consider = (msg) => {
    if ((msg.timestamp ?? 0) < since || !msg.rolls?.length) return;
    const found = messageStat(msg);
    if (!found || found.initiative || !statMatches(found, statistic, kind)) return;
    const doc = docs.find((d) => (d.id && msg.speaker?.token === d.id) || msg.speaker?.actor === d.actor?.id
      || msg.getFlag?.("dnd5e", "requestResult")?.actorUuid === d.actor?.uuid);
    if (!doc) return;
    const r = msg.rolls[0];
    const dc = r.options?.target ?? null;
    const outcome = dc == null ? null : (r.isSuccess ?? r.total >= dc) ? "success" : "failure";
    const had = rolls[doc.name];
    rolls[doc.name] = { statistic: found.key, total: r.total, d20: r.d20?.total ?? null, outcome, dc, via: "chat", messageId: msg.id, at: msg.timestamp, ...(had ? { reroll: true } : {}) };
  };
  const report = (extra = {}) => {
    const waitingOn = docs.map((d) => d.name).filter((n) => !rolls[n]);
    return { done: waitingOn.length === 0, rolls, waitingOn, ...extra };
  };
  const rerollable = (name) => {
    const r = rolls[name], d = docs.find((x) => x.name === name);
    return r && !r.reroll && r.outcome === "failure" && !!d?.actor?.system?.attributes?.inspiration;
  };
  const graceUntil = {};
  const settled = () => {
    if (!report().done) return false;
    const now = Date.now();
    return docs.every((d) => {
      if (!rerollable(d.name)) return true;
      graceUntil[d.name] ??= now + rerollGrace * 1000;
      return now >= graceUntil[d.name];
    });
  };
  game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since).forEach(consider);
  const onCreate = Hooks.on("createChatMessage", consider);
  const onDelete = Hooks.on("deleteChatMessage", (m) => {
    for (const [n, r] of Object.entries(rolls)) if (r.messageId === m.id) { delete rolls[n]; delete graceUntil[n]; }
  });
  try {
    const end = Date.now() + timeout * 1000;
    while (Date.now() < end) {
      if (settled()) return report();
      const h = holder();
      if (h) return report({ held: true, by: h.name });
      await sleep(250);
    }
    return timeout === 0 ? report() : report({ timedOut: true });
  } finally {
    Hooks.off("createChatMessage", onCreate);
    Hooks.off("deleteChatMessage", onDelete);
  }
}

// Waits for the player's PCs in the active combat to have initiative (rolled from their sheet or the
// tracker), up to `timeout` seconds (default 40); a wait that comes back done: false is called again.
async function waitForInitiative({ timeout = 40 } = {}) {
  const c = game.combat;
  if (!c) throw new Error("No combat: create the encounter first");
  const theirs = () => c.combatants.filter((x) => x.token && isPlayers(x.token));
  const report = (extra = {}) => {
    const waitingOn = theirs().filter((x) => x.initiative == null).map((x) => x.name);
    return {
      done: waitingOn.length === 0,
      initiative: Object.fromEntries(theirs().filter((x) => x.initiative != null).map((x) => [x.name, x.initiative])),
      waitingOn,
      order: c.turns.map((t) => `${t.name}: ${t.initiative ?? "-"}`),
      ...extra,
    };
  };
  if (!theirs().length) return report({ note: "none of the player's PCs is in this combat" });
  const end = Date.now() + timeout * 1000;
  while (Date.now() < end) {
    if (report().done) return report();
    const h = holder();
    if (h) return report({ held: true, by: h.name });
    await sleep(250);
  }
  return report({ timedOut: true });
}

// ---------------------------------------------------------------------------
// Areas: which tokens a sphere, cylinder, cube, cone, line or emanation covers, measured on the grid
// by the scene's diagonal rule. A token is in the area when any square of its space is.
//   {sphere: 20, at: [x, y]}         radius from a grid intersection (or a token name: the corner nearest its center)
//   {cylinder: 10, at}               as a sphere, seen from above
//   {cube: 15, at: [x, y]}           the square at [x, y] is its top-left corner
//   {emanation: 10, from}            from a creature's space (Spirit Guardians, an aura)
//   {cone: 15, from, toward}         from the edge of the creature's space; as wide as it is far
//   {line: 60, from, toward, width}  5 feet wide unless width says otherwise, from the edge of its space
// toward: a token name or a square [x, y]. self: true keeps the source in the area. Dead tokens are left out.

const AREA_SHAPES = ["sphere", "cylinder", "radius", "cube", "emanation", "cone", "line"];

// Distance from a grid intersection to a square, counted the way a sphere's template is.
function feetFromPoint(ox, oy, x, y) {
  return feetOf(x >= ox ? x - ox + 1 : ox - x, y >= oy ? y - oy + 1 : oy - y);
}

function aimPoint(toward) {
  if (Array.isArray(toward)) return { x: toward[0] + 0.5, y: toward[1] + 0.5 };
  const fp = footprint(typeof toward === "string" ? tok(toward) : toward);
  return { x: fp.x + fp.w / 2, y: fp.y + fp.h / 2 };
}

function areaSquares(spec) {
  const shape = AREA_SHAPES.find((k) => k in spec);
  if (!shape) throw new Error(`An area is one of ${AREA_SHAPES.join(", ")}`);
  const feet = spec[shape], n = Math.ceil(feet / 5) + 2;
  const src = spec.from ? (typeof spec.from === "string" ? tok(spec.from) : spec.from) : null;
  const fp = src ? footprint(src) : null;
  const inFp = (x, y) => !!fp && x >= fp.x && x < fp.x + fp.w && y >= fp.y && y < fp.y + fp.h;
  let test, box;
  if (["sphere", "cylinder", "radius"].includes(shape)) {
    let o = spec.at;
    if (!Array.isArray(o)) { const c = aimPoint(o ?? src); o = [Math.round(c.x), Math.round(c.y)]; }
    test = (x, y) => feetFromPoint(o[0], o[1], x, y) <= feet;
    box = [o[0] - n, o[1] - n, o[0] + n, o[1] + n];
  } else if (shape === "cube") {
    if (!Array.isArray(spec.at)) throw new Error("A cube needs at: [x, y], its top-left square");
    const side = Math.max(1, Math.round(feet / 5));
    test = (x, y) => x >= spec.at[0] && x < spec.at[0] + side && y >= spec.at[1] && y < spec.at[1] + side;
    box = [spec.at[0], spec.at[1], spec.at[0] + side, spec.at[1] + side];
  } else {
    if (!fp) throw new Error(`A ${shape} needs from`);
    box = [fp.x - n, fp.y - n, fp.x + fp.w + n, fp.y + fp.h + n];
    if (shape === "emanation") test = (x, y) => !inFp(x, y) && footprintDistance(fp, { x, y, w: 1, h: 1 }) <= feet;
    else {
      if (spec.toward == null) throw new Error(`A ${shape} needs toward`);
      const p = aimPoint(spec.toward);
      // The point on the edge of the creature's space nearest the aim point.
      const o = { x: Math.min(Math.max(p.x, fp.x), fp.x + fp.w), y: Math.min(Math.max(p.y, fp.y), fp.y + fp.h) };
      const len = Math.hypot(p.x - o.x, p.y - o.y) || 1, dir = { x: (p.x - o.x) / len, y: (p.y - o.y) / len };
      if (shape === "cone") {
        test = (x, y) => {
          if (inFp(x, y)) return false;
          const vx = x + 0.5 - o.x, vy = y + 0.5 - o.y, along = vx * dir.x + vy * dir.y;
          return along > 0 && along * 5 <= feet + 2.5 && Math.abs(vx * dir.y - vy * dir.x) <= along / 2 + 0.01;
        };
      } else {
        const half = (spec.width ?? 5) / 10;
        test = (x, y) => {
          if (inFp(x, y)) return false;
          const vx = x + 0.5 - o.x, vy = y + 0.5 - o.y, along = vx * dir.x + vy * dir.y;
          return along > 0 && along * 5 <= feet && Math.abs(vx * dir.y - vy * dir.x) <= half;
        };
      }
    }
  }
  const squares = [];
  for (let x = box[0]; x <= box[2]; x++) for (let y = box[1]; y <= box[3]; y++) if (test(x, y)) squares.push([x, y]);
  return { shape, feet, src, squares };
}

function areaDocs(spec) {
  const { src, squares } = areaSquares(spec);
  const set = new Set(squares.map(([x, y]) => `${x},${y}`));
  return scene().tokens.contents.filter((t) => {
    if (isDead(t) || (src && t.id === src.id && !spec.self)) return false;
    const fp = footprint(t);
    for (let dx = 0; dx < fp.w; dx++) for (let dy = 0; dy < fp.h; dy++) if (set.has(`${fp.x + dx},${fp.y + dy}`)) return true;
    return false;
  });
}

// The tokens an area covers, as a line: who is in it and which side they are on.
function area(spec) {
  sync();
  const { shape, feet, src, squares } = areaSquares(spec);
  const docs = areaDocs(spec);
  return `${feet}-foot ${shape}${src ? ` from ${src.name}` : ""}${spec.toward ? ` toward ${Array.isArray(spec.toward) ? spec.toward.join(",") : spec.toward}` : ""} (${squares.length} squares): ${docs.map((d) => `${d.name} (${isParty(d) ? "party" : "creature"})`).join(", ") || "nobody"}`;
}

// ---------------------------------------------------------------------------
// Named helpers for what was hand-written JavaScript at the table.

// A short-lived barrier (Wall of Stone's panel, a conjured wall): a wall on the border between two
// adjacent squares [x, y] that blocks movement (and so `reach`, `move` and player drags) but not sight.
// It is removed when its rounds run out, at the point in initiative where it was raised, or when
// barrierHit takes its Hit Points to 0. barrier(label, null) removes it.
async function barrier(label, a, b, { rounds = 10, hp = 30, ac = 15, threshold = 0, sight = false } = {}) {
  const s = scene(), g = s.grid.size;
  const old = s.walls.filter((w) => w.getFlag(MODULE, "barrier")?.label === label);
  if (old.length) await s.deleteEmbeddedDocuments("Wall", old.map((w) => w.id));
  if (a === null) return old.length ? `${label} removed` : `no barrier "${label}"`;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  if (Math.abs(dx) + Math.abs(dy) !== 1) throw new Error("A barrier goes on the border between two orthogonally adjacent squares");
  const c = dx ? [Math.max(a[0], b[0]) * g, a[1] * g, Math.max(a[0], b[0]) * g, (a[1] + 1) * g]
    : [a[0] * g, Math.max(a[1], b[1]) * g, (a[0] + 1) * g, Math.max(a[1], b[1]) * g];
  const combat = game.combat?.started ? game.combat : null;
  const until = combat ? { round: combat.round + rounds, turn: combat.turn } : null;
  const NONE = CONST.WALL_SENSE_TYPES.NONE, NORMAL = CONST.WALL_SENSE_TYPES.NORMAL;
  await s.createEmbeddedDocuments("Wall", [{ c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: sight ? NORMAL : NONE, light: sight ? NORMAL : NONE, sound: NONE,
    flags: { [MODULE]: { barrier: { label, hp, ac, threshold, until } } } }]);
  return `${label} raised between [${a}] and [${b}]: AC ${ac}, ${hp} HP${threshold ? `, damage threshold ${threshold}` : ""}${until ? `, until round ${until.round} at ${combat.turns[until.turn]?.name}'s turn` : `, ${rounds} rounds (no combat running: remove it by hand)`}`;
}

// Damage to a barrier: below its damage threshold nothing; at 0 Hit Points the wall is removed.
async function barrierHit(label, damage) {
  const w = scene().walls.find((x) => x.getFlag(MODULE, "barrier")?.label === label);
  if (!w) return `no barrier "${label}"`;
  const f = w.getFlag(MODULE, "barrier");
  if (f.threshold && damage < f.threshold) return `${label}: ${damage} is below its damage threshold (${f.threshold}), no damage`;
  const hp = Math.max(0, f.hp - damage);
  if (hp === 0) { await w.delete(); return `${label} destroyed`; }
  await w.setFlag(MODULE, "barrier", { ...f, hp });
  return `${label}: ${hp} HP left`;
}

async function expireBarriers(combat) {
  for (const s of game.scenes) {
    const due = s.walls.filter((w) => {
      const u = w.getFlag(MODULE, "barrier")?.until;
      return u && (combat.round > u.round || (combat.round === u.round && combat.turn >= u.turn));
    });
    if (!due.length) continue;
    const labels = due.map((w) => w.getFlag(MODULE, "barrier").label);
    await s.deleteEmbeddedDocuments("Wall", due.map((w) => w.id));
    await gmWhisper(`<b>${labels.join(", ")}</b> is gone: its rounds ran out.`);
  }
}

// The in-game clock as players see it.
function clock() {
  const c = game.time.components ?? {};
  let text = null;
  try { text = game.time.calendar?.format?.(game.time.worldTime) ?? null; } catch { text = null; }
  return { text, hour: c.hour, minute: c.minute, worldTime: game.time.worldTime };
}

async function advance(minutes) {
  await game.time.advance(minutes * 60);
  return clock();
}

async function post(html, { whisper = false, as = "DM" } = {}) {
  const speaker = as === "DM" ? { alias: "DM" } : ChatMessage.getSpeaker({ token: tok(as) });
  await ChatMessage.create({ speaker, content: html.startsWith("<") ? html : `<p>${html}</p>`, ...(whisper ? { whisper: game.users.filter((u) => u.isGM).map((u) => u.id) } : {}) });
  return "posted";
}

// The fiction and the table talk in Foundry chat, so the player follows play on the Foundry screen.
// parts: a string (narration) or a list of {text} narration, {as, text} a character's line (a token on
// the scene speaks as that token, any other name as an alias), {rules, title} a rules explanation,
// {gm} a request or question to the player. Blank lines split paragraphs; **bold** and *italic* work.
const CARD_STYLE = {
  narration: "font-style:italic;",
  speech: "",
  rules: "border-left:3px solid #b7302a;padding-left:6px;",
  gm: "font-weight:bold;",
};
function cardHtml(text, style) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>");
  return `<div style="${style}">${String(text).split(/\n\s*\n/).map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("")}</div>`;
}
async function narrate(parts) {
  const list = (Array.isArray(parts) ? parts : [parts]).map((p) => (typeof p === "string" ? { text: p } : p));
  let n = 0;
  for (const p of list) {
    let kind, speaker, text = p.text;
    if (p.rules) { kind = "rules"; speaker = { alias: p.title ? `Rules: ${p.title}` : "Rules" }; text = p.rules; }
    else if (p.gm) { kind = "gm"; speaker = { alias: "DM" }; text = p.gm; }
    else if (p.as) {
      kind = "speech";
      let t = null;
      try { t = tok(p.as); } catch { t = null; }
      speaker = t ? ChatMessage.getSpeaker({ token: t }) : { alias: p.as };
    } else { kind = "narration"; speaker = { alias: "Narrator" }; }
    if (!text) throw new Error(`narrate: part ${n + 1} has no text`);
    await ChatMessage.create({ speaker, content: cardHtml(text, CARD_STYLE[kind]), flags: { [MODULE]: { narration: kind } } });
    n++;
  }
  return `${n} card${n === 1 ? "" : "s"} posted`;
}

// A marker both sides can see for an area that stays in play (a lingering spell's area): a filled
// square of `feet` with its corner at [x, y]. The same label moves it, at null removes it, and ending
// the encounter removes every mark on the scene.
function markNamed(s, label) {
  return [...s.templates, ...s.regions].find((m) => m.getFlag(MODULE, "label") === label);
}

async function mark(label, at, { feet, color } = {}) {
  const s = scene(), g = s.grid.size;
  const old = markNamed(s, label);
  if (at === null) {
    await old?.delete();
    return old ? `${label} removed` : `no mark "${label}"`;
  }
  // Moving a mark keeps its shape, so a lingering spell's own area can follow the spell.
  if (old?.shapes) {
    const shape = old.shapes[0].toObject();
    await old.update({ shapes: [{ ...shape, x: at[0] * g + (shape.width ?? 0) * (shape.anchorX ?? 0), y: at[1] * g + (shape.height ?? 0) * (shape.anchorY ?? 0) }] });
    return `${label} at ${at.join(",")}`;
  }
  await old?.delete();
  feet ??= 5;
  color ??= "#ff6a00";
  const side = Math.max(1, Math.round(feet / 5)) * g;
  await s.createEmbeddedDocuments("Region", [{ name: label, color, shapes: [{ type: "rectangle", x: at[0] * g, y: at[1] * g, width: side, height: side, rotation: 0 }],
    visibility: CONST.REGION_VISIBILITY.ALWAYS, flags: { [MODULE]: { label } } }]);
  return `${label} at ${at.join(",")}`;
}

// ---------------------------------------------------------------------------
// Chat cards: the voice hook writes each reply's table-facing text to a cards file (setting "Chat cards file") in
// Foundry's data folder ({batches: [{seq, cards}]}, cards in narrate's shape), and the GM client reads it
// through Foundry and posts what is new. A worker keeps the time, because a covered GM tab's own timers
// slow to once a minute. A missing file is checked less often. Batches older than CARD_MAX_AGE are never posted.
const CARD_MAX_AGE = 600000;
const cardRelay = { seen: 0, running: false, busy: false, lastRead: 0, nextRead: 0, posted: 0, error: null };

async function readCards() {
  if (cardRelay.busy || Date.now() < cardRelay.nextRead || game.user !== game.users.activeGM) return;
  cardRelay.busy = true;
  try {
    const res = await fetch(`${foundry.utils.getRoute(game.settings.get(MODULE, "cardsPath"))}?t=${Date.now()}`, { cache: "no-store" });
    cardRelay.lastRead = Date.now();
    if (!res.ok) { cardRelay.error = `cards file: HTTP ${res.status}`; cardRelay.nextRead = Date.now() + 15000; return; }
    cardRelay.error = null;
    for (const b of (await res.json()).batches ?? []) {
      if (b.seq <= cardRelay.seen) continue;
      cardRelay.seen = b.seq;
      localStorage.setItem(`${MODULE}.cardSeq`, b.seq);
      if (b.cards?.length && Date.now() - b.seq < CARD_MAX_AGE) { await narrate(b.cards); cardRelay.posted += b.cards.length; }
    }
  } catch (err) {
    cardRelay.error = err.message;
    console.warn(`${MODULE} | chat cards`, err);
  } finally {
    cardRelay.busy = false;
  }
}

function startCardRelay() {
  cardRelay.seen = Number(localStorage.getItem(`${MODULE}.cardSeq`)) || 0;
  const ticker = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 1000);"], { type: "text/javascript" })));
  ticker.onmessage = readCards;
  cardRelay.running = true;
}

// Whether chat cards are arriving: read at session start, after the voice hook's chat is on.
function cardStatus() {
  const { running, lastRead, posted, error, seen } = cardRelay;
  return { running, reading: !!lastRead && Date.now() - lastRead < 20000 && !error, posted, error, lastBatch: seen ? new Date(seen).toLocaleTimeString() : null };
}

// A plain roll; secret ones are whispered to the GM.
async function roll(formula, { label = "", secret = false } = {}) {
  const r = await new Roll(formula).evaluate();
  await r.toMessage({ speaker: { alias: "DM" }, flavor: label }, { rollMode: secret ? "blindroll" : "publicroll" });
  return { formula, total: r.total, dice: r.dice.map((d) => d.results.map((x) => x.result)).flat() };
}

// Secret checks for PCs (Insight, a History recall, a Perception search): rolled from each sheet and
// whispered to the GM, never shown to the player. statistic: a skill ("insight", "prc") or an ability.
async function secret(pcs, statistic, dc, { advantage, disadvantage } = {}) {
  const out = {};
  const st = statOf(statistic, "check");
  for (const doc of pcDocsOf(pcs)) {
    const message = { rollMode: "blindroll", data: { speaker: ChatMessage.getSpeaker({ actor: doc.actor }) } };
    const rolls = st.kind === "skill"
      ? await doc.actor.rollSkill({ skill: st.key, target: dc, advantage, disadvantage }, { configure: false }, message)
      : await doc.actor.rollAbilityCheck({ ability: st.key, target: dc, advantage, disadvantage }, { configure: false }, message);
    const r = rolls?.[0];
    out[doc.name] = r ? { total: r.total, d20: r.d20?.total ?? null, success: dc == null ? null : (r.isSuccess ?? r.total >= dc) } : { error: `no ${statistic}` };
  }
  return out;
}

// A PC's passive score for a skill (Perception by default): 10 + the skill's bonus, as the sheet keeps it.
function passive(actor, skill = "prc") {
  const s = actor.system.skills?.[skill];
  return s?.passive ?? 10 + (s?.total ?? s?.mod ?? 0);
}

// A deliberate search: every searching PC's secret check (Perception by default; Investigation for a
// trap's mechanism) against the DC, then the clock. With `trigger`, the DC comes from that detect trigger,
// and a find retires it.
async function search({ dc, trigger, pcs, skill = "prc", minutes = 10, label = "" } = {}) {
  const docs = pcs ? pcDocsOf(pcs) : scene().tokens.contents.filter((t) => isParty(t) && t.actor?.type === "character");
  const region = trigger ? regionNamed(trigger) : null;
  const t = region ? foundry.utils.deepClone(triggerOf(region)) : null;
  const target = dc ?? t?.dc;
  if (!Number.isFinite(target)) throw new Error("search needs dc or a detect trigger");
  const rolled = await secret(docs, skill, target);
  const results = {};
  for (const doc of docs) {
    const r = rolled[doc.name];
    const pas = passive(doc.actor, skillKey(skill) ?? "prc");
    const found = !!r?.success || pas >= target;
    results[doc.name] = { total: r?.total ?? null, passive: pas, found };
    if (t) (t.rolls ??= {})[doc.actor.id] ??= { name: doc.name, total: r?.total, found, reason: "Search", at: game.time.worldTime };
  }
  if (t) {
    const finder = Object.entries(results).find(([, r]) => r.found)?.[0];
    if (finder && t.state === "armed") { t.state = "retired"; t.fired = { by: finder, how: "found", at: game.time.worldTime }; }
    await saveTrigger(region, t);
  }
  const time = minutes ? await advance(minutes) : clock();
  return { label: label || trigger || "search", dc: target, results, time };
}

// One call for an exploration beat or a pause: advances the clock, returns the Solo DM whispers since
// the last explore call (triggers that fired, doors that paused the game), the armed triggers on the
// scene, and what each PC sees.
let lastExplore = 0;
async function explore({ minutes = 0, since, perceive: look = true, pcs } = {}) {
  const from = since ?? (lastExplore || Date.now() - 10 * 60000);
  lastExplore = Date.now();
  const whispers = game.messages.contents
    .filter((m) => (m.timestamp ?? 0) >= from && m.speaker?.alias === "Solo DM")
    .map((m) => m.content.replace(/<[^>]+>/g, "").trim());
  const time = minutes ? await advance(minutes) : clock();
  return {
    time: time.text, paused: game.paused, whispers,
    armed: triggers().filter((t) => t.state === "armed").map((t) => `${t.label} (${t.kind}${t.dc ? ` DC ${t.dc}` : ""})`),
    ...(look ? { sees: await perceiveLines(pcs) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Town: identify, sell, buy, give, coins. Items are found by name (identified or not) on the party's
// characters (and a party group actor, when there is one); an entry can be "Name" or {name, from, qty}.

const CP = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };

function partyHolders() {
  const chars = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  let group = null;
  try { group = game.settings.get("dnd5e", "primaryParty")?.actor ?? null; } catch { group = null; }
  group ??= game.actors.find((a) => a.type === "group" && a.system.type?.value === "party");
  return [...chars, group].filter(Boolean);
}

function isItem(i) {
  return ["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(i.type);
}

function unidentifiedName(i) {
  return i.system.unidentified?.name ?? null;
}

// unidentified: prefer unidentified matches (identify), so an identified copy of the same item
// does not answer for the one still to be identified.
function findItem(entry, { unidentified = false } = {}) {
  const spec = typeof entry === "string" ? { name: entry } : entry;
  const want = spec.name.toLowerCase();
  const holders = spec.from ? [actorNamed(spec.from)] : partyHolders();
  let hits = holders.flatMap((a) => a.items.filter(isItem)
    .filter((i) => [i.name, i._source.name, unidentifiedName(i)].some((n) => n?.toLowerCase() === want))
    .map((item) => ({ actor: a, item })));
  if (unidentified && hits.some((h) => h.item.system.identified === false)) hits = hits.filter((h) => h.item.system.identified === false);
  if (!hits.length) throw new Error(`No item "${spec.name}" on ${holders.map((a) => a.name).join(", ")}`);
  if (hits.length > 1 && !spec.from && new Set(hits.map((h) => h.actor.id)).size > 1) throw new Error(`"${spec.name}" is on ${hits.map((h) => h.actor.name).join(", ")}; give {name, from}`);
  // Separate piles of one item count as one: the holder's piles of it, and how many that makes.
  const piles = hits.filter((h) => h.actor === hits[0].actor).map((h) => h.item);
  const have = piles.reduce((n, i) => n + (i.system.quantity ?? 1), 0);
  if (spec.qty > have) throw new Error(`${hits[0].actor.name} has ${have} ${spec.name}, not ${spec.qty}`);
  return { ...hits[0], piles, qty: spec.qty ?? have };
}

async function fromPiles(piles, qty, fn) {
  let left = qty;
  for (const pile of piles) {
    if (left <= 0) break;
    const n = Math.min(left, pile.system.quantity ?? 1);
    await fn(pile, n);
    left -= n;
  }
}

async function removeFromPile(pile, n) {
  const q = pile.system.quantity ?? 1;
  return n >= q ? pile.delete() : pile.update({ "system.quantity": q - n });
}

// Puts a new item on an actor, joining a stack of the same item it already has.
async function addItem(actor, doc, qty = 1) {
  const count = (doc.system.quantity ?? 1) * qty;
  const stack = actor.items.find((i) => i.type === doc.type && i.name === doc.name && i.system.identified !== false);
  if (stack && !["equipment", "container"].includes(doc.type))
    return stack.update({ "system.quantity": (stack.system.quantity ?? 1) + count });
  const data = doc.toObject();
  delete data._id;
  data.system.quantity = count;
  return actor.createEmbeddedDocuments("Item", [data]);
}

function findItems(entries, opts) {
  const found = [], errors = [];
  for (const entry of [entries].flat()) {
    try { found.push(findItem(entry, opts)); } catch (e) { errors.push(e.message); }
  }
  if (errors.length) throw new Error(`Nothing done: ${errors.join("; ")}`);
  return found;
}

// An actor by name: the token on the active scene (an unlinked creature's own copy), else the world actor.
function actorNamed(name) {
  if (name && typeof name !== "string") return name.actor ?? name;
  try { return tok(name).actor; } catch (err) {
    const a = game.actors.getName(name) ?? game.actors.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
    if (!a) throw err;
    return a;
  }
}

function cpOf(currency = {}) {
  return Object.entries(CP).reduce((n, [k, v]) => n + (Number(currency[k]) || 0) * v, 0);
}

function coinText(c) {
  const cur = typeof c === "number" ? splitCp(c) : c;
  const parts = ["pp", "gp", "ep", "sp", "cp"].filter((k) => cur?.[k]).map((k) => `${cur[k]} ${k}`);
  return parts.join(" ") || "0 cp";
}

// A copper amount as gold, silver and copper.
function splitCp(cp) {
  const out = { gp: 0, sp: 0, cp: 0 };
  let left = Math.round(cp);
  out.gp = Math.floor(left / 100); left -= out.gp * 100;
  out.sp = Math.floor(left / 10); left -= out.sp * 10;
  out.cp = left;
  return out;
}

// Coins from "12 gp", "1 gp 5 sp", a number (gold) or {gp: 2, sp: 5}, in copper; an amount that comes to nothing is an error.
function coinsOf(money) {
  let cp = 0;
  if (typeof money === "number") cp = Math.round(money * 100);
  else if (typeof money === "object") cp = cpOf(money);
  else for (const [, n, k] of String(money).toLowerCase().matchAll(/(\d+(?:\.\d+)?)\s*(pp|gp|ep|sp|cp)/g)) cp += Math.round(Number(n) * CP[k]);
  if (!(cp > 0)) throw new Error(`No coins in ${JSON.stringify(money)}: use "12 gp", a number of gold, or {gp: 12}`);
  return cp;
}

// Takes `cost` copper from an actor's purse, smallest coins first, breaking a larger coin for change
// (given back in gold, silver and copper). Returns false when the purse is short.
async function payCoins(actor, cost) {
  const c = { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...actor.system.currency };
  if (cpOf(c) < cost) return false;
  let need = cost;
  for (const k of ["cp", "sp", "ep", "gp", "pp"]) {
    const take = Math.min(c[k], Math.floor(need / CP[k]));
    c[k] -= take;
    need -= take * CP[k];
  }
  for (const k of ["sp", "ep", "gp", "pp"]) {
    if (need <= 0) break;
    while (need > 0 && c[k] > 0) {
      c[k]--;
      let change = CP[k] - need;
      need = Math.max(0, need - CP[k]);
      if (change > 0) for (const d of ["gp", "sp", "cp"]) { const n = Math.floor(change / CP[d]); c[d] += n; change -= n * CP[d]; }
    }
  }
  if (need > 0) return false;
  await actor.update({ "system.currency": c });
  return true;
}

async function addCoins(actor, cp) {
  const c = { ...actor.system.currency };
  const add = splitCp(cp);
  for (const k of Object.keys(add)) c[k] = (Number(c[k]) || 0) + add[k];
  await actor.update({ "system.currency": c });
}

function priceCp(item, qty = 1) {
  const p = item.system.price ?? {};
  const each = (Number(p.value) || 0) * (CP[p.denomination ?? "gp"] ?? 100);
  return Math.round(each * qty);
}

// Identifies items, as the Identify spell or a short rest spent with an item does. Attunement is
// still the PC's to do on their sheet.
async function identify(entries) {
  const out = [];
  for (const { item } of findItems(entries, { unidentified: true })) {
    const real = item._source.name;
    if (item.system.identified !== false) { out.push(`${real}: already identified`); continue; }
    await item.update({ "system.identified": true });
    out.push(`${real}: identified${item.system.attunement ? ` (requires attunement: ${item.system.attunement})` : ""}`);
  }
  return out;
}

// Sells items: gems, art and trade goods at full value, everything else at half, or `full: true`.
// Coins go to the holder, or to `to`.
async function sell(entries, { full = false, to } = {}) {
  const out = [];
  let total = 0;
  for (const { actor, item, qty, piles } of findItems(entries)) {
    const kind = item.system.type?.value;
    const atFull = full || (item.type === "loot" && ["gem", "art", "trade", "treasure"].includes(kind));
    const value = atFull ? priceCp(item, qty) : Math.floor(priceCp(item, qty) / 2);
    const payee = to ? actorNamed(to) : actor;
    const name = item._source.name;
    await fromPiles(piles, qty, removeFromPile);
    if (value) await addCoins(payee, value);
    total += value;
    out.push(`${qty > 1 ? `${qty} ` : ""}${name} from ${actor.name}: ${coinText(value)}${atFull ? " (full value)" : ""} to ${payee.name}`);
  }
  return { sold: out, total: coinText(total) };
}

// Buys an item from the world's items or the dnd5e compendiums for a PC or the party.
async function buy(buyer, itemName, { qty = 1, price } = {}) {
  const actor = actorNamed(buyer);
  const doc = await itemDocNamed(itemName);
  const cost = price != null ? coinsOf(price) * qty : priceCp(doc, qty);
  if (!(await payCoins(actor, cost))) return `${actor.name} cannot afford ${doc.name} (${coinText(cost)}); has ${coinText(actor.system.currency)}`;
  await addItem(actor, doc, qty);
  return `${actor.name} bought ${qty > 1 ? `${qty} ` : ""}${doc.name} for ${coinText(cost)}; has ${coinText(actor.system.currency)} left`;
}

// Gives items and coins to any actor, a creature or NPC as well as a PC or the party.
// from: the actor that hands them over (its items found by name, `{name, qty}` for part of a stack),
// or null to create the items from the world's items or the dnd5e compendiums (loot placed on an NPC).
// coins: "12 gp" or "1 gp 5 sp", taken from `from` when there is one.
async function give(from, to, entries = [], { coins: money } = {}) {
  const target = actorNamed(to);
  const source = from ? actorNamed(from) : null;
  const list = [entries].flat().filter(Boolean);
  // Everything is found before anything moves.
  const found = source
    ? findItems(list.map((e) => (typeof e === "string" ? { name: e, from } : { ...e, from })))
    : await Promise.all(list.map(async (e) => ({ doc: await itemDocNamed(typeof e === "string" ? e : e.name), qty: (typeof e === "string" ? 1 : e.qty) ?? 1 })));
  const cost = money ? coinsOf(money) : 0;
  if (cost && source && cpOf(source.system.currency) < cost) throw new Error(`Nothing done: ${source.name} has ${coinText(source.system.currency)}, not ${coinText(cost)}`);
  const out = [];
  for (const f of found) {
    if (f.doc) {
      await addItem(target, f.doc, f.qty);
      out.push(`${f.qty > 1 ? `${f.qty} ` : ""}${f.doc.name}`);
    } else {
      await fromPiles(f.piles, f.qty, async (pile, n) => {
        const data = pile.toObject();
        delete data._id;
        data.system.quantity = n;
        data.system.equipped = false;
        await target.createEmbeddedDocuments("Item", [data]);
        await removeFromPile(pile, n);
      });
      out.push(`${f.qty > 1 ? `${f.qty} ` : ""}${f.item.name}`);
    }
  }
  if (cost) {
    if (source && !(await payCoins(source, cost))) throw new Error(`${source.name} cannot pay ${coinText(cost)}`);
    await addCoins(target, cost);
    out.push(coinText(cost));
  }
  return `${source ? `${source.name} gave` : "Given"} ${target.name}: ${out.join(", ") || "nothing"}; ${target.name} has ${coinText(target.system.currency ?? {})}`;
}

// An item by name from the world's items or the dnd5e compendiums: exact name first; otherwise every word
// of the request in the name, in any order ("Healing Potion" finds "Potion of Healing" only if the words match).
async function itemDocNamed(itemName) {
  let doc = game.items.getName(itemName);
  if (doc) return doc;
  const words = itemName.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  const near = [];
  const modern = rulesVersion() === "modern";
  const packs = game.packs.filter((p) => p.documentName === "Item" && (p.metadata.packageName === "dnd5e" || p.metadata.packageType === "world"))
    .sort((a, b) => Number(/24$/.test(b.metadata.name) === modern) - Number(/24$/.test(a.metadata.name) === modern));
  for (const pack of packs) {
    const rows = (await pack.getIndex()).filter((e) => ["weapon", "equipment", "consumable", "tool", "loot", "container"].includes(e.type));
    const hit = rows.find((e) => e.name.toLowerCase() === itemName.toLowerCase());
    if (hit) { doc = await pack.getDocument(hit._id); break; }
    for (const e of rows) {
      const have = new Set(e.name.toLowerCase().match(/[a-z0-9']+/g) ?? []);
      if (words.length && words.every((w) => have.has(w))) near.push({ pack, e });
    }
  }
  if (!doc && near.length && new Set(near.map((n) => n.e.name)).size === 1) doc = await near[0].pack.getDocument(near[0].e._id);
  if (!doc && near.length > 1) throw new Error(`"${itemName}" matches ${[...new Set(near.map((n) => n.e.name))].slice(0, 8).join("; ")}${near.length > 8 ? " and more" : ""}`);
  if (!doc) throw new Error(`No item "${itemName}" in the world or the dnd5e compendiums`);
  return doc;
}

function coins(names) {
  const actors = names ? [names].flat().map(actorNamed) : partyHolders();
  return actors.map((a) => `${a.name}: ${coinText(a.system.currency ?? {})}`);
}

// Resources that run out, one line per PC (every party character, or the named ones): HP, Heroic
// Inspiration, Hit Dice, spell slots by level and pact slots, items and features with limited uses,
// and for a creature its Legendary Actions and Resistances. Read at session start and before each PC's turn.
const PERIOD = { lr: "long rest", sr: "short rest", day: "day", dawn: "dawn", dusk: "dusk", recharge: "recharge", turn: "turn", turnStart: "turn", turnEnd: "turn", round: "round", encounter: "encounter" };
function resources(names) {
  const actors = names ? [names].flat().map((n) => (typeof n === "string" ? actorNamed(n) : n.actor ?? n)) : game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  return actors.map((a) => {
    const parts = [];
    const hp = a.system.attributes?.hp;
    if (hp) parts.push(`HP ${hp.value}/${hp.max}${hp.temp ? ` +${hp.temp} temp` : ""}`);
    if (a.type === "character") parts.push(`Heroic Inspiration ${a.system.attributes?.inspiration ? "yes" : "no"}`);
    const hd = a.system.attributes?.hd;
    if (hd?.max) parts.push(`Hit Dice ${hd.value}/${hd.max}`);
    const ex = a.system.attributes?.exhaustion;
    if (ex) parts.push(`exhaustion ${ex}`);
    const slots = [];
    for (let l = 1; l <= 9; l++) {
      const s = a.system.spells?.[`spell${l}`];
      if (s?.max) slots.push(`L${l} ${s.value}/${s.max}`);
    }
    const pact = a.system.spells?.pact;
    if (pact?.max) slots.push(`pact (L${pact.level}) ${pact.value}/${pact.max}`);
    if (slots.length) parts.push(`slots: ${slots.join(", ")}`);
    const conc = [...(a.concentration?.effects ?? [])].map((e) => e.name);
    if (conc.length) parts.push(`concentrating: ${conc.join(", ")}`);
    const legact = a.system.resources?.legact, legres = a.system.resources?.legres;
    if (legact?.max) parts.push(`Legendary Actions ${legact.value}/${legact.max}`);
    if (legres?.max) parts.push(`Legendary Resistance ${legres.value}/${legres.max}`);
    const limited = a.items.filter((i) => i.system.uses?.max).map((i) => {
      const u = i.system.uses;
      const per = (u.recovery ?? []).map((r) => (r.period === "recharge" ? `recharge ${r.formula ?? ""}`.trim() : PERIOD[r.period] ?? r.period)).join("/");
      return `${i.name} ${u.value}/${u.max}${per ? ` per ${per}` : ""}`;
    });
    if (limited.length) parts.push(`limited: ${limited.join(", ")}`);
    return `${a.name}: ${parts.join("; ")}`;
  });
}

// Rests for the party (or the named PCs): long by default, or {type: "short"} (Hit Dice spent
// automatically while the PC is hurt). Then the sweep: temporary effects that a rest outlasts and that
// are still on (anything expired) come off; `kept` lists the rest of the timed effects, for a look.
async function rest(pcs, { type = "long" } = {}) {
  const actors = pcs ? pcDocsOf(pcs).map((d) => d.actor) : game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  for (const a of actors) {
    if (type === "short") await a.shortRest({ dialog: false, chat: true, autoHD: true });
    else await a.longRest({ dialog: false, chat: true, newDay: true });
  }
  const removed = [], kept = [];
  for (const a of actors) {
    for (const e of [...(a.temporaryEffects ?? [])]) {
      if (e.statuses?.size || !e.parent || e.parent !== a) continue;
      if (e.duration?.expired) { removed.push(`${a.name}: ${e.name}`); await e.delete(); }
      else kept.push(`${a.name}: ${e.name} (${e.duration?.label || "no duration"})`);
    }
  }
  return { rested: actors.map((a) => a.name), type, removed, kept, resources: resources(actors) };
}

// An invisible or hidden creature on the map. "vanish": invisible and off the map. "found": a search
// located it, so it is on the map, still invisible or hiding. "attacks": it shows itself (attacking or
// casting ends a Hide), no longer hiding.
async function unseen(name, event) {
  const d = tok(name);
  if (event === "vanish") {
    await d.actor.toggleStatusEffect("invisible", { active: true });
    await d.update({ hidden: true });
  } else if (event === "found") {
    await d.update({ hidden: false });
  } else if (event === "attacks") {
    await d.update({ hidden: false });
    await d.actor.toggleStatusEffect("hiding", { active: false });
  } else throw new Error(`unseen: "${event}" is not vanish, found or attacks`);
  sync();
  return `${d.name}: ${event}`;
}

// Ends the encounter without Foundry's confirmation dialog, which would hang an API call.
async function endEncounter() {
  const c = game.combat;
  if (!c) return "No active encounter";
  await c.delete();
  for (const type of ["MeasuredTemplate", "Region"]) {
    const marks = scene().getEmbeddedCollection(type)?.filter((m) => m.getFlag(MODULE, "label")) ?? [];
    if (marks.length) await scene().deleteEmbeddedDocuments(type, marks.map((m) => m.id));
  }
  turnStates.clear();
  await unpause();
  return "Encounter ended";
}

// ---------------------------------------------------------------------------
// Exploration triggers: GM-only regions that halt a player's token where a DM at the table would.
// The trigger lives on the region flag flags.solo-dm-5e.trigger; an Execute Script behavior calls
// SoloDMTrigger on every client. The moving player's client stops the token at the region edge;
// the GM client checks, pauses the game and whispers Claude what happened.
//   detect     a hidden thing noticed by passive Perception (or another skill's passive) at or above
//              its DC as a PC comes near. Halts only when a PC notices it. need: "search" leaves it to
//              an active search (SoloDM.search) instead.
//   trigger    a trap or hazard's own trigger (plate, trip line, proximity). Always halts.
//   reveal     the first view of a space not behind a door. Halts once.
//   encounter  where creatures notice the party, or the party them. Halts once.
//   note       whispers Claude, no halt.
// State: "armed" fires; "retired" is inert (behavior disabled) until rearmed.

const TRIGGER_COLORS = { detect: "#4a90d9", trigger: "#d94a4a", reveal: "#d9b44a", encounter: "#a04ad9", note: "#4ad98a" };
const RETIRED_COLOR = "#7a7a7a";
const TRIGGER_SOURCE = "await globalThis.SoloDMTrigger?.(event, region);";

function triggerOf(region) {
  return region.getFlag(MODULE, "trigger") ?? null;
}

function halts(t) {
  return t.kind !== "detect" && t.kind !== "note";
}

// Detect and trigger kinds (hidden things, traps) stay live in combat; reveal, encounter and note
// triggers sleep while a combat is running, unless made with inCombat: true.
const ACTIVE_IN_COMBAT = new Set(["detect", "trigger"]);
function asleepInCombat(t) {
  return !!game.combat?.started && !(t.inCombat ?? ACTIVE_IN_COMBAT.has(t.kind));
}

function triggerBehavior(region) {
  return region.behaviors.find((b) => b.type === "executeScript" && b.system.source?.includes("SoloDMTrigger")) ?? null;
}

// Runs on every client from the region's Execute Script behavior.
globalThis.SoloDMTrigger = async (event, region) => {
  if (event.name !== "tokenMoveIn" || event.user.isGM) return;
  const t = triggerOf(region);
  if (!t || t.state !== "armed" || asleepInCombat(t)) return;
  const token = event.data.token;
  if (!token?.actor?.hasPlayerOwner) return;
  if ((halts(t) || willFind(t, token.actor)) && event.user.isSelf) token.stopMovement();
  if (game.user !== game.users.activeGM) return;
  triggerQueue = triggerQueue.then(() => handleTrigger(region, token)).catch((err) => console.error(`${MODULE} | trigger`, err));
  return triggerQueue;
};
let triggerQueue = Promise.resolve();

function gmWhisper(content) {
  return ChatMessage.create({ content, speaker: { alias: "Solo DM" }, whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
}

function haltGame() {
  if (!game.paused) game.togglePause(true, { broadcast: true });
}

// A stopped token rests where its center crossed the region edge, partway into a square.
// Once the stop has landed, the GM client settles it onto the square it entered.
async function snapStopped(token) {
  for (let i = 0; i < 40 && token.movement?.state !== "stopped"; i++) await sleep(100);
  if (token.movement?.state !== "stopped") return;
  const g = token.parent.grid.size;
  const { x: sx, y: sy } = token._source;
  const x = Math.round(sx / g) * g, y = Math.round(sy / g) * g;
  if (x !== sx || y !== sy) await token.move({ x, y, action: "displace" });
}

// Whether this PC notices a detect trigger as it walks in: its passive score against the DC, known on
// the moving client too, so a find stops the token at the edge and a miss walks on without a hitch.
function willFind(t, actor) {
  if (t.kind !== "detect" || t.need === "search" || t.rolls?.[actor.id]) return false;
  return passive(actor, t.skill ?? "prc") >= t.dc;
}

async function saveTrigger(region, t) {
  const retired = t.state === "retired";
  const update = { [`flags.${MODULE}.trigger`]: t };
  if (t.own) update.color = retired ? RETIRED_COLOR : TRIGGER_COLORS[t.kind];
  await region.update(update);
  const b = triggerBehavior(region);
  if (b && b.disabled !== retired) await b.update({ disabled: retired });
}

async function handleTrigger(region, token, { atDoor = false } = {}) {
  const t = foundry.utils.deepClone(triggerOf(region));
  if (!t || t.state !== "armed" || asleepInCombat(t)) return;
  const actor = token.actor;
  const at = game.time.worldTime;
  if (t.kind === "detect") {
    if (t.need === "search") return;
    t.rolls ??= {};
    if (t.rolls[actor.id]) return;
    const pas = passive(actor, t.skill ?? "prc");
    const found = pas >= t.dc;
    t.rolls[actor.id] = { name: token.name, total: pas, found, reason: "passive", at };
    if (found) {
      t.state = "retired";
      t.fired = { by: token.name, how: "found", at };
      haltGame();
      if (!atDoor) await snapStopped(token);
    }
    await saveTrigger(region, t);
    await gmWhisper(`<b>${t.label}</b>: ${token.name} ${found ? (atDoor ? "NOTICED it as the door opened — game paused" : "NOTICED it — token stopped, game paused") : "did not notice — no halt"} (passive ${CONFIG.DND5E.skills[t.skill ?? "prc"] ? game.i18n.localize(CONFIG.DND5E.skills[t.skill ?? "prc"].label) : t.skill} ${pas} vs DC ${t.dc}).`);
    return;
  }
  t.fired = { by: token.name, how: "entered", at };
  if (t.once !== false) t.state = "retired";
  if (halts(t)) {
    haltGame();
    await snapStopped(token);
  }
  await saveTrigger(region, t);
  // A sprung trap is no longer hidden: its detect ring retires with it.
  for (const r of region.parent.regions.filter((r) => triggerOf(r)?.of === t.label && triggerOf(r).state === "armed"))
    await retire(triggerOf(r).label, `${t.label} fired`, region.parent);
  await gmWhisper(`<b>${t.label}</b> (${t.kind}): ${token.name} entered${halts(t) ? " — token stopped, game paused" : ""}.${t.notes ? ` ${t.notes}` : ""}`);
}

// Rectangles covering grid squares, one run per row.
function squareShapes(squares) {
  const g = scene().grid.size;
  const rows = new Map();
  for (const [x, y] of squares) {
    if (!rows.has(y)) rows.set(y, new Set());
    rows.get(y).add(x);
  }
  const shapes = [];
  for (const [y, xs] of rows) {
    const sorted = [...xs].sort((a, b) => a - b);
    let start = sorted[0], prev = start;
    for (const x of [...sorted.slice(1), Infinity]) {
      if (x === prev + 1) { prev = x; continue; }
      shapes.push({ type: "rectangle", x: start * g, y: y * g, width: (prev - start + 1) * g, height: g, rotation: 0 });
      start = prev = x;
    }
  }
  return shapes;
}

function regionNamed(name, s = scene()) {
  const r = s.regions.find((r) => r.name === name) ?? s.regions.find((r) => triggerOf(r)?.label === name);
  if (!r) throw new Error(`No region "${name}" on ${s.name}`);
  return r;
}

// Grid squares whose centers lie inside a region.
function regionSquares(region) {
  const g = scene().grid.size;
  const b = region.object?.bounds ?? region.bounds;
  const out = [];
  for (let x = Math.floor(b.x / g); x * g < b.x + b.width; x++)
    for (let y = Math.floor(b.y / g); y * g < b.y + b.height; y++)
      if (region.testPoint({ x: (x + 0.5) * g, y: (y + 0.5) * g, elevation: 0 })) out.push([x, y]);
  return out;
}

function triggerData(kind, label, opts) {
  if (!(kind in TRIGGER_COLORS)) throw new Error(`Trigger kind is one of ${Object.keys(TRIGGER_COLORS).join(", ")}`);
  if (kind === "detect" && !Number.isFinite(opts.dc)) throw new Error("A detect trigger needs dc");
  return {
    kind, label, state: "armed", own: false, once: opts.once ?? true, notes: opts.notes ?? "", inCombat: opts.inCombat ?? ACTIVE_IN_COMBAT.has(kind),
    ...(kind === "detect" ? { dc: opts.dc, need: opts.need ?? "passive", skill: opts.skill ? skillKey(opts.skill) ?? opts.skill : "prc", rolls: {}, of: opts.of ?? null, doors: opts.doors ?? [], doorFeet: opts.doorFeet ?? 30 } : {}),
  };
}

// New GM-only trigger region over grid squares ([x, y], a list, or {from, to}).
async function addTrigger(kind, label, squares, opts = {}) {
  const s = scene();
  if (s.regions.some((r) => r.name === label || triggerOf(r)?.label === label)) throw new Error(`A region named "${label}" already exists`);
  const t = { ...triggerData(kind, label, opts), own: true };
  const [region] = await s.createEmbeddedDocuments("Region", [{
    name: label, color: TRIGGER_COLORS[kind], shapes: squareShapes(squaresOf(squares)),
    visibility: CONST.REGION_VISIBILITY.GAMEMASTER,
    behaviors: [{ type: "executeScript", name: "Solo DM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }],
    flags: { [MODULE]: { trigger: t } },
  }]);
  return { label, kind, region: region.id, squares: squaresOf(squares).length, ...(kind === "detect" ? { wouldNotice: noticers(t) } : {}) };
}

// The party characters whose passive score meets a detect trigger's DC.
function noticers(t) {
  if (t.need === "search") return "only an active search finds it";
  const who = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner).filter((a) => passive(a, t.skill ?? "prc") >= t.dc).map((a) => a.name);
  return who.length ? who.join(", ") : "nobody in the party by passive score";
}

// Turns an existing region (the adventure's own hazard areas) into a trigger.
async function armRegion(name, kind, opts = {}) {
  const region = regionNamed(name);
  const t = triggerData(kind, opts.label ?? region.name, opts);
  await region.update({ [`flags.${MODULE}.trigger`]: t });
  if (!triggerBehavior(region))
    await region.createEmbeddedDocuments("RegionBehavior", [{ type: "executeScript", name: "Solo DM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }]);
  return { label: t.label, kind, region: region.id, ...(kind === "detect" ? { wouldNotice: noticers(t) } : {}) };
}

// A detect ring: squares within `feet` of a region or squares, with line of sight to it, outside it.
async function addDetectAround(label, source, opts = {}) {
  const g = scene().grid.size;
  const core = typeof source === "string" ? regionSquares(regionNamed(source)) : squaresOf(source);
  if (typeof source === "string") opts = { of: triggerOf(regionNamed(source))?.label ?? source, ...opts };
  const n = Math.round((opts.feet ?? 10) / 5);
  const inCore = new Set(core.map(([x, y]) => `${x},${y}`));
  const ring = new Map();
  const c = ([x, y]) => ({ x: (x + 0.5) * g, y: (y + 0.5) * g });
  for (const [cx, cy] of core)
    for (let dx = -n; dx <= n; dx++)
      for (let dy = -n; dy <= n; dy++) {
        const sq = [cx + dx, cy + dy], key = sq.join(",");
        if (inCore.has(key) || ring.has(key)) continue;
        if (!CONFIG.Canvas.polygonBackends.sight.testCollision(c(sq), c([cx, cy]), { type: "sight", mode: "any" })) ring.set(key, sq);
      }
  // A secret door's own squares belong in its ring; a trap's squares are its trigger instead.
  const squares = opts.includeSource ? [...core, ...ring.values()] : [...ring.values()];
  return addTrigger("detect", label, squares, opts);
}

function triggers(s = scene()) {
  return s.regions.filter((r) => triggerOf(r)).map((r) => {
    const t = triggerOf(r);
    const rolls = Object.values(t.rolls ?? {}).map((x) => `${x.name} ${x.total}${x.found ? " found" : " missed"}`);
    return { label: t.label, kind: t.kind, state: t.state, ...(t.dc ? { dc: t.dc, need: t.need, skill: t.skill } : {}), ...(rolls.length ? { rolls } : {}), ...(t.fired ? { fired: t.fired } : {}) };
  });
}

// Rearms a trigger. With {pc}, only clears that PC's earlier check (a fresh chance).
async function rearm(label, { pc } = {}) {
  const region = regionNamed(label);
  const t = foundry.utils.deepClone(triggerOf(region));
  if (pc) {
    const actor = actorNamed(pc);
    delete t.rolls?.[actor.id];
    await region.unsetFlag(MODULE, "trigger");
    await region.setFlag(MODULE, "trigger", t);
    return triggers().find((x) => x.label === t.label);
  }
  t.state = "armed";
  delete t.fired;
  if (t.kind === "detect") t.rolls = {};
  await region.unsetFlag(MODULE, "trigger");
  await saveTrigger(region, t);
  return triggers().find((x) => x.label === t.label);
}

async function retire(label, why = "", s = scene()) {
  const region = regionNamed(label, s);
  const t = foundry.utils.deepClone(triggerOf(region));
  t.state = "retired";
  if (why) t.retiredBecause = why;
  await saveTrigger(region, t);
  return triggers(s).find((x) => x.label === t.label);
}

// Removes a trigger: deletes a region Claude made, or strips the trigger from the adventure's own region.
async function removeTrigger(label) {
  const region = regionNamed(label);
  if (triggerOf(region)?.own) { await region.delete(); return `Deleted ${label}`; }
  await triggerBehavior(region)?.delete();
  await region.unsetFlag(MODULE, "trigger");
  return `Removed the trigger from ${region.name}`;
}

// Doors: the first time a player opens a door, the game pauses for the description.
// flags.solo-dm-5e.seen marks doors already described; markDoorsSeen() marks the open ones, or all on the scene.
// Secret doors (door 2) are never marked: a found one still pauses when first opened.
async function markDoorsSeen({ all = false, except = [] } = {}) {
  const updates = scene().walls.filter((w) => w.door === 1 && (all || w.ds === 1) && !except.includes(w.id) && !w.getFlag(MODULE, "seen"))
    .map((w) => ({ _id: w.id, [`flags.${MODULE}.seen`]: { by: "setup", at: game.time.worldTime } }));
  await scene().updateEmbeddedDocuments("Wall", updates);
  return `${updates.length} doors marked seen`;
}

async function onDoorOpened(wall, changes, options, userId) {
  if (changes.ds !== 1 || !wall.door) return;
  if (game.user !== game.users.activeGM) return;
  const user = game.users.get(userId);
  if (!user || user.isGM) return;
  const s = wall.parent, g = s.grid.size;
  const mid = { x: (wall.c[0] + wall.c[2]) / 2, y: (wall.c[1] + wall.c[3]) / 2 };
  const pcs = s.tokens.filter(isParty).map((t) => ({ t, d: Math.hypot(t.x + t.width * g / 2 - mid.x, t.y + t.height * g / 2 - mid.y) }))
    .sort((a, b) => a.d - b.d);
  const opener = pcs[0]?.t;
  if (game.settings.get(MODULE, "pauseOnNewDoor") && !wall.getFlag(MODULE, "seen")) {
    await wall.setFlag(MODULE, "seen", { by: opener?.name ?? user.name, at: game.time.worldTime });
    haltGame();
    await gmWhisper(`<b>Door opened</b> at [${Math.floor(mid.x / g)}, ${Math.floor(mid.y / g)}] by ${opener?.name ?? user.name} — game paused for the description.`);
  }
  // Hidden things first seen through this door: each PC near it gets its passive check now.
  for (const region of s.regions.filter((r) => triggerOf(r)?.kind === "detect" && triggerOf(r).state === "armed" && triggerOf(r).doors?.includes(wall.id))) {
    const reach = (triggerOf(region).doorFeet / 5 + 0.5) * g;
    for (const { t } of pcs.filter((p) => p.d <= reach))
      triggerQueue = triggerQueue.then(() => handleTrigger(region, t, { atDoor: true })).catch((err) => console.error(`${MODULE} | door trigger`, err));
  }
  await triggerQueue;
}

// ---------------------------------------------------------------------------
// Turn changes. However the tracker moves (Claude's endTurn, the player's End Turn button), the GM
// client runs the upkeep dnd5e leaves to the DM: the ending combatant's end-of-turn ongoing effects,
// and the new combatant's start-of-turn ones, with "dodging" dropped as its turn starts.

let turnChangeWork = Promise.resolve();
const turnChangeLines = [];
let lastTurnTokenId = null;

async function onTurnChange(combat) {
  const prevId = lastTurnTokenId;
  const cur = combat.combatant?.token ?? null;
  lastTurnTokenId = cur?.id ?? null;
  const s = combat.scene ?? scene();
  const prev = prevId ? s?.tokens.get(prevId) : null;
  const lines = [];
  if (prev && prev.id !== cur?.id) for (const l of await runOngoing(prev, "end")) lines.push(`${prev.name}, end of turn: ${l}`);
  if (cur) {
    if (hasStatus(cur.actor, "dodging")) { await cur.actor.toggleStatusEffect("dodging", { active: false }); lines.push(`${cur.name}: Dodge ends`); }
    for (const l of await runOngoing(cur, "start")) lines.push(`${cur.name}, start of turn: ${l}`);
  }
  await expireBarriers(combat);
  if (lines.length) {
    turnChangeLines.push(...lines);
    if (turnChangeLines.length > 200) turnChangeLines.splice(0, turnChangeLines.length - 200);
    await ChatMessage.create({ content: `<p><b>Turn change</b>: ${lines.join("; ")}</p>`, speaker: { alias: "Solo DM" }, whisper: game.users.filter((u) => u.isGM).map((u) => u.id), flags: { [MODULE]: { upkeep: true } } });
  }
}

// Creates the player's Hold! and Go macros (owned by every non-GM user) if they are missing.
async function installMacros() {
  const owners = Object.fromEntries(game.users.filter((u) => !u.isGM).map((u) => [u.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER]));
  const want = [
    { name: "Hold!", img: "icons/svg/hazard.svg", command: `await game.user.setFlag("${MODULE}", "hold", true); ChatMessage.create({ content: "<p><strong>Hold!</strong> " + game.user.name + " wants to react.</p>" });` },
    { name: "Go", img: "icons/svg/clockwork.svg", command: `await game.user.unsetFlag("${MODULE}", "hold"); ChatMessage.create({ content: "<p><strong>Go.</strong> Carry on.</p>" });` },
  ];
  const out = [];
  for (const m of want) {
    const have = game.macros.find((x) => x.name === m.name && x.command.includes(MODULE));
    if (have) { await have.update({ ownership: { ...have.ownership, ...owners } }); out.push(`${m.name}: already there`); continue; }
    await Macro.create({ ...m, type: "script", ownership: { default: 0, ...owners } });
    out.push(`${m.name}: created`);
  }
  return `${out.join("; ")}. Put them on the player's hotbar (slots 1 and 2).`;
}

// The outcome of saves the GM client rolled against a player's save activity, by usage message and token.
const playerSaveOutcomes = new Map();

async function waitOutcome(usageId, tokenId, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const o = playerSaveOutcomes.get(usageId)?.get(tokenId);
    if (o) return o;
    await sleep(250);
  }
  return null;
}

function usageFor(msg) {
  const origin = msg.system?.origin;
  if (origin) return typeof origin === "string" ? game.messages.get(origin) : origin;
  const uuid = msg.system?.activity?.uuid;
  if (!uuid) return null;
  return game.messages.contents.findLast((m) => m.type === "usage" && m.system?.activity?.uuid === uuid && m.speaker?.actor === msg.speaker?.actor && m.timestamp <= msg.timestamp) ?? null;
}

async function targetDocs(msg) {
  const out = [];
  for (const t of msg.system?.targets ?? []) {
    const doc = t.token ? await fromUuid(t.token).catch(() => null) : null;
    if (doc?.actor) out.push(doc);
  }
  return out;
}

Hooks.once("init", () => {
  game.settings.register(MODULE, "autoApplyPlayerDamage", {
    name: "Apply the player's damage to targeted creatures",
    hint: "The player cannot apply damage to creatures they do not own; the GM client applies their damage and healing rolls to the creatures they targeted, by each creature's save when the roll is a save effect's.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "autoRollSpellSaves", {
    name: "Roll creatures' saves against the player's save effects",
    hint: "When the player uses a save spell or feature on targeted creatures, the GM client rolls each creature's save against its DC and applies its effects to those that fail.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "markDeadCreatures", {
    name: "Mark creatures at 0 HP dead and defeated",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "chatCards", {
    name: "Post chat cards from the voice hook",
    hint: "The GM client reads each reply's narration, NPC lines, rules and hand-off from the cards file in Foundry's data folder and posts them to chat.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "cardsPath", {
    name: "Chat cards file",
    hint: "The file the voice hook writes, relative to Foundry's data folder. The Dungeon Turn voice hook writes solo-gm-cards/cards.json.",
    scope: "world", config: true, type: String, default: "solo-gm-cards/cards.json",
  });
  game.settings.register(MODULE, "reactionWindowSeconds", {
    name: "Seconds to wait after announcing a creature's action",
    hint: "The player's window to press Hold! before the action resolves.",
    scope: "world", config: true, type: Number, default: 4,
  });
  game.settings.register(MODULE, "pauseOnNewDoor", {
    name: "Pause when a player first opens a door",
    hint: "The game pauses so the DM can describe what lies beyond. Doors flagged seen do not pause.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== "dnd5e") {
    if (game.user.isGM) ui.notifications.warn(`${game.modules.get(MODULE)?.title ?? MODULE} needs the dnd5e system; it is idle in this world.`);
    return;
  }
  if (!game.user.isGM) return;

  // The player's damage and healing against creatures they do not own, applied by the GM client: a save
  // effect's damage by each creature's save (rolled by the hook below), anything else in full.
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoApplyPlayerDamage")) return;
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    if (!["damage", "healing"].includes(msg.type)) return;
    const targets = (await targetDocs(msg)).filter((t) => !t.actor.testUserPermission(msg.author, "OWNER"));
    if (!targets.length) return;
    const rolls = msg.rolls.filter((r) => r instanceof CONFIG.Dice.DamageRoll);
    if (!rolls.length) return;
    const healing = msg.type === "healing";
    const damages = damagesOf(rolls).map((d) => (healing && !d.type ? { ...d, type: "healing" } : d));
    const crit = !!rolls[0]?.isCritical;
    const onSave = msg.system?.onSave;
    const usage = onSave ? usageFor(msg) : null;
    const lines = [];
    for (const t of targets) {
      let mult = 1, why = "";
      if (onSave && !healing) {
        const o = usage ? await waitOutcome(usage.id, t.id) : null;
        if (!o) { lines.push(`${t.name}: no save found for it; not applied (SoloDM.save, then apply by hand)`); continue; }
        mult = o === "success" ? (ONSAVE[onSave] ?? 0.5) : 1;
        why = ` (${o} on its save, x${mult})`;
      }
      if (!mult) { lines.push(`${t.name}: no damage${why}`); continue; }
      const after = await applyTo(t, damages, { multiplier: mult, crit, label: msg.flavor ?? "the player's roll" });
      lines.push(`${who(after)}${why}${after.notes ? ` (${after.notes.join("; ")})` : ""}`);
    }
    await gmWhisper(`<b>${msg.system?.item?.name ?? (healing ? "Healing" : "Damage")}</b>: ${damageTotal(damages)} ${healing ? "healing" : "damage"} applied: ${lines.join("; ")}.`);
  });

  // The player's save spell or feature at targeted creatures: the GM client rolls each creature's save
  // from its token's actor when the card lands, applies the activity's effects to those that fail, and
  // whispers the outcomes. Damage follows when the player rolls it (above).
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoRollSpellSaves")) return;
    if (game.user !== game.users.activeGM || msg.author?.isGM || msg.type !== "usage") return;
    const activity = msg.getAssociatedActivity?.({ scaled: true }) ?? msg.getAssociatedActivity?.();
    if (activity?.type !== "save") return;
    const targets = (await targetDocs(msg)).filter((t) => !t.actor.testUserPermission(msg.author, "OWNER") && !isDead(t));
    if (!targets.length) return;
    const ability = activity.save?.ability?.first?.() ?? [...(activity.save?.ability ?? [])][0];
    const dc = activity.save?.dc?.value;
    if (!dc) { await gmWhisper(`<b>${activity.item.name}</b>: no save DC found; roll the ${ability} saves by hand.`); return; }
    const outcomes = new Map();
    playerSaveOutcomes.set(msg.id, outcomes);
    if (playerSaveOutcomes.size > 50) playerSaveOutcomes.delete(playerSaveOutcomes.keys().next().value);
    const lines = [];
    for (const t of targets) {
      const r = await rollSaveFor(t, ability, dc, { flavor: activity.item.name, origin: { origin: msg.id, ...(activity.messageSources ?? {}) } });
      outcomes.set(t.id, r.outcome ?? "failure");
      const fx = await applyActivityEffects(activity, t, { outcome: r.outcome, usage: msg }).catch((e) => [`effects not applied: ${e.message}`]);
      const lr = r.outcome === "failure" && t.actor.system.resources?.legres?.value > 0 ? `; it has Legendary Resistance left (SoloDM.legendaryResistance("${t.name}"))` : "";
      lines.push(`${t.name} ${ability} ${r.total ?? `auto-fail (${r.auto})`} vs DC ${dc}, ${r.outcome}${fx.length ? `; ${fx.join(", ")}` : ""}${lr}`);
    }
    await gmWhisper(`<b>${activity.item.name}</b> saves rolled: ${lines.join("; ")}.${activity.damage?.parts?.length ? " Its damage is applied by these outcomes when the player rolls it." : ""}`);
  });

  // A repeated save the player owes for an ongoing effect (requested at their turn's end): their roll ends
  // the effect on a success.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.type !== "save" || !msg.rolls?.length) return;
    const actor = msg.getAssociatedActor?.() ?? game.actors.get(msg.speaker?.actor);
    const doc = msg.getAssociatedToken?.() ?? actor?.getActiveTokens?.(true, true)?.[0];
    if (!actor || !doc) return;
    const entry = ongoingOf(actor).find((o) => o.pendingSince && o.save?.ability === msg.system?.ability && (msg.timestamp ?? 0) >= o.pendingSince);
    if (!entry) return;
    const r = msg.rolls[0];
    const ok = r.isSuccess ?? r.total >= entry.save.dc;
    if (ok) await gmWhisper(`<b>${entry.label}</b>: ${doc.name} saved (${r.total} vs DC ${entry.save.dc}). ${await endOngoing(doc, entry, "saved")}.`);
    else {
      const list = ongoingOf(actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: null } : o));
      await actor.unsetFlag(MODULE, "ongoing");
      await actor.setFlag(MODULE, "ongoing", list);
      await gmWhisper(`<b>${entry.label}</b>: ${doc.name} failed the save (${r.total} vs DC ${entry.save.dc}); it continues.`);
    }
  });

  // A creature (not a PC) brought to 0 HP is marked dead and defeated, however the damage landed.
  Hooks.on("updateActor", async (actor, changes) => {
    if (game.user !== game.users.activeGM || !game.settings.get(MODULE, "markDeadCreatures")) return;
    const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
    if (hp === undefined || hp > 0 || actor.hasPlayerOwner || actor.type === "character") return;
    if (!(actor.system.attributes?.hp?.max > 0)) return;
    if (!actor.statuses?.has("dead")) await actor.toggleStatusEffect("dead", { active: true, overlay: true }).catch(() => {});
    for (const c of game.combat?.combatants.filter((x) => x.actor === actor || (x.token?.actorLink && x.actorId === actor.id)) ?? [])
      if (!c.defeated) await c.update({ defeated: true });
  });

  Hooks.on("updateCombat", (combat, changes) => {
    if (game.user !== game.users.activeGM || !("turn" in changes || "round" in changes)) return;
    turnChangeWork = turnChangeWork.then(() => onTurnChange(combat)).catch((err) => console.error(`${MODULE} | turn change`, err));
  });
  Hooks.on("deleteCombat", () => { lastTurnTokenId = null; turnStates.clear(); });
  lastTurnTokenId = game.combat?.combatant?.tokenId ?? null;

  Hooks.on("updateWall", onDoorOpened);

  const api = {
    // state and movement
    sync, state, tok, distance, assertTurn, move, approach, reach, perceive, perceiveLines, markTerrain, terrainMap, setTargets, area, economy: (n) => economyLine(tok(n)),
    // combat
    attack, strike: attack, reactionAttack, cast, use, save, legendaryResistance, deathSave, applyHeld, undoDamage, rollDamage, flat,
    condition, applyEffect, removeEffect, ongoing, prolong, endTurn, unpause, endEncounter, announce, holder, clearHold, installMacros,
    turn, resume, lastTurn, continueTurn,
    // the player's rolls
    requestRoll, waitForRoll, waitForInitiative, secret, passive: (n, skill = "prc") => passive(actorNamed(n), skillKey(skill) ?? skill),
    // table and exploration
    clock, advance, post, narrate, mark, cardStatus, roll, search, explore, barrier, barrierHit, unseen,
    addTrigger, armRegion, addDetectAround, triggers, rearm, retire, removeTrigger, markDoorsSeen, regionSquares,
    // town and rest
    identify, sell, buy, give, coins, resources, rest,
  };
  game.modules.get(MODULE).api = api;
  globalThis.SoloDM = api;

  // Creature AC and DCs stay hidden from the player unless the table chose otherwise; say if dnd5e shows them.
  try {
    if (game.settings.get("dnd5e", "attackRollVisibility") === "all" || game.settings.get("dnd5e", "challengeVisibility") === "all")
      gmWhisper(`<b>dnd5e shows creature AC or DCs to the player</b> ("Attack Roll Visibility" or "Challenge Visibility" is "all"). Change it in the system settings to keep them hidden.`);
  } catch {}

  if (game.settings.get(MODULE, "chatCards")) startCardRelay();

  // The world loads paused; the GM client unpauses it as soon as it connects.
  unpause();
});

// Player-side errors are kept on the player's user flags (last 30) so the GM client can read them.
Hooks.once("ready", () => {
  if (game.user.isGM) return;
  const log = [];
  let timer = null;
  const record = (kind, message, stack) => {
    log.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 300), stack: String(stack ?? "").slice(0, 600) });
    while (log.length > 30) log.shift();
    clearTimeout(timer);
    timer = setTimeout(() => game.user.setFlag(MODULE, "clientErrors", [...log]).catch(() => {}), 1000);
  };
  window.addEventListener("error", (e) => record("error", e.message, e.error?.stack));
  window.addEventListener("unhandledrejection", (e) => record("rejection", e.reason?.message ?? e.reason, e.reason?.stack));
  Hooks.on("error", (location, err) => record(`hook ${location}`, err?.message ?? err, err?.stack));
});

// Dice So Nice stays off on the Gamemaster client: its "enabled" client setting does not stop
// it rendering, and a crash there can stall the GM client's script calls.
function silenceGmDice() {
  if (game.user.isGM && game.dice3d) game.dice3d.isEnabled = () => false;
}
Hooks.once("ready", silenceGmDice);
Hooks.once("diceSoNiceReady", () => setTimeout(silenceGmDice, 0));
