// Solo GM Helpers — called by Claude from the GM client through the Foundry API.
// Every action helper syncs the canvas first: a GM tab running in the background
// stalls canvas animations, so token positions read stale until the ticker is pumped.

const MODULE = "solo-gm";
const HIT = new Set(["success", "criticalSuccess"]);

// A step that cannot run as written; turn() skips it with a line and goes on. replan: the rest of the
// turn depends on it, so turn() stops there unended and Claude chooses another action.
class StepSkip extends Error {
  constructor(message, { replan = false } = {}) {
    super(message);
    this.replan = replan;
  }
}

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

// A token on the active scene by its token name or its actor's name ("Nell" or "Nell Fenwick"):
// exact names first, then names that start with the given text.
function tok(name) {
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

// The player's to play: party tokens except an actor flagged solo-gm.aiPlayed, which Claude runs.
function isPlayers(tokenDoc) {
  return isParty(tokenDoc) && !tokenDoc.actor.getFlag(MODULE, "aiPlayed");
}

function gridPos(tokenDoc) {
  const g = scene().grid.size;
  return [tokenDoc.x / g, tokenDoc.y / g];
}

function distance(a, b) {
  const ta = typeof a === "string" ? tok(a) : a;
  const tb = typeof b === "string" ? tok(b) : b;
  if (ta.object && tb.object) return ta.object.distanceTo(tb.object);
  const path = canvas.grid.measurePath([ta.object.center, tb.object.center]);
  return path.distance;
}

// Resolves with the next chat message matching the predicate, or null after the timeout.
function nextMessage(predicate, timeout = 10000) {
  return new Promise((resolve) => {
    const id = Hooks.on("createChatMessage", (msg) => {
      if (!predicate(msg)) return;
      Hooks.off("createChatMessage", id);
      clearTimeout(timer);
      resolve(msg);
    });
    const timer = setTimeout(() => {
      Hooks.off("createChatMessage", id);
      resolve(null);
    }, timeout);
  });
}

function summarize(tokenDoc) {
  const a = tokenDoc.actor;
  const hp = a?.system.attributes.hp;
  const combatant = game.combat?.combatants.find((c) => c.tokenId === tokenDoc.id);
  return {
    name: tokenDoc.name,
    pc: isParty(tokenDoc),
    ai: isParty(tokenDoc) && !isPlayers(tokenDoc),
    hp: hp ? `${hp.value}/${hp.max}${hp.temp ? ` +${hp.temp} temp` : ""}` : null,
    conditions: a?.conditions.active.map((c) => (c.value && !c.name.endsWith(` ${c.value}`) ? `${c.name} ${c.value}` : c.name)) ?? [],
    effects: a?.itemTypes.effect.map((e) => e.name) ?? [],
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
// Terrain. The adventure maps carry no terrain data, so difficult terrain, greater
// difficult terrain and water are marked per square on the scene flag
// flags.solo-gm.terrain = {"x,y": "difficult" | "greater" | "water"}.

const TERRAIN_KINDS = new Set(["difficult", "greater", "water"]);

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
// Reach: the real cost for a creature to get somewhere, routed around walls and
// enemies, with PF2e diagonals (5/10 alternating) and terrain.

function speedsOf(actor) {
  const sp = actor.system.movement?.speeds ?? {};
  const v = (k) => sp[k]?.value ?? 0;
  const attr = actor.system.attributes?.speed;
  const land = v("land") || attr?.value || attr?.total || 0;
  const other = (type) => v(type) || (attr?.otherSpeeds?.find((o) => o.type === type)?.value ?? 0);
  return { land, swim: other("swim"), climb: other("climb"), fly: other("fly"), burrow: other("burrow") };
}

function reachOf(actor) {
  try {
    const r = actor.getReach?.({ action: "attack" });
    if (r) return r;
  } catch {}
  return actor.system.attributes?.reach?.base ?? 5;
}

// Squares between the nearest squares of two footprints, across and down (adjacent is 1).
function footprintGap(a, b) {
  return {
    dx: Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)),
    dy: Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)),
  };
}

// Feet for a gap of dx by dy squares under PF2e's count (every second diagonal costs 10).
function feetOf(dx, dy) {
  const diag = Math.min(dx, dy), straight = Math.max(dx, dy) - diag;
  return (straight + diag + Math.floor(diag / 2)) * 5;
}

// Distance in feet under PF2e rules between the nearest squares of two footprints.
function footprintDistance(a, b) {
  const { dx, dy } = footprintGap(a, b);
  return feetOf(dx, dy);
}

// Whether footprint b is within `reach` feet of footprint a. A 10-foot reach also covers two squares
// straight diagonally (15 ft by the count), a PF2e exception; three squares in a line are out of it.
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
  return t.actor?.statuses?.has("dead") || !!game.combat?.combatants.find((c) => c.tokenId === t.id)?.defeated
    || (t.actor?.system.attributes.hp?.max > 0 && t.actor.system.attributes.hp.value <= 0 && !isParty(t));
}

function isHostile(mover, other) {
  return isParty(mover) !== isParty(other);
}

// Least-cost route from the mover's square to the goal, or null when nothing is reachable within maxFeet.
// mode "fly" ignores terrain and water and uses the fly speed; walls still block.
// share: the mover may end in a square an ally occupies (Swarming Stance and similar).
// visit: called with each square reached (x, y, feet, whether the mover could end there).
function route(mover, goalTest, { maxFeet = 300, mode = "walk", share = false, visit } = {}) {
  const s = scene();
  const terrain = terrainMap(s);
  const speeds = speedsOf(mover.actor);
  const start = footprint(mover);
  const cols = Math.ceil(s.dimensions.width / s.grid.size);
  const rows = Math.ceil(s.dimensions.height / s.grid.size);
  // Dead creatures are no obstacle, in combat or out, and a PC's route ignores creatures GM-hidden from the party.
  const others = s.tokens.contents.filter((t) => t.id !== mover.id && !isDead(t) && !(isParty(mover) && t.hidden));
  const blocked = new Set(), occupied = new Set();
  for (const o of others) {
    const fp = footprint(o);
    for (let dx = 0; dx < fp.w; dx++)
      for (let dy = 0; dy < fp.h; dy++) {
        occupied.add(`${fp.x + dx},${fp.y + dy}`);
        if (isHostile(mover, o)) blocked.add(`${fp.x + dx},${fp.y + dy}`);
      }
  }
  const footSquares = (x, y) => {
    const out = [];
    for (let dx = 0; dx < start.w; dx++) for (let dy = 0; dy < start.h; dy++) out.push(`${x + dx},${y + dy}`);
    return out;
  };
  const stepCost = (x, y) => {
    let extra = 0, water = false;
    if (mode === "fly") return { extra, water };
    for (const k of footSquares(x, y)) {
      const t = terrain[k];
      if (t === "difficult") extra = Math.max(extra, 5);
      if (t === "greater") extra = Math.max(extra, 10);
      if (t === "water") water = true;
    }
    return { extra, water };
  };

  const key = (x, y, p) => `${x},${y},${p}`;
  const dist = new Map([[key(start.x, start.y, 0), 0]]);
  const prev = new Map();
  const open = [[0, start.x, start.y, 0]];
  const collisionCache = new Map();
  let found = null;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [d, x, y, p] = open.shift();
    if (d > (dist.get(key(x, y, p)) ?? Infinity)) continue;
    const here = { x, y, w: start.w, h: start.h };
    const endable = d === 0 || share || !footSquares(x, y).some((k) => occupied.has(k));
    visit?.(x, y, d, endable);
    if (endable && goalTest(here)) { found = key(x, y, p); break; }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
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
      const { extra, water } = stepCost(nx, ny);
      // A walker in water swims at 10 feet per Swim action, so each water square weighs double.
      const base = (diagonal ? (p ? 10 : 5) : 5) * (water && !speeds.swim ? 2 : 1);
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
  return { squares, mode, ...pathCost(squares, speeds, stepCost, mode) };
}

// Feet and move actions along a path of squares, split into runs on land and in water.
function pathCost(squares, speeds, stepCost, mode) {
  const runs = [];
  let feet = 0, p = 0;
  for (let i = 1; i < squares.length; i++) {
    const [ax, ay] = squares[i - 1], [bx, by] = squares[i];
    const diagonal = ax !== bx && ay !== by;
    const base = diagonal ? (p ? 10 : 5) : 5;
    if (diagonal) p = 1 - p;
    const { extra, water } = stepCost(bx, by);
    const kind = mode === "fly" ? "fly" : water ? (speeds.swim ? "swim" : "swim-check") : "land";
    const cost = base + extra;
    feet += cost;
    if (runs.at(-1)?.kind === kind) runs.at(-1).feet += cost;
    else runs.push({ kind, feet: cost });
  }
  let actions = 0;
  for (const r of runs) {
    r.speed = { land: speeds.land, swim: speeds.swim, fly: speeds.fly }[r.kind] ?? 10;
    r.actions = r.speed ? Math.ceil(r.feet / r.speed) : Infinity;
    actions += r.actions;
  }
  return { feet, actions, runs };
}

// The step cost function route() uses, for costing part of a route afterwards.
function stepCostFor(mover, mode) {
  const terrain = terrainMap();
  const w = Math.max(1, Math.round(mover.width)), h = Math.max(1, Math.round(mover.height));
  return (x, y) => {
    let extra = 0, water = false;
    if (mode === "fly") return { extra, water };
    for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++) {
        const t = terrain[`${x + dx},${y + dy}`];
        if (t === "difficult") extra = Math.max(extra, 5);
        if (t === "greater") extra = Math.max(extra, 10);
        if (t === "water") water = true;
      }
    return { extra, water };
  };
}

// How a creature gets to a target (token name) or a square ([x, y]): feet, move actions, route, and
// whether it can do it with the actions given. Answers the question before any chase is narrated.
function reach(moverName, goal, { actions = 3, reach: reachFt } = {}) {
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
    const r = reachFt ?? reachOf(mover.actor);
    goalTest = (fp) => inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp));
    goalLabel = `within ${r} ft of ${target.name}`;
  }
  const walk = route(mover, goalTest);
  const fly = speeds.fly ? route(mover, goalTest, { mode: "fly" }) : null;
  const res = fly && (!walk || fly.actions < walk.actions) ? fly : walk;
  const out = { mover: mover.name, goal: goalLabel, speeds, from: gridPos(mover) };
  if (!res) return { ...out, reachable: false, why: "no route within 300 ft (walls, enemies or terrain)" };
  const runText = res.runs
    .map((r) => `${r.feet} ft ${r.kind === "swim-check" ? "in water (Swim actions with Athletics checks, 10 ft each)" : r.kind === "swim" ? `swimming (swim ${r.speed})` : r.kind === "fly" ? `flying (fly ${r.speed})` : `on land (speed ${r.speed})`}`)
    .join(", then ");
  return {
    ...out,
    feet: res.feet,
    moveActions: res.actions,
    reachable: res.actions <= actions,
    actionsLeftAfter: Math.max(0, actions - res.actions),
    route: runText || "already there",
    path: res.squares,
  };
}

// The squares a creature can end on within its actions nearest a square it cannot get to, for a move's line.
function nearestOpen(t, x, y, actions) {
  const best = new Map();
  route(t, () => false, { maxFeet: speedsOf(t.actor).land * actions, visit: (sx, sy, d, ok) => {
    const k = `${sx},${sy}`;
    if (ok && !(best.get(k) <= d)) best.set(k, d);
  } });
  const near = [...best].map(([k, d]) => ({ k, d, off: Math.hypot(...k.split(",").map((v, i) => v - [x, y][i])) }))
    .sort((a, b) => a.off - b.off).slice(0, 4);
  return near.map((n) => `${n.k} (${n.d} ft)`).join(", ") || "none";
}

// Moves a creature on its turn along a wall-aware route, refusing a move its speed cannot cover.
async function move(name, x, y, why = "", { actions = 1, share = false } = {}) {
  const t = assertTurn(name);
  const g = scene().grid.size;
  const goal = (fp) => fp.x === x && fp.y === y;
  const walk = route(t, goal, { share });
  const fly = speedsOf(t.actor).fly ? route(t, goal, { mode: "fly", share }) : null;
  const res = fly && (!walk || fly.actions < walk.actions) ? fly : walk;
  if (!res) throw new StepSkip(`${t.name} has no route to ${x},${y}: walls or closed doors are in the way. Nearest squares it can reach with ${actions} action${actions === 1 ? "" : "s"}: ${nearestOpen(t, x, y, actions)}`, { replan: true });
  if (res.actions > actions) {
    throw new StepSkip(`${t.name} needs ${res.actions} move actions (${res.feet} ft) to reach ${x},${y}; ${actions} given. Nearest squares it can reach: ${nearestOpen(t, x, y, actions)}`, { replan: true });
  }
  const held = await announce(t, `moves${why ? ` ${why}` : ""}.`);
  if (held) return held;
  const waypoints = res.squares.slice(1).map(([px, py]) => ({ x: px * g, y: py * g }));
  // The route is already wall-checked square by square; Foundry's own constraint stops tokens short at door frames.
  if (waypoints.length) await t.move(waypoints, { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
  await new Promise((r) => setTimeout(r, 300));
  sync();
  // Foundry can still halt an animated move partway (hidden tab, door frames); the checked route stands, so place it.
  if (gridPos(t)[0] !== x || gridPos(t)[1] !== y) {
    await t.move({ x: x * g, y: y * g, action: "displace" });
    await new Promise((r) => setTimeout(r, 300));
    sync();
  }
  const [ax, ay] = gridPos(t);
  if (ax !== x || ay !== y) throw new Error(`${t.name} stopped at ${ax},${ay}, not ${x},${y}`);
  return { ...summarize(t), feet: res.feet, moveActions: res.actions };
}

// The reach of a melee Strike by its label or slug; null for a ranged Strike or one the sheet lacks.
function strikeReach(actor, label) {
  const action = actor.system.actions?.find((s) => s.label === label || s.slug === label);
  if (!action || (action.item?.isRanged ?? action.type === "ranged")) return null;
  return action.item?.reach ?? reachOf(actor);
}

// Moves a creature toward a target on its turn: along the best route, stopping as soon as the target
// is within its reach, or as far as `actions` move actions carry it. Measures and moves in one call.
// with: the Strike it means to make, whose reach counts (a longsword's 5 ft, not a lance's 10).
async function approach(name, target, { actions = 1, reach: reachFt, with: label, why = "", share = false } = {}) {
  const t = assertTurn(name);
  const tgt = tok(target);
  const tfp = footprint(tgt);
  const r = reachFt ?? (label ? strikeReach(t.actor, label) : null) ?? reachOf(t.actor);
  const goalTest = (fp) => inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp));
  const walk = route(t, goalTest, { share });
  const fly = speedsOf(t.actor).fly ? route(t, goalTest, { mode: "fly", share }) : null;
  const res = fly && (!walk || fly.actions < walk.actions) ? fly : walk;
  if (!res) throw new StepSkip(`${t.name} has no route to ${tgt.name} within 300 ft`, { replan: true });
  const result = (moved) => {
    const fp = footprint(t);
    const feet = footprintDistance(fp, tfp);
    return { ...moved, target: tgt.name, feetToTarget: feet, inReach: inReach(fp, tfp, r) && !wallBetween(center(fp), center(tfp)) };
  };
  if (res.squares.length === 1) return result({ ...summarize(t), feet: 0, moveActions: 0 });
  // The furthest square along the route the actions cover, never one a living token stands in.
  const speeds = speedsOf(t.actor), cost = stepCostFor(t, res.mode);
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
    if (pathCost(res.squares.slice(0, k + 1), speeds, cost, res.mode).actions > actions) continue;
    if (!share && !free(sq)) continue;
    const moved = await move(name, sq[0], sq[1], why || `toward ${tgt.name}`, { actions, share });
    return moved.held ? moved : result(moved);
  }
  return result({ ...summarize(t), feet: 0, moveActions: 0, note: "no square along the route within its actions" });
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
  const ids = [names].flat().map((n) => tok(n).id);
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
// prompt names a reaction they could take here ("Nimble Dodge?"); it is shown in the announcement
// and the window is doubled so they have time to press Hold. A prompted window also keeps listening for
// LATE_HOLD_MS after it closes, so a Hold! pressed a moment late still stops the action.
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
    await new Promise((r) => setTimeout(r, 250));
    const h = holder();
    if (h) {
      await ChatMessage.create({ content: `<p><em>Held for ${h.name} before: ${text}</em></p>` });
      return { held: true, by: h.name, before: text };
    }
  }
  return null;
}

async function applyRoll(targetDoc, roll) {
  await targetDoc.actor.applyDamage({ damage: roll, token: targetDoc });
  sync();
  return summarize(targetDoc);
}

function isUndead(tokenDoc) {
  const a = tokenDoc.actor;
  return a?.modeOfBeing === "undead" || !!a?.traits?.has?.("undead");
}

// A healing block on a creature (Infernal Wound): persistent damage made with {healingBlock: {dc, label}}.
// Healing magic has to win a counteract check first. Returns a line saying the healing failed, or null.
// A spell uses its caster's spellcasting modifier; an item its level's DC minus 10.
async function healingBlocked(doc, item, speaker) {
  const block = doc.actor?.itemTypes.condition.map((c) => c.flags?.[MODULE]?.healingBlock).find(Boolean);
  if (!block) return null;
  const mod = item?.spellcasting?.statistic?.check?.mod ?? (IDENTIFY_DC[Math.max(0, item?.level ?? 1)] ?? 14) - 10;
  const r = await new Roll(`1d20 + ${mod}`).evaluate();
  const ok = r.total >= block.dc;
  await r.toMessage({ speaker: speaker ?? { alias: "GM" }, flavor: `Counteract check: ${item?.name ?? "healing"} on ${doc.name} against ${block.label}: <strong>${ok ? "success" : "failure"}</strong>` });
  return ok ? null : `${item?.name ?? "healing"} on ${doc.name}: counteract ${r.total} vs DC ${block.dc} failed, no healing`;
}

// Healing with a side: vitality (Heal) heals the living and harms undead; void (Harm) heals undead and
// harms the living. PF2e marks such a roll as healing only, so the side comes from the spell's traits.
function healingSide(item, roll) {
  const types = damageTypes(roll);
  if (item?.traits?.has?.("void") || types.includes("void")) return "void";
  if (item?.traits?.has?.("vitality") || types.includes("vitality")) return "vitality";
  return null;
}
// Whether a healing roll heals this target. Healing with no side (Soothe) heals the living only.
function healsTarget(item, roll, tokenDoc) {
  return healingSide(item, roll) === "void" ? isUndead(tokenDoc) : !isUndead(tokenDoc);
}

// Heals a token by an amount, the way PF2e's heal button does (a negative amount, no resistances).
async function heal(targetDoc, amount, item) {
  await targetDoc.actor.applyDamage({ damage: -Math.abs(amount), token: targetDoc, item, skipIWR: true });
  sync();
  return summarize(targetDoc);
}

