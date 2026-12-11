import { MODULE_ID } from "./constants.mjs";

/* Mission Computer customization: a world setting the GM edits in "Customize Mission Computer". */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** The twelve button positions, in stage order. */
export const SLOTS = ["codex", "journal", "squad", "map", "equipment", "resume", "rules", "ship", "options", "logout", "mod", "photo"];

/** What a button can do, with its default label key. */
export const ACTIONS = {
  resume: "ME5E.MissionComputer.Resume",
  character: "ME5E.MissionComputer.Squad",
  ship: "ME5E.MissionComputer.Ship",
  galaxy: "ME5E.MissionComputer.GalaxyMap",
  codex: "ME5E.MissionComputer.Codex",
  journal: "ME5E.MissionComputer.Journal",
  rules: "ME5E.MissionComputer.Rules",
  starshipOps: "ME5E.MissionComputer.StarshipOps",
  equipment: "ME5E.MissionComputer.Equipment",
  scenes: "ME5E.MissionComputer.Scenes",
  options: "ME5E.MissionComputer.Options",
  modSettings: "ME5E.MissionComputer.ModSettings",
  photo: "ME5E.MissionComputer.PhotoMode",
  logout: "ME5E.MissionComputer.LogOut",
  document: "ME5E.MissionComputer.Document",
  hidden: "ME5E.MissionComputer.Hidden"
};

const DEFAULT_ACTIONS = {
  codex: "codex", journal: "journal", squad: "character", map: "galaxy", equipment: "equipment",
  resume: "resume", rules: "rules", ship: "ship", options: "options", logout: "logout", mod: "modSettings", photo: "photo"
};

export const DEFAULT_COLORS = { panel: "#4e96d2", hover: "#ff9a3c", text: "#d7ecff", hoverText: "#1c0d02", backdrop: "#3896eb" };

export const DEFAULT_CONFIG = {
  title: "",
  greeting: "",
  greetingGM: "",
  shipLine: "",
  colors: { ...DEFAULT_COLORS },
  fonts: { display: "Orbitron", body: "Archivo" },
  background: "",
  backgroundDim: 0.55,
  buttons: Object.fromEntries(SLOTS.map(s => [s, { label: "", action: DEFAULT_ACTIONS[s], uuid: "" }])),
  tipsMode: "both",
  tips: "",
  shipUuid: "",
  layout: { subtitle: true, hub: true, rings: true, tips: true, motion: true },
  squad: {
    mode: "auto", members: [], roles: {}, portrait: "actor", skills: "all",
    panels: { vitals: true, abilities: true, skills: true, loadout: true, actions: true }
  },
  fleet: {
    mode: "auto", ships: [], images: {}, taglines: {},
    panels: { specs: true, status: true, weapons: true, systems: true }
  }
};

/** Ready-made color schemes for the Mission Computer. */
export const PRESETS = {
  alliance: { label: "ME5E.MC.Config.Preset.Alliance", colors: { ...DEFAULT_COLORS } },
  paragon: { label: "ME5E.MC.Config.Preset.Paragon", colors: { panel: "#3f8fe0", hover: "#6fd3ff", text: "#e2f3ff", hoverText: "#04213a", backdrop: "#2f7fe0" } },
  renegade: { label: "ME5E.MC.Config.Preset.Renegade", colors: { panel: "#c0453a", hover: "#ff9a3c", text: "#ffe2db", hoverText: "#2a0a04", backdrop: "#a8261c" } },
  cerberus: { label: "ME5E.MC.Config.Preset.Cerberus", colors: { panel: "#8a96a6", hover: "#f2b234", text: "#f1f4f8", hoverText: "#231700", backdrop: "#4b5866" } },
  geth: { label: "ME5E.MC.Config.Preset.Geth", colors: { panel: "#3a9c8e", hover: "#ff5d4a", text: "#dcfff8", hoverText: "#2a0500", backdrop: "#0f6c64" } },
  biotic: { label: "ME5E.MC.Config.Preset.Biotic", colors: { panel: "#6d5ae0", hover: "#4fe3ff", text: "#ece8ff", hoverText: "#05202a", backdrop: "#4a33c8" } },
  emerald: { label: "ME5E.MC.Config.Preset.Emerald", colors: { panel: "#3fae7c", hover: "#ff9a3c", text: "#e3fff1", hoverText: "#1c0d02", backdrop: "#1f8a5a" } }
};

