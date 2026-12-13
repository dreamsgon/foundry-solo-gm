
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
