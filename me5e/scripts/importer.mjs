import { MODULE_ID, loc } from "./constants.mjs";
import { getShields } from "./resources.mjs";
import { installModsQuietly } from "./mods.mjs";

/**
 * Character importer for the JSON file that the n7.world character builder exports
 * ("Download JSON" on a character). It builds a dnd5e character from this module's
 * compendiums, matching every site id against an item's Identifier.
 *
 * The species, background and classes go through dnd5e's own advancement, run without
 * the advancement window: hit points, proficiencies, features, subclasses, ability score
 * improvements and item choices are answered from the file. Whatever the file does not
 * answer stays open, the same as an unfinished level-up, and the report lists it.
 */

/** Compendiums searched for items, in order of preference when two share an identifier. */
const PACKS = ["species", "classes", "class-options", "backgrounds", "feats", "powers", "weapons", "armor", "gear",
  "mods", "tools", "signature-weapons", "homebrew-species", "homebrew-classes", "homebrew-powers", "homebrew-items"];

const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];
const ARMOR = { light: "lgt", medium: "med", heavy: "hvy", shield: "shl", shields: "shl" };
const SPECIES_ITEM_PACKS = new Set(["species", "homebrew-species"]);

/** Flag on every item an import created, so an update knows what to replace. */
const IMPORT_FLAG = "n7Import";

const camel = id => String(id ?? "").toLowerCase().replace(/[-_\s]+([a-z0-9])/g, (m, c) => c.toUpperCase());
const slug = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/* -------------------------------------------- */
/*  Reading the file                            */
/* -------------------------------------------- */

/**
 * Check that the data looks like an n7.world character and return it parsed.
 * @param {string|object} input  The file's text or its parsed JSON.
 * @returns {object}
 */
export function parseN7Character(input) {
  let data = input;
  if ( typeof input === "string" ) {
    try { data = JSON.parse(input); } catch(err) { throw new Error(loc("Import.Error.NotJson")); }
  }
  if ( !data || (typeof data !== "object") || !Array.isArray(data.classes) || !data.abilityScores ) {
    throw new Error(loc("Import.Error.NotCharacter"));
  }
  return data;
}

/**
 * Everything the file chose, sorted into the shapes the advancement answers need.
 * @param {object} char  Parsed n7.world character.
 * @returns {object}
 */
export function readChoices(char) {
  const selected = Array.isArray(char.selected) ? char.selected : [];
  const ids = new Set();        // Item identifiers (fighting styles, feats, powers, ...)
  const traits = new Set();     // dnd5e trait keys ("skills:ath", "weapon:shotgun", ...)
  const traitSources = new Map(); // Path segment (class, species trait or feature id) -> trait keys chosen under it
  const expertise = new Set();  // dnd5e skill keys with expertise
  const speciesAsi = {};        // Ability choices for the species (Tasha's style or asi choices)
  const classAsi = {};          // classAsi[classId][level] = { str: 1, ... } or { feat: "id" }
  for ( const entry of selected ) {
    const path = String(entry?.path ?? "");
    const values = Array.isArray(entry?.value) ? entry.value : [];
    const klass = path.match(/^klass\/([^/]+)\/(\d\d?)\/(asi|feats)$/);
    for ( const v of values ) {
      if ( !v || (typeof v !== "object") ) continue;
      if ( v.type === "asi" ) {
        if ( !ABILITIES.includes(v.ability) ) continue;
        const target = klass ? ((classAsi[klass[1]] ??= {})[klass[2]] ??= {}) : path.startsWith("species/") ? speciesAsi : null;
        if ( target ) target[v.ability] = (target[v.ability] ?? 0) + (Number(v.amount) || 0);
        continue;
      }
      if ( klass && (klass[3] === "feats") && v.value ) ((classAsi[klass[1]] ??= {})[klass[2]] ??= {}).feat = v.value;
      if ( v.value === undefined || v.value === null ) continue;
      const key = traitKey(v.type, v.value);
      if ( key ) {
        traits.add(key);
        for ( const part of path.split("/") ) {
          if ( !traitSources.has(part) ) traitSources.set(part, new Set());
          traitSources.get(part).add(key);
        }
        if ( v.expertise && key.startsWith("skills:") ) expertise.add(key.slice(7));
      }
      else ids.add(String(v.value));
    }
  }
  for ( const p of char.powers ?? [] ) if ( p?.id ) ids.add(String(p.id));
  return { ids, traits, traitSources, expertise, speciesAsi, classAsi };
}

/**
 * Turn a site choice into a dnd5e trait key, or null when it names an item instead.
 * @param {string} type   The choice type on the site (skill, weapon, armor, tool, savingThrow, language).
 * @param {string} value  The site id.
 * @returns {string|null}
 */
export function traitKey(type, value) {
  const C = CONFIG.DND5E;
  switch ( type ) {
    case "skill": {
      const key = skillKey(value);
      return key ? `skills:${key}` : null;
    }
    case "weapon": {
      const key = camel(value);
      return key in C.weaponProficiencies ? `weapon:${key}` : null;
    }
    case "armor": {
      const key = ARMOR[value] ?? value;
      return key in C.armorProficiencies ? `armor:${key}` : null;
    }
    case "tool": {
      const key = toolKey(value);
      return key ? `tool:${key}` : null;
    }
    case "savingThrow": case "saving-throw": case "save":
      return ABILITIES.includes(value) ? `saves:${value}` : null;
    case "language": {
      const key = Object.keys(C.languages ?? {}).find(k => slug(k) === slug(value));
      return key ? `languages:${key}` : null;
    }
  }
  return null;
}