// The flat check an attack against this target needs: hidden DC 11, concealed DC 5. PF2e rolls neither.
function concealmentDC(targetDoc) {
  const has = (slug) => targetDoc.actor?.hasCondition?.(slug) ?? targetDoc.actor?.conditions.active.some((c) => c.slug === slug);
  if (has("hidden")) return { dc: 11, why: "hidden" };
  if (has("concealed")) return { dc: 5, why: "concealed" };
  return null;
}

// The card a spell posts when cast, not its attack, damage or save rolls. PF2e 8.6.1 marks it with
// context type "spell-cast"; earlier versions gave it no context type.
function isSpellCard(msg) {
  const type = msg.flags?.pf2e?.context?.type;
  return !type || type === "spell-cast";
}

// A public flat check in Foundry chat.
async function flat(dc, label = "", speaker) {
  const roll = await new Roll("1d20").evaluate();
  const ok = roll.total >= dc;
  await roll.toMessage({ speaker: speaker ?? { alias: "GM" }, flavor: `Flat check DC ${dc}${label ? ` (${label})` : ""}: <strong>${ok ? "success" : "failure"}</strong>` });
  return { dc, total: roll.total, success: ok };
}

// One Strike: roll, then roll and apply damage on a hit or critical hit.
// A concealed or hidden target gets its flat check first; a failed check loses the Strike.
// Damage-triggered reactions (Shield Block, Brine Dragon Bile, Overselling Flourish) come after the hit,
// so they get their own window: between the damage roll and its application. `onDamage` names them;
// Shield Block is added by itself when the target's shield is raised and the damage is physical.
// A Hold there leaves the damage unapplied; SoloGM.applyHeld() applies it once the reaction is resolved.
let heldDamage = [];
const PHYSICAL = new Set(["bludgeoning", "piercing", "slashing"]);

function damageTypes(roll) {
  return [...new Set((roll.instances ?? []).map((i) => i.type).filter(Boolean))];
}

function damagePrompt(targetDoc, roll, onDamage, { attack = false } = {}) {
  const parts = onDamage ? [onDamage] : [];
  const shield = targetDoc.actor?.system.attributes?.shield;
  if (attack && isPlayers(targetDoc) && shield?.raised && !shield.broken && damageTypes(roll).some((t) => PHYSICAL.has(t)) && !/shield block/i.test(onDamage))
    parts.push(`${targetDoc.name}: Shield Block?`);
  return parts.join(" ");
}

// Posts the damage about to land and waits the doubled window; returns a held result or null.
// declared: the player said ahead of time they react here, so the window stops without waiting for Hold!.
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

// Damage applied by the helpers, kept so undoDamage can take it back when a Hold lands after its window.
let lastApplied = [];
function noteApplied(targetDoc, messageId, multiplier = 1) {
  lastApplied = [...lastApplied.filter((e) => Date.now() - e.at < 600000).slice(-20), { tokenId: targetDoc.id, sceneId: targetDoc.parent.id, messageId, multiplier, name: targetDoc.name, at: Date.now() }];
}

// Reverses the last damage PF2e applied to a token (its damage-taken card, as the card's revert button
// does). When that damage came from a helper, it is held again, so applyHeld({shieldBlock, reduce}) or
// continueTurn({apply}) lands it once the late reaction is resolved.
async function undoDamage(name) {
  const t = tok(name);
  const taken = game.messages.contents.findLast((m) => m.flags?.pf2e?.context?.type === "damage-taken" && m.speaker?.token === t.id && m.flags.pf2e.appliedDamage && !m.flags.pf2e.appliedDamage.isReverted);
  if (!taken) throw new Error(`No damage on ${t.name} to undo`);
  await t.actor.undoDamage(taken.flags.pf2e.appliedDamage);
  await taken.update({ "flags.pf2e.appliedDamage.isReverted": true });
  const src = lastApplied.findLast((e) => e.tokenId === t.id);
  if (src) { heldDamage = [...heldDamage.filter((h) => h.tokenId !== t.id), src]; lastApplied = lastApplied.filter((e) => e !== src); }
  await sleep(300);
  sync();
  return `${t.name}: damage undone -> ${who(summarize(t))}${src ? "; held again: applyHeld or continueTurn({apply}) lands it once the reaction is resolved" : ""}`;
}

async function applyHeld({ shieldBlock = [], skip = [], reduce = 0 } = {}) {
  if (!heldDamage.length) return "No held damage";
  const out = [];
  for (const h of heldDamage) {
    const t = game.scenes.get(h.sceneId)?.tokens.get(h.tokenId);
    const msg = game.messages.get(h.messageId);
    if (!t || !msg) { out.push(`${h.name}: token or damage message is gone`); continue; }
    if ([skip].flat().includes(t.name)) { out.push(`${t.name}: skipped`); continue; }
    if (!h.multiplier) { out.push(`${t.name}: no damage (x0)`); continue; }
    const base = msg.rolls[0];
    const roll = h.multiplier !== 1 || reduce ? base.alter(h.multiplier, -reduce) : base;
    await t.actor.applyDamage({ damage: roll, token: t, shieldBlockRequest: [shieldBlock].flat().includes(t.name) });
    noteApplied(t, h.messageId, h.multiplier);
    sync();
    out.push(who(summarize(t)));
  }
  heldDamage = [];
  return out;
}

// A Strike that hit and was held before its damage (hitPrompt: Reactive Shield and other reactions
// triggered by a hit). resolveHit rechecks it against the target's AC as it is now, after the reaction's
// effect is on, and rolls and applies the damage if it still hits.
let heldHit = null;

function degreeAgainst(total, d20, dc) {
  let d = total >= dc + 10 ? 3 : total >= dc ? 2 : total <= dc - 10 ? 0 : 1;
  if (d20 === 20) d = Math.min(3, d + 1);
  if (d20 === 1) d = Math.max(0, d - 1);
  return DEGREES[d];
}

async function resolveHit(acBonus = 0) {
  if (!heldHit) return null;
  const h = heldHit;
  heldHit = null;
  const s = game.scenes.get(h.sceneId);
  const a = s?.tokens.get(h.attackerId), t = s?.tokens.get(h.targetId);
  if (!a || !t) return { strike: h.label, target: h.name, outcome: "token gone", map: h.map };
  const ac = (t.actor.armorClass?.value ?? t.actor.system.attributes.ac?.value) + acBonus;
  const outcome = degreeAgainst(h.total, h.d20, ac);
  const result = { attacker: a.name, target: t.name, strike: h.label, map: h.map, total: h.total, outcome, recheck: `against AC ${ac} now${acBonus ? ` (${acBonus > 0 ? "+" : ""}${acBonus} for the reaction)` : ""}` };
  if (!HIT.has(outcome)) return result;
  const action = a.actor.system.actions.find((x) => x.label === h.label || x.slug === h.label);
  setTargets(t.name);
  return strikeDamage(a, t, action, h.label, outcome, result, { onDamage: h.onDamage });
}

// The damage half of a Strike: rolled for the outcome, then applied after the damage window.
async function strikeDamage(a, t, action, label, outcome, result, { onDamage = "", declared = false } = {}) {
  const dmgMsg = nextMessage((m) => m.flags?.pf2e?.context?.type === "damage-roll");
  await (outcome === "criticalSuccess" ? action.critical({ skipDialog: true }) : action.damage({ skipDialog: true }));
  const dm = await dmgMsg;
  result.damage = dm?.rolls[0]?.total;
  if (!dm) return { ...result, targetAfter: null };
  const ask = damagePrompt(t, dm.rolls[0], onDamage, { attack: true });
  const held = await damageWindow(a, `${label} hits ${t.name} for ${result.damage} ${damageTypes(dm.rolls[0]).join(" and ")} damage.`, ask, declared && !!onDamage);
  if (held) {
    heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, messageId: dm.id, multiplier: 1, name: t.name }];
    return { ...result, ...held, damageHeld: true };
  }
  result.targetAfter = await applyRoll(t, dm.rolls[0]);
  noteApplied(t, dm.id);
  return result;
}

// A PC at 0 HP or dying.
function isDown(t) {
  const hp = t.actor?.system.attributes.hp;
  return (hp?.max > 0 && hp.value <= 0) || !!t.actor?.hasCondition?.("dying");
}

// A token Claude may act for out of its own turn: anything but the player's PCs.
function creatureTok(name) {
  sync();
  const t = tok(name);
  if (isPlayers(t)) throw new Error(`${t.name} is the player's; Claude does not act for them`);
  return t;
}

// A creature's reaction Strike outside its own turn (Reactive Strike, a dying strike such as Final Spite):
// the same as strike, with its own multiple attack penalty (0 by default) and no turn check. The
// creature may be at 0 HP. Returns the result with its readable line.
async function reactionStrike(creature, target, label, { map = 0, ...opts } = {}) {
  const r = await strike(creature, target, label, map, { ...opts, outOfTurn: true });
  return { line: stepLine(r), ...r };
}

// hitPrompt: a reaction triggered by the hit itself (Reactive Shield): a window after the attack roll
// hits and before damage is rolled. onDamage: a reaction triggered by taking damage, in a window between
// the damage roll and its application. declared: the player said ahead of time they take it, so the
// window stops the turn without waiting for Hold!.
// acBonus, with reaction naming it: a declared reaction that raises the target's AC against this Strike
// and has no PF2e effect (Nimble Dodge +2); the hit is judged against AC plus the bonus.
// outOfTurn: a reaction Strike (reactionStrike), allowed when it is not the attacker's turn.
// downed: strike a PC who is down even though others stand; without it the Strike stops the turn for a new target.
async function strike(attacker, target, label, mapIndex = 0, { prompt = "", onDamage = "", hitPrompt = "", declared = false, acBonus = 0, reaction = "", outOfTurn = false, downed = false } = {}) {
  const a = outOfTurn ? creatureTok(attacker) : assertTurn(attacker);
  const t = tok(target);
  if (isDead(t)) throw new StepSkip(`${t.name} is already dead or defeated (HP ${t.actor?.hitPoints?.value ?? "?"})`);
  if (!downed && isParty(t) && isDown(t)) {
    const up = scene().tokens.contents.filter((o) => isParty(o) && !o.hidden && o.actor?.type === "character" && !isDown(o));
    if (up.length) throw new StepSkip(`${t.name} is down and ${up.map((o) => o.name).join(", ")} ${up.length === 1 ? "stands" : "stand"}: choose a new target, or {downed: true} to strike anyway`, { replan: true });
  }
  setTargets(target);
  const action = a.actor.system.actions.find((s) => s.label === label || s.slug === label);
  if (!action) throw new StepSkip(`${a.name} has no Strike "${label}" (has: ${a.actor.system.actions.map((s) => s.label).join(", ")})`);
  // A weapon PF2e will not roll: not in hand, or no ammunition. Skipped before anything is announced.
  const weapon = action.item?.isOfType?.("weapon") ? action.item : null;
  if (action.ready === false) throw new StepSkip(`${a.name}'s ${label} is not in hand (carried ${weapon?.system.equipped?.carryType ?? "unready"})`);
  if (weapon?.system.ammo && !weapon.ammo) throw new StepSkip(`${a.name}'s ${label} has no ammunition selected`);
  if (weapon?.ammo && weapon.ammo.quantity < 1) throw new StepSkip(`${a.name}'s ${label} is out of ammunition (${weapon.ammo.name})`);
  const isRanged = action.item?.isRanged ?? action.type === "ranged";
  if (!isRanged) {
    const r = action.item?.reach ?? reachOf(a.actor);
    const ft = footprintDistance(footprint(a), footprint(t));
    if (!inReach(footprint(a), footprint(t), r) || wallBetween(center(footprint(a)), center(footprint(t)))) throw new StepSkip(`${t.name} is ${ft} ft from ${a.name}, out of reach for ${label}`);
  }
  const held = await announce(a, `${outOfTurn ? "reacts: " : ""}${mapIndex ? "attacks again" : "attacks"} ${t.name} with ${label}.`, { prompt });
  if (held) return held;
  const hide = concealmentDC(t);
  const fc = hide ? await flat(hide.dc, `${t.name} is ${hide.why}`, ChatMessage.getSpeaker({ token: a })) : null;
  if (fc && !fc.success) return { attacker: a.name, target: t.name, strike: label, map: mapIndex, outcome: "lost to flat check", flatCheck: fc };
  if (acBonus) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: t }), content: `<p><strong>${t.name}:</strong> ${reaction || "a reaction"} (+${acBonus} AC against this Strike).</p>` });
  const attackMsg = nextMessage((m) => m.flags?.pf2e?.context?.type === "attack-roll");
  const rolled = await action.variants[mapIndex].roll({ skipDialog: true });
  if (!rolled) throw new StepSkip(`PF2e rolled nothing for ${a.name}'s ${label} (check the weapon is held and loaded)`);
  const msg = await attackMsg;
  let outcome = msg?.flags.pf2e.context.outcome ?? "unknown";
  const result = { attacker: a.name, target: t.name, strike: label, map: mapIndex, total: msg?.rolls[0]?.total, outcome, ...(fc ? { flatCheck: fc } : {}) };
  if (acBonus && msg) {
    const ac = (t.actor.armorClass?.value ?? t.actor.system.attributes.ac?.value) + acBonus;
    const before = outcome;
    outcome = result.outcome = degreeAgainst(result.total, msg.rolls[0]?.dice?.[0]?.total ?? null, ac);
    result.recheck = `against AC ${ac} with ${reaction || "the reaction"} (+${acBonus})${before !== outcome ? `, ${before} on the card` : ""}`;
  }
  if (!HIT.has(outcome)) return result;
  if (hitPrompt) {
    const text = `${label} ${outcome === "criticalSuccess" ? "critically hits" : "hits"} ${t.name} (${result.total}).`;
    const hitHeld = declared ? await declaredStop(a, text, hitPrompt) : await announce(a, text, { prompt: hitPrompt });
    if (hitHeld) {
      heldHit = { attackerId: a.id, targetId: t.id, sceneId: t.parent.id, label, map: mapIndex, total: result.total, d20: msg?.rolls[0]?.dice?.[0]?.total ?? null, name: t.name, onDamage };
      return { ...result, ...hitHeld, hitHeld: true };
    }
  }
  return strikeDamage(a, t, action, label, outcome, result, { onDamage, declared });
}

async function effectFromPacks(effectName) {
  for (const pack of game.packs.filter((p) => p.documentName === "Item" && p.metadata.packageName === "pf2e")) {
    const idx = await pack.getIndex({ fields: ["type"] });
    const hit = idx.find((e) => e.type === "effect" && e.name.toLowerCase() === effectName.toLowerCase());
    if (hit) return (await pack.getDocument(hit._id)).toObject();
  }
  return null;
}

// Adds an effect item to each named token, replacing an existing copy so durations restart.
// mark: the token an effect with a TokenMark rule marks (Triangular Teeth marks the creature that
// attacked). PF2e otherwise takes it from the user's single target, and without one the effect
// deletes itself.
async function applyEffect(names, effectName, { mark } = {}) {
  const data = await effectFromPacks(effectName);
  if (!data) throw new Error(`No effect named "${effectName}" in the PF2e compendiums`);
  const marks = (data.system.rules ?? []).filter((r) => r.key === "TokenMark");
  if (marks.length) {
    if (!mark) throw new Error(`${data.name} marks a token: give {mark: "<token name>"}`);
    const m = typeof mark === "string" ? tok(mark) : mark.document ?? mark;
    for (const r of marks) r.uuid = m.uuid;
  }
  // Guidance's +1 waits for a "guidance" toggle in the roll dialog that nothing sets; without the
  // predicate it lands on the target's next attack, Perception check, save or skill check, then goes.
  if (data.name === "Spell Effect: Guidance") for (const r of data.system.rules ?? []) if (r.key === "FlatModifier") r.predicate = [];
  const list = [names].flat().map((n) => (typeof n === "string" ? tok(n) : n.document ?? n));
  const on = [];
  for (const doc of list) {
    const actor = doc.actor;
    const old = actor.itemTypes.effect.filter((e) => e.name === data.name);
    if (old.length) await actor.deleteEmbeddedDocuments("Item", old.map((e) => e.id));
    const [made] = await actor.createEmbeddedDocuments("Item", [data]);
    // Read back: the effect has to be on the actor, and its duration says when PF2e will remove it.
    const there = made && actor.items.get(made.id);
    if (!there) throw new Error(`${data.name} did not stay on ${doc.name}`);
    on.push(`${doc.name} (${effectDuration(there)}${marks.length ? `, marking ${fromUuidSync(marks[0].uuid)?.name ?? "?"}` : ""})`);
  }
  return `${data.name} on ${on.join(", ")}`;
}

function effectDuration(effect) {
  const d = effect.system.duration ?? {};
  if (d.unit === "unlimited") return "unlimited";
  if (d.unit === "encounter") return "until the encounter ends";
  const left = effect.remainingDuration?.remaining;
  const at = { "turn-start": "the start of a turn", "turn-end": "the end of a turn", "round-end": "the end of the round" }[d.expiry];
  const base = `${d.value} ${d.unit}${at ? `, ends at ${at}` : ""}`;
  return Number.isFinite(left) && d.unit !== "rounds" ? `${base}; ${Math.round(left / 60)} min of game time left` : base;
}

// How many casts of this spell at this rank are left; null when it costs nothing or the sheet does not count it.
function castsLeft(actor, spell, rank) {
  const entry = actor.spellcasting?.get(spell.system.location?.value ?? "");
  if (!entry || spell.isCantrip) return null;
  if (spell.isFocusSpell) return actor.system.resources?.focus?.value ?? null;
  if (entry.isInnate) { const u = actor.items.get(spell.id)?.system.location?.uses; return u?.max ? u.value : null; }
  const slot = entry.system.slots?.[`slot${rank}`];
  if (!slot?.max) return null;
  return entry.isPrepared && !entry.isFlexible ? (slot.prepared ?? []).filter((p) => p.id === spell.id && !p.expended).length : slot.value;
}

// What a cast spent and what is left of it, for the cast's result line.
function slotLeft(actor, spell, rank, spent = true) {
  const entry = actor.spellcasting?.get(spell.system.location?.value ?? "");
  if (!entry) return null;
  if (spell.isCantrip) return "cantrip, nothing spent";
  const by = spent ? " spent by the cast" : "s";
  if (spell.isFocusSpell) { const f = actor.system.resources?.focus; return f ? `focus point${by}: ${f.value}/${f.max} left` : null; }
  if (entry.isInnate) { const u = actor.items.get(spell.id)?.system.location?.uses; return u?.max ? `innate use${by}: ${u.value}/${u.max} left` : null; }
  const slot = entry.system.slots?.[`slot${rank}`];
  if (!slot?.max) return null;
  const left = entry.isPrepared && !entry.isFlexible ? (slot.prepared ?? []).filter((p) => p.id && !p.expended).length : slot.value;
  return `${ORD(rank)}-rank slot${by}: ${left}/${slot.max} left`;
}

