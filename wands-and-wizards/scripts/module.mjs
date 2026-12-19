import * as D from "./data.mjs";
import { openWnwCharactermancer, registerWnwCharactermancer } from "./charactermancer-config.mjs";

const { MODULE_ID } = D;
const TEMPLATES = `modules/${MODULE_ID}/templates`;

/* -------------------------------------------- */
/*  Helpers                                     */
/* -------------------------------------------- */

const kindOf = item => item?.flags?.[MODULE_ID]?.kind ?? null;
const abilityLabel = k => CONFIG.DND5E.abilities[k]?.label ?? String(k ?? "").toUpperCase();

/* -------------------------------------------- */
/*  Gestalt characters                          */
/* -------------------------------------------- */

/*
 * Gestalt play (the "Gestalt 5e" variant): a character advances in two casting styles at once, or takes two schools
 * of magic on one style. Both are normal dnd5e items carrying `flags.wands-and-wizards.gestalt`:
 * - A gestalt casting style (class) always has the same level as the first style. The character's level is the
 *   first style's level, hit points follow the better hit die, hit dice come from the bigger die only, and spell
 *   slots come from one progression (the better one), not the multiclass total. It gives one saving throw and one
 *   skill from its own lists.
 * - A gestalt school (subclass) is linked to a style like its first school and gains its features at the same levels.
 */

/**
 * Is gestalt play allowed in this world?
 * @returns {boolean}
 */
export const gestaltAllowed = () => {
  try { return !!game.settings.get(MODULE_ID, "gestalt"); } catch(err) { return false; }
};

/**
 * Is this item a character's second (gestalt) school of magic?
 * @param {Item} item
 * @returns {boolean}
 */
export const isGestaltSchool = item => (item?.type === "subclass") && !!item.flags?.[MODULE_ID]?.gestalt;

/**
 * Is this item a character's second (gestalt) casting style?
 * @param {Item} item
 * @returns {boolean}
 */
export const isGestaltClass = item => (item?.type === "class") && !!item.flags?.[MODULE_ID]?.gestalt;

/**
 * A class item's second (gestalt) school of magic, if it has one.
 * @param {Item|null} classItem
 * @returns {Item|null}
 */
export function gestaltSchoolOf(classItem) {
  if ( !classItem?.isEmbedded ) return null;
  const cid = classItem.identifier;
  return classItem.parent.items.find(i => isGestaltSchool(i) && (i.system.classIdentifier === cid)) ?? null;
}

/**
 * The actor's gestalt casting style, if it has one.
 * @param {Actor} actor
 * @returns {Item|null}
 */
export function gestaltClassOf(actor) {
  return actor?.items?.find(i => isGestaltClass(i)) ?? null;
}

/**
 * The first casting style a gestalt style is paired with: the actor's first class that isn't gestalt.
 * @param {Item} gestaltClass
 * @returns {Item|null}
 */
export function gestaltPartnerOf(gestaltClass) {
  const actor = gestaltClass?.parent;
  if ( !actor ) return null;
  const classes = actor.items.filter(i => (i.type === "class") && !isGestaltClass(i));
  return classes.find(c => c.id === actor.system.details?.originalClass) ?? classes[0] ?? null;
}

/**
 * Item data for a casting style dropped as a gestalt style: the first style's level, the gestalt flag, and one
 * saving throw and one skill picked from the style's own lists in place of its full 1st-level proficiencies.
 * @param {object} itemData  Dropped class data. *Will be mutated.*
 * @param {Item} partner     The first casting style.
 * @returns {object}
 */
export function prepareGestaltClassData(itemData, partner) {
  foundry.utils.setProperty(itemData, `flags.${MODULE_ID}.gestalt`, true);
  itemData.system.levels = Math.max(1, partner.system.levels ?? 1);
  const advancement = itemData.system.advancement ?? {};
  const list = Array.isArray(advancement) ? advancement : Object.values(advancement);
  const extra = [];
  for ( const adv of list ) {
    if ( (adv.type !== "Trait") || (adv.classRestriction !== "primary") ) continue;
    const grants = adv.configuration?.grants ?? [];
    const saves = grants.filter(g => g.startsWith("saves:"));
    if ( saves.length ) extra.push({ title: game.i18n.localize("WNW.Gestalt.SaveTitle"), pool: saves });
    const skillPool = (adv.configuration?.choices ?? []).flatMap(c => c.pool ?? []).filter(k => k.startsWith("skills:"));
    if ( skillPool.length ) extra.push({ title: game.i18n.localize("WNW.Gestalt.SkillTitle"), pool: skillPool });
  }
  // Multiclass-only proficiencies don't apply to a gestalt style.
  const keep = list.filter(a => a.classRestriction !== "secondary");
  for ( const { title, pool } of extra ) {
    keep.push({
      _id: foundry.utils.randomID(), type: "Trait", level: 1, title, classRestriction: "",
      configuration: { mode: "default", allowReplacements: false, grants: [], choices: [{ count: 1, pool }] },
      value: {}, flags: { [MODULE_ID]: { gestaltTrait: true } }
    });
  }
  itemData.system.advancement = Array.isArray(advancement) ? keep : Object.fromEntries(keep.map(a => [a._id, a]));
  return itemData;
}

/**
 * Teach dnd5e about gestalt characters.
 */
function patchGestalt() {
  // A class's subclass is its first school, never the gestalt one.
  const ItemClass = CONFIG.Item.documentClass;
  Object.defineProperty(ItemClass.prototype, "subclass", {
    configurable: true,
    get() {
      if ( !this.isEmbedded || (this.type !== "class") ) return null;
      const cid = this.identifier;
      return this._classLink ??= (this.parent.items.find(i => (i.type === "subclass")
        && (i.system.classIdentifier === cid) && !isGestaltSchool(i)) ?? null);
    }
  });

  // Character level, proficiency, experience, and hit dice count the gestalt style once, not twice.
  const CharacterData = CONFIG.Actor.dataModels?.character;
  const prepareBase = CharacterData?.prototype.prepareBaseData;
  if ( prepareBase ) CharacterData.prototype.prepareBaseData = function(...args) {
    const result = prepareBase.apply(this, args);
    const gestalt = this.parent.items.filter(i => isGestaltClass(i));
    if ( !gestalt.length ) return result;
    for ( const cls of gestalt ) this.details.level -= cls.system.levels ?? 0;
    this.details.level = Math.max(0, this.details.level);
    this.attributes.prof = dnd5e.documents.Proficiency.calculateMod(this.details.level);
    const { xp, level } = this.details;
    xp.max = level >= CONFIG.DND5E.maxLevel ? Infinity : this.parent.getLevelExp(level || 1);
    xp.min = level ? this.parent.getLevelExp(level - 1) : 0;
    if ( Number.isFinite(xp.max) ) xp.pct = Math.clamp(Math.round((xp.value - xp.min) * 100 / (xp.max - xp.min)), 0, 100);
    // Hit dice: only the bigger die of each gestalt pair.
    const hd = this.attributes.hd;
    if ( hd?.classes instanceof Set ) {
      for ( const cls of gestalt ) {
        const partner = gestaltPartnerOf(cls);
        if ( !partner ) continue;
        const size = c => parseInt(c.system.hd?.denomination?.slice(1)) || 0;
        hd.classes.delete(size(cls) > size(partner) ? partner : cls);
      }
      hd.sizes.clear();
      for ( const cls of hd.classes ) hd.sizes.add(parseInt(cls.system.hd.denomination.slice(1)));
    }
    return result;
  };
  else console.warn(`${MODULE_ID} | Character data model not found: gestalt levels won't be adjusted.`);

  // Hit points: for each level, the better of the two styles' rolls (a gestalt style's 1st level counts its full die).
  const HPAdvancement = CONFIG.DND5E.advancementTypes?.HitPoints?.documentClass;
  const adjustedTotal = HPAdvancement?.prototype.getAdjustedTotal;
  if ( adjustedTotal ) HPAdvancement.prototype.getAdjustedTotal = function(mod) {
    const cls = this.item;
    if ( !isGestaltClass(cls) ) return adjustedTotal.call(this, mod);
    const partnerAdv = gestaltPartnerOf(cls)?.advancement.byType.HitPoints?.[0];
    if ( !partnerAdv ) return adjustedTotal.call(this, mod);
    const die = parseInt(cls.system.hd?.denomination?.slice(1)) || 0;
    const levels = new Set([...Object.keys(this.value), ...Object.keys(partnerAdv.value)].map(Number));
    let best = 0;
    for ( const l of levels ) {
      const a = (l in partnerAdv.value) ? Math.max(partnerAdv.valueForLevel(l) + mod, 1) : 0;
      let own = (l in this.value) ? this.valueForLevel(l) : null;
      if ( (l === 1) && (own !== null) ) own = die;
      const b = own === null ? 0 : Math.max(own + mod, 1);
      best += Math.max(a, b);
    }
    return best - adjustedTotal.call(partnerAdv, mod);
  };

  // Spell slots: one progression, the better of the pair, instead of adding the two styles together.
  const Actor5e = CONFIG.Actor.documentClass;
  const classProgression = Actor5e.computeClassProgression;
  if ( classProgression ) Actor5e.computeClassProgression = function(progression, cls, config={}) {
    const partner = isGestaltClass(cls) ? gestaltPartnerOf(cls) : null;
    if ( !partner?.spellcasting?.type ) return classProgression.call(this, progression, cls, config);
    const blank = () => Object.fromEntries(Object.keys(progression).map(k => [k, 0]));
    const own = blank();
    const theirs = blank();
    classProgression.call(this, own, cls, { ...config, count: 1 });
    classProgression.call(this, theirs, partner, { ...config, count: 1 });
    for ( const k of Object.keys(own) ) {
      if ( typeof own[k] !== "number" ) continue;
      progression[k] = (progression[k] ?? 0) + Math.max(0, own[k] - (theirs[k] ?? 0));
    }
  };

  // Level changes: the gestalt style and gestalt schools advance with the first style.
  const Manager = dnd5e.applications.advancement?.AdvancementManager;
  const original = Manager?.prototype.createLevelChangeSteps;
  if ( !original ) {
    console.warn(`${MODULE_ID} | dnd5e's AdvancementManager was not found: gestalt items won't advance on level up.`);
    return;
  }
  Manager.prototype.createLevelChangeSteps = function(classItem, levelDelta) {
    // Changing a gestalt style's level changes the first style's level instead, which brings both along.
    if ( isGestaltClass(classItem) && (classItem.system.levels > 0) ) classItem = gestaltPartnerOf(classItem) ?? classItem;
    const startLevel = classItem.system.levels;
    const startChar = this.actor.system.details.level ?? 0;
    const addingGestalt = isGestaltClass(classItem) && (startLevel === 0);
    const firstNew = this.steps.length;
    const result = original.call(this, classItem, levelDelta);
    if ( !levelDelta ) return result;

    // A gestalt style being added catches up to the first style's level without raising the character level.
    if ( addingGestalt ) {
      const own = new Set([classItem, classItem.subclass].filter(Boolean));
      this.steps = this.steps.filter((s, i) => (i < firstNew) || !s.flow || own.has(s.flow.item ?? s.flow.advancement?.item));
      for ( const s of this.steps.slice(firstNew) ) s.level = startChar;
      return result;
    }

    // Items that advance alongside this class: its gestalt school, the gestalt style, and that style's schools.
    const extras = [];
    const school = gestaltSchoolOf(classItem);
    if ( school ) extras.push({ item: school, cls: classItem });
    const gClass = !isGestaltClass(classItem) ? this.clone.items.find(i => isGestaltClass(i)) : null;
    const partnerOfG = gClass ? gestaltPartnerOf(gClass) : null;
    const pairs = gClass && (partnerOfG?.id === classItem.id);
    if ( pairs ) {
      extras.push({ item: gClass, cls: gClass });
      if ( gClass.subclass ) extras.push({ item: gClass.subclass, cls: gClass });
      const gSchool = gestaltSchoolOf(gClass);
      if ( gSchool ) extras.push({ item: gSchool, cls: gClass });
    }
    if ( !extras.length ) return result;

    const flowsFor = (level, reverse) => extras.flatMap(({ item, cls }) => {
      const flows = this.constructor.flowsForLevel(item, level);
      return (reverse ? flows.reverse() : flows).map(flow => ({ flow, cls }));
    });
    const sameLevel = (s, classLevel, type) => s.flow && (s.type === type) && (s.class?.level === classLevel)
      && (s.class?.item === classItem);
    const closing = () => {
      const del = this.steps.findIndex(s => s.type === "delete");
      return del >= 0 ? del : Math.max(0, this.steps.length - 1);
    };

    if ( levelDelta > 0 ) {
      for ( let offset = 1; offset <= levelDelta; offset++ ) {
        const classLevel = startLevel + offset;
        const flows = flowsFor(classLevel, false);
        if ( !flows.length ) continue;
        // After the last step at this level or below, so the levels stay in order.
        let idx = -1;
        this.steps.forEach((s, i) => {
          if ( s.flow && (s.type === "forward") && s.class && (s.class.level <= classLevel) ) idx = i;
        });
        idx = idx >= 0 ? idx + 1 : closing();
        this.steps.splice(idx, 0, ...flows.map(({ flow, cls }) => ({
          flow, type: "forward", class: { item: cls, level: classLevel }, level: startChar + offset
        })));
      }
    } else {
      for ( let offset = 0; offset > levelDelta; offset-- ) {
        const classLevel = startLevel + offset;
        const flows = flowsFor(classLevel, true);
        if ( !flows.length ) continue;
        let idx = this.steps.findIndex(s => sameLevel(s, classLevel, "reverse"));
        if ( idx < 0 ) idx = closing();
        this.steps.splice(idx, 0, ...flows.map(({ flow, cls }) => ({
          flow, type: "reverse", class: { item: cls, level: classLevel }, automatic: true, level: startChar + offset
        })));
      }
    }

    // Finish with the gestalt style at the same level, or remove it (and the gestalt schools) with the first style.
    const endLevel = startLevel + levelDelta;
    if ( endLevel <= 0 ) {
      const del = this.steps.findIndex(s => (s.type === "delete") && (s.item === classItem));
      const gone = [school, ...(pairs ? [gClass, gestaltSchoolOf(gClass)] : [])].filter(Boolean);
      if ( del >= 0 ) this.steps.splice(del + 1, 0, ...gone.map(item => ({ type: "delete", item, automatic: true })));
    } else if ( pairs ) {
      this.steps.splice(Math.max(0, this.steps.length - 1), 0, {
        type: "forward", automatic: true, class: { item: gClass, level: endLevel }, level: startChar + levelDelta
      });
    }
    return result;
  };
}