/** dnd5e skill key for a site skill id such as "sleight_of_hand". */
export function skillKey(id) {
  const want = slug(id);
  for ( const [key, cfg] of Object.entries(CONFIG.DND5E.skills) ) {
    if ( (slug(cfg.fullKey) === want) || (key === id) || (slug(game.i18n?.localize(cfg.label)) === want) ) return key;
  }
  return null;
}

/** dnd5e tool key for a site tool id. */
function toolKey(id) {
  const want = slug(id);
  return Object.keys(CONFIG.DND5E.tools).find(k => (slug(k) === want) || want.startsWith(slug(k))) ?? null;
}

/* -------------------------------------------- */
/*  Compendium index                            */
/* -------------------------------------------- */

/**
 * Index of this module's items by identifier.
 * @returns {Promise<{ byId: Map<string, object[]>, byUuid: Map<string, object> }>}
 */
export async function buildIndex() {
  const byId = new Map();
  const byUuid = new Map();
  for ( const name of PACKS ) {
    const pack = game.packs.get(`${MODULE_ID}.${name}`);
    if ( !pack || (pack.documentName !== "Item") ) continue;
    const index = await pack.getIndex({ fields: ["system.identifier", `flags.${MODULE_ID}.slug`] });
    for ( const e of index ) {
      const entry = { uuid: e.uuid, type: e.type, name: e.name, pack: name,
        identifier: e.system?.identifier || e.flags?.[MODULE_ID]?.slug || "" };
      byUuid.set(e.uuid, entry);
      for ( const key of new Set([entry.identifier, e.flags?.[MODULE_ID]?.slug].filter(Boolean)) ) {
        if ( !byId.has(key) ) byId.set(key, []);
        byId.get(key).push(entry);
      }
    }
  }
  return { byId, byUuid };
}

/**
 * Find an index entry by site id.
 * @param {object} index
 * @param {string} id
 * @param {string[]} [types]  Item types to accept.
 * @returns {object|null}
 */
export function lookup(index, id, types) {
  if ( !id ) return null;
  const list = index.byId.get(String(id)) ?? [];
  return list.find(e => !types || types.includes(e.type)) ?? null;
}

/* -------------------------------------------- */
/*  Running advancement without the window      */
/* -------------------------------------------- */

/**
 * Applies advancement on a clone of the actor, the way dnd5e's AdvancementManager does,
 * answering each step from the imported file.
 */
export class HeadlessAdvancement {
  constructor(actor, { choices, index, char, report }) {
    this.actor = actor;
    this.clone = actor.clone({}, { keepId: true });
    this.choices = choices;
    this.index = index;
    this.char = char;
    this.report = report;
    this.kept = new Set(this.clone.items.keys());  // Items already on the actor (kept on an update)
    this.used = new Set();  // Item uuids already taken by a choice
    this.usedTraits = new Set();  // Trait keys already handed out by a choice
    this.speciesAsiSpent = false;
  }

  /** Item data from a compendium uuid, ready to add to the clone. */
  async itemData(uuid) {
    const doc = await fromUuid(uuid);
    if ( !doc ) return null;
    const data = game.items.fromCompendium(doc, { keepId: false, clearFolder: true });
    data._id = foundry.utils.randomID();
    foundry.utils.setProperty(data, "_stats.compendiumSource", uuid);
    foundry.utils.setProperty(data, "flags.dnd5e.sourceId", uuid);
    return data;
  }

  /** Add an item with advancement and apply its flows up to the actor's current level. */
  async addItem(data) {
    this.clone.updateSource({ items: [data] });
    const item = this.clone.items.get(data._id);
    const level = this.clone.system.details.level ?? 0;
    for ( let l = 0; l <= level; l++ ) await this.applyLevel(item, l);
    return item;
  }

  /** Add a class and level it up one level at a time. */
  async addClass(data, levels, classIndex) {
    foundry.utils.setProperty(data, "system.levels", 0);
    if ( !this.clone.system.details.originalClass ) this.clone.updateSource({ "system.details.originalClass": data._id });
    this.clone.updateSource({ items: [data] });
    const classItem = this.clone.items.get(data._id);
    this.classIndex = classIndex;
    for ( let classLevel = 1; classLevel <= levels; classLevel++ ) {
      const characterLevel = (this.clone.system.details.level ?? 0) + 1;
      classItem.updateSource({ "system.levels": classLevel });
      this.clone.reset();
      const race = this.clone.system.details.race instanceof Item ? this.clone.system.details.race : null;
      const others = this.clone.items.contents.filter(i => !["class", "subclass", "race"].includes(i.type) && !this.kept.has(i.id));
      const plan = [[race, characterLevel], [classItem, classLevel]];
      if ( classItem.subclass ) plan.push([classItem.subclass, classLevel]);
      for ( const item of others ) {
        const root = item.system.advancementRootItem;
        if ( ["class", "subclass"].includes(root?.type) && item.system.advancementClassLinked ) {
          if ( (root.class ?? root) !== classItem ) continue;
          plan.push([item, classLevel]);
        } else plan.push([item, characterLevel]);
      }
      for ( const [item, level] of plan ) if ( item ) await this.applyLevel(item, level);
    }
    this.clone.reset();
    return classItem;
  }

