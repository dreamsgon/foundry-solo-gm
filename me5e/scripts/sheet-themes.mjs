import { MODULE_ID } from "./constants.mjs";
import { HEX, KEYS, SHEET_PRESETS, THEME_DEFAULTS } from "./theme-presets.mjs";
import { applySheetColors, paintSheet } from "./sheet-colors.mjs";
import { fontChoices } from "./mc-config.mjs";

/*
 * Sheet themes: each player picks how ME5e sheets look for them. The choice is stored on the player's own User,
 * so it follows them to any device and nobody else's sheets change. A player can also make, rename and delete
 * themes of their own (four colors and a font).
 *
 * What a sheet shows, first match wins: the character's own Sheet Colors (if this player shows them), then the
 * player's theme. Alliance, Paragon and Renegade are the classic built-in looks; the rest paint their colors.
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const FLAG = "sheetTheme";
const MAX_CUSTOM = 24;

/** Built-in themes, in the order the picker shows them. base: the theme.css class they build on. */
export const BUILTIN_THEMES = {
  alliance: { base: "default", label: "ME5E.SheetColors.Preset.Alliance", colors: null, swatch: THEME_DEFAULTS.default },
  paragon: { base: "paragon", label: "ME5E.SheetColors.Preset.Paragon", colors: null, swatch: THEME_DEFAULTS.paragon },
  renegade: { base: "renegade", label: "ME5E.SheetColors.Preset.Renegade", colors: null, swatch: THEME_DEFAULTS.renegade },
  ...Object.fromEntries(["asari", "krogan", "turian", "salarian", "quarian", "geth", "cerberus", "amalgamate", "omega"].map(k => [k, {
    base: "default", label: SHEET_PRESETS[k].label, colors: SHEET_PRESETS[k].colors, swatch: SHEET_PRESETS[k].colors
  }]))
};

/** The old per-device "Mass Effect sheet theme" setting, read once for players who haven't picked a theme yet. */
const LEGACY = { default: "alliance", paragon: "paragon", renegade: "renegade" };

const cleanColors = c => {
  const out = {};
  for ( const k of KEYS ) out[k] = HEX.test(c?.[k] ?? "") ? c[k] : THEME_DEFAULTS.default[k];
  return out;
};
const cleanText = (t, max = 40) => String(t ?? "").replace(/[<>]/g, "").trim().slice(0, max);

/**
 * A player's saved sheet theme settings, checked and filled in.
 * @param {User} [user]
 * @returns {{active: string, font: string, custom: {id: string, name: string, colors: object}[]}}
 */
export function getThemeSettings(user = game.user) {
  const saved = user?.getFlag?.(MODULE_ID, FLAG) ?? {};
  const custom = (Array.isArray(saved.custom) ? saved.custom : []).filter(t => t?.id).slice(0, MAX_CUSTOM)
    .map(t => ({ id: String(t.id), name: cleanText(t.name) || game.i18n.localize("ME5E.SheetThemes.Untitled"), colors: cleanColors(t.colors) }));
  let active = saved.active;
  if ( !active ) {
    let legacy = "default";
    try { legacy = game.settings.get(MODULE_ID, "sheetTheme"); } catch(err) { /* not registered yet */ }
    active = LEGACY[legacy] ?? "alliance";
  }
  if ( !(active in BUILTIN_THEMES) && !custom.some(t => t.id === active) ) active = "alliance";
  return { active, font: cleanText(saved.font, 80), custom };
}

/**
 * Resolve a theme key against a player's settings.
 * @param {object} settings  From getThemeSettings.
 * @returns {{key: string, base: string, colors: object|null, font: string|null}}
 */
export function resolveTheme(settings) {
  const key = settings.active;
  const builtin = BUILTIN_THEMES[key];
  if ( builtin ) return { key, base: builtin.base, colors: builtin.colors, font: settings.font || null };
  const custom = settings.custom.find(t => t.id === key);
  return { key, base: "default", colors: custom?.colors ?? null, font: settings.font || null };
}

/** This player's sheet theme. */
export function getPlayerTheme() {
  try { return resolveTheme(getThemeSettings()); }
  catch(err) { return { key: "alliance", base: "default", colors: null, font: null }; }
}

/** The theme.css class suffix for this player's theme: default, paragon or renegade. */
export function sheetThemeClass() {
  return getPlayerTheme().base;
}

const BASE_CLASSES = ["me5e-theme-default", "me5e-theme-paragon", "me5e-theme-renegade"];

/** Every open window wearing the ME5e sheet look. */
function themedApps() {
  return Array.from(foundry.applications.instances.values()).filter(a => a.element?.classList.contains("me5e-sheet"));
}

