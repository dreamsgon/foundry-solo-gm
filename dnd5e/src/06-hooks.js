
// ---------------------------------------------------------------------------
// Turn changes. However the tracker moves (Claude's endTurn, the player's End Turn button), the GM
// client runs the upkeep dnd5e leaves to the DM: the ending combatant's end-of-turn ongoing effects,
// and the new combatant's start-of-turn ones, with "dodging" dropped as its turn starts.

let turnChangeWork = Promise.resolve();
const turnChangeLines = [];
let lastTurnTokenId = null;

async function onTurnChange(combat) {
  const prevId = lastTurnTokenId;
  const cur = combat.combatant?.token ?? null;
  lastTurnTokenId = cur?.id ?? null;
  const s = combat.scene ?? scene();
  const prev = prevId ? s?.tokens.get(prevId) : null;
  const lines = [];
  if (prev && prev.id !== cur?.id) for (const l of await runOngoing(prev, "end")) lines.push(`${prev.name}, end of turn: ${l}`);
  if (cur) {
    if (hasStatus(cur.actor, "dodging")) { await cur.actor.toggleStatusEffect("dodging", { active: false }); lines.push(`${cur.name}: Dodge ends`); }
    for (const l of await runOngoing(cur, "start")) lines.push(`${cur.name}, start of turn: ${l}`);
  }
  await expireBarriers(combat);
  if (lines.length) {
    turnChangeLines.push(...lines);
    if (turnChangeLines.length > 200) turnChangeLines.splice(0, turnChangeLines.length - 200);
    await ChatMessage.create({ content: `<p><b>Turn change</b>: ${lines.join("; ")}</p>`, speaker: { alias: "Solo DM" }, whisper: game.users.filter((u) => u.isGM).map((u) => u.id), flags: { [MODULE]: { upkeep: true } } });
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

// The outcome of saves the GM client rolled against a player's save activity, by usage message and token.
const playerSaveOutcomes = new Map();

async function waitOutcome(usageId, tokenId, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const o = playerSaveOutcomes.get(usageId)?.get(tokenId);
    if (o) return o;
    await sleep(250);
  }
  return null;
}

function usageFor(msg) {
  const origin = msg.system?.origin;
  if (origin) return typeof origin === "string" ? game.messages.get(origin) : origin;
  const uuid = msg.system?.activity?.uuid;
  if (!uuid) return null;
  return game.messages.contents.findLast((m) => m.type === "usage" && m.system?.activity?.uuid === uuid && m.speaker?.actor === msg.speaker?.actor && m.timestamp <= msg.timestamp) ?? null;
}

async function targetDocs(msg) {
  const out = [];
  for (const t of msg.system?.targets ?? []) {
    const doc = t.token ? await fromUuid(t.token).catch(() => null) : null;
    if (doc?.actor) out.push(doc);
  }
  return out;
}

Hooks.once("init", () => {
  game.settings.register(MODULE, "autoApplyPlayerDamage", {
    name: "Apply the player's damage to targeted creatures",
    hint: "The player cannot apply damage to creatures they do not own; the GM client applies their damage and healing rolls to the creatures they targeted, by each creature's save when the roll is a save effect's.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "autoRollSpellSaves", {
    name: "Roll creatures' saves against the player's save effects",
    hint: "When the player uses a save spell or feature on targeted creatures, the GM client rolls each creature's save against its DC and applies its effects to those that fail.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "markDeadCreatures", {
    name: "Mark creatures at 0 HP dead and defeated",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "chatCards", {
    name: "Post chat cards from the voice hook",
    hint: "The GM client reads each reply's narration, NPC lines, rules and hand-off from the cards file in Foundry's data folder and posts them to chat.",
    scope: "world", config: true, type: Boolean, default: true,
  });
  game.settings.register(MODULE, "cardsPath", {
    name: "Chat cards file",
    hint: "The file the voice hook writes, relative to Foundry's data folder. The Dungeon Turn voice hook writes solo-gm-cards/cards.json.",
    scope: "world", config: true, type: String, default: "solo-gm-cards/cards.json",
  });
  game.settings.register(MODULE, "reactionWindowSeconds", {
    name: "Seconds to wait after announcing a creature's action",
    hint: "The player's window to press Hold! before the action resolves.",
    scope: "world", config: true, type: Number, default: 4,
  });
  game.settings.register(MODULE, "pauseOnNewDoor", {
    name: "Pause when a player first opens a door",
    hint: "The game pauses so the DM can describe what lies beyond. Doors flagged seen do not pause.",
    scope: "world", config: true, type: Boolean, default: true,
  });
});

Hooks.once("ready", () => {
  if (game.system.id !== "dnd5e") {
    if (game.user.isGM) ui.notifications.warn(`${game.modules.get(MODULE)?.title ?? MODULE} needs the dnd5e system; it is idle in this world.`);
    return;
  }
  if (!game.user.isGM) return;

  // The player's damage and healing against creatures they do not own, applied by the GM client: a save
  // effect's damage by each creature's save (rolled by the hook below), anything else in full.
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoApplyPlayerDamage")) return;
    if (game.user !== game.users.activeGM || msg.author?.isGM) return;
    if (!["damage", "healing"].includes(msg.type)) return;
    const targets = (await targetDocs(msg)).filter((t) => !t.actor.testUserPermission(msg.author, "OWNER"));
    if (!targets.length) return;
    const rolls = msg.rolls.filter((r) => r instanceof CONFIG.Dice.DamageRoll);
    if (!rolls.length) return;
    const healing = msg.type === "healing";
    const damages = damagesOf(rolls).map((d) => (healing && !d.type ? { ...d, type: "healing" } : d));
    const crit = !!rolls[0]?.isCritical;
    const onSave = msg.system?.onSave;
    const usage = onSave ? usageFor(msg) : null;
    const lines = [];
    for (const t of targets) {
      let mult = 1, why = "";
      if (onSave && !healing) {
        const o = usage ? await waitOutcome(usage.id, t.id) : null;
        if (!o) { lines.push(`${t.name}: no save found for it; not applied (SoloDM.save, then apply by hand)`); continue; }
        mult = o === "success" ? (ONSAVE[onSave] ?? 0.5) : 1;
        why = ` (${o} on its save, x${mult})`;
      }
      if (!mult) { lines.push(`${t.name}: no damage${why}`); continue; }
      const after = await applyTo(t, damages, { multiplier: mult, crit, label: msg.flavor ?? "the player's roll" });
      lines.push(`${who(after)}${why}${after.notes ? ` (${after.notes.join("; ")})` : ""}`);
    }
    await gmWhisper(`<b>${msg.system?.item?.name ?? (healing ? "Healing" : "Damage")}</b>: ${damageTotal(damages)} ${healing ? "healing" : "damage"} applied: ${lines.join("; ")}.`);
  });

  // The player's save spell or feature at targeted creatures: the GM client rolls each creature's save
  // from its token's actor when the card lands, applies the activity's effects to those that fail, and
  // whispers the outcomes. Damage follows when the player rolls it (above).
  Hooks.on("createChatMessage", async (msg) => {
    if (!game.settings.get(MODULE, "autoRollSpellSaves")) return;
    if (game.user !== game.users.activeGM || msg.author?.isGM || msg.type !== "usage") return;
    const activity = msg.getAssociatedActivity?.({ scaled: true }) ?? msg.getAssociatedActivity?.();
    if (activity?.type !== "save") return;
    const targets = (await targetDocs(msg)).filter((t) => !t.actor.testUserPermission(msg.author, "OWNER") && !isDead(t));
    if (!targets.length) return;
    const ability = activity.save?.ability?.first?.() ?? [...(activity.save?.ability ?? [])][0];
    const dc = activity.save?.dc?.value;
    if (!dc) { await gmWhisper(`<b>${activity.item.name}</b>: no save DC found; roll the ${ability} saves by hand.`); return; }
    const outcomes = new Map();
    playerSaveOutcomes.set(msg.id, outcomes);
    if (playerSaveOutcomes.size > 50) playerSaveOutcomes.delete(playerSaveOutcomes.keys().next().value);
    const lines = [];
    for (const t of targets) {
      const r = await rollSaveFor(t, ability, dc, { flavor: activity.item.name, origin: { origin: msg.id, ...(activity.messageSources ?? {}) } });
      outcomes.set(t.id, r.outcome ?? "failure");
      const fx = await applyActivityEffects(activity, t, { outcome: r.outcome, usage: msg }).catch((e) => [`effects not applied: ${e.message}`]);
      const lr = r.outcome === "failure" && t.actor.system.resources?.legres?.value > 0 ? `; it has Legendary Resistance left (SoloDM.legendaryResistance("${t.name}"))` : "";
      lines.push(`${t.name} ${ability} ${r.total ?? `auto-fail (${r.auto})`} vs DC ${dc}, ${r.outcome}${fx.length ? `; ${fx.join(", ")}` : ""}${lr}`);
    }
    await gmWhisper(`<b>${activity.item.name}</b> saves rolled: ${lines.join("; ")}.${activity.damage?.parts?.length ? " Its damage is applied by these outcomes when the player rolls it." : ""}`);
  });

  // A repeated save the player owes for an ongoing effect (requested at their turn's end): their roll ends
  // the effect on a success.
  Hooks.on("createChatMessage", async (msg) => {
    if (game.user !== game.users.activeGM || msg.type !== "save" || !msg.rolls?.length) return;
    const actor = msg.getAssociatedActor?.() ?? game.actors.get(msg.speaker?.actor);
    const doc = msg.getAssociatedToken?.() ?? actor?.getActiveTokens?.(true, true)?.[0];
    if (!actor || !doc) return;
    const entry = ongoingOf(actor).find((o) => o.pendingSince && o.save?.ability === msg.system?.ability && (msg.timestamp ?? 0) >= o.pendingSince);
    if (!entry) return;
    const r = msg.rolls[0];
    const ok = r.isSuccess ?? r.total >= entry.save.dc;
    if (ok) await gmWhisper(`<b>${entry.label}</b>: ${doc.name} saved (${r.total} vs DC ${entry.save.dc}). ${await endOngoing(doc, entry, "saved")}.`);
    else {
      const list = ongoingOf(actor).map((o) => (o.label === entry.label ? { ...o, pendingSince: null } : o));
      await actor.unsetFlag(MODULE, "ongoing");
      await actor.setFlag(MODULE, "ongoing", list);
      await gmWhisper(`<b>${entry.label}</b>: ${doc.name} failed the save (${r.total} vs DC ${entry.save.dc}); it continues.`);
    }
  });

  // A creature (not a PC) brought to 0 HP is marked dead and defeated, however the damage landed.
  Hooks.on("updateActor", async (actor, changes) => {
    if (game.user !== game.users.activeGM || !game.settings.get(MODULE, "markDeadCreatures")) return;
    const hp = foundry.utils.getProperty(changes, "system.attributes.hp.value");
    if (hp === undefined || hp > 0 || actor.hasPlayerOwner || actor.type === "character") return;
    if (!(actor.system.attributes?.hp?.max > 0)) return;
    if (!actor.statuses?.has("dead")) await actor.toggleStatusEffect("dead", { active: true, overlay: true }).catch(() => {});
    for (const c of game.combat?.combatants.filter((x) => x.actor === actor || (x.token?.actorLink && x.actorId === actor.id)) ?? [])
      if (!c.defeated) await c.update({ defeated: true });
  });

  Hooks.on("updateCombat", (combat, changes) => {
    if (game.user !== game.users.activeGM || !("turn" in changes || "round" in changes)) return;
    turnChangeWork = turnChangeWork.then(() => onTurnChange(combat)).catch((err) => console.error(`${MODULE} | turn change`, err));
  });
  Hooks.on("deleteCombat", () => { lastTurnTokenId = null; turnStates.clear(); });
  lastTurnTokenId = game.combat?.combatant?.tokenId ?? null;

  Hooks.on("updateWall", onDoorOpened);

  const api = {
    // state and movement
    sync, state, tok, distance, assertTurn, move, approach, reach, perceive, perceiveLines, markTerrain, terrainMap, setTargets, area, economy: (n) => economyLine(tok(n)),
    // combat
    attack, strike: attack, reactionAttack, cast, use, save, legendaryResistance, deathSave, applyHeld, undoDamage, rollDamage, flat,
    condition, applyEffect, removeEffect, ongoing, prolong, endTurn, unpause, endEncounter, announce, holder, clearHold, installMacros,
    turn, resume, lastTurn, continueTurn,
    // the player's rolls
    requestRoll, waitForRoll, waitForInitiative, secret, passive: (n, skill = "prc") => passive(actorNamed(n), skillKey(skill) ?? skill),
    // table and exploration
    clock, advance, post, narrate, mark, cardStatus, roll, search, explore, barrier, barrierHit, unseen,
    addTrigger, armRegion, addDetectAround, triggers, rearm, retire, removeTrigger, markDoorsSeen, regionSquares,
    // town and rest
    identify, sell, buy, give, coins, resources, rest,
  };
  game.modules.get(MODULE).api = api;
  globalThis.SoloDM = api;

  // Creature AC and DCs stay hidden from the player unless the table chose otherwise; say if dnd5e shows them.
  try {
    if (game.settings.get("dnd5e", "attackRollVisibility") === "all" || game.settings.get("dnd5e", "challengeVisibility") === "all")
      gmWhisper(`<b>dnd5e shows creature AC or DCs to the player</b> ("Attack Roll Visibility" or "Challenge Visibility" is "all"). Change it in the system settings to keep them hidden.`);
  } catch {}

  if (game.settings.get(MODULE, "chatCards")) startCardRelay();

  // The world loads paused; the GM client unpauses it as soon as it connects.
  unpause();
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

// Dice So Nice stays off on the Gamemaster client: its "enabled" client setting does not stop
// it rendering, and a crash there can stall the GM client's script calls.
function silenceGmDice() {
  if (game.user.isGM && game.dice3d) game.dice3d.isEnabled = () => false;
}
Hooks.once("ready", silenceGmDice);
Hooks.once("diceSoNiceReady", () => setTimeout(silenceGmDice, 0));