  /** Apply every advancement an item has at one level, then catch up any items those added. */
  async applyLevel(item, level) {
    const ids = (item?.advancement?.byLevel?.[level] ?? []).filter(a => a.appliesToClass).map(a => a.id);
    for ( const advId of ids ) {
      // Look the advancement up again each time: resetting the clone prepares fresh instances.
      const advancement = item.advancement.byId?.[advId] ?? item.advancement.byLevel[level].find(a => a.id === advId);
      if ( !advancement ) continue;
      const before = new Set(this.clone.items.keys());
      try {
        await this.apply(advancement, level);
      } catch(err) {
        console.warn(`${MODULE_ID} | Import: ${advancement.constructor.name} on ${item.name} failed`, err);
        this.openChoice(advancement, level);
      }
      this.clone.reset();
      // Only the items this step added: anything they add in turn is caught up inside their own catch-up.
      const newIds = Array.from(this.clone.items.keys()).filter(id => !before.has(id));
      for ( const id of newIds ) {
        const added = this.clone.items.get(id);
        if ( !added?.hasAdvancement || (added.type === "class") ) continue;
        const top = this.levelFor(added);
        for ( let l = 0; l <= top; l++ ) await this.applyLevel(added, l);
      }
    }
  }

  /** The level an item added mid-way has to catch up to. */
  levelFor(item) {
    if ( item.type === "subclass" ) return item.class?.system.levels ?? 0;
    const root = item.system.advancementRootItem;
    if ( ["class", "subclass"].includes(root?.type) && item.system.advancementClassLinked ) {
      return (root.class ?? root).system.levels ?? 0;
    }
    return this.clone.system.details.level ?? 0;
  }

  /** Work out the answer for one advancement and apply it. */
  async apply(advancement, level) {
    const type = advancement.type ?? advancement.constructor.typeName;
    const item = advancement.item;
    switch ( type ) {
      case "HitPoints": {
        const hp = this.char.classes?.[this.classIndex]?.hitPoints?.[level - 1];
        const value = Number.isFinite(Number(hp)) && (hp !== null) ? Number(hp)
          : ((level === 1) && item.isOriginalClass) ? "max" : "avg";
        return advancement.apply(level, { [level]: value });
      }
      case "AbilityScoreImprovement": return this.applyASI(advancement, level);
      case "Trait": return this.applyTrait(advancement, level);
      case "ItemGrant": return this.applyGrant(advancement, level);
      case "ItemChoice": return this.applyChoice(advancement, level);
      case "Subclass": {
        const id = this.char.classes?.[this.classIndex]?.subclass;
        const entry = lookup(this.index, id, ["subclass"]);
        if ( entry ) return advancement.apply(level, { uuid: entry.uuid });
        if ( id ) this.report.missing.push(loc("Import.Report.Subclass", { id }));
        return;
      }
      case "Size": return advancement.apply(level, { size: await advancement.automaticApplicationValue(level) || undefined });
      case "ScaleValue": return;
      default: {
        const data = await advancement.automaticApplicationValue(level);
        if ( data ) return advancement.apply(level, data);
        this.openChoice(advancement, level);
      }
    }
  }

  /** Note a choice the file left unanswered, e.g. "Vanguard, level 2: Powers (1/2)". */
  openChoice(advancement, level, progress) {
    const item = advancement.item;
    const where = level > 0 ? loc("Import.AtLevel", { name: item.name, level }) : item.name;
    const what = advancement.configuration?.type === "spell" ? loc("Import.PowerChoice")
      : (advancement.title || advancement.constructor.metadata?.title || advancement.type);
    this.report.open.push(`${where}: ${what}${progress ? ` (${progress})` : ""}`);
  }

  isSpeciesItem(item) {
    if ( item.type === "race" ) return true;
    const entry = this.index.byUuid.get(item._stats?.compendiumSource ?? item.flags?.dnd5e?.sourceId);
    return !!entry && SPECIES_ITEM_PACKS.has(entry.pack) && (item.type === "feat");
  }

  async applyASI(advancement, level) {
    const item = advancement.item;
    const fixed = Object.fromEntries(Object.entries(advancement.configuration.fixed ?? {}).filter(([, v]) => v));
    if ( this.isSpeciesItem(item) ) {
      // With the optional "Tasha's" rule the file's own choices replace the species' fixed increases.
      const tashas = !!this.char.options?.tashas;
      const assignments = tashas ? {} : { ...fixed };
      if ( !this.speciesAsiSpent && !foundry.utils.isEmpty(this.choices.speciesAsi) ) {
        for ( const [k, v] of Object.entries(this.choices.speciesAsi) ) assignments[k] = (assignments[k] ?? 0) + v;
        this.speciesAsiSpent = true;
      }
      return advancement.apply(level, { type: "asi", assignments });
    }
    const classItem = item.type === "class" ? item : item.type === "subclass" ? item.class : null;
    if ( classItem ) {
      const id = classItem.identifier;
      const pick = this.choices.classAsi[id]?.[level];
      if ( pick?.feat ) {
        const entry = lookup(this.index, pick.feat, ["feat"]);
        if ( entry ) return advancement.apply(level, { type: "feat", uuid: entry.uuid });
        this.report.missing.push(loc("Import.Report.Feat", { id: pick.feat }));
        return;
      }
      const assignments = Object.fromEntries(Object.entries(pick ?? {}).filter(([k]) => ABILITIES.includes(k)));
      if ( !foundry.utils.isEmpty(assignments) ) return advancement.apply(level, { type: "asi", assignments });
      if ( !foundry.utils.isEmpty(fixed) ) return advancement.apply(level, { type: "asi", assignments: fixed });
      this.openChoice(advancement, level);
      return;
    }
    if ( !foundry.utils.isEmpty(fixed) ) return advancement.apply(level, { type: "asi", assignments: fixed });
    this.openChoice(advancement, level);
  }

