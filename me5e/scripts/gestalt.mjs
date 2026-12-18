/**
 * Gestalt characters: two classes at once, levelling both together (after the 3.5e gestalt variant, adapted for 5e
 * in the "Gestalt 5e" homebrew).
 *
 * Turned on per character with "Gestalt character" in the sheet's Special Traits (flags.dnd5e.gestalt), or by
 * answering "Gestalt" when a second class is added. While a gestalt character has two or more classes:
 * - Character level is the gestalt level, the highest class level, so proficiency bonus, XP, cantrips, species
 *   features and the level cap count one level per pair of class levels.
 * - Hit points come from the class with the larger hit die only (its 1st level at maximum), and so does the Hit Dice
 *   pool. A world setting switches to the variant that adds both classes.
 * - Spell slots follow the stronger caster alone instead of the multiclass table (or, with the 1.5x variant, the
 *   stronger caster plus half the other's slots). Spells are still learned, prepared and cast from both classes.
 * - The second class's multiclass proficiencies are skipped. Instead, a short dialog gives its armor, weapon and tool
 *   proficiencies, one of its saving throws and one skill from its list.
 * - Levelling one class offers to level the other to match, and "Gestalt" in the sheet's header menu shows the
 *   character's gestalt summary with Level Up Both, proficiencies and (with delayed rests) a Breather.
 * Variants (world settings): both classes' hit points, 1.5x spell slots, one ASI per level, delayed rests.
 *
 * The file is shared, word for word, by the ME5e, Delvebound and Gestalt modules. One of them does the patching and
 * owns the settings: the Gestalt module when it is on, otherwise whichever loads first.
 */

const KEY = Symbol.for("gestalt5e.registered");
const STANDALONE = "gestalt-dnd5e";

let MODULE_ID = "";
let PREFIX = "";
const L = (key, data) => data ? game.i18n.format(`${PREFIX}.Gestalt.${key}`, data) : game.i18n.localize(`${PREFIX}.Gestalt.${key}`);

/* -------------------------------------------- */
/*  Rules in play                               */
/* -------------------------------------------- */

const DEFAULTS = {
  gestaltHitPoints: "higher",
  gestaltSpellSlots: "single",
  gestaltASI: "both",
  gestaltRests: false,
  gestaltAskSecondClass: true,
  gestaltLevelTogether: true
};

/** A gestalt rule, from the settings of whichever module owns them. */
export function gestaltRule(key) {
  try { return game.settings.get(globalThis[KEY] || MODULE_ID, key); } catch(err) { return DEFAULTS[key]; }
}

const bothHitPoints = () => gestaltRule("gestaltHitPoints") === "both";

/** "single" (the stronger caster's slots), "halfUp" or "halfDown" (1.5x, rounding half the other's slots). */
export const spellRule = () => gestaltRule("gestaltSpellSlots") ?? "single";

/** Two casters' amounts under the spell rule: the larger, plus half the smaller with the 1.5x variant. */
export function combineGestalt(a, b) {
  const [strong, weak] = a >= b ? [a || 0, b || 0] : [b || 0, a || 0];
  const rule = spellRule();
  if ( rule === "single" ) return strong;
  return strong + (rule === "halfUp" ? Math.ceil(weak / 2) : Math.floor(weak / 2));
}

/**
 * Two casters' slots ({ level: count }) under the spell rule: the stronger caster's (by slot levels added up), plus
 * half the other's at each level with the 1.5x variant.
 */
export function combineSlots(a = {}, b = {}) {
  const weight = s => Object.entries(s).reduce((sum, [l, n]) => sum + (Number(l) * (n || 0)), 0);
  const [strong, weak] = weight(a) >= weight(b) ? [a, b] : [b, a];
  const rule = spellRule();
  if ( rule === "single" ) return { ...strong };
  const out = {};
  for ( const level of new Set([...Object.keys(strong), ...Object.keys(weak)]) ) {
    const half = (weak[level] || 0) / 2;
    out[level] = (strong[level] || 0) + (rule === "halfUp" ? Math.ceil(half) : Math.floor(half));
  }
  return out;
}

/* -------------------------------------------- */
/*  Who is gestalt                              */
/* -------------------------------------------- */

/** Is this actor a gestalt character with at least two classes? */
export function isGestalt(actor) {
  if ( !actor?.flags?.dnd5e?.gestalt || (actor.type !== "character") ) return false;
  return classItems(actor).length > 1;
}

/** The actor's class items, from its items (safe during base data preparation). */
function classItems(actor) {
  return (actor?.items?.filter?.(i => i.type === "class") ?? []);
}

const dieOf = cls => parseInt(String(cls?.system?.hd?.denomination ?? "d0").slice(1)) || 0;
const levelsOf = cls => Number(cls?.system?.levels) || 0;

/** The character's first class (its base class for saves and skills). */
function originalClass(actor) {
  const classes = classItems(actor);
  return classes.find(c => c.id === actor?.system?.details?.originalClass) ?? classes[0] ?? null;
}

