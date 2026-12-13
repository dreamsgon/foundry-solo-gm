
// ---------------------------------------------------------------------------
// Turn changes. However the tracker moves (Claude's endTurn, the player's End Turn button), the GM
// client runs the upkeep the dragonage system leaves to the GM: the ending combatant's end-of-turn ongoing
// effects and the new combatant's start-of-turn ones, Press the Attack ending at the presser's next turn,
// and Guard Up ending with the round. (The system itself ends "until your next turn" effects such as
// Defend, ticks its own spell effects and counts down a dying character.)

let turnChangeWork = Promise.resolve();
const turnChangeLines = [];
let lastTurnTokenId = null;
let lastRound = null;

async function onTurnChange(combat) {
  const prevId = lastTurnTokenId;
  const cur = combat.combatant?.token ?? null;
  lastTurnTokenId = cur?.id ?? null;
  const s = combat.scene ?? scene();
  const prev = prevId ? s?.tokens.get(prevId) : null;
  const lines = [];
  if (prev && prev.id !== cur?.id) for (const l of await runOngoing(prev, "end")) lines.push(`${prev.name}, end of turn: ${l}`);
  if (lastRound !== null && combat.round !== lastRound) {
    for (const c of combat.combatants) {
      const a = c.actor;
      const guard = a?.effects.filter((e) => e.getFlag(MODULE, "endOfRound") != null && e.getFlag(MODULE, "endOfRound") < combat.round) ?? [];
      if (guard.length) { await a.deleteEmbeddedDocuments("ActiveEffect", guard.map((e) => e.id)); lines.push(`${c.name}: ${guard.map((e) => e.name).join(", ")} ends with the round`); }
    }
  }
  lastRound = combat.round;
  if (cur) {
    if (cur.actor?.getFlag(MODULE, "pressing")) { await cur.actor.unsetFlag(MODULE, "pressing"); lines.push(`${cur.name}: Press the Attack ends`); }
    for (const l of await runOngoing(cur, "start")) lines.push(`${cur.name}, start of turn: ${l}`);
  }
  await expireBarriers(combat);
  if (lines.length) {
    turnChangeLines.push(...lines);
    if (turnChangeLines.length > 200) turnChangeLines.splice(0, turnChangeLines.length - 200);
    await ChatMessage.create({ content: `<p><b>Turn change</b>: ${lines.join("; ")}</p>`, speaker: { alias: "Solo GM" }, whisper: gmIds(), flags: { [MODULE]: { upkeep: true } } });
  }
}

// Creates the player's Hold! and Go macros (owned by every non-GM user) if they are missing.
async function installMacros() {
  const owners = Object.fromEntries(game.users.filter((u) => !u.isGM).map((u) => [u.id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER]));
  const want = [
    { name: "Hold!", img: "icons/svg/hazard.svg", command: `await game.user.setFlag("${MODULE}", "hold", true); ChatMessage.create({ content: "<p><strong>Hold!</strong> " + game.user.name + " wants to react.</p>" });` },
    { name: "Go", img: "icons/svg/clockwork.svg", command: `await game.user.unsetFlag("${MODULE}", "hold"); ChatMessage.create({ content: "<p><strong>Go.</strong> Carry on.</p>" });` },
  ];
  const out = [];
  for (const m of want) {
    const have = game.macros.find((x) => x.name === m.name && x.command.includes(MODULE));
    if (have) { await have.update({ ownership: { ...have.ownership, ...owners } }); out.push(`${m.name}: already there`); continue; }
    await Macro.create({ ...m, type: "script", ownership: { default: 0, ...owners } });
    out.push(`${m.name}: created`);
  }
  return `${out.join("; ")}. Put them on the player's hotbar (slots 1 and 2).`;
}

// Marks a party character as Claude's to play (a GM-run companion such as Mahariel) or the player's again.
async function companion(name, aiPlayed = true) {
  const a = actorNamed(name);
  if (aiPlayed) await a.setFlag(MODULE, "aiPlayed", true);
  else await a.unsetFlag(MODULE, "aiPlayed");
  return `${a.name} is ${aiPlayed ? "Claude's to play" : "the player's"}`;
}

