import { MODULE_ID } from "./constants.mjs";

/*
 * Per-character sheet colors. An actor's owner picks colors from the sheet's header menu ("Sheet Colors");
 * they are stored on the actor, so everyone who opens that sheet sees them (each user can turn this off).
 */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const KEYS = ["primary", "secondary", "green", "background"];
const HEX = /^#[0-9a-f]{6}$/i;

/** Defaults per base theme, matching theme.css. */
const THEME_DEFAULTS = {
  default: { primary: "#2b9bff", secondary: "#ff8a1f", green: "#3fd18a", background: "#0f1c2d" },
  paragon: { primary: "#2f8cff", secondary: "#ff9d33", green: "#35e0a0", background: "#0f1c2d" },
  renegade: { primary: "#e5372b", secondary: "#ff8a1f", green: "#5bd67a", background: "#1f1012" }
};

export const SHEET_PRESETS = {
  alliance: { label: "ME5E.SheetColors.Preset.Alliance", colors: THEME_DEFAULTS.default },
  paragon: { label: "ME5E.SheetColors.Preset.Paragon", colors: { primary: "#3aa0ff", secondary: "#6fd3ff", green: "#35e0a0", background: "#0e1b2f" } },
  renegade: { label: "ME5E.SheetColors.Preset.Renegade", colors: THEME_DEFAULTS.renegade },
  asari: { label: "ME5E.SheetColors.Preset.Asari", colors: { primary: "#8b6bff", secondary: "#4fe3ff", green: "#5fe0b0", background: "#151132" } },
  krogan: { label: "ME5E.SheetColors.Preset.Krogan", colors: { primary: "#d08a3c", secondary: "#e8d25a", green: "#8fcf5a", background: "#1d1710" } },
  turian: { label: "ME5E.SheetColors.Preset.Turian", colors: { primary: "#4f9fd6", secondary: "#e3e7ec", green: "#58d49a", background: "#121a22" } },
  salarian: { label: "ME5E.SheetColors.Preset.Salarian", colors: { primary: "#43c27a", secondary: "#ffb347", green: "#9be36b", background: "#0e1d16" } },
  quarian: { label: "ME5E.SheetColors.Preset.Quarian", colors: { primary: "#a36be0", secondary: "#ffb347", green: "#5fd6a0", background: "#171126" } },
  geth: { label: "ME5E.SheetColors.Preset.Geth", colors: { primary: "#3ab3a4", secondary: "#ff5d4a", green: "#7be0a5", background: "#0b1b1b" } },
  cerberus: { label: "ME5E.SheetColors.Preset.Cerberus", colors: { primary: "#aeb8c6", secondary: "#f2b234", green: "#6fd39a", background: "#15181d" } },
  amalgamate: { label: "ME5E.SheetColors.Preset.Amalgamate", colors: { primary: "#3fd1b4", secondary: "#e06bff", green: "#a6e86b", background: "#0d1a1c" } }
};

/** The colors an actor's owner saved, or null. */
export function getSheetColors(actor) {
  const c = actor?.getFlag?.(MODULE_ID, "sheetColors");
  if ( !c ) return null;
  const out = {};
  for ( const k of KEYS ) if ( HEX.test(c[k] ?? "") ) out[k] = c[k];
  return Object.keys(out).length ? out : null;
}

const PROPS = [
  "--me5e-primary", "--me5e-primary-bright", "--me5e-secondary", "--me5e-secondary-bright",
  "--me5e-accent-green", "--me5e-accent-green-bright", "--me5e-accent-green-dark",
  "--me5e-bg-0", "--me5e-bg-1", "--me5e-bg-2", "--me5e-bg-3", "--me5e-line"
];

/** Inline the colors on a sheet element; clears them when colors is null. */
export function paintSheet(el, colors) {
  if ( !el ) return;
  for ( const p of PROPS ) el.style.removeProperty(p);
  el.classList.toggle("me5e-custom-colors", !!colors);
  if ( !colors ) return;
  const set = (p, v) => el.style.setProperty(p, v);
  if ( colors.primary ) {
    set("--me5e-primary", colors.primary);
    set("--me5e-primary-bright", `color-mix(in srgb, ${colors.primary}, white 42%)`);
  }
  if ( colors.secondary ) {
    set("--me5e-secondary", colors.secondary);
    set("--me5e-secondary-bright", `color-mix(in srgb, ${colors.secondary}, white 38%)`);
  }
  if ( colors.green ) {
    set("--me5e-accent-green", colors.green);
    set("--me5e-accent-green-bright", `color-mix(in srgb, ${colors.green}, white 50%)`);
    set("--me5e-accent-green-dark", `color-mix(in srgb, ${colors.green}, black 62%)`);
  }
  if ( colors.background ) {
    const b = colors.background;
    set("--me5e-bg-0", `color-mix(in srgb, ${b}, black 62%)`);
    set("--me5e-bg-1", `color-mix(in srgb, ${b}, black 32%)`);
    set("--me5e-bg-2", b);
    set("--me5e-bg-3", `color-mix(in srgb, ${b}, white 9%)`);
    set("--me5e-line", `color-mix(in srgb, ${b}, var(--me5e-primary) 32%)`);
  }
}

