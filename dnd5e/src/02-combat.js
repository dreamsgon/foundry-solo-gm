
// ---------------------------------------------------------------------------
// Damage. dnd5e applies a list of damage descriptions ({value, type, properties}), with the target's
// resistances, immunities and vulnerabilities, through actor.applyDamage. The helpers keep a snapshot
// of hit points before each application, so undoDamage can put them back.

function damagesOf(rolls) {
  return [rolls].flat().filter(Boolean).map((r) => ({ value: Math.max(0, r.total), type: r.options?.type ?? "", properties: new Set(r.options?.properties ?? []) }));
}

function damageTotal(damages) {
  return damages.reduce((n, d) => n + d.value, 0);
}

function damageTypes(damages) {
  return [...new Set(damages.map((d) => d.type).filter(Boolean))];
}

function storeDamages(damages) {
  return damages.map((d) => ({ value: d.value, type: d.type, properties: [...(d.properties ?? [])] }));
}

function loadDamages(stored) {
  return stored.map((d) => ({ value: d.value, type: d.type, properties: new Set(d.properties ?? []) }));
}

// "2d6 fire", "2d6[fire] + 1d6[cold]", {formula, type}, or a list of them, as [{formula, type}].
function parseDamage(spec) {
  if (!spec) return [];
  if (Array.isArray(spec)) return spec.flatMap(parseDamage);
  if (typeof spec === "object") return [{ formula: String(spec.formula), type: spec.type ?? "" }];
  const s = String(spec).trim();
  if (/\[[a-z]+\]/i.test(s)) {
    return s.split(/\s*\+\s*(?=[^\]]*(?:\[|$))/).map((part) => {
      const m = part.match(/^(.*?)\s*\[([a-z]+)\]\s*$/i);
      return m ? { formula: m[1], type: m[2].toLowerCase() } : { formula: part, type: "" };
    });
  }
  const m = s.match(/^(.*?)\s+([a-z]+)$/i);
  if (m && (CONFIG.DND5E.damageTypes[m[2].toLowerCase()] || CONFIG.DND5E.healingTypes[m[2].toLowerCase()])) return [{ formula: m[1], type: m[2].toLowerCase() }];
  return [{ formula: s, type: "" }];
}

// Rolls damage from a formula spec and posts it as one chat message. crit doubles the dice.
async function rollDamage(spec, speakerDoc, flavor = "", { crit = false } = {}) {
  const DamageRoll = CONFIG.Dice.DamageRoll;
  const rolls = [];
  for (const p of parseDamage(spec)) {
    const r = new DamageRoll(p.formula, {}, { type: p.type, isCritical: crit });
    await r.evaluate();
    rolls.push(r);
  }
  const speaker = speakerDoc ? ChatMessage.getSpeaker({ token: speakerDoc }) : { alias: "DM" };
  let msg = null;
  try { msg = await ChatMessage.create({ type: "damage", rolls, speaker, flavor, system: { targets: [] } }); }
  catch { msg = await ChatMessage.create({ rolls, speaker, flavor }); }
  return { rolls, damages: damagesOf(rolls), messageId: msg?.id ?? null, total: rolls.reduce((n, r) => n + r.total, 0) };
}

// Hit point snapshots taken before the helpers apply damage or healing, so undoDamage can restore them.
let lastApplied = [];
function snapshot(doc) {
  const hp = hpOf(doc.actor);
  const death = doc.actor.system.attributes?.death;
  return { tokenId: doc.id, sceneId: doc.parent.id, name: doc.name, at: Date.now(), hp: { value: hp?.value, temp: hp?.temp ?? 0 }, death: death ? { success: death.success ?? 0, failure: death.failure ?? 0 } : null };
}

// Applies damage descriptions to a token with a multiplier (0.5 for a successful save against half
// damage). reduce: feet off the total first (Deflect Attacks). crit: a critical hit, for the death save
// rule. Then the upkeep dnd5e leaves to the DM: a creature's Concentration save (rolled by the GM
// client for anything not the player's), and a downed PC's failed death saves.
async function applyTo(doc, damages, { multiplier = 1, reduce = 0, crit = false, label = "", held = null } = {}) {
  const actor = doc.actor;
  const before = snapshot(doc);
  let list = damages;
  if (reduce) {
    let left = reduce;
    list = damages.map((d) => {
      const cut = Math.min(left, d.value);
      left -= cut;
      return { ...d, value: d.value - cut };
    });
  }
  await actor.applyDamage(list, { multiplier });
  lastApplied = [...lastApplied.filter((e) => Date.now() - e.at < 600000).slice(-30), { ...before, damages: storeDamages(damages), multiplier, crit, label }];
  await sleep(150);
  sync();
  const hpAfter = hpOf(actor);
  const lost = (before.hp.value + before.hp.temp) - ((hpAfter?.value ?? 0) + (hpAfter?.temp ?? 0));
  const notes = [];
  if (lost > 0 && !isPlayers(doc) && actor.concentration?.effects?.size && hpAfter?.value > 0) notes.push(await concentrationFor(doc, lost));
  if (lost > 0 && actor.type === "character" && before.hp.value === 0) notes.push(await downedHit(doc, lost, crit));
  else if (actor.type === "character" && before.hp.value > 0 && hpAfter?.value === 0) {
    const overflow = Math.max(0, damageTotal(list) * multiplier - before.hp.value - before.hp.temp);
    if (overflow >= hpAfter.max) notes.push(`${doc.name} takes ${overflow} damage past 0 HP, at least its HP maximum: instant death`);
    else notes.push(`${doc.name} drops to 0 HP: unconscious and making death saves`);
  }
  return { ...summarize(doc), ...(notes.filter(Boolean).length ? { notes: notes.filter(Boolean) } : {}) };
}