/** The class whose hit die a gestalt character uses: the larger die, then the first class taken. */
export function hitPointClass(actor) {
  const classes = classItems(actor);
  const original = actor.system?.details?.originalClass;
  return classes.sort((a, b) => (dieOf(b) - dieOf(a)) || ((b.id === original) - (a.id === original)) || (a.sort - b.sort))[0] ?? null;
}

/** The gestalt level: the highest class level. */
export function gestaltLevel(actor) {
  return Math.max(0, ...classItems(actor).map(levelsOf));
}

/* -------------------------------------------- */
/*  Level, proficiency, XP and Hit Dice         */
/* -------------------------------------------- */

function patchCharacterData() {
  const CharacterData = CONFIG.Actor.dataModels?.character;
  if ( !CharacterData ) return;
  const prepareBaseData = CharacterData.prototype.prepareBaseData;
  CharacterData.prototype.prepareBaseData = function(...args) {
    const result = prepareBaseData.apply(this, args);
    try { if ( isGestalt(this.parent) ) gestaltBaseData(this); }
    catch(err) { console.error(`${MODULE_ID} | gestalt`, err); }
    return result;
  };
}

/** Count the character as its gestalt level, after dnd5e has added up its class levels. */
function gestaltBaseData(system) {
  const actor = system.parent;
  const level = gestaltLevel(actor);
  system.details.level = level;
  system.attributes.prof = Math.floor((level + 7) / 4);

  // Experience, as dnd5e works it out for a level.
  const xp = system.details.xp;
  const max = CONFIG.DND5E.maxLevel;
  xp.max = level >= max ? Infinity : actor.getLevelExp(level || 1);
  xp.min = level ? actor.getLevelExp(level - 1) : 0;
  if ( Number.isFinite(xp.max) ) {
    const required = xp.max - xp.min;
    xp.pct = Math.clamp(Math.round((xp.value - xp.min) * 100 / required), 0, 100);
  }

  // One pool of Hit Dice, from the class whose hit die is used (unless both classes add hit points).
  const hd = system.attributes.hd;
  if ( !bothHitPoints() && hd?.classes ) {
    const keep = hitPointClass(actor);
    for ( const cls of Array.from(hd.classes) ) if ( cls !== keep ) hd.classes.delete(cls);
    hd.sizes?.clear?.();
    for ( const cls of hd.classes ) hd.sizes?.add(dieOf(cls));
  }
}

/* -------------------------------------------- */
/*  Hit points                                  */
/* -------------------------------------------- */

function patchHitPoints() {
  const HP = dnd5e.documents.advancement.HitPointsAdvancement;
  const getAdjustedTotal = HP.prototype.getAdjustedTotal;
  HP.prototype.getAdjustedTotal = function(mod) {
    const actor = this.item?.actor;
    if ( !isGestalt(actor) || (this.item.type !== "class") ) return getAdjustedTotal.call(this, mod);
    const main = this.item === hitPointClass(actor);
    if ( !main && !bothHitPoints() ) return 0;
    // 1st level is always the hit die's maximum. The ability modifier counts once per gestalt level, so the
    // second class's hit points (variant rule) come without it.
    return Object.keys(this.value).reduce((total, key) => {
      const level = parseInt(key);
      const value = level === 1 ? this.hitDieValue : this.valueForLevel(level);
      if ( !value ) return total;
      return total + Math.max(value + (main ? mod : 0), 1);
    }, 0);
  };
}

/* -------------------------------------------- */
/*  Spell slots                                 */
/* -------------------------------------------- */

/** Each gestalt class's own single-class spell progression level, by progression object (one per preparation). */
const classProgressions = new WeakMap();

/**
 * Slots from the stronger caster alone: each class's own single-class progression, and the best of them. With the
 * 1.5x variant, half the other caster's slots at each level are added.
 * Registered after a module's own progression hooks, so classes those handle never reach it.
 */
function registerSpellcasting() {
  Hooks.on("dnd5e.computeSpellProgression", (progression, actor, cls, spellcasting) => {
    if ( !isGestalt(actor) ) return;
    const model = CONFIG.DND5E.spellcasting.spell;
    if ( !model?.computeProgression ) return;
    const own = { [model.key]: 0 };
    model.computeProgression(own, actor, cls, spellcasting ?? cls.spellcasting, 1);
    const level = own[model.key] ?? 0;
    progression[model.key] = Math.max(progression[model.key] ?? 0, level);
    const levels = classProgressions.get(progression) ?? [];
    levels.push(level);
    classProgressions.set(progression, levels);
    return false;
  });

  Hooks.on("dnd5e.prepareSpellSlots", (spells, actor, progression) => {
    const levels = classProgressions.get(progression)?.filter(l => l > 0) ?? [];
    if ( !isGestalt(actor) || (levels.length < 2) || (spellRule() === "single") ) return;
    const model = CONFIG.DND5E.spellcasting.spell;
    if ( !model?.prepareSlots || !model.calculateSlots ) return;
    model.prepareSlots(spells, actor, progression);
    const [first, second] = levels.sort((a, b) => b - a);
    const slots = combineSlots(model.calculateSlots(first), model.calculateSlots(second));
    for ( const [level, count] of Object.entries(slots) ) {
      const slot = spells[model.getSpellSlotKey?.(Number(level)) ?? `spell${level}`];
      if ( slot && !Number.isNumeric(slot.override) ) slot.max = count;
    }
    return false;
  });
}