// The rank a prepared caster has a spell prepared at: the lowest rank with an unexpended copy, or the
// lowest rank it is prepared at when every copy is spent. null for other casters, or a spell not prepared.
function preparedRank(spell) {
  const entry = spell.spellcasting;
  if (!entry?.isPrepared || entry.isFlexible || spell.isCantrip) return null;
  const ranks = [];
  for (let r = 1; r <= 10; r++) {
    const copies = (entry.system.slots?.[`slot${r}`]?.prepared ?? []).filter((p) => p.id === spell.id);
    if (copies.length) ranks.push({ r, open: copies.some((p) => !p.expended) });
  }
  return (ranks.find((x) => x.open) ?? ranks[0])?.r ?? null;
}

// Casts a spell and resolves what its card leaves undone. The cast spends the slot, focus point or
// innate use itself (never spend it again), and the result says what is left; with nothing left the
// spell is not cast, nothing is announced, and a running turn stops there unended. Then, by the spell:
//   an attack spell: the spell attack against the one target, then damage on a hit (doubled on a
//     critical hit) through the damage window, as strike does;
//   a healing spell (Heal, Soothe): the healing roll, applied to each living target;
//   a save spell: each target's save, rolled from its token's actor for every target not the player's
//     (theirs are requested), with a basic save's damage applied by degree;
//   damage with no attack or save (Force Barrage): applied to each target.
// targets: token names; area: an area from the caster instead ({burst, at}, {cone, toward}, ...; see area()).
// variant: one of the spell's variants by action count or name ("2" for Heal's two-action version).
// effectTargets: given the matching "Spell Effect: <name>" from the compendium, when there is one.
async function cast(caster, spellName, { targets = [], area: areaSpec, effectTargets = [], rank, variant, prompt = "" } = {}) {
  const c = assertTurn(caster);
  const base = c.actor.items.find((i) => i.type === "spell" && i.name === spellName);
  if (!base) throw new StepSkip(`${c.name} has no spell "${spellName}"`);
  let spell = base;
  if (variant != null) {
    const want = String(variant).toLowerCase(), all = base.overlays.overrideVariants;
    spell = all.find((s) => String(s.system.time?.value) === want || `${s.system.time?.value} action${s.system.time?.value === "1" ? "" : "s"}` === want || s.name.toLowerCase().includes(want));
    if (!spell) throw new StepSkip(`${spellName} has no variant "${variant}" (has: ${all.map((s) => `${s.name}, ${s.system.time?.value} actions`).join("; ") || "none"})`);
  }
  const docs = areaSpec ? areaDocs({ from: c, ...areaSpec }) : [targets].flat().filter(Boolean).map((n) => (typeof n === "string" ? tok(n) : n));
  const names = docs.map((d) => d.name);
  const castRank = base.computeCastRank(rank ?? preparedRank(base) ?? base.rank);
  const nothingLeft = () => ({ caster: c.name, spell: spellName, message: null, slot: slotLeft(c.actor, base, castRank, false), cast: false, note: `not cast: no ${base.isFocusSpell ? "focus point" : "slot or use"} left for it at rank ${castRank}` });
  if (castsLeft(c.actor, base, castRank) === 0) return nothingLeft();
  const held = await announce(c, `begins casting ${spellName}${names.length ? ` at ${names.join(", ")}` : ""}.`, { prompt });
  if (held) return held;
  if (docs.length) canvas.tokens.setTargets(docs.map((d) => d.id));
  const spellMsg = nextMessage((m) => m.speaker?.token === c.id && m.flags?.pf2e?.origin?.type === "spell", 5000);
  await base.spellcasting.cast(spell, { rank: castRank });
  const msg = await spellMsg;
  const result = { caster: c.name, spell: spellName, message: msg?.id ?? null, slot: slotLeft(c.actor, base, castRank) };
  if (!msg) return nothingLeft();
  const live = spell.loadVariant({ castRank }) ?? spell;
  const click = new MouseEvent("click");
  const castAt = Date.now();
  // A Hold or a missing roll during the saves: the spell is cast and spent, so the turn resumes at the saves.
  const savesStopped = (rolls, targets, damage = {}) => ({
    ...result, stopped: rolls.stopped, ...(rolls.held ? { held: true, by: rolls.by } : {}),
    saveResult: { save: spellName, stopped: rolls.stopped, rolls: rolls.rolls, waitingOn: rolls.waitingOn },
    resumeWith: [
      { save: { on: targets, stat: def.statistic, dc, label: spellName, quiet: true, since: castAt, ...damage } },
      ...(effectTargets.length ? [{ effect: `Spell Effect: ${spellName}`, on: effectTargets }] : []),
    ],
  });
  const dmgMsg = () => nextMessage((m) => m.speaker?.token === c.id && m.flags?.pf2e?.context?.type === "damage-roll");
  // A variant overlay can carry no defense of its own (Harm's two-action overlay); the spell's save holds.
  const def = live.system.defense?.save ?? base.system.defense?.save;
  const dc = c.actor.spellcasting?.get(base.system.location?.value ?? "")?.statistic?.dc?.value;

  if (live.isAttack) {
    if (docs.length !== 1) return { ...result, note: "an attack spell takes one target; nothing rolled" };
    const t = docs[0];
    const hide = concealmentDC(t);
    const fc = hide ? await flat(hide.dc, `${t.name} is ${hide.why}`, ChatMessage.getSpeaker({ token: c })) : null;
    if (fc && !fc.success) return { ...result, target: t.name, outcome: "lost to flat check", flatCheck: fc };
    const attackMsg = nextMessage((m) => m.speaker?.token === c.id && m.flags?.pf2e?.context?.type?.endsWith("attack-roll"));
    await live.rollAttack(click);
    const am = await attackMsg;
    Object.assign(result, { target: t.name, total: am?.rolls[0]?.total, outcome: am?.flags.pf2e.context.outcome ?? "unknown", ...(fc ? { flatCheck: fc } : {}) });
    if (HIT.has(result.outcome)) {
      const crit = result.outcome === "criticalSuccess";
      const pending = dmgMsg();
      await live.rollDamage(click);
      const dm = await pending;
      if (!dm) return result;
      const base0 = dm.rolls[0];
      const roll = crit ? base0.constructor.fromData(base0.toJSON()).alter(2, 0) : base0;
      result.damage = roll.total;
      const held = await damageWindow(c, `${spellName} hits ${t.name} for ${result.damage} ${damageTypes(roll).join(" and ")} damage${crit ? " (critical hit, doubled)" : ""}.`, damagePrompt(t, roll, "", { attack: true }));
      if (held) {
        heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, messageId: dm.id, multiplier: crit ? 2 : 1, name: t.name }];
        return { ...result, ...held, damageHeld: true };
      }
      result.targetAfter = await applyRoll(t, roll);
      noteApplied(t, dm.id, crit ? 2 : 1);
    }
  } else if (Object.keys(live.system.damage ?? {}).length && docs.length) {
    const pending = dmgMsg();
    await live.rollDamage(click);
    const dm = await pending;
    if (!dm) return { ...result, note: "no damage or healing roll posted" };
    const roll = dm.rolls[0];
    roll.messageId = dm.id;
    const healing = roll.kinds?.has("healing");
    result.damage = roll.total;
    const heals = healing ? docs.filter((d) => healsTarget(live, roll, d)) : [];
    const hurt = docs.filter((d) => !heals.includes(d) && (!healing || roll.kinds.has("damage") || !!healingSide(live, roll)));
    if (heals.length) {
      result.healing = true;
      result.healed = [];
      for (const d of heals) {
        const blocked = await healingBlocked(d, live, ChatMessage.getSpeaker({ token: c }));
        if (blocked) (result.blocked ??= []).push(blocked);
        else result.healed.push(who(await heal(d, roll.total, live)));
      }
    }
    if (hurt.length && def?.statistic) {
      const rolls = await spellSaves(hurt, def.statistic, dc, spellName);
      if (rolls.stopped) return savesStopped(rolls, hurt, def.basic ? { roll, basic: true } : {});
      result.saveResult = await resolveSaves(c, { stat: def.statistic, dc, label: spellName, ...(def.basic ? { roll, basic: true } : {}) }, rolls, hurt);
      if (!def.basic) result.note = "not a basic save: its damage is applied by hand";
    } else if (hurt.length) {
      result.hit = [];
      for (const d of hurt) result.hit.push(who(await applyRoll(d, roll)));
    }
  } else if (def?.statistic && docs.length) {
    const rolls = await spellSaves(docs, def.statistic, dc, spellName);
    if (rolls.stopped) return savesStopped(rolls, docs);
    result.saveResult = await resolveSaves(c, { stat: def.statistic, dc, label: spellName }, rolls, docs);
  }
  if (effectTargets.length) {
    result.effect = await applyEffect(effectTargets, `Spell Effect: ${spellName}`).catch((e) => e.message);
  }
  return result;
}

// A spell's saves: the GM client rolls every target not the player's; the player's PCs get a request
// card and are waited for (up to 15 minutes; a running turn returns {running} meanwhile).
async function spellSaves(docs, stat, dc, label) {
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    const req = await requestRoll(pcs, stat, { dc, label });
    if (job && !job.done) job.waitingFor = `${pcs.join(", ")}: ${stat} save against ${label}`;
    const deadline = Date.now() + 900 * 1000;
    let w;
    do w = await waitForRoll(pcs, stat, { since: req.since, timeout: 40 });
    while (!w.done && !w.held && Date.now() < deadline);
    if (job && !job.done) job.waitingFor = null;
    if (!w.done) return { stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  return Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), stat, dc));
}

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
  const since = Date.now() - 500;
  const frightened = me.actor?.getCondition?.("frightened")?.value ?? 0;
  // Just after a new round starts, an advance can be undone by the round's own late updates; the
  // tracker is read back and advanced once more if it did not move.
  const from = `${game.combat.round}/${game.combat.turn}`;
  const moved = () => `${game.combat.round}/${game.combat.turn}` !== from;
  await game.combat.nextTurn();
  await sleep(400);
  if (!moved()) { await game.combat.nextTurn(); await sleep(400); }
  if (!moved()) throw new Error(`The combat tracker did not advance past ${me.name}`);
  sync();
  const ended = await upkeep(me, since, frightened);
  // Read before the unpause below, so a pause a trigger or door made is reported, not hidden.
  const alerts = takeAlerts();
  const waitingOnPlayer = isPlayers(game.combat.combatant.token);
  if (waitingOnPlayer) await unpause();
  const { board, order } = state();
  const out = { round: game.combat.round, turn: game.combat.combatant?.name, waitingOnPlayer, paused: game.paused, upkeep: ended, ...(alerts.length ? { alerts } : {}), order, board: boardLines(board) };
  if (waitingOnPlayer || isParty(game.combat.combatant.token)) out.resources = resources(game.combat.combatant.token)[0];
  if (look && waitingOnPlayer) out.sees = await perceiveLines();
  return out;
}

// Solo GM whispers since the last report (triggers that fired, doors that paused the game, held
// damage) and whether the game is paused, so a pause made mid-combat is seen. endTurn returns them.
let lastAlertAt = Date.now();
function takeAlerts() {
  const out = game.messages.contents
    .filter((m) => (m.timestamp ?? 0) > lastAlertAt && m.speaker?.alias === "Solo GM")
    .map((m) => m.content.replace(/<[^>]+>/g, "").trim());
  lastAlertAt = Date.now();
  if (game.paused) out.push("the game is paused");
  return out;
}

// End-of-turn upkeep that PF2e leaves to the GM: persistent damage applied, then its recovery flat
// check, and frightened down by 1. PF2e posts each persistent damage roll itself as the turn ends;
// that roll is the one applied, and one is rolled here when none arrives. Frightened is lowered only
// when nothing else (Workbench) already lowered it. Returns one line per thing done.
async function upkeep(tokenDoc, since, frightenedBefore = 0) {
  const actor = tokenDoc.actor;
  const lines = [];
  if (!actor || isDead(tokenDoc)) return lines;
  for (const cond of actor.itemTypes.condition.filter((c) => c.slug === "persistent-damage" && c.active)) {
    const rolled = (m) => m.flags?.pf2e?.origin?.uuid === cond.uuid && m.rolls?.length && (m.timestamp ?? 0) >= since;
    let msg = game.messages.contents.find(rolled) ?? (await nextMessage(rolled, 1500));
    if (!msg) {
      const posted = nextMessage(rolled, 5000);
      await cond.onEndTurn({ token: tokenDoc });
      msg = await posted;
    }
    if (!msg) { lines.push(`${cond.name}: no damage roll posted; resolve by hand`); continue; }
    await actor.applyDamage({ damage: msg.rolls[0], token: tokenDoc, item: cond });
    const check = nextMessage((m) => m.flags?.pf2e?.context?.type === "flat-check" && (m.speaker?.token === tokenDoc.id || m.speaker?.actor === actor.id), 5000);
    await cond.rollRecovery();
    const fc = await check;
    await sleep(500);
    const ends = !actor.items.has(cond.id);
    sync();
    lines.push(`${cond.name}: ${msg.rolls[0].total} damage -> ${who(summarize(tokenDoc))}; flat check DC ${cond.system.persistent?.dc ?? 15}: ${fc?.rolls[0]?.total ?? "?"}, ${ends ? "it ends" : "it continues"}`);
  }
  if (frightenedBefore) {
    await sleep(500);
    const now = actor.getCondition?.("frightened")?.value ?? 0;
    if (now === frightenedBefore) await actor.decreaseCondition("frightened");
    const after = actor.getCondition?.("frightened")?.value ?? 0;
    lines.push(`frightened ${frightenedBefore} -> ${after || "gone"}${now < frightenedBefore ? " (lowered by Workbench)" : ""}`);
  }
  return lines;
}

// Prolongs something on a token by `rounds` (default 1): Snagging Strike's off-guard on it (Familiar of
// Ongoing Misery), which then ends a turn later, or an effect by name or slug, whose duration grows.
async function prolong(name, what, { rounds = 1 } = {}) {
  const t = tok(name);
  const want = String(what).toLowerCase();
  if (want === "off-guard" || want === "snagging strike") {
    const list = game.combat?.getFlag(MODULE, "snagged") ?? [];
    const mine = list.filter((e) => e.target === t.uuid);
    if (mine.length) {
      await game.combat.setFlag(MODULE, "snagged", list.map((e) => (e.target === t.uuid ? { ...e, skip: (e.skip ?? 0) + rounds } : e)));
      return `${t.name}: Snagging Strike's off-guard lasts ${rounds} more round${rounds === 1 ? "" : "s"} (ends at the start of ${mine.map((e) => game.actors.get(e.by)?.name ?? "its PC").join(", ")}'s turn after next)`;
    }
  }
  const effect = t.actor.itemTypes.effect.find((e) => e.name.toLowerCase() === want || e.slug === want || e.name.toLowerCase() === `effect: ${want}`);
  if (!effect) throw new Error(`Nothing called "${what}" to prolong on ${t.name}${want === "off-guard" ? " (no Snagging Strike off-guard on it)" : ""}`);
  const d = effect.system.duration ?? {};
  const add = { rounds, turns: rounds, minutes: rounds / 10, hours: rounds / 600, days: rounds / 14400 }[d.unit];
  if (add == null || d.unit === "unlimited" || d.unit === "encounter") throw new Error(`${effect.name} lasts ${d.unit ?? "?"}; nothing to prolong`);
  await effect.update({ "system.duration.value": d.value + add });
  return `${effect.name} on ${t.name}: ${effectDuration(effect)}`;
}

// Snagging Strike declared in words rather than by posting the action card.
const snagArmed = new Set();
function snag(pc) {
  const actor = game.actors.getName(pc) ?? tok(pc).actor;
  snagArmed.add(actor.id);
  return `Snagging Strike armed for ${actor.name}'s next Strike`;
}

// One readable line per token. Script results come back through Claude in Chrome, which cuts off
// anything nested more than about three levels deep, so results that matter are flat strings.
function who(s) {
  const tags = [...s.conditions, ...s.effects.map((e) => e.replace(/^(Spell )?Effect: /, ""))];
  return `${s.name} ${s.hp ?? ""}${tags.length ? ` [${tags.join(", ")}]` : ""}`;
}

function boardLines(board) {
  return board.map((b) => `${who(b)}${b.pc ? (b.ai ? " (Claude's)" : " (player's)") : ""} at ${b.at.join(",")}${b.distanceFromCurrent != null ? `, ${b.distanceFromCurrent} ft` : ""}${b.defeated ? " DEFEATED" : ""}`);
}

// ---------------------------------------------------------------------------
// The player's rolls. Claude posts the request and waits in the same turn for the roll to land in chat,
// instead of ending its turn and waiting for them to say they rolled.
// A Claude in Chrome script call is cut off at 45 seconds, so every wait returns within `timeout`
// (default 40 s); a wait that comes back not done is simply called again.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SAVES = new Set(["fortitude", "reflex", "will"]);
const NOT_CHECKS = new Set(["damage-roll", "damage-taken", "spell-cast", "initiative"]);

function docsOf(names) {
  return [names].flat().map((n) => (typeof n === "string" ? tok(n) : n.document ?? n));
}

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

// Posts a clickable check request, one card per PC. Each card speaks for its PC and rolls for that
// PC (roller:self), so they need no token selected and none on the scene. With a DC the card shows
// success or failure; showDC "gm" keeps the number hidden from them (saves against creatures), "all"
// shows it (their own checks).
async function requestRoll(pcs, statistic, { dc, showDC = "gm", basic = false, traits = [], label = "" } = {}) {
  const docs = pcDocsOf(pcs);
  const params = [statistic, dc != null && `dc:${dc}`, dc != null && `showDC:${showDC}`, basic && "basic:true", traits.length && `traits:${traits.join(",")}`, "roller:self"].filter(Boolean).join("|");
  const since = Date.now() - 2000;
  const ids = [];
  for (const d of docs) {
    const msg = await ChatMessage.create({ speaker: { actor: d.actor.id, alias: "GM" }, content: `<p>${label ? `<strong>${label}</strong> — ` : ""}${d.name}: @Check[${params}]</p>` });
    ids.push(msg.id);
  }
  return { since, message: ids[0], messages: ids, pcs: docs.map((d) => d.name), statistic, dc: dc ?? null };
}

// The statistic a chat check was rolled with ("fortitude", "athletics", "perception").
function checkStatistic(msg) {
  const ctx = msg.flags?.pf2e?.context ?? {};
  const domains = ctx.domains ?? [];
  if (ctx.statistic) return ctx.statistic;
  if (ctx.type === "perception-check") return "perception";
  return domains.find((d) => SAVES.has(d)) ?? domains.find((d) => d.endsWith("-check") === false && d !== "all" && d !== "check" && !d.includes("-based")) ?? null;
}

function statMatches(found, wanted) {
  if (!wanted) return true;
  if (!found) return false;
  const w = wanted.toLowerCase();
  return found === w || found.startsWith(w) || w.startsWith(found);
}

