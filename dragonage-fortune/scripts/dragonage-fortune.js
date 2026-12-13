// Fortune for Dragon Age: a heroic Fortune pool beside Health for the dragonage (AGE System) game system.
// Each character keeps Fortune on its actor flags (flags.dragonage-fortune.fortune {value, max}). The sheet
// shows it; test, attack and spell cards get a Spend Fortune button; damage cards get Shrug It Off, which
// buys back Health the hit took. Every spend is posted to chat.
// The pool's size and what Fortune buys are world settings, so the table's chosen rules can be entered
// as they are. The defaults are placeholders until then and say so.

const MODULE = "dragonage-fortune";
const SYSTEM = "dragonage";

// ---------------------------------------------------------------------------
// Settings and pure helpers.

// What Fortune can buy on a test card. effect: "bonus" (+amount to the result), "stunt" (+amount stunt
// points, only on a success with doubles), "note" (anything else; the GM rules on it).
const DEFAULT_OPTIONS = [
  { id: "bonus", label: "+1 to the test result", cost: 2, effect: "bonus", amount: 1 },
  { id: "stunt", label: "+1 stunt point", cost: 2, effect: "stunt", amount: 1 },
];

function parseOptions(text) {
  let list;
  try { list = JSON.parse(text); } catch { return { options: DEFAULT_OPTIONS, error: "the spend options setting is not valid JSON; using the defaults" }; }
  if (!Array.isArray(list)) return { options: DEFAULT_OPTIONS, error: "the spend options setting must be a JSON list; using the defaults" };
  const options = list.filter((o) => o && o.label && Number(o.cost) > 0).map((o, i) => ({
    id: String(o.id ?? `opt${i}`), label: String(o.label), cost: Math.floor(Number(o.cost)),
    effect: ["bonus", "stunt", "note"].includes(o.effect) ? o.effect : "note", amount: Number(o.amount) || 1, repeat: o.repeat !== false,
  }));
  return { options: options.length ? options : DEFAULT_OPTIONS, error: options.length ? null : "no usable spend options; using the defaults" };
}

// What a spend comes to: Fortune paid and what it buys, for `times` purchases of one option.
function priceOf(option, times = 1, have = Infinity) {
  const n = Math.max(1, Math.floor(times));
  const cost = option.cost * n;
  if (cost > have) return { ok: false, cost, why: `costs ${cost} Fortune, ${have} left` };
  return { ok: true, cost, amount: option.amount * n };
}

// A test's new standing after a bonus: total, and success against the TN when it has one.
function afterBonus(total, bonus, tn) {
  const t = total + bonus;
  return { total: t, success: tn ? t >= tn : null, turned: tn ? total < tn && t >= tn : false };
}

// Fortune to pay for `health` points of a hit shrugged off, at `rate` Fortune per point.
function shrugCost(health, rate) {
  return Math.ceil(Math.max(0, health) * Math.max(0, rate));
}

function setting(key) {
  try { return game.settings.get(MODULE, key); } catch { return undefined; }
}

function options() {
  return parseOptions(setting("spendOptions") ?? JSON.stringify(DEFAULT_OPTIONS)).options;
}

function hasFortune(actor) {
  if (!actor) return false;
  if (actor.type === "character") return true;
  return actor.type === "npc" && !!setting("npcFortune");
}

// The pool's maximum: a per-actor override, else the world formula with the actor's roll data.
function maxOf(actor) {
  const override = actor.getFlag(MODULE, "maxOverride");
  return Number.isFinite(override) ? override : formulaMax(actor);
}

function formulaMax(actor) {
  const formula = setting("maxFormula") || "0";
  try {
    const expr = Roll.replaceFormulaData(formula, actor.getRollData(), { missing: "0" });
    return Math.max(0, Math.floor(Roll.safeEval(expr)));
  } catch {
    return 0;
  }
}

