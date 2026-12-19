/*
 * Charactermancer: a guided, step-by-step character builder for dnd5e worlds.
 *
 * Shared by the ME5e, Delvebound and Wands & Wizards modules: keep the copies in me5e/scripts, delvebound/scripts and
 * wands-and-wizards/scripts the same.
 * Everything that differs between them (compendiums, words, extra steps, theme, currency) comes in through the
 * config passed to registerCharactermancer() from each module's charactermancer-config.mjs.
 *
 * The builder only makes choices that dnd5e's own advancement windows don't: name and portrait, species, class,
 * background (and extra picks such as a birthsign), ability scores, starting gear and money, and the character's story.
 * When you press Create it makes the character, then hands each picked item to dnd5e's advancement manager, so skill,
 * trait, ability increase, subclass, hit point and feature choices are made exactly as when dropping the item on a
 * sheet. Afterwards it offers the class's spells or powers from its spell list.
 */

const { ApplicationV2 } = foundry.applications.api;

/** English words. A module can translate any of them with `<prefix>.CM.<key>` or override them in its config. */
export const CM_STRINGS = {
  Title: "Charactermancer",
  Open: "Charactermancer",
  OpenHint: "Build a character step by step",
  Back: "Back",
  Next: "Next",
  Create: "Create Character",
  Finish: "Finish",
  Skip: "Skip",
  Cancel: "Cancel",
  Search: "Search...",
  ShowHomebrew: "Show homebrew",
  World: "World",
  None: "None",
  Required: "Required",
  Optional: "Optional",
  Pick: "Pick one from the list to see it here.",
  Level: "Level",
  StartingLevel: "Starting level",
  // Steps
  StepIdentity: "Identity",
  StepSpecies: "Species",
  StepClass: "Class",
  StepBackground: "Background",
  StepAbilities: "Abilities",
  StepEquipment: "Equipment",
  StepStory: "Story",
  StepReview: "Review",
  StepPowers: "Spells",
  // Identity
  Name: "Name",
  NamePlaceholder: "Character name",
  Portrait: "Portrait",
  Token: "Token image",
  TokenSame: "Use the portrait for the token",
  Browse: "Browse",
  RandomName: "Random name",
  Gender: "Gender",
  Age: "Age",
  Height: "Height",
  Weight: "Weight",
  Eyes: "Eyes",
  Hair: "Hair",
  Skin: "Skin",
  Faith: "Faith",
  Alignment: "Alignment",
  Appearance: "Appearance",
  // Species / class / background
  Variants: "Variants",
  Size: "Size",
  Speed: "Speed",
  Senses: "Senses",
  AbilityIncreases: "Ability increases",
  ChooseIncreases: "{n} points to place as you like",
  Traits: "Traits",
  Grants: "Grants",
  HitDie: "Hit die",
  PrimaryAbility: "Primary ability",
  Saves: "Saving throws",
  Skills: "Skills",
  SkillChoice: "Choose {n} from {list}",
  Armor: "Armor",
  Weapons: "Weapons",
  Tools: "Tools",
  Languages: "Languages",
  Spellcasting: "Spellcasting",
  SubclassAt: "Subclass at level {n}",
  Features: "Features",
  StartingEquipment: "Starting equipment",
  Wealth: "Starting wealth",
  NoBackground: "No background",
  // Abilities
  Method: "Method",
  MethodArray: "Standard Array",
  MethodPointBuy: "Point Buy",
  MethodRoll: "Roll 4d6",
  MethodManual: "Manual",
  Base: "Base",
  Bonus: "Bonus",
  Total: "Total",
  Mod: "Mod",
  PointsLeft: "Points left: {n} of {max}",
  RollAll: "Roll all six",
  Reroll: "Roll again",
  Assign: "Assign...",
  AbilityHint: "Fixed bonuses from your picks are shown. Bonuses you choose yourself are placed in the next windows.",
  // Equipment
  Package: "From your {source}",
  TakeEquipment: "Take the equipment",
  TakeWealth: "Take {formula} instead",
  Roll: "Roll",
  Money: "Money",
  Shop: "Shop",
  ShopHint: "Buy extra gear with the money you start with.",
  Cart: "Your purchases",
  Remaining: "Left to spend",
  Buy: "Buy",
  Remove: "Remove",
  Free: "free",
  Overspent: "That costs more than you have left.",
  ChooseItem: "Choose an item...",
  NoEquipment: "No starting equipment is listed.",
  // Story
  PersonalityTraits: "Personality traits",
  Ideals: "Ideals",
  Bonds: "Bonds",
  Flaws: "Flaws",
  Backstory: "Backstory",
  // Review
  ReviewHint: "When you press Create, the character is made and dnd5e's advancement windows open for each pick so you can make their choices (skills, ability increases, subclass, hit points, features). Close one to skip it.",
  Ready: "Ready to create",
  Missing: "Missing: {list}",
  // Build
  Building: "Building {name}...",
  Applying: "Applying {item}",
  SkippedAdvancement: "You closed the window for {item}, so it was not added.",
  Done: "{name} is ready.",
  OnSheet: "On the sheet",
  OnSheetHint: "This is already on the character, so it is kept as it is. Pick another to add that one too.",
  KeptOnSheet: "{item} is already on the sheet",
  // Powers
  PowersHint: "Pick the {spells} your character knows or has prepared. Your class's list is shown, up to the highest level you can cast.",
  PowersGuide: "Guide: {list}",
  Cantrips: "Cantrips",
  KnownCount: "{n} known",
  PreparedCount: "{n} prepared",
  CantripCount: "{n} cantrips",
  CantripLimit: "Your class allows {n} new cantrips here. Unselect one to pick another.",
  KnownLimit: "Your class allows {n} new levelled spells here. Unselect one to pick another.",
  PowersPicked: "{n} picked",
  ShowAllLevels: "Show every level",
  NoSpellList: "This class has no list to pick from.",
  LevelN: "Level {n}",
  // Level up
  LevelUp: "Level Up",
  LevelUpTitle: "Level Up: {name}",
  CharacterLevel: "Character level {n}",
  GestaltLevel: "Gestalt level {n}",
  Experience: "XP {xp} / {next}",
  ExperienceReady: "Enough XP for level {n}",
  LevelClass: "{name} {from} → {to}",
  LevelClassHint: "Gain a level in this class.",
  LevelBoth: "Level Up Both",
  LevelBothHint: "Gestalt: every class gains a level together, in one window ({from} → {to}).",
  CatchUp: "Catch Up",
  CatchUpHint: "Bring the classes that are behind up to gestalt level {n}.",
  AddClass: "Add a class",
  AddClassHint: "Multiclass into a new class. With gestalt rules on, you are asked whether it is a multiclass or a gestalt class.",
  AddClassGestalt: "This character is gestalt, so the new class is added as a gestalt class.",
  AddClassButton: "Add {name}",
  AtMax: "Already at the highest level.",
  Waiting: "Finish the level-up window",
  WaitingHint: "Make your choices in dnd5e's level-up window. When it is done, you can pick new {spells} here. If you closed it, go back.",
  Continue: "Continue",
  NewPowers: "New {spells}",
  AlreadyKnown: "Spells you already have are not listed.",
  // Permissions
  NoPermission: "You don't have permission to create characters. Ask the GM to make a blank character for you and open the Charactermancer from its sheet.",
  AlreadyBuilt: "This character already has a class. The Charactermancer builds new characters."
};

const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_BUY = { budget: 27, min: 8, max: 15, cost: { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 } };
const PHYSICAL_TYPES = new Set(["weapon", "equipment", "consumable", "tool", "loot", "container"]);

/** Escape text for HTML. */
function esc(value) {
  return foundry.utils.escapeHTML(String(value ?? ""));
}

/** Pick out the "Khajiit" in "Khajiit (Ohmes)". */
function baseName(name) {
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(name ?? "");
  return m ? { base: m[1], variant: m[2] } : { base: name, variant: "" };
}

function advancementsOf(doc) {
  const adv = doc?.system?.advancement;
  if ( !adv ) return [];
  if ( Array.isArray(adv) ) return adv;
  if ( typeof adv.values === "function" ) return Array.from(adv.values());
  return Object.values(adv);
}

function cfgOf(adv) {
  return adv?.configuration ?? {};
}

/* -------------------------------------------- */

export class Charactermancer extends ApplicationV2 {
  /**
   * @param {object} config       The module's Charactermancer config.
   * @param {object} [options]
   * @param {Actor} [options.actor]  A blank character to build into, instead of making a new one.
   */
  constructor(config, options = {}) {
    const { actor = null, mode = "create", ...rest } = options;
    const levelUp = mode === "levelup";
    super({
      id: `${config.moduleId}-charactermancer${actor ? `-${actor.id}` : ""}`,
      classes: ["charactermancer", ...(config.cssClasses ?? [])],
      window: {
        title: levelUp ? (config.strings?.LevelUp ?? CM_STRINGS.LevelUp) : (config.strings?.Title ?? CM_STRINGS.Title),
        icon: levelUp ? "fa-solid fa-angles-up" : (config.icon ?? "fa-solid fa-user-plus"), resizable: true
      },
      position: { width: levelUp ? 980 : 1040, height: levelUp ? 700 : 760 },
      ...rest
    });
    this.cm = config;
    this.actor = actor;
    this.mode = mode;
    this.stepIndex = 0;
    // Create: plan -> building -> powers -> done. Level up: levelup -> waiting -> powers -> done.
    this.phase = levelUp ? "levelup" : "plan";
    this.indexes = {};
    this.docs = new Map();
    this.cmState = this.#initialState();
    this.onSheet = new Map();
    if ( actor && !levelUp ) this.#adoptExisting();
    this.filters = { homebrew: config.showHomebrewDefault ?? true, search: {} };
  }

  static DEFAULT_OPTIONS = {
    tag: "div",
    actions: {
      cmStep: Charactermancer.#onStep,
      cmBack: Charactermancer.#onBack,
      cmNext: Charactermancer.#onNext,
      cmPick: Charactermancer.#onPick,
      cmBrowse: Charactermancer.#onBrowse,
      cmMethod: Charactermancer.#onMethod,
      cmPointBuy: Charactermancer.#onPointBuy,
      cmRoll: Charactermancer.#onRoll,
      cmRollWealth: Charactermancer.#onRollWealth,
      cmBuy: Charactermancer.#onBuy,
      cmUnbuy: Charactermancer.#onUnbuy,
      cmRandomName: Charactermancer.#onRandomName,
      cmCreate: Charactermancer.#onCreate,
      cmFinish: Charactermancer.#onFinish,
      cmToggleSpell: Charactermancer.#onToggleSpell,
      cmLevelClass: Charactermancer.#onLevelClass,
      cmLevelBoth: Charactermancer.#onLevelBoth,
      cmCatchUp: Charactermancer.#onCatchUp,
      cmAddClass: Charactermancer.#onAddClass,
      cmContinue: Charactermancer.#onContinue,
      cmBackToLevelUp: Charactermancer.#onBackToLevelUp
    }
  };

  /* -------------------------------------------- */
  /*  State                                       */
  /* -------------------------------------------- */

