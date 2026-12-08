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
