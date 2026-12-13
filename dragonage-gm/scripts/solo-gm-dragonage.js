// Solo GM Helpers for the Dragon Age RPG — called by Claude from the GM client through the Foundry API, for a
// solo Dragon Age game on the dragonage (AGE System) game system. A port of Solo GM Helpers (PF2e) and
// Solo DM Helpers 5E to AGE: tests are 3d6 with the Dragon Die, attacks are tests against Defense,
// doubles on a success give stunt points, and a turn is a major and a minor action or two minor actions.
// The system does the rolling, stunts, damage and conditions; these helpers drive it for the creatures,
// keep the turn honest, and wait on the player's own rolls.
// Every action helper syncs the canvas first: a GM tab running in the background stalls canvas
// animations, so token positions read stale until the ticker is pumped.

const MODULE = "solo-gm-dragonage";
const SYSTEM = "dragonage";

// A step that cannot run as written; turn() skips it with a line and goes on. replan: the rest of the
// turn depends on it, so turn() stops there unended and Claude chooses another action.
class StepSkip extends Error {
  constructor(message, { replan = false } = {}) {
    super(message);
    this.replan = replan;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The dragonage system's own modules (dice, combat, stunts, effects...), as the system publishes them.
function DA() {
  const d = game.dragonage;
  if (!d?.dice || !d?.combat) throw new Error("The dragonage system's API (game.dragonage) is missing: is this a Dragon Age RPG world?");
  return d;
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

// A token on the active scene by its token name or its actor's name ("Duran" or "Duran Aeducan"):
// exact names first, then names that start with the given text.
function tok(name) {
  if (name && typeof name !== "string") return name.document ?? name;
  const tokens = scene().tokens.contents;
  const pick = (list, what) => {
    if (list.length === 1) return list[0];
    if (list.length > 1) throw new Error(`"${name}" ${what} ${list.map((t) => t.name).join(", ")}; give the token name`);
    return null;
  };
  const low = String(name).toLowerCase();
  return pick(tokens.filter((t) => t.name === name), "names more than one token:")
    ?? pick(tokens.filter((t) => t.actor?.name === name), "is the actor of")
    ?? pick(tokens.filter((t) => t.name.toLowerCase().startsWith(low) || t.actor?.name.toLowerCase().startsWith(low)), "matches")
    ?? (() => { throw new Error(`No token "${name}" on ${scene().name}`); })();
}

// Party side: every player-owned token, the AI-played companion included.
function isParty(tokenDoc) {
  return tokenDoc.actor?.hasPlayerOwner ?? false;
}

// The player's to play: party tokens except an actor flagged solo-gm-dragonage.aiPlayed, which Claude runs
// (a GM-run companion such as a Warden travelling with the party).
function isPlayers(tokenDoc) {
  return isParty(tokenDoc) && !tokenDoc.actor.getFlag(MODULE, "aiPlayed");
}

function gridPos(tokenDoc) {
  const g = scene().grid.size;
  return [Math.round(tokenDoc.x / g), Math.round(tokenDoc.y / g)];
}

// Yards between two tokens, edge to edge (adjacent is one square: 2 yards on the book's grid).
function distance(a, b) {
  return footprintDistance(footprint(tok(a)), footprint(tok(b)));
}

// ---------------------------------------------------------------------------
// Abilities and tests. A test is written the book's way: "Constitution (Stamina)", "Perception (Seeing)",
// "Willpower (Self-Discipline)", or just "Cunning"; ability names may be shortened ("Con (Stamina)", "cons").

const ABILITY_NAMES = { comm: "Communication", cons: "Constitution", cunn: "Cunning", dext: "Dexterity", magi: "Magic", perc: "Perception", stre: "Strength", will: "Willpower" };

function abilityKey(text) {
  const t = String(text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (ABILITY_NAMES[t]) return t;
  for (const [k, name] of Object.entries(ABILITY_NAMES)) if (name.toLowerCase() === t || name.toLowerCase().startsWith(t) || t.startsWith(name.toLowerCase())) return k;
  const abbr = { com: "comm", con: "cons", cun: "cunn", dex: "dext", mag: "magi", per: "perc", str: "stre", wil: "will" }[t.slice(0, 3)];
  return abbr ?? null;
}

// "Constitution (Stamina)" -> {ability: "cons", focus: "Stamina", label}. "Perception (Hearing or Seeing)"
// keeps both focuses; the best one the character has counts.
function testSpec(spec) {
  if (spec && typeof spec === "object") {
    const ability = abilityKey(spec.ability);
    if (!ability) throw new Error(`"${spec.ability}" is not one of the eight abilities`);
    return { ability, focus: spec.focus ?? "", label: spec.label ?? `${ABILITY_NAMES[ability]}${spec.focus ? ` (${spec.focus})` : ""}` };
  }
  const m = String(spec ?? "").trim().match(/^([A-Za-z]+)\s*(?:\(([^)]*)\))?/);
  const ability = abilityKey(m?.[1]);
  if (!ability) throw new Error(`"${spec}" is not a test: write it as "Constitution (Stamina)" or "Cunning"`);
  const focus = (m[2] ?? "").trim();
  return { ability, focus, label: `${ABILITY_NAMES[ability]}${focus ? ` (${focus})` : ""}` };
}

// The focus item the actor has among the focuses named ("Hearing or Seeing"), the best one.
function focusFor(actor, ability, focusText) {
  if (!focusText) return null;
  return DA().requestTest?.bestFocus?.(actor, ability, focusText)
    ?? actor.items.find((i) => i.type === "focus" && i.system.ability === ability && i.name.toLowerCase() === String(focusText).toLowerCase()) ?? null;
}

// ---------------------------------------------------------------------------
// Conditions and effects as the dragonage system keeps them: conditions are status effects on the actor
// (actor.statuses: prone, stunned, dying, defending...), and spells, stunts and talents add Active Effects.

function statusLabel(id) {
  const s = CONFIG.statusEffects.find((e) => e.id === id);
  return s ? game.i18n.localize(s.name ?? s.label ?? id) : id;
}

function hasStatus(actor, id) {
  return !!actor?.statuses?.has(id);
}

function conditionsOf(actor) {
  if (!actor) return [];
  return [...(actor.statuses ?? [])].map(statusLabel);
}

// Temporary effects that are not plain conditions (spells, stunts, talents in use).
function effectsOf(actor) {
  if (!actor) return [];
  return [...(actor.appliedEffects ?? actor.effects ?? [])]
    .filter((e) => !e.statuses?.size && !e.disabled && !e.transfer)
    .map((e) => e.name);
}

function hpOf(actor) {
  return actor?.system?.health ?? null;
}

function barrierOf(actor) {
  return Math.max(0, Number(actor?.getFlag?.(SYSTEM, "barrier")) || 0);
}

function summarize(tokenDoc) {
  const a = tokenDoc.actor;
  const hp = hpOf(a);
  const mana = a?.system?.mana;
  const combatant = game.combat?.combatants.find((c) => c.tokenId === tokenDoc.id);
  const dying = hasStatus(a, "dying") ? `dying, ${Math.max(0, (a.system.dyingMax ?? 2) - (a.system.dying?.rounds ?? 0))} rounds left` : null;
  return {
    name: tokenDoc.name,
    pc: isParty(tokenDoc),
    ai: isParty(tokenDoc) && !isPlayers(tokenDoc),
    hp: hp ? `${hp.value}/${hp.max}${barrierOf(a) ? ` +${barrierOf(a)} barrier` : ""}` : null,
    mana: mana?.max ? `${mana.value}/${mana.max}` : null,
    conditions: conditionsOf(a),
    effects: effectsOf(a),
    dying,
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
// The turn's actions, kept by the helpers because the system does not count them: a turn is one major
// action and one minor action, or two minor actions (Chapter 2, Taking Actions). Movement comes from the
// action that moves: Move (minor) up to Speed, Run (major) up to double Speed, Charge (major) up to half
// Speed and then a melee attack. Keyed by combat, round and turn, so a new turn starts fresh.

const turnStates = new Map();

function turnKey() {
  const c = game.combat;
  return c ? `${c.id}:${c.round}:${c.turn}` : "none";
}

function turnState(tokenDoc) {
  const key = `${turnKey()}:${tokenDoc.id}`;
  if (!turnStates.has(key)) {
    if (turnStates.size > 200) turnStates.clear();
    turnStates.set(key, { major: null, minors: [], free: [], moved: 0, attacks: 0 });
  }
  return turnStates.get(key);
}

// Spends a major or minor action (or a free action, which costs nothing) for what a step does.
// A second major action, or a third action, in one turn is refused.
function spend(tokenDoc, as, what) {
  if (!game.combat) return;
  const ts = turnState(tokenDoc);
  if (!as || as === "free") { ts.free.push(what); return; }
  if (as === "major") {
    if (ts.major) throw new StepSkip(`${tokenDoc.name} already took its major action this turn (${ts.major})`, { replan: true });
    if (ts.minors.length >= 2) throw new StepSkip(`${tokenDoc.name} already took two minor actions this turn (${ts.minors.join(", ")}): no major action left`, { replan: true });
    ts.major = what;
    return;
  }
  if (as === "minor") {
    const max = ts.major ? 1 : 2;
    if (ts.minors.length >= max) throw new StepSkip(`${tokenDoc.name} has no minor action left this turn (${[ts.major, ...ts.minors].filter(Boolean).join(", ")})`, { replan: true });
    ts.minors.push(what);
    return;
  }
  throw new StepSkip(`"${as}" is not major, minor or free`);
}

function actionsLeft(tokenDoc) {
  if (!game.combat) return { major: true, minors: 2 };
  const ts = turnState(tokenDoc);
  const major = !ts.major && ts.minors.length <= 1;
  return { major, minors: (ts.major ? 1 : 2) - ts.minors.length };
}

function economyLine(tokenDoc) {
  if (!game.combat) return "";
  const ts = turnState(tokenDoc);
  const left = actionsLeft(tokenDoc);
  return `major: ${ts.major ?? (left.major ? "unused" : "none left")}; minor: ${ts.minors.length ? ts.minors.join(", ") : "none used"}${left.minors ? ` (${left.minors} left)` : ""}; moved ${ts.moved} yd`;
}

// ---------------------------------------------------------------------------
// Terrain. Adventure maps carry no terrain data, so difficult terrain and water are marked per square on
// the scene flag flags.solo-gm-dragonage.terrain = {"x,y": "difficult" | "water"}. Both cost double;
// water also calls for Dexterity (Swimming) tests, which Claude asks for.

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
// Grid distance. The book puts 2 yards in each square (Chapter 2, Using Battle Maps). A scene measured in
// yards or metres uses its own grid distance; a scene left in feet (Foundry's default) is read as 2 yards a
// square. The "Yards per square" setting overrides both. Diagonals follow Foundry's "Grid Diagonals" setting.

function yardsPerSquare(s = scene()) {
  let override = 0;
  try { override = Number(game.settings.get(MODULE, "yardsPerSquare")) || 0; } catch { override = 0; }
  if (override > 0) return override;
  const units = String(s.grid?.units ?? "").trim().toLowerCase();
  const d = Number(s.grid?.distance) || 0;
  if (d > 0 && /^(y|yd|yds|yard|yards|m|meter|meters|metre|metres)$/.test(units)) return d;
  return 2;
}

function diagonalRule() {
  const D = CONST.GRID_DIAGONALS ?? {};
  let d = canvas?.grid?.diagonals;
  if (d === undefined) { try { d = game.settings.get("core", "gridDiagonals"); } catch { d = 0; } }
  if (d === D.ALTERNATING_1 || d === D.EXACT || d === D.APPROXIMATE) return "1-2";
  if (d === D.ALTERNATING_2) return "2-1";
  if (d === D.RECTILINEAR || d === D.ILLEGAL) return "none";
  return "1";
}

// Squares for a gap of dx by dy squares under the diagonal rule.
function squaresFor(dx, dy, rule = diagonalRule()) {
  const diag = Math.min(dx, dy), straight = Math.max(dx, dy) - diag;
  if (rule === "1") return straight + diag;
  if (rule === "1-2") return straight + diag + Math.floor(diag / 2);
  if (rule === "2-1") return straight + diag + Math.ceil(diag / 2);
  return dx + dy;
}

function yardsOf(dx, dy, rule = diagonalRule(), yps = yardsPerSquare()) {
  return squaresFor(dx, dy, rule) * yps;
}

// Squares between the nearest squares of two footprints, across and down (adjacent is 1).
function footprintGap(a, b) {
  return {
    dx: Math.max(0, b.x - (a.x + a.w - 1), a.x - (b.x + b.w - 1)),
    dy: Math.max(0, b.y - (a.y + a.h - 1), a.y - (b.y + b.h - 1)),
  };
}

// Yards between the nearest squares of two footprints (adjacent is one square).
function footprintDistance(a, b) {
  const { dx, dy } = footprintGap(a, b);
  return yardsOf(dx, dy);
}

// Adjacent for a melee attack: a foe 2 yards away or closer counts as adjacent. The squares next
// to a creature, diagonals included, are always adjacent; on a finer grid, anything within 2 yards is.
function adjacent(a, b, reachYards = 2) {
  const { dx, dy } = footprintGap(a, b);
  if (Math.max(dx, dy) <= 1 && reachYards >= 2) return true;
  return footprintDistance(a, b) <= reachYards;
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

// A dead creature: the dead status, a defeated combatant, or an adversary (not a PC) at 0 Health.
function isDead(t) {
  return hasStatus(t.actor, "dead") || !!game.combat?.combatants.find((c) => c.tokenId === t.id)?.defeated
    || (hpOf(t.actor)?.max > 0 && hpOf(t.actor).value <= 0 && !isParty(t));
}

// A PC at 0 Health (dying or knocked out).
function isDown(t) {
  const hp = hpOf(t.actor);
  return (hp?.max > 0 && hp.value <= 0) || hasStatus(t.actor, "dying") || hasStatus(t.actor, "unconscious");
}

function isIncapacitated(actor) {
  return ["helpless", "paralyzed", "stunned", "asleep", "unconscious", "dying", "dead"].some((s) => hasStatus(actor, s));
}

function isHostile(mover, other) {
  return isParty(mover) !== isParty(other);
}

// ---------------------------------------------------------------------------
// Reach: the real cost for a creature to get somewhere, routed around walls and enemies, in yards, with
// difficult terrain and water at double cost. A hostile creature's space blocks; an ally's can be passed
// through but not ended in. A flier's route ignores terrain (walls still block).

function speedsOf(actor) {
  const s = actor?.system ?? {};
  const fly = Number(s.flySpeed) || 0;
  return { walk: Math.max(0, Number(s.speed) || 0), fly };
}

// Least-cost route from the mover's square to the goal, or null when nothing is reachable within maxYards.
// share: the mover may end in a square an ally occupies. visit: called with each square reached.
function route(mover, goalTest, { maxYards = 200, mode = "walk", share = false, visit } = {}) {
  const s = scene();
  const rule = diagonalRule();
  const yps = yardsPerSquare(s);
  const terrain = terrainMap(s);
  const start = footprint(mover);
  const cols = Math.ceil(s.dimensions.width / s.grid.size);
  const rows = Math.ceil(s.dimensions.height / s.grid.size);
  // Dead creatures are no obstacle, and a PC's route ignores creatures GM-hidden from the party.
  const others = s.tokens.contents.filter((t) => t.id !== mover.id && !isDead(t) && !(isParty(mover) && t.hidden));
  const blocked = new Set(), occupied = new Set();
  for (const o of others) {
    const fp = footprint(o);
    const passable = !isHostile(mover, o) || isIncapacitated(o.actor);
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
    if (mode !== "fly") for (const k of footSquares(x, y)) {
      if (terrain[k] === "difficult") difficult = true;
      if (terrain[k] === "water") water = true;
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
      const base = stepBase(diagonal, p, rule) * yps;
      const { difficult, water } = stepCost(nx, ny);
      const nd = d + base * (difficult || water ? 2 : 1);
      if (nd > maxYards) continue;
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
  return { squares, mode, ...pathCost(squares, stepCost, mode, rule, yps) };
}

// Squares a single step costs: 1, or under an alternating diagonal rule 1 or 2 by parity.
function stepBase(diagonal, p, rule) {
  if (!diagonal) return 1;
  if (rule === "1-2") return p ? 2 : 1;
  if (rule === "2-1") return p ? 1 : 2;
  return 1;
}

// Yards along a path of squares, split into runs on land, in difficult terrain, in water and in the air.
function pathCost(squares, stepCost, mode, rule = diagonalRule(), yps = yardsPerSquare()) {
  const runs = [];
  let yards = 0, p = 0;
  for (let i = 1; i < squares.length; i++) {
    const [ax, ay] = squares[i - 1], [bx, by] = squares[i];
    const diagonal = ax !== bx && ay !== by;
    const base = stepBase(diagonal, p, rule) * yps;
    if (diagonal) p = 1 - p;
    const { difficult, water } = stepCost(bx, by);
    const kind = mode === "fly" ? "fly" : water ? "water" : difficult ? "difficult" : "land";
    const cost = base * (difficult || water ? 2 : 1);
    yards += cost;
    if (runs.at(-1)?.kind === kind) runs.at(-1).yards += cost;
    else runs.push({ kind, yards: cost });
  }
  return { yards, runs };
}

// The step cost function route() uses, for costing part of a route afterwards.
function stepCostFor(mover, mode) {
  const terrain = terrainMap();
  const w = Math.max(1, Math.round(mover.width)), h = Math.max(1, Math.round(mover.height));
  return (x, y) => {
    let difficult = false, water = false;
    if (mode !== "fly") for (let dx = 0; dx < w; dx++)
      for (let dy = 0; dy < h; dy++) {
        const t = terrain[`${x + dx},${y + dy}`];
        if (t === "difficult") difficult = true;
        if (t === "water") water = true;
      }
    return { difficult, water };
  };
}

// How far one action carries a creature: Move is its Speed (half while it stands up from prone or is
// prone), Run is double its Speed (not while prone), Charge is half its Speed.
function actionYards(tokenDoc, how = "move", mode = "walk") {
  const sp = speedsOf(tokenDoc.actor);
  const speed = mode === "fly" ? sp.fly : sp.walk;
  const prone = hasStatus(tokenDoc.actor, "prone");
  if (how === "run") return prone ? 0 : speed * 2;
  if (how === "charge") return Math.floor(speed / 2);
  return prone ? Math.floor(speed / 2) : speed;
}

function bestRoute(t, goalTest, opts = {}) {
  const walk = route(t, goalTest, opts);
  const fly = speedsOf(t.actor).fly && (hasStatus(t.actor, "flying") || hasStatus(t.actor, "circling") || hasStatus(t.actor, "flyingHigh")) ? route(t, goalTest, { ...opts, mode: "fly" }) : null;
  return fly && (!walk || fly.yards < walk.yards) ? fly : walk;
}

// Measures how a creature gets to a target (token name: adjacent to it) or a square ([x, y]): yards, the
// route, and which action covers it (Move, Run, or more than one turn). Answers before any chase is narrated.
// within: yards from the target that count (a ranged attacker's short range), instead of adjacent.
function reach(moverName, goal, { within } = {}) {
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
    goalTest = within ? (fp) => footprintDistance(fp, tfp) <= within && !wallBetween(center(fp), center(tfp), "sight")
      : (fp) => adjacent(fp, tfp) && !wallBetween(center(fp), center(tfp));
    goalLabel = within ? `within ${within} yd of ${target.name} with a clear line` : `adjacent to ${target.name}`;
  }
  const res = bestRoute(mover, goalTest);
  const out = { mover: mover.name, goal: goalLabel, speed: speeds.walk, ...(speeds.fly ? { flySpeed: speeds.fly } : {}), from: gridPos(mover) };
  if (!res) return { ...out, reachable: false, why: "no route within 200 yards (walls, enemies or terrain)" };
  const runText = res.runs.map((r) => `${r.yards} yd ${r.kind === "water" ? "through water (double cost; Dexterity (Swimming) as the GM rules)" : r.kind === "fly" ? "flying" : r.kind === "difficult" ? "through difficult terrain (double cost)" : "on land"}`).join(", then ");
  const move = actionYards(mover, "move", res.mode), run = actionYards(mover, "run", res.mode), charge = actionYards(mover, "charge", res.mode);
  const left = actionsLeft(mover);
  return {
    ...out,
    yards: res.yards,
    with: res.yards === 0 ? "already there" : res.yards <= move ? "a Move (minor action)" : res.yards <= run ? "a Run (major action)" : res.yards <= move * 2 ? "two Moves (both minor actions)" : "more than one turn",
    chargeable: !Array.isArray(goal) && res.yards <= charge,
    ...(game.combat ? { actionsLeft: `${left.major ? "major and " : ""}${left.minors} minor` } : {}),
    route: runText || "already there",
    path: res.squares,
  };
}

// The squares a creature can end on within `yards` nearest a square it cannot get to.
function nearestOpen(t, x, y, yards) {
  const best = new Map();
  route(t, () => false, { maxYards: yards, visit: (sx, sy, d, ok) => {
    const k = `${sx},${sy}`;
    if (ok && !(best.get(k) <= d)) best.set(k, d);
  } });
  const near = [...best].map(([k, d]) => ({ k, d, off: Math.hypot(...k.split(",").map((v, i) => v - [x, y][i])) }))
    .sort((a, b) => a.off - b.off).slice(0, 4);
  return near.map((n) => `${n.k} (${n.d} yd)`).join(", ") || "none";
}

// Press the Attack (minor action): a PC who struck a creature in melee and declared it may follow that
// creature when it moves away. Recorded on the presser's actor until the start of their next turn.
async function pressTheAttack(presser, target) {
  const p = tok(presser), t = tok(target);
  if (target === null) { await p.actor.unsetFlag(MODULE, "pressing"); return `${p.name} no longer presses the attack`; }
  await p.actor.setFlag(MODULE, "pressing", { token: t.id, round: game.combat?.round ?? null, turn: game.combat?.turn ?? null });
  return `${p.name} presses the attack on ${t.name}: if it moves away before ${p.name}'s next turn, ${p.name} may follow up to their Speed`;
}

// Party tokens pressing the attack on the mover whose adjacency the path leaves.
function pressedBy(mover, squares) {
  if (!squares?.length || squares.length < 2) return [];
  const w = Math.max(1, Math.round(mover.width)), h = Math.max(1, Math.round(mover.height));
  const out = [];
  for (const o of scene().tokens.contents) {
    if (o.id === mover.id || !isHostile(mover, o) || isDead(o) || isIncapacitated(o.actor)) continue;
    const press = o.actor?.getFlag(MODULE, "pressing");
    if (press?.token !== mover.id) continue;
    const ofp = footprint(o);
    const first = { x: squares[0][0], y: squares[0][1], w, h }, last = { x: squares.at(-1)[0], y: squares.at(-1)[1], w, h };
    if (adjacent(ofp, first) && !adjacent(ofp, last)) out.push({ name: o.name, doc: o });
  }
  return out;
}

// Moves a creature on its turn along a wall-aware route, as one action: a Move (minor; standing up first
// when prone, at half Speed) or with run: true a Run (major, double Speed). A move longer than the action
// covers is refused, with the nearest squares it can reach.
async function move(name, x, y, why = "", { share = false, run = false, as } = {}) {
  const t = assertTurn(name);
  const how = run ? "run" : "move";
  const g = scene().grid.size;
  const goal = (fp) => fp.x === x && fp.y === y;
  const res = bestRoute(t, goal, { share });
  const mode = res?.mode ?? "walk";
  const max = actionYards(t, how, mode);
  if (run && hasStatus(t.actor, "prone")) throw new StepSkip(`${t.name} is prone and cannot Run: a Move stands it up (at half Speed)`, { replan: true });
  if (!res) throw new StepSkip(`${t.name} has no route to ${x},${y}: walls or closed doors are in the way. Nearest squares it can reach with a ${run ? "Run" : "Move"} (${max} yd): ${nearestOpen(t, x, y, max)}`, { replan: true });
  if (res.yards > max) {
    throw new StepSkip(`${t.name} needs ${res.yards} yd to reach ${x},${y}; a ${run ? "Run" : "Move"} covers ${max} yd${run ? "" : " (a Run doubles its Speed)"}. Nearest squares it can reach: ${nearestOpen(t, x, y, max)}`, { replan: true });
  }
  const label = run ? "Run" : hasStatus(t.actor, "prone") ? "Move (stands up)" : "Move";
  spend(t, as ?? (run ? "major" : "minor"), label);
  const pressers = pressedBy(t, res.squares);
  const theirs = pressers.filter((p) => isPlayers(p.doc));
  const prompt = theirs.length ? `${t.name} moves away from ${theirs.map((p) => p.name).join(" and ")}: Press the Attack?` : "";
  const held = await announce(t, `${hasStatus(t.actor, "prone") ? "gets up and " : ""}${run ? "runs" : "moves"}${why ? ` ${why}` : ""}.`, { prompt });
  if (held) return held;
  if (hasStatus(t.actor, "prone")) await t.actor.toggleStatusEffect("prone", { active: false });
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
  if (game.combat) turnState(t).moved += res.yards;
  const others = pressers.filter((p) => !isPlayers(p.doc)).map((p) => p.name);
  return { ...summarize(t), yards: res.yards, action: label, ...(pressers.length ? { pressed: pressers.map((p) => p.name) } : {}), ...(others.length ? { note: `${others.join(", ")} may follow (Press the Attack): Claude moves them` } : {}) };
}

// Moves a creature toward a target on its turn: along the best route, stopping as soon as it is adjacent
// (or within `within` yards with a clear line, for a ranged attacker), or as far as the action carries it.
// run: true uses a Run (major) instead of a Move (minor).
async function approach(name, target, { within, why = "", share = false, run = false, as } = {}) {
  const t = assertTurn(name);
  const tgt = tok(target);
  const tfp = footprint(tgt);
  const goalTest = within ? (fp) => footprintDistance(fp, tfp) <= within && !wallBetween(center(fp), center(tfp), "sight")
    : (fp) => adjacent(fp, tfp) && !wallBetween(center(fp), center(tfp));
  const res = bestRoute(t, goalTest, { share });
  if (!res) throw new StepSkip(`${t.name} has no route to ${tgt.name} within 200 yards`, { replan: true });
  const result = (moved) => {
    const fp = footprint(t);
    return { ...moved, target: tgt.name, yardsToTarget: footprintDistance(fp, tfp), adjacent: adjacent(fp, tfp) && !wallBetween(center(fp), center(tfp)) };
  };
  if (res.squares.length === 1) return result({ ...summarize(t), yards: 0, action: "none (already there)" });
  // The furthest square along the route the action covers, never one a living token stands in.
  const cost = stepCostFor(t, res.mode);
  const left = actionYards(t, run ? "run" : "move", res.mode);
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
    if (pathCost(res.squares.slice(0, k + 1), cost, res.mode).yards > left) continue;
    if (!share && !free(sq)) continue;
    const moved = await move(name, sq[0], sq[1], why || `toward ${tgt.name}`, { share, run, as });
    return moved.held ? moved : result(moved);
  }
  return result({ ...summarize(t), yards: 0, action: "none", note: "no square along the route within its movement" });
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
      // sight-blocking wall. A token without vision of its own leaves the GM client seeing everything,
      // so Foundry's test alone would list rooms behind walls.
      const eye = pc.object.center;
      const clear = (p) => !CONFIG.Canvas.polygonBackends.sight.testCollision(eye, p, { type: "sight", mode: "any" });
      const inSight = (t) => {
        const c = t.object.center, r = t.object.w / 3;
        return [c, { x: c.x - r, y: c.y - r }, { x: c.x + r, y: c.y - r }, { x: c.x - r, y: c.y + r }, { x: c.x + r, y: c.y + r }].some(clear);
      };
      const sees = s.tokens.contents
        .filter((t) => t.id !== pc.id && t.object && !t.hidden)
        .filter((t) => canvas.visibility.testVisibility(t.object.center, { tolerance: t.object.w / 3, object: t.object }) && inSight(t))
        .map((t) => ({ name: t.name, pc: isParty(t), at: gridPos(t), yards: footprintDistance(footprint(pc), footprint(t)) }));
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
      const hiddenInView = s.tokens.contents
        .filter((t) => t.hidden && t.object)
        .filter((t) => canvas.visibility.testVisibility(t.object.center, { tolerance: t.object.w / 3 }) && inSight(t))
        .map((t) => ({ name: t.name, at: gridPos(t), yards: footprintDistance(footprint(pc), footprint(t)) }));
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
    const sees = v.sees.map((s) => `${s.name} ${s.yards} yd`).join(", ") || "nobody";
    const doors = v.doors.map((d) => `${d.state} door at ${d.at.join(",")}`).join(", ");
    const hidden = v.hiddenInView.map((s) => `${s.name} ${s.yards} yd`).join(", ");
    return `${pc} at ${v.at.join(",")} sees ${sees}${doors ? `; ${doors}` : ""}${hidden ? `; GM-hidden in view: ${hidden}` : ""}${v.note ? ` (${v.note})` : ""}`;
  });
}

// The GM client's targets: the system's attack and spell cards read them.
function setTargets(names) {
  const ids = [names].flat().filter(Boolean).map((n) => tok(n).id);
  if (canvas.tokens.setTargets) canvas.tokens.setTargets(ids);
  else {
    for (const t of [...game.user.targets]) t.setTarget(false, { releaseOthers: false });
    for (const id of ids) canvas.tokens.get(id)?.setTarget(true, { releaseOthers: false });
  }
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
// prompt names something they could do here ("Press the Attack?", a prepared action); it is shown in the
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
// Combat through the dragonage system. An attack is the system's own attack roll (a test of the weapon
// group's ability and focus against the target's Defense, with the circumstances it detects), so the card
// in chat is the one a player's attack makes. Doubles on a hit give stunt points equal to the Dragon Die;
// Claude spends them (or the creature's favored stunts are spent for it) through the system's stunt
// resolution, then the damage is rolled and applied with the target's armor by the system.

function rollOf(msg) {
  return msg?.rolls?.[0] ?? null;
}

// The three dice of a test card: two regular and the Dragon Die.
function diceOf(msg) {
  const r = rollOf(msg);
  const regular = r?.dice?.[0]?.results?.map((x) => x.result) ?? [];
  const dragon = r?.dice?.[1]?.results?.[0]?.result ?? msg?.flags?.[SYSTEM]?.dragon ?? null;
  return { regular, dragon, doubles: new Set([...regular, dragon]).size < 3 };
}

function itemNamed(actor, label, { types } = {}) {
  const want = String(label ?? "").toLowerCase();
  const list = actor.items.filter((i) => !types || types.includes(i.type));
  return list.find((i) => i.name.toLowerCase() === want) ?? list.find((i) => i.name.toLowerCase().startsWith(want)) ?? null;
}

// The weapon a creature attacks with: by name, "Arcane Lance", or (none named) its first equipped weapon.
function weaponFor(actor, label) {
  if (label && /^arcane lance$/i.test(String(label))) return "arcane-lance";
  if (label) {
    const w = itemNamed(actor, label, { types: ["weapon"] });
    if (!w) throw new StepSkip(`${actor.name} has no weapon "${label}" (has: ${actor.items.filter((i) => i.type === "weapon").map((i) => i.name).join(", ") || "none"})`, { replan: true });
    return w;
  }
  const list = actor.items.filter((i) => i.type === "weapon");
  const w = list.find((i) => i.system.equipped) ?? list[0];
  if (!w) throw new StepSkip(`${actor.name} has no weapon on its sheet`, { replan: true });
  return w;
}

function weaponLabel(w) {
  return w === "arcane-lance" ? "Arcane Lance" : w.name;
}

// Range check for an attack: a melee attack needs the target adjacent; a ranged attack needs a clear line
// and the target within long range, with -2 beyond short range (Chapter 4, Ranged Weapons).
function rangeOf(a, t, weapon) {
  const afp = footprint(a), tfp = footprint(t);
  const yards = footprintDistance(afp, tfp);
  const ranged = weapon === "arcane-lance" || !!weapon.system.ranged;
  if (!ranged) {
    if (!adjacent(afp, tfp)) return { problem: `${t.name} is ${yards} yd away: a melee attack needs it adjacent (within 2 yards)` };
    if (wallBetween(center(afp), center(tfp))) return { problem: `a wall stands between ${a.name} and ${t.name}` };
    return { ranged, yards, bonus: 0 };
  }
  if (wallBetween(center(afp), center(tfp), "sight")) return { problem: `${a.name} has no line of sight to ${t.name}` };
  const short = weapon === "arcane-lance" ? (a.actor.system.arcaneLanceRange ?? 16) : (weapon.system.effShortRange ?? weapon.system.shortRange ?? 0);
  const long = weapon === "arcane-lance" ? short : (weapon.system.effLongRange ?? weapon.system.longRange ?? short);
  if (short && yards > long) return { problem: `${t.name} is ${yards} yd away, beyond ${weaponLabel(weapon)}'s range (${short}/${long} yd)` };
  return { ranged, yards, bonus: short && yards > short ? -2 : 0, long: short && yards > short };
}

// ---------------------------------------------------------------------------
// Stunts. Chosen by name: ["Mighty Blow", "Knock Prone"], or with points for one that takes them
// ({name: "Skirmish", sp: 2, move: [x, y]} moves the target there, or the attacker with self: true).
// "auto" (the default) spends them as the creature's stat block favors, then on damage. Each stunt once per
// roll. Stunts the system does not apply itself come back as lines for Claude to resolve.

const AUTO_COMBAT = ["Lethal Blow", "Mighty Blow", "Pierce Armor", "Knock Prone", "Defensive Stance"];
const AUTO_SPELL = ["Lethal Spell", "Mighty Spell", "Puissant Casting", "Skillful Casting", "Mana Shield"];
// Stunts the helpers resolve for Claude beyond what the system applies: Lightning Attack (the runner makes
// the extra attack) and Skirmish (with move).
const HANDLED = new Set(["lightning attack", "skirmish"]);

function stuntTables() {
  return DA().stunts?.STUNT_TABLES ?? {};
}

function allowedTables(actor, info) {
  try { return DA().stunts.availableTables(actor, info); } catch { return [info.kind === "spell" ? "spell" : "combat"]; }
}

function findStunt(actor, info, name) {
  const want = String(name).toLowerCase().replace(/[^a-z]/g, "");
  const T = stuntTables();
  for (const id of allowedTables(actor, info)) {
    const s = (T[id] ?? []).find((x) => x.name.toLowerCase().replace(/[^a-z]/g, "") === want || x.id === name);
    if (s) return s;
  }
  return null;
}

// The stat block's favored stunts ("Lightning Attack, Mighty Blow, Lethal Blow (4 SP)"), in order, with a
// cost the stat block gives in parentheses.
function favoredStunts(actor) {
  const text = actor.system?.statBlock?.favoredStunts ?? "";
  return String(text).split(/[,;]|\band\b/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = s.match(/^(.*?)\s*\((\d+)\s*SP\)/i);
    return m ? { name: m[1].trim(), sp: Number(m[2]) } : { name: s.replace(/\(.*?\)/g, "").trim() };
  });
}

// Picks stunts for `points` SP. wanted: a list as above, or "auto". ctx: {target (actor), spellDamage, spellTest}.
function chooseStunts(actor, info, points, wanted = "auto", ctx = {}) {
  const picks = [], notes = [];
  let left = points;
  const used = new Set();
  const add = (s, sp, extra = {}) => {
    if (used.has(s.id)) { notes.push(`${s.name} already chosen (each stunt once per roll)`); return; }
    if (sp > left) { notes.push(`${s.name} costs ${sp} SP, ${left} left: not taken`); return; }
    used.add(s.id);
    picks.push({ stunt: s, sp, ...extra });
    left -= sp;
  };
  if (wanted && wanted !== "auto") {
    for (const w of [wanted].flat()) {
      const spec = typeof w === "string" ? { name: w } : w;
      const s = findStunt(actor, info, spec.name);
      if (!s) { notes.push(`no stunt "${spec.name}" for this roll`); continue; }
      const sp = spec.sp ?? (s.variable ? Math.min(left, s.max ?? left) : s.cost);
      if (s.variable && sp < s.cost) { notes.push(`${s.name} needs at least ${s.cost} SP`); continue; }
      add(s, sp, { spec });
    }
    return { picks, left, notes };
  }
  // auto: the favored stunts the helpers can run, then the defaults for the roll's kind.
  const auto = info.kind === "spell" ? AUTO_SPELL : AUTO_COMBAT;
  const ok = (s) => s && (auto.includes(s.name) || HANDLED.has(s.name.toLowerCase()) && s.name !== "Skirmish" || (s.effect && Object.keys(s.effect).length));
  const order = [...favoredStunts(actor).map((f) => ({ s: findStunt(actor, info, f.name), sp: f.sp })), ...auto.map((n) => ({ s: findStunt(actor, info, n) }))];
  for (const { s, sp } of order) {
    if (!ok(s) || used.has(s.id)) continue;
    const cost = sp ?? s.cost;
    if (cost > left) continue;
    // Skip stunts that do nothing here.
    if (/mighty spell|lethal spell/i.test(s.name) && !ctx.spellDamage) continue;
    if (/puissant casting/i.test(s.name) && !ctx.spellTest) continue;
    if (/pierce armor/i.test(s.name) && !((ctx.target?.system?.armor?.rating ?? ctx.target?.system?.armorRating ?? 0) >= 3)) continue;
    if (/knock prone/i.test(s.name) && (!ctx.target || ctx.target.statuses?.has("prone"))) continue;
    if (/lightning attack/i.test(s.name) && ctx.noLightning) continue;
    const spend = s.variable ? Math.min(left, s.max ?? 3) : cost;
    add(s, spend);
  }
  return { picks, left, notes };
}

// Spends stunts on a roll card through the system (it applies what it can and posts the stunt card), then
// carries out Skirmish moves. Returns what the damage roll needs and lines for the result.
async function spendStunts(message, actor, picks, points) {
  const info = message?.flags?.[SYSTEM]?.stunt ?? { kind: "combat", points };
  const out = { names: [], extraDice: 0, pierce: false, penetrating: false, spellpower: 0, lightning: false, todo: [] };
  if (!picks.length) return out;
  await DA().stunts.resolveStunts({ message, actor, info, picks: picks.map((p) => ({ stunt: p.stunt, sp: p.sp })), points });
  for (const p of picks) {
    const e = p.stunt.effect ?? {};
    out.names.push(`${p.stunt.name} (${p.sp})`);
    if (e.damageDice) out.extraDice += e.damageDice;
    if (e.pierce) out.pierce = true;
    if (e.penetrating) out.penetrating = true;
    if (e.spellpowerPerSP) out.spellpower += Math.min(p.sp, p.stunt.max ?? 3);
    const name = p.stunt.name.toLowerCase();
    if (name === "lightning attack") out.lightning = true;
    else if (name === "skirmish" && p.spec?.move) out.todo.push({ skirmish: p.spec.move, self: !!p.spec.self, yards: p.sp * 2 });
    else if (!Object.keys(e).length && !HANDLED.has(name)) out.todo.push({ resolve: `${p.stunt.name} (${p.sp} SP): ${p.stunt.text}` });
  }
  return out;
}

// Skirmish: moves the target (or the attacker) up to 2 yards per SP, with no wall in the way.
async function skirmish(mover, to, yards) {
  const g = scene().grid.size;
  const from = footprint(mover);
  const d = yardsOf(Math.abs(to[0] - from.x), Math.abs(to[1] - from.y));
  if (d > yards) return `Skirmish: ${mover.name} cannot be moved ${d} yd (the SP buy ${yards} yd); not moved`;
  if (wallBetween(center(from), center({ ...from, x: to[0], y: to[1] }))) return `Skirmish: a wall blocks moving ${mover.name}; not moved`;
  await mover.move({ x: to[0] * g, y: to[1] * g, action: "displace" });
  await sleep(200);
  sync();
  return `Skirmish: ${mover.name} moved to ${to.join(",")}`;
}

// ---------------------------------------------------------------------------
// Damage. Applied through the system: armor (halved by Pierce Armor, ignored by penetrating damage),
// barriers, Spell Shield, the Dying and defeated conditions at 0 Health and talents that act on a hit.

const damageLog = [];

function snapshot(doc) {
  const a = doc.actor;
  return { tokenId: doc.id, name: doc.name, health: a.system.health?.value ?? null, barrier: a.getFlag(SYSTEM, "barrier") ?? null, statuses: [...(a.statuses ?? [])] };
}

async function applyDamageTo(doc, amount, { mode = "normal", source = null, injury = false, label = "" } = {}) {
  const before = snapshot(doc);
  const res = await DA().combat.applyDamage(doc.actor, amount, { mode, source, injury });
  damageLog.push({ ...before, label, at: Date.now() });
  if (damageLog.length > 50) damageLog.shift();
  await sleep(150);
  return { ...summarize(doc), taken: res?.taken ?? null, armor: res?.armor ?? null, ...(res?.absorbed ? { absorbed: res.absorbed } : {}), ...(res?.shielded ? { shielded: true } : {}) };
}

// Deals damage to tokens by hand: a number or a formula ("2d6+3"), {mode: "pierce" | "penetrating"}.
// For hazards, falls, a stunt's damage, an ongoing effect the system does not tick.
async function damage(names, amount, { mode = "normal", label = "Damage", secret = false } = {}) {
  let total = Number(amount);
  if (!Number.isFinite(total)) {
    const r = await new Roll(String(amount)).evaluate();
    await r.toMessage({ speaker: { alias: "GM" }, flavor: label }, { rollMode: secret ? "blindroll" : "publicroll" });
    total = r.total;
  }
  const out = [];
  for (const doc of docsOf(names)) {
    const after = await applyDamageTo(doc, total, { mode, label });
    out.push(`${who(after)} (took ${after.taken ?? "?"} of ${total}${after.armor ? `, armor ${after.armor}` : ""})`);
  }
  return `${label}: ${total}${mode !== "normal" ? ` ${mode}` : ""} -> ${out.join("; ")}`;
}

async function heal(names, amount, { label = "Healing" } = {}) {
  let total = Number(amount);
  if (!Number.isFinite(total)) total = (await new Roll(String(amount)).evaluate()).total;
  const out = [];
  for (const doc of docsOf(names)) {
    const r = await DA().combat.applyHealing(doc.actor, total);
    out.push(`${doc.name} +${r?.healed ?? 0} -> ${who(summarize(doc))}`);
  }
  return `${label}: ${out.join("; ")}`;
}

// Puts a token's Health (and barrier and conditions) back to what they were before the last damage the
// helpers applied to it: a rewind.
async function undoDamage(name) {
  const doc = tok(name);
  const i = damageLog.findLastIndex((d) => d.tokenId === doc.id);
  if (i < 0) return `No damage applied to ${doc.name} by the helpers to undo`;
  const d = damageLog.splice(i, 1)[0];
  await doc.actor.update({ "system.health.value": d.health, ...(d.barrier == null ? {} : { [`flags.${SYSTEM}.barrier`]: d.barrier }) });
  for (const s of ["dying", "dead", "unconscious"]) {
    const had = d.statuses.includes(s);
    if (had !== hasStatus(doc.actor, s)) await doc.actor.toggleStatusEffect(s, { active: had });
  }
  for (const c of game.combat?.combatants.filter((x) => x.tokenId === doc.id) ?? []) if (c.defeated && !d.statuses.includes("dead")) await c.update({ defeated: false });
  return `${doc.name} back to ${who(summarize(doc))} (before ${d.label || "the damage"})`;
}

// ---------------------------------------------------------------------------
// Attacks.
//   attack("Genlock 1", "Duran", "Longsword", {stunts: "auto"})
// Options: aim (spend a minor action to Aim first, +1), charge (the major action is a Charge: move up to half
// Speed toward the target, +1), allOut (All-Out Attack: +1 damage, -1 Defense until its next turn),
// circumstances (extra keys for the system: "heavyCover", "highGround", "unaware"...), bonus, stunts,
// extra (a free attack a stunt gave: no action spent), as ("major" default).

async function attack(attacker, target, label, { stunts = "auto", aim = false, charge = false, allOut = false, circumstances = [], bonus = 0, prompt = "", extra = false, as, outOfTurn = false, noLightning = false, downed = false } = {}) {
  const a = outOfTurn ? creatureTok(attacker) : assertTurn(attacker);
  const t = tok(target);
  const actor = a.actor;
  const weapon = weaponFor(actor, label);
  const name = weaponLabel(weapon);
  if (isDead(t)) throw new StepSkip(`${t.name} is already dead`, { replan: true });
  if (!downed && isParty(t) && isDown(t) && scene().tokens.contents.some((o) => isParty(o) && !isDown(o) && !isDead(o) && o.id !== t.id))
    throw new StepSkip(`${t.name} is down while others stand; creatures don't keep hitting a downed PC (pass downed: true to mean it)`, { replan: true });
  // The Charge comes first: a straight run of up to half Speed that ends adjacent.
  let charged = null;
  if (charge) {
    if (weapon !== "arcane-lance" && weapon.system.ranged) throw new StepSkip("Charge ends in a melee attack", { replan: true });
    if (!adjacent(footprint(a), footprint(t))) {
      const tfp = footprint(t);
      const res = bestRoute(a, (fp) => adjacent(fp, tfp) && !wallBetween(center(fp), center(tfp)));
      const max = actionYards(a, "charge", res?.mode);
      if (!res || res.yards > max) throw new StepSkip(`${t.name} is ${res ? `${res.yards} yd` : "unreachable"} away; a Charge covers ${max} yd (half Speed)`, { replan: true });
      charged = res;
    }
  }
  if (!extra && !outOfTurn) {
    if (aim) spend(a, "minor", "Aim");
    spend(a, as ?? "major", charge ? `Charge (${name})` : allOut ? `All-Out Attack (${name})` : `${weapon !== "arcane-lance" && weapon.system.ranged ? "Ranged" : "Melee"} Attack (${name})`);
  }
  const verb = charge ? "charges" : allOut ? "throws everything into an attack on" : "attacks";
  const held = await announce(a, `${verb} ${t.name}${charge ? "" : ` with ${name}`}.`, { prompt });
  if (held) return held;
  if (charged?.squares.length > 1) {
    const g = scene().grid.size;
    await a.move(charged.squares.slice(1).map(([x, y]) => ({ x: x * g, y: y * g })), { constrainOptions: { ignoreWalls: true, ignoreCost: true } });
    await sleep(300);
    sync();
    const end = charged.squares.at(-1);
    if (gridPos(a)[0] !== end[0] || gridPos(a)[1] !== end[1]) await a.move({ x: end[0] * g, y: end[1] * g, action: "displace" });
    turnState(a).moved += charged.yards;
  }
  const range = rangeOf(a, t, weapon);
  if (range.problem) throw new StepSkip(range.problem, { replan: true });
  if (aim) await actor.toggleStatusEffect("aiming", { active: true });
  setTargets([t]);
  // The circumstances the system detects (outnumbering, shooting into melee, cover set on the scene...).
  let circ = [];
  try { circ = DA().circumstances.detect(actor, { ranged: range.ranged }).keys; } catch { circ = []; }
  const keys = [...new Set([...circ, ...(charge ? ["charge"] : []), ...[circumstances].flat().filter(Boolean)])];
  const choice = { circumstances: keys, ranged: range.ranged };
  const msg = weapon === "arcane-lance"
    ? await DA().dice.arcaneLance(actor, { bonus: bonus + range.bonus, choice })
    : await DA().dice.weaponAttack(actor, weapon, { bonus: bonus + range.bonus, choice });
  if (!msg) throw new StepSkip(`${name}: the system made no attack (see the notification)`, { replan: true });
  if (!extra) turnState(a).attacks++;
  const f = msg.flags?.[SYSTEM] ?? {};
  const hitT = (f.targets ?? []).find((x) => x.uuid === t.actor.uuid) ?? f.targets?.[0];
  const total = rollOf(msg)?.total ?? null;
  const dice = diceOf(msg);
  const hit = !!hitT?.hit;
  const out = { attack: name, target: t.name, outcome: hit ? "hit" : "miss", total, defense: hitT?.defense ?? null, dragon: dice.dragon, doubles: dice.doubles,
    ...(keys.length ? { circumstances: keys } : {}), ...(range.long ? { note: "long range, -2" } : {}) };
  if (allOut) await addUntilNextTurn(actor, "All-Out Attack", [{ key: "system.bonuses.defense", value: -1 }]);
  if (!hit) return out;
  // Stunt points come only with a hit.
  const points = dice.doubles ? (f.stunt?.points ?? dice.dragon) : 0;
  let st = { names: [], extraDice: 0, pierce: false, todo: [] };
  if (points) {
    out.sp = points;
    const ch = chooseStunts(actor, f.stunt ?? { kind: "combat" }, points, stunts, { target: t.actor, noLightning: noLightning || extra });
    st = await spendStunts(msg, actor, ch.picks, points);
    out.stunts = st.names;
    if (ch.left) out.unspent = ch.left;
    if (ch.notes.length) out.stuntNotes = ch.notes;
  }
  if (f.attackOpts?.noDamage) { out.note = "this attack deals no damage"; return out; }
  // Damage: the system's damage roll for this weapon, with the stunts' dice, applied to the target.
  const hitTargets = (f.targets ?? []).filter((x) => x.hit);
  const dmsg = await DA().dice.rollDamage(actor, weapon === "arcane-lance" ? "arcane-lance" : weapon.id, {
    extraDice: st.extraDice, pierce: st.pierce, targets: hitTargets, attackOpts: f.attackOpts ?? null, attackDragon: dice.dragon,
  });
  const dmg = dmsg?.flags?.[SYSTEM]?.damage ?? {};
  let amount = Number(dmg.total) || 0;
  if (allOut) amount += 1;
  out.damage = amount;
  out.mode = dmg.mode ?? "normal";
  const after = await applyDamageTo(t, amount, { mode: out.mode, source: dmg.source ?? null, injury: !!dmg.injury, label: `${a.name}'s ${name}` });
  out.taken = after.taken;
  out.targetAfter = after;
  // Stunts the helpers carry out.
  for (const x of st.todo) {
    if (x.skirmish) (out.riders ??= []).push(await skirmish(x.self ? a : t, x.skirmish, x.yards));
    else (out.toResolve ??= []).push(x.resolve);
  }
  if (st.lightning) out.lightning = true;
  return out;
}

function creatureTok(name) {
  const t = tok(name);
  if (isPlayers(t)) throw new Error(`${t.name} is the player's; Claude does not act for them`);
  return t;
}

// An effect that ends when the creature's next turn starts (the system clears these as turns change).
async function addUntilNextTurn(actor, name, changes, img) {
  const data = DA().effects.effectData({ name, img: img ?? "icons/svg/downgrade.svg", changes, rounds: 1, transfer: false, origin: actor.uuid, flags: { [SYSTEM]: { untilNextTurn: true } } });
  return actor.createEmbeddedDocuments("ActiveEffect", [data]);
}

// ---------------------------------------------------------------------------
// Tests a creature makes: an ability test with the best focus it has, public (its card in chat) or secret
// (whispered to the GM). Opposed tests compare two results; ties go to the higher Dragon Die, then the
// higher ability (Chapter 2, Making an Opposed Test).

async function test(name, spec, { tn = null, bonus = 0, secret = false, label = "" } = {}) {
  const doc = typeof name === "string" ? pcDocsOf(name)[0] : (name.document ?? name);
  const actor = doc.actor;
  const s = testSpec(spec);
  const focus = focusFor(actor, s.ability, s.focus);
  if (secret) {
    const r = await DA().dice.quietTest(actor, s.ability, focus?.name ?? "", { tn, bonus });
    await ChatMessage.create({ speaker: { alias: "Solo GM" }, whisper: gmIds(), content: `<p><b>${doc.name}</b> (secret) ${r.label}${label ? ` for ${label}` : ""}: ${r.total}${tn ? ` vs TN ${tn}, ${r.success ? "success" : "failure"}` : ""} [${r.dice.join(", ")}; Dragon ${r.dragon}${r.doubles ? ", doubles" : ""}]</p>` });
    return { name: doc.name, test: r.label, total: r.total, dragon: r.dragon, doubles: r.doubles, success: r.success, ability: actor.system.abilities?.[s.ability]?.total ?? 0, ...(r.doubles && r.success !== false ? { sp: r.dragon + (actor.system.stuntBonus ?? 0) } : {}) };
  }
  const msg = await DA().dice.abilityTest(actor, s.ability, { focusId: focus?.id ?? null, bonus, tn, ...(label ? { subtitle: label } : {}) });
  const r = rollOf(msg), d = diceOf(msg);
  const success = tn ? r.total >= tn : null;
  return { name: doc.name, test: `${s.label}${focus ? "" : s.focus ? " (no focus)" : ""}`, total: r.total, dragon: d.dragon, doubles: d.doubles, success, ability: actor.system.abilities?.[s.ability]?.total ?? 0, messageId: msg.id,
    ...(msg.flags?.[SYSTEM]?.stunt?.points ? { sp: msg.flags[SYSTEM].stunt.points } : {}) };
}

function beats(a, b) {
  if (a.total !== b.total) return a.total > b.total;
  if (a.dragon !== b.dragon) return a.dragon > b.dragon;
  return (a.ability ?? 0) >= (b.ability ?? 0);
}

// An opposed test between a creature and anyone: the creature's side is rolled here; a side that is one
// of the player's PCs is requested from them and waited for (call again if it comes back waiting).
async function opposed(side1, side2, { secret = false, label = "", timeout = 40, since } = {}) {
  const sides = [side1, side2].map(([who, spec]) => ({ who, spec, doc: pcDocsOf(who)[0] }));
  const results = [];
  const start = since ?? Date.now() - 2000;
  for (const s of sides) {
    if (s.doc.id && isPlayers(s.doc) || (!s.doc.id && s.doc.actor?.hasPlayerOwner && !s.doc.actor.getFlag(MODULE, "aiPlayed"))) {
      const spec = testSpec(s.spec);
      const have = await waitForRoll([s.doc.name], spec.label, { since: start, timeout: 0 });
      if (!have.rolls[s.doc.name]) await requestRoll([s.doc.name], s.spec, { label: label || "Opposed test" });
      const w = await waitForRoll([s.doc.name], spec.label, { since: start, timeout });
      const r = w.rolls[s.doc.name];
      if (!r) return { waiting: s.doc.name, test: spec.label, rolled: results, then: `call opposed again with since: ${start}` };
      results.push({ name: s.doc.name, test: spec.label, total: r.total, dragon: r.dragon, ability: s.doc.actor.system.abilities?.[spec.ability]?.total ?? 0 });
    } else results.push(await test(s.doc, s.spec, { secret, label }));
  }
  const [x, y] = results;
  const winner = beats(x, y) ? x : y;
  return { [x.name]: `${x.test} ${x.total} (Dragon ${x.dragon})`, [y.name]: `${y.test} ${y.total} (Dragon ${y.dragon})`, winner: winner.name, margin: Math.abs(x.total - y.total) };
}

// ---------------------------------------------------------------------------
// Spells. The system's casting roll (Magic and the school's focus against the spell's TN, mana spent
// first, armor strain added), its stunts, then each target's test against the caster's Spellpower, the
// spell's effects on those it takes, and its damage or healing.
//   cast("Apostate", "Winter's Grasp", {targets: ["Duran"], onResist: "half"})
// onResist: what damage a target that passes its test takes ("half", "none" or "full"), from the spell's
// own text; needed when the spell both deals damage and allows a test. mana, extra, choice: the spell's
// mana and choices as the system's cast dialog has them.

function spellTestOf(spell) {
  const text = String(spell.system.test ?? "").trim();
  if (!text || /^none\b/i.test(text)) return null;
  const [lhs, rhs = ""] = text.split(/\s+vs\.?\s+/i);
  const options = lhs.split(/\s+or\s+(?![^(]*\))/i).map((x) => { try { return testSpec(x); } catch { return null; } }).filter(Boolean);
  if (!options.length) return { text, options: [], against: rhs };
  return { text, options, against: rhs.trim(), spellpower: /spellpower/i.test(rhs) };
}

function castAction(spell) {
  const t = String(spell.system.castingTime ?? "").toLowerCase();
  if (/free/.test(t)) return "free";
  if (/minor/.test(t)) return "minor";
  return "major";
}

async function cast(caster, spellName, { targets = [], onResist, mana = null, extra = 0, choice = 0, stunts = "auto", bonus = 0, prompt = "", as, outOfTurn = false } = {}, j = null) {
  const c = outOfTurn ? creatureTok(caster) : assertTurn(caster);
  const actor = c.actor;
  const spell = itemNamed(actor, spellName, { types: ["spell"] });
  if (!spell) throw new StepSkip(`${c.name} has no spell "${spellName}" (has: ${actor.items.filter((i) => i.type === "spell").map((i) => i.name).join(", ") || "none"})`, { replan: true });
  const docs = [targets].flat().filter(Boolean).map((n) => tok(n));
  const st = spellTestOf(spell);
  if (spell.system.damage && !spell.system.healing && st && !onResist && docs.length)
    throw new StepSkip(`${spell.name} deals damage and allows ${st.text}: say what a target that passes takes with onResist: "half", "none" or "full" (from the spell's text)`);
  const live = docs.filter((d) => !isDead(d));
  if (docs.length && !live.length) throw new StepSkip(`${spell.name}: every target is already dead`, { replan: true });
  if (!outOfTurn) spend(c, as ?? castAction(spell), `Cast ${spell.name}`);
  const held = await announce(c, `begins casting ${spell.name}${live.length ? ` at ${live.map((d) => d.name).join(", ")}` : ""}.`, { prompt });
  if (held) return { ...held, spell: spell.name };
  setTargets(live);
  const msg = await DA().dice.castSpell(actor, spell, { bonus, mana, extra, choice });
  if (!msg) return { spell: spell.name, cast: false, note: `not cast: ${actor.system.mana?.value ?? 0} MP left, or casting is blocked` };
  const f = msg.flags?.[SYSTEM] ?? {};
  const r = rollOf(msg), d = diceOf(msg);
  const tn = Number(spell.system.tn) || null;
  const success = tn ? r.total >= tn : true;
  const out = { spell: spell.name, total: r.total, tn, outcome: success ? "success" : "failure", dragon: d.dragon, mana: `${actor.system.mana?.value ?? "?"}/${actor.system.mana?.max ?? "?"} MP left` };
  if (!success) {
    out.note = d.dragon === 1 && spell.system.requirement ? "failed with a 1 on the Dragon Die: magical mishap, see its card" : "the spell fails; the mana is spent";
    return out;
  }
  const points = d.doubles ? (f.stunt?.points ?? d.dragon) : 0;
  let sx = { names: [], extraDice: 0, penetrating: false, spellpower: 0, todo: [] };
  if (points) {
    out.sp = points;
    const ch = chooseStunts(actor, f.stunt ?? { kind: "spell", school: spell.system.school }, points, stunts, { spellDamage: !!spell.system.damage, spellTest: !!st });
    sx = await spendStunts(msg, actor, ch.picks, points);
    out.stunts = sx.names;
    if (ch.left) out.unspent = ch.left;
    for (const x of sx.todo) if (x.resolve) (out.toResolve ??= []).push(x.resolve);
  }
  // Each target's test against Spellpower: rolled for creatures, requested from the player for their PCs.
  const spellpower = (actor.system.spellpower?.[spell.system.school] ?? 10) + sx.spellpower;
  const resisted = new Map();
  if (st && live.length) {
    if (!st.spellpower || !st.options.length) out.resist = `test "${st.text}": resolve it by hand (it is not against Spellpower)`;
    else {
      const res = await resistTests(j, live, st, spellpower, spell.name);
      for (const [name, v] of Object.entries(res.results)) resisted.set(name, v.resisted);
      out.resist = res.lines;
      if (res.waitingOn?.length) {
        out.stopped = "waiting";
        out.waitingOn = res.waitingOn;
        out.resumeWith = [{ resolveSpell: { caster: c.name, spell: spell.name, message: msg.id, targets: live.map((x) => x.name), onResist, spellpower, extraDice: sx.extraDice, penetrating: sx.penetrating, since: res.since } }];
        return out;
      }
    }
  }
  Object.assign(out, await spellLands(c, spell, msg, live, resisted, { onResist, extraDice: sx.extraDice, penetrating: sx.penetrating }));
  return out;
}

// After the tests: effects on each target (the resisted version for those who passed), then damage or healing.
async function spellLands(c, spell, msg, docs, resisted, { onResist, extraDice = 0, penetrating = false } = {}) {
  const actor = c.actor;
  const f = msg.flags?.[SYSTEM] ?? {};
  const out = {};
  const fx = f.spellFx?.fx ?? spell.effects.filter((e) => !e.transfer).map((e) => DA().effects.copyEffectData(e, { origin: spell.uuid }));
  const fxResisted = f.spellFx?.resisted ?? null;
  const applied = [];
  for (const d of docs) {
    const list = resisted.get(d.name) ? fxResisted : fx;
    if (!list?.length) continue;
    await DA().combat.applyEffects(d.actor, foundry.utils.deepClone(list));
    applied.push(`${d.name}${resisted.get(d.name) ? " (resisted version)" : ""}`);
  }
  if (applied.length) out.applied = applied;
  if (spell.system.damage) {
    const dmsg = await DA().dice.rollSpellDamage(actor, spell, { extraDice, penetrating, targets: docs.map((d) => ({ uuid: d.actor.uuid, name: d.name })), mana: f.manaBase ?? null, dragon: f.dragon ?? 0, damageBonus: f.damageBonus ?? 0 });
    const dmg = dmsg?.flags?.[SYSTEM]?.damage ?? {};
    out.damage = dmg.total;
    if (spell.system.healing) {
      out.healed = [];
      for (const d of docs) out.healed.push(`${d.name} +${(await DA().combat.applyHealing(d.actor, dmg.total, { spell: dmg.spell ?? null }))?.healed ?? 0}`);
    } else {
      out.hits = [];
      for (const d of docs) {
        const mult = resisted.get(d.name) ? { half: 0.5, none: 0, full: 1 }[onResist ?? "full"] ?? 1 : 1;
        const n = Math.floor(dmg.total * mult);
        if (!n) { out.hits.push(`${d.name}: no damage (resisted)`); continue; }
        const after = await applyDamageTo(d, n, { mode: dmg.mode ?? "normal", source: dmg.source ?? null, label: `${c.name}'s ${spell.name}` });
        out.hits.push(`${who(after)} (took ${after.taken} of ${n}${mult !== 1 ? `, ${onResist} for resisting` : ""})`);
      }
    }
  }
  return out;
}

// Tests against Spellpower for each target. Creatures and Claude's companion roll here (the better of the
// spell's allowed tests); the player's PCs get a request card and the result is waited for.
async function resistTests(j, docs, st, spellpower, label, { since = Date.now() - 2000, timeout = 40 } = {}) {
  const results = {}, lines = [];
  const theirs = docs.filter((d) => isPlayers(d));
  for (const d of docs.filter((x) => !isPlayers(x))) {
    let best = null;
    for (const opt of st.options) {
      const focus = focusFor(d.actor, opt.ability, opt.focus);
      const mod = (d.actor.system.abilities?.[opt.ability]?.total ?? 0) + (focus?.system?.bonus ?? 0);
      if (!best || mod > best.mod) best = { opt, mod };
    }
    const r = await test(d, best.opt, { tn: spellpower, secret: !isParty(d), label: `against ${label}` });
    results[d.name] = { total: r.total, resisted: r.total >= spellpower };
    lines.push(`${d.name} ${r.test} ${r.total} vs Spellpower ${spellpower}: ${r.total >= spellpower ? "resisted" : "failed"}`);
  }
  if (theirs.length) {
    const spec = st.options[0];
    const have = await waitForRoll(theirs.map((d) => d.name), spec.label, { since, timeout: 0 });
    const missing = theirs.filter((d) => !have.rolls[d.name]);
    if (missing.length) await requestRoll(missing.map((d) => d.name), spec, { tn: spellpower, label: `Resist ${label}${st.options.length > 1 ? ` (or ${st.options.slice(1).map((o) => o.label).join(", or ")})` : ""}`, hideTN: true });
    if (j) j.waitingFor = `${theirs.map((d) => d.name).join(", ")}'s ${spec.label} against ${label}`;
    const w = await waitForRoll(theirs.map((d) => d.name), null, { since, timeout, kind: "test" });
    if (j) j.waitingFor = null;
    for (const d of theirs) {
      const r = w.rolls[d.name];
      if (!r) continue;
      results[d.name] = { total: r.total, resisted: r.total >= spellpower };
      lines.push(`${d.name} ${r.test ?? spec.label} ${r.total} vs Spellpower ${spellpower}: ${r.total >= spellpower ? "resisted" : "failed"}`);
    }
    const waitingOn = theirs.filter((d) => !results[d.name]).map((d) => d.name);
    if (waitingOn.length) return { results, lines, waitingOn, since };
  }
  return { results, lines };
}

// The rest of a cast that waited on the player's test (continueTurn picks it up): the same tests, read
// from chat, then the spell lands. The spell is not cast again.
async function resolveSpellStep(j, spec) {
  const c = tok(spec.caster);
  const spell = itemNamed(c.actor, spec.spell, { types: ["spell"] });
  const msg = game.messages.get(spec.message);
  if (!spell || !msg) throw new Error(`The cast of ${spec.spell} is gone from chat`);
  const docs = spec.targets.map((n) => tok(n));
  const st = spellTestOf(spell);
  const res = await resistTests(j, docs, st, spec.spellpower, spell.name, { since: spec.since });
  const out = { spell: spell.name, verb: "resolved", resist: res.lines };
  if (res.waitingOn?.length) return { ...out, stopped: "waiting", waitingOn: res.waitingOn, resumeWith: [{ resolveSpell: spec }] };
  const resisted = new Map(Object.entries(res.results).map(([n, v]) => [n, v.resisted]));
  return { ...out, ...(await spellLands(c, spell, msg, docs, resisted, spec)) };
}

function docsOf(names) {
  return [names].flat().filter(Boolean).map((n) => (typeof n === "string" ? tok(n) : n.document ?? n));
}

function gmIds() {
  return game.users.filter((u) => u.isGM).map((u) => u.id);
}

// ---------------------------------------------------------------------------
// Conditions, effects and riders.

// Sets a condition (a dragonage status: "prone", "stunned", "frightened", "helpless"...) on tokens. value null
// or 0 removes it; no value adds it.
async function condition(names, id, value) {
  const docs = docsOf(names);
  const key = String(id);
  const found = CONFIG.statusEffects.find((s) => s.id === key || s.id.toLowerCase() === key.toLowerCase() || game.i18n.localize(s.name ?? "").toLowerCase() === key.toLowerCase());
  if (!found) throw new Error(`"${id}" is not a Dragon Age condition (${CONFIG.statusEffects.map((s) => s.id).join(", ")})`);
  const off = value === null || value === 0 || value === false;
  for (const doc of docs) await doc.actor.toggleStatusEffect(found.id, { active: !off, ...(found.id === "dead" ? { overlay: true } : {}) });
  return `${found.id}${off ? " removed" : ""} on ${docs.map((d) => d.name).join(", ")}`;
}

// An Active Effect by name: one on the source's items (a spell or talent's own effect), the world's items,
// or the dragonage compendiums' items.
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
  for (const pack of game.packs.filter((p) => p.documentName === "Item" && p.metadata.packageName === SYSTEM)) {
    const hit = (await pack.getIndex()).find((e) => e.name.toLowerCase() === want);
    if (hit) {
      const item = await pack.getDocument(hit._id);
      if (item.effects.size) return [...item.effects][0];
    }
  }
  return null;
}

// Adds an effect to each named token, replacing an existing copy so durations restart. from: the creature
// whose spell or talent it is (its own effect is used, and it is the effect's origin).
async function applyEffect(names, effectName, { from } = {}) {
  const effect = await effectNamed(effectName, from);
  if (!effect) throw new Error(`No effect named "${effectName}" on ${from ?? "the world's items"} or in the dragonage compendiums`);
  const on = [];
  for (const doc of docsOf(names)) {
    const actor = doc.actor;
    const old = actor.effects.filter((e) => e.name === effect.name);
    if (old.length) await actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));
    const data = foundry.utils.mergeObject(effect.toObject(), { disabled: false, transfer: false, ...(effect.parent?.uuid ? { origin: effect.parent.uuid } : {}) });
    delete data._id;
    await actor.createEmbeddedDocuments("ActiveEffect", [data]);
    on.push(doc.name);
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
// Ongoing effects the system does not tick by itself (its own spells tick already): damage at the start or
// end of a creature's turns, and a repeated test that ends an effect ("each turn, a TN 13 Constitution
// (Stamina) test ends it"). Kept on the actor's flag and run as turns change: for creatures and Claude's
// companion by the helpers; for the player's PCs the damage is applied and the test requested from them,
// and their roll, when it lands, ends the effect on a success.
//   ongoing("Duran", {label: "Deepstalker venom", damage: "1d6", mode: "penetrating", rounds: 3})
//   ongoing("Genlock 1", {label: "Held", test: {test: "Strength (Might)", tn: 13}, ends: {condition: "helpless"}})
// at: when the damage lands ("start" or "end" of its turn); the test is at the end of its turn unless test.at
// says "start". rounds: it ends by itself after that many of its turns. ongoing(names, label, null) removes one.

function ongoingOf(actor) {
  return actor?.getFlag(MODULE, "ongoing") ?? [];
}

async function setOngoing(actor, list) {
  await actor.unsetFlag(MODULE, "ongoing");
  if (list.length) await actor.setFlag(MODULE, "ongoing", list);
}

async function ongoing(names, spec, remove) {
  const out = [];
  for (const doc of docsOf(names)) {
    const list = ongoingOf(doc.actor);
    if (remove === null || spec === null) {
      const label = typeof spec === "string" ? spec : spec?.label;
      await setOngoing(doc.actor, list.filter((o) => o.label !== label));
      out.push(`${label} removed from ${doc.name}`);
      continue;
    }
    if (!spec.label) throw new Error("An ongoing effect needs a label");
    if (spec.test) testSpec(spec.test.test ?? spec.test);
    const entry = { label: spec.label, damage: spec.damage ?? null, mode: spec.mode ?? "normal", at: spec.at ?? "start",
      test: spec.test ? { test: testSpec(spec.test.test ?? spec.test).label, tn: spec.test.tn ?? null, at: spec.test.at ?? "end" } : null,
      rounds: spec.rounds ?? null, ends: spec.ends ?? null, source: spec.source ?? null };
    await setOngoing(doc.actor, [...list.filter((o) => o.label !== entry.label), entry]);
    out.push(`${entry.label} on ${doc.name}${entry.damage ? `: ${entry.damage}${entry.mode !== "normal" ? ` ${entry.mode}` : ""} at the ${entry.at} of its turns` : ""}${entry.test ? `; a TN ${entry.test.tn} ${entry.test.test} test at the ${entry.test.at} of its turns ends it` : ""}${entry.rounds ? `; ends after ${entry.rounds} of its turns` : ""}`);
  }
  return out.join("; ");
}

async function endOngoing(doc, entry, why) {
  await setOngoing(doc.actor, ongoingOf(doc.actor).filter((o) => o.label !== entry.label));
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
      const r = await new Roll(String(entry.damage)).evaluate();
      await r.toMessage({ speaker: { alias: "GM" }, flavor: `${entry.label} on ${doc.name}` });
      const after = await applyDamageTo(doc, r.total, { mode: entry.mode, label: entry.label });
      lines.push(`${entry.label}: ${r.total}${entry.mode !== "normal" ? ` ${entry.mode}` : ""} damage, took ${after.taken} -> ${who(after)}`);
    }
    if (entry.test && entry.test.at === when) {
      if (isPlayers(doc)) {
        await requestRoll([doc.name], entry.test.test, { tn: entry.test.tn, label: `${entry.label}: a success ends it` });
        await setOngoing(doc.actor, ongoingOf(doc.actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: Date.now() - 2000 } : o)));
        lines.push(`${entry.label}: TN ${entry.test.tn} ${entry.test.test} test requested from ${doc.name}; a success ends it when it lands`);
      } else {
        const r = await test(doc, entry.test.test, { tn: entry.test.tn, secret: !isParty(doc), label: entry.label });
        lines.push(r.success ? `${entry.label}: ${r.test} ${r.total} vs TN ${entry.test.tn}, ${await endOngoing(doc, entry, "passed its test")}` : `${entry.label}: ${r.test} ${r.total} vs TN ${entry.test.tn}, it continues`);
      }
    }
    if (when === "end" && entry.rounds) {
      const left = entry.rounds - 1;
      if (left <= 0) lines.push(await endOngoing(doc, entry, "its duration ran out"));
      else await setOngoing(doc.actor, ongoingOf(doc.actor).map((o) => (o.label === entry.label ? { ...o, rounds: left } : o)));
    }
  }
  return lines;
}