/* -------------------------------------------- */

/** Compendiums that hold each kind of dropped option. */
export const PACKS = {
  house: [["wnw-houses", "WNW.Pack.Houses"]],
  wand: [["wnw-equipment", "WNW.Pack.Equipment"]],
  style: [["wnw-classes", "WNW.Pack.Classes"]],
  extras: [["wnw-spells", "WNW.Pack.Spells"], ["wnw-potions", "WNW.Pack.Potions"], ["wnw-feats", "WNW.Pack.WnwFeats"]]
};

/** The optional Witches & Snitches supplement's compendiums. */
export const WS_PACKS = ["ws-houses", "ws-classes", "ws-backgrounds", "ws-feats", "ws-spells"];

/**
 * Show or hide the Witches & Snitches compendiums for players. Game Masters always see them.
 * @param {boolean} enabled
 */
async function applyWitchesSnitches(enabled) {
  if ( !game.user.isGM ) return;
  const level = enabled ? "OBSERVER" : "NONE";
  for ( const name of WS_PACKS ) {
    const pack = game.packs.get(`${MODULE_ID}.${name}`);
    if ( !pack ) continue;
    const ownership = { PLAYER: level, TRUSTED: level, ASSISTANT: enabled ? "OWNER" : "NONE" };
    if ( Object.entries(ownership).every(([k, v]) => pack.ownership?.[k] === v) ) continue;
    await pack.configure({ ownership });
  }
}

/* -------------------------------------------- */

/**
 * The actor's house. Read from a house item (a species dragged onto the sheet); older characters that picked
 * a house from the old dropdown still work through the flag.
 * @param {Actor} actor
 * @returns {object}
 */
export function getHouse(actor) {
  const item = actor.items?.find(i => (i.type === "race") && (kindOf(i) === "house")) ?? null;
  if ( item ) {
    const f = item.flags[MODULE_ID];
    const fallback = D.HOUSES[f.house] ?? D.NO_HOUSE;
    return {
      key: f.house ?? "", label: item.name, school: f.school ?? "", item,
      colors: f.colors ?? fallback.colors, ink: f.ink ?? fallback.ink, text: f.text ?? fallback.text,
      motto: f.motto ?? "", traits: f.traits ?? [], book: f.book ?? "wnw"
    };
  }
  const key = actor.flags?.[MODULE_ID]?.house;
  if ( key in D.HOUSES ) return { key, ...D.HOUSES[key], item: null, legacy: true };
  return { key: "", ...D.NO_HOUSE, item: null };
}

/* -------------------------------------------- */

/**
 * Luminance of a hex colour, 0 (black) to 255 (white).
 * @param {string} hex
 * @returns {number}
 */
function luminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if ( !m ) return 0;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255)) + (0.7152 * ((n >> 8) & 255)) + (0.0722 * (n & 255));
}

/**
 * Full colours for a theme made from just two: header text that reads on the main colour, and an accent
 * that reads on light parchment.
 * @param {string} primary
 * @param {string} secondary
 * @returns {{colors: string[], ink: string, text: string}}
 */
function themeColours(primary, secondary) {
  const ink = luminance(primary) > 150 ? "#1f1b14" : "#fff6dc";
  const darker = luminance(primary) <= luminance(secondary) ? primary : secondary;
  const text = luminance(darker) > 150 ? "#3b2a1a" : darker;
  return { colors: [primary, secondary], ink, text };
}

/** The saved theme choices on an actor, with defaults filled in. */
export function getThemeSettings(actor) {
  const t = actor?.flags?.[MODULE_ID]?.theme ?? {};
  return {
    palette: t.palette ?? "", primary: t.primary ?? "#3b2a1a", secondary: t.secondary ?? "#c9a45c",
    scheme: t.scheme ?? "", paper: t.paper ?? "parchment", font: t.font ?? "fell"
  };
}

/**
 * The look of a character's sheet: the house colours unless the player picked other colours, plus their
 * light or dark mode, page, and font choices.
 * @param {Actor} actor
 * @param {object} [settings]  Unsaved choices to preview instead of the saved ones.
 * @returns {object}
 */
export function getTheme(actor, settings) {
  const house = getHouse(actor);
  const t = settings ?? getThemeSettings(actor);
  let colours = { colors: house.colors, ink: house.ink, text: house.text };
  let key = house.key;
  if ( t.palette === "custom" ) {
    colours = themeColours(t.primary, t.secondary);
    key = "";
  } else if ( t.palette in D.HOUSES ) {
    const h = D.HOUSES[t.palette];
    colours = { colors: h.colors, ink: h.ink, text: h.text };
    key = t.palette;
  } else if ( t.palette in D.THEMES ) {
    colours = themeColours(...D.THEMES[t.palette].colors);
    key = "";
  }
  return { ...colours, key, glow: lighterColour(colours.colors[0], colours.colors[1]), house,
    scheme: t.scheme, paper: t.paper, font: t.font };
}

/**
 * Put a theme's colours and choices on a sheet element.
 * @param {HTMLElement} el
 * @param {object} theme  From getTheme.
 */
export function applyTheme(el, theme) {
  el.style.setProperty("--wnw-house-primary", theme.colors[0]);
  el.style.setProperty("--wnw-house-secondary", theme.colors[1]);
  el.style.setProperty("--wnw-house-ink", theme.ink);
  el.style.setProperty("--wnw-house-text", theme.text);
  el.style.setProperty("--wnw-house-glow", theme.glow);
  for ( const cls of [...el.classList] ) if ( cls.startsWith("wnw-house-") ) el.classList.remove(cls);
  if ( theme.key ) el.classList.add(`wnw-house-${theme.key}`);
  el.dataset.wnwPaper = theme.paper || "parchment";
  el.dataset.wnwFont = theme.font || "fell";
  applySheetScheme(el, theme.scheme);
}

/* -------------------------------------------- */

/**
 * The actor's wand item: the equipped one if there are several.
 * @param {Actor} actor
 * @returns {Item|null}
 */
export function getWand(actor) {
  const wands = actor.items?.filter(i => kindOf(i) === "wand") ?? [];
  return wands.find(w => w.system.equipped) ?? wands[0] ?? null;
}

/* -------------------------------------------- */

/**
 * Work out a character's casting style, its level in that style, and the class item behind it.
 * A class item from the compendiums is recognised by its flag; other class items named or identified as
 * Willpower, Technique, Intellect, or Vigor also count.
 * @param {Actor} actor
 * @returns {{ key: string|null, level: number, classItem: Item|null }}
 */