const HEX = /^#[0-9a-f]{6}$/i;

/** Stored config merged over the defaults, with values checked. */
export function getMcConfig() {
  let stored = {};
  try { stored = game.settings.get(MODULE_ID, "mcConfig") ?? {}; } catch(err) { /* not registered yet */ }
  const cfg = foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_CONFIG), stored, { inplace: false, insertKeys: false });
  for ( const [k, v] of Object.entries(cfg.colors) ) if ( !HEX.test(v) ) cfg.colors[k] = DEFAULT_COLORS[k];
  for ( const slot of SLOTS ) if ( !(cfg.buttons[slot]?.action in ACTIONS) ) cfg.buttons[slot].action = DEFAULT_ACTIONS[slot];
  cfg.backgroundDim = Math.clamp(Number(cfg.backgroundDim) || 0, 0, 0.95);
  // Maps keyed by actor id aren't in the defaults, so mergeObject leaves them out: copy them over.
  const strMap = o => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => typeof v === "string" && v.trim()).map(([k, v]) => [k, v.trim()]));
  cfg.squad.roles = strMap(stored.squad?.roles);
  cfg.fleet.images = strMap(stored.fleet?.images);
  cfg.fleet.taglines = strMap(stored.fleet?.taglines);
  cfg.squad.members = Array.isArray(stored.squad?.members) ? stored.squad.members.filter(i => typeof i === "string") : [];
  cfg.fleet.ships = Array.isArray(stored.fleet?.ships) ? stored.fleet.ships.filter(i => typeof i === "string") : [];
  if ( !["auto", "custom"].includes(cfg.squad.mode) ) cfg.squad.mode = "auto";
  if ( !["auto", "custom"].includes(cfg.fleet.mode) ) cfg.fleet.mode = "auto";
  if ( !["actor", "token"].includes(cfg.squad.portrait) ) cfg.squad.portrait = "actor";
  if ( !["all", "proficient"].includes(cfg.squad.skills) ) cfg.squad.skills = "all";
  return cfg;
}