// Per-target saves PF2e Toolbelt's Target Helper keeps on a spell or ability message.
function toolbeltSaves(msg) {
  const out = [];
  const walk = (o, depth) => {
    if (!o || typeof o !== "object" || depth > 6) return;
    if (o.saveVariants && typeof o.saveVariants === "object") {
      for (const v of Object.values(o.saveVariants))
        for (const [tokenId, s] of Object.entries(v?.saves ?? {}))
          out.push({ tokenId, statistic: s.statistic ?? v.statistic, total: s.value, outcome: s.success, d20: s.die ?? null, dc: v.dc });
      return;
    }
    for (const v of Object.values(o)) walk(v, depth + 1);
  };
  walk(msg.flags?.["pf2e-toolbelt"], 0);
  return out;
}

// Waits for each PC's roll of `statistic` (null for any check) made since `since`, from a request card,
// their sheet or HUD, or a Toolbelt save row (`message` limits Toolbelt rows to that spell's card).
// Rolls already in chat count, so calling again after a timeout picks up where it left off.
// A hero point reroll replaces the roll it rerolls (PF2e deletes the first card and posts a new
// one): a failed roll by a PC with hero points gets `rerollGrace` seconds for them to reroll it.
async function waitForRoll(pcs, statistic = null, { since = Date.now() - 60000, timeout = 40, message = null, rerollGrace = 5 } = {}) {
  const docs = pcDocsOf(pcs);
  const rolls = {};
  const consider = (msg) => {
    if ((msg.timestamp ?? 0) < since) return;
    const ctx = msg.flags?.pf2e?.context;
    if (ctx?.type && !NOT_CHECKS.has(ctx.type) && msg.rolls?.length) {
      const doc = docs.find((d) => (d.id && msg.speaker?.token === d.id) || msg.speaker?.actor === d.actor?.id);
      const stat = checkStatistic(msg);
      if (doc && (!rolls[doc.name] || ctx.isReroll) && statMatches(stat, statistic)) {
        const r = msg.rolls[0];
        rolls[doc.name] = { statistic: stat, total: r.total, d20: r.dice?.[0]?.total ?? null, outcome: ctx.outcome ?? null, dc: ctx.dc?.value ?? null, via: "chat", messageId: msg.id, ...(ctx.isReroll ? { reroll: true } : {}) };
      }
    }
    if (message && msg.id !== message) return;
    for (const s of toolbeltSaves(msg)) {
      const doc = docs.find((d) => d.id === s.tokenId);
      if (doc && !rolls[doc.name] && statMatches(s.statistic, statistic))
        rolls[doc.name] = { statistic: s.statistic, total: s.total, d20: s.d20, outcome: s.outcome, dc: s.dc, via: "toolbelt" };
    }
  };
  const report = (extra = {}) => {
    const waitingOn = docs.map((d) => d.name).filter((n) => !rolls[n]);
    return { done: waitingOn.length === 0, rolls, waitingOn, ...extra };
  };
  // Done once every PC has a roll and no failed roll is still inside its reroll grace.
  const rerollable = (name) => {
    const r = rolls[name], d = docs.find((x) => x.name === name);
    return r?.via === "chat" && !r.reroll && ["failure", "criticalFailure"].includes(r.outcome) && (d?.actor?.system?.resources?.heroPoints?.value ?? 0) > 0;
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
  const recent = game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since || toolbeltSaves(m).length);
  recent.forEach(consider);
  const onCreate = Hooks.on("createChatMessage", consider);
  const onUpdate = Hooks.on("updateChatMessage", (m) => { if (toolbeltSaves(m).length) consider(m); });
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
    return report({ timedOut: true });
  } finally {
    Hooks.off("createChatMessage", onCreate);
    Hooks.off("updateChatMessage", onUpdate);
    Hooks.off("deleteChatMessage", onDelete);
  }
}

// Waits for the player's PCs in the active combat to have initiative (rolled from their sheet, HUD
// or the tracker), up to `timeout` seconds (default 40); a wait that comes back done: false is called
// again, as with waitForRoll. Returns each of their PCs' initiative, who is still to roll, and the
// order so far; held if they press Hold!.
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
// A whole creature turn in one call. Steps run in order; each announces and waits out the
// reaction window as before, and a Hold stops the turn there. The turn ends itself and returns
// who is next and the board. It runs as a job in the GM tab: when it outlasts `budget` seconds
// (a save waiting on the player's roll, a long turn) the call returns {running: true} and
// SoloGM.resume() picks it up.
//
// Steps:
//   {move: [x, y], why, actions}
//   {strike: target, with: "Jaws", map, prompt, onHit: [riders], onCrit: [riders]}   map counts up by itself
//   {cast: "Spell", targets, effectTargets, rank, prompt, waitSaves: true}
//   {save: {pcs, stat, dc, basic, damage: "2d6[poison]", label, text, riders: {failure: [...], criticalFailure: [...]}}}
//   {effect: "Effect: X", on: names}     {condition: "frightened", on: names, value}
//   {say: "text"}                        any step may carry ifHit: true (runs only if the last Strike hit)
// Riders: "off-guard" (a condition slug), {condition, value}, {effect}, {persistent: "1d6 bleed"}.

let job = null;

async function applyRiders(targetNames, riders = []) {
  const done = [];
  for (const rider of [riders].flat().filter(Boolean)) {
    const r = typeof rider === "string" ? { condition: rider } : rider;
    if (r.condition) done.push(await condition(targetNames, r.condition, r.value));
    else if (r.effect) done.push(await applyEffect(targetNames, r.effect));
    else if (r.persistent) done.push(await persistent(targetNames, r.persistent));
  }
  return done;
}

async function rollDamage(formula, speakerDoc, flavor = "") {
  const DamageRoll = CONFIG.Dice.rolls.find((r) => r.name === "DamageRoll");
  const roll = await new DamageRoll(formula).evaluate();
  const message = await roll.toMessage({ speaker: ChatMessage.getSpeaker({ token: speakerDoc }), flavor });
  roll.messageId = message?.id ?? null;
  return roll;
}

const BASIC = { criticalSuccess: 0, success: 0.5, failure: 1, criticalFailure: 2 };
const DEGREES = ["criticalFailure", "failure", "success", "criticalSuccess"];
const DEGREE_LABELS = { criticalSuccess: "Critical Success", success: "Success", failure: "Failure", criticalFailure: "Critical Failure" };

// The sentence a spell's description gives for one degree of success ("Failure The target is frightened 1."),
// as plain text, or "" when the description has no such entry.
function degreeText(item, degree) {
  const html = item.system.description?.value ?? "";
  const m = html.match(new RegExp(`<strong>\\s*${DEGREE_LABELS[degree]}\\s*</strong>([\\s\\S]*?)(?=<strong>\\s*(?:Critical )?(?:Success|Failure)\\s*</strong>|</p>|<hr|$)`));
  return m ? plainText(m[1]).replace(/\.$/, "") : "";
}

// Description HTML as plain text: enricher links reduced to their labels, tags dropped.
function plainText(html) {
  return html.replace(/@\w+\[[^\]]*\]\{([^}]*)\}/g, "$1").replace(/@\w+\[([^\]|]*)[^\]]*\]/g, (_, s) => s.split(".").pop()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

// Saves the GM rolls: creatures and Claude's PCs, each from its token's own actor, so the token's
// conditions (sickened, frightened) count. secret whispers them (traits: ["secret"]; PF2e ignores rollMode).
async function rollSaves(docs, stat, dc, { secret = false } = {}) {
  const out = {};
  for (const d of docs) {
    const s = d.actor?.saves?.[stat];
    if (!s) { out[d.name] = { total: null, outcome: null, error: `no ${stat} save` }; continue; }
    const r = await s.roll({ dc: { value: dc }, skipDialog: true, ...(secret ? { traits: ["secret"] } : {}) });
    out[d.name] = { total: r?.total ?? null, d20: r?.dice?.[0]?.total ?? null, outcome: DEGREES[r?.degreeOfSuccess] ?? null };
  }
  return out;
}

// PC saves already resolved, kept so a hero point reroll that lands afterward can be re-resolved.
let resolvedSaves = [];

function undoRiders(doc, riders = []) {
  return Promise.all([riders].flat().filter(Boolean).map(async (rider) => {
    const r = typeof rider === "string" ? { condition: rider } : rider;
    if (r.condition) { if (doc.actor.hasCondition?.(r.condition)) await condition(doc, r.condition, null); return `${r.condition} removed`; }
    if (r.effect) { await doc.actor.itemTypes.effect.find((e) => e.name === r.effect)?.delete(); return `${r.effect} removed`; }
    if (r.persistent) {
      const type = typeof r.persistent === "string" ? r.persistent.trim().split(/\s+/)[1] : r.persistent.type;
      await doc.actor.itemTypes.condition.find((c) => c.slug === "persistent-damage" && c.system.persistent?.damageType === type)?.delete();
      return `persistent ${type} removed`;
    }
    return null;
  }));
}

// A hero point reroll of a PC's save the helpers already resolved: the old degree's riders and damage come
// off, the new degree's go on, a card tells the table, and a whisper puts it in Claude's next alerts.
async function rerollSave(msg) {
  const ctx = msg.flags.pf2e.context;
  const e = resolvedSaves.findLast((x) => x.actorId === msg.speaker?.actor && statMatches(checkStatistic(msg), x.stat));
  if (!e) return;
  resolvedSaves = resolvedSaves.filter((x) => x !== e);
  const t = game.scenes.get(e.sceneId)?.tokens.get(e.tokenId);
  if (!t || !ctx.outcome || ctx.outcome === e.outcome) return;
  const done = (await undoRiders(t, e.s.riders?.[e.outcome])).filter(Boolean);
  if (e.s.riders?.[ctx.outcome]) done.push(...(await applyRiders(t, e.s.riders[ctx.outcome])));
  if (e.roll && !e.held) {
    const mult = e.s.basic ? (BASIC[ctx.outcome] ?? 0) : (e.s.multipliers?.[ctx.outcome] ?? 1);
    if (mult !== e.mult) {
      if (e.mult > 0) { await undoDamage(t.name); heldDamage = heldDamage.filter((h) => h.tokenId !== t.id); }
      if (mult > 0) await t.actor.applyDamage({ damage: mult === 1 ? e.roll : e.roll.alter(mult, 0), token: t });
      done.push(`damage x${mult} instead of x${e.mult}`);
    }
  }
  sync();
  const line = `${t.name}'s hero point reroll against ${e.label} came to ${msg.rolls[0]?.total}: ${DEGREE_LABELS[ctx.outcome]} instead of ${DEGREE_LABELS[e.outcome]}.`;
  await narrate({ rules: `${line}${done.length ? ` ${done.join("; ")}.` : ""}`, title: "Hero point reroll" });
  await gmWhisper(`<b>Reroll</b>: ${line} ${done.join("; ")}. Now ${who(summarize(t))}.`);
}

// Damage and riders by each target's degree of success. rolls: {name: {total, outcome}}; docs: the targets.
// s: {stat, dc, label, damage (formula) or roll (a rolled DamageRoll), basic, multipliers, riders, onDamage}.
async function resolveSaves(source, s, rolls, docs) {
  const byName = new Map(docs.map((d) => [d.name, d]));
  const result = { save: s.label ?? s.stat, dc: s.dc, outcomes: {} };
  const roll = s.roll ?? (s.damage ? await rollDamage(s.damage, source, s.label ?? "") : null);
  if (roll) result.damage = roll.total;
  const mults = Object.fromEntries(Object.entries(rolls).map(([n, r]) => [n, s.basic ? (BASIC[r.outcome] ?? 0) : (s.multipliers?.[r.outcome] ?? 1)]));
  // The damage reaction window: riders still apply, the damage waits for applyHeld().
  let dmgHeld = null;
  if (roll && s.onDamage && source && Object.values(mults).some((m) => m > 0)) {
    dmgHeld = await damageWindow(source, `${s.label ?? "The effect"} deals ${roll.total} ${damageTypes(roll).join(" and ")} damage.`, s.onDamage, s.declared);
    if (dmgHeld) heldDamage = Object.entries(mults).map(([n, m]) => ({ tokenId: byName.get(n).id, sceneId: byName.get(n).parent.id, messageId: roll.messageId, multiplier: m, name: n }));
  }
  for (const [name, r] of Object.entries(rolls)) {
    const out = (result.outcomes[name] = { total: r.total, outcome: r.outcome ?? r.error });
    const t = byName.get(name);
    if (roll && r.outcome) {
      const mult = mults[name];
      if (mult > 0 && !dmgHeld) {
        await t.actor.applyDamage({ damage: mult === 1 ? roll : roll.alter(mult, 0), token: t });
        if (roll.messageId) noteApplied(t, roll.messageId, mult);
        sync();
      }
      out.multiplier = mult;
    }
    const riders = s.riders?.[r.outcome];
    if (riders) out.riders = await applyRiders(t, riders);
    if (isPlayers(t) && r.outcome) resolvedSaves = [...resolvedSaves.filter((e) => Date.now() - e.at < 900000 && e.tokenId !== t.id), { at: Date.now(), actorId: t.actor.id, tokenId: t.id, sceneId: t.parent.id, stat: s.stat, label: s.label ?? s.stat, s, outcome: r.outcome, roll, mult: out.multiplier ?? 0, held: !!dmgHeld }];
    out.after = summarize(t);
  }
  return dmgHeld ? { ...result, ...dmgHeld, damageHeld: true } : result;
}

// Targets of a save: a list of names, or an area ({cone, burst, emanation, line}; see area()).
function saveTargets(spec, from) {
  if (spec && !Array.isArray(spec) && typeof spec === "object" && AREA_SHAPES.some((k) => k in spec)) return areaDocs({ from, ...spec });
  return docsOf(spec ?? []);
}

async function saveStep(j, creature, s) {
  const docs = saveTargets(s.area ?? s.on ?? s.pcs ?? s.pc, creature);
  const names = docs.map((d) => d.name);
  const held = s.quiet ? null : await announce(creature, s.text ?? `${s.label ?? "uses an ability"}: ${names.join(", ") || "nobody"}, ${s.stat} save.`);
  if (held) return held;
  if (!docs.length) return { save: s.label ?? s.stat, dc: s.dc, outcomes: {}, note: "nobody in the area" };
  // The player rolls their own PCs' saves; the GM client rolls everyone else's, creatures included.
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    // A roll already in chat since the turn's last saves is used, and only the rest are asked for.
    // A quiet step picks up saves already requested, so their cards are still in chat.
    const since = s.since ?? j.rollsFrom ?? Date.now();
    const seen = await waitForRoll(pcs, s.stat, { since, timeout: 0 });
    if (seen.waitingOn.length && !s.quiet) await requestRoll(seen.waitingOn, s.stat, { dc: s.dc, basic: s.basic, label: s.label ?? creature.name });
    j.waitingFor = `${pcs.join(", ")}: ${s.stat} save`;
    const deadline = Date.now() + (s.timeout ?? 900) * 1000;
    let w;
    do w = await waitForRoll(pcs, s.stat, { since, timeout: 40 });
    while (!w.done && !w.held && Date.now() < deadline);
    j.waitingFor = null;
    if (!w.done) return { save: s.label ?? s.stat, stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), s.stat, s.dc, { secret: s.secret }));
  return resolveSaves(creature, s, rolls, docs);
}

// Saves outside a creature's turn, rolled by the GM client from each token's own actor: the player's
// save spell against creatures (Evil Eye, Enfeeble), a hazard, a curse. Targets are names or an area.
// The player's own PCs are left out (their saves go through requestRoll). Returns one readable line.
async function save(targets, stat, dc, { basic = false, damage, multipliers, riders, label, secret = false, from } = {}) {
  sync();
  const source = from ? tok(from) : null;
  const docs = saveTargets(targets, source);
  const theirs = docs.filter(isPlayers);
  if (theirs.length) throw new Error(`${theirs.map((d) => d.name).join(", ")}: the player rolls their own saves (requestRoll)`);
  const rolls = await rollSaves(docs, stat, dc, { secret });
  return stepLine(await resolveSaves(source, { stat, dc, basic, damage, multipliers, riders, label }, rolls, docs));
}

// ---------------------------------------------------------------------------
// Areas: which tokens a burst, emanation, cone or line covers, measured on the grid by PF2e's count
// (diagonals 5/10). A token is in the area when any square of its space is.
//   {burst: 20, at: [x, y]}          a grid intersection (or a token name: the corner nearest its center)
//   {emanation: 10, from}            from a creature's space
//   {cone: 15, from, toward}         from the corner of the creature's space nearest the aim point
//   {line: 30, from, toward}         5 feet wide, from the edge of the creature's space
// toward: a token name or a square [x, y]. self: true keeps the source in the area. Dead tokens are left out.

const AREA_SHAPES = ["burst", "emanation", "cone", "line"];

