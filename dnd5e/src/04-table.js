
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
