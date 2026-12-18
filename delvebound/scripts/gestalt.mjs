/**
 * Gestalt characters: two classes at once, levelling both together (after the 3.5e gestalt variant, adapted for 5e
 * in the "Gestalt 5e" homebrew).
 *
 * Turned on per character with "Gestalt character" in the sheet's Special Traits (flags.dnd5e.gestalt). While a
 * gestalt character has two or more classes:
 * - Character level is the gestalt level, the highest class level, so proficiency bonus, XP, cantrips and the level
 *   cap count one level per pair of class levels.
 * - Hit points come from the class with the larger hit die only (its 1st level at maximum), and so does the Hit Dice
 *   pool. The world setting "Gestalt hit points" can switch to the variant that adds both classes.
 * - Spell slots follow the stronger caster alone instead of the multiclass table. Spells are still learned, prepared
 *   and cast from both classes.
 * - The second class's multiclass proficiencies are skipped. Instead, a short dialog gives its armor, weapon and tool
 *   proficiencies, one of its saving throws and one skill from its list.
 *
 * The file is shared, word for word, by the ME5e and Delvebound modules. Whichever loads first does the patching.
 */

const KEY = Symbol.for("gestalt5e.registered");

let MODULE_ID = "";
let PREFIX = "";
const L = (key, data) => data ? game.i18n.format(`${PREFIX}.Gestalt.${key}`, data) : game.i18n.localize(`${PREFIX}.Gestalt.${key}`);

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

/** The class whose hit die a gestalt character uses: the larger die, then the first class taken. */
export function hitPointClass(actor) {
  const classes = classItems(actor);
  const original = actor.system?.details?.originalClass;
  return classes.sort((a, b) => (dieOf(b) - dieOf(a)) || ((b.id === original) - (a.id === original)) || (a.sort - b.sort))[0] ?? null;
}

/** The gestalt level: the highest class level. */
export function gestaltLevel(actor) {
  return Math.max(0, ...classItems(actor).map(c => Number(c.system.levels) || 0));
}

const bothHitPoints = () => {
  try { return game.settings.get(MODULE_ID, "gestaltHitPoints") === "both"; } catch(err) { return false; }
};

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

/**
 * Slots from the stronger caster alone: each class's own single-class progression, and the best of them.
 * Registered after a module's own progression hooks, so classes those handle never reach it.
 */
function registerSpellcasting() {
  Hooks.on("dnd5e.computeSpellProgression", (progression, actor, cls, spellcasting) => {
    if ( !isGestalt(actor) ) return;
    const model = CONFIG.DND5E.spellcasting.spell;
    if ( !model?.computeProgression ) return;
    const own = { [model.key]: 0 };
    model.computeProgression(own, actor, cls, spellcasting ?? cls.spellcasting, 1);
    progression[model.key] = Math.max(progression[model.key] ?? 0, own[model.key] ?? 0);
    return false;
  });
}

/* -------------------------------------------- */
/*  The second class's proficiencies            */
/* -------------------------------------------- */

/** Is this the second (or later) class of a gestalt character? */
const isSecondClass = cls => (cls?.type === "class") && isGestalt(cls.actor) && (cls.isOriginalClass === false);

const traitKeys = adv => [...(adv.configuration?.grants ?? []), ...(adv.configuration?.choices ?? []).flatMap(c => [...(c.pool ?? [])])];

/** A gestalt character's second class takes no multiclass proficiencies: the gestalt dialog gives its own. */
function patchAdvancements() {
  const Advancement = dnd5e.documents.advancement.Advancement;
  const desc = Object.getOwnPropertyDescriptor(Advancement.prototype, "appliesToClass");
  if ( !desc?.get ) return;
  Object.defineProperty(Advancement.prototype, "appliesToClass", {
    ...desc,
    get() {
      if ( (this.classRestriction === "secondary") && (this.type === "Trait") && isSecondClass(this.item) ) return false;
      return desc.get.call(this);
    }
  });
}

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

const label = (key, cfgKey) => {
  const entry = CONFIG.DND5E[cfgKey]?.[key];
  return game.i18n.localize(entry?.label ?? entry ?? key);
};

/**
 * Ask for the second class's gestalt proficiencies: its armor, weapon and tool proficiencies, one saving throw and
 * one skill. Asked once per class (flag gestaltSetup on the class).
 */