// Distance from a grid intersection to a square, counted the way a burst's template is.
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
  if (shape === "burst") {
    let o = spec.at;
    if (!Array.isArray(o)) { const c = aimPoint(o ?? src); o = [Math.round(c.x), Math.round(c.y)]; }
    test = (x, y) => feetFromPoint(o[0], o[1], x, y) <= feet;
    box = [o[0] - n, o[1] - n, o[0] + n, o[1] + n];
  } else {
    if (!fp) throw new Error(`A ${shape} needs from`);
    box = [fp.x - n, fp.y - n, fp.x + fp.w + n, fp.y + fp.h + n];
    if (shape === "emanation") test = (x, y) => footprintDistance(fp, { x, y, w: 1, h: 1 }) <= feet;
    else {
      if (spec.toward == null) throw new Error(`A ${shape} needs toward`);
      const p = aimPoint(spec.toward);
      if (shape === "cone") {
        // The grid intersection on the edge of the creature's space nearest the aim point.
        let o = null;
        for (let x = fp.x; x <= fp.x + fp.w; x++)
          for (let y = fp.y; y <= fp.y + fp.h; y++) {
            if (x > fp.x && x < fp.x + fp.w && y > fp.y && y < fp.y + fp.h) continue;
            const d = Math.hypot(p.x - x, p.y - y);
            if (!o || d < o.d - 1e-9) o = { x, y, d };
          }
        const dir = { x: (p.x - o.x) / o.d, y: (p.y - o.y) / o.d };
        test = (x, y) => {
          if (inFp(x, y)) return false;
          const vx = x + 0.5 - o.x, vy = y + 0.5 - o.y, len = Math.hypot(vx, vy);
          return (vx * dir.x + vy * dir.y) / len >= Math.SQRT1_2 - 1e-9 && feetFromPoint(o.x, o.y, x, y) <= feet;
        };
      } else {
        const o = { x: Math.min(Math.max(p.x, fp.x), fp.x + fp.w), y: Math.min(Math.max(p.y, fp.y), fp.y + fp.h) };
        const len = Math.hypot(p.x - o.x, p.y - o.y) || 1, dir = { x: (p.x - o.x) / len, y: (p.y - o.y) / len };
        test = (x, y) => {
          if (inFp(x, y)) return false;
          const vx = x + 0.5 - o.x, vy = y + 0.5 - o.y, along = vx * dir.x + vy * dir.y;
          return along > 0 && along * 5 <= feet && Math.abs(vx * dir.y - vy * dir.x) <= 0.5;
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

// A step as written, for skipped and failed lines.
function stepName(s) {
  if (s.move) return `move to ${s.move.join(",")}${s.actions ? ` (${s.actions} actions)` : ""}`;
  if (s.approach) return `approach ${s.approach}`;
  if (s.strike) return `strike ${s.with ?? "?"} at ${s.strike}`;
  if (s.cast) return `cast ${s.cast}${s.targets?.length ? ` at ${s.targets.join(", ")}` : ""}`;
  if (s.save) return `save ${s.save.label ?? s.save.stat ?? ""}`.trim();
  if (s.effect) return `effect ${s.effect}`;
  if (s.condition) return `condition ${s.condition}`;
  if (s.say) return "say";
  return JSON.stringify(s);
}

function stepLine(r) {
  if (!r) return "";
  if (r.damageHeld) return `${stepLine({ ...r, held: false, damageHeld: false })} -- HELD by ${r.by} before the damage landed; SoloGM.applyHeld() or continueTurn({apply}) once the reaction is resolved`;
  if (r.hitHeld) return `${stepLine({ ...r, held: false, hitHeld: false })} -- HELD by ${r.by} after the hit, before damage; apply the reaction's effect, then continueTurn() rechecks the hit against the target's AC as it is then`;
  if (r.held && !r.spell) return `HELD by ${r.by} before: ${r.before}`;
  if (r.skipped) return `SKIPPED ${stepName(r.skipped)}: ${r.why}`;
  if (r.failed) return `FAILED ${stepName(r.failed)}: ${r.why}; turn stopped, not ended`;
  if (r.moveActions != null) return `${r.feet ? `moved to ${r.at.join(",")} (${r.feet} ft)` : `stayed at ${r.at.join(",")}`}${r.target ? `; ${r.target} ${r.feetToTarget} ft away, ${r.inReach ? "in reach" : "NOT in reach"}` : ""}${r.note ? ` (${r.note})` : ""}`;
  if (r.strike) {
    let s = `${r.strike} at ${r.target} (MAP ${r.map}): ${r.outcome}${r.total != null ? ` ${r.total}` : ""}`;
    if (r.recheck) s += ` (rechecked ${r.recheck})`;
    if (r.flatCheck) s += ` (flat DC ${r.flatCheck.dc}: ${r.flatCheck.total})`;
    if (r.damage != null) s += `, ${r.damage} damage`;
    for (const x of [...(r.riders ?? []), ...(r.critRiders ?? [])]) s += `; ${x}`;
    if (r.targetAfter) s += ` -> ${who(r.targetAfter)}`;
    return s;
  }
  if (r.spell) {
    let s = `cast ${r.spell}`;
    if (r.cast === false) return `${s}: ${r.note}${r.slot ? `; ${r.slot}` : ""}`;
    if (r.outcome) s += ` at ${r.target}: ${r.outcome}${r.total != null ? ` ${r.total}` : ""}`;
    if (r.flatCheck) s += ` (flat DC ${r.flatCheck.dc}: ${r.flatCheck.total})`;
    if (r.damage != null) s += `, ${r.damage} ${r.healing ? "healing" : "damage"}`;
    if (r.targetAfter) s += ` -> ${who(r.targetAfter)}`;
    if (r.healed?.length) s += `; healed: ${r.healed.join(", ")}`;
    if (r.blocked) s += `; ${r.blocked.join("; ")}`;
    if (r.hit) s += `; applied: ${r.hit.join(", ")}`;
    if (r.saveResult) s += `; ${stepLine(r.saveResult)}`;
    if (r.resumeWith) s += `; ${r.by ? `HELD by ${r.by}, ` : ""}continueTurn picks up at the saves, the spell is not cast again`;
    if (r.saves) s += `; saves: ${Object.entries(r.saves).map(([n, x]) => `${n} ${x.outcome} ${x.total}`).join(", ")}`;
    if (r.effect) s += `; ${r.effect}`;
    if (r.note) s += ` (${r.note})`;
    if (r.slot) s += `; ${r.slot}`;
    return s;
  }

  if (r.save) {
    if (r.note) return `${r.save}: ${r.note}`;
    if (r.stopped) return `${r.save}: stopped (${r.stopped}); rolled: ${Object.keys(r.rolls ?? {}).join(", ") || "none"}; waiting on ${(r.waitingOn ?? []).join(", ")}`;
    return `${r.save} DC ${r.dc}${r.damage != null ? `, ${r.damage} damage rolled` : ""}: ` +
      Object.entries(r.outcomes).map(([n, o]) => `${n} ${o.outcome} ${o.total}${o.multiplier != null ? ` x${o.multiplier}` : ""}${(o.riders ?? []).map((x) => `; ${x}`).join("")} -> ${who(o.after)}`).join(" | ");
  }
  if (r.effect) return r.effect;
  if (r.condition) return r.condition;
  if (r.said) return `said: ${r.said}`;
  return JSON.stringify(r);
}

function turnReport(name, j, extra) {
  const out = { creature: name, lines: j.log.map(stepLine), ...extra };
  if (extra.error && !j.log.at(-1)?.failed) out.lines.push(`ERROR: ${extra.error}; turn stopped, not ended`);
  if (extra.next) {
    const n = extra.next;
    for (const u of n.upkeep ?? []) out.lines.push(`end of turn: ${u}`);
    for (const a of n.alerts ?? []) out.lines.push(`ALERT: ${a}`);
    out.next = `Round ${n.round}, ${n.turn}${n.waitingOnPlayer ? " (player's turn, game unpaused)" : ""}`;
    out.order = n.order;
    out.board = n.board;
    if (n.sees) out.sees = n.sees;
    if (n.resources) out.resources = n.resources;
  }
  return out;
}

const REPLAN = "turn not ended: choose another action with SoloGM.continueTurn({steps}), or continueTurn() for the steps that were left, or SoloGM.endTurn";

async function runTurn(j, name, steps, { end = true, perceive: look = true, attacks = 0, lastHit = null } = {}) {
  const me = assertTurn(name);
  j.rollsFrom = Date.now();
  for (const [i, step] of steps.entries()) {
    if (step.ifHit && !lastHit) { j.log.push({ skipped: step, why: "last Strike missed" }); continue; }
    let r;
    try {
    if (step.move) r = await move(name, step.move[0], step.move[1], step.why ?? "", { actions: step.actions ?? 1, share: step.share });
    else if (step.approach) {
      // The reach that counts is the Strike's that follows at the same target, unless the step names one.
      const next = steps.slice(i + 1).find((s) => s.strike === step.approach);
      r = await approach(name, step.approach, { actions: step.actions ?? 1, reach: step.reach, with: step.with ?? next?.with, why: step.why, share: step.share });
    }
    else if (step.strike) {
      r = await strike(name, step.strike, step.with, step.map ?? Math.min(attacks, 2), { prompt: step.prompt, onDamage: step.onDamage, hitPrompt: step.hitPrompt, declared: step.declared, acBonus: step.acBonus, reaction: step.reaction, downed: step.downed });
      if (!r.held || r.damageHeld || r.hitHeld) {
        attacks++;
        lastHit = HIT.has(r.outcome);
        if (lastHit && step.onHit) r.riders = await applyRiders(step.strike, step.onHit);
        if (r.outcome === "criticalSuccess" && step.onCrit) r.critRiders = await applyRiders(step.strike, step.onCrit);
        if (r.riders || r.critRiders) r.targetAfter = summarize(tok(step.strike));
      }
    } else if (step.cast) {
      r = await cast(name, step.cast, { targets: step.targets ?? [], area: step.area, effectTargets: step.effectTargets ?? [], rank: step.rank, variant: step.variant, prompt: step.prompt });
      if (!r.held && step.waitSaves && step.targets?.length) {
        j.waitingFor = `${step.targets.join(", ")}: saves against ${step.cast}`;
        const deadline = Date.now() + 900 * 1000;
        let w;
        do w = await waitForRoll(step.targets, null, { since: Date.now() - 5000, timeout: 40, message: r.message });
        while (!w.done && !w.held && Date.now() < deadline);
        j.waitingFor = null;
        r.saves = w.rolls;
      }
    } else if (step.save) r = await saveStep(j, me, step.save);
    else if (step.effect) r = { effect: await applyEffect(step.on, step.effect) };
    else if (step.condition) r = { condition: await condition(step.on, step.condition, step.value) };
    else if (step.say) { await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: me }), content: `<p>${step.say}</p>` }); r = { said: step.say }; }
    else throw new Error(`Unknown step ${JSON.stringify(step)}`);
    } catch (e) {
      // A step that cannot run as written (no such Strike or spell, out of reach, a move beyond its
      // actions) is skipped with a line saying why, and the turn goes on. Anything else stops the turn
      // unended, with a line, and the rest of the steps wait for continueTurn.
      if (e instanceof StepSkip) {
        j.log.push({ skipped: step, why: e.message });
        if (step.strike) lastHit = false;
        if (e.replan || step.cast) {
          j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, attacks, lastHit };
          return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
        }
        continue;
      }
      j.log.push({ failed: step, why: e.message });
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, attacks, lastHit };
      return turnReport(name, j, { stopped: "error", error: e.message, turnEnded: false, then: "fix the cause, then SoloGM.continueTurn({steps}) or end the turn" });
    }
    j.log.push(r);
    if (step.save || r?.saveResult || r?.saves) j.rollsFrom = Date.now();
    if (r?.cast === false) {
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, attacks, lastHit };
      return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
    }
    if (r?.held || r?.stopped) {
      // A Hold before an action leaves that action to run on continueTurn; one at the damage window
      // comes after the action, so the turn continues from the next step.
      const rest = r.resumeWith ? [...r.resumeWith, ...steps.slice(i + 1)] : steps.slice(r.damageHeld || r.hitHeld ? i + 1 : i);
      j.cont = { name, steps: rest, end, perceive: look, attacks, lastHit };
      return turnReport(name, j, { stopped: r.held ? "held" : r.stopped, turnEnded: false, ...(r.damageHeld ? { damageHeld: heldDamage.map((h) => `${h.name} x${h.multiplier}`) } : {}), then: "resolve the reaction, then SoloGM.continueTurn({apply})" });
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
  return { running: true, creature: job.name, lines: job.log.map(stepLine), waitingFor: job.waitingFor, then: "call SoloGM.resume()" };
}

// The last creature turn's raw step results, for detail the readable lines leave out.
function lastTurn() {
  return job ? { creature: job.name, done: job.done, log: job.log } : null;
}

// attacks: Strikes the creature already made this turn (for the multiple attack penalty), when a turn
// is picked up partway, as after a rewind.
async function turn(name, steps, { end = true, budget = 40, perceive: look = true, attacks = 0, lastHit = null, log = [] } = {}) {
  if (job && !job.done) throw new Error(`${job.name}'s turn is still running; call SoloGM.resume()`);
  const j = { name, log: [...log], done: false, waitingFor: null, cont: null };
  j.promise = runTurn(j, name, steps, { end, perceive: look, attacks, lastHit })
    .then((r) => { j.result = r; })
    .catch((e) => { j.result = turnReport(name, j, { error: e.message, turnEnded: false }); })
    .finally(() => { j.done = true; });
  job = j;
  return resume(budget);
}

// Picks up a held turn once the reaction is resolved: applies held damage (`apply`: true, or
// applyHeld options such as {shieldBlock: ["Bram"]}), clears the Hold, and runs the rest of the
// turn with its multiple attack penalty count. `steps` replaces the remaining steps when the
// reaction changed the creature's plan. A Strike held after its hit (hitPrompt) is rechecked first,
// against the target's AC as it is now plus `acBonus` (a one-off bonus from the reaction that no
// effect carries, such as +1 circumstance AC), and its damage rolled and applied if it still hits.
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
      return turnReport(c.name, { log }, { stopped: "held", turnEnded: false, damageHeld: heldDamage.map((h) => `${h.name} x${h.multiplier}`), then: "resolve the reaction, then SoloGM.continueTurn({apply})" });
    }
  }
  return turn(c.name, steps ?? c.steps, { end: c.end, perceive: c.perceive, attacks: c.attacks, lastHit, budget, log });
}

// ---------------------------------------------------------------------------
// Named helpers for what was hand-written JavaScript at the table.

// Sets a condition on tokens; value null or 0 removes it, a number sets it, no value adds it.
// rewind: taking dying off because the drop is being undone, not recovered from. Workbench raises wounded
// whenever dying comes off, so wounded is put back to what it was.
async function condition(names, slug, value, { rewind = false } = {}) {
  for (const doc of docsOf(names)) {
    if (value === null || value === 0) {
      const wounded = doc.actor.getCondition?.("wounded")?.value ?? 0;
      await doc.actor.decreaseCondition(slug, { forceRemove: true });
      if (rewind && slug === "dying") {
        await sleep(1000);
        const now = doc.actor.getCondition?.("wounded");
        if (now && !wounded) await doc.actor.decreaseCondition("wounded", { forceRemove: true });
        else if (now && now.value !== wounded) await now.update({ "system.value.value": wounded });
      }
    } else if (typeof value === "number") {
      const has = doc.actor.getCondition?.(slug);
      if (has) await has.update({ "system.value.value": value });
      else await doc.actor.increaseCondition(slug, { value });
    } else await doc.actor.increaseCondition(slug);
  }
  return `${slug}${typeof value === "number" && value ? ` ${value}` : value === null || value === 0 ? " removed" : ""} on ${docsOf(names).map((d) => d.name).join(", ")}`;
}

// A short-lived barrier such as Interposing Earth: a wall on the border between two adjacent squares
// [x, y] that blocks movement (and so `reach`, `move` and player drags) but not sight. It is removed when
// its rounds run out, at the point in initiative where it was raised, or when barrierHit takes its
// Hit Points to 0. barrier(label, null) removes it.
async function barrier(label, a, b, { rounds = 3, hp = 5, hardness = 2, ac = 5 } = {}) {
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
  const NONE = CONST.WALL_SENSE_TYPES.NONE;
  await s.createEmbeddedDocuments("Wall", [{ c, move: CONST.WALL_MOVEMENT_TYPES.NORMAL, sight: NONE, light: NONE, sound: NONE,
    flags: { [MODULE]: { barrier: { label, hp, hardness, ac, until } } } }]);
  return `${label} raised between [${a}] and [${b}]: AC ${ac}, Hardness ${hardness}, ${hp} HP${until ? `, until round ${until.round} at ${combat.turns[until.turn]?.name}'s turn` : `, ${rounds} rounds (no combat running: remove it by hand)`}`;
}

// Damage to a barrier: Hardness comes off first; at 0 Hit Points the wall is removed.
async function barrierHit(label, damage) {
  const w = scene().walls.find((x) => x.getFlag(MODULE, "barrier")?.label === label);
  if (!w) return `no barrier "${label}"`;
  const f = w.getFlag(MODULE, "barrier");
  const hp = Math.max(0, f.hp - Math.max(0, damage - f.hardness));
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
    await gmWhisper(`<b>${labels.join(", ")}</b> crumbled away: its rounds ran out.`);
  }
}

// Demoralize immunity: whatever the result, the target is immune to that creature's Demoralize for 10
// minutes. The effect matches Workbench's "Demoralize Immunity CD" macro (slug demoralize-immunity,
// flags.demoralize.source), so it shows on the token the same way whichever route made it.
function demoralizeImmune(targetActor, sourceActor) {
  return targetActor.itemTypes.effect.some((e) => e.slug === "demoralize-immunity" && e.flags?.demoralize?.source === sourceActor.id);
}

async function addDemoralizeImmunity(targetActor, sourceActor) {
  if (demoralizeImmune(targetActor, sourceActor)) return false;
  await targetActor.createEmbeddedDocuments("Item", [{
    type: "effect", name: `Demoralize Immunity from ${sourceActor.name}`, img: "systems/pf2e/icons/spells/blind-ambition.webp",
    system: { slug: "demoralize-immunity", tokenIcon: { show: true }, duration: { value: 10, unit: "minutes", sustained: false, expiry: "turn-end" }, rules: [] },
    flags: { demoralize: { source: sourceActor.id } },
  }]);
  return true;
}

// A Demoralize resolved by the GM: frightened `value` (1 on a success, 2 on a critical success, 0 on a
// failure) and the 10-minute immunity on each target, for a creature's Demoralize or a group
// Intimidation ruled as Demoralize. A target already immune to `by` gets neither, and the line says so.
async function demoralize(by, targets, { value = 1 } = {}) {
  const source = actorNamed(by);
  const out = [];
  for (const doc of docsOf(targets)) {
    const a = doc.actor;
    if (demoralizeImmune(a, source)) { out.push(`${doc.name}: immune to ${source.name}'s Demoralize, no effect`); continue; }
    if (value) {
      const had = a.getCondition?.("frightened")?.value ?? 0;
      if (value > had) await condition(doc, "frightened", value);
    }
    await addDemoralizeImmunity(a, source);
    out.push(`${doc.name}: ${value ? `frightened ${Math.max(value, 0)}` : "not frightened"}, immune to ${source.name}'s Demoralize for 10 minutes`);
  }
  return out;
}

// Persistent damage: "1d6 bleed" or {formula, type, dc, healingBlock: {dc, label}}. dc is its recovery
// flat check; healingBlock makes healing magic win a counteract check first (healingBlocked).
async function persistent(names, spec) {
  const [formula, damageType] = typeof spec === "string" ? spec.trim().split(/\s+/) : [spec.formula, spec.type];
  const dc = spec.dc ?? 15;
  const most = (f) => new Roll(f).evaluateSync({ maximize: true, strict: false }).total;
  for (const doc of docsOf(names)) {
    // Persistent damage of one type doesn't stack: the one on the creature (PF2e may have added it from the
    // Strike's damage) takes the higher formula and this recovery DC.
    const on = doc.actor.itemTypes.condition.find((x) => x.slug === "persistent-damage" && x.system.persistent?.damageType === damageType);
    if (on) {
      await on.update({ "system.persistent.dc": spec.dc ?? on.system.persistent.dc, ...(most(formula) > most(on.system.persistent.formula) ? { "system.persistent.formula": formula } : {}), ...(spec.healingBlock ? { [`flags.${MODULE}.healingBlock`]: spec.healingBlock } : {}) });
      continue;
    }
    const c = game.pf2e.ConditionManager.getCondition("persistent-damage").toObject();
    c.system.persistent = { formula, damageType, dc };
    if (spec.healingBlock) c.flags = { ...c.flags, [MODULE]: { healingBlock: spec.healingBlock } };
    await doc.actor.createEmbeddedDocuments("Item", [c]);
  }
  return `persistent ${formula} ${damageType}${dc !== 15 ? ` (recovery DC ${dc})` : ""} on ${docsOf(names).map((d) => d.name).join(", ")}`;
}

// The in-game clock as players see it.
function clock() {
  const wc = game.pf2e?.worldClock;
  const c = game.time.components;
  return { text: wc ? `${wc.dateAsString}, ${wc.timeAsString.replace(/:\d\d (?=[AP]M)/, " ")}` : null, hour: c.hour, minute: c.minute, worldTime: game.time.worldTime };
}

async function advance(minutes) {
  await game.time.advance(minutes * 60);
  return clock();
}