// A creature's Concentration save after damage, rolled from its token's actor; a failure ends it.
async function concentrationFor(doc, damage) {
  const actor = doc.actor;
  const dc = actor.getConcentrationDC?.(damage) ?? Math.max(10, Math.floor(damage / 2));
  const rolls = await actor.rollConcentration({ target: dc }, { configure: false }, { data: { speaker: ChatMessage.getSpeaker({ token: doc }) } });
  const r = rolls?.[0];
  if (!r) return `${doc.name}: Concentration save DC ${dc} not rolled`;
  const ok = r.isSuccess ?? r.total >= dc;
  if (!ok) await actor.endConcentration();
  return `${doc.name} Concentration save ${r.total} vs DC ${dc}: ${ok ? "holds" : "lost, concentration ended"}`;
}

// Damage to a PC already at 0 HP: one failed death save, two for a critical hit; damage at least its
// HP maximum kills outright.
async function downedHit(doc, damage, crit) {
  const actor = doc.actor;
  const death = actor.system.attributes.death;
  const max = hpOf(actor).max;
  if (damage >= max) {
    await actor.update({ "system.attributes.death.failure": 3 });
    return `${doc.name} took ${damage} damage at 0 HP, at least its HP maximum: dead`;
  }
  const failures = Math.min(3, (death.failure ?? 0) + (crit ? 2 : 1));
  await actor.update({ "system.attributes.death.failure": failures });
  return `${doc.name} took damage at 0 HP: ${crit ? "two failed death saves (critical hit)" : "one failed death save"}, ${failures}/3${failures >= 3 ? ", dead" : ""}`;
}

// Puts back the hit points (and death saves) a token had before the last damage the helpers applied
// to it. That damage is held again, so applyHeld or continueTurn({apply}) lands it once a late reaction
// is resolved.
async function undoDamage(name) {
  const t = tok(name);
  const e = lastApplied.findLast((x) => x.tokenId === t.id);
  if (!e) throw new Error(`No damage applied by the helpers to ${t.name} to undo`);
  await t.actor.update({
    "system.attributes.hp.value": e.hp.value, "system.attributes.hp.temp": e.hp.temp,
    ...(e.death ? { "system.attributes.death.success": e.death.success, "system.attributes.death.failure": e.death.failure } : {}),
  }, { dnd5e: { concentrationCheck: false } });
  lastApplied = lastApplied.filter((x) => x !== e);
  heldDamage = [...heldDamage.filter((h) => h.tokenId !== t.id), { tokenId: t.id, sceneId: e.sceneId, damages: e.damages, multiplier: e.multiplier, crit: e.crit, name: t.name, label: e.label }];
  await sleep(300);
  sync();
  return `${t.name}: damage undone -> ${who(summarize(t))}; held again: applyHeld or continueTurn({apply}) lands it once the reaction is resolved`;
}

// Damage held at a reaction window. applyHeld lands it: halve (Uncanny Dodge) and reduce (Deflect
// Attacks: {Nell: 9}, or a number for every target) by token name, skip for none.
let heldDamage = [];
async function applyHeld({ halve = [], reduce = 0, skip = [], multiplier } = {}) {
  if (!heldDamage.length) return "No held damage";
  const out = [];
  for (const h of heldDamage) {
    const t = game.scenes.get(h.sceneId)?.tokens.get(h.tokenId);
    if (!t) { out.push(`${h.name}: token is gone`); continue; }
    if ([skip].flat().includes(t.name)) { out.push(`${t.name}: skipped`); continue; }
    let mult = multiplier ?? h.multiplier;
    if ([halve].flat().includes(t.name)) mult *= 0.5;
    if (!mult) { out.push(`${t.name}: no damage (x0)`); continue; }
    const cut = typeof reduce === "number" ? reduce : (reduce?.[t.name] ?? 0);
    const after = await applyTo(t, loadDamages(h.damages), { multiplier: mult, reduce: cut, crit: h.crit, label: h.label });
    out.push(`${who(after)}${after.notes ? ` (${after.notes.join("; ")})` : ""}`);
  }
  heldDamage = [];
  return out;
}

// A public d20 roll against a DC in Foundry chat (a flat check, for a rule that calls for one).
async function flat(dc, label = "", speaker) {
  const roll = await new Roll("1d20").evaluate();
  const ok = roll.total >= dc;
  await roll.toMessage({ speaker: speaker ?? { alias: "DM" }, flavor: `d20 vs DC ${dc}${label ? ` (${label})` : ""}: <strong>${ok ? "success" : "failure"}</strong>` });
  return { dc, total: roll.total, success: ok };
}

// ---------------------------------------------------------------------------
// Attacks. An item by name (a weapon, a monster's Bite or Claw) with an attack activity. Advantage
// and disadvantage that dnd5e leaves to the DM are worked out from conditions and position, and each
// one is named in the result:
//   attacker: blinded, frightened, poisoned, prone, restrained (disadvantage); invisible, hiding (advantage)
//   target: blinded, paralyzed, petrified, restrained, stunned, unconscious (advantage); prone (advantage
//     within 5 ft, disadvantage beyond); invisible, hiding, dodging (disadvantage)
//   ranged: beyond normal range, or a hostile creature within 5 ft that is not incapacitated (disadvantage)
// A hit on a paralyzed or unconscious target from within 5 ft is a critical hit.
// adv / dis add a source (Pack Tactics, Reckless Attack, a reaction); auto: false turns the list off.

function itemNamed(actor, label, { types } = {}) {
  const low = String(label).toLowerCase();
  const items = actor.items.filter((i) => !types || types.includes(i.type));
  return items.find((i) => i.name === label) ?? items.find((i) => i.name.toLowerCase() === low)
    ?? items.find((i) => i.name.toLowerCase().startsWith(low)) ?? null;
}

function activitiesOf(item) {
  const a = item?.system.activities;
  return a ? [...(a.contents ?? a.values?.() ?? a)] : [];
}

function attackActivity(actor, label, activityName) {
  const item = itemNamed(actor, label);
  if (!item) return { error: `has no item "${label}" (attacks: ${actor.items.filter((i) => activitiesOf(i).some((a) => a.type === "attack")).map((i) => i.name).join(", ") || "none"})` };
  const acts = activitiesOf(item).filter((a) => a.type === "attack");
  const activity = activityName ? acts.find((a) => a.name.toLowerCase() === activityName.toLowerCase()) : acts[0];
  if (!activity) return { error: `has no attack on "${item.name}"${activityName ? ` named "${activityName}"` : ""}` };
  return { item, activity };
}