/* -------------------------------------------- */
/*  Advancement                                 */
/* -------------------------------------------- */

/** Is this the second (or later) class of a gestalt character? */
const isSecondClass = cls => (cls?.type === "class") && isGestalt(cls.actor) && (cls.isOriginalClass === false);

/**
 * A gestalt character's second class takes no multiclass proficiencies (the gestalt dialog gives its own), and with
 * "one ASI per level" it skips Ability Score Improvements at levels where the first class has one.
 */
function patchAdvancements() {
  const Advancement = dnd5e.documents.advancement.Advancement;
  const desc = Object.getOwnPropertyDescriptor(Advancement.prototype, "appliesToClass");
  if ( !desc?.get ) return;
  Object.defineProperty(Advancement.prototype, "appliesToClass", {
    ...desc,
    get() {
      try {
        if ( (this.classRestriction === "secondary") && (this.type === "Trait") && isSecondClass(this.item) ) return false;
        if ( (this.type === "AbilityScoreImprovement") && (gestaltRule("gestaltASI") === "single") && isSecondClass(this.item) ) {
          const first = originalClass(this.item.actor);
          const shared = first?.advancement?.byType?.AbilityScoreImprovement?.some(a => a.level === this.level);
          if ( shared ) return false;
        }
      } catch(err) { /* fall through to dnd5e */ }
      return desc.get.call(this);
    }
  });
}

/**
 * dnd5e counts a class level as a new character level. For a gestalt character, character level only rises when a
 * class passes the other, so species and other character-level features come at the right gestalt level, once.
 */
function patchLevelChangeSteps() {
  const Manager = dnd5e.applications?.advancement?.AdvancementManager;
  if ( !Manager?.prototype?.createLevelChangeSteps ) return;
  const original = Manager.prototype.createLevelChangeSteps;
  Manager.prototype.createLevelChangeSteps = function(classItem, levelDelta) {
    try {
      if ( isGestalt(this.clone) ) return gestaltLevelChangeSteps(this, classItem, levelDelta);
    } catch(err) { console.error(`${MODULE_ID} | gestalt level change`, err); }
    return original.call(this, classItem, levelDelta);
  };
}

function gestaltLevelChangeSteps(manager, classItem, levelDelta) {
  const Manager = manager.constructor;
  const clone = manager.clone;
  const race = clone.system?.details?.race;
  const raceItem = race?.documentName === "Item" ? race : null;
  const push = (flows, data) => manager.steps.push(...flows.map(flow => ({ flow, ...data })));
  const others = Math.max(0, ...classItems(clone).filter(c => c !== classItem).map(levelsOf));
  const gestaltAt = classLevel => Math.max(others, classLevel);
  const itemFlows = (characterLevel, classLevel, characterChanged) => clone.items.contents.flatMap(i => {
    if ( ["class", "subclass", "race"].includes(i.type) ) return [];
    if ( ["class", "subclass"].includes(i.system.advancementRootItem?.type) && i.system.advancementClassLinked ) {
      const rootClass = i.system.advancementRootItem.class ?? i.system.advancementRootItem;
      return rootClass === classItem ? Manager.flowsForLevel(i, classLevel) : [];
    }
    return characterChanged ? Manager.flowsForLevel(i, characterLevel) : [];
  });
  const start = levelsOf(classItem);

  for ( let offset = 1; offset <= levelDelta; offset++ ) {
    const classLevel = start + offset;
    const characterLevel = gestaltAt(classLevel);
    const newLevel = characterLevel > gestaltAt(classLevel - 1);
    const stepData = { type: "forward", class: { item: classItem, level: classLevel }, level: characterLevel };
    if ( newLevel ) push(Manager.flowsForLevel(raceItem, characterLevel), stepData);
    push(Manager.flowsForLevel(classItem, classLevel), stepData);
    push(Manager.flowsForLevel(classItem.subclass, classLevel), stepData);
    push(itemFlows(characterLevel, classLevel, newLevel), stepData);
  }

  for ( let offset = 0; offset > levelDelta; offset-- ) {
    const classLevel = start + offset;
    const characterLevel = gestaltAt(classLevel);
    const lostLevel = characterLevel > gestaltAt(classLevel - 1);
    const stepData = { type: "reverse", class: { item: classItem, level: classLevel }, automatic: true, level: characterLevel };
    push(itemFlows(characterLevel, classLevel, lostLevel).reverse(), stepData);
    push(Manager.flowsForLevel(classItem.subclass, classLevel).reverse(), stepData);
    push(Manager.flowsForLevel(classItem, classLevel).reverse(), stepData);
    if ( lostLevel ) push(Manager.flowsForLevel(raceItem, characterLevel).reverse(), stepData);
    if ( classLevel === 1 ) manager.steps.push({ type: "delete", item: classItem, automatic: true });
  }

  // The class ends at its new level (dnd5e keeps that on the cloned item, so a following class sees it).
  manager.steps.push({
    type: "forward", automatic: true,
    class: { item: classItem, level: classItem.system.levels += levelDelta },
    level: gestaltAt(start + levelDelta)
  });
  return manager;
}