// The apply-damage targets on a damage card: the actor uuids of its Apply buttons.
function applyTargetsOf(msg) {
  const out = new Set();
  for (const m of String(msg.content ?? "").matchAll(/data-da-action="apply-damage"[^>]*data-target-uuid="([^"]+)"|data-target-uuid="([^"]+)"[^>]*data-da-action="apply-damage"/g)) out.add(m[1] ?? m[2]);
  return [...out];
}

// Outcomes of creatures' tests against the player's spells, by cast message: {name: {total, resisted}}.
const playerSpellResists = new Map();

Hooks.once("init", () => {
  game.settings.register(MODULE, "autoApplyPlayerDamage", {
    name: "Apply the player's weapon damage to creatures they hit",
    hint: "The GM client applies a player's weapon or Arcane Lance damage card to the creatures it lists, and marks the card applied so its buttons are not pressed twice. Spell damage is left to the card's buttons, since a resisted spell may deal less.",
    scope: "world", config: true, type: Boolean, default: false,
  });
  game.settings.register(MODULE, "autoResistPlayerSpells", {
    name: "Roll creatures' tests against the player's spells",
    hint: "When a player casts a spell that allows a test at targeted creatures, the GM client rolls each creature's test against the caster's Spellpower and posts who resisted, so the player applies the right effects.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "chatCards", {
    name: "Post chat cards from a cards file",
    hint: "The GM client reads narration, NPC lines, rules and hand-offs from the cards file in Foundry's data folder and posts them to chat.",
    scope: "world", config: true, type: Boolean, default: false,
  });
  game.settings.register(MODULE, "cardsPath", {
    name: "Chat cards file",
    hint: "The file a voice or chat hook writes, relative to Foundry's data folder.",
    scope: "world", config: true, type: String, default: "solo-gm-cards/cards.json",
  });
  game.settings.register(MODULE, "reactionWindowSeconds", {
    name: "Seconds to wait after announcing a creature's action",
    hint: "The player's window to press Hold! before the action resolves.",
    scope: "world", config: true, type: Number, default: 4,
  });
  game.settings.register(MODULE, "yardsPerSquare", {
    name: "Yards per grid square",
    hint: "0 reads it from the scene (a grid measured in yards or metres); otherwise 2 yards a square, Dragon Age's usual scale.",
    scope: "world", config: true, type: Number, default: 0,
  });
  game.settings.register(MODULE, "pauseOnNewDoor", {
    name: "Pause when a player first opens a door",
    hint: "The game pauses so the GM can describe what lies beyond. Doors flagged seen do not pause.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM) {
    if (game.user.isGM) ui.notifications.warn(`${game.modules.get(MODULE)?.title ?? MODULE} needs the dragonage system; it is idle in this world.`);
    return;
  }

  // Card buttons on damage the GM client already applied.
  Hooks.on("renderChatMessageHTML", (msg, html) => {
    const applied = msg.getFlag(MODULE, "applied");
    if (!applied) return;
    const el = html instanceof HTMLElement ? html : html?.[0];
    el?.querySelectorAll('[data-da-action="apply-damage"]').forEach((b) => { b.disabled = true; b.title = `Applied by the GM: ${applied}`; });
  });

  if (!game.user.isGM) return;
  const activeGM = () => game.user === game.users.activeGM;

  // The player's weapon damage against creatures they do not own, applied by the GM client.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || !game.settings.get(MODULE, "autoApplyPlayerDamage") || msg.author?.isGM) return;
    const f = msg.flags?.[SYSTEM];
    if (f?.type !== "damage" || !f.damage?.total || ["heal", "barrier"].includes(f.damage.mode) || f.damage.source?.spell) return;
    const actors = (await Promise.all(applyTargetsOf(msg).map((u) => fromUuid(u).catch(() => null)))).filter((a) => a && !a.testUserPermission(msg.author, "OWNER"));
    if (!actors.length) return;
    const lines = [];
    for (const a of actors) {
      const before = a.system.health?.value ?? 0;
      await DA().combat.applyDamage(a, f.damage.total, { mode: f.damage.mode ?? "normal", injury: !!f.damage.injury, source: f.damage.source ?? null });
      lines.push(`${a.name} took ${before - (a.system.health?.value ?? 0)} (${a.system.health?.value ?? 0}/${a.system.health?.max ?? "?"})`);
    }
    await msg.setFlag(MODULE, "applied", lines.join("; "));
    await gmWhisper(`<b>${msg.speaker?.alias ?? "The player"}'s damage</b>: ${f.damage.total}${f.damage.mode && f.damage.mode !== "normal" ? ` ${f.damage.mode}` : ""} applied: ${lines.join("; ")}.`);
  });

  // The player's spell at targeted creatures: each creature's test against the caster's Spellpower,
  // rolled quietly by the GM client; the outcome (no numbers) is posted for the player.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || !game.settings.get(MODULE, "autoResistPlayerSpells") || msg.author?.isGM) return;
    const f = msg.flags?.[SYSTEM];
    if (f?.type !== "spell" || !f.targets?.length) return;
    const caster = ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
    const spell = caster?.items.get(f.itemId);
    if (!spell) return;
    const st = spellTestOf(spell);
    if (!st?.options.length || !st.spellpower) return;
    const tn = Number(spell.system.tn) || null;
    if (tn && (msg.rolls?.[0]?.total ?? 0) < tn) return;
    const spellpower = (caster.system.spellpower?.[spell.system.school] ?? 10);
    const results = {}, open = [], secretLines = [];
    for (const t of f.targets) {
      const a = await fromUuid(t.uuid).catch(() => null);
      if (!a || a.testUserPermission(msg.author, "OWNER")) continue;
      let best = null;
      for (const opt of st.options) {
        const focus = focusFor(a, opt.ability, opt.focus);
        const mod = (a.system.abilities?.[opt.ability]?.total ?? 0) + (a.system.focusBonus?.(opt.ability, focus?.name ?? "") ?? 0);
        if (!best || mod > best.mod) best = { opt, focus, mod };
      }
      const r = await DA().dice.quietTest(a, best.opt.ability, best.focus?.name ?? "", { tn: spellpower });
      const resisted = r.total >= spellpower;
      results[t.name] = { total: r.total, resisted };
      open.push(`${t.name} ${resisted ? "resists" : "fails to resist"}`);
      secretLines.push(`${t.name} ${r.label} ${r.total} vs Spellpower ${spellpower}: ${resisted ? "resisted" : "failed"}`);
    }
    if (!open.length) return;
    playerSpellResists.set(msg.id, results);
    if (playerSpellResists.size > 50) playerSpellResists.delete(playerSpellResists.keys().next().value);
    await ChatMessage.create({ speaker: { alias: "GM" }, content: `<p><b>${spell.name}</b>: ${open.join("; ")}. Apply the ${f.spellFx?.resisted?.length ? "resisted effects to those that resist" : "spell's effects to those that fail"}.</p>` });
    await gmWhisper(`<b>${spell.name}</b> (${caster.name}, Spellpower ${spellpower}${f.stunt?.points ? `; ${f.stunt.points} SP to spend, Skillful Casting would raise it` : ""}): ${secretLines.join("; ")}.`);
  });

  // A repeated test the player owes for an ongoing effect: their roll ends the effect on a success.
  Hooks.on("createChatMessage", async (msg) => {
    if (!activeGM() || msg.flags?.[SYSTEM]?.type !== "test" || !msg.rolls?.length) return;
    const actor = ChatMessage.getSpeakerActor?.(msg.speaker) ?? game.actors.get(msg.speaker?.actor);
    if (!actor) return;
    const doc = (msg.speaker?.token && scene().tokens.get(msg.speaker.token)) ?? actor.getActiveTokens?.(true, true)?.[0];
    if (!doc) return;
    const ability = msg.flags[SYSTEM].ability;
    const entry = ongoingOf(actor).find((o) => o.pendingSince && o.test && testSpec(o.test.test).ability === ability && (msg.timestamp ?? 0) >= o.pendingSince);
    if (!entry) return;
    const total = msg.rolls[0].total;
    if (total >= entry.test.tn) await gmWhisper(`<b>${entry.label}</b>: ${doc.name} passed (${total} vs TN ${entry.test.tn}). ${await endOngoing(doc, entry, "passed its test")}.`);
    else {
      await setOngoing(actor, ongoingOf(actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: null } : o)));
      await gmWhisper(`<b>${entry.label}</b>: ${doc.name} failed (${total} vs TN ${entry.test.tn}); it continues.`);
    }
  });

  Hooks.on("updateCombat", (combat, changes) => {
    if (!activeGM() || !("turn" in changes || "round" in changes)) return;
    turnChangeWork = turnChangeWork.then(() => onTurnChange(combat)).catch((err) => console.error(`${MODULE} | turn change`, err));
  });
  Hooks.on("deleteCombat", () => { lastTurnTokenId = null; lastRound = null; turnStates.clear(); });
  lastTurnTokenId = game.combat?.combatant?.tokenId ?? null;
  lastRound = game.combat?.round ?? null;

  Hooks.on("updateWall", onDoorOpened);

  if (game.settings.get(MODULE, "chatCards")) startCardRelay();

  // The world loads paused; the GM client unpauses it as soon as it connects.
  unpause();
});