/** Fonts a user can pick: Foundry's registered fonts plus the bundled two. */
export function fontChoices() {
  const names = new Set(["Orbitron", "Archivo", ...Object.keys(CONFIG.fontDefinitions ?? {})]);
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

/**
 * An absolute URL for a user-picked file, so it resolves the same from an inline style as from a stylesheet.
 * FilePicker paths are relative to the server root ("worlds/x/bg.webp").
 */
export function mediaUrl(path) {
  let url = String(path ?? "").trim();
  if ( !url ) return "";
  if ( !/%[0-9a-f]{2}/i.test(url) ) url = encodeURI(url);
  if ( /^(https?:|data:|blob:|\/)/i.test(url) ) return url;
  try { return foundry.utils.getRoute(url); } catch(err) { return `/${url}`; }
}

const cssString = s => `"${String(s).replace(/["\\\n\r]/g, "")}"`;

/** Inline CSS variables for the Mission Computer's root element. */
export function themeStyle(cfg) {
  const fonts = new Set(fontChoices());
  const display = fonts.has(cfg.fonts.display) ? cfg.fonts.display : "Orbitron";
  const body = fonts.has(cfg.fonts.body) ? cfg.fonts.body : "Archivo";
  const c = cfg.colors;
  const parts = [
    `--mc-panel:${c.panel}`, `--mc-hover:${c.hover}`, `--mc-text:${c.text}`, `--mc-hover-text:${c.hoverText}`, `--mc-backdrop:${c.backdrop}`,
    `--mc-display:${cssString(display)}, "Orbitron", sans-serif`, `--mc-body:${cssString(body)}, "Archivo", sans-serif`,
    `--mc-bg-dim:${cfg.backgroundDim}`
  ];
  if ( cfg.background ) parts.push(`--mc-bg-image:url(${cssString(mediaUrl(cfg.background))})`);
  return parts.join(";");
}

/* -------------------------------------------- */
/*  Settings                                    */
/* -------------------------------------------- */

export function registerMcConfigSettings() {
  game.settings.register(MODULE_ID, "mcConfig", {
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: () => {
      const app = foundry.applications.instances.get("me5e-mission-computer");
      if ( app?.rendered ) app.render();
    }
  });
  game.settings.registerMenu(MODULE_ID, "mcConfigMenu", {
    name: "ME5E.MC.Config.MenuName",
    label: "ME5E.MC.Config.MenuLabel",
    hint: "ME5E.MC.Config.MenuHint",
    icon: "fa-solid fa-satellite-dish",
    type: MissionComputerConfig,
    restricted: true
  });
}

/* -------------------------------------------- */
/*  Configuration app                           */
/* -------------------------------------------- */

export class MissionComputerConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "me5e-mc-config",
    tag: "form",
    classes: ["me5e-mc-config"],
    window: { title: "ME5E.MC.Config.Title", icon: "fa-solid fa-satellite-dish", resizable: true },
    position: { width: 820, height: 740 },
    form: { handler: MissionComputerConfig.#onSubmit, closeOnSubmit: true, submitOnChange: false },
    actions: {
      tab: MissionComputerConfig.#onTab,
      preset: MissionComputerConfig.#onPreset,
      browse: MissionComputerConfig.#onBrowse,
      reset: MissionComputerConfig.#onReset,
      preview: MissionComputerConfig.#onPreview,
      buildScenes: MissionComputerConfig.#onBuildScenes
    }
  };

  static PARTS = {
    form: { template: `modules/${MODULE_ID}/templates/mc-config.hbs`, scrollable: [".mcc-body"] }
  };

  #tab = "look";

  constructor(options = {}) {
    super(options);
    if ( ["look", "buttons", "squad", "ship", "tips"].includes(options.tab) ) this.#tab = options.tab;
  }

  async _prepareContext(options) {
    const cfg = getMcConfig();
    const L = k => game.i18n.localize(k);
    const actionOptions = Object.entries(ACTIONS).map(([value, key]) => ({ value, label: L(key) }));
    const positions = {
      codex: "Left1", journal: "Left2", squad: "Left3", map: "Left4", equipment: "Left5",
      resume: "Right1", rules: "Right2", ship: "Right3", options: "Right4", logout: "Right5", mod: "Lower1", photo: "Lower2"
    };
    return {
      tab: this.#tab,
      cfg,
      defaults: {
        title: L("ME5E.MissionComputer.Title"),
        greeting: L("ME5E.MissionComputer.Greeting"),
        greetingGM: L("ME5E.MissionComputer.GreetingGM"),
        shipLine: game.world?.title ?? ""
      },
      colors: Object.keys(DEFAULT_COLORS).map(key => ({ key, value: cfg.colors[key], label: L(`ME5E.MC.Config.Color.${key}`) })),
      presets: Object.entries(PRESETS).map(([key, p]) => ({ key, label: L(p.label), swatch: `background:linear-gradient(90deg, ${p.colors.panel} 0 50%, ${p.colors.hover} 50%)` })),
      fonts: fontChoices(),
      slots: SLOTS.map(slot => ({
        slot, position: L(`ME5E.MC.Config.Position.${positions[slot]}`),
        ...cfg.buttons[slot],
        placeholder: L(ACTIONS[cfg.buttons[slot].action]),
        actions: actionOptions.map(o => ({ ...o, selected: o.value === cfg.buttons[slot].action }))
      })),
      tipModes: ["both", "builtin", "custom"].map(value => ({ value, label: L(`ME5E.MC.Config.TipMode.${value}`), selected: value === cfg.tipsMode })),
      ships: game.actors.filter(a => a.type === "vehicle").map(a => ({ uuid: a.uuid, name: a.name, selected: a.uuid === cfg.shipUuid })),
      dimPct: Math.round(cfg.backgroundDim * 100),
      layout: ["subtitle", "hub", "rings", "tips", "motion"].map(key => ({ key, on: cfg.layout[key], label: L(`ME5E.MC.Config.Layout.${key}`) })),
      squadRows: this.#rows(cfg.squad.members, a => ["character", "npc"].includes(a.type), a => ({
        role: cfg.squad.roles[a.id] ?? "", sub: a.type === "npc" ? L("ME5E.MC.Config.Npc") : (a.hasPlayerOwner ? L("ME5E.MC.Config.PlayerCharacter") : "")
      }), cfg.squad.mode === "custom"),
      squadPanels: ["vitals", "abilities", "skills", "loadout", "actions"].map(key => ({ key, on: cfg.squad.panels[key], label: L(`ME5E.MC.Config.SquadPanel.${key}`) })),
      squadMode: cfg.squad.mode, squadPortrait: cfg.squad.portrait, squadSkills: cfg.squad.skills,
      fleetRows: this.#rows(cfg.fleet.ships, a => a.type === "vehicle", a => ({
        image: cfg.fleet.images[a.id] ?? "", tagline: cfg.fleet.taglines[a.id] ?? ""
      }), cfg.fleet.mode === "custom"),
      fleetPanels: ["status", "specs", "weapons", "systems"].map(key => ({ key, on: cfg.fleet.panels[key], label: L(`ME5E.MC.Config.FleetPanel.${key}`) })),
      fleetMode: cfg.fleet.mode
    };
  }

  /** Rows for the Squad and Ship tabs: chosen actors first in their order, then the rest. */
  #rows(chosen, filter, extra, custom) {
    const actors = game.actors.filter(filter);
    const order = new Map(chosen.map((id, i) => [id, i]));
    actors.sort((a, b) => (order.get(a.id) ?? 1e6) - (order.get(b.id) ?? 1e6)
      || (b.hasPlayerOwner - a.hasPlayerOwner) || a.name.localeCompare(b.name));
    return actors.map((a, i) => ({
      id: a.id, name: a.name, img: a.img, order: i + 1,
      include: custom ? order.has(a.id) : (a.type === "vehicle" || a.hasPlayerOwner),
      ...extra(a)
    }));
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    // Drop a document on a button row to make it open that document.
    for ( const row of this.element.querySelectorAll(".mcc-slot") ) {
      row.addEventListener("dragover", ev => ev.preventDefault());
      row.addEventListener("drop", ev => {
        ev.preventDefault();
        let data;
        try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch(err) { return; }
        const uuid = data?.uuid ?? (data?.pack && data?.id ? `Compendium.${data.pack}.${data.id}` : null);
        if ( !uuid ) return;
        row.querySelector('[name$=".uuid"]').value = uuid;
        row.querySelector('[name$=".action"]').value = "document";
      });
    }
    // Keep the label hint in step with the chosen action.
    for ( const select of this.element.querySelectorAll('.mcc-slot select[name$=".action"]') ) {
      select.addEventListener("change", () => {
        const input = select.closest(".mcc-slot").querySelector('[name$=".label"]');
        input.placeholder = game.i18n.localize(ACTIONS[select.value]);
      });
    }
    const dim = this.element.querySelector('[name="backgroundDim"]');
    dim?.addEventListener("input", () => { dim.nextElementSibling.textContent = `${dim.value}%`; });
  }

  /** Read the form into a config object. */
  #read(form) {
    const data = foundry.utils.expandObject(new foundry.applications.ux.FormDataExtended(form).object);
    data.backgroundDim = (Number(data.backgroundDim) || 0) / 100;
    for ( const slot of SLOTS ) {
      const b = data.buttons?.[slot] ?? {};
      data.buttons[slot] = { label: String(b.label ?? "").trim(), action: b.action in ACTIONS ? b.action : DEFAULT_ACTIONS[slot], uuid: String(b.uuid ?? "").trim() };
    }
    for ( const key of ["title", "greeting", "greetingGM", "shipLine", "background", "tips"] ) data[key] = String(data[key] ?? "").trim();
    // Squad and fleet rows become ordered id lists plus per-actor text.
    const ordered = rows => Object.entries(rows ?? {}).filter(([, r]) => r.include)
      .sort(([, a], [, b]) => (Number(a.order) || 0) - (Number(b.order) || 0)).map(([id]) => id);
    const squadRows = data.squad?.rows ?? {};
    const fleetRows = data.fleet?.rows ?? {};
    data.squad.members = ordered(squadRows);
    data.squad.roles = Object.fromEntries(Object.entries(squadRows).map(([id, r]) => [id, String(r.role ?? "").trim()]).filter(([, v]) => v));
    delete data.squad.rows;
    data.fleet.ships = ordered(fleetRows);
    data.fleet.images = Object.fromEntries(Object.entries(fleetRows).map(([id, r]) => [id, String(r.image ?? "").trim()]).filter(([, v]) => v));
    data.fleet.taglines = Object.fromEntries(Object.entries(fleetRows).map(([id, r]) => [id, String(r.tagline ?? "").trim()]).filter(([, v]) => v));
    delete data.fleet.rows;
    const merged = foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_CONFIG), data, { inplace: false });
    // Keep the galaxy-independent bits the form doesn't show.
    return merged;
  }

  static async #onSubmit(event, form, formData) {
    await game.settings.set(MODULE_ID, "mcConfig", this.#read(form));
  }

  static #onTab(event, target) {
    this.#tab = target.dataset.tab;
    for ( const el of this.element.querySelectorAll("[data-tab]") ) el.classList.toggle("active", el.dataset.tab === this.#tab);
  }

  static #onPreset(event, target) {
    const preset = PRESETS[target.dataset.preset];
    if ( !preset ) return;
    for ( const [key, value] of Object.entries(preset.colors) ) {
      const input = this.element.querySelector(`[name="colors.${key}"]`);
      if ( input ) input.value = value;
    }
  }

  static #onBrowse(event, target) {
    const FP = foundry.applications.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    const input = this.element.querySelector(`[name="${target.dataset.target}"]`);
    new FP({ type: "image", current: input?.value ?? "", callback: path => { if ( input ) input.value = path; } }).render(true);
  }

  static async #onReset() {
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: "ME5E.MC.Config.Reset" },
      content: `<p>${game.i18n.localize("ME5E.MC.Config.ResetConfirm")}</p>`,
      rejectClose: false
    });
    if ( !ok ) return;
    await game.settings.set(MODULE_ID, "mcConfig", {});
    this.render();
  }

  /** Save without closing, then show the Mission Computer. */
  static async #onPreview() {
    await game.settings.set(MODULE_ID, "mcConfig", this.#read(this.element));
    game.modules.get(MODULE_ID)?.api?.openMissionComputer?.();
  }

  /** Save, then build or refresh the Mission Computer scenes and go to the menu scene. */
  static async #onBuildScenes() {
    await game.settings.set(MODULE_ID, "mcConfig", this.#read(this.element));
    const scenes = await game.modules.get(MODULE_ID)?.api?.buildMissionComputerScenes?.();
    if ( !scenes?.length ) return;
    ui.notifications?.info(game.i18n.localize("ME5E.MCScene.Built"));
    scenes[0].view();
  }
}