async function post(html, { whisper = false, as = "GM" } = {}) {
  const speaker = as === "GM" ? { alias: "GM" } : ChatMessage.getSpeaker({ token: tok(as) });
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
  rules: "border-left:3px solid #4a7bb7;padding-left:6px;",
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
    else if (p.gm) { kind = "gm"; speaker = { alias: "GM" }; text = p.gm; }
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

// A marker both sides can see for an area that stays in play after its targeting template is gone (a
// sustained spell's square): a filled square of `feet` with its corner at [x, y]. The same label moves it,
// at null removes it, and ending the encounter removes every mark on the scene.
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
  // Moving a mark keeps its shape, so a sustained spell's own template can follow the spell.
  if (old?.shapes) {
    const shape = old.shapes[0].toObject();
    await old.update({ shapes: [{ ...shape, x: at[0] * g + (shape.width ?? 0) * (shape.anchorX ?? 0), y: at[1] * g + (shape.height ?? 0) * (shape.anchorY ?? 0) }] });
    return `${label} at ${at.join(",")}`;
  }
  await old?.delete();
  feet ??= 5;
  color ??= "#ff6a00";
  await s.createEmbeddedDocuments("MeasuredTemplate", [{ t: "rect", x: at[0] * g, y: at[1] * g, distance: Math.hypot(feet, feet), direction: 45, fillColor: color, borderColor: color, flags: { [MODULE]: { label } } }]);
  return `${label} at ${at.join(",")}`;
}

// ---------------------------------------------------------------------------
// Chat cards: the voice hook writes each reply's table-facing text to solo-gm-cards/cards.json in Foundry's
// data folder ({batches: [{seq, cards}]}, cards in narrate's shape), and the GM client reads it through
// Foundry and posts what is new. A worker keeps the time, because a covered GM tab's own timers slow to once
// a minute. A missing file is checked less often. Batches older than CARD_MAX_AGE are never posted.
const CARDS_PATH = "solo-gm-cards/cards.json";
const CARD_MAX_AGE = 600000;
const cardRelay = { seen: 0, running: false, busy: false, lastRead: 0, nextRead: 0, posted: 0, error: null };

async function readCards() {
  if (cardRelay.busy || Date.now() < cardRelay.nextRead || game.user !== game.users.activeGM) return;
  cardRelay.busy = true;
  try {
    const res = await fetch(`${foundry.utils.getRoute(CARDS_PATH)}?t=${Date.now()}`, { cache: "no-store" });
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
    console.warn("solo-gm | chat cards", err);
  } finally {
    cardRelay.busy = false;
  }
}

function startCardRelay() {
  cardRelay.seen = Number(localStorage.getItem(`${MODULE}.cardSeq`)) || 0;
  const clock = new Worker(URL.createObjectURL(new Blob(["setInterval(() => postMessage(0), 1000);"], { type: "text/javascript" })));
  clock.onmessage = readCards;
  cardRelay.running = true;
}

// Whether chat cards are arriving: read at session start, after voice.py chat on.
function cardStatus() {
  const { running, lastRead, posted, error, seen } = cardRelay;
  return { running, reading: !!lastRead && Date.now() - lastRead < 20000 && !error, posted, error, lastBatch: seen ? new Date(seen).toLocaleTimeString() : null };
}

// A plain roll; secret ones are whispered to the GM.
async function roll(formula, { label = "", secret = false } = {}) {
  const r = await new Roll(formula).evaluate();
  await r.toMessage({ speaker: { alias: "GM" }, flavor: label }, { rollMode: secret ? "blindroll" : "publicroll" });
  return { formula, total: r.total, dice: r.dice.map((d) => d.results.map((x) => x.result)).flat() };
}

// Secret checks for PCs (Recall Knowledge, Sense Motive, a Search): whispered to the GM, never shown to the player.
async function secret(pcs, statistic, dc, { traits = [], options = [] } = {}) {
  const out = {};
  for (const doc of docsOf(pcs)) {
    const stat = doc.actor.getStatistic(statistic);
    if (!stat) { out[doc.name] = { error: `no ${statistic}` }; continue; }
    const r = await stat.roll({ dc: { value: dc }, traits: ["secret", ...traits], extraRollOptions: options, skipDialog: true });
    out[doc.name] = { total: r?.total ?? null, d20: r?.dice?.[0]?.total ?? null, degree: ["criticalFailure", "failure", "success", "criticalSuccess"][r?.degreeOfSuccess] ?? null };
  }
  return out;
}

// A deliberate search: every searching PC's secret Perception against the DC, then the clock.
// With `trigger`, the DC comes from that detect trigger and a PC's check already on it (rolled when
// the trigger fired, or rolled in advance) is used instead of a fresh roll; a find retires it.
async function search({ dc, trigger, pcs, minutes = 10, label = "" } = {}) {
  const docs = pcs ? docsOf(pcs) : scene().tokens.contents.filter((t) => isParty(t) && t.actor?.type === "character");
  const region = trigger ? regionNamed(trigger) : null;
  const t = region ? foundry.utils.deepClone(triggerOf(region)) : null;
  const target = dc ?? t?.dc;
  if (!Number.isFinite(target)) throw new Error("search needs dc or a detect trigger");
  const results = {};
  for (const doc of docs) {
    const prior = t?.rolls?.[doc.actor.id] ?? t?.pre?.[doc.actor.id];
    const r = prior ?? (await secretPerception(doc.actor, { dc: target, trap: t?.trap }, { message: true }));
    results[doc.name] = { total: r.total, found: (r.degree ?? -1) >= 2, ...(prior ? { from: "trigger" } : {}) };
    if (t) (t.rolls ??= {})[doc.actor.id] ??= { name: doc.name, total: r.total, degree: r.degree, reason: "Search", at: game.time.worldTime };
  }
  if (t) {
    const finder = Object.entries(results).find(([, r]) => r.found)?.[0];
    if (finder && t.state === "armed") { t.state = "retired"; t.fired = { by: finder, how: "found", at: game.time.worldTime }; }
    await saveTrigger(region, t);
  }
  const time = minutes ? await advance(minutes) : clock();
  return { label: label || trigger || "search", dc: target, results, time };
}