function acOf(actor) {
  return actor?.system.attributes?.ac?.value ?? 10;
}

function rollMode(a, t, activity, { mode, adv = [], dis = [], auto = true } = {}) {
  const advs = [adv].flat().filter(Boolean).map((x) => (x === true ? "given" : x));
  const diss = [dis].flat().filter(Boolean).map((x) => (x === true ? "given" : x));
  const kind = attackKind(activity, mode);
  const feet = footprintDistance(footprint(a), footprint(t));
  let autoCrit = false;
  if (auto) {
    const A = a.actor, T = t.actor;
    for (const s of ["blinded", "frightened", "poisoned", "prone", "restrained"]) if (hasStatus(A, s)) diss.push(`${a.name} ${s}`);
    for (const s of ["invisible", "hiding"]) if (hasStatus(A, s)) advs.push(`${a.name} ${s}`);
    for (const s of ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"]) if (hasStatus(T, s)) advs.push(`${t.name} ${s}`);
    if (hasStatus(T, "prone")) (feet <= 5 ? advs : diss).push(`${t.name} prone${feet <= 5 ? " within 5 ft" : " beyond 5 ft"}`);
    for (const s of ["invisible", "hiding"]) if (hasStatus(T, s)) diss.push(`${t.name} ${s}`);
    if (hasStatus(T, "dodging") && !isIncapacitated(T)) diss.push(`${t.name} dodging`);
    if (kind === "ranged") {
      const short = activity.item.system.range?.value ?? activity.range?.value;
      if (short && feet > short) diss.push(`beyond normal range (${short} ft)`);
      const close = scene().tokens.contents.find((o) => o.id !== a.id && isHostile(a, o) && !isDead(o) && !isIncapacitated(o.actor) && !o.hidden
        && footprintDistance(footprint(a), footprint(o)) <= 5);
      if (close) diss.push(`${close.name} within 5 ft of ${a.name}`);
    }
    autoCrit = feet <= 5 && (hasStatus(T, "paralyzed") || hasStatus(T, "unconscious"));
  }
  return { advs, diss, kind, feet, autoCrit };
}

// Range and reach for an attack: null when the attack can be made, or why not.
function attackRangeProblem(a, t, activity, mode) {
  const kind = attackKind(activity, mode);
  const feet = footprintDistance(footprint(a), footprint(t));
  if (kind === "melee") {
    const r = activity.range?.reach ?? activity.item.system.range?.reach ?? 5;
    if (!inReach(footprint(a), footprint(t), r) || wallBetween(center(footprint(a)), center(footprint(t)))) return `${t.name} is ${feet} ft from ${a.name}, out of reach (${r} ft) for ${activity.item.name}`;
    return null;
  }
  const long = activity.item.system.range?.long || activity.range?.long || activity.item.system.range?.value || activity.range?.value;
  if (long && feet > long) return `${t.name} is ${feet} ft from ${a.name}, beyond ${activity.item.name}'s long range (${long} ft)`;
  if (wallBetween(center(footprint(a)), center(footprint(t)), "sight")) return `a wall blocks ${a.name}'s line of sight to ${t.name}`;
  return null;
}

function outcomeOf(roll, ac, { autoCrit = false } = {}) {
  if (!roll) return "unknown";
  if (roll.isFumble) return "critical miss";
  if (roll.isCritical) return "critical";
  if (roll.total >= ac) return autoCrit ? "critical" : "hit";
  return "miss";
}

// hitPrompt: a reaction triggered by the hit itself (Shield): a window after the attack roll hits and
// before damage is rolled; continueTurn({acBonus: 5}) then rechecks the hit against AC + 5.
// onDamage: a reaction triggered by taking damage (Uncanny Dodge, Deflect Attacks), in a window between
// the damage roll and its application. declared: the player said ahead of time they take it, so the
// window stops the turn without waiting for Hold!.
// acBonus, with reaction naming it: a declared reaction that raises AC against this attack and has no
// effect on the sheet; the hit is judged against AC plus the bonus.
// outOfTurn: a reaction attack (reactionAttack), allowed when it is not the attacker's turn.
// downed: attack a PC who is down even though others stand; without it the attack stops the turn.
// mode: the attack mode ("thrown", "twoHanded", "offhand"); activity: the attack's name on the item.
async function attack(attacker, target, label, { prompt = "", onDamage = "", hitPrompt = "", declared = false, acBonus = 0, reaction = "", outOfTurn = false, downed = false, mode, activity: activityName, adv, dis, auto = true, as } = {}) {
  const a = outOfTurn ? creatureTok(attacker) : assertTurn(attacker);
  const t = tok(target);
  if (isDead(t)) throw new StepSkip(`${t.name} is already dead or defeated (HP ${hpOf(t.actor)?.value ?? "?"})`);
  if (!downed && isParty(t) && isDown(t)) {
    const up = scene().tokens.contents.filter((o) => isParty(o) && !o.hidden && o.actor?.type === "character" && !isDown(o));
    if (up.length) throw new StepSkip(`${t.name} is down and ${up.map((o) => o.name).join(", ")} ${up.length === 1 ? "stands" : "stand"}: choose a new target, or {downed: true} to attack anyway`, { replan: true });
  }
  if (hasStatus(t.actor, "coverTotal")) throw new StepSkip(`${t.name} has total cover and cannot be targeted`);
  const found = attackActivity(a.actor, label, activityName);
  if (found.error) throw new StepSkip(`${a.name} ${found.error}`);
  const { item, activity } = found;
  if (item.type === "weapon" && item.system.quantity === 0) throw new StepSkip(`${a.name} has no ${item.name} left`);
  const problem = attackRangeProblem(a, t, activity, mode);
  if (problem) throw new StepSkip(problem);
  if (outOfTurn) spend(a, "reaction", `${item.name} at ${t.name}`);
  else if (as) spend(a, as, `${item.name}`);
  else if (game.combat && !turnState(a).action) turnState(a).action = "Attack";
  setTargets(t);
  const m = rollMode(a, t, activity, { mode, adv, dis, auto });
  const modeText = m.advs.length && m.diss.length ? "advantage and disadvantage cancel" : m.advs.length ? "advantage" : m.diss.length ? "disadvantage" : "";
  const held = await announce(a, `${outOfTurn ? "reacts: " : ""}${!outOfTurn && turnState(a).attacks ? "attacks again" : "attacks"} ${t.name} with ${item.name}${modeText ? ` (${modeText})` : ""}.`, { prompt });
  if (held) return held;
  if (acBonus) await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: t }), content: `<p><strong>${t.name}:</strong> ${reaction || "a reaction"} (+${acBonus} AC against this attack).</p>` });
  const ac = acOf(t.actor) + acBonus;
  const rolls = await activity.rollAttack({ advantage: m.advs.length > 0, disadvantage: m.diss.length > 0, attackMode: mode, target: ac }, { configure: false }, {});
  const roll = rolls?.[0];
  if (!roll) throw new StepSkip(`dnd5e rolled nothing for ${a.name}'s ${item.name} (check ammunition and that the item is equipped)`);
  if (!outOfTurn && game.combat) turnState(a).attacks++;
  // Attacking gives away a hiding creature's position.
  if (hasStatus(a.actor, "hiding")) await a.actor.toggleStatusEffect("hiding", { active: false });
  const outcome = outcomeOf(roll, ac, { autoCrit: m.autoCrit });
  const result = { attacker: a.name, target: t.name, attack: item.name, total: roll.total, d20: roll.d20?.total ?? null, ac, outcome,
    ...(m.advs.length ? { advantage: m.advs } : {}), ...(m.diss.length ? { disadvantage: m.diss } : {}), ...(acBonus ? { recheck: `against AC ${ac} with ${reaction || "the reaction"} (+${acBonus})` } : {}) };
  if (!HIT.has(outcome)) return result;
  if (hitPrompt) {
    const text = `${item.name} ${outcome === "critical" ? "critically hits" : "hits"} ${t.name} (${roll.total}).`;
    const hitHeld = declared ? await declaredStop(a, text, hitPrompt) : await announce(a, text, { prompt: hitPrompt });
    if (hitHeld) {
      heldHit = { attackerId: a.id, targetId: t.id, sceneId: t.parent.id, label: item.name, activityId: activity.id, itemId: item.id, total: roll.total, natural: roll.d20?.total ?? null, crit: outcome === "critical", fumble: !!roll.isFumble, autoCrit: m.autoCrit, mode, name: t.name, onDamage };
      return { ...result, ...hitHeld, hitHeld: true };
    }
  }
  return attackDamage(a, t, activity, outcome, result, { onDamage, declared, mode });
}

