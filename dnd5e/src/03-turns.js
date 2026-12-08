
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
