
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