  async applyTrait(advancement, level) {
    const { available } = await advancement.unfulfilledChoices();
    const wanted = advancement.configuration.mode === "expertise"
      ? new Set([...this.choices.expertise].map(k => `skills:${k}`)) : this.choices.traits;
    // Keys chosen under this item's own path on the site come first (a class's skill picks, a species trait's weapon).
    const item = advancement.item;
    const own = this.choices.traitSources?.get(item.identifier)
      ?? this.choices.traitSources?.get(item.system.advancementRootItem?.identifier) ?? new Set();
    const chosen = new Set();
    let unanswered = 0;
    for ( const a of available ) {
      const set = a.choices.asSet();
      const options = [...set].filter(k => wanted.has(k) && !chosen.has(k) && !this.usedTraits.has(k));
      const pick = (set.size === 1) ? set.first() : (options.find(k => own.has(k)) ?? options[0]);
      if ( pick && !chosen.has(pick) ) chosen.add(pick);
      else if ( set.size > 1 ) unanswered++;
    }
    if ( unanswered ) this.openChoice(advancement, level);
    chosen.forEach(k => this.usedTraits.add(k));
    if ( chosen.size ) return advancement.apply(level, { chosen: Array.from(chosen) });
  }

  async applyGrant(advancement, level) {
    const selected = [];
    for ( const { uuid, optional } of advancement.configuration.items ?? [] ) {
      const take = !(advancement.configuration.optional || optional)
        || this.choices.ids.has(this.index.byUuid.get(uuid)?.identifier);
      if ( take ) selected.push(uuid);
    }
    const ability = advancement.configuration.spell?.ability?.first?.();
    return advancement.apply(level, { selected, ability });
  }

  async applyChoice(advancement, level) {
    const count = advancement.configuration.choices?.[level]?.count ?? 0;
    if ( !count ) return;
    const selected = [];
    for ( const { uuid } of advancement.configuration.pool ?? [] ) {
      if ( selected.length >= count ) break;
      if ( this.used.has(uuid) ) continue;
      const id = this.index.byUuid.get(uuid)?.identifier;
      if ( id && this.choices.ids.has(id) ) selected.push(uuid);
    }
    selected.forEach(u => this.used.add(u));
    if ( selected.length < count ) this.openChoice(advancement, level, `${selected.length}/${count}`);
    if ( selected.length ) return advancement.apply(level, { selected });
  }

  /** Write the clone back to the real actor in one go, the way the advancement window finishes. */
  async commit() {
    const updates = this.clone.toObject();
    const items = updates.items.filter(i => !this.actor.items.has(i._id));
    delete updates.items;
    for ( const item of items ) foundry.utils.setProperty(item, `flags.${MODULE_ID}.${IMPORT_FLAG}`, true);
    await this.actor.performBulkUpdate({ actor: updates, create: items },
      { isAdvancement: true, updateOptions: { diff: false, recursive: false } });
  }
}

/* -------------------------------------------- */
/*  The import                                  */
/* -------------------------------------------- */

/**
 * Create a character from an n7.world export.
 * @param {string|object} input        The JSON text or parsed data.
 * @param {object} [options]
 * @param {string} [options.folder]    Folder id for the new actor.
 * @param {boolean} [options.showReport=true]
 * @returns {Promise<{ actor: Actor5e, report: object }>}
 */
export async function importN7Character(input, { folder, showReport = true } = {}) {
  const char = parseN7Character(input);
  const actor = await Actor.implementation.create(baseActorData(char, folder), { renderSheet: false });
  const report = await buildFromN7(actor, char);
  if ( showReport ) await showImportReport(actor, report);
  actor.sheet?.render(true);
  return { actor, report };
}

/** Default choices for updating a sheet that already exists. */
export const UPDATE_DEFAULTS = { keepOwnItems: true, keepArt: true, keepBiography: true, currentStats: true };

/**
 * Bring an existing character up to date with a newer n7.world export, the way the D&D Beyond
 * importer refreshes a sheet: the imported species, background, classes, features, powers and
 * equipment are replaced with what the file has now, and anything added by hand in Foundry stays.
 * @param {Actor5e} actor
 * @param {string|object} input
 * @param {object} [options]                  See UPDATE_DEFAULTS.
 * @param {boolean} [options.keepOwnItems]    Keep items that no import created.
 * @param {boolean} [options.keepArt]         Keep the actor's and token's pictures.
 * @param {boolean} [options.keepBiography]   Keep the biography as written in Foundry.
 * @param {boolean} [options.currentStats]    Take HP, spent resources and credits from the file.
 * @param {boolean} [options.showReport=true]
 * @returns {Promise<{ actor: Actor5e, report: object }>}
 */