// The damage half of an attack: rolled for the outcome, then applied after the damage window.
async function attackDamage(a, t, activity, outcome, result, { onDamage = "", declared = false, mode } = {}) {
  const crit = outcome === "critical";
  const rolls = await activity.rollDamage({ isCritical: crit, attackMode: mode }, { configure: false }, {});
  const damages = damagesOf(rolls);
  result.damage = damageTotal(damages);
  if (!rolls?.length) return { ...result, targetAfter: null, note: "no damage roll" };
  const held = await damageWindow(a, `${activity.item.name} hits ${t.name} for ${result.damage} ${damageTypes(damages).join(" and ")} damage${crit ? " (critical hit)" : ""}.`, onDamage, declared && !!onDamage);
  if (held) {
    heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, damages: storeDamages(damages), multiplier: 1, crit, name: t.name, label: activity.item.name }];
    return { ...result, ...held, damageHeld: true };
  }
  result.targetAfter = await applyTo(t, damages, { crit, label: activity.item.name });
  return result;
}

// Posts the damage about to land and waits the doubled window; returns a held result or null.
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

// An attack that hit and was held before its damage (hitPrompt: Shield and other reactions triggered by
// a hit). resolveHit rechecks it against the target's AC as it is now plus acBonus (Shield's +5 when no
// effect carries it), and rolls and applies the damage if it still hits.
let heldHit = null;

async function resolveHit(acBonus = 0) {
  if (!heldHit) return null;
  const h = heldHit;
  heldHit = null;
  const s = game.scenes.get(h.sceneId);
  const a = s?.tokens.get(h.attackerId), t = s?.tokens.get(h.targetId);
  if (!a || !t) return { attack: h.label, target: h.name, outcome: "token gone" };
  const ac = acOf(t.actor) + acBonus;
  const outcome = h.fumble ? "critical miss" : h.crit ? "critical" : h.total >= ac ? (h.autoCrit ? "critical" : "hit") : "miss";
  const result = { attacker: a.name, target: t.name, attack: h.label, total: h.total, ac, outcome, recheck: `against AC ${ac} now${acBonus ? ` (${acBonus > 0 ? "+" : ""}${acBonus} for the reaction)` : ""}` };
  if (!HIT.has(outcome)) return result;
  const activity = a.actor.items.get(h.itemId)?.system.activities?.get(h.activityId);
  if (!activity) return { ...result, note: "the attack's item is gone; roll damage by hand" };
  setTargets(t);
  return attackDamage(a, t, activity, outcome, result, { onDamage: h.onDamage, mode: h.mode });
}

// A token Claude may act for out of its own turn: anything but the player's PCs.
function creatureTok(name) {
  sync();
  const t = tok(name);
  if (isPlayers(t)) throw new Error(`${t.name} is the player's; Claude does not act for them`);
  return t;
}

// A creature's reaction attack outside its own turn (an Opportunity Attack): the same as attack, with
// no turn check, and it spends the creature's reaction. Returns the result with its readable line.
async function reactionAttack(creature, target, label, opts = {}) {
  const r = await attack(creature, target, label, { ...opts, outOfTurn: true });
  return { line: stepLine(r), ...r };
}