// ---------------------------------------------------------------------------
// Ending turns.

// Unpauses for everyone. The world loads paused, and the player cannot move or act while it is.
async function unpause() {
  if (game.paused) game.togglePause(false, { broadcast: true });
  return !game.paused;
}

// Ends a creature's turn. Stops on whoever is next and reports whether it is the player's turn, with the
// board as seen from the next combatant so no separate state read is needed. With perceive (default on), a
// turn that passes to the player also returns what each of their PCs sees.
async function endTurn(name, { perceive: look = true } = {}) {
  const me = assertTurn(name);
  const h = holder();
  if (h) return { held: true, by: h.name, before: "end of turn" };
  const since = turnChangeLines.length;
  const from = `${game.combat.round}/${game.combat.turn}`;
  const moved = () => `${game.combat.round}/${game.combat.turn}` !== from;
  await game.combat.nextTurn();
  await sleep(400);
  if (!moved()) { await game.combat.nextTurn(); await sleep(400); }
  if (!moved()) throw new Error(`The combat tracker did not advance past ${me.name}`);
  sync();
  const next = game.combat.combatant?.token;
  // The turn change's upkeep (ongoing damage and tests) runs from the updateCombat hook.
  await sleep(200);
  await turnChangeWork;
  const upkeep = turnChangeLines.slice(since);
  const alerts = takeAlerts();
  const waitingOnPlayer = next ? isPlayers(next) : false;
  if (next && isParty(next) && hasStatus(next.actor, "dying")) alerts.push(`${next.name} is dying: ${summarize(next).dying}. Healing (Heal action, a spell, a potion) brings them back above 0 Health`);
  if (waitingOnPlayer) await unpause();
  const { board, order } = state();
  const out = { round: game.combat.round, turn: game.combat.combatant?.name, waitingOnPlayer, paused: game.paused, upkeep, ...(alerts.length ? { alerts } : {}), order, board: boardLines(board) };
  if (next && isParty(next)) out.resources = resources(next)[0];
  if (look && waitingOnPlayer) out.sees = await perceiveLines();
  return out;
}