// The API, on every client (the player's client only uses the trigger hook).
Hooks.once("ready", () => {
  if (game.system.id !== SYSTEM) return;
  const api = {
    // state and movement
    sync, state, tok, distance, assertTurn, move, approach, reach, perceive, perceiveLines, markTerrain, terrainMap, setTargets, area, inArea,
    economy: (n) => economyLine(tok(n)), pressTheAttack, companion,
    // combat
    attack, cast, test, opposed, damage, heal, undoDamage, skirmish,
    condition, applyEffect, removeEffect, ongoing, endTurn, unpause, endEncounter, announce, holder, clearHold, installMacros,
    turn, resume, lastTurn, continueTurn, spellResists: (id) => (id ? playerSpellResists.get(id) : [...playerSpellResists.entries()].at(-1)?.[1]) ?? null,
    // the player's rolls
    requestRoll, waitForRoll, ask, waitForInitiative, rollInitiative, secret,
    // table and exploration
    clock, advance, post, narrate, mark, cardStatus, roll, search, explore, barrier, barrierHit, unseen,
    addTrigger, armRegion, addDetectAround, triggers, rearm, retire, removeTrigger, markDoorsSeen, regionSquares,
    // town and rest
    sell, buy, give, coins, resources, rest,
  };
  game.modules.get(MODULE).api = api;
  globalThis.SoloAGE = api;
  // Dungeon Turn's documents call SoloGM.*; keep that name when no other helper module holds it.
  if (!globalThis.SoloGM) globalThis.SoloGM = api;
});

// Player-side errors are kept on the player's user flags (last 30) so the GM client can read them.
Hooks.once("ready", () => {
  if (game.user.isGM) return;
  const log = [];
  let timer = null;
  const record = (kind, message, stack) => {
    log.push({ at: new Date().toISOString(), kind, message: String(message).slice(0, 300), stack: String(stack ?? "").slice(0, 600) });
    while (log.length > 30) log.shift();
    clearTimeout(timer);
    timer = setTimeout(() => game.user.setFlag(MODULE, "clientErrors", [...log]).catch(() => {}), 1000);
  };
  window.addEventListener("error", (e) => record("error", e.message, e.error?.stack));
  window.addEventListener("unhandledrejection", (e) => record("rejection", e.reason?.message ?? e.reason, e.reason?.stack));
  Hooks.on("error", (location, err) => record(`hook ${location}`, err?.message ?? err, err?.stack));
});

// Dice So Nice stays off on the GM client: a crash there can stall the GM client's script calls.
function silenceGmDice() {
  if (game.user.isGM && game.dice3d) game.dice3d.isEnabled = () => false;
}
Hooks.once("ready", silenceGmDice);
Hooks.once("diceSoNiceReady", () => setTimeout(silenceGmDice, 0));