// One call for an exploration beat or a pause: advances the clock, returns the Solo GM whispers since
// the last explore call (triggers that fired, doors that paused the game), the armed triggers on the
// scene, and what each PC sees.
let lastExplore = 0;
async function explore({ minutes = 0, since, perceive: look = true, pcs } = {}) {
  const from = since ?? (lastExplore || Date.now() - 10 * 60000);
  lastExplore = Date.now();
  const whispers = game.messages.contents
    .filter((m) => (m.timestamp ?? 0) >= from && m.speaker?.alias === "Solo GM")
    .map((m) => m.content.replace(/<[^>]+>/g, "").trim());
  const time = minutes ? await advance(minutes) : clock();
  return {
    time: time.text, paused: game.paused, whispers,
    armed: triggers().filter((t) => t.state === "armed").map((t) => `${t.label} (${t.kind}${t.dc ? ` DC ${t.dc}` : ""})`),
    ...(look ? { sees: await perceiveLines(pcs) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Town: identify, sell, buy, coins. Items are found by name (identified or not) on the party's
// characters and the party stash; an entry can be "Name" or {name, from, qty}.

const IDENTIFY_DC = [14, 15, 16, 18, 19, 20, 22, 23, 24, 26, 27, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 42, 44, 46, 48, 50];
const RARITY_ADJ = { common: 0, uncommon: 2, rare: 5, unique: 10 };
const TRADITION_SKILL = { arcane: "arcana", divine: "religion", occult: "occultism", primal: "nature" };

function partyHolders() {
  return [...game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner), game.actors.party].filter(Boolean);
}

// unidentified: prefer unidentified matches (identify), so an identified copy of the same item
// does not answer for the one still to be identified.
function findItem(entry, { unidentified = false } = {}) {
  const spec = typeof entry === "string" ? { name: entry } : entry;
  const want = spec.name.toLowerCase();
  const holders = spec.from ? [actorNamed(spec.from)] : partyHolders();
  let hits = holders.flatMap((a) => a.inventory.contents
    .filter((i) => [i.name, i._source.name, i.system.identification?.unidentified?.name].some((n) => n?.toLowerCase() === want))
    .map((item) => ({ actor: a, item })));
  if (unidentified && hits.some((h) => !h.item.isIdentified)) hits = hits.filter((h) => !h.item.isIdentified);
  if (!hits.length) throw new Error(`No item "${spec.name}" on ${holders.map((a) => a.name).join(", ")}`);
  if (hits.length > 1 && !spec.from && new Set(hits.map((h) => h.actor.id)).size > 1) throw new Error(`"${spec.name}" is on ${hits.map((h) => h.actor.name).join(", ")}; give {name, from}`);
  // Separate piles of one item count as one: the holder's piles of it, and how many that makes.
  const piles = hits.filter((h) => h.actor === hits[0].actor).map((h) => h.item);
  const have = piles.reduce((n, i) => n + i.quantity, 0);
  if (spec.qty > have) throw new Error(`${hits[0].actor.name} has ${have} ${spec.name}, not ${spec.qty}`);
  return { ...hits[0], piles, qty: spec.qty ?? have };
}

// Runs fn(pile, count) over piles until qty is covered.
async function fromPiles(piles, qty, fn) {
  let left = qty;
  for (const pile of piles) {
    if (left <= 0) break;
    const n = Math.min(left, pile.quantity);
    await fn(pile, n);
    left -= n;
  }
}

// Puts a new item on an actor, joining a stack of the same item it already has.
async function addItem(actor, doc, qty = 1) {
  const count = (doc.system.quantity ?? 1) * qty;
  const stack = actor.inventory?.contents.find((i) => i.isStackableWith?.(doc));
  if (stack) return stack.update({ "system.quantity": stack.quantity + count });
  const data = doc.toObject();
  data.system.quantity = count;
  return actor.createEmbeddedDocuments("Item", [data]);
}

// Every entry found before any is acted on, so a bad entry stops the call before it half-runs.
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
  try { return tok(name).actor; } catch (err) {
    const a = game.actors.getName(name) ?? (name === game.actors.party?.name ? game.actors.party : null);
    if (!a) throw err;
    return a;
  }
}

const coinText = (c) => c.toString?.() || "0 cp";

// Identifies items. With `by`, that PC rolls a secret Identify Magic (or Identify Alchemy) check against
// the item's DC: success or better identifies it; failure keeps that PC from trying that item again for a
// day; a critical failure is reported as such (a false identification is Claude's to narrate).
// Without `by` (an NPC's service), the items are identified outright.
async function identify(entries, { by, skill } = {}) {
  const out = [];
  const pc = by ? actorNamed(by) : null;
  for (const { item } of findItems(entries, { unidentified: true })) {
    const real = item._source.name;
    if (item.isIdentified) { out.push(`${real}: already identified`); continue; }
    if (!pc) { await item.setIdentificationStatus("identified"); out.push(`${real}: identified`); continue; }
    const failedAt = item.getFlag(MODULE, `identifyFailed.${pc.id}`);
    if (failedAt && game.time.worldTime - failedAt < 86400) { out.push(`${real}: ${pc.name} failed within the last day and cannot try again yet`); continue; }
    const base = (IDENTIFY_DC[Math.max(0, Math.min(item.level, IDENTIFY_DC.length - 1))] ?? 50) + (RARITY_ADJ[item.rarity] ?? 0);
    const alchemical = !item.isMagical && item.traits.has("alchemical");
    const traditions = Object.keys(TRADITION_SKILL).filter((t) => item.traits.has(t));
    const options = alchemical ? [{ skill: "crafting", dc: base }]
      : Object.entries(TRADITION_SKILL).map(([trad, s]) => ({ skill: s, dc: base + (traditions.length && !traditions.includes(trad) ? 5 : 0) }));
    const usable = options.filter((o) => (!skill || o.skill === skill) && (pc.skills[o.skill]?.rank ?? 0) >= 1);
    if (!usable.length) { out.push(`${real}: ${pc.name} is not trained in ${skill ?? options.map((o) => o.skill).join(" or ")}`); continue; }
    const best = usable.sort((a, b) => (pc.skills[b.skill].mod - b.dc) - (pc.skills[a.skill].mod - a.dc))[0];
    const r = await pc.skills[best.skill].roll({ dc: { value: best.dc }, traits: ["secret"], extraRollOptions: [alchemical ? "action:identify-alchemy" : "action:identify-magic"], skipDialog: true });
    const degree = ["criticalFailure", "failure", "success", "criticalSuccess"][r?.degreeOfSuccess] ?? "unknown";
    if (r?.degreeOfSuccess >= 2) await item.setIdentificationStatus("identified");
    else await item.setFlag(MODULE, `identifyFailed.${pc.id}`, game.time.worldTime);
    out.push(`${real}: ${pc.name} ${best.skill} ${r?.total} vs DC ${best.dc}, ${degree}${r?.degreeOfSuccess >= 2 ? ", identified" : ""}`);
  }
  return out;
}

// Sells items: treasure (gems, art) at full value, everything else at half, or `full: true`.
// Coins go to the holder, or to `to`.
async function sell(entries, { full = false, to } = {}) {
  const out = [];
  let total = new game.pf2e.Coins();
  for (const { actor, item, qty, piles } of findItems(entries)) {
    const each = game.pf2e.Coins.fromPrice(item.price, qty);
    const atFull = full || (item.isOfType("treasure") && !item.isCurrency);
    const value = atFull ? each : each.scale(0.5);
    const payee = to ? (game.actors.getName(to) ?? tok(to).actor) : actor;
    const name = item._source.name;
    await fromPiles(piles, qty, (pile, n) => (n >= pile.quantity ? pile.delete() : pile.update({ "system.quantity": pile.quantity - n })));
    await payee.inventory.addCoins(value);
    total = total.plus(value);
    out.push(`${qty > 1 ? `${qty} ` : ""}${name} from ${actor.name}: ${coinText(value)}${atFull ? " (full value)" : ""} to ${payee.name}`);
  }
  return { sold: out, total: coinText(total) };
}

// Buys an item from the PF2e equipment compendium (or the world's items) for a PC or the party stash.
async function buy(buyer, itemName, { qty = 1, price } = {}) {
  const actor = game.actors.getName(buyer) ?? tok(buyer).actor;
  const doc = await itemDocNamed(itemName);
  const cost = price != null ? game.pf2e.Coins.fromString(String(price)).scale(qty) : game.pf2e.Coins.fromPrice(doc.price, qty);
  if (!(await actor.inventory.removeCoins(cost))) return `${actor.name} cannot afford ${doc.name} (${coinText(cost)}); has ${coinText(actor.inventory.coins)}`;
  await addItem(actor, doc, qty);
  return `${actor.name} bought ${qty > 1 ? `${qty} ` : ""}${doc.name} for ${coinText(cost)}; has ${coinText(actor.inventory.coins)} left`;
}

// Gives items and coins to any actor, a creature or NPC as well as a PC or the party stash.
// from: the actor that hands them over (its items found by name, `{name, qty}` for part of a stack),
// or null to create the items from the world's items or the PF2e compendiums (loot placed on an NPC).
// coins: "12 gp" or "1 gp 5 sp", taken from `from` when there is one.
// A creature on the active scene is its token's own actor; place loot on the token that will be in play.
// Coins from "12 gp", "1 gp 5 sp", a number (gold) or {gp: 2, sp: 5}; an amount that comes to nothing is an error.
function coinsOf(money) {
  const Coins = game.pf2e.Coins;
  const c = typeof money === "number" ? new Coins({ gp: money })
    : typeof money === "object" ? new Coins(money)
    : Coins.fromString(String(money));
  if (!(c.copperValue > 0)) throw new Error(`No coins in ${JSON.stringify(money)}: use "12 gp", a number of gold, or {gp: 12}`);
  return c;
}

async function give(from, to, entries = [], { coins: money } = {}) {
  const target = actorNamed(to);
  const source = from ? actorNamed(from) : null;
  const list = [entries].flat().filter(Boolean);
  // Everything is found before anything moves.
  const found = source
    ? findItems(list.map((e) => (typeof e === "string" ? { name: e, from } : { ...e, from })))
    : await Promise.all(list.map(async (e) => ({ doc: await itemDocNamed(typeof e === "string" ? e : e.name), qty: (typeof e === "string" ? 1 : e.qty) ?? 1 })));
  const cost = money ? coinsOf(money) : null;
  if (cost && source && source.inventory.coins.copperValue < cost.copperValue) throw new Error(`Nothing done: ${source.name} has ${coinText(source.inventory.coins)}, not ${coinText(cost)}`);
  const out = [];
  for (const f of found) {
    if (f.doc) {
      await addItem(target, f.doc, f.qty);
      out.push(`${f.qty > 1 ? `${f.qty} ` : ""}${f.doc.name}`);
    } else {
      await fromPiles(f.piles, f.qty, (pile, n) => source.transferItemToActor(target, pile, n));
      out.push(`${f.qty > 1 ? `${f.qty} ` : ""}${f.item.name}`);
    }
  }
  if (cost) {
    if (source && !(await source.inventory.removeCoins(cost))) throw new Error(`${source.name} cannot pay ${coinText(cost)}`);
    await target.inventory.addCoins(cost);
    out.push(coinText(cost));
  }
  return `${source ? `${source.name} gave` : "Given"} ${target.name}: ${out.join(", ") || "nothing"}; ${target.name} has ${coinText(target.inventory.coins)}`;
}

// An item by name from the world's items or the PF2e compendiums: exact name first; otherwise every word
// of the request in the name, in any order ("Minor Healing Potion" finds "Healing Potion (Minor)").
async function itemDocNamed(itemName) {
  let doc = game.items.getName(itemName);
  if (!doc) {
    // Exact name first; otherwise every word of the request in the name, in any order
    // ("Minor Healing Potion" finds "Healing Potion (Minor)").
    const words = itemName.toLowerCase().match(/[a-z0-9']+/g) ?? [];
    const near = [];
    for (const pack of game.packs.filter((p) => p.documentName === "Item" && p.metadata.packageName === "pf2e")) {
      const rows = (await pack.getIndex()).filter((e) => !["effect", "spell", "feat", "action", "condition"].includes(e.type));
      const hit = rows.find((e) => e.name.toLowerCase() === itemName.toLowerCase());
      if (hit) { doc = await pack.getDocument(hit._id); break; }
      for (const e of rows) {
        const have = new Set(e.name.toLowerCase().match(/[a-z0-9']+/g) ?? []);
        if (words.length && words.every((w) => have.has(w))) near.push({ pack, e });
      }
    }
    if (!doc && near.length === 1) doc = await near[0].pack.getDocument(near[0].e._id);
    if (!doc && near.length > 1) throw new Error(`"${itemName}" matches ${near.slice(0, 8).map((n) => n.e.name).join("; ")}${near.length > 8 ? ` and ${near.length - 8} more` : ""}`);
  }
  if (!doc) throw new Error(`No item "${itemName}" in the world or the PF2e compendiums`);
  return doc;
}

function coins(names) {
  const actors = names ? [names].flat().map((n) => game.actors.getName(n) ?? tok(n).actor) : partyHolders();
  return actors.map((a) => `${a.name}: ${coinText(a.inventory.coins)}`);
}

// Resources that run out, one line per PC (every party character, or the named ones): HP, hero points,
// focus points, spell slots left by rank with the prepared spells still unspent, innate spell uses, and
// abilities with a frequency (once per day, once per hour). Read at session start and before each PC's turn.
const PER = { PT1M: "minute", PT10M: "10 minutes", PT1H: "hour", PT24H: "day", day: "day", P1W: "week", P1M: "month", round: "round", turn: "turn" };
const ORD = (n) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? "th"}`;
function resources(names) {
  const actors = names ? [names].flat().map((n) => (typeof n === "string" ? actorNamed(n) : n.actor ?? n)) : game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  return actors.map((a) => {
    const parts = [];
    const hp = a.system.attributes?.hp;
    if (hp) parts.push(`HP ${hp.value}/${hp.max}${hp.temp ? ` +${hp.temp} temp` : ""}`);
    const hero = a.system.resources?.heroPoints;
    if (hero) parts.push(`hero points ${hero.value}/${hero.max}`);
    const focus = a.system.resources?.focus;
    if (focus?.max) parts.push(`focus ${focus.value}/${focus.max}`);
    for (const entry of a.spellcasting?.regular ?? []) {
      const ranks = [];
      for (let r = 1; r <= 10; r++) {
        const slot = entry.system.slots?.[`slot${r}`];
        if (!slot?.max) continue;
        if (entry.isPrepared && !entry.isFlexible) {
          const left = (slot.prepared ?? []).filter((p) => p.id && !p.expended).map((p) => a.items.get(p.id)?.name ?? "?");
          ranks.push(`${ORD(r)} ${left.length}/${slot.max}${left.length ? ` (${left.join(", ")})` : ""}`);
        } else ranks.push(`${ORD(r)} ${slot.value}/${slot.max}`);
      }
      if (entry.isInnate) {
        for (const s of a.itemTypes.spell.filter((s) => s.system.location?.value === entry.id && s.system.location?.uses?.max))
          ranks.push(`${s.name} ${s.system.location.uses.value}/${s.system.location.uses.max}`);
      }
      if (ranks.length) parts.push(`${entry.name}: ${ranks.join(", ")}`);
    }
    const limited = a.items.filter((i) => i.system.frequency?.max).map((i) => `${i.name} ${i.system.frequency.value ?? i.system.frequency.max}/${i.system.frequency.max} per ${PER[i.system.frequency.per] ?? i.system.frequency.per}`);
    if (limited.length) parts.push(`limited: ${limited.join(", ")}`);
    return `${a.name}: ${parts.join("; ")}`;
  });
}

// ---------------------------------------------------------------------------
// Workbench's hero point dialog: awards the preselected random PC and restarts the timer.
// It opens on the GM client every 30 minutes and blocks the canvas until submitted, so Solo GM Helpers
// submits it as it renders (setting "Submit the Workbench hero point dialog"). heroPoint() opens and
// submits it on demand, as after a GM tab reload stops the timer.
function submitHeroPointDialog(app) {
  if (!app?.options?.window?.contentClasses?.includes("hero-point-handler-window")) return false;
  if (app._soloGmSubmitted) return true;
  app._soloGmSubmitted = true;
  setTimeout(() => app.element?.querySelector('footer button[data-action="timer"]')?.click(), 500);
  return true;
}

async function heroPoint() {
  const open = [...foundry.applications.instances.values()].find((a) => a.options?.window?.contentClasses?.includes("hero-point-handler-window"));
  const before = game.messages.size;
  if (open) submitHeroPointDialog(open);
  else {
    const wb = game.PF2eWorkbench;
    if (!wb?.callHeroPointHandler) throw new Error("Workbench's callHeroPointHandler is not available");
    const shown = new Promise((r) => { const id = Hooks.on("renderDialogV2", (app) => { if (submitHeroPointDialog(app)) { Hooks.off("renderDialogV2", id); r(); } }); });
    wb.callHeroPointHandler();
    await Promise.race([shown, sleep(5000)]);
  }
  await sleep(1500);
  return game.messages.contents.slice(before).map((m) => (m.flavor || m.content).replace(/<[^>]+>/g, "").trim()).filter(Boolean);
}

// Daily preparations for the party (or the named PCs), then the sweep: effects that end with a night's
// rest and that PF2e leaves on (an aura with no duration, a "used today" tracker, anything expired).
// `kept` lists the remaining effects with no duration, for a look.
const REST_ENDS = /kinetic aura|\bused\b/i;
async function rest(pcs) {
  const actors = pcs ? pcDocsOf(pcs).map((d) => d.actor) : game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner);
  await game.pf2e.actions.restForTheNight({ actors, skipDialog: true });
  const removed = [], kept = [];
  for (const a of actors) {
    for (const e of a.itemTypes.effect) {
      if (REST_ENDS.test(e.name) || e.remainingDuration?.expired) {
        removed.push(`${a.name}: ${e.name}`);
        await e.delete();
      } else if (e.system.duration?.unit === "unlimited") kept.push(`${a.name}: ${e.name}`);
    }
  }
  return { rested: actors.map((a) => a.name), removed, kept };
}

// An invisible creature on the map. "vanish": invisible and off the map. "found": a Seek located it, so
// it is on the map as hidden. "attacks": it shows itself, observed and no longer invisible.
async function unseen(name, event) {
  const d = tok(name);
  if (event === "vanish") {
    await condition([d.name], "invisible");
    await d.update({ hidden: true });
  } else if (event === "found") {
    await d.update({ hidden: false });
    await d.actor.increaseCondition("hidden");
  } else if (event === "attacks") {
    await d.update({ hidden: false });
    await d.actor.decreaseCondition("hidden", { forceRemove: true });
    await condition([d.name], "invisible", null);
  } else throw new Error(`unseen: "${event}" is not vanish, found or attacks`);
  sync();
  return `${d.name}: ${event}`;
}

// Puts a Battle Medicine immunity under the healer who actually treated the patient, when the card came
// from the wrong token: renames the effect, or adds it if the card's button was never clicked.
const BATTLE_MEDICINE_IMMUNITY = "Compendium.pf2e.feat-effects.Item.2XEYQNZTCGpdkyR6";
async function immunityFrom(patient, healer, { wrong } = {}) {
  const a = tok(patient).actor, h = tok(healer).actor;
  const name = `Battle Medicine by ${h.name}`;
  if (a.itemTypes.effect.some((e) => e.name === name)) return `${a.name} already has ${name}`;
  const old = wrong && a.itemTypes.effect.find((e) => e.name === `Battle Medicine by ${wrong}`);
  if (old) await old.update({ name });
  else {
    const data = (await fromUuid(BATTLE_MEDICINE_IMMUNITY)).toObject();
    await a.createEmbeddedDocuments("Item", [{ ...data, name }]);
  }
  return `${a.name} has ${name}`;
}

// Ends the encounter without Foundry's confirmation dialog, which would hang an API call.
async function endEncounter() {
  const c = game.combat;
  if (!c) return "No active encounter";
  await c.delete();
  for (const type of ["MeasuredTemplate", "Region"]) {
    const marks = scene().getEmbeddedCollection(type).filter((m) => m.getFlag(MODULE, "label"));
    if (marks.length) await scene().deleteEmbeddedDocuments(type, marks.map((m) => m.id));
  }
  await unpause();
  return "Encounter ended";
}

// ---------------------------------------------------------------------------
// Exploration triggers: GM-only regions that halt a player's token where a GM at the table would.
// The trigger lives on the region flag flags.solo-gm.trigger; an Execute Script behavior calls
// SoloGMTrigger on every client. The moving player's client stops the token at the region edge;
// the GM client rolls, pauses the game and whispers Claude what happened.
//   detect     secret Perception check (Search, Trap Finder, or any PC for a hazard with no minimum
//              proficiency). Halts only when the check finds the thing; one roll per PC.
//   trigger    a trap or hazard's own trigger (plate, trip line, proximity). Always halts.
//   reveal     the first view of a space not behind a door. Halts once.
//   encounter  where creatures notice the party, or the party them. Halts once.
//   note       whispers Claude, no halt.
// State: "armed" fires; "retired" is inert (behavior disabled) until rearmed.

const TRIGGER_COLORS = { detect: "#4a90d9", trigger: "#d94a4a", reveal: "#d9b44a", encounter: "#a04ad9", note: "#4ad98a" };
const RETIRED_COLOR = "#7a7a7a";
const TRIGGER_SOURCE = "await globalThis.SoloGMTrigger?.(event, region);";

function triggerOf(region) {
  return region.getFlag(MODULE, "trigger") ?? null;
}

function halts(t) {
  return t.kind !== "detect" && t.kind !== "note";
}

// Detect and trigger kinds (hidden things, traps) stay live in combat; reveal, encounter and note
// triggers sleep while a combat is running, unless made with inCombat: true. Triggers made before
// the option existed follow their kind.
const ACTIVE_IN_COMBAT = new Set(["detect", "trigger"]);
function asleepInCombat(t) {
  return !!game.combat?.started && !(t.inCombat ?? ACTIVE_IN_COMBAT.has(t.kind));
}

function triggerBehavior(region) {
  return region.behaviors.find((b) => b.type === "executeScript" && b.system.source?.includes("SoloGMTrigger")) ?? null;
}

// Runs on every client from the region's Execute Script behavior.
globalThis.SoloGMTrigger = async (event, region) => {
  if (event.name !== "tokenMoveIn" || event.user.isGM) return;
  const t = triggerOf(region);
  if (!t || t.state !== "armed" || asleepInCombat(t)) return;
  const token = event.data.token;
  if (!token?.actor?.hasPlayerOwner) return;
  if ((halts(t) || willFind(t, token.actor)) && event.user.isSelf) token.stopMovement();
  if (game.user !== game.users.activeGM) return;
  triggerQueue = triggerQueue.then(() => handleTrigger(region, token)).catch((err) => console.error("solo-gm | trigger", err));
  return triggerQueue;
};
let triggerQueue = Promise.resolve();

function gmWhisper(content) {
  return ChatMessage.create({ content, speaker: { alias: "Solo GM" }, whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
}

function haltGame() {
  if (!game.paused) game.togglePause(true, { broadcast: true });
}

// A stopped token rests where its center crossed the region edge, partway into a square.
// Once the stop has landed, the GM client settles it onto the square it entered.
async function snapStopped(token) {
  for (let i = 0; i < 40 && token.movement?.state !== "stopped"; i++) await new Promise((r) => setTimeout(r, 100));
  if (token.movement?.state !== "stopped") return;
  const g = token.parent.grid.size;
  // The document's x and y follow the movement animation on this client; the source holds the stop point.
  const { x: sx, y: sy } = token._source;
  const x = Math.round(sx / g) * g, y = Math.round(sy / g) * g;
  if (x !== sx || y !== sy) await token.move({ x, y, action: "displace" });
}

function isSearching(actor) {
  return (actor.system.exploration ?? []).some((id) => actor.items.get(id)?.slug === "search");
}

// Detect triggers carry each PC's secret check rolled in advance (t.pre), so the moving client
// knows at the region edge whether this PC notices: a find stops the token there, a miss lets it
// walk on without a hitch that would give the secret away.
function willFind(t, actor) {
  if (t.kind !== "detect" || t.rolls?.[actor.id] || !detectReason(t, actor)) return false;
  return (t.pre?.[actor.id]?.degree ?? -1) >= 2;
}

async function secretPerception(actor, t, { message }) {
  // Trap Finder's +1 is a toggled roll option on the feat; switch it on for this roll only.
  const trapFinder = t.trap ? actor.items.find((i) => i.slug === "trap-finder") : null;
  const toggled = trapFinder && !actor.rollOptions?.perception?.["trap-finder"];
  if (toggled) await actor.toggleRollOption("perception", "trap-finder", trapFinder.id, true);
  try {
    const roll = await actor.perception.roll({ dc: { value: t.dc }, traits: ["secret"], extraRollOptions: ["action:search"], skipDialog: true, createMessage: message });
    return { total: roll?.total ?? null, degree: roll?.degreeOfSuccess ?? roll?.options?.degreeOfSuccess ?? null };
  } finally {
    if (toggled) await actor.toggleRollOption("perception", "trap-finder", trapFinder.id, false);
  }
}

// Rolls every player character's secret check for a detect trigger, kept on the region for Claude's eyes.
async function preroll(region) {
  const t = foundry.utils.deepClone(triggerOf(region));
  if (t?.kind !== "detect") return;
  t.pre = {};
  for (const actor of game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner)) t.pre[actor.id] = await secretPerception(actor, t, { message: false });
  await region.setFlag(MODULE, "trigger", t);
}

// Why this PC gets a secret check here, or null when it does not.
function detectReason(t, actor) {
  if ((t.minRank ?? 0) > (actor.system.perception?.rank ?? 0)) return null;
  const trapFinder = t.trap && actor.items.some((i) => i.slug === "trap-finder");
  if (trapFinder) return "Trap Finder";
  if (t.need === "any") return "approach";
  if (!game.combat?.started && isSearching(actor)) return "Search";
  return null;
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
    t.rolls ??= {};
    if (t.rolls[actor.id]) return;
    const reason = detectReason(t, actor);
    if (!reason) return;
    const pre = t.pre?.[actor.id];
    const roll = pre ?? (await secretPerception(actor, t, { message: true }));
    const found = (roll.degree ?? -1) >= 2;
    t.rolls[actor.id] = { name: token.name, total: roll.total, degree: roll.degree, reason, at };
    if (found) {
      t.state = "retired";
      t.fired = { by: token.name, how: "found", at };
      haltGame();
      if (!atDoor) await snapStopped(token);
    }
    await saveTrigger(region, t);
    await gmWhisper(`<b>${t.label}</b>: ${token.name} ${found ? (atDoor ? "FOUND it as the door opened — game paused" : "FOUND it — token stopped, game paused") : "did not notice — no halt"} (${reason}, secret Perception ${roll.total ?? "?"}${pre ? " rolled in advance" : ""} vs DC ${t.dc}).`);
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
    ...(kind === "detect" ? { dc: opts.dc, need: opts.need ?? "search", trap: !!opts.trap, minRank: opts.minRank ?? 0, rolls: {}, of: opts.of ?? null, doors: opts.doors ?? [], doorFeet: opts.doorFeet ?? 30 } : {}),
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
    behaviors: [{ type: "executeScript", name: "Solo GM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }],
    flags: { [MODULE]: { trigger: t } },
  }]);
  await preroll(region);
  return { label, kind, region: region.id, squares: squaresOf(squares).length };
}

// Turns an existing region (the adventure's own hazard areas) into a trigger.
async function armRegion(name, kind, opts = {}) {
  const region = regionNamed(name);
  const t = triggerData(kind, opts.label ?? region.name, opts);
  await region.update({ [`flags.${MODULE}.trigger`]: t });
  if (!triggerBehavior(region))
    await region.createEmbeddedDocuments("RegionBehavior", [{ type: "executeScript", name: "Solo GM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }]);
  await preroll(region);
  return { label: t.label, kind, region: region.id };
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
    const rolls = Object.values(t.rolls ?? {}).map((x) => `${x.name} ${x.total}${x.degree >= 2 ? " found" : " missed"}`);
    return { label: t.label, kind: t.kind, state: t.state, ...(t.dc ? { dc: t.dc, need: t.need } : {}), ...(rolls.length ? { rolls } : {}), ...(t.fired ? { fired: t.fired } : {}) };
  });
}

// Rearms a trigger. With {pc}, only clears that PC's earlier secret roll (a fresh chance).
async function rearm(label, { pc } = {}) {
  const region = regionNamed(label);
  const t = foundry.utils.deepClone(triggerOf(region));
  if (pc) {
    const actor = tok(pc).actor;
    delete t.rolls?.[actor.id];
    await region.unsetFlag(MODULE, "trigger");
    await region.setFlag(MODULE, "trigger", t);
    await preroll(region);
    return triggers().find((x) => x.label === t.label);
  }
  t.state = "armed";
  delete t.fired;
  if (t.kind === "detect") t.rolls = {};
  await region.unsetFlag(MODULE, "trigger");
  await saveTrigger(region, t);
  await preroll(region);
  return triggers().find((x) => x.label === t.label);
}

async function retire(label, why = "", s = scene()) {
  const region = regionNamed(label, s);
  const t = foundry.utils.deepClone(triggerOf(region));
  t.state = "retired";
  if (why) t.retiredBecause = why;
  await saveTrigger(region, t);
  return triggers().find((x) => x.label === t.label);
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
// flags.solo-gm.seen marks doors already described; markDoorsSeen() marks the open ones, or all on the scene.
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
  // Hazards first seen through this door: each PC near it gets its secret check now.
  for (const region of s.regions.filter((r) => triggerOf(r)?.kind === "detect" && triggerOf(r).state === "armed" && triggerOf(r).doors?.includes(wall.id))) {
    const reach = (triggerOf(region).doorFeet / 5 + 0.5) * g;
    for (const { t } of pcs.filter((p) => p.d <= reach))
      triggerQueue = triggerQueue.then(() => handleTrigger(region, t, { atDoor: true })).catch((err) => console.error("solo-gm | door trigger", err));
  }
  await triggerQueue;
}

Hooks.once("ready", () => {
  if (!game.user.isGM) return;

  game.settings.register(MODULE, "autoApplyPlayerDamage", {
    name: "Apply player damage to targeted creatures",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE, "autoRollSpellSaves", {
    name: "Roll creatures' saves against the player's save spells",
    hint: "When the player casts a save spell with no damage at targeted creatures, the GM client rolls each creature's save against the spell DC.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE, "chatCards", {
    name: "Post chat cards from the voice hook",
    hint: "The GM client reads each reply's narration, NPC lines, rules and hand-off from solo-gm-cards/cards.json in Foundry's data folder and posts them to chat.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });

  game.settings.register(MODULE, "reactionWindowSeconds", {
    name: "Seconds to wait after announcing a creature's action",
    hint: "The player's window to press Hold! before the action resolves.",
    scope: "world",
    config: true,
    type: Number,
    default: 4,
  });

  // A player's damage roll against a creature they do not own is applied by the GM client.
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoApplyPlayerDamage")) return;
    if (game.user !== game.users.activeGM) return;
    const ctx = msg.flags?.pf2e?.context;
    if (ctx?.type !== "damage-roll" || msg.author?.isGM) return;
    // PF2e records the target on an attack's damage roll only; a save spell's damage card carries
    // its targets in PF2e Toolbelt's Target Helper flag (several for an area spell).
    const uuids = ctx.target?.token ? [ctx.target.token] : (msg.flags?.["pf2e-toolbelt"]?.targetHelper?.targets ?? []);
    const targets = [];
    for (const u of uuids) {
      const t = await fromUuid(u);
      if (t?.actor && !t.actor.testUserPermission(msg.author, "OWNER")) targets.push(t);
    }
    if (!targets.length) return;
    // A healing roll (Soothe, Heal, Harm) heals the targets on its side instead of hurting them: vitality
    // the living, void the undead. The other side takes vitality or void healing as damage, below; a
    // roll with no side that only heals passes undead by.
    const healRoll = msg.rolls[0];
    if (healRoll?.kinds?.has("healing")) {
      const healed = [];
      for (const target of [...targets]) {
        if (!healsTarget(msg.item, healRoll, target)) { if (!healRoll.kinds.has("damage") && !healingSide(msg.item, healRoll)) targets.splice(targets.indexOf(target), 1); continue; }
        const blocked = await healingBlocked(target, msg.item, msg.speaker);
        if (blocked) await gmWhisper(`<b>${msg.item?.name ?? "Healing"}</b>: ${blocked}.`);
        else healed.push(await heal(target, healRoll.total, msg.item));
        targets.splice(targets.indexOf(target), 1);
      }
      if (healed.length) await gmWhisper(`<b>${msg.item?.name ?? "Healing"}</b>: ${healRoll.total} healing applied: ${healed.map(who).join(", ")}.`);
      if (!targets.length) return;
    }
    // Damage from a spell with a save waits for each target's save: the GM client rolls it against the
    // spell DC and applies the basic-save fraction. A non-basic save spell is left to Claude.
    const item = msg.item;
    const save = item?.isOfType?.("spell") ? item.system.defense?.save : null;
    for (const target of targets) {
      if (save?.statistic) {
        const dc = item.spellcasting?.statistic?.dc?.value;
        if (!save.basic || !dc) {
          await gmWhisper(`<b>${item.name}</b> damage on ${target.name} not applied: ${save.basic ? "no spell DC found" : "not a basic save"}; resolve by hand.`);
          continue;
        }
        const r = await target.actor.saves[save.statistic].roll({ dc: { value: dc }, skipDialog: true, origin: msg.actor ?? undefined, item });
        const degree = ["criticalFailure", "failure", "success", "criticalSuccess"][r?.degreeOfSuccess] ?? "failure";
        const mult = BASIC[degree];
        if (mult > 0) await target.actor.applyDamage({ damage: mult === 1 ? msg.rolls[0] : msg.rolls[0].alter(mult, 0), token: target });
        await gmWhisper(`<b>${item.name}</b>: ${target.name} ${save.statistic} ${r?.total} vs DC ${dc}, ${degree}; ${mult ? `x${mult} damage applied` : "no damage"}.`);
        continue;
      }
      // A creature with its shield raised may Shield Block physical damage from a Strike, so that
      // damage waits for the GM: SoloGM.applyHeld({shieldBlock: [name]}) or applyHeld() lands it.
      const shield = target.actor.attributes?.shield ?? target.actor.system.attributes?.shield;
      if (ctx.target?.token && !isParty(target) && shield?.raised && !shield.broken && damageTypes(msg.rolls[0]).some((t) => PHYSICAL.has(t))) {
        heldDamage = [...heldDamage.filter((h) => h.tokenId !== target.id), { tokenId: target.id, sceneId: target.parent.id, messageId: msg.id, multiplier: 1, name: target.name }];
        await gmWhisper(`<b>${target.name}</b> has its shield raised: ${msg.rolls[0].total} damage held. Shield Block: <code>SoloGM.applyHeld({shieldBlock: ["${target.name}"]})</code>; no block: <code>SoloGM.applyHeld()</code>.`);
        continue;
      }
      await target.actor.applyDamage({ damage: msg.rolls[0], token: target });
      noteApplied(target, msg.id);
      // Shield Block needs a raised shield. A creature that has the reaction and a shield it has not
      // raised gets the damage, and the GM is told why there was no window.
      if (ctx.target?.token && !isParty(target) && shield && !shield.raised && target.actor.items.some((i) => i.slug === "shield-block"))
        await gmWhisper(`<b>${target.name}</b> has Shield Block but its shield is not raised, so ${msg.rolls[0].total} damage was applied. A creature raises it on its turn (<code>{effect: "Effect: Raise a Shield", on: "${target.name}"}</code>); a block ruled anyway: <code>SoloGM.undoDamage("${target.name}")</code>, then <code>SoloGM.applyHeld({shieldBlock: ["${target.name}"]})</code>.`);
    }
  });

  // Healing magic the player puts on their own PC is applied from the card, so a healing block (Infernal
  // Wound) can only be rolled and reported: the counteract check lands with the card, and a failure says
  // not to apply it. A spell goes by its targets, a potion by who drank it.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    const ctx = msg.flags?.pf2e?.context;
    if (ctx?.type !== "damage-roll" || !msg.rolls[0]?.kinds?.has("healing")) return;
    const originType = msg.item?.type ?? msg.flags.pf2e?.origin?.type;
    if (!["spell", "consumable"].includes(originType)) return;
    const uuids = ctx.target?.token ? [ctx.target.token] : (msg.flags?.["pf2e-toolbelt"]?.targetHelper?.targets ?? []);
    const docs = (await Promise.all(uuids.map((u) => fromUuid(u)))).filter(Boolean);
    if (!docs.length) docs.push(...[...(msg.author.targets ?? [])].map((t) => t.document));
    if (!docs.length && msg.token) docs.push(msg.token);
    for (const doc of docs.filter((d) => d.actor?.testUserPermission(msg.author, "OWNER"))) {
      const blocked = await healingBlocked(doc, msg.item, msg.speaker);
      if (blocked) await narrate({ rules: `${blocked.replace(/counteract \d+ vs DC \d+ failed/, "the counteract check failed")}. Don't apply this healing to ${doc.name}.`, title: "Healing" });
    }
  });

  // A PC's persistent damage at the end of the player's turn: PF2e posts the roll and leaves it. The GM
  // client applies it and rolls the recovery check, as upkeep does for creatures and Claude's PC.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.rolls[0]?.constructor?.name !== "DamageRoll") return;
    const uuid = msg.flags?.pf2e?.origin?.uuid;
    const cond = uuid ? fromUuidSync(uuid) : null;
    if (cond?.slug !== "persistent-damage" || !cond.actor?.hasPlayerOwner || cond.actor.getFlag(MODULE, "aiPlayed")) return;
    const token = msg.token ?? cond.actor.getActiveTokens(true, true)[0];
    if (!token) return;
    const dyingBefore = cond.actor.getCondition?.("dying")?.value ?? 0;
    await cond.actor.applyDamage({ damage: msg.rolls[0], token, item: cond });
    await sleep(500);
    // Damage while dying raises dying by 1, and dropping to 0 starts it; PF2e does neither for persistent damage.
    const dying = cond.actor.getCondition?.("dying")?.value ?? 0;
    if (dyingBefore ? dying === dyingBefore : !dying && cond.actor.hitPoints.value === 0) await cond.actor.increaseCondition("dying");
    const check = nextMessage((m) => m.flags?.pf2e?.context?.type === "flat-check" && m.speaker?.actor === cond.actor.id, 5000);
    await cond.rollRecovery();
    const fc = await check;
    await sleep(500);
    sync();
    await gmWhisper(`<b>${cond.name}</b> on ${token.name}: ${msg.rolls[0].total} damage applied, now ${who(summarize(token))}; flat check ${fc?.rolls[0]?.total ?? "?"}, ${cond.actor.items.has(cond.id) ? "it continues" : "it ends"}.`);
  });

  // A hero point reroll of a PC's save the helpers already resolved.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || !msg.flags?.pf2e?.context?.isReroll) return;
    await rerollSave(msg);
  });

  // The player's targeted spell without an attack roll against a concealed or hidden creature: its flat check,
  // rolled when the spell card lands. (Attack spells get theirs from the attack roll.)
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    const item = msg.item;
    if (!item?.isOfType?.("spell") || !isSpellCard(msg) || item.traits?.has("attack")) return;
    for (const t of msg.author.targets ?? []) {
      const hide = concealmentDC(t.document);
      if (hide) await flat(hide.dc, `${item.name} at ${t.name}, ${hide.why}${hide.why === "hidden" ? "; a spell that needs a target they can see cannot target it" : ""}`, msg.speaker);
    }
  });

  // The player's save spell with no damage (Evil Eye, Enfeeble, Fear) at targeted creatures: the GM client
  // rolls each creature's save from its token's actor against the spell DC when the card lands, and
  // whispers the outcome with the spell's text for that degree, for Claude to apply. A spell with damage
  // gets its saves when its damage is rolled (above).
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoRollSpellSaves")) return;
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    const item = msg.item;
    if (!item?.isOfType?.("spell") || !isSpellCard(msg)) return;
    const save = item.system.defense?.save;
    if (!save?.statistic || Object.keys(item.system.damage ?? {}).length) return;
    const dc = item.spellcasting?.statistic?.dc?.value;
    const uuids = msg.flags?.["pf2e-toolbelt"]?.targetHelper?.targets ?? [];
    const found = uuids.length ? await Promise.all(uuids.map((u) => fromUuid(u))) : [...(msg.author.targets ?? [])].map((t) => t.document);
    const targets = found.filter((t) => t?.actor && !t.actor.testUserPermission(msg.author, "OWNER") && !isDead(t));
    if (!targets.length) return;
    if (!dc) { await gmWhisper(`<b>${item.name}</b>: no spell DC found; roll the ${save.statistic} saves by hand.`); return; }
    // The degree's own entry when the description has one; otherwise the spell's first paragraph, once.
    const lines = [];
    let entries = false;
    for (const target of targets) {
      const r = await target.actor.saves[save.statistic]?.roll({ dc: { value: dc }, skipDialog: true, origin: msg.actor ?? undefined, item });
      const degree = DEGREES[r?.degreeOfSuccess];
      const text = degree ? degreeText(item, degree) : "";
      if (text) entries = true;
      lines.push(`${target.name} ${save.statistic} ${r?.total ?? "?"} vs DC ${dc}, ${degree ?? "not rolled"}${text ? `: ${text}` : ""}`);
    }
    const summary = entries ? "" : ` Spell: ${plainText((item.system.description?.value ?? "").split(/<hr|<\/p>/)[0])}`;
    await gmWhisper(`<b>${item.name}</b> saves rolled. ${lines.join("; ")}.${summary} Apply what each degree does.`);
  });

  // Snagging Strike: posting the action card arms it (or SoloGM.snag(pc)); the PC's next Strike that
  // hits makes the target off-guard until the start of that PC's next turn.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM) return;
    const actor = msg.actor;
    if (!actor) return;
    if (msg.item?.slug === "snagging-strike" && !msg.flags?.pf2e?.context?.type) { snagArmed.add(actor.id); return; }
    const ctx = msg.flags?.pf2e?.context;
    if (ctx?.type !== "attack-roll" || !snagArmed.has(actor.id)) return;
    snagArmed.delete(actor.id);
    if (!HIT.has(ctx.outcome) || !ctx.target?.token) return;
    const target = await fromUuid(ctx.target.token);
    if (!target?.actor) return;
    const had = target.actor.hasCondition?.("off-guard");
    if (!had) await target.actor.increaseCondition("off-guard");
    if (game.combat) {
      const list = game.combat.getFlag(MODULE, "snagged") ?? [];
      list.push({ by: actor.id, target: target.uuid, added: !had });
      await game.combat.setFlag(MODULE, "snagged", list);
    }
    await gmWhisper(`<b>Snagging Strike</b>: ${target.name} is off-guard until the start of ${actor.name}'s next turn.`);
  });
  Hooks.on("updateCombat", async (combat, changes) => {
    if (game.user !== game.users.activeGM || !("turn" in changes || "round" in changes)) return;
    await expireBarriers(combat);
    const list = combat.getFlag(MODULE, "snagged") ?? [];
    const now = combat.combatant?.actor?.id;
    if (!list.some((e) => e.by === now)) return;
    // An entry prolonged (SoloGM.prolong) skips that many of the PC's turn starts before it ends.
    const keep = [];
    for (const e of list) {
      if (e.by !== now) { keep.push(e); continue; }
      if (e.skip > 0) { keep.push({ ...e, skip: e.skip - 1 }); continue; }
      const t = await fromUuid(e.target);
      if (e.added && t?.actor?.hasCondition?.("off-guard")) await t.actor.decreaseCondition("off-guard", { forceRemove: true });
    }
    await combat.setFlag(MODULE, "snagged", keep);
  });

  // A player's Demoralize from their sheet or HUD: the target gets the 10-minute immunity to that PC's
  // Demoralize. If it was already immune, the GM is told the attempt does nothing.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    const ctx = msg.flags?.pf2e?.context;
    if (!ctx?.options?.includes?.("action:demoralize") || !ctx.target?.token || !ctx.outcome) return;
    const target = await fromUuid(ctx.target.token);
    const source = msg.actor;
    if (!target?.actor || !source) return;
    if (!(await addDemoralizeImmunity(target.actor, source)))
      await gmWhisper(`<b>Demoralize</b>: ${target.name} was already immune to ${source.name}'s Demoralize; this one has no effect.`);
  });

  // PF2e runs removeAfterRoll after check rolls only, so an effect whose damage bonus is spent by one
  // damage roll (Triangular Teeth's +2) stays and counts again. When a damage roll used such a bonus,
  // the GM client deletes the effect it came from, as PF2e does after a check.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.flags?.pf2e?.context?.type !== "damage-roll") return;
    const spent = new Map();
    for (const m of msg.flags.pf2e.modifiers ?? []) {
      if (!m?.source || m.enabled === false) continue;
      const effect = fromUuidSync(m.source);
      if (!effect?.isOfType?.("effect") || !effect.actor) continue;
      const rule = (effect.system.rules ?? []).find((r) => r.key === "FlatModifier" && r.removeAfterRoll && (!r.slug || r.slug === m.slug));
      if (rule) spent.set(effect.uuid, effect);
    }
    for (const effect of spent.values()) {
      await effect.delete();
      await gmWhisper(`<b>${effect.name}</b> on ${effect.actor.name}: spent by this damage roll, removed.`);
    }
  });

  // A player's attack on a concealed or hidden creature gets its flat check, rolled publicly
  // by the GM client right after the attack roll lands. PF2e rolls none.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM) return;
    const ctx = msg.flags?.pf2e?.context;
    // A hero point reroll keeps the flat check the first roll already made.
    if (ctx?.type !== "attack-roll" || ctx.isReroll || msg.author?.isGM || !ctx.target?.token) return;
    const target = await fromUuid(ctx.target.token);
    const hide = target && concealmentDC(target);
    if (hide) await flat(hide.dc, `${target.name} is ${hide.why}`, msg.speaker);
  });

  game.settings.register(MODULE, "pauseOnNewDoor", {
    name: "Pause when a player first opens a door",
    hint: "The game pauses so the GM can describe what lies beyond. Doors flagged seen do not pause.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
  });
  Hooks.on("updateWall", onDoorOpened);

  // A sustained area spell's area stays on the map as a mark. PF2e places an area as a Region, and PF2e
  // Toolbelt's Template Helper removes it once it has picked the targets, so the GM client copies it
  // first. The copy has no area flags, so the Template Helper leaves it alone; it goes with
  // mark(name, null) or the encounter's end.
  Hooks.on("createRegion", async (region) => {
    if (game.user !== game.users.activeGM || !region.isEffectArea) return;
    const origin = region.flags.pf2e?.origin;
    const item = origin?.uuid ? await fromUuid(origin.uuid).catch(() => null) : null;
    if (!item?.system?.duration?.sustained) return;
    const label = item.name;
    const s = region.parent, g = s.grid.size;
    await markNamed(s, label)?.delete();
    const { _id, flags, ...data } = region.toObject();
    await s.createEmbeddedDocuments("Region", [{ ...data, displayMeasurements: false, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, flags: { [MODULE]: { label } } }]);
    const { x, y } = region.shapes[0];
    await gmWhisper(`<b>${label}</b> marked on the map at [${Math.floor(x / g)}, ${Math.floor(y / g)}]; SoloGM.mark("${label}", [x, y]) moves it and SoloGM.mark("${label}", null) removes it.`);
  });

  game.settings.register(MODULE, "autoHeroPoint", {
    name: "Submit the Workbench hero point dialog",
    hint: "For a table using Workbench's hero point timer (a house rule): awards the preselected random PC and restarts the timer as soon as the dialog opens, so it never blocks the GM canvas.",
    scope: "world",
    config: true,
    type: Boolean,
    default: false,
  });
  Hooks.on("renderDialogV2", (app) => { if (game.settings.get(MODULE, "autoHeroPoint")) submitHeroPointDialog(app); });

  const api = { sync, state, tok, distance, assertTurn, move, reach, perceive, markTerrain, terrainMap, setTargets, strike, cast, applyEffect, applyRoll, endTurn, unpause, endEncounter, announce, holder, clearHold,
    turn, resume, lastTurn, continueTurn, applyHeld, undoDamage, reactionStrike, requestRoll, waitForRoll, waitForInitiative, flat, condition, persistent, clock, advance, post, narrate, mark, cardStatus, roll, secret, search,
    approach, perceiveLines, explore, save, area, demoralize, prolong, identify, sell, buy, give, coins, resources, heroPoint, snag, barrier, barrierHit,
    addTrigger, armRegion, addDetectAround, triggers, rearm, retire, removeTrigger, markDoorsSeen, regionSquares, rest, unseen, immunityFrom };
  game.modules.get(MODULE).api = api;
  globalThis.SoloGM = api;

  // Creature AC and DCs stay hidden from the player. PF2e shows them on the player's attack and check
  // cards (with the margin, "hit by +1") only when its "Show DCs" setting is on; the GM is told if it is.
  if (game.settings.get("pf2e", "metagame_showDC"))
    gmWhisper(`<b>PF2e "Show DCs" is on</b>: the player's attack and check cards show each creature's AC and DCs and the margin. Turn it off in PF2e's Metagame settings to keep them hidden.`);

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