// Solo GM whispers since the last report (triggers that fired, doors that paused the game) and whether the
// game is paused, so a pause made mid-combat is seen. endTurn returns them.
let lastAlertAt = Date.now();
function takeAlerts() {
  const out = game.messages.contents
    .filter((m) => (m.timestamp ?? 0) > lastAlertAt && m.speaker?.alias === "Solo GM" && !m.getFlag(MODULE, "upkeep"))
    .map((m) => m.content.replace(/<[^>]+>/g, "").trim());
  lastAlertAt = Date.now();
  if (game.paused) out.push("the game is paused");
  return out;
}

// One readable line per token. Script results come back through a browser tool, which cuts off anything
// nested more than about three levels deep, so results that matter are flat strings.
function who(s) {
  const tags = [...(s.conditions ?? []), ...(s.effects ?? [])];
  return `${s.name} ${s.hp ? `Health ${s.hp}` : ""}${s.mana ? ` MP ${s.mana}` : ""}${tags.length ? ` [${tags.join(", ")}]` : ""}${s.dying ? ` (${s.dying})` : ""}`;
}

function boardLines(board) {
  return board.map((b) => `${who(b)}${b.pc ? (b.ai ? " (Claude's)" : " (player's)") : ""} at ${b.at.join(",")}${b.distanceFromCurrent != null ? `, ${b.distanceFromCurrent} yd` : ""}${b.defeated ? " DEFEATED" : ""}`);
}