const AdvancementManager = () => dnd5e.applications?.advancement?.AdvancementManager;
const advancementsOff = () => { try { return game.settings.get("dnd5e", "disableAdvancements"); } catch(err) { return false; } };

/**
 * Raise classes by some levels in one go, with one advancement window for all of them.
 * @param {Actor5e} actor
 * @param {Array<[Item5e, number]>} changes  Each class and how many levels it gains.
 */
async function levelClasses(actor, changes) {
  changes = changes.filter(([cls, delta]) => cls && (delta > 0));
  if ( !changes.length ) return;
  const Manager = AdvancementManager();
  if ( !Manager || advancementsOff() ) {
    for ( const [cls, delta] of changes ) await cls.update({ "system.levels": levelsOf(cls) + delta });
    return;
  }
  const [[first, firstDelta], ...rest] = changes;
  const manager = Manager.forLevelChange(actor, first.id, firstDelta);
  for ( const [cls, delta] of rest ) {
    const cloned = manager.clone.items.get(cls.id);
    if ( cloned ) manager.createLevelChangeSteps(cloned, delta);
  }
  if ( manager.steps.length ) return manager.render({ force: true });
  for ( const [cls, delta] of changes ) await cls.update({ "system.levels": levelsOf(cls) + delta });
}

/** Level every class of a gestalt character up to the next gestalt level. */
export async function levelUpTogether(actor) {
  if ( !isGestalt(actor) || !actor.isOwner ) return;
  const level = gestaltLevel(actor);
  if ( level >= CONFIG.DND5E.maxLevel ) return ui.notifications.warn(L("AtMaxLevel"));
  return levelClasses(actor, classItems(actor).map(c => [c, level + 1 - levelsOf(c)]));
}

/** Level the classes that are behind up to the gestalt level. */
export async function catchUp(actor) {
  if ( !isGestalt(actor) || !actor.isOwner ) return;
  const level = gestaltLevel(actor);
  return levelClasses(actor, classItems(actor).map(c => [c, level - levelsOf(c)]));
}

/** Classes that are behind the gestalt level. */
const lagging = actor => {
  const level = gestaltLevel(actor);
  return classItems(actor).filter(c => levelsOf(c) < level);
};

/* -------------------------------------------- */
/*  Multiclass or gestalt?                      */
/* -------------------------------------------- */

const ASKED = Symbol("gestalt5e.asked");

/**
 * When a character with one class gets a second, ask whether it is a multiclass or a gestalt character, before the
 * advancement window opens (so its proficiencies and hit points come out right).
 */
function askOnSecondClass(manager) {
  if ( manager[ASKED] ) return;
  const actor = manager.actor;
  if ( !actor?.isOwner || (actor.type !== "character") || actor.flags?.dnd5e?.gestalt ) return;
  if ( !gestaltRule("gestaltAskSecondClass") ) return;
  if ( (classItems(actor).length !== 1) || (classItems(manager.clone).length !== 2) ) return;
  const first = classItems(actor)[0];
  const added = classItems(manager.clone).find(c => c.id !== first.id);
  if ( !added ) return;
  manager[ASKED] = true;
  chooseGestalt(actor, manager, first, added);
  return false;
}

async function chooseGestalt(actor, manager, first, added) {
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  let choice = null;
  try {
    choice = await foundry.applications.api.DialogV2.wait({
      window: { title: L("AskTitle", { name: actor.name }), icon: "fa-solid fa-people-arrows" },
      content: `<p>${esc(L("AskIntro", { first: first.name, second: added.name }))}</p>
        <p class="hint">${esc(L("AskHint"))}</p>`,
      buttons: [
        { action: "gestalt", label: L("AskGestalt"), icon: "fa-solid fa-people-arrows", default: true },
        { action: "multiclass", label: L("AskMulticlass"), icon: "fa-solid fa-shuffle" }
      ],
      rejectClose: false
    });
  } catch(err) { console.warn(`${MODULE_ID} | gestalt question`, err); }
  if ( choice === "multiclass" ) return manager.render({ force: true });
  if ( choice !== "gestalt" ) return;
  await actor.update({ "flags.dnd5e.gestalt": true });
  const Manager = AdvancementManager();
  const data = added.toObject();
  delete data._id;
  const fresh = Manager.forNewItem(actor, data);
  fresh[ASKED] = true;
  if ( fresh.steps.length ) return fresh.render({ force: true });
  return actor.createEmbeddedDocuments("Item", [data]);
}

/* -------------------------------------------- */
/*  The second class's proficiencies            */
/* -------------------------------------------- */

