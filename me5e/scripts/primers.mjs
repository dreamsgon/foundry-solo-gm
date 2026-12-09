import { MODULE_ID } from "./constants.mjs";

/**
 * Primers and detonations (ME5e Manual, Powercasting > Primers and Detonators; Appendix > Conditions > Primed).
 *
 * Powers carry flags["me5e-dnd5e"].primes (a damage type) and flags["me5e-dnd5e"].detonates (boolean).
 * Depending on the "primerAutomation" world setting:
 *  - off:    nothing happens.
 *  - manual: using a priming or detonating power posts a card with Prime / Detonate buttons for its targets.
 *  - auto:   a hit (attack powers) or a failed save (save powers) primes the target, or detonates every primed
 *            condition on it. Detonations post a card with the effect and roll buttons, then end the condition.
 */

const SOCKET = `module.${MODULE_ID}`;

/** Primed condition per damage type. Lifted and Frozen also count as primed (force / cold). */
export const PRIMED = {
  force: "primedForce",
  necrotic: "primedNecrotic",
  fire: "primedFire",
  cold: "primedCold",
  lightning: "primedLightning",
  radiant: "primedRadiant"
};
const ALSO_PRIMED = { lifted: "force", frozen: "cold" };

/** Index into each detonation's scaling by the primer's level: 1st, 5th, 11th, 17th. */
const tier = level => (level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0);

/**
 * Detonation effects. `damage` and `dc` are per tier. Text is a short summary; the full rules are in the
 * Rules compendium (Conditions > Primed).
 */
const DETONATIONS = {
  force: {
    damage: ["2d6", "3d6", "4d6", "5d6"], type: "force", area: false,
    text: "The target takes {damage} and is knocked back 15 feet and falls &Reference[prone]."
  },
  fire: {
    damage: ["1d6", "2d6", "3d6", "4d6"], type: "fire", area: true,
    text: "Everything within 10 feet of the target, the target included, catches fire and takes {damage}. Burning creatures"
      + " take the same damage at the start of each of their turns for 1 minute, or until they use an action to put the fire out."
  },
  cold: {
    dc: [15, 16, 17, 18], save: "str", area: true,
    text: "Everything within 10 feet of the target, the target included, makes {save}. On a failure it is"
      + " frozen until the end of its next turn."
  },
  lightning: {
    damage: ["3d4", "4d4", "5d4", "6d4"], type: "lightning", area: true,
    text: "Everything within 10 feet of the target, the target included, takes {damage}."
  },
  necrotic: {
    damage: ["1d12", "2d12", "3d12", "4d12"], type: "necrotic", dc: [13, 13, 13, 13], save: "con", area: false,
    text: "The target takes {damage} and makes {save}, becoming &Reference[stunned] until the end of its next turn on a failure."
  },
  radiant: {
    damage: ["3d4", "4d4", "5d4", "6d4"], type: "radiant", dc: [15, 15, 15, 15], save: "con", area: true,
    text: "Each creature within 10 feet of the target takes {damage} and makes {save}, becoming &Reference[poisoned]"
      + " for 1 hour on a failure."
  }
};

const mode = () => game.settings.get(MODULE_ID, "primerAutomation");
const L = (key, data) => (data ? game.i18n.format(`ME5E.Primers.${key}`, data) : game.i18n.localize(`ME5E.Primers.${key}`));

/* -------------------------------------------- */
/*  Settings & hooks                            */
/* -------------------------------------------- */