// ---------------------------------------------------------------------------
// A whole creature turn in one call. Steps run in order; each announces and waits out the reaction window,
// and a Hold stops the turn there. The turn ends itself and returns who is next and the board. It runs as a
// job in the GM tab: when it outlasts `budget` seconds (a test waiting on the player's roll) the call
// returns {running: true} and SoloAGE.resume() picks it up.
//
// Steps (a turn is a major and a minor action, or two minor actions):
//   {move: [x, y], why, run}                          Move (minor), or Run (major) with run: true
//   {approach: target, within, run}                   Move toward a target until adjacent (or within yards)
//   {attack: target, with: "Longsword", stunts, aim, charge, allOut, circumstances, bonus, onHit: [riders]}
//   {cast: "Spell", targets, onResist, mana, extra, choice, stunts}
//   {test: "Strength (Might)", tn, secret, label, as}     a creature's own test (as: "major" | "minor" | "free")
//   {defend: true}  {guardUp: 1 | 2}  {aim: true}  {pressTheAttack: target}  {prepare: "what it readies"}
//   {heal: ally}                                       the Heal action: TN 11 Cunning (Healing)
//   {use: "Health Poultice", on}                       a consumable (minor action unless as says)
//   {effect: "Name", on, from}   {condition: "prone", on, value}   {ongoing: {...}, on}   {say: "text"}
// Any step may carry ifHit: true (runs only if the last attack hit) and as (the action it spends).
// Riders: "prone" (a condition), {condition, value}, {effect}, {ongoing}. A Lightning Attack stunt makes its
// extra attack at once, at the same target or, if it fell, the nearest adjacent enemy.