/** Apply an actor's saved colors to its rendered sheet (called from the sheet's render). */
export function applySheetColors(app) {
  const el = app?.element;
  if ( !el?.style ) return;
  // A sheet that lost the ME5e theme (setting turned off) keeps no leftover colors.
  if ( !el.classList.contains("me5e-sheet") ) return el.classList.contains("me5e-custom-colors") ? paintSheet(el, null) : undefined;
  let show = true;
  try { show = game.settings.get(MODULE_ID, "showSheetColors"); } catch(err) { /* not registered yet */ }
  paintSheet(el, show ? getSheetColors(app.document) : null);
}

function openSheetsOf(actor) {
  return Array.from(foundry.applications.instances.values()).filter(a => a.document === actor && a.element?.classList.contains("me5e-sheet"));
}

/* -------------------------------------------- */

export function registerSheetColors() {
  game.settings.register(MODULE_ID, "showSheetColors", {
    name: "ME5E.SheetColors.Setting.Name",
    hint: "ME5E.SheetColors.Setting.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: () => {
      for ( const app of foundry.applications.instances.values() ) if ( app.element?.classList.contains("me5e-sheet") ) applySheetColors(app);
    }
  });

  // A "Sheet Colors" entry in the header menu of actor sheets the user owns.
  Hooks.on("getHeaderControlsActorSheetV2", (app, controls) => {
    const actor = app.document;
    if ( !actor?.isOwner || !["character", "npc", "vehicle"].includes(actor.type) ) return;
    if ( controls.some(c => c.action === "me5eSheetColors") ) return;
    const open = () => openSheetColors(actor);
    try {
      app.options.actions ??= {};
      app.options.actions.me5eSheetColors ??= open;
    } catch(err) { /* onClick below still works */ }
    controls.push({ icon: "fa-solid fa-palette", label: "ME5E.SheetColors.Title", action: "me5eSheetColors", onClick: open, visible: true });
  });

  // Vehicles and other dnd5e sheets themed by hook: paint after the theme classes are added.
  Hooks.on("renderActorSheetV2", app => applySheetColors(app));
}

/** Open (or bring forward) the Sheet Colors window for an actor. */
export function openSheetColors(actor) {
  const id = `me5e-sheet-colors-${actor.id}`;
  const existing = foundry.applications.instances.get(id);
  if ( existing ) return existing.render({ force: true });
  return new SheetColorsConfig({ document: actor, id }).render({ force: true });
}

/* -------------------------------------------- */

export class SheetColorsConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    classes: ["me5e-sheet-colors"],
    tag: "form",
    window: { title: "ME5E.SheetColors.Title", icon: "fa-solid fa-palette" },
    position: { width: 460, height: "auto" },
    form: { handler: SheetColorsConfig.#onSubmit, closeOnSubmit: true },
    actions: {
      preset: SheetColorsConfig.#onPreset,
      reset: SheetColorsConfig.#onReset
    }
  };

  static PARTS = { form: { template: `modules/${MODULE_ID}/templates/sheet-colors.hbs` } };

  get title() {
    return `${game.i18n.localize("ME5E.SheetColors.Title")}: ${this.options.document?.name ?? ""}`;
  }

  get actor() { return this.options.document; }

  #base() {
    let theme = "default";
    try { theme = game.settings.get(MODULE_ID, "sheetTheme"); } catch(err) { /* default */ }
    return THEME_DEFAULTS[theme] ?? THEME_DEFAULTS.default;
  }

  async _prepareContext() {
    const saved = getSheetColors(this.actor) ?? {};
    const base = this.#base();
    return {
      colors: KEYS.map(key => ({ key, value: saved[key] ?? base[key], label: game.i18n.localize(`ME5E.SheetColors.Color.${key}`) })),
      presets: Object.entries(SHEET_PRESETS).map(([key, p]) => ({
        key, label: game.i18n.localize(p.label),
        swatch: `background:linear-gradient(90deg, ${p.colors.background} 0 25%, ${p.colors.primary} 25% 60%, ${p.colors.secondary} 60%)`
      }))
    };
  }

  _onFirstRender(context, options) {
    super._onFirstRender?.(context, options);
    // Live preview on the actor's open sheets while picking.
    this.element.addEventListener("input", () => this.#preview());
  }

  #read() {
    const out = {};
    for ( const k of KEYS ) {
      const v = this.element.querySelector(`[name="${k}"]`)?.value;
      if ( HEX.test(v ?? "") ) out[k] = v;
    }
    return out;
  }

  #preview(colors = this.#read()) {
    for ( const sheet of openSheetsOf(this.actor) ) paintSheet(sheet.element, colors);
  }

  _onClose(options) {
    // Undo an unsaved preview.
    for ( const sheet of openSheetsOf(this.actor) ) applySheetColors(sheet);
    return super._onClose?.(options);
  }

  static async #onSubmit() {
    await this.actor.setFlag(MODULE_ID, "sheetColors", this.#read());
  }

  static #onPreset(event, target) {
    const preset = SHEET_PRESETS[target.dataset.preset];
    if ( !preset ) return;
    for ( const [k, v] of Object.entries(preset.colors) ) {
      const input = this.element.querySelector(`[name="${k}"]`);
      if ( input ) input.value = v;
    }
    this.#preview();
  }

  static async #onReset() {
    await this.actor.unsetFlag(MODULE_ID, "sheetColors");
    this.close();
  }
}