// ---------------------------------------------------------------------------
// Saving throws. Creatures and Claude's PC roll from their token's actor (rollSavingThrow), so the
// sheet's bonuses and advantages count. A paralyzed, petrified, stunned or unconscious creature fails
// Strength and Dexterity saves automatically. The player rolls their own PCs' saves from a request card.

const AUTO_FAIL = ["paralyzed", "petrified", "stunned", "unconscious"];

function abilityKey(name) {
  if (!name) return null;
  const n = String(name).toLowerCase();
  const abilities = CONFIG.DND5E.abilities;
  if (abilities[n]) return n;
  for (const [k, v] of Object.entries(abilities)) {
    const label = game.i18n.localize(v.label ?? "").toLowerCase();
    if (label === n || (v.fullKey && v.fullKey === n) || label.startsWith(n)) return k;
  }
  return n.slice(0, 3);
}

function skillKey(name) {
  if (!name) return null;
  const n = String(name).toLowerCase();
  const skills = CONFIG.DND5E.skills;
  if (skills[n]) return n;
  for (const [k, v] of Object.entries(skills)) {
    const label = game.i18n.localize(v.label ?? "").toLowerCase();
    if (label === n || (v.fullKey && v.fullKey === n) || label.replace(/\s+/g, "") === n.replace(/\s+/g, "")) return k;
  }
  return null;
}

// A statistic by name: {kind: "save" | "check" | "skill", key}. "dex", "Dexterity", "perception", "prc",
// "concentration", "death".
function statOf(stat, kind = "save") {
  const s = String(stat ?? "").toLowerCase();
  if (s === "concentration" || s === "death") return { kind: "save", key: s };
  const skill = skillKey(s);
  if (skill && kind !== "save") return { kind: "skill", key: skill };
  if (skill && !CONFIG.DND5E.abilities[s] && !abilityKey(s)) return { kind: "skill", key: skill };
  return { kind, key: abilityKey(s) };
}

async function rollSaveFor(doc, ability, dc, { advantage = false, disadvantage = false, secret = false, flavor, origin } = {}) {
  const key = abilityKey(ability);
  const auto = ["str", "dex"].includes(key) ? AUTO_FAIL.find((s) => hasStatus(doc.actor, s)) : null;
  if (auto) {
    await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: doc }), content: `<p><strong>${doc.name}</strong> fails the ${CONFIG.DND5E.abilities[key]?.label ? game.i18n.localize(CONFIG.DND5E.abilities[key].label) : key} save automatically (${auto}).</p>` });
    return { total: null, outcome: "failure", auto };
  }
  const message = { data: { speaker: ChatMessage.getSpeaker({ token: doc }), ...(flavor ? { flavor } : {}), ...(origin ? { system: origin } : {}) } };
  if (secret) message.rollMode = CONST.DICE_ROLL_MODES?.PRIVATE ?? "gmroll";
  const rolls = await doc.actor.rollSavingThrow({ ability: key, target: dc, advantage, disadvantage }, { configure: false }, message);
  const r = rolls?.[0];
  if (!r) return { total: null, outcome: null, error: `no ${key} save` };
  const ok = r.isSuccess ?? r.total >= dc;
  return { total: r.total, d20: r.d20?.total ?? null, outcome: ok ? "success" : "failure", messageId: r.parent?.id ?? null, ...(r.d20?.total === 20 ? { natural: 20 } : r.d20?.total === 1 ? { natural: 1 } : {}) };
}

// legendary: "auto" spends a Legendary Resistance on every failed save while any are left; otherwise a
// failure with some left says so, and legendaryResistance(name) spends one afterwards.
async function rollSaves(docs, ability, dc, opts = {}) {
  const out = {};
  for (const d of docs) {
    out[d.name] = await rollSaveFor(d, ability, dc, opts);
    const lr = d.actor.system.resources?.legres;
    if (out[d.name].outcome !== "failure" || !(lr?.value > 0)) continue;
    if (opts.legendary === "auto") {
      const line = await legendaryResistance(d.name, out[d.name].messageId).catch((e) => e.message);
      out[d.name] = { ...out[d.name], outcome: "success", legendary: line };
    } else out[d.name].legendary = `Legendary Resistance ${lr.value}/${lr.max} left: SoloDM.legendaryResistance("${d.name}") turns this failure into a success`;
  }
  return out;
}

// Spends a use of Legendary Resistance on a creature's failed save (its last one, or the save message
// given), the way the save card's button does. After the save was resolved, its damage and riders are
// Claude's to take back (undoDamage, condition).
async function legendaryResistance(name, messageId) {
  const t = creatureTok(name);
  const lr = t.actor.system.resources?.legres;
  if (!lr?.value) throw new Error(`${t.name} has no Legendary Resistance left`);
  const msg = messageId ? game.messages.get(messageId) : game.messages.contents.findLast((m) => m.type === "save" && m.speaker?.token === t.id && !m.system?.resisted);
  if (msg && t.actor.system.resistSave) await t.actor.system.resistSave(msg);
  else await t.actor.update({ "system.resources.legres.spent": (lr.spent ?? 0) + 1 });
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ token: t }), content: `<p><strong>${t.name}</strong> uses Legendary Resistance: the failed save becomes a success.</p>` });
  return `${t.name}: Legendary Resistance used, ${t.actor.system.resources.legres.value}/${lr.max} left`;
}

const ONSAVE = { half: 0.5, none: 0, full: 1 };