function fortuneOf(actor) {
  const f = actor.getFlag(MODULE, "fortune");
  const max = maxOf(actor);
  return { value: Math.min(max, Math.max(0, Number.isFinite(f?.value) ? f.value : max)), max };
}

async function setValue(actor, value) {
  const { max } = fortuneOf(actor);
  const v = Math.min(max, Math.max(0, Math.floor(value)));
  await actor.setFlag(MODULE, "fortune", { value: v });
  return { value: v, max };
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function card(actor, title, lines) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<div class="dragonage chat-card da-fortune-card"><header class="card-header"><h3><i class="fa-solid fa-clover"></i> ${esc(title)}</h3></header>${lines.map((l) => `<p>${l}</p>`).join("")}</div>`,
    flags: { [MODULE]: { log: true } },
  });
}

// ---------------------------------------------------------------------------
// The API (globalThis.DragonAgeFortune, and the module's api).

function actorOf(a) {
  if (!a) throw new Error("No actor");
  if (typeof a !== "string") return a.actor ?? a;
  const t = canvas?.tokens?.placeables?.find((p) => p.name === a)?.actor;
  const found = t ?? game.actors.getName(a) ?? game.actors.find((x) => x.name.toLowerCase().startsWith(a.toLowerCase()));
  if (!found) throw new Error(`No actor "${a}"`);
  return found;
}

function get(a) {
  const actor = actorOf(a);
  return { name: actor.name, ...fortuneOf(actor) };
}

async function gain(a, n, { reason = "" } = {}) {
  const actor = actorOf(a);
  const before = fortuneOf(actor).value;
  const now = await setValue(actor, before + n);
  await card(actor, "Fortune", [`${esc(actor.name)} ${n >= 0 ? "gains" : "loses"} ${Math.abs(now.value - before)} Fortune${reason ? ` (${esc(reason)})` : ""}: ${now.value}/${now.max}.`]);
  return now;
}

async function restore(actors, { amount = "full", reason = "rest" } = {}) {
  const list = actors ? [actors].flat().map(actorOf) : game.actors.filter((x) => x.type === "character" && x.hasPlayerOwner);
  const lines = [];
  for (const actor of list) {
    const f = fortuneOf(actor);
    const now = await setValue(actor, amount === "full" ? f.max : f.value + Number(amount));
    lines.push(`${esc(actor.name)}: ${now.value}/${now.max}`);
  }
  if (lines.length) await ChatMessage.create({ speaker: { alias: "Fortune" }, content: `<div class="dragonage chat-card da-fortune-card"><header class="card-header"><h3><i class="fa-solid fa-clover"></i> Fortune restored${reason ? ` (${esc(reason)})` : ""}</h3></header><p>${lines.join("<br>")}</p></div>` });
  return lines;
}

async function setMax(a, max) {
  const actor = actorOf(a);
  if (max === null) await actor.unsetFlag(MODULE, "maxOverride");
  else await actor.setFlag(MODULE, "maxOverride", Math.max(0, Math.floor(max)));
  return get(actor);
}

// Spends Fortune on a test card: optionId from the spend options, times bought. Posts the spend and the
// test's new total.
async function spendOnTest(a, message, optionId, times = 1) {
  const actor = actorOf(a);
  const opt = options().find((o) => o.id === optionId);
  if (!opt) throw new Error(`No Fortune option "${optionId}"`);
  const f = fortuneOf(actor);
  const p = priceOf(opt, opt.repeat ? times : 1, f.value);
  if (!p.ok) throw new Error(`${opt.label} ${p.why}`);
  const flags = message?.flags?.[SYSTEM] ?? {};
  const total = message?.rolls?.[0]?.total ?? null;
  const tn = Number(flags.reroll?.tn) || null;
  const lines = [];
  if (opt.effect === "bonus" && total != null) {
    const r = afterBonus(total, p.amount, tn);
    lines.push(`+${p.amount} to the test: ${total} becomes <strong>${r.total}</strong>${tn ? ` vs TN ${tn}, ${r.success ? "success" : "failure"}${r.turned ? " (Fortune turned it)" : ""}` : ""}.`);
    for (const t of flags.targets ?? []) {
      const hit = r.total >= t.defense;
      lines.push(`Against ${esc(t.name)} (Defense ${t.defense}): ${hit ? "hit" : "miss"}${!t.hit && hit ? " (now a hit: roll damage from the card)" : ""}.`);
    }
  } else if (opt.effect === "stunt") {
    const doubles = !!flags.stunt;
    lines.push(`+${p.amount} stunt point${p.amount === 1 ? "" : "s"}${doubles ? ` (${(flags.stunt?.points ?? 0) + p.amount} in all)` : " (this roll has no doubles: the GM rules whether it counts)"}.`);
  } else {
    lines.push(`${esc(opt.label)}${p.amount > 1 ? ` x${p.amount}` : ""}: the GM rules on the effect.`);
  }
  const now = await setValue(actor, f.value - p.cost);
  lines.push(`Paid ${p.cost} Fortune: ${now.value}/${now.max} left.`);
  if (message?.id) await message.setFlag(MODULE, "spent", [...(message.getFlag(MODULE, "spent") ?? []), { actor: actor.uuid, option: opt.id, cost: p.cost, amount: p.amount }]).catch(() => {});
  await card(actor, `${actor.name} spends Fortune`, lines);
  return { spent: p.cost, ...now, lines };
}

// Shrug It Off: Fortune buys back Health a hit took (the blow only grazed). health: points to restore.
async function shrug(a, health, { source = "" } = {}) {
  const actor = actorOf(a);
  const rate = Number(setting("shrugRate")) || 1;
  const f = fortuneOf(actor);
  const hp = actor.system.health;
  const want = Math.min(Math.max(0, Math.floor(health)), hp ? hp.max - hp.value : health);
  if (!want) throw new Error(`${actor.name} has no lost Health to buy back`);
  const cost = shrugCost(want, rate);
  if (cost > f.value) throw new Error(`Shrugging off ${want} costs ${cost} Fortune; ${actor.name} has ${f.value}`);
  await actor.update({ "system.health.value": hp.value + want });
  const now = await setValue(actor, f.value - cost);
  await card(actor, `${actor.name} shrugs it off`, [`Fortune turns ${want} damage${source ? ` from ${esc(source)}` : ""} into a near miss: Health ${hp.value + want}/${hp.max}.`, `Paid ${cost} Fortune: ${now.value}/${now.max} left.`]);
  return { restored: want, spent: cost, ...now };
}

// ---------------------------------------------------------------------------
// Sheets, chat buttons and dialogs.

function sheetBox(actor) {
  const f = fortuneOf(actor);
  const gm = game.user.isGM;
  const el = document.createElement("div");
  el.className = "da-fortune-box";
  el.innerHTML = `<i class="fa-solid fa-clover"></i> <span class="da-fortune-label">Fortune</span>
    <button type="button" data-fortune="minus" title="Spend 1 Fortune">-</button>
    <span class="da-fortune-value">${f.value}</span> / <span class="da-fortune-max">${f.max}</span>
    <button type="button" data-fortune="plus" title="Gain 1 Fortune"${gm ? "" : " disabled"}>+</button>
    ${gm ? `<button type="button" data-fortune="max" title="Set this character's maximum (blank: the world formula)"><i class="fa-solid fa-sliders"></i></button>` : ""}`;
  el.querySelector('[data-fortune="minus"]').addEventListener("click", () => gain(actor, -1, { reason: "spent from the sheet" }));
  el.querySelector('[data-fortune="plus"]').addEventListener("click", () => gain(actor, 1, { reason: "GM" }));
  el.querySelector('[data-fortune="max"]')?.addEventListener("click", async () => {
    const v = await foundry.applications.api.DialogV2.prompt({
      window: { title: `${actor.name}: Fortune maximum` },
      content: `<div class="form-group"><label>Maximum (blank: world formula, now ${formulaMax(actor)})</label><input type="number" name="max" min="0" value="${actor.getFlag(MODULE, "maxOverride") ?? ""}"></div>`,
      ok: { callback: (event, button) => button.form.elements.max.value },
      rejectClose: false,
    });
    if (v === null || v === undefined) return;
    await setMax(actor, v === "" ? null : Number(v));
  });
  return el;
}

function onRenderSheet(app, element) {
  const actor = app.document ?? app.actor;
  if (!hasFortune(actor) || !actor.isOwner) return;
  const root = element instanceof HTMLElement ? element : element?.[0];
  const content = root?.querySelector(".window-content") ?? root;
  if (!content) return;
  content.querySelector(".da-fortune-box")?.remove();
  content.prepend(sheetBox(actor));
}

async function spendDialog(actor, message) {
  const opts = options();
  const f = fortuneOf(actor);
  const rows = opts.map((o, i) => `<label class="da-fortune-opt"><input type="radio" name="opt" value="${esc(o.id)}"${i === 0 ? " checked" : ""}> ${esc(o.label)} <em>(${o.cost} Fortune${o.repeat ? " each" : ""})</em></label>`).join("");
  const res = await foundry.applications.api.DialogV2.prompt({
    window: { title: `${actor.name}: spend Fortune (${f.value}/${f.max})` },
    content: `<div class="da-fortune-dialog">${rows}<div class="form-group"><label>Times</label><input type="number" name="times" min="1" value="1"></div>${setting("placeholderNote") ? `<p class="hint">These costs are the table's settings (placeholders until the Fortune rules are entered).</p>` : ""}</div>`,
    ok: { label: "Spend", callback: (event, button) => ({ opt: button.form.querySelector('input[name="opt"]:checked')?.value, times: Number(button.form.elements.times.value) || 1 }) },
    rejectClose: false,
  });
  if (!res?.opt) return;
  try { await spendOnTest(actor, message, res.opt, res.times); } catch (err) { ui.notifications.warn(err.message); }
}

async function shrugDialog(actor, message) {
  const total = Number(message.flags?.[SYSTEM]?.damage?.total) || 0;
  const hp = actor.system.health;
  const lost = hp ? hp.max - hp.value : 0;
  const rate = Number(setting("shrugRate")) || 1;
  const f = fortuneOf(actor);
  const v = await foundry.applications.api.DialogV2.prompt({
    window: { title: `${actor.name}: shrug it off with Fortune (${f.value}/${f.max})` },
    content: `<div class="form-group"><label>Health to buy back (${rate} Fortune each; the hit rolled ${total}, ${lost} Health is down)</label><input type="number" name="hp" min="1" value="${Math.min(lost, total, Math.floor(f.value / rate)) || 1}"></div>`,
    ok: { label: "Shrug it off", callback: (event, button) => Number(button.form.elements.hp.value) || 0 },
    rejectClose: false,
  });
  if (!v) return;
  try { await shrug(actor, v, { source: message.flags?.[SYSTEM]?.damage?.source?.name ?? message.speaker?.alias ?? "" }); } catch (err) { ui.notifications.warn(err.message); }
}

// The PCs a user can spend Fortune for on a damage card: those the card's Apply buttons name, else their own.
async function damagedActors(message) {
  const uuids = [...String(message.content ?? "").matchAll(/data-target-uuid="([^"]+)"/g)].map((m) => m[1]);
  const found = (await Promise.all([...new Set(uuids)].map((u) => fromUuid(u).catch(() => null)))).filter((a) => a && a.isOwner && hasFortune(a));
  if (found.length) return found;
  return game.user.character && hasFortune(game.user.character) ? [game.user.character] : [];
}

function onRenderMessage(message, html) {
  const el = html instanceof HTMLElement ? html : html?.[0];
  const f = message.flags?.[SYSTEM];
  if (!el || !f || message.getFlag(MODULE, "log")) return;
  if (["test", "attack", "spell"].includes(f.type)) {
    const actor = ChatMessage.getSpeakerActor(message.speaker);
    if (!hasFortune(actor) || !actor.isOwner || !(fortuneOf(actor).value > 0)) return;
    const bar = document.createElement("div");
    bar.className = "card-buttons da-fortune-buttons";
    bar.innerHTML = `<button type="button"><i class="fa-solid fa-clover"></i> Spend Fortune</button>`;
    bar.querySelector("button").addEventListener("click", (ev) => { ev.preventDefault(); spendDialog(actor, message); });
    (el.querySelector(".chat-card") ?? el.querySelector(".message-content") ?? el).append(bar);
  } else if (f.type === "damage" && f.damage?.mode !== "heal" && f.damage?.mode !== "barrier") {
    damagedActors(message).then((actors) => {
      for (const actor of actors) {
        if (!(fortuneOf(actor).value > 0)) continue;
        const bar = document.createElement("div");
        bar.className = "card-buttons da-fortune-buttons";
        bar.innerHTML = `<button type="button"><i class="fa-solid fa-clover"></i> ${esc(actor.name)}: shrug it off</button>`;
        bar.querySelector("button").addEventListener("click", (ev) => { ev.preventDefault(); shrugDialog(actor, message); });
        (el.querySelector(".chat-card") ?? el.querySelector(".message-content") ?? el).append(bar);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Hooks.

Hooks.once("init", () => {
  game.settings.register(MODULE, "maxFormula", {
    name: "Fortune maximum",
    hint: "A formula with the character's roll data (@level, @cons, @will...). Placeholder default; set it to the table's Fortune rule. A character's own maximum can be set on their sheet.",
    scope: "world", config: true, type: String, default: "3 + @level",
  });
  game.settings.register(MODULE, "spendOptions", {
    name: "What Fortune buys on a test",
    hint: 'A JSON list of {"id", "label", "cost", "effect": "bonus" | "stunt" | "note", "amount", "repeat"}. Placeholder defaults; set them to the table\'s Fortune rule.',
    scope: "world", config: true, type: String, default: JSON.stringify(DEFAULT_OPTIONS),
  });
  game.settings.register(MODULE, "shrugRate", {
    name: "Fortune per point of Health shrugged off",
    hint: "What Shrug It Off costs on a damage card, per point of Health bought back. Placeholder default 1.",
    scope: "world", config: true, type: Number, default: 1,
  });
  game.settings.register(MODULE, "npcFortune", {
    name: "Adversaries have Fortune too",
    hint: "Off: only player characters (and companions) have a Fortune pool.",
    scope: "world", config: true, type: Boolean, default: false,
  });
  game.settings.register(MODULE, "placeholderNote", {
    name: "Mark the costs as placeholders",
    hint: "Shows a note in the spend dialog that the costs are not yet the table's rule. Turn off once the settings hold the real rule.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM) return;
  const bad = parseOptions(setting("spendOptions") ?? "[]").error;
  if (bad && game.user.isGM) ui.notifications.warn(`Fortune: ${bad}`);
  Hooks.on("renderActorSheetV2", onRenderSheet);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  Hooks.on("updateActor", (actor, changes) => {
    if (!foundry.utils.hasProperty(changes, `flags.${MODULE}`) && !foundry.utils.hasProperty(changes, "system.details.level")) return;
    for (const app of Object.values(actor.apps ?? {})) app.render?.();
  });
  const api = { get, gain, spend: spendOnTest, shrug, restore, setMax, options };
  game.modules.get(MODULE).api = api;
  globalThis.DragonAgeFortune = api;
});
