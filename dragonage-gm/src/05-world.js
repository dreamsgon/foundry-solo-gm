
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