export function registerPrimerSettings() {
  game.settings.register(MODULE_ID, "primerAutomation", {
    name: "ME5E.Settings.Primers.Name",
    hint: "ME5E.Settings.Primers.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      off: "ME5E.Settings.Primers.Off",
      manual: "ME5E.Settings.Primers.Manual",
      auto: "ME5E.Settings.Primers.Auto"
    },
    default: "auto"
  });
  game.settings.register(MODULE_ID, "primerAutoDamage", {
    name: "ME5E.Settings.PrimerDamage.Name",
    hint: "ME5E.Settings.PrimerDamage.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });
}

export function registerPrimerHooks() {
  Hooks.on("dnd5e.rollAttack", onRollAttack);
  Hooks.on("dnd5e.rollSavingThrow", onRollSave);
  Hooks.on("dnd5e.postUseActivity", onUseActivity);
  Hooks.on("renderChatMessageHTML", onRenderChatMessage);
  Hooks.once("ready", () => game.socket.on(SOCKET, onSocket));
}

/* -------------------------------------------- */
/*  Reading the power                           */
/* -------------------------------------------- */

/**
 * The combo data of an item: what it primes, whether it detonates, and the level of its user.
 * @param {Item} item
 * @returns {{ primes: string|null, detonates: boolean, level: number }|null}
 */
export function comboOf(item) {
  const flags = item?.flags?.[MODULE_ID] ?? {};
  const primes = PRIMED[flags.primes] ? flags.primes : null;
  const detonates = !!flags.detonates;
  if ( !primes && !detonates ) return null;
  return { primes, detonates, level: sourceLevel(item.actor) };
}

/** Level of the creature causing the primed condition (character level, or CR for NPCs). */
function sourceLevel(actor) {
  if ( !actor ) return 1;
  if ( actor.type === "character" ) return actor.system.details?.level ?? 1;
  return Math.max(1, Math.floor(actor.system.details?.cr ?? actor.system.details?.level ?? 1));
}

/* -------------------------------------------- */
/*  Automation                                  */
/* -------------------------------------------- */

/** Attack powers: a hit primes or detonates. */
function onRollAttack(rolls, { subject: activity } = {}) {
  if ( mode() !== "auto" ) return;
  const combo = comboOf(activity?.item);
  const roll = rolls?.[0];
  if ( !combo || !roll ) return;
  for ( const token of game.user.targets ) {
    const actor = token.actor;
    if ( !actor ) continue;
    const ac = actor.system.attributes?.ac?.value ?? 10;
    const hit = !roll.isFumble && (roll.isCritical || (roll.total >= ac));
    if ( hit ) resolve(actor, combo, activity.item);
  }
}

/** Save powers: a failed save against the power primes or detonates. */
function onRollSave(rolls, { subject: actor } = {}) {
  if ( mode() !== "auto" ) return;
  const roll = rolls?.[0];
  const origin = roll?.getOriginatingMessage?.();
  const item = origin?.getAssociatedItem?.();
  const combo = comboOf(item);
  if ( !combo || !actor ) return;
  const activity = origin.getAssociatedActivity?.();
  const dc = roll.options?.target ?? activity?.save?.dc?.value;
  const failed = Number.isNumeric(dc) ? roll.total < Number(dc) : false;
  if ( failed ) resolve(actor, combo, item);
}

/** Manual mode: post a card with buttons for the current targets. */
async function onUseActivity(activity) {
  if ( mode() !== "manual" ) return;
  const combo = comboOf(activity?.item);
  if ( !combo ) return;
  const targets = Array.from(game.user.targets).filter(t => t.actor);
  const rows = (targets.length ? targets : [null]).map(t => {
    const uuid = t?.actor?.uuid ?? "";
    const name = t ? foundry.utils.escapeHTML(t.name) : L("NoTarget");
    const buttons = [
      combo.primes ? `<button type="button" data-me5e-combo="prime" data-actor="${uuid}" data-type="${combo.primes}"
        data-level="${combo.level}" ${uuid ? "" : "disabled"}>${L("Prime", { type: primedLabel(combo.primes) })}</button>` : "",
      combo.detonates ? `<button type="button" data-me5e-combo="detonate" data-actor="${uuid}" data-level="${combo.level}"
        ${uuid ? "" : "disabled"}>${L("Detonate")}</button>` : ""
    ].join("");
    return `<li><span class="name">${name}</span><span class="buttons">${buttons}</span></li>`;
  }).join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: activity.actor }),
    content: `<div class="me5e-combo-card"><header>${activity.item.name}: ${L(combo.detonates
      ? (combo.primes ? "PrimesAndDetonates" : "Detonates") : "Primes")}</header><ul>${rows}</ul>
      <p class="hint">${L("ManualHint")}</p></div>`
  });
}

/** Buttons on combo and detonation cards. */
function onRenderChatMessage(message, html) {
  html.querySelectorAll("[data-me5e-combo]").forEach(btn => btn.addEventListener("click", async event => {
    event.preventDefault();
    const { me5eCombo: action, actor: uuid, type, level } = btn.dataset;
    const actor = await fromUuid(uuid);
    if ( !actor ) return;
    if ( action === "prime" ) return request("prime", actor, { type, level: Number(level) || 1 });
    if ( action === "detonate" ) return request("detonate", actor, { level: Number(level) || 1 });
  }));
}