// Damage and riders by each target's save. rolls: {name: {total, outcome}}; docs: the targets.
// s: {ability, dc, label, damage (formula spec) or damages (rolled), onSave ("half", "none", "full"),
// multipliers ({success, failure} to override), riders ({failure: [...], success: [...]}), onDamage}.
async function resolveSaves(source, s, rolls, docs) {
  const byName = new Map(docs.map((d) => [d.name, d]));
  const result = { save: s.label ?? s.ability, dc: s.dc, outcomes: {} };
  let damages = s.damages ?? null;
  if (!damages && s.damage) damages = (await rollDamage(s.damage, source, s.label ?? "")).damages;
  if (damages) result.damage = damageTotal(damages);
  const onSave = ONSAVE[s.onSave ?? "half"] ?? 0.5;
  const mults = Object.fromEntries(Object.entries(rolls).map(([n, r]) => [n, s.multipliers?.[r.outcome] ?? (r.outcome === "success" ? onSave : 1)]));
  // The damage reaction window: riders still apply, the damage waits for applyHeld().
  let dmgHeld = null;
  if (damages && s.onDamage && source && Object.values(mults).some((m) => m > 0)) {
    dmgHeld = await damageWindow(source, `${s.label ?? "The effect"} deals ${result.damage} ${damageTypes(damages).join(" and ")} damage.`, s.onDamage, s.declared);
    if (dmgHeld) heldDamage = Object.entries(mults).map(([n, m]) => ({ tokenId: byName.get(n).id, sceneId: byName.get(n).parent.id, damages: storeDamages(damages), multiplier: m, name: n, label: s.label }));
  }
  for (const [name, r] of Object.entries(rolls)) {
    const out = (result.outcomes[name] = { total: r.total, outcome: r.outcome ?? r.error, ...(r.auto ? { auto: r.auto } : {}), ...(r.legendary ? { legendary: r.legendary } : {}) });
    const t = byName.get(name);
    if (damages && r.outcome) {
      const mult = mults[name];
      out.multiplier = mult;
      if (mult > 0 && !dmgHeld) {
        const after = await applyTo(t, damages, { multiplier: mult, label: s.label });
        if (after.notes) out.notes = after.notes;
      }
    }
    const riders = s.riders?.[r.outcome];
    if (riders) out.riders = await applyRiders(t, riders, { from: source });
    if (s.effects && r.outcome) out.effects = await s.effects(t, r.outcome);
    out.after = summarize(t);
  }
  return dmgHeld ? { ...result, ...dmgHeld, damageHeld: true } : result;
}

// Targets of a save: a list of names, or an area ({cone, sphere, cube, line, emanation}; see area()).
function saveTargets(spec, from) {
  if (spec && !Array.isArray(spec) && typeof spec === "object" && AREA_SHAPES.some((k) => k in spec)) return areaDocs({ from, ...spec });
  return docsOf(spec ?? []);
}

function docsOf(names) {
  return [names].flat().filter(Boolean).map((n) => (typeof n === "string" ? tok(n) : n.document ?? n));
}

// The player's saves for a set of their PCs: a request card each, then waited for (up to `timeout`
// seconds; a running turn returns {running} meanwhile). A roll already in chat since `since` counts.
async function playerSaves(j, pcs, ability, dc, { label, since = Date.now(), quiet = false, timeout = 900, hideDC = false } = {}) {
  const seen = await waitForRoll(pcs, ability, { since, timeout: 0, kind: "save" });
  if (seen.waitingOn.length && !quiet) await requestRoll(seen.waitingOn, ability, { dc, label, kind: "save", showDC: !hideDC });
  if (j) j.waitingFor = `${pcs.join(", ")}: ${ability} save`;
  const deadline = Date.now() + timeout * 1000;
  let w;
  do w = await waitForRoll(pcs, ability, { since, timeout: 40, kind: "save" });
  while (!w.done && !w.held && Date.now() < deadline);
  if (j) j.waitingFor = null;
  return w;
}

async function saveStep(j, creature, s) {
  const ability = s.ability ?? s.stat;
  const docs = saveTargets(s.area ?? s.on ?? s.pcs ?? s.pc, creature);
  const names = docs.map((d) => d.name);
  if (s.as) spend(creature, s.as, s.label ?? "a save effect");
  const held = s.quiet ? null : await announce(creature, s.text ?? `${s.label ?? "uses an ability"}: ${names.join(", ") || "nobody"}, DC ${s.dc} ${ability} save.`);
  if (held) return held;
  if (!docs.length) return { save: s.label ?? ability, dc: s.dc, outcomes: {}, note: "nobody in the area" };
  // The player rolls their own PCs' saves; the GM client rolls everyone else's, creatures included.
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    const w = await playerSaves(j, pcs, ability, s.dc, { label: s.label ?? creature.name, since: s.since ?? j.rollsFrom ?? Date.now(), quiet: s.quiet, timeout: s.timeout ?? 900, hideDC: s.hideDC });
    if (!w.done) return { save: s.label ?? ability, stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, s.dc, { secret: s.secret, advantage: s.advantage, disadvantage: s.disadvantage, flavor: s.label, legendary: s.legendary }));
  return resolveSaves(creature, { ...s, ability }, rolls, docs);
}

// Saves outside a creature's turn, rolled by the GM client from each token's own actor: the player's
// save spell against creatures, a trap, a curse. Targets are names or an area. The player's own PCs
// are left out (their saves go through requestRoll). Returns one readable line.
async function save(targets, ability, dc, { damage, onSave = "half", multipliers, riders, label, secret = false, from, advantage, disadvantage, legendary } = {}) {
  sync();
  const source = from ? tok(from) : null;
  const docs = saveTargets(targets, source);
  const theirs = docs.filter(isPlayers);
  if (theirs.length) throw new Error(`${theirs.map((d) => d.name).join(", ")}: the player rolls their own saves (requestRoll)`);
  const rolls = await rollSaves(docs, ability, dc, { secret, advantage, disadvantage, flavor: label, legendary });
  return stepLine(await resolveSaves(source, { ability, dc, damage, onSave, multipliers, riders, label }, rolls, docs));
}

// ---------------------------------------------------------------------------
// Spells and features. cast() and use() run an item's activity through dnd5e (which spends the spell
// slot, the item's uses, a Legendary Action, and starts Concentration), then resolve what the card
// leaves undone, by the activity:
//   attack: the attack against the one target, with advantage worked out as for attack(), then damage;
//   save: each target's save (the player's PCs from a request card, everyone else rolled), damage by
//     outcome (half, none or full on a success, as the activity says), and the activity's effects on
//     each target that failed (or on all, for an effect marked to apply on a save);
//   heal: the healing roll, applied to each target;
//   damage: applied to each target;
//   anything else: the activity's effects on the targets.
// targets: token names; area: an area from the caster instead ({sphere, at}, {cone, toward}, ...).
// level: the slot to cast at (a number, or "pact"); activity: the activity's name when there are several.