export async function updateFromN7(actor, input, options = {}) {
  const opts = { ...UPDATE_DEFAULTS, showReport: true, ...options };
  const char = parseN7Character(input);

  // What goes: everything an import made, and on a sheet built by hand the parts an import rebuilds.
  const wasImported = actor.items.some(i => i.getFlag(MODULE_ID, IMPORT_FLAG));
  const replaced = actor.items.filter(i => {
    if ( ["race", "background", "class", "subclass"].includes(i.type) ) return true;
    if ( i.getFlag(MODULE_ID, IMPORT_FLAG) ) return true;
    if ( !opts.keepOwnItems ) return true;
    // A sheet that was never imported: its ME5e compendium items are what the file now describes.
    const source = i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId ?? "";
    return !wasImported && (source.startsWith(`Compendium.${MODULE_ID}.`) || !!i.flags?.dnd5e?.advancementOrigin);
  });
  // Damage taken in Foundry, kept when the file's current status is not taken.
  const hp = actor.system.attributes.hp;
  const damage = Math.max(0, (hp.max ?? 0) - (hp.value ?? 0));
  // Uses already spent on items that come back, for when the file's current status is not taken.
  const spent = new Map();
  for ( const i of replaced ) {
    const source = i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId;
    if ( source && i.system.uses?.spent ) spent.set(source, i.system.uses.spent);
  }
  if ( replaced.length ) await actor.deleteEmbeddedDocuments("Item", replaced.map(i => i.id), { isAdvancement: true });
  await actor.update(resetActorData(actor, char, opts), { isAdvancement: true });

  const report = await buildFromN7(actor, char, { currentStats: opts.currentStats });
  if ( !opts.currentStats ) await actor.update({
    "system.attributes.hp.value": Math.max(0, (actor.system.attributes.hp.max ?? 0) - damage) });
  if ( !opts.currentStats && spent.size ) {
    const updates = actor.items.filter(i => spent.has(i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId))
      .map(i => ({ _id: i.id, "system.uses.spent": spent.get(i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId) }));
    if ( updates.length ) await actor.updateEmbeddedDocuments("Item", updates);
  }
  if ( opts.showReport ) await showImportReport(actor, report, { updated: true });
  return { actor, report };
}

/**
 * The actor update that clears what advancement is about to set again: ability scores back to the
 * file's base values, proficiencies, hit points, and the description from the file.
 */
export function resetActorData(actor, char, { keepArt = true, keepBiography = true, currentStats = true } = {}) {
  const base = baseActorData(char);
  const update = { name: base.name, "system.details.originalClass": "", "system.attributes.hp.value": 0,
    "system.details.xp.value": base.system.details.xp.value };
  for ( const k of ABILITIES ) {
    update[`system.abilities.${k}.value`] = base.system.abilities[k].value;
    update[`system.abilities.${k}.proficient`] = 0;
  }
  for ( const k of Object.keys(actor.system._source.skills ?? {}) ) update[`system.skills.${k}.value`] = 0;
  for ( const k of Object.keys(actor.system._source.tools ?? {}) ) update[`system.tools.${k}.value`] = 0;
  for ( const t of ["weaponProf", "armorProf", "languages", "dr", "di", "dv", "ci"] ) {
    if ( actor.system._source.traits?.[t] ) update[`system.traits.${t}.value`] = [];
  }
  for ( const [k, v] of Object.entries(base.system.details) ) {
    if ( (k === "biography") || (k === "xp") ) continue;
    update[`system.details.${k}`] = v;
  }
  if ( !keepBiography || !actor.system.details.biography?.value ) update["system.details.biography.value"] = base.system.details.biography.value;
  if ( !keepArt && base.img ) Object.assign(update, { img: base.img, "prototypeToken.texture.src": base.img });
  if ( currentStats ) update["system.currency.cr"] = base.system.currency.cr;
  update[`flags.${MODULE_ID}.importedFrom`] = base.flags[MODULE_ID].importedFrom;
  return update;
}

/**
 * Build the species, background, classes, powers and equipment from the file onto an actor,
 * and set the values that come after advancement.
 * @returns {Promise<object>}  The report.
 */