export function detectCastingStyle(actor, { gestalt=false }={}) {
  // The first style comes before a gestalt one; asked for the gestalt style, only that one counts.
  const classes = Object.values(actor.classes ?? {})
    .filter(c => !gestalt || isGestaltClass(c))
    .sort((a, b) => Number(isGestaltClass(a)) - Number(isGestaltClass(b)));
  const names = [...Object.keys(D.CASTING_STYLES), "vigor"];
  const match = cls => {
    const flag = cls.flags?.[MODULE_ID];
    if ( flag?.kind === "castingStyle" ) return flag.style;
    const id = (cls.identifier ?? cls.system?.identifier ?? "").toLowerCase();
    return names.find(k => (id === k) || cls.name.toLowerCase().includes(k)) ?? null;
  };
  let key = null;
  let classItem = null;
  for ( const cls of classes ) {
    const k = match(cls);
    if ( k ) { key = k; classItem = cls; break; }
  }
  if ( gestalt ) return { key, level: classItem ? Math.clamp(classItem.system.levels ?? 1, 1, 20) : 0, classItem };
  // Characters made before casting styles were items may still have the old manual choice.
  if ( !key ) {
    const flag = actor.flags?.[MODULE_ID]?.castingStyle;
    if ( flag in D.CASTING_STYLES ) key = flag;
  }
  const level = Math.clamp(classItem?.system.levels ?? actor.system.details?.level ?? 1, 1, 20);
  return { key, level, classItem };
}

/* -------------------------------------------- */

/**
 * A scale value from the casting style's class item, if it has one.
 * @param {Actor} actor
 * @param {Item|null} classItem
 * @param {string} id
 * @returns {number|null}
 */
function scaleValue(actor, classItem, id) {
  if ( !classItem ) return null;
  const ident = classItem.identifier ?? classItem.system?.identifier;
  const v = actor.system.scale?.[ident]?.[id]?.value;
  return Number.isFinite(Number(v)) && (v !== null) && (v !== undefined) ? Number(v) : null;
}

/* -------------------------------------------- */

/**
 * The rules table for a style key, when the class item comes from the Wands & Wizards book (or there is none).
 * @param {string|null} key
 * @param {Item|null} classItem
 */
function bookStyle(key, classItem) {
  if ( classItem?.flags?.[MODULE_ID]?.book === "ws" ) return null;
  return D.CASTING_STYLES[key] ?? null;
}

/* -------------------------------------------- */

/**
 * Maximum sorcery points for an actor: the class item's Sorcery Points scale, else the rules table,
 * plus any manual bonus.
 * @param {Actor} actor
 * @returns {number}
 */
export function sorceryMax(actor) {
  const { key, level, classItem } = detectCastingStyle(actor);
  const bonus = Number(actor.getFlag(MODULE_ID, "sorcery.bonus")) || 0;
  let base = scaleValue(actor, classItem, "sorcery-points");
  if ( base === null ) base = bookStyle(key, classItem)?.sorceryPoints[level - 1] ?? 0;
  if ( !key && !classItem ) return 0;
  // Gestalt: sorcery points come from whichever style gives more, not both.
  const g = detectCastingStyle(actor, { gestalt: true });
  if ( g.classItem ) {
    const other = scaleValue(actor, g.classItem, "sorcery-points") ?? bookStyle(g.key, g.classItem)?.sorceryPoints[g.level - 1] ?? 0;
    base = Math.max(base, other);
  }
  return Math.max(0, base + bonus);
}

/* -------------------------------------------- */

/**
 * Feature names by level, read from a class item's advancement.
 * @param {Item} item
 * @returns {Record<number, string>}
 */
function featuresFromItem(item) {
  const out = {};
  for ( const [lvl, advs] of Object.entries(item.advancement?.byLevel ?? {}) ) {
    if ( Number(lvl) < 1 ) continue;
    const names = [];
    for ( const a of advs ) {
      switch ( a.type ) {
        case "ItemGrant":
          for ( const i of a.configuration.items ?? [] ) {
            const name = fromUuidSync(i.uuid)?.name;
            if ( name ) names.push(i.optional ? `${name}*` : name);
          }
          break;
        case "AbilityScoreImprovement": names.push(game.i18n.localize("WNW.Style.ASI")); break;
        case "Subclass": names.push(game.i18n.localize("WNW.School.Label")); break;
        case "ItemChoice": names.push(a.title); break;
      }
    }
    if ( names.length ) out[lvl] = names.join(", ");
  }
  return out;
}

/* -------------------------------------------- */

/**
 * Saving throws a class item grants at 1st level.
 * @param {Item} item
 * @returns {string[]}
 */
function savesFromItem(item) {
  const saves = [];
  for ( const a of item.advancement?.byType?.Trait ?? [] ) {
    for ( const g of a.configuration.grants ?? [] ) if ( g.startsWith("saves:") ) saves.push(g.slice(6));
  }
  return saves;
}

/* -------------------------------------------- */

/**
 * Sorcery points per level from the class item's scale advancement.
 * @param {Item} item
 * @returns {number[]|null}
 */
function spFromItem(item) {
  const adv = (item.advancement?.byType?.ScaleValue ?? []).find(a => a.identifier === "sorcery-points");
  if ( !adv ) return null;
  return Array.fromRange(20, 1).map(l => Number(adv.valueForLevel(l)?.value) || 0);
}

/* -------------------------------------------- */

/**
 * First sentence or two of an item's description, as plain text.
 * @param {Item} item
 * @returns {string}
 */
function blurbOf(item) {
  const div = document.createElement("div");
  div.innerHTML = item?.system?.description?.value ?? "";
  const text = div.textContent.replace(/\s+/g, " ").trim();
  const cut = text.match(/^.{20,220}?[.!?](\s|$)/);
  return cut ? cut[0].trim() : text.slice(0, 200);
}

/* -------------------------------------------- */

/**
 * Corruption tier for a number of corruption points.
 * @param {number} points
 * @returns {{ tier: object, index: number }}
 */
export function corruptionTier(points) {
  let index = 0;
  D.CORRUPTION_TIERS.forEach((t, i) => { if ( points >= t.min ) index = i; });
  return { tier: D.CORRUPTION_TIERS[index], index };
}

/* -------------------------------------------- */

/**
 * The names of the three marks beside each spell in the Spell Book, from the world setting.
 * @returns {string[]}
 */
function spellMarkLabels() {
  const raw = String(game.settings.get(MODULE_ID, "spellMarks") ?? "");
  const parts = raw.split(",").map(s => s.trim()).filter(Boolean);
  const defaults = game.i18n.localize("WNW.Book.MarksDefault").split(",").map(s => s.trim());
  return [0, 1, 2].map(i => parts[i] ?? defaults[i] ?? `${i + 1}`);
}

/* -------------------------------------------- */

function woodForRoll(total) {
  return D.WAND_WOODS.find(([max]) => total <= max)?.[1] ?? D.WAND_WOODS.at(-1)[1];
}

/* -------------------------------------------- */
/*  Sheet                                       */
/* -------------------------------------------- */

/**
 * Build the Wands & Wizards character sheet as a subclass of the dnd5e character sheet.
 * @param {typeof dnd5e.applications.actor.CharacterActorSheet} Base
 */