  #initialState() {
    const a = this.actor;
    const d = a?.system?.details ?? {};
    return {
      name: a?.name && !/^New Actor/i.test(a.name) ? a.name : "",
      img: a && a.img !== CONST.DEFAULT_TOKEN && !a.img?.includes("mystery-man") ? a.img : "",
      tokenImg: "",
      tokenSame: true,
      level: 1,
      details: {
        gender: d.gender ?? "", age: d.age ?? "", height: d.height ?? "", weight: d.weight ?? "",
        eyes: d.eyes ?? "", hair: d.hair ?? "", skin: d.skin ?? "", faith: d.faith ?? "", alignment: d.alignment ?? ""
      },
      picks: {},
      abilities: {
        method: this.cm.defaultAbilityMethod ?? "array",
        assign: Object.fromEntries(ABILITY_KEYS.map(k => [k, null])),
        pointBuy: Object.fromEntries(ABILITY_KEYS.map(k => [k, 8])),
        manual: Object.fromEntries(ABILITY_KEYS.map(k => [k, 10])),
        rolls: []
      },
      equipment: { choice: {}, item: {}, takeWealth: {}, wealth: {}, cart: [] },
      story: { trait: "", ideal: "", bond: "", flaw: "", appearance: d.appearance ?? "", biography: "" },
      spells: new Set()
    };
  }

  /**
   * Building on a character that already has some of its picks (a house or species dropped on the sheet, scores typed
   * in): those items count as picked and are kept, and the scores carry over as Manual.
   */
  #adoptExisting() {
    const actor = this.actor;
    for ( const step of this.steps.filter(st => st.kind === "pick") ) {
      const item = actor.items.find(i => step.types.includes(i.type) && (!step.filter || step.filter(i)));
      if ( !item ) continue;
      this.cmState.picks[step.id] = item.uuid;
      this.docs.set(item.uuid, item);
      this.onSheet.set(step.id, item);
    }
    const abilities = actor.system?.abilities ?? {};
    if ( ABILITY_KEYS.some(k => (abilities[k]?.value ?? 10) !== 10) ) {
      this.cmState.abilities.method = "manual";
      for ( const k of ABILITY_KEYS ) this.cmState.abilities.manual[k] = abilities[k]?.value ?? 10;
    }
  }

  /** Is this pick an item the character already has? */
  isOnSheet(uuid) {
    return !!uuid && [...this.onSheet.values()].some(i => i.uuid === uuid);
  }

  /** Text for a key: the module's override, then its lang file, then English. */
  t(key, data) {
    let text = this.cm.strings?.[key];
    if ( text === undefined ) {
      const id = `${this.cm.prefix}.CM.${key}`;
      text = game.i18n.has(id) ? game.i18n.localize(id) : (CM_STRINGS[key] ?? key);
    }
    if ( data ) text = text.replace(/\{(\w+)\}/g, (m, k) => (k in data ? data[k] : m));
    return text;
  }

  /** The steps before Create, with the module's extra steps after background. */
  get steps() {
    const extra = (this.cm.extraSteps ?? []).map(s => ({ ...s, kind: "pick" }));
    // An optional pick with nothing to pick from (no compendiums, no world items, nothing on the sheet) is left out.
    const empty = st => !st.required && !(st.packs ?? []).length && !this.onSheet?.has(st.id)
      && ((st.includeWorld === false) || !(game.items ?? []).some(i => st.types.includes(i.type)));
    return [
      { id: "identity", label: this.t("StepIdentity"), icon: "fa-solid fa-id-card" },
      { id: "species", label: this.t("StepSpecies"), icon: "fa-solid fa-dna", kind: "pick", ...this.cm.species, required: true },
      { id: "class", label: this.t("StepClass"), icon: "fa-solid fa-shield-halved", kind: "pick", ...this.cm.classes, required: true },
      { id: "background", label: this.t("StepBackground"), icon: "fa-solid fa-scroll", kind: "pick", ...this.cm.backgrounds, required: false },
      ...extra,
      { id: "abilities", label: this.t("StepAbilities"), icon: "fa-solid fa-dice-d20" },
      { id: "equipment", label: this.t("StepEquipment"), icon: "fa-solid fa-suitcase" },
      { id: "story", label: this.t("StepStory"), icon: "fa-solid fa-feather" },
      { id: "review", label: this.t("StepReview"), icon: "fa-solid fa-check-double" }
    ].filter(st => (st.kind !== "pick") || !empty(st));
  }

  get step() {
    return this.steps[this.stepIndex];
  }

  /** The picked document for a step, if it is loaded. */
  picked(stepId) {
    const uuid = this.cmState.picks[stepId];
    return uuid ? this.docs.get(uuid) ?? null : null;
  }

  /* -------------------------------------------- */
  /*  Data loading                                */
  /* -------------------------------------------- */

  /** Index entries for a pick step: its compendiums (and matching world items), filtered by type. */
  async loadIndex(step) {
    if ( this.indexes[step.id] ) return this.indexes[step.id];
    const fields = ["system.identifier", "system.type.value", "system.type.subtype", "system.source", "img"];
    const entries = [];
    for ( const packId of step.packs ?? [] ) {
      const pack = game.packs.get(packId);
      if ( !pack || !pack.visible ) continue;
      const index = await pack.getIndex({ fields });
      const homebrew = (step.homebrewPacks ?? this.cm.homebrewPacks ?? []).includes(packId);
      for ( const e of index ) {
        if ( !step.types.includes(e.type) ) continue;
        if ( step.filter && !step.filter(e) ) continue;
        entries.push({ uuid: e.uuid ?? `Compendium.${packId}.Item.${e._id}`, name: e.name, img: e.img, type: e.type,
          source: pack.metadata.label, homebrew, entry: e });
      }
    }
    if ( step.includeWorld !== false ) {
      for ( const item of game.items ?? [] ) {
        if ( !step.types.includes(item.type) || !item.visible ) continue;
        if ( step.filter && !step.filter(item) ) continue;
        entries.push({ uuid: item.uuid, name: item.name, img: item.img, type: item.type, source: this.t("World"),
          homebrew: false, entry: item });
      }
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
    this.indexes[step.id] = entries;
    return entries;
  }

  async loadDoc(uuid) {
    if ( !uuid ) return null;
    if ( this.docs.has(uuid) ) return this.docs.get(uuid);
    const doc = await fromUuid(uuid);
    if ( doc ) this.docs.set(uuid, doc);
    return doc;
  }

  /* -------------------------------------------- */
  /*  Rendering                                   */
  /* -------------------------------------------- */

  async _prepareContext() {
    const step = this.step;
    if ( (this.phase === "plan") && step?.kind === "pick" ) await this.loadIndex(step);
    // Keep every pick loaded, for the summary and the ability bonuses.
    for ( const uuid of Object.values(this.cmState.picks) ) await this.loadDoc(uuid);
    if ( this.phase === "plan" && step?.id === "equipment" ) await this.#prepareEquipment();
    if ( this.phase === "powers" ) await this.#preparePowers();
    if ( this.phase === "levelup" ) await this.loadIndex(this.#classStep());
    return {};
  }

  async _renderHTML() {
    const html = document.createElement("div");
    html.className = "cm-root";
    if ( this.phase === "building" ) html.innerHTML = this.#buildingHTML();
    else if ( this.phase === "powers" ) html.innerHTML = await this.#powersHTML();
    else if ( this.phase === "levelup" ) html.innerHTML = await this.#levelUpHTML();
    else if ( this.phase === "waiting" ) html.innerHTML = this.#waitingHTML();
    else html.innerHTML = `${this.#railHTML()}<section class="cm-body cm-step-${this.step.id}">${await this.#stepHTML()}</section>${this.#footerHTML()}`;
    return html;
  }

  _replaceHTML(result, content) {
    const scroll = {};
    for ( const el of content.querySelectorAll("[data-cm-scroll]") ) scroll[el.dataset.cmScroll] = el.scrollTop;
    content.replaceChildren(result);
    for ( const el of content.querySelectorAll("[data-cm-scroll]") ) {
      if ( scroll[el.dataset.cmScroll] ) el.scrollTop = scroll[el.dataset.cmScroll];
    }
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    this.cm.applyTheme?.(this.element);
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    this.cm.onRender?.(root, this);
    // Plain inputs write straight into state; only some of them need a re-render.
    root.querySelectorAll("[data-cm-field]").forEach(input => {
      input.addEventListener("change", ev => this.#onField(ev));
    });
    root.querySelectorAll("[data-cm-live]").forEach(input => {
      input.addEventListener("input", ev => {
        foundry.utils.setProperty(this.cmState, ev.currentTarget.dataset.cmField, ev.currentTarget.value);
        this.#refreshNav();
      });
    });
    root.querySelectorAll("[data-cm-search]").forEach(input => {
      input.addEventListener("input", ev => this.#filterList(ev.currentTarget));
      this.#filterList(input);
    });
    root.querySelectorAll("[data-cm-homebrew]").forEach(input => {
      input.addEventListener("change", ev => {
        this.filters.homebrew = ev.currentTarget.checked;
        this.render();
      });
    });
    root.querySelectorAll("img[data-cm-edit]").forEach(img => img.addEventListener("click", () => {
      Charactermancer.#onBrowse.call(this, null, img);
    }));
  }

  #railHTML() {
    const steps = this.steps.map((s, i) => {
      const cls = [i === this.stepIndex ? "active" : "", this.#stepDone(s) ? "done" : "", this.#stepBlocked(i) ? "blocked" : ""].join(" ");
      return `<button type="button" class="cm-rail-step ${cls}" data-action="cmStep" data-index="${i}" ${this.#stepBlocked(i) ? "disabled" : ""}>
        <span class="cm-rail-num">${i + 1}</span><i class="${s.icon}"></i><span class="cm-rail-label">${esc(s.label)}</span></button>`;
    }).join("");
    return `<nav class="cm-rail">${steps}</nav>`;
  }

  #footerHTML() {
    const s = this.cmState;
    const chip = (id, icon) => {
      const doc = this.picked(id);
      return doc ? `<span class="cm-chip"><i class="${icon}"></i>${esc(doc.name)}</span>` : "";
    };
    const extra = (this.cm.extraSteps ?? []).map(x => chip(x.id, x.icon)).join("");
    const last = this.stepIndex === this.steps.length - 1;
    const ok = this.#stepValid(this.step);
    return `<footer class="cm-footer">
      <div class="cm-summary">
        ${s.name ? `<span class="cm-chip cm-chip-name">${esc(s.name)}</span>` : ""}
        <span class="cm-chip"><i class="fa-solid fa-signal"></i>${esc(this.t("Level"))} ${s.level}</span>
        ${chip("species", "fa-solid fa-dna")}${chip("class", "fa-solid fa-shield-halved")}${chip("background", "fa-solid fa-scroll")}${extra}
      </div>
      <div class="cm-nav">
        <button type="button" data-action="cmBack" ${this.stepIndex === 0 ? "disabled" : ""}><i class="fa-solid fa-chevron-left"></i> ${esc(this.t("Back"))}</button>
        ${last
          ? `<button type="button" class="cm-primary" data-action="cmCreate" ${this.#missing().length ? "disabled" : ""}><i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(this.t("Create"))}</button>`
          : `<button type="button" class="cm-primary" data-action="cmNext" ${ok ? "" : "disabled"}>${esc(this.t("Next"))} <i class="fa-solid fa-chevron-right"></i></button>`}
      </div>
    </footer>`;
  }

  async #stepHTML() {
    const step = this.step;
    if ( step.kind === "pick" ) return this.#pickHTML(step);
    switch ( step.id ) {
      case "identity": return this.#identityHTML();
      case "abilities": return this.#abilitiesHTML();
      case "equipment": return this.#equipmentHTML();
      case "story": return this.#storyHTML();
      case "review": return this.#reviewHTML();
    }
    return "";
  }

  /* -------------------------------------------- */
  /*  Validation                                  */
  /* -------------------------------------------- */

  #stepValid(step) {
    const s = this.cmState;
    switch ( step.id ) {
      case "identity": return !!s.name.trim();
      case "abilities": return this.#abilitiesValid();
      case "equipment": return this.#cartTotal() <= this.#moneyTotal() + 1e-6 || game.user.isGM;
    }
    if ( step.kind === "pick" && step.required ) return !!s.picks[step.id];
    return true;
  }

  #stepDone(step) {
    if ( step.kind === "pick" ) return !!this.cmState.picks[step.id];
    if ( step.id === "review" ) return false;
    return this.#stepValid(step) && this.steps.indexOf(step) < this.stepIndex;
  }

  /** A step can be visited once every required step before it is done. */
  #stepBlocked(index) {
    return this.steps.slice(0, index).some(s => !this.#stepValid(s));
  }

  #missing() {
    return this.steps.filter(s => s.id !== "review" && !this.#stepValid(s)).map(s => s.label);
  }

  /* -------------------------------------------- */
  /*  Identity                                    */
  /* -------------------------------------------- */

  #identityHTML() {
    const s = this.cmState;
    const img = s.img || "icons/svg/mystery-man.svg";
    const field = (key, label, value, extra = "") => `<label class="cm-field"><span>${esc(label)}</span>
      <input type="text" data-cm-field="${key}" value="${esc(value)}" ${extra}></label>`;
    const d = s.details;
    const levels = Array.fromRange(20, 1).map(n => `<option value="${n}" ${n === s.level ? "selected" : ""}>${n}</option>`).join("");
    const detailFields = (this.cm.detailFields ?? ["gender", "age", "height", "weight", "eyes", "hair", "skin", "faith", "alignment"])
      .map(k => field(`details.${k}`, this.t(k.charAt(0).toUpperCase() + k.slice(1)), d[k] ?? "")).join("");
    return `<div class="cm-identity">
      <div class="cm-portrait-col">
        <figure class="cm-portrait"><img src="${esc(img)}" data-cm-edit="img" alt=""></figure>
        <button type="button" data-action="cmBrowse" data-target="img"><i class="fa-solid fa-image"></i> ${esc(this.t("Portrait"))}</button>
        <label class="cm-check"><input type="checkbox" data-cm-field="tokenSame" ${s.tokenSame ? "checked" : ""}> ${esc(this.t("TokenSame"))}</label>
        ${s.tokenSame ? "" : `<figure class="cm-token"><img src="${esc(s.tokenImg || img)}" data-cm-edit="tokenImg" alt=""></figure>
          <button type="button" data-action="cmBrowse" data-target="tokenImg"><i class="fa-solid fa-circle-user"></i> ${esc(this.t("Token"))}</button>`}
      </div>
      <div class="cm-identity-fields">
        <div class="cm-name-row">
          <label class="cm-field cm-name"><span>${esc(this.t("Name"))} <em>${esc(this.t("Required"))}</em></span>
            <input type="text" data-cm-field="name" data-cm-live value="${esc(s.name)}" placeholder="${esc(this.t("NamePlaceholder"))}" autofocus></label>
          ${this.cm.nameTables?.length ? `<button type="button" class="cm-icon-btn" data-action="cmRandomName" data-tooltip="${esc(this.t("RandomName"))}"><i class="fa-solid fa-dice"></i></button>` : ""}
          <label class="cm-field cm-level"><span>${esc(this.t("StartingLevel"))}</span><select data-cm-field="level">${levels}</select></label>
        </div>
        <div class="cm-grid">${detailFields}</div>
        ${this.cm.identityNote ? `<p class="cm-hint">${esc(this.cm.identityNote)}</p>` : ""}
      </div>
    </div>`;
  }

  /* -------------------------------------------- */
  /*  Pick steps                                  */
  /* -------------------------------------------- */

  async #pickHTML(step) {
    const entries = (this.indexes[step.id] ?? []).filter(e => this.filters.homebrew || !e.homebrew || (this.cmState.picks[step.id] === e.uuid));
    const chosen = this.cmState.picks[step.id];
    const anyHomebrew = (this.indexes[step.id] ?? []).some(e => e.homebrew);

    // Group variants ("Khajiit (Ohmes)") under their base name.
    const groups = new Map();
    for ( const e of entries ) {
      const key = step.groupVariants === false ? e.name : baseName(e.name).base;
      if ( !groups.has(key) ) groups.set(key, []);
      groups.get(key).push(e);
    }
    const row = (e, variant = false) => `<li class="cm-item ${e.uuid === chosen ? "selected" : ""} ${variant ? "cm-variant" : ""}"
        data-action="cmPick" data-step="${step.id}" data-uuid="${esc(e.uuid)}" data-search="${esc(e.name.toLowerCase())}">
        <img src="${esc(e.img || "icons/svg/item-bag.svg")}" alt=""><span class="cm-item-name">${esc(variant ? (baseName(e.name).variant || e.name) : e.name)}</span>
        ${e.homebrew ? `<span class="cm-tag">${esc(e.source)}</span>` : ""}</li>`;
    let list = "";
    for ( const [name, group] of groups ) {
      if ( group.length === 1 ) list += row(group[0]);
      else {
        list += `<li class="cm-group" data-search="${esc(group.map(g => g.name.toLowerCase()).join(" "))}"><span>${esc(name)}</span><small>${group.length} ${esc(this.t("Variants").toLowerCase())}</small></li>`;
        list += group.map(g => row(g, true)).join("");
      }
    }
    const kept = this.onSheet.get(step.id);
    if ( kept ) {
      list = `<li class="cm-item ${kept.uuid === chosen ? "selected" : ""}" data-action="cmPick" data-step="${step.id}" data-uuid="${esc(kept.uuid)}"
        data-search="${esc(kept.name.toLowerCase())}" data-tooltip="${esc(this.t("OnSheetHint"))}"><img src="${esc(kept.img || "icons/svg/item-bag.svg")}" alt="">
        <span class="cm-item-name">${esc(kept.name)}</span><span class="cm-tag">${esc(this.t("OnSheet"))}</span></li>${list}`;
    }
    if ( !step.required ) {
      list = `<li class="cm-item cm-none ${!chosen ? "selected" : ""}" data-action="cmPick" data-step="${step.id}" data-uuid="" data-search="">
        <i class="fa-solid fa-ban"></i><span class="cm-item-name">${esc(step.noneLabel ?? this.t(step.id === "background" ? "NoBackground" : "None"))}</span></li>${list}`;
    }

    const doc = chosen ? await this.loadDoc(chosen) : null;
    const detail = doc ? await this.#detailHTML(step, doc) : `<div class="cm-empty"><i class="${step.icon}"></i><p>${esc(this.t("Pick"))}</p></div>`;
    return `<div class="cm-pick">
      <div class="cm-list-col">
        <div class="cm-list-tools">
          <input type="search" placeholder="${esc(this.t("Search"))}" data-cm-search="${step.id}" value="${esc(this.filters.search[step.id] ?? "")}">
          ${anyHomebrew ? `<label class="cm-check"><input type="checkbox" data-cm-homebrew ${this.filters.homebrew ? "checked" : ""}> ${esc(this.t("ShowHomebrew"))}</label>` : ""}
        </div>
        <ul class="cm-list" data-cm-list="${step.id}" data-cm-scroll="list-${step.id}">${list}</ul>
      </div>
      <article class="cm-detail" data-cm-scroll="detail-${step.id}">${detail}</article>
    </div>`;
  }

  #filterList(input) {
    const q = input.value.trim().toLowerCase();
    const key = input.dataset.cmSearch;
    this.filters.search[key] = input.value;
    const list = this.element.querySelector(`[data-cm-list="${key}"]`);
    if ( !list ) return;
    for ( const li of list.querySelectorAll("[data-search]") ) {
      if ( li.classList.contains("cm-none") ) continue;
      li.hidden = !!q && !li.dataset.search.includes(q);
    }
    // Keep a group header when any of its variants match.
    if ( q ) for ( const li of list.querySelectorAll(".cm-group") ) {
      let n = li.nextElementSibling;
      while ( n?.classList.contains("cm-variant") ) {
        if ( !n.hidden ) li.hidden = false;
        n = n.nextElementSibling;
      }
    }
  }

  /** Facts about an item worth showing before picking it: grants, choices, ability increases. */
  #facts(doc) {
    const facts = [];
    const sys = doc.system ?? {};
    const traitLabel = key => {
      try { return dnd5e.documents.Trait.keyLabel(key) ?? key; } catch(err) { return key; }
    };
    const traitsOf = adv => {
      const c = cfgOf(adv);
      const grants = Array.from(c.grants ?? []).map(traitLabel);
      const choices = Array.from(c.choices ?? []).map(ch => this.t("SkillChoice", {
        n: ch.count, list: Array.from(ch.pool ?? []).map(traitLabel).join(", ")
      }));
      return [...grants, ...choices];
    };
    for ( const adv of advancementsOf(doc) ) {
      const lvl = adv.level ?? cfgOf(adv).level ?? 0;
      if ( adv.type === "AbilityScoreImprovement" && lvl <= 1 ) {
        const fixed = Object.entries(cfgOf(adv).fixed ?? {}).filter(([, v]) => v)
          .map(([k, v]) => `${CONFIG.DND5E.abilities[k]?.label ?? k} ${v > 0 ? "+" : ""}${v}`);
        const pts = cfgOf(adv).points;
        const parts = [...fixed];
        if ( pts ) parts.push(this.t("ChooseIncreases", { n: pts }));
        if ( parts.length ) facts.push([this.t("AbilityIncreases"), parts.join(", ")]);
      }
      if ( adv.type === "Trait" && (lvl ?? 0) <= 1 && !/multiclass/i.test(adv.title ?? "") ) {
        const list = traitsOf(adv);
        const c = cfgOf(adv);
        const first = String(Array.from(c.grants ?? [])[0] ?? Array.from(Array.from(c.choices ?? [])[0]?.pool ?? [])[0] ?? "");
        const kind = { saves: "Saves", skills: "Skills", armor: "Armor", weapon: "Weapons", tool: "Tools", languages: "Languages" }[first.split(":")[0]];
        if ( list.length ) facts.push([adv.title || (kind ? this.t(kind) : this.t("Grants")), list.join("; ")]);
      }
      if ( adv.type === "Subclass" ) facts.push([this.t("Features"), this.t("SubclassAt", { n: adv.level ?? cfgOf(adv).level ?? 3 })]);
      if ( adv.type === "ItemGrant" && lvl <= Math.max(1, this.cmState.level) ) {
        const names = (cfgOf(adv).items ?? []).map(i => fromUuidSync(i.uuid ?? i)?.name).filter(_ => _);
        if ( names.length ) facts.push([adv.title || this.t(doc.type === "class" ? "Features" : "Traits"), names.join(", ")]);
      }
      if ( adv.type === "ItemChoice" && lvl <= Math.max(1, this.cmState.level) && adv.title ) {
        facts.push([adv.title, this.t("SkillChoice", { n: Object.values(cfgOf(adv).choices ?? {})[0]?.count ?? 1,
          list: (cfgOf(adv).pool ?? []).map(p => fromUuidSync(p.uuid ?? p)?.name).filter(_ => _).join(", ") || "..." })]);
      }
    }
    return facts;
  }

  async #detailHTML(step, doc) {
    const sys = doc.system ?? {};
    const facts = [];
    if ( doc.type === "race" ) {
      const sizeAdv = advancementsOf(doc).find(a => a.type === "Size");
      const sizes = Array.from(cfgOf(sizeAdv).sizes ?? []).map(k => CONFIG.DND5E.actorSizes?.[k]?.label ?? k);
      if ( sizes.length ) facts.push([this.t("Size"), sizes.join(" / ")]);
      const mv = sys.movement ?? {};
      const speeds = Object.entries(CONFIG.DND5E.movementTypes ?? {}).filter(([k]) => mv[k]).map(([k, v]) => `${v.label ?? v} ${mv[k]} ${mv.units ?? ""}`.trim());
      if ( speeds.length ) facts.push([this.t("Speed"), speeds.join(", ")]);
      const sn = sys.senses ?? {};
      const senses = Object.entries(CONFIG.DND5E.senses ?? {}).filter(([k]) => sn[k] || sn.ranges?.[k]).map(([k, v]) => `${v.label ?? v} ${sn[k] ?? sn.ranges?.[k]}`);
      if ( senses.length ) facts.push([this.t("Senses"), senses.join(", ")]);
    }
    if ( doc.type === "class" ) {
      const hd = sys.hd?.denomination ?? sys.hitDice;
      if ( hd ) facts.push([this.t("HitDie"), hd]);
      const prim = Array.from(sys.primaryAbility?.value ?? []).map(k => CONFIG.DND5E.abilities[k]?.label ?? k);
      if ( prim.length ) facts.push([this.t("PrimaryAbility"), prim.join(sys.primaryAbility?.all ? " & " : " / ")]);
      const prog = sys.spellcasting?.progression;
      if ( prog && prog !== "none" ) facts.push([this.t("Spellcasting"), CONFIG.DND5E.spellProgression?.[prog]?.label ?? CONFIG.DND5E.spellProgression?.[prog] ?? prog]);
    }
    facts.push(...this.#facts(doc));
    if ( ["class", "background"].includes(doc.type) ) {
      let eq = "";
      try { eq = sys.startingEquipmentDescription ?? ""; } catch(err) { /* older data */ }
      if ( eq ) facts.push([this.t("StartingEquipment"), eq, true]);
      if ( sys.wealth ) facts.push([this.t("Wealth"), `${sys.wealth} ${this.#currencyLabel()}`]);
    }
    const description = await foundry.applications.ux.TextEditor.implementation.enrichHTML(sys.description?.value ?? "", {
      relativeTo: doc, secrets: false
    });
    const factRows = facts.map(([k, v, raw]) => `<dt>${esc(k)}</dt><dd>${raw ? v : esc(v)}</dd>`).join("");
    const extra = this.cm.detailExtra ? await this.cm.detailExtra(step.id, doc, this) : "";
    return `<header class="cm-detail-head"><img src="${esc(doc.img)}" alt=""><div><h2>${esc(doc.name)}</h2>
      <small>${esc(this.isOnSheet(doc.uuid) ? this.t("OnSheet") : (doc.pack ? game.packs.get(doc.pack)?.metadata.label ?? "" : this.t("World")))}</small></div></header>
      ${factRows ? `<dl class="cm-facts">${factRows}</dl>` : ""}${extra}
      <div class="cm-description">${description}</div>`;
  }

  /* -------------------------------------------- */
  /*  Abilities                                   */
  /* -------------------------------------------- */

  /** Fixed ability increases from the picked items (species, background, extras), shown beside the scores. */
  #fixedBonuses() {
    const out = Object.fromEntries(ABILITY_KEYS.map(k => [k, 0]));
    let points = 0;
    for ( const uuid of Object.values(this.cmState.picks) ) {
      const doc = this.docs.get(uuid);
      if ( !doc || doc.type === "class" || this.isOnSheet(uuid) ) continue;
      for ( const adv of advancementsOf(doc) ) {
        if ( adv.type !== "AbilityScoreImprovement" ) continue;
        if ( (adv.level ?? cfgOf(adv).level ?? 0) > 1 ) continue;
        for ( const [k, v] of Object.entries(cfgOf(adv).fixed ?? {}) ) if ( k in out ) out[k] += Number(v) || 0;
        points += Number(cfgOf(adv).points) || 0;
      }
    }
    return { fixed: out, points };
  }

  /** The base scores (before bonuses) for the current method, or null for unassigned. */
  baseScores() {
    const a = this.cmState.abilities;
    const out = {};
    for ( const k of ABILITY_KEYS ) {
      if ( a.method === "pointbuy" ) out[k] = a.pointBuy[k];
      else if ( a.method === "manual" ) out[k] = Number(a.manual[k]) || 10;
      else {
        const pool = a.method === "roll" ? a.rolls.map(r => r.total) : (this.cm.standardArray ?? STANDARD_ARRAY);
        const idx = a.assign[k];
        out[k] = (idx === null || idx === undefined || pool[idx] === undefined) ? null : pool[idx];
      }
    }
    return out;
  }

  #pointsSpent() {
    const pb = this.cm.pointBuy ?? POINT_BUY;
    return ABILITY_KEYS.reduce((sum, k) => sum + (pb.cost[this.cmState.abilities.pointBuy[k]] ?? 0), 0);
  }

  #abilitiesValid() {
    const a = this.cmState.abilities;
    if ( a.method === "pointbuy" ) return this.#pointsSpent() <= (this.cm.pointBuy ?? POINT_BUY).budget;
    if ( a.method === "roll" && a.rolls.length < 6 ) return false;
    return Object.values(this.baseScores()).every(v => v !== null);
  }

  #abilitiesHTML() {
    const a = this.cmState.abilities;
    const pb = this.cm.pointBuy ?? POINT_BUY;
    const base = this.baseScores();
    const { fixed, points } = this.#fixedBonuses();
    const methods = [["array", "MethodArray"], ["pointbuy", "MethodPointBuy"], ["roll", "MethodRoll"], ["manual", "MethodManual"]]
      .filter(([m]) => !(this.cm.abilityMethods) || this.cm.abilityMethods.includes(m))
      .map(([m, label]) => `<button type="button" class="${a.method === m ? "active" : ""}" data-action="cmMethod" data-method="${m}">${esc(this.t(label))}</button>`).join("");

    const pool = a.method === "roll" ? a.rolls.map(r => r.total) : (this.cm.standardArray ?? STANDARD_ARRAY);
    const used = new Set(Object.values(a.assign).filter(v => v !== null));
    const rows = ABILITY_KEYS.map(k => {
      const label = CONFIG.DND5E.abilities[k]?.label ?? k;
      let input;
      if ( a.method === "pointbuy" ) {
        input = `<div class="cm-stepper"><button type="button" data-action="cmPointBuy" data-ability="${k}" data-delta="-1" ${a.pointBuy[k] <= pb.min ? "disabled" : ""}><i class="fa-solid fa-minus"></i></button>
          <span>${a.pointBuy[k]}</span><button type="button" data-action="cmPointBuy" data-ability="${k}" data-delta="1" ${a.pointBuy[k] >= pb.max ? "disabled" : ""}><i class="fa-solid fa-plus"></i></button></div>`;
      } else if ( a.method === "manual" ) {
        input = `<input type="number" min="1" max="30" data-cm-field="abilities.manual.${k}" value="${a.manual[k]}">`;
      } else {
        const opts = pool.map((v, i) => `<option value="${i}" ${a.assign[k] === i ? "selected" : ""} ${used.has(i) && a.assign[k] !== i ? "disabled" : ""}>${v}</option>`).join("");
        input = `<select data-cm-field="abilities.assign.${k}" ${pool.length ? "" : "disabled"}><option value="">${esc(this.t("Assign"))}</option>${opts}</select>`;
      }
      const total = base[k] === null ? null : base[k] + fixed[k];
      const mod = total === null ? "" : Math.floor((total - 10) / 2);
      return `<div class="cm-ability ${base[k] === null ? "unset" : ""}">
        <h3 class="cm-ability-name">${esc(label)}<small>${esc(k.toUpperCase())}</small></h3>
        <div class="cm-ability-input">${input}</div>
        <div class="cm-ability-bonus">${fixed[k] ? `${fixed[k] > 0 ? "+" : ""}${fixed[k]}` : "&mdash;"}</div>
        <div class="cm-ability-total">${total ?? "&mdash;"}</div>
        <div class="cm-ability-mod">${mod === "" ? "" : (mod >= 0 ? `+${mod}` : mod)}</div>
      </div>`;
    }).join("");

    let extra = "";
    if ( a.method === "pointbuy" ) {
      const left = pb.budget - this.#pointsSpent();
      extra = `<p class="cm-points ${left < 0 ? "bad" : ""}">${esc(this.t("PointsLeft", { n: left, max: pb.budget }))}</p>`;
    } else if ( a.method === "roll" ) {
      const dice = a.rolls.map((r, i) => `<span class="cm-roll ${used.has(i) ? "used" : ""}" data-tooltip="${esc(r.dice.join(", "))}">${r.total}</span>`).join("");
      extra = `<div class="cm-rolls">${dice}<button type="button" data-action="cmRoll"><i class="fa-solid fa-dice"></i> ${esc(a.rolls.length ? this.t("Reroll") : this.t("RollAll"))}</button></div>`;
    } else if ( a.method === "array" ) {
      extra = `<div class="cm-rolls">${pool.map((v, i) => `<span class="cm-roll ${used.has(i) ? "used" : ""}">${v}</span>`).join("")}</div>`;
    }
    return `<div class="cm-abilities">
      <div class="cm-methods">${methods}</div>${extra}
      <div class="cm-ability-head"><span></span><span>${esc(this.t("Base"))}</span><span>${esc(this.t("Bonus"))}</span><span>${esc(this.t("Total"))}</span><span>${esc(this.t("Mod"))}</span></div>
      <div class="cm-ability-grid">${rows}</div>
      <p class="cm-hint">${esc(this.t("AbilityHint"))}${points ? ` ${esc(this.t("ChooseIncreases", { n: points }))}.` : ""}</p>
    </div>`;
  }

  /* -------------------------------------------- */
  /*  Equipment                                   */
  /* -------------------------------------------- */

  get currency() {
    return this.cm.currency ?? CONFIG.DND5E.defaultCurrency ?? "gp";
  }

  #currencyLabel(key = this.currency) {
    const c = CONFIG.DND5E.currencies?.[key];
    return c?.abbreviation ?? c?.label ?? key;
  }

  /** Price of an item in the module's currency. */
  #priceOf(entry) {
    const price = foundry.utils.getProperty(entry, "system.price") ?? {};
    const value = Number(price.value) || 0;
    if ( !value ) return 0;
    const cur = CONFIG.DND5E.currencies ?? {};
    const from = cur[price.denomination]?.conversion;
    const to = cur[this.currency]?.conversion;
    if ( !from || !to || price.denomination === this.currency ) return value;
    return Math.round(value * (to / from) * 100) / 100;
  }

  /** The items whose starting equipment applies: the class and the background. */
  #equipmentSources() {
    const sources = ["class", "background"].map(id => ({ id, doc: this.picked(id) })).filter(s => s.doc);
    // A module can give every new character a purse of its own (wealth formula only, no gear).
    const purse = this.cm.startingPurse;
    if ( purse?.wealth ) sources.push({ id: "purse", doc: { name: purse.name ?? this.t("Money"), img: purse.img ?? "icons/svg/coins.svg",
      system: { wealth: String(purse.wealth), startingEquipment: [] } } });
    return sources;
  }

  async #prepareEquipment() {
    // Shop and category lists.
    if ( !this.shopIndex ) {
      const fields = ["system.price", "system.type.value", "system.type.baseItem", "system.quantity", "img"];
      const list = [];
      for ( const packId of this.cm.shopPacks ?? [] ) {
        const pack = game.packs.get(packId);
        if ( !pack?.visible ) continue;
        const index = await pack.getIndex({ fields });
        for ( const e of index ) {
          if ( !PHYSICAL_TYPES.has(e.type) ) continue;
          list.push({ uuid: e.uuid ?? `Compendium.${packId}.Item.${e._id}`, name: e.name, img: e.img, type: e.type,
            subtype: e.system?.type?.value ?? "", baseItem: e.system?.type?.baseItem ?? "", price: this.#priceOf(e), source: pack.metadata.label });
        }
      }
      list.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
      this.shopIndex = list;
    }
    // Roll fixed wealth amounts once, so the money is known.
    for ( const { id, doc } of this.#equipmentSources() ) {
      const formula = doc.system?.wealth;
      if ( !formula || (this.cmState.equipment.wealth[id] !== undefined) ) continue;
      const n = Number(formula);
      if ( Number.isFinite(n) ) this.cmState.equipment.wealth[id] = n;
      else this.cmState.equipment.wealth[id] = null;
    }
  }

  /** Top-level starting equipment entries of an item. */
  #topEntries(doc) {
    const se = doc?.system?.startingEquipment ?? [];
    return Array.from(se).filter(e => !e.group).sort((a, b) => a.sort - b.sort);
  }

  /** Does this source give its gear (true) or its wealth (false)? */
  #takesGear(id, doc) {
    const hasGear = this.#topEntries(doc).length > 0;
    if ( !hasGear ) return false;
    if ( !doc.system?.wealth ) return true;
    return !this.cmState.equipment.takeWealth[id];
  }

  /** Items that match a category entry (any martial weapon, any armor...). */
  #categoryOptions(entry) {
    const key = entry.key;
    const map = CONFIG.DND5E.weaponProficienciesMap ?? {};
    return (this.shopIndex ?? []).filter(i => {
      switch ( entry.type ) {
        case "weapon": return i.type === "weapon" && (!key || i.subtype === key || map[i.subtype] === key || i.baseItem === key);
        case "armor": return i.type === "equipment" && (key ? i.subtype === key : i.subtype in (CONFIG.DND5E.armorTypes ?? {}));
        case "tool": return i.type === "tool" && (!key || i.subtype === key || i.baseItem === key);
        case "focus": return (i.type === "equipment" || i.type === "consumable") && (!key || i.subtype === key);
      }
      return false;
    });
  }

  #entryHTML(entry, sourceId, depth = 0) {
    const eq = this.cmState.equipment;
    switch ( entry.type ) {
      case "AND":
        return `<div class="cm-eq-and">${entry.children.map(c => this.#entryHTML(c, sourceId, depth + 1)).join("")}</div>`;
      case "OR": {
        const children = entry.children;
        const pick = eq.choice[entry._id] ?? children[0]?._id;
        return `<fieldset class="cm-eq-or">${children.map(c => `<label class="cm-eq-option ${c._id === pick ? "selected" : ""}">
            <input type="radio" name="or-${entry._id}" value="${c._id}" data-cm-field="equipment.choice.${entry._id}" ${c._id === pick ? "checked" : ""}>
            <div>${c.type in { AND: 1, OR: 1 } || ["weapon", "armor", "tool", "focus"].includes(c.type) ? this.#entryHTML(c, sourceId, depth + 1) : c.label}</div></label>`).join("")}</fieldset>`;
      }
      case "weapon": case "armor": case "tool": case "focus": {
        const options = this.#categoryOptions(entry);
        const chosen = eq.item[entry._id] ?? "";
        const count = entry.count > 1 ? `${entry.count}&times; ` : "";
        return `<div class="cm-eq-cat"><span>${count}${entry.label}</span>
          <select data-cm-field="equipment.item.${entry._id}"><option value="">${esc(this.t("ChooseItem"))}</option>
          ${options.map(o => `<option value="${esc(o.uuid)}" ${o.uuid === chosen ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select></div>`;
      }
      default:
        return `<div class="cm-eq-line">${entry.label}</div>`;
    }
  }

  /** Walk the chosen starting equipment: items to add and money to give. */
  #collectEquipment() {
    const eq = this.cmState.equipment;
    const items = [];
    const money = {};
    const walk = entry => {
      switch ( entry.type ) {
        case "AND": entry.children.forEach(walk); break;
        case "OR": {
          const id = eq.choice[entry._id] ?? entry.children[0]?._id;
          const child = entry.children.find(c => c._id === id);
          if ( child ) walk(child);
          break;
        }
        case "linked": if ( entry.key ) items.push({ uuid: entry.key, count: entry.count || 1 }); break;
        case "currency": money[entry.key] = (money[entry.key] ?? 0) + (Number(entry.count) || 0); break;
        default: {
          const uuid = eq.item[entry._id];
          if ( uuid ) items.push({ uuid, count: entry.count || 1 });
        }
      }
    };
    for ( const { id, doc } of this.#equipmentSources() ) {
      if ( this.#takesGear(id, doc) ) this.#topEntries(doc).forEach(walk);
      else if ( doc.system?.wealth ) money[this.currency] = (money[this.currency] ?? 0) + (Number(eq.wealth[id]) || 0);
    }
    for ( const c of eq.cart ) items.push({ uuid: c.uuid, count: c.qty, bought: true });
    return { items, money };
  }

  #moneyTotal() {
    const { money } = this.#collectEquipmentMoneyOnly();
    return money[this.currency] ?? 0;
  }

  #collectEquipmentMoneyOnly() {
    const saved = this.cmState.equipment.cart;
    this.cmState.equipment.cart = [];
    try { return this.#collectEquipment(); } finally { this.cmState.equipment.cart = saved; }
  }

  #cartTotal() {
    return this.cmState.equipment.cart.reduce((sum, c) => sum + (c.price * c.qty), 0);
  }

  #equipmentHTML() {
    const eq = this.cmState.equipment;
    const cur = this.#currencyLabel();
    const sources = this.#equipmentSources();
    const blocks = sources.map(({ id, doc }) => {
      const entries = this.#topEntries(doc);
      const wealth = doc.system?.wealth;
      if ( !entries.length && !wealth ) return "";
      const gear = this.#takesGear(id, doc);
      let switcher = "";
      if ( entries.length && wealth ) {
        switcher = `<div class="cm-switch">
          <label><input type="radio" name="wealth-${id}" data-cm-field="equipment.takeWealth.${id}" value="" ${gear ? "checked" : ""}> ${esc(this.t("TakeEquipment"))}</label>
          <label><input type="radio" name="wealth-${id}" data-cm-field="equipment.takeWealth.${id}" value="1" ${gear ? "" : "checked"}> ${esc(this.t("TakeWealth", { formula: `${wealth} ${cur}` }))}</label></div>`;
      }
      const wealthRow = (!gear && wealth) ? `<div class="cm-wealth"><span>${esc(this.t("Wealth"))}: <code>${esc(wealth)}</code></span>
        <input type="number" min="0" data-cm-field="equipment.wealth.${id}" value="${eq.wealth[id] ?? ""}"> ${esc(cur)}
        ${Number.isFinite(Number(wealth)) ? "" : `<button type="button" data-action="cmRollWealth" data-source="${id}"><i class="fa-solid fa-dice"></i> ${esc(this.t("Roll"))}</button>`}</div>` : "";
      return `<section class="cm-eq-source"><h3><img src="${esc(doc.img)}" alt="">${esc(this.t("Package", { source: doc.name }))}</h3>
        ${switcher}${gear ? entries.map(e => this.#entryHTML(e, id)).join("") : ""}${wealthRow}</section>`;
    }).join("");

    const money = this.#moneyTotal();
    const spent = this.#cartTotal();
    const left = Math.round((money - spent) * 100) / 100;
    const shopRows = (this.shopIndex ?? []).map(i => `<li class="cm-shop-item" data-search="${esc(i.name.toLowerCase())}">
        <img src="${esc(i.img || "icons/svg/item-bag.svg")}" alt=""><span class="cm-item-name">${esc(i.name)}</span>
        <span class="cm-price">${i.price ? `${i.price} ${esc(cur)}` : esc(this.t("Free"))}</span>
        <button type="button" class="cm-icon-btn" data-action="cmBuy" data-uuid="${esc(i.uuid)}" data-tooltip="${esc(this.t("Buy"))}" ${i.price > left && !game.user.isGM ? "disabled" : ""}><i class="fa-solid fa-cart-plus"></i></button></li>`).join("");
    const cart = eq.cart.map((c, idx) => `<li><span>${c.qty > 1 ? `${c.qty}&times; ` : ""}${esc(c.name)}</span><span class="cm-price">${c.price * c.qty} ${esc(cur)}</span>
        <button type="button" class="cm-icon-btn" data-action="cmUnbuy" data-index="${idx}" data-tooltip="${esc(this.t("Remove"))}"><i class="fa-solid fa-xmark"></i></button></li>`).join("");

    return `<div class="cm-equipment">
      <div class="cm-eq-packages" data-cm-scroll="eq-packages">${blocks || `<p class="cm-hint">${esc(this.t("NoEquipment"))}</p>`}</div>
      <div class="cm-shop">
        <div class="cm-purse"><span>${esc(this.t("Money"))}: <strong>${money} ${esc(cur)}</strong></span>
          <span class="${left < 0 ? "bad" : ""}">${esc(this.t("Remaining"))}: <strong>${left} ${esc(cur)}</strong></span></div>
        ${cart ? `<h4>${esc(this.t("Cart"))}</h4><ul class="cm-cart">${cart}</ul>` : ""}
        ${this.shopIndex?.length ? `<h4>${esc(this.t("Shop"))}</h4><p class="cm-hint">${esc(this.t("ShopHint"))}</p>
        <div class="cm-list-col"><div class="cm-list-tools"><input type="search" placeholder="${esc(this.t("Search"))}" data-cm-search="shop" value="${esc(this.filters.search.shop ?? "")}"></div>
        <ul class="cm-list cm-shop-list" data-cm-list="shop" data-cm-scroll="shop">${shopRows}</ul></div>` : ""}
      </div>
    </div>`;
  }

  /* -------------------------------------------- */
  /*  Story and review                            */
  /* -------------------------------------------- */

  #storyHTML() {
    const s = this.cmState.story;
    const area = (key, label, rows = 3) => `<label class="cm-field cm-area"><span>${esc(label)}</span>
      <textarea rows="${rows}" data-cm-field="story.${key}">${esc(s[key])}</textarea></label>`;
    const prompts = this.cm.storyPrompts ? `<p class="cm-hint">${esc(this.cm.storyPrompts)}</p>` : "";
    return `<div class="cm-story">${prompts}
      <div class="cm-grid cm-grid-2">${area("trait", this.t("PersonalityTraits"))}${area("ideal", this.t("Ideals"))}${area("bond", this.t("Bonds"))}${area("flaw", this.t("Flaws"))}</div>
      ${area("appearance", this.t("Appearance"), 3)}${area("biography", this.t("Backstory"), 8)}</div>`;
  }

  #reviewHTML() {
    const s = this.cmState;
    const base = this.baseScores();
    const { fixed } = this.#fixedBonuses();
    const missing = this.#missing();
    const pickRow = step => {
      const doc = this.picked(step.id);
      return `<li><span>${esc(step.label)}</span><strong>${doc ? `<img src="${esc(doc.img)}" alt=""> ${esc(doc.name)}` : `<em>${esc(this.t("None"))}</em>`}</strong></li>`;
    };
    const { items, money } = this.#collectEquipment();
    const itemNames = items.map(i => `${i.count > 1 ? `${i.count}&times; ` : ""}${esc(fromUuidSync(i.uuid)?.name ?? "?")}`);
    const moneyLeft = Object.entries(money).map(([k, v]) => {
      const val = k === this.currency ? v - this.#cartTotal() : v;
      return `${Math.round(val * 100) / 100} ${esc(this.#currencyLabel(k))}`;
    });
    const scores = ABILITY_KEYS.map(k => `<div class="cm-mini-ability"><small>${esc(CONFIG.DND5E.abilities[k]?.abbreviation ?? k)}</small>
      <strong>${base[k] === null ? "&mdash;" : base[k] + fixed[k]}</strong></div>`).join("");
    return `<div class="cm-review">
      <header class="cm-review-head"><img src="${esc(s.img || "icons/svg/mystery-man.svg")}" alt="">
        <div><h2>${esc(s.name || "?")}</h2><p>${esc(this.t("Level"))} ${s.level}</p>
        ${missing.length ? `<p class="bad">${esc(this.t("Missing", { list: missing.join(", ") }))}</p>` : `<p class="good"><i class="fa-solid fa-check"></i> ${esc(this.t("Ready"))}</p>`}</div></header>
      <ul class="cm-review-picks">${this.steps.filter(st => st.kind === "pick").map(pickRow).join("")}</ul>
      <div class="cm-mini-abilities">${scores}</div>
      ${itemNames.length || moneyLeft.length ? `<p><strong>${esc(this.t("StepEquipment"))}:</strong> ${[...itemNames, ...moneyLeft].join(", ")}</p>` : ""}
      <p class="cm-hint">${esc(this.t("ReviewHint"))}</p>
    </div>`;
  }

  /* -------------------------------------------- */
  /*  Building                                    */
  /* -------------------------------------------- */

  #buildingHTML() {
    const log = (this.buildLog ?? []).map(l => `<li class="${l.cls ?? ""}">${l.html}</li>`).join("");
    return `<div class="cm-building"><i class="fa-solid fa-gear fa-spin"></i>
      <h2>${esc(this.t("Building", { name: this.cmState.name }))}</h2><ul class="cm-log">${log}</ul></div>`;
  }

  #log(html, cls) {
    (this.buildLog ??= []).push({ html, cls });
    if ( this.rendered ) this.render();
  }

  /** Clean item data from a compendium or world item. */
  async #itemData(uuid) {
    const doc = await this.loadDoc(uuid);
    if ( !doc ) return null;
    const data = doc.pack ? game.items.fromCompendium(doc, { clearFolder: true, keepId: false }) : doc.toObject();
    delete data._id;
    delete data.folder;
    data._stats ??= {};
    data._stats.compendiumSource ??= doc.uuid;
    return data;
  }

  /**
   * Add an item with dnd5e's advancement manager, waiting until its window is finished or closed.
   * @returns {Promise<boolean>}  Was it added?
   */
  async #advance(actor, itemData) {
    const AdvancementManager = dnd5e.applications.advancement?.AdvancementManager;
    const useAdv = AdvancementManager && !foundry.utils.isEmpty(itemData.system?.advancement)
      && !game.settings.get("dnd5e", "disableAdvancements");
    if ( useAdv ) {
      const manager = AdvancementManager.forNewItem(actor, itemData);
      if ( manager.steps.length ) {
        return new Promise(resolve => {
          let completed = false;
          const onComplete = m => { if ( m === manager ) completed = true; };
          const onClose = app => {
            if ( app !== manager ) return;
            Hooks.off("dnd5e.advancementManagerComplete", hookA);
            Hooks.off("closeApplicationV2", hookB);
            // The manager updates the actor just before it closes; give the update a moment to land.
            setTimeout(() => resolve(completed), 50);
          };
          const hookA = Hooks.on("dnd5e.advancementManagerComplete", onComplete);
          const hookB = Hooks.on("closeApplicationV2", onClose);
          manager.render({ force: true });
        });
      }
    }
    await actor.createEmbeddedDocuments("Item", [itemData]);
    return true;
  }

  async build() {
    const s = this.cmState;
    this.phase = "building";
    this.buildLog = [];
    await this.render({ force: true });

    // 1. The actor, with base scores and the story.
    const base = this.baseScores();
    const img = s.img || "icons/svg/mystery-man.svg";
    const tokenImg = s.tokenSame ? img : (s.tokenImg || img);
    const xpTable = CONFIG.DND5E.CHARACTER_EXP_LEVELS ?? [];
    const system = {
      abilities: Object.fromEntries(ABILITY_KEYS.map(k => [k, { value: base[k] ?? 10 }])),
      details: {
        ...Object.fromEntries(Object.entries(s.details).filter(([, v]) => v !== undefined)),
        trait: s.story.trait, ideal: s.story.ideal, bond: s.story.bond, flaw: s.story.flaw, appearance: s.story.appearance,
        biography: { value: s.story.biography ? s.story.biography.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("") : "" },
        xp: { value: xpTable[Math.max(0, s.level - 1)] ?? 0 }
      }
    };
    const data = {
      name: s.name.trim(), img, system,
      prototypeToken: { name: s.name.trim(), texture: { src: tokenImg }, actorLink: true, disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY,
        sight: { enabled: true } }
    };
    this.cm.prepareActorData?.(data, this);
    let actor = this.actor;
    try {
      if ( actor ) await actor.update(data);
      else {
        actor = await Actor.implementation.create({ ...data, type: "character" });
        this.actor = actor;
      }
    } catch(err) {
      console.error(err);
      ui.notifications.error(err.message);
      this.phase = "plan";
      return this.render();
    }
    this.#log(`<i class="fa-solid fa-user"></i> ${esc(actor.name)}`);

    // 2. Each pick through the advancement manager. Species first, the class last (its hit points use Constitution).
    this.minimize?.();
    const order = ["species", "background", ...(this.cm.extraSteps ?? []).map(x => x.id), "class"];
    for ( const id of order ) {
      const uuid = s.picks[id];
      if ( !uuid ) continue;
      if ( this.isOnSheet(uuid) ) {
        this.#log(`<i class="fa-solid fa-check"></i> ${esc(this.t("KeptOnSheet", { item: this.docs.get(uuid)?.name ?? "" }))}`);
        continue;
      }
      const itemData = await this.#itemData(uuid);
      if ( !itemData ) continue;
      if ( itemData.type === "class" ) itemData.system.levels = s.level;
      this.#log(`<i class="fa-solid fa-arrow-right"></i> ${esc(this.t("Applying", { item: itemData.name }))}`);
      let added = false;
      try {
        added = await this.#advance(actor, itemData);
      } catch(err) {
        console.error(err);
        ui.notifications.error(`${itemData.name}: ${err.message}`);
      }
      if ( !added ) {
        this.#log(esc(this.t("SkippedAdvancement", { item: itemData.name })), "bad");
        ui.notifications.warn(this.t("SkippedAdvancement", { item: itemData.name }));
      }
    }
    this.maximize?.();

    // 3. Equipment and money.
    const { items, money } = this.#collectEquipment();
    const toCreate = [];
    for ( const { uuid, count } of items ) {
      const itemData = await this.#itemData(uuid);
      if ( !itemData ) continue;
      ["attuned", "prepared"].forEach(k => foundry.utils.deleteProperty(itemData.system ?? {}, k));
      if ( count > 1 ) {
        const existing = toCreate.find(t => t._stats?.compendiumSource === itemData._stats?.compendiumSource);
        if ( existing ) { existing.system.quantity = (existing.system.quantity ?? 1) + count; continue; }
        itemData.system.quantity = (Number(itemData.system.quantity) || 1) * count;
      }
      toCreate.push(itemData);
    }
    if ( toCreate.length ) await actor.createEmbeddedDocuments("Item", toCreate);
    const currency = foundry.utils.deepClone(actor.system.currency ?? {});
    money[this.currency] = (money[this.currency] ?? 0) - this.#cartTotal();
    for ( const [k, v] of Object.entries(money) ) currency[k] = Math.max(0, Math.round(((currency[k] ?? 0) + v) * 100) / 100);
    if ( Object.keys(money).length ) await actor.update({ "system.currency": currency });

    await this.cm.afterBuild?.(actor, this);

    // 4. Spells or powers.
    this.phase = "powers";
    this.spellChoices = null;
    await this.#preparePowers();
    if ( !this.spellChoices?.length ) return this.#done();
    return this.render({ force: true });
  }

  /* -------------------------------------------- */
  /*  Spells / powers                             */
  /* -------------------------------------------- */

  async #preparePowers() {
    if ( this.spellChoices ) return;
    const actor = this.actor;
    const classes = actor?.items.filter(i => i.type === "class") ?? [];
    // On a level up, the class that just levelled goes first.
    if ( this.levelledClassId ) classes.sort((a, b) => (b.id === this.levelledClassId) - (a.id === this.levelledClassId));
    // A class (or subclass) that picks its spells through an Item Choice advancement already asked for them in
    // dnd5e's advancement windows, so the Charactermancer must not offer that class's list again.
    const picksByAdvancement = item => (item?.advancement?.byType?.ItemChoice ?? Object.values(item?.system?.advancement ?? {})
      .filter(a => a?.type === "ItemChoice")).some(a => (a.configuration?.type ?? a.type) === "spell");
    const subsOf = c => actor.items.filter(i => (i.type === "subclass") && (i.system?.classIdentifier === c.identifier));
    for ( let i = classes.length - 1; i >= 0; i-- ) {
      if ( picksByAdvancement(classes[i]) || subsOf(classes[i]).some(picksByAdvancement) ) classes.splice(i, 1);
    }
    const cls = classes[0];
    if ( !cls ) { this.spellChoices = []; return; }
    const registry = dnd5e.registry?.spellLists;
    const identifiers = [];
    for ( const c of classes ) {
      identifiers.push(["class", c.identifier, c]);
      for ( const sub of actor.items.filter(i => (i.type === "subclass") && (i.system?.classIdentifier === c.identifier)) ) {
        identifiers.push(["subclass", sub.identifier, c]);
      }
    }
    const uuids = new Set();
    const classOf = new Map();
    for ( const [type, id, c] of identifiers ) {
      const list = registry?.forType?.(type, id);
      for ( const e of list?.indexes ?? [] ) {
        if ( !e?.uuid ) continue;
        uuids.add(e.uuid);
        if ( !classOf.has(e.uuid) ) classOf.set(e.uuid, c);
      }
    }
    // A module whose spells aren't in dnd5e spell lists names them itself.
    for ( const c of classes ) {
      for ( const uuid of (await this.cm.spellUuids?.(actor, c, this)) ?? [] ) {
        uuids.add(uuid);
        if ( !classOf.has(uuid) ) classOf.set(uuid, c);
      }
    }
    // Spells the character already has are left out.
    const owned = new Set(actor.items.filter(i => i.type === "spell").flatMap(i => [i.name.toLowerCase(),
      i._stats?.compendiumSource, i.flags?.core?.sourceId].filter(_ => _)));
    // Index entries need the spell level.
    const packs = new Set([...uuids].map(u => foundry.utils.parseUuid(u)?.collection).filter(c => c?.getIndex));
    for ( const pack of packs ) await pack.getIndex({ fields: ["system.level", "system.school"] });
    const spells = [...uuids].map(u => fromUuidSync(u)).filter(e => e && (e.type === "spell"))
      .filter(e => !owned.has(e.uuid) && !owned.has(e.name.toLowerCase()))
      .map(e => ({ uuid: e.uuid, name: e.name, img: e.img, level: Number(e.system?.level) || 0, school: e.system?.school,
        cls: classOf.get(e.uuid) }));
    spells.sort((a, b) => (a.level - b.level) || a.name.localeCompare(b.name, game.i18n.lang));

    // Highest level the character can cast now, and guidance counts from the class's scale values.
    const sys = actor.system;
    let max = 0;
    for ( const [k, v] of Object.entries(sys.spells ?? {}) ) {
      const m = /^spell(\d)$/.exec(k);
      if ( m && (v.max > 0) ) max = Math.max(max, Number(m[1]));
      if ( (k === "pact") && v.max > 0 ) max = Math.max(max, v.level ?? 0);
    }
    const guide = [];
    // How many more cantrips and levelled spells the remaining classes allow, from their scale values.
    let cantripCap = null;
    let knownCap = null;
    const ownedOf = (c, cantrip) => actor.items.filter(i => (i.type === "spell") && ((Number(i.system?.level) || 0) === 0) === cantrip
      && (!i.system?.sourceClass || i.system.sourceClass === c.identifier)).length;
    for ( const c of classes ) {
      const parts = [];
      for ( const [k, v] of Object.entries(sys.scale?.[c.identifier] ?? {}) ) {
        const value = Number(v?.value ?? v);
        if ( !Number.isFinite(value) ) continue;
        if ( /cantrip/.test(k) ) cantripCap = (cantripCap ?? 0) + Math.max(0, value - ownedOf(c, true));
        else if ( /known/.test(k) ) knownCap = (knownCap ?? 0) + Math.max(0, value - ownedOf(c, false));
      }
      for ( const [k, v] of Object.entries(sys.scale?.[c.identifier] ?? {}) ) {
        const value = Number(v?.value ?? v);
        if ( !Number.isFinite(value) || !value ) continue;
        if ( /cantrip/.test(k) ) parts.push(this.t("CantripCount", { n: value }));
        else if ( /known/.test(k) ) parts.push(this.t("KnownCount", { n: value }));
        else if ( /(limit|power-level|spell-level)$/.test(k) ) max = Math.max(max, value);
      }
      const prepared = c.system.spellcasting?.preparation?.max;
      if ( prepared ) parts.push(this.t("PreparedCount", { n: prepared }));
      if ( parts.length ) guide.push(classes.length > 1 ? `${c.name}: ${parts.join(", ")}` : parts.join(", "));
    }
    this.cm.spellLimits?.(actor, { max, guide }, this);
    this.spellMax = max;
    this.spellCaps = { cantrips: cantripCap, known: knownCap };
    this.spellGuide = guide;
    // Nothing left to pick: no offer at all.
    if ( (cantripCap === 0) && (knownCap === 0) ) { this.spellChoices = []; return; }
    this.spellClass = cls;
    this.spellChoices = spells;
    this.showAllSpellLevels ??= false;
  }

  async #powersHTML() {
    const spells = (this.spellChoices ?? []).filter(s => this.showAllSpellLevels || s.level <= this.spellMax);
    const byLevel = new Map();
    for ( const s of spells ) {
      if ( !byLevel.has(s.level) ) byLevel.set(s.level, []);
      byLevel.get(s.level).push(s);
    }
    const label = this.t("StepPowers");
    const sections = [...byLevel].map(([lvl, list]) => `<section class="cm-spell-level"><h3>${esc(lvl ? this.t("LevelN", { n: lvl }) : this.t("Cantrips"))}</h3>
      <ul class="cm-spell-grid">${list.map(s => `<li class="cm-spell ${this.cmState.spells.has(s.uuid) ? "selected" : ""}" data-action="cmToggleSpell" data-uuid="${esc(s.uuid)}"
        data-search="${esc(s.name.toLowerCase())}"><img src="${esc(s.img)}" alt=""><span>${esc(s.name)}</span></li>`).join("")}</ul></section>`).join("");
    const counts = new Map();
    for ( const u of this.cmState.spells ) {
      const s = this.spellChoices.find(x => x.uuid === u);
      if ( s ) counts.set(s.level, (counts.get(s.level) ?? 0) + 1);
    }
    return `<div class="cm-powers">
      <header><h2><i class="fa-solid fa-hand-sparkles"></i> ${esc(label)} &mdash; ${esc(this.actor.name)}</h2>
        <p class="cm-hint">${esc(this.t("PowersHint", { spells: label.toLowerCase() }))}${this.mode === "levelup" ? ` ${esc(this.t("AlreadyKnown"))}` : ""}</p>
        ${this.spellGuide?.length ? `<p class="cm-guide">${esc(this.t("PowersGuide", { list: this.spellGuide.join(", ") }))}</p>` : ""}
        <div class="cm-list-tools"><input type="search" placeholder="${esc(this.t("Search"))}" data-cm-search="spells" value="${esc(this.filters.search.spells ?? "")}">
        <label class="cm-check"><input type="checkbox" data-cm-field="showAllSpellLevels" ${this.showAllSpellLevels ? "checked" : ""}> ${esc(this.t("ShowAllLevels"))}</label>
        <span class="cm-chip">${esc(this.t("PowersPicked", { n: this.cmState.spells.size }))}${counts.size ? ` (${[...counts].sort((a, b) => a[0] - b[0]).map(([l, n]) => `${l ? l : "C"}: ${n}`).join(", ")})` : ""}</span></div>
      </header>
      <div class="cm-spell-body cm-list" data-cm-list="spells" data-cm-scroll="spells">${sections || `<p class="cm-hint">${esc(this.t("NoSpellList"))}</p>`}</div>
      <footer class="cm-footer"><div class="cm-summary"></div><div class="cm-nav">
        <button type="button" data-action="cmFinish" data-skip="1">${esc(this.t("Skip"))}</button>
        <button type="button" class="cm-primary" data-action="cmFinish"><i class="fa-solid fa-check"></i> ${esc(this.t("Finish"))}</button></div></footer>
    </div>`;
  }

  /* -------------------------------------------- */
  /*  Level up                                    */
  /* -------------------------------------------- */

  #classStep() {
    return this.steps.find(s => s.id === "class");
  }

  /** The gestalt API (from the standalone Gestalt module or this module's copy), if gestalt rules are loaded. */
  get gestalt() {
    const apis = [game.modules.get("gestalt-dnd5e"), game.modules.get(this.cm.moduleId)]
      .filter(m => m?.active).map(m => m.api);
    return apis.find(a => typeof a?.levelUpTogether === "function") ?? null;
  }

  async #levelUpHTML() {
    const actor = this.actor;
    const classes = actor.items.filter(i => i.type === "class").sort((a, b) => (b.system.levels - a.system.levels) || (a.sort - b.sort));
    const max = CONFIG.DND5E.maxLevel ?? 20;
    const g = this.gestalt;
    const gestalt = !!g?.isGestalt?.(actor);
    const level = gestalt ? g.gestaltLevel(actor) : (actor.system.details.level ?? 0);
    const xp = actor.system.details.xp ?? {};
    const xpTable = CONFIG.DND5E.CHARACTER_EXP_LEVELS ?? [];
    const next = xp.max ?? xpTable[level];
    const ready = next && (xp.value >= next);
    const subOf = c => actor.items.find(i => (i.type === "subclass") && (i.system?.classIdentifier === c.identifier));

    const cards = [];
    if ( gestalt ) {
      const behind = classes.filter(c => c.system.levels < level);
      cards.push(`<button type="button" class="cm-lu-card cm-lu-primary" data-action="cmLevelBoth" ${level >= max ? "disabled" : ""}>
        <i class="fa-solid fa-people-arrows"></i><strong>${esc(this.t("LevelBoth"))}</strong>
        <span>${esc(this.t("LevelBothHint", { from: level, to: level + 1 }))}</span>
        <small>${classes.map(c => esc(`${c.name} ${c.system.levels}`)).join(" &middot; ")}</small></button>`);
      if ( behind.length ) cards.push(`<button type="button" class="cm-lu-card" data-action="cmCatchUp">
        <i class="fa-solid fa-forward"></i><strong>${esc(this.t("CatchUp"))}</strong>
        <span>${esc(this.t("CatchUpHint", { n: level }))}</span><small>${behind.map(c => esc(`${c.name} ${c.system.levels}`)).join(", ")}</small></button>`);
    }
    for ( const c of classes ) {
      const from = c.system.levels;
      const atMax = gestalt ? from >= max : level >= max;
      const sub = subOf(c);
      cards.push(`<button type="button" class="cm-lu-card ${!gestalt && classes.length === 1 ? "cm-lu-primary" : ""}" data-action="cmLevelClass" data-class="${c.id}" ${atMax ? "disabled" : ""}>
        <img src="${esc(c.img)}" alt=""><strong>${esc(this.t("LevelClass", { name: c.name, from, to: from + 1 }))}</strong>
        <span>${esc(atMax ? this.t("AtMax") : this.t("LevelClassHint"))}</span>${sub ? `<small>${esc(sub.name)}</small>` : ""}</button>`);
    }

    // Add a class: the class list and detail, as in the builder.
    const step = this.#classStep();
    const picked = this.cmState.picks.class ? await this.loadDoc(this.cmState.picks.class) : null;
    const addHTML = await this.#pickHTML(step);
    return `<div class="cm-levelup">
      <header class="cm-lu-head"><img src="${esc(actor.img)}" alt="">
        <div><h2>${esc(actor.name)}</h2>
          <p>${esc(gestalt ? this.t("GestaltLevel", { n: level }) : this.t("CharacterLevel", { n: level }))}
          ${next ? ` &middot; ${esc(this.t("Experience", { xp: xp.value ?? 0, next }))}` : ""}
          ${ready ? ` &middot; <span class="good"><i class="fa-solid fa-star"></i> ${esc(this.t("ExperienceReady", { n: level + 1 }))}</span>` : ""}</p></div></header>
      <div class="cm-lu-cards">${cards.join("")}</div>
      <section class="cm-lu-add">
        <h3><i class="fa-solid fa-plus"></i> ${esc(this.t("AddClass"))}</h3>
        <p class="cm-hint">${esc(gestalt ? this.t("AddClassGestalt") : this.t("AddClassHint"))}</p>
        ${addHTML}
        <div class="cm-lu-add-go"><button type="button" class="cm-primary" data-action="cmAddClass" ${picked && level < max ? "" : "disabled"}>
          <i class="fa-solid fa-plus"></i> ${esc(this.t("AddClassButton", { name: picked?.name ?? this.t("StepClass") }))}</button></div>
      </section>
    </div>`;
  }

  #waitingHTML() {
    const label = this.t("StepPowers").toLowerCase();
    return `<div class="cm-building"><i class="fa-solid fa-angles-up"></i>
      <h2>${esc(this.t("Waiting"))}</h2><p class="cm-hint">${esc(this.t("WaitingHint", { spells: label }))}</p>
      <div class="cm-nav"><button type="button" data-action="cmBackToLevelUp"><i class="fa-solid fa-chevron-left"></i> ${esc(this.t("Back"))}</button>
      <button type="button" class="cm-primary" data-action="cmContinue">${esc(this.t("Continue"))} <i class="fa-solid fa-chevron-right"></i></button></div></div>`;
  }

  /**
   * Wait in the "finish the level-up window" view. When an advancement window for this character completes, move on
   * to picking new spells (or finish if there are none).
   * @param {string} [classId]  The class that gains the level, so its spells come first.
   */
  async #waitForAdvancement(classId) {
    this.levelledClassId = classId ?? null;
    this.phase = "waiting";
    this.#unhookWaiting();
    this.waitHook = Hooks.on("dnd5e.advancementManagerComplete", manager => {
      if ( manager?.actor !== this.actor ) return;
      // Gestalt may open a catch-up window right after; give the actor update a moment, then move on.
      setTimeout(() => { if ( this.phase === "waiting" ) Charactermancer.#onContinue.call(this); }, 400);
    });
    return this.render({ force: true });
  }

  #unhookWaiting() {
    if ( this.waitHook ) Hooks.off("dnd5e.advancementManagerComplete", this.waitHook);
    this.waitHook = null;
  }

  static async #onLevelClass(event, target) {
    const cls = this.actor.items.get(target.dataset.class);
    if ( !cls ) return;
    const Manager = dnd5e.applications.advancement?.AdvancementManager;
    if ( !Manager || game.settings.get("dnd5e", "disableAdvancements") ) {
      await cls.update({ "system.levels": cls.system.levels + 1 });
      this.levelledClassId = cls.id;
      return Charactermancer.#onContinue.call(this);
    }
    const manager = Manager.forLevelChange(this.actor, cls.id, 1);
    if ( !manager.steps.length ) {
      await cls.update({ "system.levels": cls.system.levels + 1 });
      this.levelledClassId = cls.id;
      return Charactermancer.#onContinue.call(this);
    }
    await this.#waitForAdvancement(cls.id);
    manager.render({ force: true });
  }

  static async #onLevelBoth() {
    const g = this.gestalt;
    if ( !g ) return;
    await this.#waitForAdvancement(null);
    await g.levelUpTogether(this.actor);
  }

  static async #onCatchUp() {
    const g = this.gestalt;
    if ( !g ) return;
    await this.#waitForAdvancement(null);
    await g.catchUp(this.actor);
  }

  static async #onAddClass() {
    const uuid = this.cmState.picks.class;
    if ( !uuid ) return;
    const data = await this.#itemData(uuid);
    if ( !data ) return;
    data.system.levels = 1;
    await this.#waitForAdvancement(null);
    const Manager = dnd5e.applications.advancement?.AdvancementManager;
    if ( Manager && !game.settings.get("dnd5e", "disableAdvancements") ) {
      const manager = Manager.forNewItem(this.actor, data);
      if ( manager.steps.length ) {
        // Gestalt rules may ask "multiclass or gestalt?" first and open their own window.
        manager.render({ force: true });
        return;
      }
    }
    await this.actor.createEmbeddedDocuments("Item", [data]);
    return Charactermancer.#onContinue.call(this);
  }

  /** On to new spells, or finish when there are none to pick. */
  static async #onContinue() {
    this.#unhookWaiting();
    this.phase = "powers";
    this.spellChoices = null;
    this.cmState.spells = new Set();
    await this.#preparePowers();
    if ( !this.spellChoices?.length ) return this.#done();
    return this.render({ force: true });
  }

  static #onBackToLevelUp() {
    this.#unhookWaiting();
    this.phase = "levelup";
    delete this.cmState.picks.class;
    return this.render({ force: true });
  }

  async _onClose(options) {
    this.#unhookWaiting();
    return super._onClose?.(options);
  }

  async #done() {
    this.phase = "done";
    ui.notifications.info(this.t("Done", { name: this.actor.name }));
    this.actor.sheet?.render({ force: true });
    return this.close();
  }

  /* -------------------------------------------- */
  /*  Events                                      */
  /* -------------------------------------------- */

  #onField(event) {
    const input = event.currentTarget;
    const path = input.dataset.cmField;
    let value = input.type === "checkbox" ? input.checked : input.value;
    let rerender = true;
    if ( path === "showAllSpellLevels" ) {
      this.showAllSpellLevels = value;
      return this.render();
    }
    if ( path === "level" ) value = Math.clamp(Number(value) || 1, 1, 20);
    if ( path.startsWith("abilities.assign.") ) value = value === "" ? null : Number(value);
    if ( path.startsWith("abilities.manual.") ) value = Math.clamp(Number(value) || 10, 1, 30);
    if ( path.startsWith("equipment.wealth.") ) value = value === "" ? null : Math.max(0, Number(value) || 0);
    if ( path.startsWith("equipment.takeWealth.") ) value = !!value;
    if ( path.startsWith("details.") || path.startsWith("story.") || (path === "tokenImg") ) rerender = false;
    if ( path === "name" ) rerender = false;
    foundry.utils.setProperty(this.cmState, path, value);
    if ( path === "name" ) this.#refreshNav();
    if ( rerender ) this.render();
  }

  /** Update Next's state and the summary without a full render (keeps focus in text fields). */
  #refreshNav() {
    const next = this.element.querySelector("[data-action=cmNext]");
    if ( next ) next.disabled = !this.#stepValid(this.step);
    const name = this.element.querySelector(".cm-chip-name");
    if ( name ) name.textContent = this.cmState.name;
  }

  /** Pull the values of every text field into state before moving away from a step. */
  #harvest() {
    for ( const input of this.element?.querySelectorAll("[data-cm-field]") ?? [] ) {
      if ( input.type === "radio" && !input.checked ) continue;
      const path = input.dataset.cmField;
      if ( !(input.type === "text" || input.tagName === "TEXTAREA") ) continue;
      foundry.utils.setProperty(this.cmState, path, input.value);
    }
  }

  async goTo(index) {
    this.#harvest();
    this.stepIndex = Math.clamp(index, 0, this.steps.length - 1);
    return this.render();
  }

  static #onStep(event, target) {
    return this.goTo(Number(target.dataset.index));
  }

  static #onBack() {
    return this.goTo(this.stepIndex - 1);
  }

  static #onNext() {
    this.#harvest();
    if ( !this.#stepValid(this.step) ) return;
    return this.goTo(this.stepIndex + 1);
  }

  static async #onPick(event, target) {
    const { step, uuid } = target.dataset;
    this.#harvest();
    if ( uuid ) await this.loadDoc(uuid);
    if ( this.cmState.picks[step] !== (uuid || undefined) ) {
      // New class or background: their equipment choices no longer apply.
      if ( ["class", "background"].includes(step) ) {
        this.cmState.equipment.choice = {};
        this.cmState.equipment.item = {};
        delete this.cmState.equipment.wealth[step];
        delete this.cmState.equipment.takeWealth[step];
      }
    }
    if ( uuid ) this.cmState.picks[step] = uuid;
    else delete this.cmState.picks[step];
    return this.render();
  }

  static #onBrowse(event, target) {
    const key = target.dataset.target ?? target.dataset.cmEdit ?? "img";
    this.#harvest();
    const FP = foundry.applications.apps.FilePicker.implementation;
    new FP({
      type: "image",
      current: this.cmState[key] || "",
      callback: path => {
        this.cmState[key] = path;
        this.render();
      }
    }).render({ force: true });
  }

  static async #onRandomName() {
    this.#harvest();
    for ( const ref of this.cm.nameTables ?? [] ) {
      const table = await this.#nameTable(ref);
      if ( !table ) continue;
      const draw = await table.draw({ displayChat: false });
      const text = (draw?.results ?? []).map(r => r.name || r.text || r.description).filter(_ => _).join(" ");
      if ( text ) {
        this.cmState.name = text.replace(/<[^>]+>/g, "").trim();
        return this.render();
      }
    }
  }

  /** A name table for the picked species, falling back to the first table given. */
  async #nameTable(ref) {
    if ( typeof ref === "function" ) ref = ref(this);
    if ( !ref ) return null;
    return fromUuid(ref);
  }

  static #onMethod(event, target) {
    this.cmState.abilities.method = target.dataset.method;
    return this.render();
  }

  static #onPointBuy(event, target) {
    const pb = this.cm.pointBuy ?? POINT_BUY;
    const k = target.dataset.ability;
    const v = Math.clamp(this.cmState.abilities.pointBuy[k] + Number(target.dataset.delta), pb.min, pb.max);
    this.cmState.abilities.pointBuy[k] = v;
    return this.render();
  }

  static async #onRoll() {
    const rolls = [];
    for ( let i = 0; i < 6; i++ ) {
      const roll = await new Roll(this.cm.rollFormula ?? "4d6kh3").evaluate();
      const dice = roll.dice[0]?.results.map(r => (r.discarded || !r.active ? `(${r.result})` : String(r.result))) ?? [];
      rolls.push({ total: roll.total, dice });
    }
    this.cmState.abilities.rolls = rolls;
    this.cmState.abilities.assign = Object.fromEntries(ABILITY_KEYS.map(k => [k, null]));
    if ( this.cm.postRollsToChat !== false ) {
      ChatMessage.implementation.create({
        speaker: ChatMessage.implementation.getSpeaker({ alias: this.cmState.name || this.t("Title") }),
        content: `<p><strong>${esc(this.t("Title"))}</strong>: ${esc(this.t("MethodRoll"))}</p><p>${rolls.map(r => `<strong>${r.total}</strong> <small>[${esc(r.dice.join(", "))}]</small>`).join(" &middot; ")}</p>`
      });
    }
    return this.render();
  }

  static async #onRollWealth(event, target) {
    const id = target.dataset.source;
    const doc = this.#equipmentSources().find(src => src.id === id)?.doc;
    if ( !doc?.system?.wealth ) return;
    const roll = await new Roll(String(doc.system.wealth)).evaluate();
    this.cmState.equipment.wealth[id] = roll.total;
    return this.render();
  }

  static #onBuy(event, target) {
    const item = this.shopIndex?.find(i => i.uuid === target.dataset.uuid);
    if ( !item ) return;
    const left = this.#moneyTotal() - this.#cartTotal();
    if ( item.price > left && !game.user.isGM ) return ui.notifications.warn(this.t("Overspent"));
    const existing = this.cmState.equipment.cart.find(c => c.uuid === item.uuid);
    if ( existing ) existing.qty += 1;
    else this.cmState.equipment.cart.push({ uuid: item.uuid, name: item.name, price: item.price, qty: 1 });
    return this.render();
  }

  static #onUnbuy(event, target) {
    const cart = this.cmState.equipment.cart;
    const c = cart[Number(target.dataset.index)];
    if ( !c ) return;
    if ( c.qty > 1 ) c.qty -= 1;
    else cart.splice(Number(target.dataset.index), 1);
    return this.render();
  }

  static async #onCreate() {
    this.#harvest();
    if ( this.#missing().length ) return this.render();
    return this.build();
  }

  static #onToggleSpell(event, target) {
    const uuid = target.dataset.uuid;
    if ( this.cmState.spells.has(uuid) ) this.cmState.spells.delete(uuid);
    else {
      const level = this.spellChoices?.find(s => s.uuid === uuid)?.level ?? 0;
      const cap = level ? this.spellCaps?.known : this.spellCaps?.cantrips;
      if ( cap != null ) {
        const picked = [...this.cmState.spells].filter(u => !(this.spellChoices?.find(s => s.uuid === u)?.level ?? 0) === !level).length;
        if ( picked >= cap ) {
          ui.notifications.warn(this.t(level ? "KnownLimit" : "CantripLimit", { n: cap }));
          return;
        }
      }
      this.cmState.spells.add(uuid);
    }
    target.classList.toggle("selected", this.cmState.spells.has(uuid));
    const chip = this.element.querySelector(".cm-powers .cm-chip");
    if ( chip ) chip.textContent = this.t("PowersPicked", { n: this.cmState.spells.size });
  }

  static async #onFinish(event, target) {
    if ( !target.dataset.skip && this.cmState.spells.size ) {
      const toCreate = [];
      for ( const uuid of this.cmState.spells ) {
        const data = await this.#itemData(uuid);
        if ( !data ) continue;
        const cls = this.spellChoices?.find(s => s.uuid === uuid)?.cls ?? this.spellClass;
        const type = cls?.spellcasting?.type ?? cls?.system?.spellcasting?.type;
        const method = (type && (type in (CONFIG.DND5E.spellcasting ?? {}))) ? type : "spell";
        data.system ??= {};
        if ( cls?.identifier ) data.system.sourceClass = cls.identifier;
        data.system.method = method;
        if ( (Number(data.system.level) || 0) > 0 ) data.system.prepared = 1;
        toCreate.push(data);
      }
      if ( toCreate.length ) await this.actor.createEmbeddedDocuments("Item", toCreate);
    }
    return this.#done();
  }

}