async function buildFromN7(actor, char, { currentStats = true } = {}) {
  const report = { added: [], missing: [], open: [], notes: [] };
  const index = await buildIndex();
  const choices = readChoices(char);

  // Settings tab extras on the site: proficiencies and expertise added by hand.
  const settings = char.settings ?? {};
  for ( const s of settings.expertise ?? [] ) { const k = skillKey(s); if ( k ) choices.expertise.add(k); }

  try {
    const run = new HeadlessAdvancement(actor, { choices, index, char, report });

    // Species: a species id may be a subspecies, which is a choice on its parent species.
    await addSpecies(run, char.species, report);

    // Background
    if ( char.background ) {
      const entry = lookup(index, char.background, ["background"]);
      if ( entry ) { await run.addItem(await run.itemData(entry.uuid)); report.added.push(entry.name); }
      else report.missing.push(loc("Import.Report.Background", { id: char.background }));
    }

    // Classes, in the order the file lists them (the first is the starting class)
    for ( const [i, cls] of char.classes.entries() ) {
      const entry = lookup(index, cls.id, ["class"]);
      if ( !entry ) { report.missing.push(loc("Import.Report.Class", { id: cls.id })); continue; }
      await run.addClass(await run.itemData(entry.uuid), Math.max(1, Number(cls.levels) || 1), i);
      report.added.push(`${entry.name} ${Math.max(1, Number(cls.levels) || 1)}`);
    }

    // Powers the advancement did not hand out
    const have = new Set(run.clone.items.map(i => i._stats?.compendiumSource ?? i.flags?.dnd5e?.sourceId));
    for ( const p of char.powers ?? [] ) {
      const entry = lookup(index, p.id, ["spell"]);
      if ( !entry ) { report.missing.push(loc("Import.Report.Power", { id: p.id })); continue; }
      if ( have.has(entry.uuid) ) continue;
      const data = await run.itemData(entry.uuid);
      if ( p.klass ) foundry.utils.setProperty(data, "system.sourceClass", p.klass);
      run.clone.updateSource({ items: [data] });
      have.add(entry.uuid);
    }

    // Equipment
    const modsToInstall = [];
    for ( const e of char.equipment ?? [] ) {
      const entry = lookup(index, e.id, ["weapon", "equipment", "consumable", "loot", "tool", "container"]);
      if ( !entry ) { report.missing.push(loc("Import.Report.Item", { id: e.id })); continue; }
      const data = await run.itemData(entry.uuid);
      if ( "equipped" in (data.system ?? {}) || ["weapon", "equipment"].includes(data.type) ) {
        foundry.utils.setProperty(data, "system.equipped", !!e.equipped);
      }
      const qty = Number(e.quantity ?? e.amount);
      if ( Number.isFinite(qty) && qty > 0 ) foundry.utils.setProperty(data, "system.quantity", qty);
      const mods = Array.isArray(e.mods) ? e.mods : Object.values(e.mods ?? {});
      const modIds = mods.map(m => (typeof m === "object" ? m?.id : m)).filter(Boolean);
      if ( modIds.length ) modsToInstall.push({ id: data._id, modIds });
      run.clone.updateSource({ items: [data] });
    }

    // Final ability scores: the file's "other" bonus and overrides on top of what advancement gave.
    run.clone.reset();
    const abilities = {};
    for ( const k of ABILITIES ) {
      const s = char.abilityScores?.[k] ?? {};
      const current = run.clone.system._source.abilities[k]?.value ?? 10;
      const override = Number(s.override);
      abilities[`system.abilities.${k}.value`] = override > 0 ? override : current + (Number(s.other) || 0);
    }
    run.clone.updateSource(abilities);
    applyManualTraits(run.clone, settings);
    for ( const k of choices.expertise ) {
      if ( run.clone.system._source.skills?.[k] ) run.clone.updateSource({ [`system.skills.${k}.value`]: 2 });
    }

    await run.commit();

    // After the commit, with the real items prepared: mods, hit points and the other current values.
    for ( const { id, modIds } of modsToInstall ) {
      const item = actor.items.get(id);
      const mods = [];
      for ( const modId of modIds ) {
        const entry = lookup(index, modId, ["loot"]);
        if ( entry ) mods.push(await fromUuid(entry.uuid));
        else report.missing.push(loc("Import.Report.Mod", { id: modId }));
      }
      if ( item && mods.length ) await installModsQuietly(item, mods.filter(Boolean));
    }
    if ( currentStats ) await actor.update(currentStatsUpdate(actor, char));
  } catch(err) {
    report.notes.push(err.message);
    console.error(`${MODULE_ID} | Import failed partway`, err);
  }
  return report;
}

/** The actor's starting data: name, picture, base ability scores, details and credits. */
export function baseActorData(char, folder) {
  const c = char.characteristics ?? {};
  const abilities = {};
  for ( const k of ABILITIES ) abilities[k] = { value: Number(char.abilityScores?.[k]?.value) || 10 };
  const img = /^https:\/\//i.test(char.image ?? "") ? char.image : undefined;
  const bio = [
    c.appearance && `<h3>${loc("Import.Appearance")}</h3><p>${escape(c.appearance)}</p>`,
    c.backstory && `<h3>${loc("Import.Backstory")}</h3><p>${escape(c.backstory).replace(/\n/g, "<br>")}</p>`,
    char.notes && `<h3>${loc("Import.Notes")}</h3><p>${escape(char.notes).replace(/\n/g, "<br>")}</p>`
  ].filter(Boolean).join("");
  return {
    name: String(char.name || loc("Import.Unnamed")).slice(0, 200),
    type: "character",
    img,
    folder,
    prototypeToken: { name: String(char.name || ""), actorLink: true, disposition: 1, ...(img ? { texture: { src: img } } : {}) },
    system: {
      abilities,
      details: {
        xp: { value: Number(char.experiencePoints?.points) || 0 },
        alignment: c.alignment || "",
        gender: c.gender || "", age: c.age || "", height: c.height || "", weight: c.weight || "",
        hair: c.hair || "", eyes: c.eyes || "", skin: c.skin || "",
        trait: c.personality_traits || "", ideal: c.ideal || "", bond: c.bond || "", flaw: c.flaw || "",
        biography: { value: bio }
      },
      currency: { cr: Number(char.currentStats?.credits) || 0 }
    },
    flags: { [MODULE_ID]: { importedFrom: { site: "n7.world", version: char.meta?.version ?? null } } }
  };
}