let job = null;

function stepName(s) {
  if (s.move) return `${s.run ? "run" : "move"} to ${s.move.join(",")}`;
  if (s.approach) return `approach ${s.approach}`;
  if (s.attack) return `attack ${s.attack}${s.with ? ` with ${s.with}` : ""}`;
  if (s.cast) return `cast ${s.cast}${s.targets?.length ? ` at ${[s.targets].flat().join(", ")}` : ""}`;
  if (s.resolveSpell) return `tests against ${s.resolveSpell.spell}`;
  if (s.test) return `test ${s.test}`;
  if (s.use) return `use ${s.use}`;
  if (s.heal) return `heal ${s.heal}`;
  if (s.effect) return `effect ${s.effect}`;
  if (s.condition) return `condition ${s.condition}`;
  if (s.ongoing) return `ongoing ${s.ongoing.label}`;
  if (s.defend) return "Defend";
  if (s.guardUp) return "Guard Up";
  if (s.aim) return "Aim";
  if (s.pressTheAttack) return "Press the Attack";
  if (s.prepare) return "Prepare";
  if (s.say) return "say";
  return JSON.stringify(s);
}

function stepLine(r) {
  if (!r) return "";
  if (r.held && !r.spell) return `HELD by ${r.by} before: ${r.before}`;
  if (r.skipped) return `SKIPPED ${stepName(r.skipped)}: ${r.why}`;
  if (r.failed) return `FAILED ${stepName(r.failed)}: ${r.why}; turn stopped, not ended`;
  if (r.did) return r.did;
  if (r.yards != null && r.action != null) return `${r.yards ? `${r.action}: to ${r.at.join(",")} (${r.yards} yd)` : `stayed at ${r.at.join(",")}`}${r.target ? `; ${r.target} ${r.yardsToTarget} yd away, ${r.adjacent ? "adjacent" : "NOT adjacent"}` : ""}${r.pressed ? `; moved away from ${r.pressed.join(", ")} (Press the Attack)` : ""}${r.note ? ` (${r.note})` : ""}`;
  if (r.attack) {
    let s = `${r.extra ? "extra attack (Lightning Attack): " : ""}${r.attack} at ${r.target}: ${r.outcome} ${r.total} vs Defense ${r.defense}${r.doubles ? ` (doubles, Dragon ${r.dragon})` : ""}`;
    if (r.circumstances) s += ` [${r.circumstances.join(", ")}]`;
    if (r.sp) s += `; ${r.sp} SP${r.stunts?.length ? `: ${r.stunts.join(", ")}` : ""}${r.unspent ? `, ${r.unspent} unspent` : ""}`;
    if (r.stuntNotes) s += ` (${r.stuntNotes.join("; ")})`;
    if (r.damage != null) s += `; ${r.damage}${r.mode && r.mode !== "normal" ? ` ${r.mode}` : ""} damage, took ${r.taken}`;
    for (const x of [...(r.riders ?? [])]) s += `; ${x}`;
    if (r.targetAfter) s += ` -> ${who(r.targetAfter)}`;
    for (const x of r.toResolve ?? []) s += `; TO RESOLVE: ${x}`;
    if (r.note) s += ` (${r.note})`;
    return s;
  }
  if (r.spell) {
    let s = `${r.verb ?? "cast"} ${r.spell}`;
    if (r.held) return `${s}: HELD by ${r.by}`;
    if (r.cast === false) return `${s}: ${r.note}`;
    if (r.outcome) s += `: ${r.outcome} ${r.total} vs TN ${r.tn}${r.dragon ? ` (Dragon ${r.dragon})` : ""}`;
    if (r.sp) s += `; ${r.sp} SP${r.stunts?.length ? `: ${r.stunts.join(", ")}` : ""}${r.unspent ? `, ${r.unspent} unspent` : ""}`;
    if (r.resist) s += `; ${[r.resist].flat().join("; ")}`;
    if (r.applied) s += `; effects on ${r.applied.join(", ")}`;
    if (r.damage != null) s += `; ${r.damage} ${r.healed ? "healing" : "damage"}`;
    if (r.hits) s += `: ${r.hits.join("; ")}`;
    if (r.healed) s += `: ${r.healed.join(", ")}`;
    for (const x of r.toResolve ?? []) s += `; TO RESOLVE: ${x}`;
    if (r.stopped) s += `; waiting on ${(r.waitingOn ?? []).join(", ")}'s test (continueTurn picks it up; the spell is not cast again)`;
    if (r.note) s += ` (${r.note})`;
    if (r.mana) s += `; ${r.mana}`;
    return s;
  }
  if (r.test) return `${r.name} ${r.test}: ${r.total}${r.success != null ? `, ${r.success ? "success" : "failure"}` : ""}${r.sp ? `, ${r.sp} SP` : ""}`;
  if (r.effect) return r.effect;
  if (r.condition) return r.condition;
  if (r.ongoing) return r.ongoing;
  if (r.said) return `said: ${r.said}`;
  return JSON.stringify(r);
}

function turnReport(name, j, extra) {
  const out = { creature: name, lines: j.log.map(stepLine), ...extra };
  if (extra.error && !j.log.at(-1)?.failed) out.lines.push(`ERROR: ${extra.error}; turn stopped, not ended`);
  try { const e = economyLine(tok(name)); if (e && !extra.turnEnded) out.actions = e; } catch {}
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

const REPLAN = "turn not ended: choose another action with SoloAGE.continueTurn({steps}), or continueTurn() for the steps that were left, or SoloAGE.endTurn";

// The nearest enemy adjacent to a creature, for a Lightning Attack whose first target fell.
function adjacentFoe(me, weapon) {
  const fp = footprint(me);
  const ranged = weapon && weapon !== "arcane-lance" && weapon.system?.ranged;
  return scene().tokens.contents.filter((o) => o.id !== me.id && isHostile(me, o) && !isDead(o) && !o.hidden && !isDown(o))
    .filter((o) => ranged || adjacent(fp, footprint(o)))
    .sort((a, b) => footprintDistance(fp, footprint(a)) - footprintDistance(fp, footprint(b)))[0] ?? null;
}

async function runStep(j, name, me, step, steps, i, ctx) {
  const as = step.as;
  if (step.move) return move(name, step.move[0], step.move[1], step.why ?? "", { share: step.share, run: step.run, as });
  if (step.approach) {
    // A ranged attack that follows needs only range, not adjacency.
    return approach(name, step.approach, { within: step.within, why: step.why, share: step.share, run: step.run, as });
  }
  if (step.attack) {
    const opts = { stunts: step.stunts ?? "auto", aim: step.aim, charge: step.charge, allOut: step.allOut, circumstances: step.circumstances, bonus: step.bonus ?? 0, prompt: step.prompt, as, extra: step.extra, downed: step.downed };
    const r = await attack(name, step.attack, step.with, opts);
    if (r.held) return r;
    ctx.lastHit = r.outcome === "hit";
    if (ctx.lastHit && step.onHit) r.riders = [...(r.riders ?? []), ...(await applyRiders(step.attack, step.onHit, { from: me }))];
    if (r.riders?.length) r.targetAfter = summarize(tok(step.attack));
    if (r.lightning) {
      // Lightning Attack: a second attack at once, at the same target or the nearest adjacent enemy.
      j.log.push(r);
      const t = tok(step.attack);
      const next = !isDead(t) && !isDown(t) ? t : adjacentFoe(me, weaponFor(me.actor, step.with));
      if (!next) return { did: "Lightning Attack: no enemy left in reach for the extra attack" };
      const r2 = await attack(name, next.name, step.with, { ...opts, aim: false, charge: false, allOut: false, extra: true, noLightning: true });
      r2.extra = true;
      if (!r2.held) ctx.lastHit = r2.outcome === "hit";
      return r2;
    }
    return r;
  }
  if (step.cast) return cast(name, step.cast, { targets: step.targets ?? step.on ?? [], onResist: step.onResist, mana: step.mana, extra: step.extra, choice: step.choice, stunts: step.stunts ?? "auto", bonus: step.bonus ?? 0, prompt: step.prompt, as }, j);
  if (step.resolveSpell) return resolveSpellStep(j, step.resolveSpell);
  if (step.test) {
    spend(me, as ?? "free", `test ${step.test}`);
    return test(me, step.test, { tn: step.tn, secret: step.secret, label: step.label, bonus: step.bonus ?? 0 });
  }
  if (step.use) {
    const item = itemNamed(me.actor, step.use, { types: ["consumable", "equipment"] });
    if (!item) throw new StepSkip(`${me.name} has no "${step.use}"`, { replan: true });
    spend(me, as ?? "minor", `use ${item.name}`);
    const held = await announce(me, `uses ${item.name}.`);
    if (held) return held;
    if (step.on) setTargets([step.on].flat());
    await DA().dice.useConsumable(me.actor, item);
    return { did: `${me.name} used ${item.name} -> ${who(summarize(me))}` };
  }
  if (step.heal) {
    const ally = tok(step.heal);
    if (!adjacent(footprint(me), footprint(ally))) throw new StepSkip(`${ally.name} is not adjacent: the Heal action needs it adjacent`, { replan: true });
    spend(me, as ?? "major", `Heal ${ally.name}`);
    const held = await announce(me, `tends ${ally.name}'s wounds.`);
    if (held) return held;
    const r = await test(me, "Cunning (Healing)", { tn: 11, label: `Heal ${ally.name}` });
    if (!r.success) return { did: `Heal ${ally.name}: Cunning (Healing) ${r.total} vs TN 11, failure` };
    const amount = r.dragon + (me.actor.system.abilities?.cunn?.total ?? 0);
    const h = await DA().combat.applyHealing(ally.actor, amount);
    return { did: `Heal ${ally.name}: Cunning (Healing) ${r.total} vs TN 11, ${h?.healed ?? 0} Health back (Dragon ${r.dragon} + Cunning) -> ${who(summarize(ally))}` };
  }
  if (step.defend) {
    spend(me, as ?? "major", "Defend");
    const held = await announce(me, "takes a defensive stance.");
    if (held) return held;
    await me.actor.toggleStatusEffect("defending", { active: true });
    return { did: `${me.name} Defends: +2 Defense until the start of its next turn` };
  }
  if (step.guardUp) {
    const n = Math.min(2, Math.max(1, Number(step.guardUp) || 1));
    if (turnState(me).major) throw new StepSkip("Guard Up must come before the turn's major action");
    spend(me, as ?? "minor", `Guard Up +${n}`);
    const data = DA().effects.effectData({ name: `Guard Up +${n}`, img: "icons/svg/shield.svg", transfer: false, origin: me.actor.uuid,
      changes: [{ key: "system.bonuses.defense", value: n }, { key: "system.bonuses.tests", value: -n }], flags: { [MODULE]: { endOfRound: game.combat?.round ?? 0 } } });
    await me.actor.createEmbeddedDocuments("ActiveEffect", [data]);
    return { did: `${me.name} Guard Up: +${n} Defense and -${n} to its tests until the end of the round` };
  }
  if (step.aim) {
    spend(me, as ?? "minor", "Aim");
    await me.actor.toggleStatusEffect("aiming", { active: true });
    return { did: `${me.name} Aims: +1 on its next attack` };
  }
  if (step.pressTheAttack) {
    spend(me, as ?? "minor", "Press the Attack");
    return { did: await pressTheAttack(me, step.pressTheAttack) };
  }
  if (step.prepare) {
    spend(me, as ?? "minor", `Prepare: ${step.prepare}`);
    await ChatMessage.create({ speaker: { alias: "Solo GM" }, whisper: gmIds(), content: `<p><b>${me.name} prepares</b> ${step.prepare}. It may interrupt before its next turn; resolve it then with SoloAGE.attack/cast(..., {outOfTurn: true}).</p>` });
    return { did: `${me.name} prepares ${step.prepare} (GM note whispered); its turn ends` };
  }
  if (step.effect) { if (as) spend(me, as, step.effect); return { effect: await applyEffect(step.on ?? me, step.effect, { from: step.from ?? name }) }; }
  if (step.condition) { if (as) spend(me, as, step.condition); return { condition: await condition(step.on ?? me, step.condition, step.value) }; }
  if (step.ongoing) return { ongoing: await ongoing(step.on, { ...step.ongoing, source: step.ongoing.source ?? name }) };
  if (step.say) { await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: me }), content: `<p>${step.say}</p>` }); return { said: step.say }; }
  throw new Error(`Unknown step ${JSON.stringify(step)}`);
}

async function runTurn(j, name, steps, { end = true, perceive: look = true, lastHit = null } = {}) {
  const me = assertTurn(name);
  const ctx = { lastHit };
  for (const [i, step] of steps.entries()) {
    if (step.ifHit && !ctx.lastHit) { j.log.push({ skipped: step, why: "last attack missed" }); continue; }
    let r;
    try {
      r = await runStep(j, name, me, step, steps, i, ctx);
    } catch (e) {
      // A step that cannot run as written (no such weapon or spell, out of reach, a move beyond its action)
      // is skipped with a line saying why, and the turn goes on. Anything else stops the turn unended, with
      // a line, and the rest of the steps wait for continueTurn.
      if (e instanceof StepSkip) {
        j.log.push({ skipped: step, why: e.message });
        if (step.attack) ctx.lastHit = false;
        if (e.replan || step.cast) {
          j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
          return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
        }
        continue;
      }
      j.log.push({ failed: step, why: e.message });
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: "error", error: e.message, turnEnded: false, then: "fix the cause, then SoloAGE.continueTurn({steps}) or end the turn" });
    }
    j.log.push(r);
    if (r?.cast === false) {
      j.cont = { name, steps: steps.slice(i + 1), end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: "replan", turnEnded: false, then: REPLAN });
    }
    if (r?.held || r?.stopped) {
      // A Hold before an action leaves that action to run on continueTurn; a spell waiting on the player's
      // test carries on from its tests.
      const rest = r.resumeWith ? [...r.resumeWith, ...steps.slice(i + 1)] : steps.slice(i);
      j.cont = { name, steps: rest, end, perceive: look, lastHit: ctx.lastHit };
      return turnReport(name, j, { stopped: r.held ? "held" : r.stopped, turnEnded: false, then: "resolve the reaction or wait for the roll, then SoloAGE.continueTurn()" });
    }
    if (step.prepare) break;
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
  return { running: true, creature: job.name, lines: job.log.map(stepLine), waitingFor: job.waitingFor, then: "call SoloAGE.resume()" };
}

// The last creature turn's raw step results, for detail the readable lines leave out.
function lastTurn() {
  return job ? { creature: job.name, done: job.done, log: job.log } : null;
}

async function turn(name, steps, { end = true, budget = 40, perceive: look = true, lastHit = null, log = [] } = {}) {
  if (job && !job.done) throw new Error(`${job.name}'s turn is still running; call SoloAGE.resume()`);
  const j = { name, log: [...log], done: false, waitingFor: null, cont: null };
  j.promise = runTurn(j, name, [steps].flat(), { end, perceive: look, lastHit })
    .then((r) => { j.result = r; })
    .catch((e) => { j.result = turnReport(name, j, { error: e.message, turnEnded: false }); })
    .finally(() => { j.done = true; });
  job = j;
  return resume(budget);
}

