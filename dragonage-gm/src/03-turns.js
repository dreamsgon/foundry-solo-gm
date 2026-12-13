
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