/** Proficiencies added by hand on the site's Settings tab, beyond what advancement gave. */
function applyManualTraits(clone, settings) {
  const src = clone.system._source.traits ?? {};
  const add = (path, keys) => {
    if ( !keys.length ) return;
    const current = new Set(foundry.utils.getProperty(src, path) ?? []);
    keys.forEach(k => current.add(k));
    clone.updateSource({ [`system.traits.${path}`]: Array.from(current) });
  };
  add("weaponProf.value", (settings.weapon ?? []).map(camel).filter(k => k in CONFIG.DND5E.weaponProficiencies));
  add("armorProf.value", (settings.armor ?? []).map(a => ARMOR[a] ?? a).filter(k => k in CONFIG.DND5E.armorProficiencies));
  add("dr.value", (settings.damageRes ?? []).filter(k => k in CONFIG.DND5E.damageTypes));
  add("di.value", (settings.damageImm ?? []).filter(k => k in CONFIG.DND5E.damageTypes));
  add("dv.value", (settings.damageVul ?? []).filter(k => k in CONFIG.DND5E.damageTypes));
  add("ci.value", (settings.conditionImm ?? []).filter(k => k in CONFIG.DND5E.conditionTypes));
  for ( const s of settings.skill ?? [] ) {
    const k = skillKey(s);
    if ( k && !(clone.system._source.skills?.[k]?.value >= 1) ) clone.updateSource({ [`system.skills.${k}.value`]: 1 });
  }
  for ( const a of settings.savingThrow ?? [] ) {
    if ( ABILITIES.includes(a) ) clone.updateSource({ [`system.abilities.${a}.proficient`]: 1 });
  }
  for ( const t of settings.tool ?? [] ) {
    const k = toolKey(t);
    if ( k ) clone.updateSource({ [`system.tools.${k}`]: { value: 1, ability: CONFIG.DND5E.tools[k]?.ability ?? "int" } });
  }
  for ( const [key, value] of Object.entries(settings.speeds ?? {}) ) {
    if ( (Number(value) > 0) && (key in CONFIG.DND5E.movementTypes) ) clone.updateSource({ [`system.attributes.movement.${key}`]: Number(value) });
  }
  for ( const [key, value] of Object.entries(settings.senses ?? {}) ) {
    if ( (Number(value) > 0) && (key in CONFIG.DND5E.senses) ) clone.updateSource({ [`system.attributes.senses.ranges.${key}`]: Number(value) });
  }
}

/** Damage, hit dice, power slots and the ME5e trackers the file had in use. */
export function currentStatsUpdate(actor, char) {
  const s = char.currentStats ?? {};
  const hp = actor.system.attributes.hp;
  const update = {
    "system.attributes.hp.value": Math.max(0, (hp.max ?? 0) - (Number(s.hitPointsLost) || 0)),
    "system.attributes.hp.temp": Number(s.tempHp?.value) || null,
    "system.attributes.death.success": Number(s.deathSaves?.successes) || 0,
    "system.attributes.death.failure": Number(s.deathSaves?.failures) || 0,
    "system.attributes.exhaustion": Math.clamp(Number(s.exhaustion) || 0, 0, 6),
    "system.attributes.inspiration": !!s.hasInspiration,
    [`flags.${MODULE_ID}.reputation.paragon`]: Math.clamp(Number(s.paragon) || 0, 0, 100),
    [`flags.${MODULE_ID}.reputation.renegade`]: Math.clamp(Number(s.renegade) || 0, 0, 100),
    [`flags.${MODULE_ID}.tech.spent`]: Number(s.tpUsed) || 0,
    [`flags.${MODULE_ID}.barrier.spent`]: Number(s.barrier?.used) || 0
  };
  (s.psUsed ?? []).forEach((used, i) => {
    const slot = actor.system.spells?.[`spell${i + 1}`];
    if ( slot?.max && used ) update[`system.spells.spell${i + 1}.value`] = Math.max(0, slot.max - Number(used));
  });
  const shields = getShields(actor);
  if ( shields.max ) update[`flags.${MODULE_ID}.shields.value`] = Math.max(0, shields.max - (Number(s.shieldsLost) || 0));
  return update;
}

/** Find the species, or the parent species whose choice offers this subspecies. */
async function addSpecies(run, id, report) {
  if ( !id ) return;
  const index = run.index;
  const race = lookup(index, id, ["race"]);
  if ( race ) {
    await run.addItem(await run.itemData(race.uuid));
    report.added.push(race.name);
    return;
  }
  const sub = (index.byId.get(id) ?? []).filter(e => e.type === "feat" && SPECIES_ITEM_PACKS.has(e.pack));
  if ( sub.length ) {
    const subUuids = new Set(sub.map(e => e.uuid));
    for ( const entry of [...index.byUuid.values()].filter(e => e.type === "race") ) {
      const doc = await fromUuid(entry.uuid);
      const source = doc?._source.system.advancement;
      const offers = (Array.isArray(source) ? source : Object.values(source ?? {}))
        .some(a => (a.configuration?.pool ?? a.configuration?.items ?? []).some(p => subUuids.has(p.uuid)));
      if ( !offers ) continue;
      run.choices.ids.add(id);
      await run.addItem(await run.itemData(entry.uuid));
      report.added.push(`${entry.name} (${sub[0].name})`);
      return;
    }
  }
  report.missing.push(loc("Import.Report.Species", { id }));
}

function escape(text) {
  return String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]);
}

/* -------------------------------------------- */
/*  Dialogs                                     */
/* -------------------------------------------- */

/** Show what came across and what still needs a hand. */
export async function showImportReport(actor, report, { updated = false } = {}) {
  const list = items => items.length
    ? `<ul>${[...new Set(items)].map(i => `<li>${escape(i)}</li>`).join("")}</ul>` : "";
  const sections = [
    `<p>${escape(loc(updated ? "Import.Updated" : "Import.Done", { name: actor.name }))}</p>`,
    report.missing.length && `<h3>${loc("Import.Missing")}</h3><p class="hint">${loc("Import.MissingHint")}</p>${list(report.missing)}`,
    report.open.length && `<h3>${loc("Import.Open")}</h3><p class="hint">${loc("Import.OpenHint")}</p>${list(report.open)}`,
    report.notes.length && `<h3>${loc("Import.Problems")}</h3>${list(report.notes)}`
  ].filter(Boolean).join("");
  return foundry.applications.api.DialogV2.prompt({
    window: { title: loc(updated ? "Import.UpdateReportTitle" : "Import.ReportTitle"), icon: "fa-solid fa-file-import" },
    classes: ["me5e-import-report"],
    position: { width: 460 },
    content: `<div class="me5e-import-report-body">${sections}</div>`,
    ok: { label: loc("Import.OpenSheet"), icon: "fa-solid fa-check" },
    rejectClose: false
  });
}