/* -------------------------------------------- */
/*  Registration                                */
/* -------------------------------------------- */

/**
 * Open the Charactermancer.
 * @param {object} config
 * @param {Actor} [actor]  A blank character to build into.
 */
export function openCharactermancer(config, actor = null) {
  const mode = actor?.items.some(i => i.type === "class") ? "levelup" : "create";
  if ( mode === "levelup" && !actor.isOwner ) return null;
  if ( !actor && !game.user.can("ACTOR_CREATE") ) {
    ui.notifications.warn(new Charactermancer(config).t("NoPermission"));
    return null;
  }
  const id = `${config.moduleId}-charactermancer${actor ? `-${actor.id}` : ""}`;
  const existing = foundry.applications.instances.get(id);
  if ( existing ) return existing.render({ force: true });
  const app = new Charactermancer(config, { actor, mode });
  app.render({ force: true });
  return app;
}

/**
 * Add the Charactermancer's buttons: in the Actors sidebar, in the Create Actor dialog's place (a header button),
 * and in a blank character's sheet menu.
 * @param {object} config
 * @param {() => boolean} [config.enabled]  Whether this module's Charactermancer should show (for worlds running both).
 */
export function registerCharactermancer(config) {
  const enabled = () => (config.enabled ? config.enabled() : true);
  const label = config.strings?.Open ?? CM_STRINGS.Open;

  Hooks.on("renderActorDirectory", (app, html) => {
    if ( !enabled() || !game.user.can("ACTOR_CREATE") ) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const header = root?.querySelector(".directory-header .header-actions") ?? root?.querySelector(".header-actions");
    if ( !header || header.querySelector(`[data-cm="${config.moduleId}"]`) ) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.cm = config.moduleId;
    button.className = `charactermancer-open ${(config.cssClasses ?? []).map(c => `${c}-open`).join(" ")}`;
    button.innerHTML = `<i class="${config.icon ?? "fa-solid fa-user-plus"}"></i> <span>${esc(label)}</span>`;
    button.addEventListener("click", ev => {
      ev.preventDefault();
      openCharactermancer(config);
    });
    header.append(button);
  });

  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    const actor = app.document;
    if ( !enabled() || !actor?.isOwner || actor.type !== "character" ) return;
    const built = actor.items.some(i => i.type === "class");
    const action = `${config.moduleId}-charactermancer`;
    if ( controls.some(c => c.action === action) ) return;
    const open = () => openCharactermancer(config, app.document);
    try {
      app.options.actions ??= {};
      app.options.actions[action] ??= open;
    } catch(err) { /* onClick still works */ }
    controls.unshift({
      icon: built ? "fa-solid fa-angles-up" : (config.icon ?? "fa-solid fa-user-plus"),
      label: built ? (config.strings?.LevelUp ?? CM_STRINGS.LevelUp) : label,
      action, onClick: open, visible: true
    });
  });
}