// Picks up a held or stopped turn: clears the Hold and runs the rest of the turn. `steps` replaces the
// remaining steps when the reaction changed the creature's plan.
async function continueTurn({ steps, budget = 40 } = {}) {
  if (!job?.done || !job.cont) throw new Error("No held creature turn to continue");
  await clearHold();
  const c = job.cont;
  return turn(c.name, steps ?? c.steps, { end: c.end, perceive: c.perceive, lastHit: c.lastHit, budget });
}

// ---------------------------------------------------------------------------
// The player's rolls. Claude posts the request and waits in the same turn for the roll to land in chat,
// instead of ending its turn and waiting for them to say they rolled.
// A Claude in Chrome script call is cut off at 45 seconds, so every wait returns within `timeout`
// (default 40 s); a wait that comes back not done is simply called again.

function partyActors() {
  return game.actors.filter((a) => a.hasPlayerOwner && a.type === "character");
}

// An actor by name: a token's on the active scene, then a party actor, then any world actor.
function actorNamed(name) {
  if (name && typeof name !== "string") return name.actor ?? name;
  try { return tok(name).actor; } catch {}
  const low = String(name).toLowerCase();
  const pool = [...partyActors(), ...game.actors];
  const a = pool.find((x) => x.name.toLowerCase() === low) ?? pool.find((x) => x.name.toLowerCase().startsWith(low));
  if (!a) throw new Error(`No token or actor named "${name}"`);
  return a;
}

// Party members by name for rolls: their token on the active scene, or, on a scene without one
// (the overland map), the actor itself as {name, id: null, actor}.
function pcDocsOf(names) {
  return [names].flat().map((n) => {
    if (typeof n !== "string") return n.document ?? n;
    try { return tok(n); } catch (err) {
      const party = partyActors();
      const actor = party.find((a) => a.name === n) ?? party.find((a) => a.name.toLowerCase().startsWith(n.toLowerCase()));
      if (!actor) throw err;
      return { name: actor.name, id: null, actor };
    }
  });
}

// Posts the dragonage system's test request card for the PCs (a Roll button per PC, rolled by the player
// who owns it with their best focus among the ones named, each result added to the card).
// spec: "Perception (Hearing or Seeing)", "Constitution (Stamina)", or {ability, focus}.
// hideTN: the card shows no target number (a test against a hidden TN, or against a spell's Spellpower);
// the result is still judged against tn here.
async function requestRoll(pcs, spec, { tn = null, label = "", hideTN = false, showTN } = {}) {
  const docs = pcDocsOf(pcs);
  const s = testSpec(spec);
  if (showTN === false) hideTN = true;
  const since = Date.now() - 2000;
  const msg = await DA().requestTest.postRequest({ ability: s.ability, focus: s.focus, tn: hideTN ? null : tn, label: label || s.label, secret: false, actors: docs.map((d) => d.actor) });
  return { since, message: msg?.id ?? null, pcs: docs.map((d) => d.name), test: s.label, tn, hidden: !!hideTN };
}

// Waits for each PC's test made since `since`: from a request card, their sheet, or anywhere else a
// dragonage test card is posted. spec (or its label) narrows it to that ability; null takes any test.
// tn judges success when the card had none. Tests already in chat count, so calling again after a
// timeout picks up where it left off.
async function waitForRoll(pcs, spec = null, { since = Date.now() - 60000, timeout = 40, tn = null, kind = "test" } = {}) {
  const docs = pcDocsOf(pcs);
  const want = spec ? testSpec(spec) : null;
  const rolls = {};
  const consider = (msg) => {
    if ((msg.timestamp ?? 0) < since || !msg.rolls?.length) return;
    const f = msg.flags?.[SYSTEM] ?? {};
    if (kind && f.type !== kind) return;
    if (want && f.ability !== want.ability) return;
    const uuid = f.reqRoll?.uuid;
    const doc = docs.find((d) => (uuid && uuid === d.actor?.uuid) || (d.id && msg.speaker?.token === d.id) || msg.speaker?.actor === d.actor?.id);
    if (!doc) return;
    const r = msg.rolls[0];
    const d = diceOf(msg);
    const target = tn ?? (Number(msg.getFlag?.(SYSTEM, "reroll")?.tn) || null);
    const ab = CONFIG.DRAGONAGE?.abilities?.[f.ability];
    const had = rolls[doc.name];
    rolls[doc.name] = { test: `${ab ? game.i18n.localize(ab) : f.ability}${f.reqRoll?.focus ? ` (${f.reqRoll.focus})` : ""}`, ability: f.ability, total: r.total, dragon: d.dragon, doubles: d.doubles,
      success: target ? r.total >= target : null, sp: f.stunt?.points ?? 0, messageId: msg.id, at: msg.timestamp, ...(had ? { reroll: true } : {}) };
  };
  const report = (extra = {}) => {
    const waitingOn = docs.map((d) => d.name).filter((n) => !rolls[n]);
    return { done: waitingOn.length === 0, rolls, waitingOn, ...extra };
  };
  game.messages.contents.filter((m) => (m.timestamp ?? 0) >= since).forEach(consider);
  const onCreate = Hooks.on("createChatMessage", consider);
  const onDelete = Hooks.on("deleteChatMessage", (m) => {
    for (const [n, r] of Object.entries(rolls)) if (r.messageId === m.id) delete rolls[n];
  });
  try {
    const end = Date.now() + timeout * 1000;
    // A talent re-roll (Thievery, Scouting) replaces a failed test: a moment's grace after a failure.
    let graceUntil = 0;
    while (Date.now() < end) {
      const rep = report();
      if (rep.done) {
        const failed = Object.values(rolls).some((r) => r.success === false && !r.reroll && game.messages.get(r.messageId)?.getFlag(SYSTEM, "reroll"));
        if (!failed) return rep;
        graceUntil ||= Date.now() + 5000;
        if (Date.now() >= graceUntil) return rep;
      }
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

// Asks for a test and waits for it in one call: requestRoll then waitForRoll. Call waitForRoll with the
// returned since when it comes back not done.
async function ask(pcs, spec, { tn = null, label = "", hideTN = false, timeout = 40 } = {}) {
  const req = await requestRoll(pcs, spec, { tn, label, hideTN });
  const w = await waitForRoll(pcs, spec, { since: req.since, timeout, tn });
  const lines = Object.entries(w.rolls).map(([n, r]) => `${n} ${r.test} ${r.total}${tn ? ` vs TN ${tn}: ${r.success ? "success" : "failure"}` : ""}${r.sp ? `, ${r.sp} SP` : ""}`);
  return { done: w.done, lines, waitingOn: w.waitingOn, since: req.since, ...(w.held ? { held: true, by: w.by } : {}) };
}

// Waits for the player's PCs in the active combat to have initiative (rolled from their sheet or the
// tracker), up to `timeout` seconds; a wait that comes back done: false is called again.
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

// Rolls initiative for every combatant that is not the player's (creatures and Claude's companion).
async function rollInitiative() {
  const c = game.combat;
  if (!c) throw new Error("No combat: create the encounter first");
  const ids = c.combatants.filter((x) => x.initiative == null && !(x.token && isPlayers(x.token))).map((x) => x.id);
  if (ids.length) await c.rollInitiative(ids);
  return c.turns.map((t) => `${t.name}: ${t.initiative ?? "-"}`);
}

// ---------------------------------------------------------------------------
// Areas, measured in yards on the grid by the scene's diagonal rule. A token is in the area when any
// square of its space is.
//   {radius: 4, at: [x, y]}          a burst around a point (a grid intersection) or a token name
//   {around: 6, from}                everything within that many yards of a creature's space (an aura)
//   {cone: 8, from, toward}          from the edge of the creature's space; as wide as it is far
//   {line: 12, from, toward, width}  2 yards wide unless width says otherwise
//   {square: 4, at: [x, y]}          a square that many yards on a side, [x, y] its top-left square
// toward: a token name or a square [x, y]. self: true keeps the source in the area. Dead tokens are left out.

const AREA_SHAPES = ["radius", "around", "cone", "line", "square"];

function yardsFromPoint(ox, oy, x, y) {
  return yardsOf(x >= ox ? x - ox + 1 : ox - x, y >= oy ? y - oy + 1 : oy - y);
}

function aimPoint(toward) {
  if (Array.isArray(toward)) return { x: toward[0] + 0.5, y: toward[1] + 0.5 };
  const fp = footprint(typeof toward === "string" ? tok(toward) : toward);
  return { x: fp.x + fp.w / 2, y: fp.y + fp.h / 2 };
}

function areaSquares(spec) {
  const shape = AREA_SHAPES.find((k) => k in spec);
  if (!shape) throw new Error(`An area is one of ${AREA_SHAPES.join(", ")}`);
  const yards = spec[shape], yps = yardsPerSquare(), n = Math.ceil(yards / yps) + 2;
  const src = spec.from ? (typeof spec.from === "string" ? tok(spec.from) : spec.from) : null;
  const fp = src ? footprint(src) : null;
  const inFp = (x, y) => !!fp && x >= fp.x && x < fp.x + fp.w && y >= fp.y && y < fp.y + fp.h;
  let test, box;
  if (shape === "radius") {
    let o = spec.at;
    if (!Array.isArray(o)) { const c = aimPoint(o ?? src); o = [Math.round(c.x), Math.round(c.y)]; }
    test = (x, y) => yardsFromPoint(o[0], o[1], x, y) <= yards;
    box = [o[0] - n, o[1] - n, o[0] + n, o[1] + n];
  } else if (shape === "square") {
    if (!Array.isArray(spec.at)) throw new Error("A square needs at: [x, y], its top-left square");
    const side = Math.max(1, Math.round(yards / yps));
    test = (x, y) => x >= spec.at[0] && x < spec.at[0] + side && y >= spec.at[1] && y < spec.at[1] + side;
    box = [spec.at[0], spec.at[1], spec.at[0] + side, spec.at[1] + side];
  } else {
    if (!fp) throw new Error(`A ${shape} area needs from`);
    box = [fp.x - n, fp.y - n, fp.x + fp.w + n, fp.y + fp.h + n];
    if (shape === "around") test = (x, y) => !inFp(x, y) && footprintDistance(fp, { x, y, w: 1, h: 1 }) <= yards;
    else {
      if (spec.toward == null) throw new Error(`A ${shape} needs toward`);
      const p = aimPoint(spec.toward);
      const o = { x: Math.min(Math.max(p.x, fp.x), fp.x + fp.w), y: Math.min(Math.max(p.y, fp.y), fp.y + fp.h) };
      const len = Math.hypot(p.x - o.x, p.y - o.y) || 1, dir = { x: (p.x - o.x) / len, y: (p.y - o.y) / len };
      const half = shape === "line" ? (spec.width ?? yps) / yps / 2 : null;
      test = (x, y) => {
        if (inFp(x, y)) return false;
        const vx = x + 0.5 - o.x, vy = y + 0.5 - o.y, along = vx * dir.x + vy * dir.y;
        if (along <= 0) return false;
        const across = Math.abs(vx * dir.y - vy * dir.x);
        if (shape === "cone") return along * yps <= yards + yps / 2 && across <= along / 2 + 0.01;
        return along * yps <= yards && across <= half;
      };
    }
  }
  const squares = [];
  for (let x = box[0]; x <= box[2]; x++) for (let y = box[1]; y <= box[3]; y++) if (test(x, y)) squares.push([x, y]);
  return { shape, yards, src, squares };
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
  const { shape, yards, src, squares } = areaSquares(spec);
  const docs = areaDocs(spec);
  return `${yards}-yard ${shape}${src ? ` from ${src.name}` : ""}${spec.toward ? ` toward ${Array.isArray(spec.toward) ? spec.toward.join(",") : spec.toward}` : ""} (${squares.length} squares): ${docs.map((d) => `${d.name} (${isParty(d) ? "party" : "creature"})`).join(", ") || "nobody"}`;
}

// The names in an area, for a cast's targets: SoloAGE.cast("Mage", "Fireball", {targets: inArea({...})}).
function inArea(spec, { enemiesOf } = {}) {
  const docs = areaDocs(spec);
  const me = enemiesOf ? tok(enemiesOf) : null;
  return docs.filter((d) => !me || isHostile(me, d)).map((d) => d.name);
}

// ---------------------------------------------------------------------------
// Named helpers for what was hand-written JavaScript at the table.

async function gmWhisper(html) {
  return ChatMessage.create({ speaker: { alias: "Solo GM" }, whisper: gmIds(), content: html.startsWith("<") ? html : `<p>${html}</p>` });
}

// A short-lived barrier (a conjured wall, a collapsed beam, a barricade): a wall on the border between two
// adjacent squares [x, y] that blocks movement (and so `reach`, `move` and player drags) but not sight.
// It is removed when its rounds run out, at the point in initiative where it was raised, or when
// barrierHit takes its Health to 0. barrier(label, null) removes it.
async function barrier(label, a, b, { rounds = 10, health = 30, armor = 0, sight = false } = {}) {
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
    flags: { [MODULE]: { barrier: { label, health, armor, until } } } }]);
  return `${label} raised between [${a}] and [${b}]: Health ${health}${armor ? `, Armor ${armor}` : ""}${until ? `, until round ${until.round} at ${combat.turns[until.turn]?.name}'s turn` : `, ${rounds} rounds (no combat running: remove it by hand)`}`;
}