function castsLeft(actor, spell, slot) {
  const level = spell.system.level ?? 0;
  if (level === 0) return null;
  const method = spell.system.method ?? spell.system.preparation?.mode;
  const uses = spell.system.uses;
  if (["innate", "atwill"].includes(method)) return uses?.max ? uses.value : null;
  if (uses?.max && !slot) return uses.value;
  const key = slot ?? (method === "pact" ? "pact" : `spell${level}`);
  const s = actor.system.spells?.[key];
  return s?.max ? s.value : null;
}

function slotLine(actor, spell, slot) {
  const level = spell.system.level ?? 0;
  if (level === 0) return "cantrip, nothing spent";
  const method = spell.system.method ?? spell.system.preparation?.mode;
  const uses = spell.system.uses;
  if (uses?.max && (["innate", "atwill"].includes(method) || !slot)) return `uses: ${uses.value}/${uses.max} left`;
  const key = slot ?? (method === "pact" ? "pact" : `spell${level}`);
  const s = actor.system.spells?.[key];
  return s?.max ? `${key === "pact" ? "pact slot" : `level ${key.replace("spell", "")} slot`}: ${s.value}/${s.max} left` : null;
}

function slotKeyOf(level) {
  if (level == null) return undefined;
  return level === "pact" ? "pact" : `spell${level}`;
}

// Applies an activity's effects to a target, as dnd5e's effect buttons do: a copy of each effect,
// tied to the caster's Concentration when the spell needs it.
async function applyActivityEffects(activity, doc, { outcome, usage } = {}) {
  const out = [];
  const caster = activity.actor;
  const concentration = usage?.system?.concentration ? caster?.effects.get(usage.system.concentration) : [...(caster?.concentration?.effects ?? [])].at(-1);
  for (const entry of activity.effects ?? []) {
    const effect = entry.effect ?? activity.item.effects.get(entry._id);
    if (!effect) continue;
    if (activity.type === "save" && outcome === "success" && !entry.onSave) continue;
    const data = foundry.utils.mergeObject(effect.toObject(), {
      disabled: false, transfer: false,
      origin: activity.item.uuid,
      flags: { dnd5e: { dependentOn: activity.requiresConcentration ? concentration?.uuid : undefined } },
    });
    delete data._id;
    try {
      const changes = data.system?.changes ?? data.changes;
      if (changes && ActiveEffect.implementation.forApplication) {
        const prepared = await ActiveEffect.implementation.forApplication(changes, activity, doc.actor);
        if (data.system?.changes) data.system.changes = prepared; else data.changes = prepared;
      }
    } catch (err) { console.warn(`${MODULE} | effect changes`, err); }
    const old = doc.actor.effects.filter((e) => e.name === data.name && e.origin === data.origin);
    if (old.length) await doc.actor.deleteEmbeddedDocuments("ActiveEffect", old.map((e) => e.id));
    const [made] = await doc.actor.createEmbeddedDocuments("ActiveEffect", [data]);
    if (made && activity.requiresConcentration && concentration?.addDependent) await concentration.addDependent(made).catch(() => {});
    out.push(`${made?.name ?? data.name} on ${doc.name}`);
  }
  return out;
}