/** Re-apply this player's saved theme to every open ME5e sheet, without re-rendering. */
export function refreshSheetThemes() {
  const base = getPlayerTheme().base;
  for ( const app of themedApps() ) {
    app.element.classList.remove(...BASE_CLASSES);
    app.element.classList.add(`me5e-theme-${base}`);
    applySheetColors(app);
  }
}

/* -------------------------------------------- */

export function registerSheetThemes() {
  game.settings.registerMenu(MODULE_ID, "sheetThemesMenu", {
    name: "ME5E.SheetThemes.Title",
    label: "ME5E.SheetThemes.Open",
    hint: "ME5E.SheetThemes.MenuHint",
    icon: "fa-solid fa-swatchbook",
    type: SheetThemesConfig,
    restricted: false
  });

  // "Sheet Theme" in the header menu of every ME5e-themed actor sheet, for whoever is looking at it.
  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    if ( !["character", "npc", "vehicle", "group", "encounter", "faction"].includes(app.document?.type) ) return;
    if ( controls.some(c => c.action === "me5eSheetTheme") ) return;
    try {
      app.options.actions ??= {};
      app.options.actions.me5eSheetTheme ??= openSheetThemes;
    } catch(err) { /* onClick below still works */ }
    controls.push({ icon: "fa-solid fa-swatchbook", label: "ME5E.SheetThemes.Title", action: "me5eSheetTheme", onClick: openSheetThemes, visible: true });
  });

  // The theme follows the player: when it changes on another device, open sheets here catch up.
  Hooks.on("updateUser", (user, changes) => {
    if ( user.isSelf && foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) ) refreshSheetThemes();
  });
}

/** Open (or bring forward) this player's Sheet Themes window. */
export function openSheetThemes() {
  const existing = foundry.applications.instances.get("me5e-sheet-themes");
  if ( existing ) return existing.render({ force: true });
  return new SheetThemesConfig().render({ force: true });
}

/* -------------------------------------------- */