/** Prime and/or detonate one actor. Detonation happens first, so a power that does both primes afresh. */
function resolve(actor, combo, item) {
  request("resolve", actor, { detonates: combo.detonates, primes: combo.primes, level: combo.level, source: item?.name });
}

/* -------------------------------------------- */
/*  Applying (on the GM's client if needed)     */
/* -------------------------------------------- */

/** Run an action where it is allowed: here if this user owns the actor, otherwise on the active GM's client. */
function request(action, actor, data) {
  if ( actor.isOwner ) return ACTIONS[action](actor, data);
  if ( !game.users.activeGM ) return ui.notifications.warn(L("NoGM"));
  game.socket.emit(SOCKET, { action, uuid: actor.uuid, data });
}

async function onSocket({ action, uuid, data } = {}) {
  if ( !game.user.isActiveGM || !ACTIONS[action] ) return;
  const actor = await fromUuid(uuid);
  if ( actor ) return ACTIONS[action](actor, data);
}

const ACTIONS = {
  /** Detonate first, then prime, in one sequence so the two never race. */
  async resolve(actor, { detonates, primes, level, source } = {}) {
    if ( detonates ) await ACTIONS.detonate(actor, { level, source });
    if ( primes ) await ACTIONS.prime(actor, { type: primes, level });
  },

  /** Apply a primed condition, remembering the primer's level for the detonation. */
  async prime(actor, { type, level }) {
    const status = PRIMED[type];
    if ( !status ) return;
    if ( !actor.statuses.has(status) ) await actor.toggleStatusEffect(status, { active: true });
    const effect = actor.effects.find(e => e.statuses.has(status));
    await effect?.setFlag(MODULE_ID, "primerLevel", level ?? 1);
  },

  /** Detonate every primed condition on the actor (Lifted counts as force, Frozen as cold). */
  async detonate(actor, { level, source } = {}) {
    const found = [];
    for ( const [type, status] of Object.entries(PRIMED) ) {
      if ( actor.statuses.has(status) ) found.push({ type, status });
    }
    for ( const [status, type] of Object.entries(ALSO_PRIMED) ) {
      if ( actor.statuses.has(status) && !found.some(f => f.type === type) ) found.push({ type, status });
    }
    if ( !found.length ) return;
    // A creature primed with several types explodes once per type, all at once; the GM decides the order.
    for ( const { type, status } of found ) {
      const effect = actor.effects.find(e => e.statuses.has(status));
      const primerLevel = effect?.getFlag(MODULE_ID, "primerLevel") ?? level ?? 1;
      await postDetonation(actor, type, primerLevel, source);
      await actor.toggleStatusEffect(status, { active: false });
      if ( type === "force" ) await actor.toggleStatusEffect("prone", { active: true });
    }
  }
};

/* -------------------------------------------- */
/*  Detonation card                             */
/* -------------------------------------------- */

function primedLabel(type) {
  return game.i18n.localize(CONFIG.DND5E.conditionTypes[PRIMED[type]]?.name ?? type);
}

async function postDetonation(actor, type, level, source) {
  const d = DETONATIONS[type];
  const t = tier(level);
  const damage = d.damage ? `[[/damage ${d.damage[t]} type=${d.type}]]` : "";
  const save = d.save ? `[[/save ability=${d.save} dc=${d.dc[t]}]]` : "";
  const text = d.text.replace("{damage}", damage).replace("{save}", save);
  const token = actor.token ?? actor.getActiveTokens()[0]?.document;
  const content = `<div class="me5e-combo-card detonation ${type}">
    <header><i class="fa-solid fa-burst" inert></i> ${L("Detonation", { type: primedLabel(type), name: token?.name ?? actor.name })}</header>
    <p>${text}</p>
    <p class="hint">${L(d.area ? "AreaHint" : "TargetHint", { level })}${source ? ` ${L("Source", { source })}` : ""}</p>
  </div>`;
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor, token }), content });

  // Optionally roll the damage straight away.
  if ( d.damage && game.settings.get(MODULE_ID, "primerAutoDamage") ) {
    const roll = new CONFIG.Dice.DamageRoll(d.damage[t], {}, { type: d.type });
    await roll.evaluate();
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor, token }),
      flavor: L("DamageFlavor", { type: primedLabel(type) })
    });
  }
}