function defineSheet(Base) {
  /** Re-themed labels and icons for the inherited tabs. */
  const TAB_META = {
    details: { label: "WNW.Tab.Studies", icon: "fas fa-graduation-cap" },
    inventory: { label: "WNW.Tab.Trunk", icon: "fas fa-suitcase" },
    features: { label: "WNW.Tab.Talents", icon: "fas fa-scroll" },
    spells: { label: "WNW.Tab.Spellbook", icon: "fas fa-book-open" },
    effects: { label: "WNW.Tab.Enchantments", icon: "fas fa-wand-magic-sparkles" },
    biography: { label: "WNW.Tab.Chronicle", icon: "fas fa-feather-pointed" }
  };

  return class WandsWizardsCharacterSheet extends Base {

    /** @override */
    static DEFAULT_OPTIONS = {
      classes: ["wands-wizards"],
      position: { width: 760, height: 820 },
      actions: {
        wnwRollWood: WandsWizardsCharacterSheet.#rollWood,
        wnwRollEffect: WandsWizardsCharacterSheet.#rollEffect,
        wnwCorruptionSave: WandsWizardsCharacterSheet.#corruptionSave,
        wnwAdjust: WandsWizardsCharacterSheet.#adjust,
        wnwRestoreSorcery: WandsWizardsCharacterSheet.#restoreSorcery,
        wnwOpenPack: WandsWizardsCharacterSheet.#openPack,
        wnwOpenItem: WandsWizardsCharacterSheet.#openItem,
        wnwCreateWand: WandsWizardsCharacterSheet.#createWand,
        wnwSpellMark: WandsWizardsCharacterSheet.#spellMark,
        wnwSpellOpen: WandsWizardsCharacterSheet.#spellOpen,
        wnwSpellLearn: WandsWizardsCharacterSheet.#spellLearn,
        wnwCastingRoll: WandsWizardsCharacterSheet.#castingRoll,
        wnwTrackerAdd: WandsWizardsCharacterSheet.#trackerAdd,
        wnwTrackerDelete: WandsWizardsCharacterSheet.#trackerDelete,
        wnwPetOpen: WandsWizardsCharacterSheet.#petOpen,
        wnwPetUnlink: WandsWizardsCharacterSheet.#petUnlink,
        wnwTheme: WandsWizardsCharacterSheet.#editTheme
      }
    };

    /* -------------------------------------------- */

    /** @override */
    static PARTS = (() => {
      const parts = {};
      for ( const [id, part] of Object.entries(foundry.utils.deepClone(Base.PARTS)) ) {
        if ( id === "header" ) {
          parts.header = { ...part, template: `${TEMPLATES}/header.hbs` };
          continue;
        }
        // The Wizard tab goes in front of the system's first tab.
        if ( id === "details" ) {
          parts.wizard = {
            container: { classes: ["tab-body"], id: "tabs" },
            template: `${TEMPLATES}/tab-wizard.hbs`,
            scrollable: [""]
          };
          parts.favorites = {
            container: { classes: ["tab-body"], id: "tabs" },
            template: `${TEMPLATES}/tab-favorites.hbs`,
            scrollable: [""]
          };
        }
        parts[id] = part;
        // The Spell Book (every spell by discipline) sits right after the system's spells tab.
        if ( id === "spells" ) parts.spellbook = {
          container: { classes: ["tab-body"], id: "tabs" },
          template: `${TEMPLATES}/tab-spellbook.hbs`,
          scrollable: [""]
        };
      }
      return parts;
    })();

    /* -------------------------------------------- */

    /** @override */
    static TABS = [
      { tab: "wizard", label: "WNW.Tab.Wizard", icon: "fas fa-hat-wizard" },
      { tab: "favorites", label: "WNW.Tab.Favorites", icon: "fas fa-bookmark" },
      ...Base.TABS.map(t => {
        const meta = TAB_META[t.tab];
        if ( !meta ) return { ...t };
        const { svg, ...rest } = t;
        return { ...rest, ...meta };
      }).flatMap(t => t.tab === "spells"
        ? [t, { tab: "spellbook", label: "WNW.Tab.SpellBook", icon: "fas fa-book-bookmark" }] : [t])
    ];

    /* -------------------------------------------- */

    /** @override */
    tabGroups = { primary: "wizard" };

    /* -------------------------------------------- */
    /*  Rendering                                   */
    /* -------------------------------------------- */

    /** @inheritDoc */
    async _prepareContext(options) {
      const context = await super._prepareContext(options);
      context.wnw = this._prepareWizardContext();
      return context;
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    _prepareSkillsTools(context, property) {
      const entries = super._prepareSkillsTools(context, property);
      if ( (property !== "skills") || !game.settings.get(MODULE_ID, "hideDeprecatedSkills") ) return entries;
      return entries.filter(e => !D.DEPRECATED_SKILLS.includes(e.key));
    }

    /* -------------------------------------------- */

    /**
     * Buttons that open the compendiums holding one kind of option.
     * @param {string} kind
     * @returns {object[]}
     */
    _packButtons(kind) {
      return PACKS[kind].map(([pack, label]) => ({ pack, label: game.i18n.localize(label) }))
        .filter(p => !globalThis.game?.packs || game.packs.get(`${MODULE_ID}.${p.pack}`));
    }

    /* -------------------------------------------- */

    /**
     * Prepare everything the Wands & Wizards parts of the sheet display.
     * @returns {object}
     * @protected
     */
    _prepareWizardContext() {
      const actor = this.actor;
      const flags = actor.flags[MODULE_ID] ?? {};
      const canEdit = this.isEditable;

      // House
      const houseData = getHouse(actor);
      const house = {
        ...houseData,
        itemId: houseData.item?.id ?? null,
        img: houseData.item?.img ?? null,
        initial: houseData.key || houseData.item ? houseData.label[0] : "?",
        traits: (houseData.traits ?? []).map(([name, text]) => ({ name, text })),
        packs: this._packButtons("house")
      };

      // Casting style
      const { key: styleKey, level, classItem } = detectCastingStyle(actor);
      const book = bookStyle(styleKey, classItem);
      const gStyle = detectCastingStyle(actor, { gestalt: true });
      const gClass = gStyle.classItem;
      // With a gestalt style, each style counts the spells learned through it.
      const allSpells = actor.itemTypes.spell ?? [];
      const ofGestalt = sp => !!gClass && (sp.system.sourceClass === gClass.identifier);
      const spells = allSpells.filter(sp => !ofGestalt(sp));
      let style = null;
      if ( book || classItem ) {
        const saves = classItem ? savesFromItem(classItem) : [];
        const ability = classItem?.system.spellcasting?.ability || book?.ability;
        const hd = classItem?.system.hd?.denomination ?? book?.hitDie ?? "";
        const spTable = (classItem && spFromItem(classItem)) ?? book?.sorceryPoints ?? Array(20).fill(0);
        const features = book?.features ?? (classItem ? featuresFromItem(classItem) : {});
        const scaled = id => scaleValue(actor, classItem, id);
        const cantripsKnown = scaled("cantrips-known") ?? book?.cantrips[level - 1] ?? null;
        const spellsKnown = scaled("spells-known") ?? book?.spells[level - 1] ?? null;
        style = {
          key: styleKey, level,
          label: classItem?.name ?? book.label,
          itemId: classItem?.id ?? null,
          img: classItem?.img ?? null,
          blurb: book?.blurb ?? blurbOf(classItem),
          hitDie: String(hd).startsWith("d") ? hd : `d${hd}`,
          abilityLabel: abilityLabel(ability),
          abilityAbbr: CONFIG.DND5E.abilities[ability]?.abbreviation?.toUpperCase?.() ?? String(ability ?? "").toUpperCase(),
          savesLabel: (saves.length ? saves : (book?.saves ?? [])).map(abilityLabel).join(" & "),
          metamagicCount: Math.max(scaled("metamagic") ?? book?.metamagic[level - 1] ?? 0,
            gClass ? (scaleValue(actor, gClass, "metamagic") ?? bookStyle(gStyle.key, gClass)?.metamagic[gStyle.level - 1] ?? 0) : 0),
          showKnown: cantripsKnown !== null,
          cantripsKnown, spellsKnown,
          cantripsOnSheet: spells.filter(s => s.system.level === 0).length,
          spellsOnSheet: spells.filter(s => s.system.level > 0).length,
          progression: Array.fromRange(20, 1).map(lvl => ({
            level: lvl,
            reached: lvl <= level,
            current: lvl === level,
            feature: features[lvl] ?? "",
            sp: spTable[lvl - 1] ?? 0
          })),
          nextFeature: Object.entries(features)
            .map(([l, f]) => ({ level: Number(l), feature: f }))
            .find(f => f.level > level) ?? null
        };
      }

      // School of magic (the casting style's subclass)
      const subclass = classItem?.subclass ?? null;
      const schoolKey = subclass?.flags?.[MODULE_ID]?.school ?? "";
      const schoolBook = (subclass?.flags?.[MODULE_ID]?.book !== "ws") ? D.SCHOOLS[schoolKey] : null;
      const school = subclass ? {
        key: schoolKey, label: subclass.name, itemId: subclass.id, img: subclass.img,
        blurb: schoolBook?.blurb ?? blurbOf(subclass)
      } : null;

      // Gestalt: a second school of magic on the same casting style
      const gestaltItem = gestaltSchoolOf(classItem);
      const gestaltKey = gestaltItem?.flags?.[MODULE_ID]?.school ?? "";
      const gestaltBook = (gestaltItem?.flags?.[MODULE_ID]?.book !== "ws") ? D.SCHOOLS[gestaltKey] : null;
      const gestalt = {
        allowed: gestaltAllowed(),
        school: gestaltItem ? {
          key: gestaltKey, label: gestaltItem.name, itemId: gestaltItem.id, img: gestaltItem.img,
          blurb: gestaltBook?.blurb ?? blurbOf(gestaltItem)
        } : null,
        canAdd: gestaltAllowed() && canEdit && !!subclass && !gestaltItem,
        canAddStyle: gestaltAllowed() && canEdit && !!classItem && !gClass,
        packs: this._packButtons("style"),
        style: null
      };
      gestalt.canAddAny = gestalt.canAdd || gestalt.canAddStyle;
      if ( gClass ) {
        const gBook = bookStyle(gStyle.key, gClass);
        const ability = gClass.system.spellcasting?.ability || gBook?.ability;
        const hd = gClass.system.hd?.denomination ?? gBook?.hitDie ?? "";
        const cantripsKnown = scaleValue(actor, gClass, "cantrips-known") ?? gBook?.cantrips[gStyle.level - 1] ?? null;
        const spellsKnown = scaleValue(actor, gClass, "spells-known") ?? gBook?.spells[gStyle.level - 1] ?? null;
        const gSpells = allSpells.filter(ofGestalt);
        const schoolInfo = item => {
          if ( !item ) return null;
          const k = item.flags?.[MODULE_ID]?.school ?? "";
          const b = (item.flags?.[MODULE_ID]?.book !== "ws") ? D.SCHOOLS[k] : null;
          return { label: item.name, itemId: item.id, blurb: b?.blurb ?? blurbOf(item) };
        };
        // The save and skill the gestalt style chose, read from its gestalt trait steps.
        const chosen = [];
        for ( const adv of gClass.advancement?.byType?.Trait ?? [] ) {
          if ( !adv.flags?.[MODULE_ID]?.gestaltTrait ) continue;
          for ( const key of adv.value?.chosen ?? [] ) {
            const [kind, id] = key.split(":");
            if ( kind === "saves" ) chosen.push(`${abilityLabel(id)} ${game.i18n.localize("WNW.Gestalt.Save")}`);
            else if ( kind === "skills" ) chosen.push(game.i18n.localize(CONFIG.DND5E.skills[id]?.label ?? id));
          }
        }
        gestalt.style = {
          key: gStyle.key, label: gClass.name, itemId: gClass.id,
          blurb: gBook?.blurb ?? blurbOf(gClass),
          hitDie: String(hd).startsWith("d") ? hd : `d${hd}`,
          abilityLabel: abilityLabel(ability),
          abilityAbbr: CONFIG.DND5E.abilities[ability]?.abbreviation?.toUpperCase?.() ?? String(ability ?? "").toUpperCase(),
          showKnown: cantripsKnown !== null, cantripsKnown, spellsKnown,
          cantripsOnSheet: gSpells.filter(sp => sp.system.level === 0).length,
          spellsOnSheet: gSpells.filter(sp => sp.system.level > 0).length,
          school: schoolInfo(gClass.subclass),
          school2: schoolInfo(gestaltSchoolOf(gClass)),
          chosen: chosen.join(", ")
        };
      }

      // Sorcery points
      const spMax = sorceryMax(actor);
      const spValue = Math.clamp(Number(flags.sorcery?.value ?? spMax) || 0, 0, spMax);
      const sorcery = {
        value: spValue, max: spMax, bonus: Number(flags.sorcery?.bonus) || 0,
        pct: spMax ? Math.round((spValue / spMax) * 100) : 0,
        unlocked: spMax > 0
      };

      // Wand
      const wandItem = getWand(actor);
      const legacyWand = flags.wand ?? {};
      const wand = foundry.utils.mergeObject({ wood: "", core: "", coreOther: "", length: null, flexibility: "", state: "", trait: "" },
        (wandItem ? wandItem.flags[MODULE_ID]?.wand : legacyWand) ?? {}, { inplace: false });
      const coreData = D.WAND_CORES[wand.core];
      const coreLabel = wand.core === "other" ? (wand.coreOther || coreData.label) : coreData?.label;
      Object.assign(wand, {
        itemId: wandItem?.id ?? null,
        name: wandItem?.name ?? "",
        img: wandItem?.img ?? null,
        equipped: !!wandItem?.system.equipped,
        canEdit: canEdit && !!wandItem,
        hasLegacy: !wandItem && Object.values(legacyWand).some(v => v),
        coreLore: coreData?.lore ?? "",
        summary: [
          wand.length ? `${wand.length}″` : null, wand.wood || null, coreLabel || null,
          wand.flexibility ? wand.flexibility.toLowerCase() : null
        ].filter(Boolean).join(", "),
        woodOptions: D.WAND_WOODS.map(([, w]) => ({ value: w, label: w })),
        coreOptions: Object.entries(D.WAND_CORES).map(([value, c]) => ({ value, label: c.label })),
        flexOptions: D.WAND_FLEXIBILITY.map(f => ({ value: f, label: f })),
        stateOptions: Object.entries(D.WAND_STATES).filter(([k]) => k !== "dormant").map(([value, st]) => ({ value, label: st.label })),
        traitOptions: Object.entries(D.WAND_TRAITS).map(([value, t]) => ({ value, label: t.label })),
        stateHint: D.WAND_STATES[wand.state || "dormant"]?.hint ?? "",
        bond: (() => {
          const state = wand.state || "dormant";
          const trait = D.WAND_TRAITS[wand.trait];
          if ( (state === "dormant") || !trait ) return null;
          return { state: D.WAND_STATES[state].label, trait: trait.label, text: trait[state] };
        })(),
        packs: this._packButtons("wand")
      });

      // Corruption
      const points = Math.max(0, Number(flags.corruption?.points) || 0);
      const { tier, index: tierIndex } = corruptionTier(points);
      const slot = (id, severity, minTier, table, order) => {
        const key = flags.corruption?.[id] ?? "";
        return {
          id, severity, active: tierIndex >= minTier, key,
          die: severity === "mild" ? "d6" : "d8",
          effect: table[key] ?? null,
          options: order.map((value, i) => ({ value, label: `${i + 1}. ${table[value].label}` }))
        };
      };
      const corruption = {
        points, tier, tierIndex,
        tiers: D.CORRUPTION_TIERS.map((t, i) => ({
          ...t, reached: i <= tierIndex, current: i === tierIndex,
          range: D.CORRUPTION_TIERS[i + 1] ? `${t.min}–${D.CORRUPTION_TIERS[i + 1].min - 1}` : `${t.min}+`
        })),
        alignment: D.CORRUPTION_TIERS.slice(0, tierIndex + 1).reverse().find(t => t.alignment)?.alignment ?? null,
        boons: D.CORRUPTION_TIERS.slice(0, tierIndex + 1).filter(t => t.boon).map(t => D.CORRUPTION_BOONS[t.boon]),
        slots: [
          slot("mild", "mild", 2, D.MILD_EFFECTS, D.MILD_ORDER),
          slot("severe1", "severe", 3, D.SEVERE_EFFECTS, D.SEVERE_ORDER),
          slot("severe2", "severe", 4, D.SEVERE_EFFECTS, D.SEVERE_ORDER)
        ].filter(s => s.active),
        restricted: D.RESTRICTED_SPELLS.map(s => ({ ...s, unlocked: points >= s.points }))
      };

      // Magical creature: a companion, familiar, or pet, optionally linked to its own actor.
      const pet = foundry.utils.mergeObject({ name: "", kind: "", breed: "", size: "", uuid: "" }, flags.pet ?? {},
        { inplace: false });
      // Characters made before 0.4 picked a species here (owl, cat, toad); show it as the breed instead.
      if ( pet.kind in D.PET_KINDS ) {
        if ( !pet.breed && (pet.kind !== "other") ) pet.breed = D.PET_KINDS[pet.kind];
        pet.kind = "pet";
      }
      pet.options = Object.entries(D.PET_ROLES).map(([value, label]) => ({ value, label: game.i18n.localize(label) }));
      pet.sizeOptions = Object.entries(CONFIG.DND5E.actorSizes ?? {})
        .map(([value, s]) => ({ value, label: game.i18n.localize(s.label ?? s) }));
      const linked = pet.uuid ? fromUuidSync(pet.uuid) : null;
      if ( linked?.system ) {
        const sys = linked.system;
        const mv = sys.attributes?.movement ?? {};
        const units = mv.units ?? "ft";
        pet.linked = {
          name: linked.name, img: linked.img, canEdit: linked.isOwner,
          ac: sys.attributes?.ac?.value ?? null,
          hp: sys.attributes?.hp?.value ?? 0, hpMax: sys.attributes?.hp?.max ?? 0,
          cr: (sys.details?.cr ?? null) === null ? null : (dnd5e.utils?.formatCR?.(sys.details.cr) ?? sys.details.cr),
          init: (n => n >= 0 ? `+${n}` : `${n}`)(Number(sys.attributes?.init?.total ?? sys.abilities?.dex?.mod ?? 0) || 0),
          speeds: ["walk", "swim", "fly", "climb", "burrow"].filter(k => mv[k])
            .map(k => `${game.i18n.localize(CONFIG.DND5E.movementTypes?.[k]?.label ?? CONFIG.DND5E.movementTypes?.[k] ?? k)} ${mv[k]} ${units}`)
            .join(", "),
          abilities: Object.entries(sys.abilities ?? {}).map(([k, a]) => ({
            label: CONFIG.DND5E.abilities[k]?.abbreviation?.toUpperCase?.() ?? k.toUpperCase(),
            value: a.value, mod: a.mod >= 0 ? `+${a.mod}` : `${a.mod}`
          }))
        };
        if ( !pet.name ) pet.name = linked.name;
      }
      pet.missing = !!pet.uuid && !linked;

      // Blood status
      const blood = {
        value: flags.bloodStatus ?? "",
        options: Object.entries(D.BLOOD_STATUS).map(([value, label]) => ({ value, label: game.i18n.localize(label) }))
      };

      // Casting by discipline: a wand bonus plus an ability modifier.
      const casting = D.DISCIPLINE_CASTING.map(({ key, ability }) => {
        const bonus = Number(flags.casting?.[key]) || 0;
        const mod = actor.system.abilities?.[ability]?.mod ?? 0;
        const total = bonus + mod;
        return {
          key, ability, bonus, mod: mod >= 0 ? `+${mod}` : `${mod}`,
          total: total >= 0 ? `+${total}` : `${total}`,
          label: game.i18n.localize(CONFIG.DND5E.spellSchools[key]?.label ?? key),
          icon: CONFIG.DND5E.spellSchools[key]?.icon ?? null,
          abilityAbbr: CONFIG.DND5E.abilities[ability]?.abbreviation?.toUpperCase?.() ?? ability.toUpperCase()
        };
      });

      // Custom trackers, refilled on a short or long rest if set to.
      const recoveryOptions = [
        { value: "", label: game.i18n.localize("WNW.Tracker.NoRecovery") },
        { value: "sr", label: game.i18n.localize("WNW.Tracker.Short") },
        { value: "lr", label: game.i18n.localize("WNW.Tracker.Long") }
      ];
      const trackers = Object.entries(flags.trackers ?? {}).filter(([, t]) => t)
        .map(([id, t]) => ({ id, name: t.name ?? "", value: Number(t.value) || 0, max: Number(t.max) || 0,
          recovery: t.recovery ?? "", recoveryOptions }))
        .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));

      return {
        moduleId: MODULE_ID, flagPath: `flags.${MODULE_ID}`, canEdit,
        house, style, school, gestalt, sorcery, wand, corruption, pet, blood, casting, trackers,
        stylePacks: this._packButtons("style"),
        extraPacks: this._packButtons("extras"),
        classLabel: classItem ? `${classItem.name} ${level}` : null
      };
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      if ( partId === "spellbook" ) context.book = await this._prepareSpellBook();
      return context;
    }

    /* -------------------------------------------- */

    /**
     * Every spell in the Wands & Wizards spell compendium, by discipline and level, with what the character
     * knows and the three marks the player can tick beside each one.
     * @returns {Promise<object>}
     * @protected
     */
    async _prepareSpellBook() {
      const actor = this.actor;
      const marks = actor.getFlag(MODULE_ID, "spellbook") ?? {};
      const labels = spellMarkLabels();
      const groups = new Map();
      const group = (school, list) => {
        const key = list ? `list:${list}` : (D.BOOK_ORDER.includes(school) ? school : "other");
        if ( !groups.has(key) ) {
          const cfg = list ? null : CONFIG.DND5E.spellSchools[key];
          groups.set(key, { key, label: list ?? (cfg ? game.i18n.localize(cfg.label) : game.i18n.localize("WNW.Book.Other")),
            icon: cfg?.icon ?? null, ws: !!list, levels: new Map(), total: 0 });
        }
        return groups.get(key);
      };
      // Only the spells dragged onto the character, by discipline (or Witches & Snitches list) and level.
      for ( const item of actor.itemTypes.spell ?? [] ) {
        const f = item.flags?.[MODULE_ID] ?? {};
        // Marks are keyed by the compendium entry the spell came from, so they survive re-adding it.
        const sourceId = (item._stats?.compendiumSource ?? item.flags?.core?.sourceId ?? "").split(".").pop();
        const key = (sourceId && (marks[sourceId] !== undefined)) ? sourceId : (marks[`item-${item.id}`] !== undefined
          ? `item-${item.id}` : (sourceId || `item-${item.id}`));
        const m = marks[key] ?? [];
        const props = item.system.properties ?? new Set();
        const entry = {
          key, name: item.name, uuid: item.uuid, itemId: item.id, search: item.name.toLowerCase(),
          ritual: props.has?.("ritual") ?? false, schoolOnly: !!f.schoolOfMagic, dark: !!f.dark, unforgivable: !!f.unforgivable,
          marked: labels.some((_, i) => m[i]),
          marks: labels.map((label, i) => ({ index: i, n: i + 1, on: !!m[i], label }))
        };
        const lists = f.book === "ws" ? (f.spellLists?.length ? f.spellLists : [game.i18n.localize("WNW.Book.WsOther")]) : [null];
        const level = Number(item.system.level) || 0;
        for ( const list of lists ) {
          const g = group(item.system.school, list);
          if ( !g.levels.has(level) ) g.levels.set(level, []);
          g.levels.get(level).push(entry);
          g.total += 1;
        }
      }
      // Spells ticked in the book but no longer on the character: kept, shown in their own group with an add button.
      const usedKeys = new Set();
      for ( const g of groups.values() ) for ( const list of g.levels.values() ) for ( const e of list ) usedKeys.add(e.key);
      const orphanIds = Object.entries(marks)
        .filter(([key, m]) => !usedKeys.has(key) && !key.startsWith("item-") && Array.isArray(m) && m.some(Boolean))
        .map(([key]) => key);
      if ( orphanIds.length ) {
        const fields = ["system.level", "system.properties", `flags.${MODULE_ID}`];
        const packs = ["wnw-spells", "wnw-homebrew", "ws-spells"].map(id => game.packs.get(`${MODULE_ID}.${id}`)).filter(Boolean);
        for ( const pack of packs ) {
          const index = await pack.getIndex({ fields });
          for ( const id of orphanIds ) {
            const e = index.get(id);
            if ( !e || usedKeys.has(id) ) continue;
            usedKeys.add(id);
            const f = e.flags?.[MODULE_ID] ?? {};
            const m = marks[id];
            const props = new Set(e.system?.properties ?? []);
            const level = Number(e.system?.level) || 0;
            const g = groups.get("marked") ?? groups.set("marked", { key: "marked", label: game.i18n.localize("WNW.Book.MarkedOff"),
              icon: null, ws: false, offSheet: true, levels: new Map(), total: 0 }).get("marked");
            if ( !g.levels.has(level) ) g.levels.set(level, []);
            g.levels.get(level).push({
              key: id, name: e.name, uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${id}`, itemId: null, offSheet: true,
              search: e.name.toLowerCase(), ritual: props.has("ritual"), schoolOnly: !!f.schoolOfMagic, dark: !!f.dark,
              unforgivable: !!f.unforgivable, marked: true,
              marks: labels.map((label, i) => ({ index: i, n: i + 1, on: !!m[i], label }))
            });
            g.total += 1;
          }
        }
      }
      const levelLabel = l => l === 0 ? game.i18n.localize("WNW.Book.Cantrips")
        : (CONFIG.DND5E.spellLevels?.[l] ? game.i18n.localize(CONFIG.DND5E.spellLevels[l]) : `${l}`);
      const listKeys = [...groups.keys()].filter(k => k.startsWith("list:")).sort();
      const ordered = [...D.BOOK_ORDER, ...listKeys, "other", "marked"].filter(k => groups.has(k)).map(k => {
        const g = groups.get(k);
        return { ...g, levels: [...g.levels.entries()].sort(([a], [b]) => a - b).map(([level, spells]) => ({
          level, label: levelLabel(level), spells: spells.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang))
        })) };
      });
      return { disciplines: ordered, empty: !ordered.some(g => !g.offSheet), labels, legend: labels.map((label, i) => ({ n: i + 1, label })),
        canEdit: this.isEditable, filter: this.#bookFilter };
    }

    /* -------------------------------------------- */

    /**
     * The Spell Book's search text and "only my spells" switch, kept across renders.
     * @type {{ text: string, mine: boolean }}
     */
    #bookFilter = { text: "", mine: false };

    /**
     * Show only the Spell Book entries that match the search and the "only my spells" switch.
     */
    #applyBookFilter() {
      const root = this.element.querySelector(".wnw-spellbook-tab");
      if ( !root ) return;
      const { text, mine } = this.#bookFilter;
      const q = text.trim().toLowerCase();
      for ( const li of root.querySelectorAll(".wnw-book-spell") ) {
        const show = (!q || li.dataset.search.includes(q))
          && (!mine || li.classList.contains("marked"));
        li.hidden = !show;
      }
      for ( const lvl of root.querySelectorAll(".wnw-book-level") ) {
        lvl.hidden = !lvl.querySelector(".wnw-book-spell:not([hidden])");
      }
      for ( const d of root.querySelectorAll(".wnw-book-discipline") ) {
        d.hidden = !d.querySelector(".wnw-book-spell:not([hidden])");
        if ( q ) d.open = true;
      }
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _onDropActor(event, actor) {
      // A creature dropped on the Magical Creature card becomes the character's companion.
      if ( event.target.closest?.(".wnw-pet") && actor?.uuid && (actor !== this.actor) ) {
        if ( !this.isEditable ) return;
        await this.actor.update({ [`flags.${MODULE_ID}.pet.uuid`]: actor.uuid,
          [`flags.${MODULE_ID}.pet.name`]: this.actor.getFlag(MODULE_ID, "pet.name") || actor.name });
        return;
      }
      return super._onDropActor(event, actor);
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _onDropSingleItem(event, itemData, options={}) {
      // Gestalt: a second casting style can be studied alongside the first, at the same level.
      if ( (itemData.type === "class") && gestaltAllowed() && this.isEditable ) {
        const first = detectCastingStyle(this.actor).classItem;
        const known = this.actor.itemTypes.class.some(c => c.identifier === itemData.system?.identifier);
        if ( first && !known && !gestaltClassOf(this.actor) ) {
          const format = { first: first.name, second: itemData.name };
          const choice = await foundry.applications.api.DialogV2.wait({
            window: { title: game.i18n.localize("WNW.Gestalt.DialogTitle"), icon: "fas fa-hand-sparkles" },
            content: `<p>${game.i18n.format("WNW.Gestalt.DialogText", format)}</p>`,
            buttons: [
              { action: "gestalt", label: game.i18n.localize("WNW.Gestalt.AsGestalt"), icon: "fas fa-clone", default: true },
              { action: "multiclass", label: game.i18n.localize("WNW.Gestalt.AsMulticlass"), icon: "fas fa-layer-group" }
            ],
            rejectClose: false
          });
          if ( !choice ) return;
          if ( choice === "gestalt" ) {
            prepareGestaltClassData(itemData, first);
            // Skip the character sheet's level cap: the gestalt style doesn't raise the character's level.
            return Object.getPrototypeOf(Base).prototype._onDropSingleItem.call(this, event, itemData, options);
          }
        }
      }
      // Gestalt: a school of magic dropped on a casting style that already has one becomes its second school.
      if ( (itemData.type === "subclass") && gestaltAllowed() && this.isEditable ) {
        const classes = this.actor.itemTypes.class;
        const target = classes.find(c => c.identifier === itemData.system?.classIdentifier)
          ?? detectCastingStyle(this.actor).classItem ?? ((classes.length === 1) ? classes[0] : null);
        const primary = target?.subclass;
        if ( target && primary ) {
          const schoolKey = i => i?.flags?.[MODULE_ID]?.school || i?.identifier || i?.system?.identifier;
          const format = { class: target.name, school: primary.name };
          if ( gestaltSchoolOf(target) ) {
            ui.notifications.warn(game.i18n.format("WNW.Gestalt.Full", format));
            return;
          }
          if ( schoolKey(primary) === schoolKey(itemData) ) {
            ui.notifications.warn(game.i18n.format("WNW.Gestalt.Same", format));
            return;
          }
          foundry.utils.setProperty(itemData, `flags.${MODULE_ID}.gestalt`, true);
          foundry.utils.setProperty(itemData, "system.classIdentifier", target.identifier);
          // Skip the character sheet's one-subclass-per-class check; everything else runs as normal.
          return Object.getPrototypeOf(Base).prototype._onDropSingleItem.call(this, event, itemData, options);
        }
      }
      return super._onDropSingleItem(event, itemData, options);
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _onFirstRender(context, options) {
      await super._onFirstRender(context, options);
      // Wand fields edit the wand item, not the actor, so they carry no name and are handled here.
      this.element.addEventListener("change", event => {
        const field = event.target.closest?.("[data-wnw-wand]");
        if ( field ) {
          event.stopPropagation();
          this.#onChangeWand(field);
          return;
        }
        // The linked creature's hit points live on that creature.
        const hp = event.target.closest?.("[data-wnw-pet-hp]");
        if ( hp ) {
          event.stopPropagation();
          this.#onChangePetHP(hp);
          return;
        }
        // Spell Book search and filter fields only filter the list; they are not saved.
        if ( event.target.closest?.(".wnw-book-tools") ) {
          event.stopPropagation();
          if ( event.target.matches(".wnw-book-mine") ) {
            this.#bookFilter.mine = event.target.checked;
            this.#applyBookFilter();
          }
        }
      }, { capture: true });
      this.element.addEventListener("input", event => {
        if ( !event.target.matches?.(".wnw-book-search") ) return;
        this.#bookFilter.text = event.target.value;
        this.#applyBookFilter();
      });
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      this.#moveFavorites();
      this.#applyBookFilter();
      // House colours, or the theme the player picked for this character, and light or dark parchment.
      applyTheme(this.element, getTheme(this.actor));
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    _getHeaderControls() {
      const controls = super._getHeaderControls();
      if ( this.actor.isOwner ) {
        controls.unshift({ icon: "fa-solid fa-palette", label: "WNW.Theme.Button", action: "wnwTheme" });
      }
      return controls;
    }

    /* -------------------------------------------- */

    /**
     * Open the theme picker for this character. Changes preview on the sheet as you make them, and are kept
     * only when saved.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #editTheme(event, target) {
      if ( !this.actor.isOwner ) return;
      const actor = this.actor;
      const t = getThemeSettings(actor);
      const loc = k => game.i18n.localize(k);
      const opt = (value, label, current) => `<option value="${value}"${value === current ? " selected" : ""}>${loc(label)}</option>`;
      const houses = Object.entries(D.HOUSES).map(([k, h]) => opt(k, h.label, t.palette)).join("");
      const themes = Object.entries(D.THEMES).map(([k, h]) => opt(k, h.label, t.palette)).join("");
      const papers = Object.entries(D.PAPERS).map(([k, l]) => opt(k, l, t.paper)).join("");
      const fonts = Object.entries(D.FONTS).map(([k, l]) => opt(k, l, t.font)).join("");
      const schemes = [["", "WNW.Theme.SchemeFollow"], ["light", "WNW.Settings.Scheme.Light"], ["dark", "WNW.Settings.Scheme.Dark"]]
        .map(([k, l]) => opt(k, l, t.scheme)).join("");
      const content = `
        <p class="hint">${loc("WNW.Theme.Hint")}</p>
        <div class="form-group"><label>${loc("WNW.Theme.Colours")}</label>
          <select name="palette">
            ${opt("", "WNW.Theme.House", t.palette)}
            <optgroup label="${loc("WNW.Theme.Houses")}">${houses}</optgroup>
            <optgroup label="${loc("WNW.Theme.Others")}">${themes}</optgroup>
            ${opt("custom", "WNW.Theme.Custom", t.palette)}
          </select></div>
        <div class="form-group wnw-theme-custom"><label>${loc("WNW.Theme.Primary")}</label>
          <input type="color" name="primary" value="${t.primary}"></div>
        <div class="form-group wnw-theme-custom"><label>${loc("WNW.Theme.Secondary")}</label>
          <input type="color" name="secondary" value="${t.secondary}">
          <p class="hint">${loc("WNW.Theme.CustomHint")}</p></div>
        <div class="form-group"><label>${loc("WNW.Theme.Scheme")}</label><select name="scheme">${schemes}</select></div>
        <div class="form-group"><label>${loc("WNW.Theme.PaperLabel")}</label><select name="paper">${papers}</select></div>
        <div class="form-group"><label>${loc("WNW.Theme.FontLabel")}</label><select name="font">${fonts}</select></div>`;
      const sheet = this;
      const read = form => {
        const o = new foundry.applications.ux.FormDataExtended(form).object;
        return { palette: o.palette ?? "", primary: o.primary || t.primary, secondary: o.secondary || t.secondary,
          scheme: o.scheme ?? "", paper: o.paper || "parchment", font: o.font || "fell" };
      };
      const result = await foundry.applications.api.DialogV2.wait({
        window: { title: game.i18n.format("WNW.Theme.Title", { name: actor.name }), icon: "fa-solid fa-palette" },
        classes: ["wnw-theme-dialog"],
        position: { width: 420 },
        content,
        buttons: [
          { action: "save", label: "WNW.Theme.Save", icon: "fa-solid fa-check", default: true, callback: (ev, button) => read(button.form) },
          { action: "reset", label: "WNW.Theme.Reset", icon: "fa-solid fa-rotate-left", callback: () => "reset" },
          { action: "cancel", label: "WNW.Theme.Cancel", icon: "fa-solid fa-xmark", callback: () => null }
        ],
        render: (ev, dialog) => {
          const form = dialog.element.querySelector("form");
          const update = () => {
            const choice = read(form);
            for ( const g of form.querySelectorAll(".wnw-theme-custom") ) g.classList.toggle("disabled", choice.palette !== "custom");
            if ( sheet.element ) applyTheme(sheet.element, getTheme(actor, choice));
          };
          form.addEventListener("input", update);
          form.addEventListener("change", update);
          update();
        },
        rejectClose: false
      });
      if ( result === "reset" ) await actor.unsetFlag(MODULE_ID, "theme");
      else if ( result && (typeof result === "object") ) {
        await actor.setFlag(MODULE_ID, "theme", result);
        ui.notifications.info("WNW.Theme.Saved", { localize: true });
      }
      // Re-apply what is saved (undoes an unsaved preview), and refresh this character's open item sheets.
      if ( sheet.element ) applyTheme(sheet.element, getTheme(actor));
      for ( const app of foundry.applications.instances.values() ) {
        if ( app.document?.parent === actor ) app.render();
      }
    }

    /* -------------------------------------------- */

    /**
     * The favorites list the system draws in the sidebar, kept for the Favorites tab.
     * @type {HTMLElement|null}
     */
    #favorites = null;

    /**
     * Move the system's favorites list out of the sidebar and into the Favorites tab. The list keeps its
     * markup and class, so the system's drag-and-drop, sorting, and use buttons work there unchanged.
     */
    #moveFavorites() {
      const host = this.element.querySelector(".wnw-fav-host");
      const fresh = this.element.querySelector(".main-content > .sidebar .favorites");
      if ( fresh ) this.#favorites = fresh;
      if ( host && this.#favorites && (this.#favorites.parentElement !== host) ) host.replaceChildren(this.#favorites);
    }

    /* -------------------------------------------- */

    /**
     * Set the linked creature's current hit points.
     * @param {HTMLInputElement} field
     */
    async #onChangePetHP(field) {
      const uuid = this.actor.getFlag(MODULE_ID, "pet.uuid");
      const creature = uuid ? await fromUuid(uuid) : null;
      if ( !creature?.isOwner ) return;
      const max = creature.system.attributes?.hp?.max ?? Infinity;
      const raw = field.value.trim();
      const current = creature.system.attributes?.hp?.value ?? 0;
      // "+5" or "-3" adjust; a plain number sets.
      let value = /^[+-]/.test(raw) ? current + Number(raw) : Number(raw);
      if ( !Number.isFinite(value) ) return this.render();
      await creature.update({ "system.attributes.hp.value": Math.clamp(value, 0, max) });
      this.render();
    }

    /* -------------------------------------------- */

    /**
     * Save a wand field to the wand item's flags.
     * @param {HTMLElement} field
     */
    async #onChangeWand(field) {
      const wand = getWand(this.actor);
      if ( !wand || !this.isEditable ) return;
      const key = field.dataset.wnwWand;
      let value = field.value;
      if ( key === "length" ) value = value === "" ? null : Number(value);
      await wand.setFlag(MODULE_ID, `wand.${key}`, value);
    }

    /* -------------------------------------------- */
    /*  Actions                                     */
    /* -------------------------------------------- */

    /**
     * Roll on the d100 wand wood table and record the result on the wand.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #rollWood(event, target) {
      const roll = await new Roll("1d100").evaluate();
      const wood = woodForRoll(roll.total);
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: game.i18n.format("WNW.Wand.WoodRolled", { wood })
      });
      const wand = getWand(this.actor);
      if ( wand ) await wand.setFlag(MODULE_ID, "wand.wood", wood);
      else await this.actor.setFlag(MODULE_ID, "wand.wood", wood);
    }

    /* -------------------------------------------- */

    /**
     * Open one of the module's compendiums.
     * @this {WandsWizardsCharacterSheet}
     */
    static #openPack(event, target) {
      const pack = game.packs.get(`${MODULE_ID}.${target.dataset.pack}`);
      if ( pack ) pack.render(true);
      else ui.notifications.warn("WNW.PackMissing", { localize: true });
    }

    /* -------------------------------------------- */

    /**
     * Open an owned item's sheet.
     * @this {WandsWizardsCharacterSheet}
     */
    static #openItem(event, target) {
      this.actor.items.get(target.dataset.itemId)?.sheet.render(true);
    }

    /* -------------------------------------------- */

    /**
     * Make a wand item, carrying over anything filled in on the old wand fields.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #createWand(event, target) {
      const old = this.actor.getFlag(MODULE_ID, "wand") ?? {};
      const wand = { wood: old.wood ?? "", core: old.core ?? "", coreOther: old.coreOther ?? "",
        length: old.length ?? null, flexibility: old.flexibility ?? "" };
      const core = D.WAND_CORES[wand.core]?.label;
      const name = core ? game.i18n.format("WNW.Wand.NamedWith", { core }) : game.i18n.localize("WNW.Wand.Title");
      await this.actor.createEmbeddedDocuments("Item", [{
        name, type: "equipment", img: "icons/weapons/wands/wand-carved-pink.webp",
        system: { type: { value: "trinket" }, equipped: true, weight: { value: 0.1, units: "lb" } },
        flags: { [MODULE_ID]: { kind: "wand", wand } }
      }]);
      if ( Object.keys(old).length ) await this.actor.unsetFlag(MODULE_ID, "wand");
    }

    /* -------------------------------------------- */

    /**
     * Roll a corruption effect (d6 mild or d8 severe) for one effect slot.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #rollEffect(event, target) {
      const { slot, severity } = target.dataset;
      const mild = severity === "mild";
      const order = mild ? D.MILD_ORDER : D.SEVERE_ORDER;
      const table = mild ? D.MILD_EFFECTS : D.SEVERE_EFFECTS;
      const roll = await new Roll(mild ? "1d6" : "1d8").evaluate();
      const key = order[roll.total - 1];
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: game.i18n.format("WNW.Corruption.EffectRolled", { effect: table[key].label })
      });
      await this.actor.setFlag(MODULE_ID, `corruption.${slot}`, key);
    }

    /* -------------------------------------------- */

    /**
     * Make a Wisdom saving throw against the current corruption DC. On a failure, gain a corruption point.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #corruptionSave(event, target) {
      const points = Number(this.actor.getFlag(MODULE_ID, "corruption.points")) || 0;
      const { tier } = corruptionTier(points);
      if ( !tier.dc ) {
        ui.notifications.warn("WNW.Corruption.NoSave", { localize: true });
        return;
      }
      const rolls = await this.actor.rollSavingThrow({ ability: "wis", target: tier.dc, event });
      const roll = rolls?.[0];
      if ( !roll ) return;
      const failed = roll.isFailure ?? (roll.total < tier.dc);
      if ( failed && game.settings.get(MODULE_ID, "autoCorruption") ) {
        await this.actor.setFlag(MODULE_ID, "corruption.points", points + 1);
        ui.notifications.info(game.i18n.format("WNW.Corruption.Gained", { name: this.actor.name, points: points + 1 }));
      }
    }

    /* -------------------------------------------- */

    /**
     * Step a numeric flag up or down.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #adjust(event, target) {
      const { key, delta } = target.dataset;
      const current = Number(this.actor.getFlag(MODULE_ID, key)) || 0;
      let value = current + Number(delta);
      if ( key.startsWith("trackers.") && key.endsWith(".value") ) {
        const max = Number(this.actor.getFlag(MODULE_ID, key.replace(/value$/, "max"))) || 0;
        value = Math.clamp(current + Number(delta), 0, max || Infinity);
      }
      if ( key === "sorcery.value" ) {
        const max = sorceryMax(this.actor);
        value = Math.clamp(Number(this.actor.getFlag(MODULE_ID, key) ?? max) + Number(delta), 0, max);
      }
      await this.actor.setFlag(MODULE_ID, key, Math.max(0, value));
    }

    /* -------------------------------------------- */

    /**
     * Tick or clear one of the three marks beside a spell in the Spell Book.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #spellMark(event, target) {
      if ( !this.isEditable ) return;
      const { key, index } = target.dataset;
      const marks = [...(this.actor.getFlag(MODULE_ID, `spellbook.${key}`) ?? [])];
      const i = Number(index);
      while ( marks.length <= i ) marks.push(false);
      marks[i] = !marks[i];
      await this.actor.setFlag(MODULE_ID, `spellbook.${key}`, marks);
    }

    /* -------------------------------------------- */

    /**
     * Open a spell from the Spell Book: the character's own copy if it has one, else the compendium entry.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #spellOpen(event, target) {
      const { itemId, uuid } = target.dataset;
      const doc = (itemId && this.actor.items.get(itemId)) || (uuid ? await fromUuid(uuid) : null);
      doc?.sheet.render(true);
    }

    /* -------------------------------------------- */

    /**
     * Add a spell from the Spell Book to the character.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #spellLearn(event, target) {
      if ( !this.isEditable ) return;
      const spell = await fromUuid(target.dataset.uuid);
      if ( !spell ) return;
      const data = game.items.fromCompendium(spell);
      await this.actor.createEmbeddedDocuments("Item", [data]);
      ui.notifications.info(game.i18n.format("WNW.Book.Learned", { spell: spell.name, name: this.actor.name }));
    }

    /* -------------------------------------------- */

    /**
     * Roll a casting check for one discipline: d20 + wand bonus + ability modifier.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #castingRoll(event, target) {
      const row = D.DISCIPLINE_CASTING.find(r => r.key === target.dataset.discipline);
      if ( !row ) return;
      const bonus = Number(this.actor.getFlag(MODULE_ID, `casting.${row.key}`)) || 0;
      const mod = this.actor.system.abilities?.[row.ability]?.mod ?? 0;
      const roll = await new Roll("1d20 + @wand + @mod", { wand: bonus, mod }).evaluate();
      const discipline = game.i18n.localize(CONFIG.DND5E.spellSchools[row.key]?.label ?? row.key);
      const ability = CONFIG.DND5E.abilities[row.ability]?.abbreviation?.toUpperCase?.() ?? row.ability;
      await roll.toMessage({
        speaker: ChatMessage.getSpeaker({ actor: this.actor }),
        flavor: game.i18n.format("WNW.Casting.Rolled", { discipline, ability })
      });
    }

    /* -------------------------------------------- */

    /**
     * Add a custom tracker.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #trackerAdd(event, target) {
      if ( !this.isEditable ) return;
      const id = foundry.utils.randomID();
      await this.actor.setFlag(MODULE_ID, `trackers.${id}`, {
        name: game.i18n.localize("WNW.Tracker.New"), value: 0, max: 1, recovery: "lr"
      });
    }

    /* -------------------------------------------- */

    /**
     * Remove a custom tracker.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #trackerDelete(event, target) {
      if ( !this.isEditable ) return;
      await this.actor.update({ [`flags.${MODULE_ID}.trackers.-=${target.dataset.id}`]: null });
    }

    /* -------------------------------------------- */

    /**
     * Open the linked creature's sheet.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #petOpen(event, target) {
      const uuid = this.actor.getFlag(MODULE_ID, "pet.uuid");
      const creature = uuid ? await fromUuid(uuid) : null;
      creature?.sheet.render(true);
    }

    /* -------------------------------------------- */

    /**
     * Unlink the creature from the Magical Creature card. The creature itself is left alone.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #petUnlink(event, target) {
      if ( !this.isEditable ) return;
      await this.actor.setFlag(MODULE_ID, "pet.uuid", "");
    }

    /* -------------------------------------------- */

    /**
     * Refill sorcery points to their maximum.
     * @this {WandsWizardsCharacterSheet}
     */
    static async #restoreSorcery(event, target) {
      await this.actor.setFlag(MODULE_ID, "sorcery.value", sorceryMax(this.actor));
    }
  };
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

Hooks.once("init", () => {
  registerWnwCharactermancer();
  game.settings.register(MODULE_ID, "hideDeprecatedSkills", {
    name: "WNW.Settings.HideSkills.Name",
    hint: "WNW.Settings.HideSkills.Hint",
    scope: "world", config: true, type: Boolean, default: true,
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) {
        if ( app.document?.type === "character" ) app.render();
      }
    }
  });
  game.settings.register(MODULE_ID, "autoCorruption", {
    name: "WNW.Settings.AutoCorruption.Name",
    hint: "WNW.Settings.AutoCorruption.Hint",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "witchesSnitches", {
    name: "WNW.Settings.WitchesSnitches.Name",
    hint: "WNW.Settings.WitchesSnitches.Hint",
    scope: "world", config: true, restricted: true, type: Boolean, default: false,
    onChange: value => applyWitchesSnitches(value)
  });
  game.settings.register(MODULE_ID, "themeAllSheets", {
    name: "WNW.Settings.ThemeAll.Name",
    hint: "WNW.Settings.ThemeAll.Hint",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList.contains("dnd5e2") ) app.render();
    }
  });
  game.settings.register(MODULE_ID, "spellMarks", {
    name: "WNW.Settings.SpellMarks.Name",
    hint: "WNW.Settings.SpellMarks.Hint",
    scope: "world", config: true, type: String, default: "",
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) {
        if ( app.element?.classList.contains("wands-wizards") ) app.render();
      }
    }
  });
  game.settings.register(MODULE_ID, "gestalt", {
    name: "WNW.Settings.Gestalt.Name",
    hint: "WNW.Settings.Gestalt.Hint",
    scope: "world", config: true, type: Boolean, default: false,
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) {
        if ( app.element?.classList.contains("wands-wizards") ) app.render();
      }
    }
  });
  game.settings.register(MODULE_ID, "wizardCoinage", {
    name: "WNW.Settings.Coinage.Name",
    hint: "WNW.Settings.Coinage.Hint",
    scope: "world", config: true, type: Boolean, default: true, requiresReload: true
  });
  game.settings.register(MODULE_ID, "sheetColorScheme", {
    name: "WNW.Settings.Scheme.Name",
    hint: "WNW.Settings.Scheme.Hint",
    scope: "client", config: true, type: String, default: "",
    choices: { "": "WNW.Settings.Scheme.Follow", light: "WNW.Settings.Scheme.Light", dark: "WNW.Settings.Scheme.Dark" },
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList.contains("dnd5e2") ) app.render();
    }
  });

  // Wizarding skills. Added during init so the system localizes and sorts them with the rest.
  for ( const [key, skill] of Object.entries(D.NEW_SKILLS) ) CONFIG.DND5E.skills[key] = { ...skill };
  // Wizarding disciplines as spell schools. Divination keeps the system's own school.
  const schools = CONFIG.DND5E.spellSchools;
  const svg = n => `systems/dnd5e/icons/svg/schools/${n}.svg`;
  schools.chm ??= { label: "WNW.School.Charms", icon: svg("enchantment"), fullKey: "charms", reference: "" };
  schools.jhc ??= { label: "WNW.School.Curses", icon: svg("necromancy"), fullKey: "curses", reference: "" };
  schools.trf ??= { label: "WNW.School.Transfiguration", icon: svg("transmutation"), fullKey: "transfiguration", reference: "" };
  schools.hea ??= { label: "WNW.School.Healing", icon: svg("abjuration"), fullKey: "healing", reference: "" };

  // Wizarding coins in place of copper, silver, gold, and platinum (the optional coinage rules).
  let coinage = true;
  try { coinage = game.settings.get(MODULE_ID, "wizardCoinage"); } catch(err) { /* Setting not ready: keep the default. */ }
  if ( coinage ) {
    for ( const [key, coin] of Object.entries(D.COINAGE) ) {
      if ( CONFIG.DND5E.currencies?.[key] ) Object.assign(CONFIG.DND5E.currencies[key], coin);
    }
  }

  // History is taught as History of Magic.
  if ( CONFIG.DND5E.skills.his ) CONFIG.DND5E.skills.his.label = "WNW.Skill.HistoryOfMagic";

  patchGestalt();

  const Sheet = defineSheet(dnd5e.applications.actor.CharacterActorSheet);
  foundry.documents.collections.Actors.registerSheet(MODULE_ID, Sheet, {
    types: ["character"],
    makeDefault: true,
    label: "WNW.SheetLabel"
  });
  game.modules.get(MODULE_ID).api = { sheet: Sheet, data: D, detectCastingStyle, sorceryMax, corruptionTier, getHouse, getWand, getTheme, getThemeSettings,
    applyTheme, openCharactermancer: openWnwCharactermancer,
    gestaltSchoolOf, isGestaltSchool, gestaltClassOf, isGestaltClass };
});


/**
 * The lighter of two hex colours: the house colour that reads best on dark leather.
 * @param {string} a
 * @param {string} b
 * @returns {string}
 */
function lighterColour(a, b) {
  const lum = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
    if ( !m ) return 0;
    const n = parseInt(m[1], 16);
    return (0.2126 * ((n >> 16) & 255)) + (0.7152 * ((n >> 8) & 255)) + (0.0722 * (n & 255));
  };
  return lum(a) >= lum(b) ? a : b;
}

/* -------------------------------------------- */

// The parchment theme on every other dnd5e sheet: items, NPCs, vehicles, groups, and encounters.
// An item owned by a sorted character takes that character's house colours.
Hooks.on("renderApplicationV2", (app, element) => {
  const el = element ?? app.element;
  if ( !el?.classList?.contains("dnd5e2") || !el.classList.contains("sheet") ) return;
  if ( el.classList.contains("wands-wizards") ) return;
  const on = game.settings.get(MODULE_ID, "themeAllSheets");
  el.classList.toggle("wnw-themed", on);
  if ( !on ) return;
  const owner = app.document?.parent ?? app.document?.actor ?? (app.document?.documentName === "Actor" ? app.document : null);
  const theme = owner?.type === "character" ? getTheme(owner) : null;
  const coloured = theme && (theme.key || (theme.colors !== theme.house.colors));
  for ( const [prop, value] of [["--wnw-house-primary", theme?.colors[0]], ["--wnw-house-secondary", theme?.colors[1]],
    ["--wnw-house-ink", theme?.ink], ["--wnw-house-text", theme?.text], ["--wnw-house-glow", theme?.glow]] ) {
    if ( coloured && value ) el.style.setProperty(prop, value);
    else el.style.removeProperty(prop);
  }
  el.dataset.wnwPaper = theme?.paper || "parchment";
  el.dataset.wnwFont = theme?.font || "fell";
  applySheetScheme(el, theme?.scheme);
});

/**
 * Put a sheet in light or dark mode. The viewer's own choice in this module's settings comes first, then the
 * character's theme; with neither, the sheet keeps whatever Foundry's own colour scheme gives it.
 * @param {HTMLElement} el
 * @param {string} [own]  The light or dark choice saved on the character's theme.
 */
function applySheetScheme(el, own="") {
  const scheme = game.settings.get(MODULE_ID, "sheetColorScheme") || own || "";
  const mine = el.dataset.wnwScheme;
  if ( mine && (mine !== scheme) ) {
    // Undo our own earlier choice so Foundry's scheme shows through again.
    el.classList.remove(`theme-${mine}`);
    if ( !el.className.match(/(?:^|\s)theme-\w+/) ) el.classList.remove("themed");
    delete el.dataset.wnwScheme;
  }
  if ( !scheme ) return;
  el.classList.remove("theme-light", "theme-dark");
  el.classList.add("themed", `theme-${scheme}`);
  el.dataset.wnwScheme = scheme;
}

/* -------------------------------------------- */

Hooks.once("ready", () => applyWitchesSnitches(game.settings.get(MODULE_ID, "witchesSnitches")));

/* -------------------------------------------- */

// Sorcery points come back on a long rest. Casting styles flagged for short-rest recovery (Witches & Snitches)
// also refill on a short rest; Technique casters at 20th level regain 4 on a short rest.
Hooks.on("dnd5e.restCompleted", async (actor, result, config) => {
  if ( !actor.isOwner || (actor.type !== "character") ) return;
  const isLong = result?.longRest ?? (config?.type === "long");
  // Custom trackers refill on the rest they're set to.
  const trackers = actor.getFlag(MODULE_ID, "trackers") ?? {};
  const refill = {};
  for ( const [id, t] of Object.entries(trackers) ) {
    if ( !t ) continue;
    if ( (t.recovery === "lr" && isLong) || (t.recovery === "sr") ) {
      if ( Number(t.value) !== Number(t.max) ) refill[`flags.${MODULE_ID}.trackers.${id}.value`] = Number(t.max) || 0;
    }
  }
  if ( !foundry.utils.isEmpty(refill) ) await actor.update(refill);
  const max = sorceryMax(actor);
  if ( !max ) return;
  const longRest = result?.longRest ?? (config?.type === "long");
  const current = Number(actor.getFlag(MODULE_ID, "sorcery.value") ?? max);
  const { key, level, classItem } = detectCastingStyle(actor);
  let value = current;
  if ( longRest || (classItem?.flags?.[MODULE_ID]?.sorceryRecovery === "short") ) value = max;
  else if ( (key === "technique") && (level >= 20) ) value = Math.min(max, current + 4);
  if ( value !== current ) await actor.setFlag(MODULE_ID, "sorcery.value", value);
});