/** What the second class offers: its armor, weapon and tool grants, its saving throws and its skill list. */
export function secondClassOffer(cls) {
  const offer = { grants: new Set(), saves: new Set(), skills: new Set() };
  const advancements = cls.advancement?.byType?.Trait ?? [];
  for ( const adv of advancements ) {
    if ( (adv.classRestriction !== "primary") || (adv.level !== 1) ) continue;
    if ( (adv.configuration?.mode ?? "default") !== "default" ) continue;
    for ( const key of adv.configuration?.grants ?? [] ) {
      if ( key.startsWith("saves:") ) offer.saves.add(key.split(":").pop());
      else if ( key.startsWith("skills:") ) offer.skills.add(key.split(":").pop());
      else if ( !key.endsWith("*") ) offer.grants.add(key);
    }
    for ( const choice of adv.configuration?.choices ?? [] ) {
      for ( const key of choice.pool ?? [] ) {
        if ( key.startsWith("skills:") ) {
          if ( key === "skills:*" ) Object.keys(CONFIG.DND5E.skills).forEach(k => offer.skills.add(k));
          else offer.skills.add(key.split(":").pop());
        }
      }
    }
  }
  return offer;
}

/** Trait keys a Trait advancement has given (its chosen value). */
const chosenKeys = adv => Array.from(adv?.value?.chosen ?? []);

/** Multiclass proficiencies this class gave before the character became gestalt, that nothing else gives. */
function multiclassLeftovers(cls) {
  const actor = cls.actor;
  const mine = (cls.advancement?.byType?.Trait ?? []).filter(a => a.classRestriction === "secondary");
  const keys = new Set(mine.flatMap(chosenKeys));
  if ( !keys.size ) return [];
  for ( const item of actor.items ) {
    for ( const adv of item.advancement?.byType?.Trait ?? [] ) {
      if ( mine.includes(adv) ) continue;
      for ( const key of chosenKeys(adv) ) keys.delete(key);
    }
  }
  return [...keys];
}

/** Actor updates that add trait keys (armor:lgt, weapon:sim, tool:thief and so on), as dnd5e's Trait advancement does. */
function traitUpdates(actor, keys) {
  const updates = {};
  const Trait = dnd5e.documents.Trait;
  for ( const key of keys ) {
    const path = Trait?.changeKeyPath?.(key);
    if ( !path ) continue;
    let existing = updates[path] ?? foundry.utils.getProperty(actor, path);
    if ( ["Array", "Set"].includes(foundry.utils.getType(existing)) ) {
      existing = new Set(existing);
      existing.add(key.split(":").pop());
      updates[path] = Array.from(existing);
    } else if ( !existing ) updates[path] = 1;
    if ( key.startsWith("tool") ) {
      const tool = key.split(":").pop();
      const ability = CONFIG.DND5E.tools?.[tool]?.ability;
      const kp = `system.tools.${tool}.ability`;
      if ( ability && !foundry.utils.hasProperty(actor, kp) ) updates[kp] = ability;
    }
  }
  return updates;
}

/** Actor updates that take trait keys away again. */
function traitRemovals(actor, keys, updates = {}) {
  const Trait = dnd5e.documents.Trait;
  for ( const key of keys ) {
    const path = Trait?.changeKeyPath?.(key);
    if ( !path ) continue;
    const existing = updates[path] ?? foundry.utils.getProperty(actor, path);
    if ( ["Array", "Set"].includes(foundry.utils.getType(existing)) ) {
      const set = new Set(existing);
      set.delete(key.split(":").pop());
      updates[path] = Array.from(set);
    } else if ( existing ) updates[path] = 0;
  }
  return updates;
}

const label = (key, cfgKey) => {
  const entry = CONFIG.DND5E[cfgKey]?.[key];
  return game.i18n.localize(entry?.label ?? entry ?? key);
};

/** A trait key's name, as dnd5e shows it. */
function keyName(k) {
  try {
    const known = dnd5e.documents.Trait.keyLabel?.(k);
    if ( known && (known !== k) ) return known;
  } catch(err) { /* fall back */ }
  const [trait, ...rest] = k.split(":");
  const id = rest.pop();
  const cfg = { armor: "armorProficiencies", weapon: "weaponProficiencies", tool: "tools", saves: "abilities", skills: "skills" }[trait];
  const name = CONFIG.DND5E[cfg]?.[id]?.label ?? CONFIG.DND5E[cfg]?.[id] ?? id;
  return typeof name === "string" ? game.i18n.localize(name) : id;
}

const isSetUp = cls => Object.values(cls?.flags ?? {}).some(f => f?.gestaltSetup);

/**
 * Ask for the second class's gestalt proficiencies: its armor, weapon and tool proficiencies, one saving throw and
 * one skill. Asked once per class (flags.dnd5e.gestaltSetup on the class).
 */
