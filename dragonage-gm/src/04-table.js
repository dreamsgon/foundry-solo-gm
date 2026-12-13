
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