// Damage to a barrier: its armor comes off first; at 0 Health the wall is removed.
async function barrierHit(label, damage, { mode = "normal" } = {}) {
  const w = scene().walls.find((x) => x.getFlag(MODULE, "barrier")?.label === label);
  if (!w) return `no barrier "${label}"`;
  const f = w.getFlag(MODULE, "barrier");
  const armor = mode === "penetrating" ? 0 : mode === "pierce" ? Math.floor((f.armor ?? 0) / 2) : (f.armor ?? 0);
  const taken = Math.max(0, damage - armor);
  const health = Math.max(0, (f.health ?? 0) - taken);
  if (health === 0) { await w.delete(); return `${label} destroyed`; }
  await w.setFlag(MODULE, "barrier", { ...f, health });
  return `${label}: took ${taken}, ${health} Health left`;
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

async function post(html, { whisper = false, as = "GM" } = {}) {
  const speaker = as === "GM" ? { alias: "GM" } : ChatMessage.getSpeaker({ token: tok(as) });
  await ChatMessage.create({ speaker, content: html.startsWith("<") ? html : `<p>${html}</p>`, ...(whisper ? { whisper: gmIds() } : {}) });
  return "posted";
}

// The fiction and the table talk in Foundry chat, so the player follows play on the Foundry screen.
// parts: a string (narration) or a list of {text} narration, {as, text} a character's line (a token on
// the scene speaks as that token, any other name as an alias), {rules, title} a rules explanation,
// {gm} a request or question to the player. Blank lines split paragraphs; **bold** and *italic* work.
const CARD_STYLE = {
  narration: "font-style:italic;",
  speech: "",
  rules: "border-left:3px solid #8a1c1c;padding-left:6px;",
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

// A marker both sides can see for an area that stays in play (a lingering spell's area): a filled
// square `yards` on a side with its corner at [x, y]. The same label moves it, at null removes it, and
// ending the encounter removes every mark on the scene.
function markNamed(s, label) {
  return [...s.regions].find((m) => m.getFlag(MODULE, "label") === label);
}

async function mark(label, at, { yards, color } = {}) {
  const s = scene(), g = s.grid.size;
  const old = markNamed(s, label);
  if (at === null) {
    await old?.delete();
    return old ? `${label} removed` : `no mark "${label}"`;
  }
  if (old?.shapes?.length && yards == null) {
    const shape = old.shapes[0].toObject();
    await old.update({ shapes: [{ ...shape, x: at[0] * g, y: at[1] * g }] });
    return `${label} at ${at.join(",")}`;
  }
  await old?.delete();
  yards ??= yardsPerSquare();
  color ??= "#ff6a00";
  const side = Math.max(1, Math.round(yards / yardsPerSquare())) * g;
  await s.createEmbeddedDocuments("Region", [{ name: label, color, shapes: [{ type: "rectangle", x: at[0] * g, y: at[1] * g, width: side, height: side, rotation: 0 }],
    visibility: CONST.REGION_VISIBILITY.ALWAYS, flags: { [MODULE]: { label } } }]);
  return `${label} at ${at.join(",")}`;
}

// ---------------------------------------------------------------------------
// Chat cards: a voice or chat hook can write each reply's table-facing text to a cards file (setting
// "Chat cards file") in Foundry's data folder ({batches: [{seq, cards}]}, cards in narrate's shape), and
// the GM client reads it through Foundry and posts what is new. A worker keeps the time, because a covered
// GM tab's own timers slow to once a minute. Batches older than CARD_MAX_AGE are never posted.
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

// Secret tests for PCs (a Perception test to notice something, a Cunning (Historical Lore) recall, a
// Perception (Empathy) read of an NPC): rolled quietly from each sheet and whispered to the GM, never
// shown to the player. Each uses the PC's best focus among the ones named.
async function secret(pcs, spec, tn, { bonus = 0, label = "" } = {}) {
  const out = {};
  for (const doc of pcDocsOf(pcs)) {
    const r = await test(doc, spec, { tn, bonus, secret: true, label });
    out[doc.name] = { test: r.test, total: r.total, dragon: r.dragon, success: r.success, ...(r.sp ? { sp: r.sp } : {}) };
  }
  return out;
}

// A deliberate search: every searching PC's secret test (Perception (Searching) by default) against the
// TN, then the clock. With `trigger`, the TN comes from that detect trigger, and a find retires it.
async function search({ tn, trigger, pcs, test: spec, minutes = 10, label = "" } = {}) {
  const docs = pcs ? pcDocsOf(pcs) : scene().tokens.contents.filter((t) => isParty(t) && t.actor?.type === "character");
  const region = trigger ? regionNamed(trigger) : null;
  const t = region ? foundry.utils.deepClone(triggerOf(region)) : null;
  const target = tn ?? t?.tn;
  if (!Number.isFinite(target)) throw new Error("search needs tn or a detect trigger");
  const rolled = await secret(docs, spec ?? t?.test ?? "Perception (Searching)", target, { label: label || trigger || "search" });
  const results = {};
  for (const doc of docs) {
    const r = rolled[doc.name];
    results[doc.name] = { test: r.test, total: r.total, found: !!r.success };
    if (t) (t.rolls ??= {})[doc.actor.id] = { name: doc.name, total: r.total, found: !!r.success, reason: "Search", at: game.time.worldTime };
  }
  if (t) {
    const finder = Object.entries(results).find(([, r]) => r.found)?.[0];
    if (finder && t.state === "armed") { t.state = "retired"; t.fired = { by: finder, how: "found", at: game.time.worldTime }; }
    await saveTrigger(region, t);
  }
  const time = minutes ? await advance(minutes) : clock();
  return { label: label || trigger || "search", tn: target, results, time };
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
    armed: triggers().filter((t) => t.state === "armed").map((t) => `${t.label} (${t.kind}${t.tn ? ` TN ${t.tn}` : ""})`),
    ...(look ? { sees: await perceiveLines(pcs) } : {}),
  };
}

// ---------------------------------------------------------------------------
// Town: buy, sell, give, coins. Items are found by name on the party's characters (and a party group
// actor, when there is one); an entry can be "Name" or {name, from, qty}.
// Dragon Age money: 1 gold piece = 100 silver, 1 silver = 100 copper. An item's cost is in silver.

const CP = { gp: 10000, sp: 100, cp: 1 };
const PHYSICAL = ["weapon", "armor", "shield", "equipment", "consumable", "rune"];

function partyHolders() {
  const chars = partyActors();
  const group = game.actors.find((a) => a.type === "group" && a.hasPlayerOwner);
  return [...chars, group].filter(Boolean);
}

function findItem(entry) {
  const spec = typeof entry === "string" ? { name: entry } : entry;
  const want = spec.name.toLowerCase();
  const holders = spec.from ? [actorNamed(spec.from)] : partyHolders();
  const hits = holders.flatMap((a) => a.items.filter((i) => PHYSICAL.includes(i.type) && i.name.toLowerCase() === want).map((item) => ({ actor: a, item })));
  if (!hits.length) throw new Error(`No item "${spec.name}" on ${holders.map((a) => a.name).join(", ")}`);
  if (hits.length > 1 && !spec.from && new Set(hits.map((h) => h.actor.id)).size > 1) throw new Error(`"${spec.name}" is on ${hits.map((h) => h.actor.name).join(", ")}; give {name, from}`);
  const piles = hits.filter((h) => h.actor.id === hits[0].actor.id).map((h) => h.item);
  const have = piles.reduce((n, i) => n + (i.system.quantity ?? 1), 0);
  if (spec.qty && spec.qty > have) throw new Error(`${hits[0].actor.name} has only ${have} ${spec.name}`);
  return { ...hits[0], piles, qty: spec.qty ?? have };
}

function findItems(entries) {
  const found = [], errors = [];
  for (const entry of [entries].flat()) {
    try { found.push(findItem(entry)); } catch (e) { errors.push(e.message); }
  }
  if (errors.length) throw new Error(`Nothing done: ${errors.join("; ")}`);
  return found;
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

// Puts a new item on an actor, joining a stack of the same consumable or gear it already has.
async function addItem(actor, doc, qty = 1) {
  const count = (doc.system.quantity ?? 1) * qty;
  const stack = actor.items.find((i) => i.type === doc.type && i.name === doc.name);
  if (stack && ["consumable", "equipment"].includes(doc.type)) return stack.update({ "system.quantity": (stack.system.quantity ?? 1) + count });
  const data = doc.toObject();
  delete data._id;
  data.system.quantity = count;
  if ("equipped" in data.system) data.system.equipped = false;
  return actor.createEmbeddedDocuments("Item", [data]);
}

function moneyOf(actor) {
  return { gold: 0, silver: 0, copper: 0, ...(actor.system.money ?? {}) };
}

function cpOf(m = {}) {
  return (Number(m.gold) || 0) * CP.gp + (Number(m.silver) || 0) * CP.sp + (Number(m.copper) || 0);
}

function splitCp(cp) {
  let left = Math.max(0, Math.round(cp));
  const gold = Math.floor(left / CP.gp); left -= gold * CP.gp;
  const silver = Math.floor(left / CP.sp); left -= silver * CP.sp;
  return { gold, silver, copper: left };
}

function coinText(c) {
  const m = typeof c === "number" ? splitCp(c) : c;
  const parts = [["gold", "gp"], ["silver", "sp"], ["copper", "cp"]].filter(([k]) => m?.[k]).map(([k, a]) => `${m[k]} ${a}`);
  return parts.join(" ") || "0 cp";
}

// Coins from "2 gp 50 sp", a number (silver, as item costs are) or {gold, silver, copper}, in copper.
function coinsOf(money) {
  let cp = 0;
  if (typeof money === "number") cp = Math.round(money * CP.sp);
  else if (typeof money === "object") cp = cpOf(money);
  else for (const [, n, k] of String(money).toLowerCase().matchAll(/(\d+(?:\.\d+)?)\s*(gp|sp|cp|gold|silver|copper)/g)) cp += Math.round(Number(n) * CP[{ gold: "gp", silver: "sp", copper: "cp" }[k] ?? k]);
  if (!(cp > 0)) throw new Error(`No coins in ${JSON.stringify(money)}: use "2 gp 50 sp", a number of silver, or {gold: 2}`);
  return cp;
}

// Takes `cost` copper from an actor's purse, breaking larger coins for change. False when it is short.
async function payCoins(actor, cost) {
  const have = cpOf(moneyOf(actor));
  if (have < cost) return false;
  await actor.update({ "system.money": splitCp(have - cost) });
  return true;
}

async function addCoins(actor, cp) {
  await actor.update({ "system.money": splitCp(cpOf(moneyOf(actor)) + cp) });
}

function priceCp(item, qty = 1) {
  return Math.round((Number(item.system.cost) || 0) * CP.sp * qty);
}

// Sells items at half their cost, or `full: true`. Coins go to the holder, or to `to`.
async function sell(entries, { full = false, to } = {}) {
  const out = [];
  let total = 0;
  for (const { actor, item, qty, piles } of findItems(entries)) {
    const value = full ? priceCp(item, qty) : Math.floor(priceCp(item, qty) / 2);
    const payee = to ? actorNamed(to) : actor;
    await fromPiles(piles, qty, removeFromPile);
    if (value) await addCoins(payee, value);
    total += value;
    out.push(`${qty > 1 ? `${qty} ` : ""}${item.name} from ${actor.name}: ${coinText(value)}${full ? " (full value)" : ""} to ${payee.name}`);
  }
  return { sold: out, total: coinText(total) };
}

// An item by name from the world's items or the dragonage compendiums: exact name first; otherwise every
// word of the request in the name, in any order.
async function itemDocNamed(itemName) {
  let doc = game.items.getName(itemName);
  if (doc) return doc;
  const words = itemName.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  const near = [];
  const packs = game.packs.filter((p) => p.documentName === "Item" && (p.metadata.packageName === SYSTEM || p.metadata.packageType === "world"));
  for (const pack of packs) {
    const rows = (await pack.getIndex()).filter((e) => PHYSICAL.includes(e.type));
    const hit = rows.find((e) => e.name.toLowerCase() === itemName.toLowerCase());
    if (hit) { doc = await pack.getDocument(hit._id); break; }
    for (const e of rows) {
      const have = new Set(e.name.toLowerCase().match(/[a-z0-9']+/g) ?? []);
      if (words.length && words.every((w) => have.has(w))) near.push({ pack, e });
    }
  }
  if (!doc && near.length && new Set(near.map((n) => n.e.name)).size === 1) doc = await near[0].pack.getDocument(near[0].e._id);
  if (!doc && near.length > 1) throw new Error(`"${itemName}" matches ${[...new Set(near.map((n) => n.e.name))].slice(0, 8).join("; ")}${near.length > 8 ? " and more" : ""}`);
  if (!doc) throw new Error(`No item "${itemName}" in the world or the dragonage compendiums`);
  return doc;
}

// Buys an item from the world's items or the dragonage compendiums. price: what the merchant asks, when
// it is not the listed cost ("3 sp", a number of silver).
async function buy(buyer, itemName, { qty = 1, price } = {}) {
  const actor = actorNamed(buyer);
  const doc = await itemDocNamed(itemName);
  const cost = price != null ? coinsOf(price) * qty : priceCp(doc, qty);
  if (!(await payCoins(actor, cost))) return `${actor.name} cannot afford ${doc.name} (${coinText(cost)}); has ${coinText(moneyOf(actor))}`;
  await addItem(actor, doc, qty);
  return `${actor.name} bought ${qty > 1 ? `${qty} ` : ""}${doc.name} for ${coinText(cost)}; has ${coinText(moneyOf(actor))} left`;
}

// Gives items and coins to any actor. from: the actor that hands them over (its items found by name,
// {name, qty} for part of a stack), or null to create them from the world's items or the dragonage
// compendiums (loot placed on an NPC, a reward). coins: "2 gp 50 sp", taken from `from` when there is one.
async function give(from, to, entries = [], { coins: money } = {}) {
  const target = actorNamed(to);
  const source = from ? actorNamed(from) : null;
  const list = [entries].flat().filter(Boolean);
  const found = source
    ? findItems(list.map((e) => (typeof e === "string" ? { name: e, from } : { ...e, from })))
    : await Promise.all(list.map(async (e) => ({ doc: await itemDocNamed(typeof e === "string" ? e : e.name), qty: (typeof e === "string" ? 1 : e.qty) ?? 1 })));
  const cost = money ? coinsOf(money) : 0;
  if (cost && source && cpOf(moneyOf(source)) < cost) throw new Error(`Nothing done: ${source.name} has ${coinText(moneyOf(source))}, not ${coinText(cost)}`);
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
        if ("equipped" in data.system) data.system.equipped = false;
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
  return `${source ? `${source.name} gave` : "Given"} ${target.name}: ${out.join(", ") || "nothing"}; ${target.name} has ${coinText(moneyOf(target))}`;
}

function coins(names) {
  const actors = names ? [names].flat().map(actorNamed) : partyHolders();
  return actors.map((a) => `${a.name}: ${coinText(moneyOf(a))}`);
}

// Resources that run out, one line per PC (every party character, or the named ones): Health, Mana,
// Fatigue, whether the breather is spent this encounter, and consumables by count. Read at session start
// and before each PC's turn.
function resources(names) {
  const actors = names ? [names].flat().map((n) => (typeof n === "string" ? actorNamed(n) : n.actor ?? n)) : partyActors();
  return actors.map((a) => {
    const s = a.system, parts = [];
    if (s.health) parts.push(`Health ${s.health.value}/${s.health.max}${barrierOf(a) ? ` +${barrierOf(a)} barrier` : ""}`);
    if (s.mana?.max) parts.push(`Mana ${s.mana.value}/${s.mana.max}`);
    // The Fortune for Dragon Age module's pool, when it is active.
    const fortune = game.modules?.get("dragonage-fortune")?.active ? globalThis.DragonAgeFortune?.get?.(a) : null;
    if (fortune?.max) parts.push(`Fortune ${fortune.value}/${fortune.max}`);
    if (s.fatigue?.on && s.fatigue.total) parts.push(`Fatigue ${s.fatigue.total}${s.fatigue.penalty ? ` (-${s.fatigue.penalty} to tests)` : ""}`);
    const enc = a.getFlag(SYSTEM, "encounter");
    if (enc?.breather) parts.push("breather taken");
    if (s.stuntBonus) parts.push(`+${s.stuntBonus} SP on stunts`);
    const consumables = a.items.filter((i) => i.type === "consumable" && (i.system.quantity ?? 1) > 0).map((i) => `${i.name} x${i.system.quantity ?? 1}`);
    if (consumables.length) parts.push(`consumables: ${consumables.join(", ")}`);
    const conds = conditionsOf(a);
    if (conds.length) parts.push(`conditions: ${conds.join(", ")}`);
    return `${a.name}: ${parts.join("; ")}`;
  });
}

// Rests for the party (or the named PCs) through the system's own recovery: {type: "breather"} after an
// encounter (Health back, once each encounter), or a rest of `hours` (8 by default, asleep): sleep
// brings Health back, an hour's rest brings Mana back, 8 hours all of it.
async function rest(pcs, { type = "rest", hours = 8, sleep: asleep = true } = {}) {
  const actors = pcs ? pcDocsOf(pcs).map((d) => d.actor) : partyActors();
  const R = DA().recovery;
  if (type === "breather") {
    const lines = [];
    for (const a of actors) lines.push((await R.breather(a, { chat: false })).line);
    await ChatMessage.create({ speaker: { alias: "GM" }, content: `<p><b>Breather</b></p><ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>` });
    return { type, lines, resources: resources(actors) };
  }
  await R.restDialog(actors, { hours, sleep: asleep, speaker: { alias: "GM" } });
  const time = await advance(hours * 60);
  return { type, hours, slept: asleep, time: time.text, resources: resources(actors) };
}

// A hidden creature on the map. "vanish": off the map (hidden). "found": a test located it, so it is on the
// map. "attacks": it shows itself.
async function unseen(name, event) {
  const d = tok(name);
  if (event === "vanish") await d.update({ hidden: true });
  else if (event === "found" || event === "attacks") await d.update({ hidden: false });
  else throw new Error(`unseen: "${event}" is not vanish, found or attacks`);
  sync();
  return `${d.name}: ${event}`;
}

// Ends the encounter without Foundry's confirmation dialog, which would hang an API call. Marks and
// barriers made for it are removed.
async function endEncounter() {
  const c = game.combat;
  if (!c) return "No active encounter";
  await c.delete();
  const s = scene();
  const marks = s.regions.filter((m) => m.getFlag(MODULE, "label"));
  if (marks.length) await s.deleteEmbeddedDocuments("Region", marks.map((m) => m.id));
  const walls = s.walls.filter((w) => w.getFlag(MODULE, "barrier"));
  if (walls.length) await s.deleteEmbeddedDocuments("Wall", walls.map((w) => w.id));
  turnStates.clear();
  for (const t of s.tokens) if (t.actor?.getFlag(MODULE, "pressing")) await t.actor.unsetFlag(MODULE, "pressing");
  await unpause();
  return "Encounter ended";
}

// ---------------------------------------------------------------------------
// Exploration triggers: GM-only regions that halt a player's token where a GM at the table would.
// The trigger lives on the region flag flags.solo-gm-dragonage.trigger; an Execute Script behavior calls
// SoloAGETrigger on every client. The moving player's client stops the token at the region edge;
// the GM client checks, pauses the game and whispers Claude what happened.
//   detect     a hidden thing noticed with a Perception test at or above its TN as a PC comes near.
//              AGE has no passive Perception, so each party PC's secret test is rolled when the trigger is
//              made (whispered to the GM, kept on the trigger), and the token halts only when that PC
//              succeeded. need: "search" leaves it to an active search (SoloAGE.search) instead.
//   trigger    a trap or hazard's own trigger (plate, trip line, proximity). Always halts.
//   reveal     the first view of a space not behind a door. Halts once.
//   encounter  where creatures notice the party, or the party them. Halts once.
//   note       whispers Claude, no halt.
// State: "armed" fires; "retired" is inert (behavior disabled) until rearmed.

const TRIGGER_COLORS = { detect: "#4a90d9", trigger: "#d94a4a", reveal: "#d9b44a", encounter: "#a04ad9", note: "#4ad98a" };
const RETIRED_COLOR = "#7a7a7a";
const TRIGGER_SOURCE = "await globalThis.SoloAGETrigger?.(event, region);";

function triggerOf(region) {
  return region.getFlag(MODULE, "trigger") ?? null;
}

function halts(t) {
  return t.kind !== "detect" && t.kind !== "note";
}

const ACTIVE_IN_COMBAT = new Set(["detect", "trigger"]);
function asleepInCombat(t) {
  return !!game.combat?.started && !(t.inCombat ?? ACTIVE_IN_COMBAT.has(t.kind));
}

function triggerBehavior(region) {
  return region.behaviors.find((b) => b.type === "executeScript" && b.system.source?.includes("SoloAGETrigger")) ?? null;
}

globalThis.SoloAGETrigger = async (event, region) => {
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

// Whether this PC notices a detect trigger as it walks in: its test rolled when the trigger was made,
// kept on the trigger, so the moving client knows too and a find stops the token at the edge.
function willFind(t, actor) {
  if (t.kind !== "detect" || t.need === "search" || t.rolls?.[actor.id]) return false;
  return !!t.pre?.[actor.id]?.found;
}

async function saveTrigger(region, t) {
  const retired = t.state === "retired";
  const update = { [`flags.${MODULE}.trigger`]: t };
  if (t.own) update.color = retired ? RETIRED_COLOR : TRIGGER_COLORS[t.kind];
  await region.update(update);
  const b = triggerBehavior(region);
  if (b && b.disabled !== retired) await b.update({ disabled: retired });
}

// The secret tests for a detect trigger, one per party character without one yet.
async function preRoll(t, actors = partyActors()) {
  t.pre ??= {};
  const lines = [];
  for (const a of actors) {
    if (t.pre[a.id]) continue;
    const s = testSpec(t.test);
    const focus = focusFor(a, s.ability, s.focus);
    const r = await DA().dice.quietTest(a, s.ability, focus?.name ?? "", { tn: t.tn });
    t.pre[a.id] = { name: a.name, total: r.total, found: r.total >= t.tn, test: r.label };
    lines.push(`${a.name} ${r.label} ${r.total} ${r.total >= t.tn ? "WOULD NOTICE" : "would miss"}`);
  }
  if (lines.length) await gmWhisper(`<b>${t.label}</b> (detect, TN ${t.tn}${t.need === "search" ? ", search only" : ""}): secret tests rolled ahead: ${lines.join("; ")}.`);
  return lines;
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
    let pre = t.pre?.[actor.id];
    let late = false;
    if (!pre) { await preRoll(t, [actor]); pre = t.pre[actor.id]; late = true; }
    const found = pre.found;
    t.rolls[actor.id] = { name: token.name, total: pre.total, found, reason: late ? "rolled on entry" : "rolled ahead", at };
    if (found) {
      t.state = "retired";
      t.fired = { by: token.name, how: "found", at };
      haltGame();
      if (!atDoor && !late) await snapStopped(token);
      if (late) token.stopMovement?.();
    }
    await saveTrigger(region, t);
    await gmWhisper(`<b>${t.label}</b>: ${token.name} ${found ? (atDoor ? "NOTICED it as the door opened, game paused" : "NOTICED it, token stopped, game paused") : "did not notice, no halt"} (${pre.test} ${pre.total} vs TN ${t.tn}).`);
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
  await gmWhisper(`<b>${t.label}</b> (${t.kind}): ${token.name} entered${halts(t) ? ", token stopped, game paused" : ""}.${t.notes ? ` ${t.notes}` : ""}`);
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
  const tn = opts.tn ?? opts.dc;
  if (kind === "detect" && !Number.isFinite(tn)) throw new Error("A detect trigger needs tn");
  return {
    kind, label, state: "armed", own: false, once: opts.once ?? true, notes: opts.notes ?? "", inCombat: opts.inCombat ?? ACTIVE_IN_COMBAT.has(kind),
    ...(kind === "detect" ? { tn, need: opts.need ?? "notice", test: testSpec(opts.test ?? "Perception (Seeing)").label, rolls: {}, pre: {}, of: opts.of ?? null, doors: opts.doors ?? [], doorYards: opts.doorYards ?? 12 } : {}),
  };
}

// New GM-only trigger region over grid squares ([x, y], a list, or {from, to}).
//   addTrigger("detect", "Tripwire", [[4,5],[5,5]], {tn: 13, test: "Perception (Seeing)", of: "Tripwire trap"})
async function addTrigger(kind, label, squares, opts = {}) {
  const s = scene();
  if (s.regions.some((r) => r.name === label || triggerOf(r)?.label === label)) throw new Error(`A region named "${label}" already exists`);
  const t = { ...triggerData(kind, label, opts), own: true };
  if (kind === "detect" && t.need !== "search") await preRoll(t);
  const [region] = await s.createEmbeddedDocuments("Region", [{
    name: label, color: TRIGGER_COLORS[kind], shapes: squareShapes(squaresOf(squares)),
    visibility: CONST.REGION_VISIBILITY.GAMEMASTER,
    behaviors: [{ type: "executeScript", name: "Solo GM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }],
    flags: { [MODULE]: { trigger: t } },
  }]);
  return { label, kind, region: region.id, squares: squaresOf(squares).length, ...(kind === "detect" ? { wouldNotice: noticers(t) } : {}) };
}

function noticers(t) {
  if (t.need === "search") return "only an active search finds it";
  const who = Object.values(t.pre ?? {}).filter((p) => p.found).map((p) => `${p.name} (${p.total})`);
  return who.length ? who.join(", ") : "nobody in the party (secret tests rolled ahead)";
}

// Turns an existing region (the adventure's own hazard areas) into a trigger.
async function armRegion(name, kind, opts = {}) {
  const region = regionNamed(name);
  const t = triggerData(kind, opts.label ?? region.name, opts);
  if (kind === "detect" && t.need !== "search") await preRoll(t);
  await region.update({ [`flags.${MODULE}.trigger`]: t });
  if (!triggerBehavior(region))
    await region.createEmbeddedDocuments("RegionBehavior", [{ type: "executeScript", name: "Solo GM trigger", system: { events: ["tokenMoveIn"], source: TRIGGER_SOURCE } }]);
  return { label: t.label, kind, region: region.id, ...(kind === "detect" ? { wouldNotice: noticers(t) } : {}) };
}

// A detect ring: squares within `yards` of a region or squares, with line of sight to it, outside it.
async function addDetectAround(label, source, opts = {}) {
  const g = scene().grid.size;
  const core = typeof source === "string" ? regionSquares(regionNamed(source)) : squaresOf(source);
  if (typeof source === "string") opts = { of: triggerOf(regionNamed(source))?.label ?? source, ...opts };
  const n = Math.max(1, Math.round((opts.yards ?? 4) / yardsPerSquare()));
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
  const squares = opts.includeSource ? [...core, ...ring.values()] : [...ring.values()];
  return addTrigger("detect", label, squares, opts);
}

function triggers(s = scene()) {
  return s.regions.filter((r) => triggerOf(r)).map((r) => {
    const t = triggerOf(r);
    const rolls = Object.values(t.rolls ?? {}).map((x) => `${x.name} ${x.total}${x.found ? " found" : " missed"}`);
    return { label: t.label, kind: t.kind, state: t.state, ...(t.tn ? { tn: t.tn, need: t.need, test: t.test, wouldNotice: noticers(t) } : {}), ...(rolls.length ? { rolls } : {}), ...(t.fired ? { fired: t.fired } : {}) };
  });
}

// Rearms a trigger with fresh secret tests. With {pc}, only that PC gets a fresh chance.
async function rearm(label, { pc } = {}) {
  const region = regionNamed(label);
  const t = foundry.utils.deepClone(triggerOf(region));
  if (pc) {
    const actor = actorNamed(pc);
    delete t.rolls?.[actor.id];
    delete t.pre?.[actor.id];
    if (t.kind === "detect" && t.need !== "search") await preRoll(t, [actor]);
  } else {
    t.state = "armed";
    delete t.fired;
    if (t.kind === "detect") { t.rolls = {}; t.pre = {}; if (t.need !== "search") await preRoll(t); }
  }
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

async function removeTrigger(label) {
  const region = regionNamed(label);
  if (triggerOf(region)?.own) { await region.delete(); return `Deleted ${label}`; }
  await triggerBehavior(region)?.delete();
  await region.unsetFlag(MODULE, "trigger");
  return `Removed the trigger from ${region.name}`;
}

// Doors: the first time a player opens a door, the game pauses for the description.
// flags.solo-gm-dragonage.seen marks doors already described; markDoorsSeen() marks the open ones, or all.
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
    await gmWhisper(`<b>Door opened</b> at [${Math.floor(mid.x / g)}, ${Math.floor(mid.y / g)}] by ${opener?.name ?? user.name}, game paused for the description.`);
  }
  // Hidden things first seen through this door: each PC near it gets its test now.
  for (const region of s.regions.filter((r) => triggerOf(r)?.kind === "detect" && triggerOf(r).state === "armed" && triggerOf(r).doors?.includes(wall.id))) {
    const reach = (triggerOf(region).doorYards / yardsPerSquare() + 0.5) * g;
    for (const { t } of pcs.filter((p) => p.d <= reach))
      triggerQueue = triggerQueue.then(() => handleTrigger(region, t, { atDoor: true })).catch((err) => console.error(`${MODULE} | door trigger`, err));
  }
  await triggerQueue;
}

// ---------------------------------------------------------------------------
// Turn changes. However the tracker moves (Claude's endTurn, the player's End Turn button), the GM
// client runs the upkeep the dragonage system leaves to the GM: the ending combatant's end-of-turn ongoing
// effects and the new combatant's start-of-turn ones, Press the Attack ending at the presser's next turn,
// and Guard Up ending with the round. (The system itself ends "until your next turn" effects such as
// Defend, ticks its own spell effects and counts down a dying character.)

let turnChangeWork = Promise.resolve();
const turnChangeLines = [];
let lastTurnTokenId = null;
let lastRound = null;

async function onTurnChange(combat) {
  const prevId = lastTurnTokenId;
  const cur = combat.combatant?.token ?? null;
  lastTurnTokenId = cur?.id ?? null;
  const s = combat.scene ?? scene();
  const prev = prevId ? s?.tokens.get(prevId) : null;
  const lines = [];
  if (prev && prev.id !== cur?.id) for (const l of await runOngoing(prev, "end")) lines.push(`${prev.name}, end of turn: ${l}`);
  if (lastRound !== null && combat.round !== lastRound) {
    for (const c of combat.combatants) {
      const a = c.actor;
      const guard = a?.effects.filter((e) => e.getFlag(MODULE, "endOfRound") != null && e.getFlag(MODULE, "endOfRound") < combat.round) ?? [];
      if (guard.length) { await a.deleteEmbeddedDocuments("ActiveEffect", guard.map((e) => e.id)); lines.push(`${c.name}: ${guard.map((e) => e.name).join(", ")} ends with the round`); }
    }
  }
  lastRound = combat.round;
  if (cur) {
    if (cur.actor?.getFlag(MODULE, "pressing")) { await cur.actor.unsetFlag(MODULE, "pressing"); lines.push(`${cur.name}: Press the Attack ends`); }
    for (const l of await runOngoing(cur, "start")) lines.push(`${cur.name}, start of turn: ${l}`);
  }
  await expireBarriers(combat);
  if (lines.length) {
    turnChangeLines.push(...lines);
    if (turnChangeLines.length > 200) turnChangeLines.splice(0, turnChangeLines.length - 200);
    await ChatMessage.create({ content: `<p><b>Turn change</b>: ${lines.join("; ")}</p>`, speaker: { alias: "Solo GM" }, whisper: gmIds(), flags: { [MODULE]: { upkeep: true } } });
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

// Marks a party character as Claude's to play (a GM-run companion such as Mahariel) or the player's again.
async function companion(name, aiPlayed = true) {
  const a = actorNamed(name);
  if (aiPlayed) await a.setFlag(MODULE, "aiPlayed", true);
  else await a.unsetFlag(MODULE, "aiPlayed");
  return `${a.name} is ${aiPlayed ? "Claude's to play" : "the player's"}`;
}

// The apply-damage targets on a damage card: the actor uuids of its Apply buttons.
function applyTargetsOf(msg) {
  const out = new Set();
  for (const m of String(msg.content ?? "").matchAll(/data-da-action="apply-damage"[^>]*data-target-uuid="([^"]+)"|data-target-uuid="([^"]+)"[^>]*data-da-action="apply-damage"/g)) out.add(m[1] ?? m[2]);
  return [...out];
}

// Outcomes of creatures' tests against the player's spells, by cast message: {name: {total, resisted}}.
const playerSpellResists = new Map();

Hooks.once("init", () => {
  game.settings.register(MODULE, "autoApplyPlayerDamage", {
    name: "Apply the player's weapon damage to creatures they hit",
    hint: "The GM client applies a player's weapon or Arcane Lance damage card to the creatures it lists, and marks the card applied so its buttons are not pressed twice. Spell damage is left to the card's buttons, since a resisted spell may deal less.",
    scope: "world", config: true, type: Boolean, default: false,
  });
  game.settings.register(MODULE, "autoResistPlayerSpells", {
    name: "Roll creatures' tests against the player's spells",
    hint: "When a player casts a spell that allows a test at targeted creatures, the GM client rolls each creature's test against the caster's Spellpower and posts who resisted, so the player applies the right effects.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "chatCards", {
    name: "Post chat cards from a cards file",
    hint: "The GM client reads narration, NPC lines, rules and hand-offs from the cards file in Foundry's data folder and posts them to chat.",
    scope: "world", config: true, type: Boolean, default: false,
  });
  game.settings.register(MODULE, "cardsPath", {
    name: "Chat cards file",
    hint: "The file a voice or chat hook writes, relative to Foundry's data folder.",
    scope: "world", config: true, type: String, default: "solo-gm-cards/cards.json",
  });
  game.settings.register(MODULE, "reactionWindowSeconds", {
    name: "Seconds to wait after announcing a creature's action",
    hint: "The player's window to press Hold! before the action resolves.",
    scope: "world", config: true, type: Number, default: 4,
  });
  game.settings.register(MODULE, "yardsPerSquare", {
    name: "Yards per grid square",
    hint: "0 reads it from the scene (a grid measured in yards or metres); otherwise 2 yards a square, Dragon Age's usual scale.",
    scope: "world", config: true, type: Number, default: 0,
  });
  game.settings.register(MODULE, "pauseOnNewDoor", {
    name: "Pause when a player first opens a door",
    hint: "The game pauses so the GM can describe what lies beyond. Doors flagged seen do not pause.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM) {
    if (game.user.isGM) ui.notifications.warn(`${game.modules.get(MODULE)?.title ?? MODULE} needs the dragonage system; it is idle in this world.`);
    return;
  }

  // Card buttons on damage the GM client already applied.
  Hooks.on("renderChatMessageHTML", (msg, html) => {
    const applied = msg.getFlag(MODULE, "applied");
    if (!applied) return;
    const el = html instanceof HTMLElement ? html : html?.[0];
    el?.querySelectorAll('[data-da-action="apply-damage"]').forEach((b) => { b.disabled = true; b.title = `Applied by the GM: ${applied}`; });
  });

  if (!game.user.isGM) return;
  const activeGM = () => game.user === game.users.activeGM;

  // The player's weapon damage against creatures they do not own, applied by the GM client.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || !game.settings.get(MODULE, "autoApplyPlayerDamage") || msg.author?.isGM) return;
    const f = msg.flags?.[SYSTEM];
    if (f?.type !== "damage" || !f.damage?.total || ["heal", "barrier"].includes(f.damage.mode) || f.damage.source?.spell) return;
    const actors = (await Promise.all(applyTargetsOf(msg).map((u) => fromUuid(u).catch(() => null)))).filter((a) => a && !a.testUserPermission(msg.author, "OWNER"));
    if (!actors.length) return;
    const lines = [];
    for (const a of actors) {
      const before = a.system.health?.value ?? 0;
      await DA().combat.applyDamage(a, f.damage.total, { mode: f.damage.mode ?? "normal", injury: !!f.damage.injury, source: f.damage.source ?? null });
      lines.push(`${a.name} took ${before - (a.system.health?.value ?? 0)} (${a.system.health?.value ?? 0}/${a.system.health?.max ?? "?"})`);
    }
    await msg.setFlag(MODULE, "applied", lines.join("; "));
    await gmWhisper(`<b>${msg.speaker?.alias ?? "The player"}'s damage</b>: ${f.damage.total}${f.damage.mode && f.damage.mode !== "normal" ? ` ${f.damage.mode}` : ""} applied: ${lines.join("; ")}.`);
  });

  // The player's spell at targeted creatures: each creature's test against the caster's Spellpower,
  // rolled quietly by the GM client; the outcome (no numbers) is posted for the player.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || !game.settings.get(MODULE, "autoResistPlayerSpells") || msg.author?.isGM) return;
    const f = msg.flags?.[SYSTEM];
    if (f?.type !== "spell" || !f.targets?.length) return;
    const caster = ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
    const spell = caster?.items.get(f.itemId);
    if (!spell) return;
    const st = spellTestOf(spell);
    if (!st?.options.length || !st.spellpower) return;
    const tn = Number(spell.system.tn) || null;
    if (tn && (msg.rolls?.[0]?.total ?? 0) < tn) return;
    const spellpower = (caster.system.spellpower?.[spell.system.school] ?? 10);
    const results = {}, open = [], secretLines = [];
    for (const t of f.targets) {
      const a = await fromUuid(t.uuid).catch(() => null);
      if (!a || a.testUserPermission(msg.author, "OWNER")) continue;
      let best = null;
      for (const opt of st.options) {
        const focus = focusFor(a, opt.ability, opt.focus);
        const mod = (a.system.abilities?.[opt.ability]?.total ?? 0) + (a.system.focusBonus?.(opt.ability, focus?.name ?? "") ?? 0);
        if (!best || mod > best.mod) best = { opt, focus, mod };
      }
      const r = await DA().dice.quietTest(a, best.opt.ability, best.focus?.name ?? "", { tn: spellpower });
      const resisted = r.total >= spellpower;
      results[t.name] = { total: r.total, resisted };
      open.push(`${t.name} ${resisted ? "resists" : "fails to resist"}`);
      secretLines.push(`${t.name} ${r.label} ${r.total} vs Spellpower ${spellpower}: ${resisted ? "resisted" : "failed"}`);
    }
    if (!open.length) return;
    playerSpellResists.set(msg.id, results);
    if (playerSpellResists.size > 50) playerSpellResists.delete(playerSpellResists.keys().next().value);
    await ChatMessage.create({ speaker: { alias: "GM" }, content: `<p><b>${spell.name}</b>: ${open.join("; ")}. Apply the ${f.spellFx?.resisted?.length ? "resisted effects to those that resist" : "spell's effects to those that fail"}.</p>` });
    await gmWhisper(`<b>${spell.name}</b> (${caster.name}, Spellpower ${spellpower}${f.stunt?.points ? `; ${f.stunt.points} SP to spend, Skillful Casting would raise it` : ""}): ${secretLines.join("; ")}.`);
  });

  // A repeated test the player owes for an ongoing effect: their roll ends the effect on a success.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || msg.flags?.[SYSTEM]?.type !== "test" || !msg.rolls?.length) return;
    const actor = ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
    if (!actor) return;
    const doc = (msg.speaker?.token && scene().tokens.get(msg.speaker.token)) ?? actor.getActiveTokens?.(true, true)?.[0];
    if (!doc) return;
    const ability = msg.flags[SYSTEM].ability;
    const entry = ongoingOf(actor).find((o) => o.pendingSince && o.test && testSpec(o.test.test).ability === ability && (msg.timestamp ?? 0) >= o.pendingSince);
    if (!entry) return;
    const total = msg.rolls[0].total;
    if (total >= entry.test.tn) await gmWhisper(`<b>${entry.label}</b>: ${doc.name} passed (${total} vs TN ${entry.test.tn}). ${await endOngoing(doc, entry, "passed its test")}.`);
    else {
      await setOngoing(actor, ongoingOf(actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: null } : o)));
      await gmWhisper(`<b>${entry.label}</b>: ${doc.name} failed (${total} vs TN ${entry.test.tn}); it continues.`);
    }
  });

  Hooks.on("updateCombat", (combat, changes) => {
    if (!activeGM() || !("turn" in changes || "round" in changes)) return;
    turnChangeWork = turnChangeWork.then(() => onTurnChange(combat)).catch((err) => console.error(`${MODULE} | turn change`, err));
  });
  Hooks.on("deleteCombat", () => { lastTurnTokenId = null; lastRound = null; turnStates.clear(); });
  lastTurnTokenId = game.combat?.combatant?.tokenId ?? null;
  lastRound = game.combat?.round ?? null;

  Hooks.on("updateWall", onDoorOpened);

  if (game.settings.get(MODULE, "chatCards")) startCardRelay();

  // The world loads paused; the GM client unpauses it as soon as it connects.
  unpause();
});

// The API, on every client (the player's client only uses the trigger hook).
Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM) return;
  const api = {
    // state and movement
    sync, state, tok, distance, assertTurn, move, approach, reach, perceive, perceiveLines, markTerrain, terrainMap, setTargets, area, inArea,
    economy: (n) => economyLine(tok(n)), pressTheAttack, companion,
    // combat
    attack, cast, test, opposed, damage, heal, undoDamage, skirmish,
    condition, applyEffect, removeEffect, ongoing, endTurn, unpause, endEncounter, announce, holder, clearHold, installMacros,
    turn, resume, lastTurn, continueTurn, spellResists: (id) => (id ? playerSpellResists.get(id) : [...playerSpellResists.entries()].at(-1)?.[1]) ?? null,
    // the player's rolls
    requestRoll, waitForRoll, ask, waitForInitiative, rollInitiative, secret,
    // table and exploration
    clock, advance, post, narrate, mark, cardStatus, roll, search, explore, barrier, barrierHit, unseen,
    addTrigger, armRegion, addDetectAround, triggers, rearm, retire, removeTrigger, markDoorsSeen, regionSquares,
    // town and rest
    sell, buy, give, coins, resources, rest,
  };
  game.modules.get(MODULE).api = api;
  globalThis.SoloAGE = api;
  // Dungeon Turn's documents call SoloGM.*; keep that name when no other helper module holds it.
  if (!globalThis.SoloGM) globalThis.SoloGM = api;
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

// Dice So Nice stays off on the GM client: a crash there can stall the GM client's script calls.
function silenceGmDice() {
  if (game.user.isGM && game.dice3d) game.dice3d.isEnabled = () => false;
}
Hooks.once("ready", silenceGmDice);
Hooks.once("diceSoNiceReady", () => setTimeout(silenceGmDice, 0));