export async function setUpSecondClass(cls, { force = false } = {}) {
  const actor = cls?.actor;
  if ( !actor?.isOwner || !isSecondClass(cls) ) return;
  if ( !force && isSetUp(cls) ) return;
  const offer = secondClassOffer(cls);
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const saves = [...offer.saves].filter(k => !actor.system.abilities?.[k]?.proficient);
  const skills = [...offer.skills].filter(k => !(actor.system.skills?.[k]?.value >= 1))
    .sort((a, b) => label(a, "skills").localeCompare(label(b, "skills")));
  const grants = [...offer.grants];
  const grantText = grants.map(keyName);
  const leftovers = multiclassLeftovers(cls);
  const radios = (name, list, cfgKey) => list.length
    ? list.map((k, i) => `<label class="checkbox"><input type="radio" name="${name}" value="${k}" ${i === 0 ? "checked" : ""}> ${esc(label(k, cfgKey))}</label>`).join("")
    : `<p class="hint">${esc(L("NoneLeft"))}</p>`;
  const content = `<div class="gestalt-setup" style="display:grid;gap:10px">
    <p>${esc(L("SetupIntro", { class: cls.name }))}</p>
    ${grants.length ? `<fieldset><legend>${esc(L("Proficiencies"))}</legend>
      <label class="checkbox"><input type="checkbox" name="grants" checked> ${esc(grantText.join(", "))}</label></fieldset>` : ""}
    <fieldset><legend>${esc(L("Save"))}</legend><div style="display:flex;flex-wrap:wrap;gap:4px 14px">${radios("save", saves, "abilities")}</div></fieldset>
    <fieldset><legend>${esc(L("Skill"))}</legend>
      ${skills.length ? `<select name="skill">${skills.map(k => `<option value="${k}">${esc(label(k, "skills"))}</option>`).join("")}</select>` : `<p class="hint">${esc(L("NoneLeft"))}</p>`}
    </fieldset>
    ${leftovers.length ? `<fieldset><legend>${esc(L("Leftovers"))}</legend>
      <label class="checkbox"><input type="checkbox" name="removeLeftovers" checked> ${esc(L("LeftoversRemove", { list: leftovers.map(keyName).join(", ") }))}</label></fieldset>` : ""}
    <p class="hint">${esc(L("SetupHint"))}</p>
  </div>`;
  let out = null;
  try {
    out = await foundry.applications.api.DialogV2.input({
      window: { title: L("SetupTitle", { name: actor.name }), icon: "fa-solid fa-people-arrows" },
      content, rejectClose: false,
      ok: { label: L("Apply"), icon: "fa-solid fa-check" }
    });
  } catch(err) { console.warn(`${MODULE_ID} | gestalt dialog`, err); }
  if ( !out ) return;
  const keys = [];
  if ( out.grants && grants.length ) keys.push(...grants);
  if ( out.save && saves.includes(out.save) ) keys.push(`saves:${out.save}`);
  if ( out.skill && skills.includes(out.skill) ) keys.push(`skills:${out.skill}`);
  const updates = {};
  if ( out.removeLeftovers ) traitRemovals(actor, leftovers.filter(k => !keys.includes(k)), updates);
  const after = foundry.utils.mergeObject(actor.toObject(), foundry.utils.expandObject(updates), { inplace: false });
  Object.assign(updates, traitUpdates(after, keys));
  if ( !foundry.utils.isEmpty(updates) ) await actor.update(updates);
  await cls.update({ "flags.dnd5e.gestaltSetup": true });
}

/** Second classes of a gestalt character that haven't had their proficiencies set up. */
const pendingClasses = actor => isGestalt(actor)
  ? classItems(actor).filter(c => (c.isOriginalClass === false) && !isSetUp(c)) : [];

async function setUpPending(actor) {
  for ( const cls of pendingClasses(actor) ) await setUpSecondClass(cls);
}

/** After an advancement: set up a new second class, then offer to bring a class that fell behind up to match. */
async function afterAdvancement(actor) {
  if ( !actor?.isOwner || !isGestalt(actor) ) return;
  await setUpPending(actor);
  if ( !gestaltRule("gestaltLevelTogether") ) return;
  const behind = lagging(actor);
  if ( !behind.length ) return;
  const level = gestaltLevel(actor);
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  let yes = false;
  try {
    yes = await foundry.applications.api.DialogV2.confirm({
      window: { title: L("CatchUpTitle"), icon: "fa-solid fa-people-arrows" },
      content: `<p>${esc(L("CatchUpText", { classes: behind.map(c => `${c.name} ${levelsOf(c)}`).join(", "), level }))}</p>`,
      rejectClose: false
    });
  } catch(err) { yes = false; }
  if ( yes ) return catchUp(actor);
}

/* -------------------------------------------- */
/*  Delayed rests (variant)                     */
/* -------------------------------------------- */

/**
 * Delayed rests: a long rest takes a week; the short rest becomes the night's 8-hour rest, which also recovers half
 * the Hit Dice and character level × Constitution modifier hit points; and a 1-hour Breather lets a character spend
 * Hit Dice. Applies to every character in the world.
 */