/** Ask for the file (or pasted text) and import it. */
export async function openImportDialog({ folder } = {}) {
  const content = `
    <p>${loc("Import.Intro")}</p>
    <div class="form-group stacked">
      <label>${loc("Import.File")}</label>
      <input type="file" name="file" accept=".json,application/json">
    </div>
    <div class="form-group stacked">
      <label>${loc("Import.Paste")}</label>
      <textarea name="text" rows="6" placeholder="{ &quot;name&quot;: ... }"></textarea>
    </div>`;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: loc("Import.Title"), icon: "fa-solid fa-file-import" },
    classes: ["me5e-import-dialog"],
    position: { width: 480 },
    content,
    buttons: [{
      action: "import", label: loc("Import.Button"), icon: "fa-solid fa-file-import", default: true,
      callback: async (event, button) => {
        const form = button.form;
        const file = form.elements.file.files?.[0];
        if ( file ) return file.text();
        return form.elements.text.value;
      }
    }, { action: "cancel", label: loc("Import.Cancel"), icon: "fa-solid fa-xmark" }],
    rejectClose: false
  });
  if ( !result || (result === "cancel") || !String(result).trim() ) return null;
  try {
    ui.notifications.info(loc("Import.Working"));
    return await importN7Character(result, { folder });
  } catch(err) {
    ui.notifications.error(err.message);
    return null;
  }
}

/** Ask for a newer file and update this character from it. */
export async function openUpdateDialog(actor) {
  const box = (name, key) => `
    <div class="form-group">
      <label for="me5e-n7-${name}">${loc(`Import.Keep.${key}`)}</label>
      <div class="form-fields"><input type="checkbox" id="me5e-n7-${name}" name="${name}" ${UPDATE_DEFAULTS[name] ? "checked" : ""}></div>
    </div>`;
  const content = `
    <p>${loc("Import.UpdateIntro", { name: escape(actor.name) })}</p>
    <div class="form-group stacked">
      <label>${loc("Import.File")}</label>
      <input type="file" name="file" accept=".json,application/json">
    </div>
    <div class="form-group stacked">
      <label>${loc("Import.Paste")}</label>
      <textarea name="text" rows="4" placeholder="{ &quot;name&quot;: ... }"></textarea>
    </div>
    <fieldset class="me5e-import-options"><legend>${loc("Import.Options")}</legend>
      ${box("keepOwnItems", "OwnItems")}${box("currentStats", "CurrentStats")}${box("keepBiography", "Biography")}${box("keepArt", "Art")}
    </fieldset>`;
  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: loc("Import.UpdateTitle", { name: actor.name }), icon: "fa-solid fa-arrows-rotate" },
    classes: ["me5e-import-dialog"],
    position: { width: 480 },
    content,
    buttons: [{
      action: "update", label: loc("Import.UpdateButton"), icon: "fa-solid fa-arrows-rotate", default: true,
      callback: async (event, button) => {
        const form = button.form;
        const file = form.elements.file.files?.[0];
        const text = file ? await file.text() : form.elements.text.value;
        const options = {};
        for ( const k of Object.keys(UPDATE_DEFAULTS) ) options[k] = !!form.elements[k]?.checked;
        return { text, options };
      }
    }, { action: "cancel", label: loc("Import.Cancel"), icon: "fa-solid fa-xmark" }],
    rejectClose: false
  });
  if ( !result?.text?.trim?.() ) return null;
  try {
    ui.notifications.info(loc("Import.Working"));
    return await updateFromN7(actor, result.text, result.options);
  } catch(err) {
    ui.notifications.error(err.message);
    return null;
  }
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

export function registerImporter() {
  Hooks.on("renderActorDirectory", (app, html) => {
    const root = html instanceof HTMLElement ? html : html?.[0];
    if ( !root || root.querySelector(".me5e-n7-import") ) return;
    if ( !game.user.can("ACTOR_CREATE") ) return;
    const actions = root.querySelector(".directory-header .header-actions");
    if ( !actions ) return;
    const row = document.createElement("div");
    row.className = "header-actions action-buttons flexrow me5e-n7-import-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "me5e-n7-import";
    button.innerHTML = `<i class="fa-solid fa-file-import" inert></i><span></span>`;
    button.querySelector("span").textContent = loc("Import.Directory");
    button.dataset.tooltip = loc("Import.DirectoryHint");
    button.addEventListener("click", () => openImportDialog());
    row.append(button);
    actions.after(row);
  });

  // "Update from n7.world" in a character sheet's header menu.
  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    const actor = app.document;
    if ( (actor?.type !== "character") || !actor.isOwner || controls.some(c => c.action === "me5eN7Update") ) return;
    try {
      app.options.actions ??= {};
      app.options.actions.me5eN7Update ??= function() { return openUpdateDialog(this.document); };
    } catch(err) { /* onClick below still works */ }
    controls.push({ icon: "fa-solid fa-arrows-rotate", label: "ME5E.Import.UpdateControl", action: "me5eN7Update",
      onClick: () => openUpdateDialog(actor), visible: true });
  });
}