export async function setUpSecondClass(cls, { force = false } = {}) {
  const actor = cls?.actor;
  if ( !actor?.isOwner || !isSecondClass(cls) ) return;
  if ( !force && cls.getFlag(MODULE_ID, "gestaltSetup") ) return;
  const offer = secondClassOffer(cls);
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const saves = [...offer.saves].filter(k => !actor.system.abilities?.[k]?.proficient);
  const skills = [...offer.skills].filter(k => !(actor.system.skills?.[k]?.value >= 1))
    .sort((a, b) => label(a, "skills").localeCompare(label(b, "skills")));
  const grants = [...offer.grants];
  const grantText = grants.map(k => {
    // dnd5e's own label (it knows base weapons such as "weapon:sim:quarterstaff"), else the config's.
    try {
      const known = dnd5e.documents.Trait.keyLabel?.(k);
      if ( known && (known !== k) ) return known;
    } catch(err) { /* fall back */ }
    const [trait, ...rest] = k.split(":");
    const id = rest.pop();
    const cfg = { armor: "armorProficiencies", weapon: "weaponProficiencies", tool: "tools" }[trait];
    const name = CONFIG.DND5E[cfg]?.[id]?.label ?? CONFIG.DND5E[cfg]?.[id] ?? id;
    return typeof name === "string" ? game.i18n.localize(name) : id;
  });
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
  const updates = traitUpdates(actor, keys);
  if ( !foundry.utils.isEmpty(updates) ) await actor.update(updates);
  await cls.setFlag(MODULE_ID, "gestaltSetup", true);
}

/** Second classes of a gestalt character that haven't had their proficiencies set up. */
const pendingClasses = actor => isGestalt(actor)
  ? classItems(actor).filter(c => (c.isOriginalClass === false) && !c.getFlag(MODULE_ID, "gestaltSetup")) : [];

async function setUpPending(actor) {
  for ( const cls of pendingClasses(actor) ) await setUpSecondClass(cls);
}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/**
 * @param {object} options
 * @param {string} options.moduleId  The module registering it (its settings and flags).
 * @param {string} options.prefix    Its language prefix, e.g. "ME5E".
 */
export function registerGestalt({ moduleId, prefix }) {
  MODULE_ID = moduleId;
  PREFIX = prefix;

  // The ME5e and Delvebound modules share this file; only one of them patches dnd5e.
  if ( globalThis[KEY] ) return;
  globalThis[KEY] = moduleId;

  CONFIG.DND5E.characterFlags.gestalt = {
    name: `${prefix}.Gestalt.Flag`,
    hint: `${prefix}.Gestalt.FlagHint`,
    section: `${prefix}.Gestalt.Section`,
    type: Boolean
  };

  game.settings.register(moduleId, "gestaltHitPoints", {
    name: `${prefix}.Gestalt.HitPoints.Name`,
    hint: `${prefix}.Gestalt.HitPoints.Hint`,
    scope: "world",
    config: true,
    type: String,
    choices: { higher: `${prefix}.Gestalt.HitPoints.Higher`, both: `${prefix}.Gestalt.HitPoints.Both` },
    default: "higher",
    onChange: () => game.actors?.forEach(a => isGestalt(a) && a.reset())
  });

  Hooks.once("setup", () => {
    patchCharacterData();
    patchHitPoints();
    patchAdvancements();
  });
  // After every module's own progression hooks (registered during init), before any actor is prepared.
  Hooks.once("setup", registerSpellcasting);

  // A second class added while gestalt, or gestalt switched on for a character with two classes.
  Hooks.on("dnd5e.advancementManagerComplete", manager => {
    if ( manager?.actor ) setUpPending(manager.actor);
  });
  Hooks.on("updateActor", (actor, changes, options, userId) => {
    if ( (userId !== game.user.id) || !foundry.utils.getProperty(changes, "flags.dnd5e.gestalt") ) return;
    setUpPending(actor);
  });

  const module = game.modules.get(moduleId);
  if ( module ) module.api = Object.assign(module.api ?? {}, { isGestalt, gestaltLevel, setUpGestaltClass: setUpSecondClass });
}

/** Internals, for tests. */
export const _testing = { gestaltBaseData, traitUpdates, classItems };