function setUpDelayedRests() {
  if ( !gestaltRule("gestaltRests") ) return;
  const types = CONFIG.DND5E.restTypes;
  if ( !types?.short || !types?.long ) return;
  types.short.duration = { normal: 480, gritty: 480, epic: 60 };
  types.short.recoverHitDice = true;
  types.long.duration = { normal: 10_080, gritty: 10_080, epic: 480 };
  types.breather = {
    duration: { normal: 60, gritty: 60, epic: 1 },
    label: L("Breather"),
    icon: "fa-solid fa-mug-hot",
    dialogClass: types.short.dialogClass,
    activationPeriods: [],
    expiryEvents: [],
    recoverPeriods: [],
    recoverSpellSlotTypes: new Set()
  };
  Hooks.on("dnd5e.preShortRest", (actor, config) => { config.fraction ??= 0.5; });
  Hooks.on("dnd5e.preRestCompleted", (actor, result, config) => {
    if ( (result?.type ?? config?.type) !== "short" ) return;
    const hp = actor.system.attributes?.hp;
    const con = actor.system.abilities?.con?.mod ?? 0;
    const level = actor.system.details?.level ?? 0;
    if ( !hp ) return;
    const current = foundry.utils.getProperty(result.updateData, "system.attributes.hp.value") ?? hp.value;
    const max = Math.max(0, hp.effectiveMax ?? hp.max ?? 0);
    const gain = Math.max(0, Math.min(max - current, level * con));
    if ( !gain ) return;
    result.updateData["system.attributes.hp.value"] = current + gain;
    result.deltas.hitPoints = (result.deltas.hitPoints ?? 0) + gain;
    result.dhp = result.deltas.hitPoints;
  });
}

/** Take a Breather (delayed rests): spend Hit Dice, nothing else recovers. */
export function takeBreather(actor) {
  if ( !CONFIG.DND5E.restTypes?.breather ) return ui.notifications.warn(L("NoBreather"));
  return actor?.initiateRest?.({ type: "breather" });
}

/* -------------------------------------------- */
/*  Summary window                              */
/* -------------------------------------------- */