async function activate(caster, itemName, { targets = [], area: areaSpec, level, activity: activityName, prompt = "", spell = false, as, outOfTurn = false, adv, dis, hideDC = false, legendary } = {}, j = null) {
  const c = outOfTurn ? creatureTok(caster) : assertTurn(caster);
  const item = itemNamed(c.actor, itemName, spell ? { types: ["spell"] } : {});
  if (!item) throw new StepSkip(`${c.name} has no ${spell ? "spell" : "item or feature"} "${itemName}"`);
  const acts = activitiesOf(item).filter((a) => !a.isRider);
  const activity = activityName ? acts.find((a) => a.name.toLowerCase() === String(activityName).toLowerCase()) : acts[0];
  if (!activity) throw new StepSkip(`${item.name} has no activity${activityName ? ` "${activityName}"` : ""} (has: ${acts.map((a) => a.name).join(", ") || "none"})`);
  const slot = item.type === "spell" ? slotKeyOf(level) : undefined;
  const label = item.name;
  const docs = areaSpec ? areaDocs({ from: c, ...areaSpec }) : docsOf(targets);
  const names = docs.map((d) => d.name);
  const nothingLeft = (why) => ({ caster: c.name, spell: label, verb: item.type === "spell" ? "cast" : "used", cast: false, note: why, slot: item.type === "spell" ? slotLine(c.actor, item, slot) : null });
  if (item.type === "spell" && castsLeft(c.actor, item, slot) === 0) return nothingLeft(`not cast: no ${slot ?? "slot or use"} left for it`);
  if (item.type !== "spell" && item.system.uses?.max && item.system.uses.value === 0) return nothingLeft(`not used: no uses left${item.system.uses.recovery?.some?.((r) => r.period === "recharge") ? " (it has not recharged)" : ""}`);
  const kind = activity.activation?.type;
  const economy = as ?? (["action", "bonus", "reaction"].includes(kind) ? kind : null);
  if (economy) spend(c, economy, label);
  const held = await announce(c, `${item.type === "spell" ? "begins casting" : "uses"} ${label}${names.length ? ` at ${names.join(", ")}` : ""}.`, { prompt });
  if (held) return held;
  canvas.tokens.setTargets(docs.map((d) => d.id));
  const usageConfig = { subsequentActions: false, create: { measuredTemplate: false }, ...(slot ? { spell: { slot } } : {}) };
  const res = await activity.use(usageConfig, { configure: false }, { create: true });
  if (!res) return nothingLeft(`not ${item.type === "spell" ? "cast" : "used"}: dnd5e refused it (no slot, use or resource left, or the item is not usable now)`);
  const usage = res.message ?? null;
  const live = (usage?.getAssociatedActivity?.({ scaled: true })) ?? activity;
  const result = { caster: c.name, spell: label, verb: item.type === "spell" ? "cast" : "used", activity: activity.name, kind: activity.type, message: usage?.id ?? null, slot: item.type === "spell" ? slotLine(c.actor, item, slot) : (item.system.uses?.max ? `uses: ${item.system.uses.value}/${item.system.uses.max} left` : null) };
  const castAt = Date.now();
  const origin = usage ? { origin: usage.id, ...(live.messageSources ?? {}) } : undefined;

  if (activity.type === "attack") {
    if (docs.length !== 1) return { ...result, note: "an attack takes one target; nothing rolled" };
    const t = docs[0];
    const problem = attackRangeProblem(c, t, live);
    if (problem) return { ...result, note: problem };
    const m = rollMode(c, t, live, { adv, dis });
    const ac = acOf(t.actor);
    const rolls = await live.rollAttack({ advantage: m.advs.length > 0, disadvantage: m.diss.length > 0, target: ac }, { configure: false }, origin ? { data: { system: { origin: usage.id } } } : {});
    const roll = rolls?.[0];
    const outcome = outcomeOf(roll, ac, { autoCrit: m.autoCrit });
    Object.assign(result, { target: t.name, total: roll?.total, ac, outcome, ...(m.advs.length ? { advantage: m.advs } : {}), ...(m.diss.length ? { disadvantage: m.diss } : {}) });
    if (HIT.has(outcome)) {
      const crit = outcome === "critical";
      const drolls = await live.rollDamage({ isCritical: crit }, { configure: false }, {});
      const damages = damagesOf(drolls);
      result.damage = damageTotal(damages);
      const heldDmg = await damageWindow(c, `${label} hits ${t.name} for ${result.damage} ${damageTypes(damages).join(" and ")} damage${crit ? " (critical hit)" : ""}.`, "");
      if (heldDmg) { heldDamage = [{ tokenId: t.id, sceneId: t.parent.id, damages: storeDamages(damages), multiplier: 1, crit, name: t.name, label }]; return { ...result, ...heldDmg, damageHeld: true }; }
      result.targetAfter = await applyTo(t, damages, { crit, label });
      const fx = await applyActivityEffects(live, t, { usage });
      if (fx.length) result.effect = fx.join("; ");
    }
    return result;
  }

  if (activity.type === "save" && docs.length) {
    const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
    const dc = live.save?.dc?.value;
    const pcs = docs.filter(isPlayers).map((d) => d.name);
    let rolls = {};
    if (pcs.length) {
      const w = await playerSaves(j, pcs, ability, dc, { label, since: castAt - 2000, hideDC });
      if (!w.done) return { ...result, stopped: w.held ? "held" : "no roll", ...(w.held ? { held: true, by: w.by } : {}), saveResult: { save: label, stopped: w.held ? "held" : "no roll", rolls: w.rolls, waitingOn: w.waitingOn }, resumeWith: [{ resolveActivity: { caster: c.name, item: item.name, activityId: activity.id, usage: usage?.id, targets: names, since: castAt - 2000 } }] };
      rolls = { ...w.rolls };
    }
    Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, dc, { flavor: label, origin, legendary }));
    result.saveResult = await resolveActivitySaves(c, live, usage, rolls, docs);
    return result;
  }

  if ((activity.type === "heal" || activity.type === "damage") && docs.length) {
    const drolls = await live.rollDamage({}, { configure: false }, {});
    const damages = damagesOf(drolls);
    result.damage = damageTotal(damages);
    if (activity.type === "heal") {
      result.healing = true;
      result.healed = [];
      for (const d of docs) {
        const after = await applyTo(d, damages.map((x) => ({ ...x, type: x.type || "healing" })), { label });
        result.healed.push(who(after));
      }
    } else {
      result.hit = [];
      for (const d of docs) result.hit.push(who(await applyTo(d, damages, { label })));
    }
  }
  if (docs.length && activity.type !== "save") {
    const fx = [];
    for (const d of docs) fx.push(...(await applyActivityEffects(live, d, { usage })));
    if (fx.length) result.effect = fx.join("; ");
  }
  return result;
}

// A save activity's saves already rolled: damage by outcome, then effects on those who failed.
async function resolveActivitySaves(c, live, usage, rolls, docs) {
  const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
  const dc = live.save?.dc?.value;
  let damages = null;
  if (live.damage?.parts?.length) {
    const drolls = await live.rollDamage({}, { configure: false }, usage ? { data: { system: { origin: usage.id } } } : {});
    damages = damagesOf(drolls);
  }
  return resolveSaves(c, {
    ability, dc, label: live.item.name, damages, onSave: live.damage?.onSave ?? "half",
    effects: async (t, outcome) => applyActivityEffects(live, t, { outcome, usage }),
  }, rolls, docs);
}

// The resumeWith step of a cast or use held while the player's saves were waited on.
async function resolveActivityStep(j, spec) {
  const c = tok(spec.caster);
  const item = itemNamed(c.actor, spec.item);
  const live = item?.system.activities?.get(spec.activityId);
  if (!live) return { save: spec.item, note: "the item or activity is gone; resolve by hand" };
  const usage = spec.usage ? game.messages.get(spec.usage) : null;
  const docs = docsOf(spec.targets);
  const ability = live.save?.ability?.first?.() ?? [...(live.save?.ability ?? [])][0];
  const dc = live.save?.dc?.value;
  const pcs = docs.filter(isPlayers).map((d) => d.name);
  let rolls = {};
  if (pcs.length) {
    const w = await playerSaves(j, pcs, ability, dc, { label: item.name, since: spec.since, quiet: true });
    if (!w.done) return { save: item.name, stopped: w.held ? "held" : "no roll", ...w };
    rolls = { ...w.rolls };
  }
  Object.assign(rolls, await rollSaves(docs.filter((d) => !isPlayers(d)), ability, dc, { flavor: item.name }));
  return resolveActivitySaves(c, live, usage, rolls, docs);
}

async function cast(caster, spellName, opts = {}) {
  return activate(caster, spellName, { ...opts, spell: true });
}

async function use(creature, itemName, opts = {}) {
  return activate(creature, itemName, opts);
}