// PF2e Toolbelt's Target Helper still calls game.dice3d.animateRoll, which Dice So Nice 6 removed.
// Without it, a player's save button throws and nothing rolls. Map the old call onto showForRoll.
function shimAnimateRoll() {
  const dice = game.dice3d;
  if (!dice || typeof dice.animateRoll === "function") return;
  dice.animateRoll = async (roll, { author } = {}) => {
    try {
      const real = roll instanceof Roll ? roll : roll?.dice?.length ? Roll.fromTerms(roll.dice) : null;
      if (real) await dice.showForRoll(real, game.users.get(author) ?? game.user, true);
    } catch (err) {
      console.warn("solo-gm | animateRoll shim", err);
    }
    return true;
  };
}
Hooks.once("ready", shimAnimateRoll);

// Dice So Nice stays off on the Gamemaster client: its "enabled" client setting does not stop
// it rendering, and a crash there stalls Toolbelt save requests from the player's client.
function silenceGmDice() {
  if (game.user.isGM && game.dice3d) game.dice3d.isEnabled = () => false;
}
Hooks.once("ready", silenceGmDice);
Hooks.once("diceSoNiceReady", () => setTimeout(silenceGmDice, 0));
Hooks.once("diceSoNiceReady", () => setTimeout(shimAnimateRoll, 0));