/** The gestalt summary for a character: its classes, the rules in play, and Level Up Both. */
export async function openOverview(actor) {
  if ( !actor || (actor.type !== "character") ) return;
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const classes = classItems(actor);
  const on = isGestalt(actor);
  const lines = [];
  const buttons = [];
  if ( !actor.flags?.dnd5e?.gestalt ) {
    lines.push(`<p>${esc(L(classes.length > 1 ? "OverviewMulticlass" : "OverviewOff"))}</p>`);
    if ( actor.isOwner ) buttons.push({ action: "turnOn", label: L("TurnOn"), icon: "fa-solid fa-people-arrows" });
  } else if ( !on ) {
    lines.push(`<p>${esc(L("OverviewOneClass"))}</p>`);
  } else {
    const level = gestaltLevel(actor);
    const hpClass = hitPointClass(actor);
    const first = originalClass(actor);
    const row = c => `<li><strong>${esc(c.name)}</strong> ${levelsOf(c)}${c.subclass ? ` (${esc(c.subclass.name)})` : ""} · ${esc(c.system.hd?.denomination ?? "")}${c === first ? ` · ${esc(L("BaseClass"))}` : ""}</li>`;
    lines.push(`<p>${esc(L("OverviewLevel", { level, prof: actor.system.attributes?.prof ?? "" }))}</p>`);
    lines.push(`<ul style="margin:0 0 6px;padding-left:18px">${classes.map(row).join("")}</ul>`);
    const behind = lagging(actor);
    if ( behind.length ) lines.push(`<p class="notification warning" style="margin:4px 0">${esc(L("OverviewBehind", { classes: behind.map(c => c.name).join(", ") }))}</p>`);
    const rules = [
      L(bothHitPoints() ? "RuleHitPointsBoth" : "RuleHitPoints", { class: hpClass?.name ?? "", die: hpClass?.system.hd?.denomination ?? "" }),
      L(spellRule() === "single" ? "RuleSlots" : "RuleSlotsHalf"),
      L(gestaltRule("gestaltASI") === "single" ? "RuleASISingle" : "RuleASIBoth"),
      L(gestaltRule("gestaltRests") ? "RuleRestsDelayed" : "RuleRestsNormal")
    ];
    lines.push(`<p style="margin:6px 0 2px"><strong>${esc(L("RulesInPlay"))}</strong></p><ul style="margin:0;padding-left:18px">${rules.map(r => `<li>${esc(r)}</li>`).join("")}</ul>`);
    if ( actor.isOwner ) {
      if ( behind.length ) buttons.push({ action: "catchUp", label: L("CatchUp"), icon: "fa-solid fa-equals", default: true });
      else if ( level < CONFIG.DND5E.maxLevel ) buttons.push({ action: "levelUp", label: L("LevelUpBoth"), icon: "fa-solid fa-angles-up", default: true });
      buttons.push({ action: "proficiencies", label: L("Reproficiency"), icon: "fa-solid fa-list-check" });
      if ( CONFIG.DND5E.restTypes?.breather ) buttons.push({ action: "breather", label: L("Breather"), icon: "fa-solid fa-mug-hot" });
    }
  }
  buttons.push({ action: "close", label: L("Close"), icon: "fa-solid fa-xmark" });
  let action = null;
  try {
    action = await foundry.applications.api.DialogV2.wait({
      window: { title: L("OverviewTitle", { name: actor.name }), icon: "fa-solid fa-people-arrows" },
      position: { width: 460 },
      content: `<div class="gestalt-overview">${lines.join("")}</div>`,
      buttons, rejectClose: false
    });
  } catch(err) { return; }
  switch ( action ) {
    case "turnOn": return actor.update({ "flags.dnd5e.gestalt": true });
    case "levelUp": return levelUpTogether(actor);
    case "catchUp": return catchUp(actor);
    case "breather": return takeBreather(actor);
    case "proficiencies":
      for ( const cls of classes.filter(c => c.isOriginalClass === false) ) await setUpSecondClass(cls, { force: true });
  }
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/**
 * @param {object} options
 * @param {string} options.moduleId  The module registering it (its settings).
 * @param {string} options.prefix    Its language prefix, e.g. "ME5E".
 */
export function registerGestalt({ moduleId, prefix }) {
  MODULE_ID = moduleId;
  PREFIX = prefix;

  // The ME5e, Delvebound and Gestalt modules share this file; only one of them patches dnd5e. The Gestalt module
  // takes it when it is on.
  if ( (moduleId !== STANDALONE) && game.modules.get(STANDALONE)?.active ) return;
  if ( globalThis[KEY] ) return;
  globalThis[KEY] = moduleId;

  CONFIG.DND5E.characterFlags.gestalt = {
    name: `${prefix}.Gestalt.Flag`,
    hint: `${prefix}.Gestalt.FlagHint`,
    section: `${prefix}.Gestalt.Section`,
    type: Boolean
  };

  const reset = () => game.actors?.forEach(a => isGestalt(a) && a.reset());
  const setting = (key, { lang, ...data }) => game.settings.register(moduleId, key, {
    name: `${prefix}.Gestalt.${lang}.Name`, hint: `${prefix}.Gestalt.${lang}.Hint`,
    scope: "world", config: true, default: DEFAULTS[key], ...data
  });
  setting("gestaltHitPoints", { lang: "HitPoints", type: String, onChange: reset,
    choices: { higher: `${prefix}.Gestalt.HitPoints.Higher`, both: `${prefix}.Gestalt.HitPoints.Both` } });
  setting("gestaltSpellSlots", { lang: "SpellSlots", type: String, onChange: reset,
    choices: { single: `${prefix}.Gestalt.SpellSlots.Single`, halfUp: `${prefix}.Gestalt.SpellSlots.HalfUp`, halfDown: `${prefix}.Gestalt.SpellSlots.HalfDown` } });
  setting("gestaltASI", { lang: "ASI", type: String,
    choices: { both: `${prefix}.Gestalt.ASI.Both`, single: `${prefix}.Gestalt.ASI.Single` } });
  setting("gestaltRests", { lang: "Rests", type: Boolean, requiresReload: true });
  setting("gestaltAskSecondClass", { lang: "Ask", type: Boolean });
  setting("gestaltLevelTogether", { lang: "Together", type: Boolean });

  Hooks.once("setup", () => {
    patchCharacterData();
    patchHitPoints();
    patchAdvancements();
    patchLevelChangeSteps();
    setUpDelayedRests();
  });
  // After every module's own progression hooks (registered during init), before any actor is prepared.
  Hooks.once("setup", registerSpellcasting);

  Hooks.on("dnd5e.preAdvancementManagerRender", manager => askOnSecondClass(manager));
  // A second class added while gestalt, a class that fell behind, or gestalt switched on for two classes.
  Hooks.on("dnd5e.advancementManagerComplete", manager => {
    if ( manager?.actor ) afterAdvancement(manager.actor);
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if ( (userId !== game.user.id) || !foundry.utils.getProperty(changes, "flags.dnd5e.gestalt") ) return;
    setUpPending(actor);
  });

  // "Gestalt" in a character sheet's header menu.
  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    const actor = app.document;
    if ( (actor?.type !== "character") || controls.some(c => c.action === "gestaltOverview") ) return;
    if ( !actor.flags?.dnd5e?.gestalt && (classItems(actor).length < 2) ) return;
    try {
      app.options.actions ??= {};
      app.options.actions.gestaltOverview ??= function() { return openOverview(this.document); };
    } catch(err) { /* onClick below still works */ }
    controls.push({ icon: "fa-solid fa-people-arrows", label: `${prefix}.Gestalt.Overview`, action: "gestaltOverview",
      onClick: () => openOverview(actor), visible: true });
  });

  const module = game.modules.get(moduleId);
  if ( module ) module.api = Object.assign(module.api ?? {}, {
    isGestalt, gestaltLevel, setUpGestaltClass: setUpSecondClass, levelUpTogether, catchUp,
    gestaltOverview: openOverview, takeBreather
  });
}

/** Internals, for tests. */
export const _testing = { gestaltBaseData, traitUpdates, traitRemovals, classItems, gestaltLevelChangeSteps, multiclassLeftovers };