export class SheetThemesConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this.#state = foundry.utils.deepClone(getThemeSettings());
    let show = true;
    try { show = game.settings.get(MODULE_ID, "showSheetColors"); } catch(err) { /* default */ }
    this.#showCharacterColors = show;
  }

  static DEFAULT_OPTIONS = {
    id: "me5e-sheet-themes",
    classes: ["me5e-sheet-colors", "me5e-sheet-themes"],
    tag: "form",
    window: { title: "ME5E.SheetThemes.Title", icon: "fa-solid fa-swatchbook", resizable: true },
    position: { width: 600, height: "auto" },
    form: { handler: SheetThemesConfig.#onSubmit, closeOnSubmit: true },
    actions: {
      choose: SheetThemesConfig.#onChoose,
      create: SheetThemesConfig.#onCreate,
      duplicate: SheetThemesConfig.#onDuplicate,
      remove: SheetThemesConfig.#onRemove,
      preset: SheetThemesConfig.#onPreset
    }
  };

  static PARTS = { form: { template: `modules/${MODULE_ID}/templates/sheet-themes.hbs` } };

  /** The settings being edited (saved on Save). */
  #state;
  #showCharacterColors;
  #saved = false;

  /** The custom theme being edited, if the chosen theme is one. */
  get #editing() {
    return this.#state.custom.find(t => t.id === this.#state.active) ?? null;
  }

  async _prepareContext() {
    const state = this.#state;
    const swatch = c => `background:linear-gradient(90deg, ${c.background} 0 30%, ${c.primary} 30% 65%, ${c.secondary} 65% 85%, ${c.green} 85%)`;
    const editing = this.#editing;
    const fonts = fontChoices();
    if ( state.font && !fonts.includes(state.font) ) fonts.push(state.font);
    return {
      builtins: Object.entries(BUILTIN_THEMES).map(([key, t]) => ({
        key, label: game.i18n.localize(t.label), swatch: swatch(t.swatch), active: key === state.active
      })),
      custom: state.custom.map(t => ({ key: t.id, label: t.name, swatch: swatch(t.colors), active: t.id === state.active })),
      canCreate: state.custom.length < MAX_CUSTOM,
      editing: editing ? {
        name: editing.name,
        colors: KEYS.map(key => ({ key, value: editing.colors[key], label: game.i18n.localize(`ME5E.SheetColors.Color.${key}`) })),
        presets: Object.entries(SHEET_PRESETS).map(([key, p]) => ({ key, label: game.i18n.localize(p.label), swatch: swatch(p.colors) }))
      } : null,
      fonts: [{ value: "", label: game.i18n.localize("ME5E.SheetThemes.FontDefault"), selected: !state.font },
        ...fonts.map(f => ({ value: f, label: f, selected: f === state.font }))],
      showCharacterColors: this.#showCharacterColors
    };
  }

  _onRender(context, options) {
    super._onRender(context, options);
    this.#preview();
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    // Edits to the custom theme, the font and the checkbox preview live on every open ME5e sheet.
    this.element.addEventListener("input", event => this.#onInput(event));
    this.element.addEventListener("change", event => this.#onInput(event));
  }

  #onInput(event) {
    const t = event.target;
    const editing = this.#editing;
    if ( (t.name === "name") && editing ) {
      editing.name = cleanText(t.value) || game.i18n.localize("ME5E.SheetThemes.Untitled");
      const label = this.element.querySelector(`.mst-card[data-key="${CSS.escape(editing.id)}"] .mst-name`);
      if ( label ) label.textContent = editing.name;
    }
    else if ( KEYS.includes(t.name) && editing && HEX.test(t.value) ) {
      editing.colors[t.name] = t.value;
      const sw = this.element.querySelector(`.mst-card[data-key="${CSS.escape(editing.id)}"] .mcc-swatch`);
      const c = editing.colors;
      if ( sw ) sw.style.background = `linear-gradient(90deg, ${c.background} 0 30%, ${c.primary} 30% 65%, ${c.secondary} 65% 85%, ${c.green} 85%)`;
    }
    else if ( t.name === "font" ) this.#state.font = cleanText(t.value, 80);
    else if ( t.name === "showCharacterColors" ) this.#showCharacterColors = t.checked;
    else return;
    this.#preview();
  }

  /** Show the theme being edited on every open ME5e sheet. */
  #preview() {
    const theme = resolveTheme(this.#state);
    for ( const app of themedApps() ) {
      const el = app.element;
      el.classList.remove(...BASE_CLASSES);
      el.classList.add(`me5e-theme-${theme.base}`);
      const own = (this.#showCharacterColors && (app.document instanceof Actor)) ? app.document.getFlag(MODULE_ID, "sheetColors") : null;
      paintSheet(el, (own && Object.keys(own).length) ? own : theme.colors, theme.font);
    }
  }

  _onClose(options) {
    // Undo an unsaved preview.
    if ( !this.#saved ) refreshSheetThemes();
    return super._onClose?.(options);
  }

  static async #onSubmit() {
    this.#saved = true;
    const state = this.#state;
    await game.user.setFlag(MODULE_ID, FLAG, { active: state.active, font: state.font, custom: state.custom });
    // Keep the per-device setting in step, for anything that still reads it.
    const base = resolveTheme(state).base;
    try { if ( game.settings.get(MODULE_ID, "sheetTheme") !== base ) await game.settings.set(MODULE_ID, "sheetTheme", base); } catch(err) { /* fine */ }
    try {
      if ( game.settings.get(MODULE_ID, "showSheetColors") !== this.#showCharacterColors ) {
        await game.settings.set(MODULE_ID, "showSheetColors", this.#showCharacterColors);
      }
    } catch(err) { /* fine */ }
    refreshSheetThemes();
  }

  static #onChoose(event, target) {
    const key = target.dataset.key;
    if ( !key ) return;
    this.#state.active = key;
    this.render();
  }

  /** A new theme of your own, starting from the colors on screen now. */
  static #onCreate() {
    const state = this.#state;
    if ( state.custom.length >= MAX_CUSTOM ) return;
    const current = resolveTheme(state);
    const colors = foundry.utils.deepClone(current.colors ?? BUILTIN_THEMES[current.key]?.swatch ?? THEME_DEFAULTS.default);
    const n = state.custom.length + 1;
    const theme = { id: foundry.utils.randomID(), name: game.i18n.format("ME5E.SheetThemes.NewName", { n }), colors: cleanColors(colors) };
    state.custom.push(theme);
    state.active = theme.id;
    this.render();
  }

  static #onDuplicate() {
    const editing = this.#editing;
    const state = this.#state;
    if ( !editing || (state.custom.length >= MAX_CUSTOM) ) return;
    const copy = { id: foundry.utils.randomID(), name: game.i18n.format("ME5E.SheetThemes.CopyName", { name: editing.name }).slice(0, 40),
      colors: { ...editing.colors } };
    state.custom.push(copy);
    state.active = copy.id;
    this.render();
  }

  static #onRemove() {
    const editing = this.#editing;
    if ( !editing ) return;
    const state = this.#state;
    state.custom = state.custom.filter(t => t !== editing);
    state.active = "alliance";
    this.render();
  }

  /** Start a custom theme from one of the built-in palettes. */
  static #onPreset(event, target) {
    const editing = this.#editing;
    const preset = SHEET_PRESETS[target.dataset.preset];
    if ( !editing || !preset ) return;
    editing.colors = cleanColors(preset.colors);
    this.render();
  }
}
