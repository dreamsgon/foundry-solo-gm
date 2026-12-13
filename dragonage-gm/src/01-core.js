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
