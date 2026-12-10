/**
 * Wands & Wizards UI Theme
 * House colours for the whole Foundry interface, in light (parchment) and dark (leather) modes.
 * The light/dark switch is Foundry's own Color Scheme; this module only styles both.
 */

const MODULE_ID = "wands-and-wizards-ui";
const SHEET_MODULE = "wands-and-wizards";

/** House palettes: banner colour, trim colour, text on the banner, accent text on parchment. */
const PALETTES = {
  parchment:     { colors: ["#4a3420", "#c9a45c"], ink: "#f5e9cf", text: "#5a3a1a" },
  gryffindor:    { colors: ["#7f0909", "#d3a625"], ink: "#fff6dc", text: "#7f0909" },
  hufflepuff:    { colors: ["#e8b923", "#1f1b14"], ink: "#1f1b14", text: "#6b4f00" },
  ravenclaw:     { colors: ["#0e1a40", "#946b2d"], ink: "#f3e6c8", text: "#0e1a40" },
  slytherin:     { colors: ["#1a472a", "#aaaaaa"], ink: "#eef2ee", text: "#1a472a" },
  hornedSerpent: { colors: ["#0f5257", "#c9b37e"], ink: "#f2ead3", text: "#0f5257" },
  wampus:        { colors: ["#4b2e5e", "#d4a64a"], ink: "#f6ecd6", text: "#4b2e5e" },
  thunderbird:   { colors: ["#8c3b12", "#e6c35c"], ink: "#fff3dc", text: "#8c3b12" },
  pukwudgie:     { colors: ["#6b1d2f", "#b8c4cc"], ink: "#f8eef0", text: "#6b1d2f" }
};

const LABELS = {
  auto: "WUI.Palette.Auto", parchment: "WUI.Palette.Parchment", gryffindor: "WUI.Palette.Gryffindor",
  hufflepuff: "WUI.Palette.Hufflepuff", ravenclaw: "WUI.Palette.Ravenclaw", slytherin: "WUI.Palette.Slytherin",
  hornedSerpent: "WUI.Palette.HornedSerpent", wampus: "WUI.Palette.Wampus", thunderbird: "WUI.Palette.Thunderbird",
  pukwudgie: "WUI.Palette.Pukwudgie"
};

/* -------------------------------------------- */

/**
 * The house colours on the user's assigned character, read from its house item
 * (the Wands & Wizards sheet stores them in the item's flags). Null when there is none.
 * @returns {object|null}
 */
function characterPalette() {
  const actor = game.user?.character;
  if ( !actor ) return null;
  // The sheet module knows the character's own sheet theme (house colours, a preset, or custom colours).
  const theme = game.modules.get(SHEET_MODULE)?.active ? game.modules.get(SHEET_MODULE).api?.getTheme?.(actor) : null;
  if ( theme?.colors?.length >= 2 ) return { colors: theme.colors, ink: theme.ink, text: theme.text };
  for ( const item of actor.items ) {
    const f = item.flags?.[SHEET_MODULE];
    if ( (f?.kind === "house") && Array.isArray(f.colors) && f.colors.length >= 2 ) {
      return { colors: f.colors, ink: f.ink ?? "#f5e9cf", text: f.text ?? f.colors[0] };
    }
    if ( f?.kind === "house" && PALETTES[f.house] ) return PALETTES[f.house];
  }
  return null;
}

/** The lighter of two hex colours: the one that reads best on dark leather. */
function lighterColour(a, b) {
  const lum = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
    if ( !m ) return 0;
    const n = parseInt(m[1], 16);
    return (0.2126 * ((n >> 16) & 255)) + (0.7152 * ((n >> 8) & 255)) + (0.0722 * (n & 255));
  };
  return lum(a) >= lum(b) ? a : b;
}

/** Put the chosen palette on the page as CSS variables. */
function applyPalette() {
  const key = game.settings.get(MODULE_ID, "palette");
  const p = (key === "auto" ? characterPalette() : PALETTES[key]) ?? PALETTES.parchment;
  const root = document.documentElement.style;
  root.setProperty("--wui-house-primary", p.colors[0]);
  root.setProperty("--wui-house-secondary", p.colors[1]);
  root.setProperty("--wui-house-ink", p.ink);
  root.setProperty("--wui-house-text", p.text);
  root.setProperty("--wui-house-glow", lighterColour(p.colors[0], p.colors[1]));
}

/** Turn the wizarding fonts on or off. */
function applyFonts() {
  document.body.classList.toggle("wui-fonts", game.settings.get(MODULE_ID, "fonts"));
}

/* -------------------------------------------- */

/**
 * Write a light or dark choice into Foundry's own Color Scheme setting, for both windows and the interface.
 * @param {"light"|"dark"} mode
 */
async function setScheme(mode) {
  try {
    const current = game.settings.get("core", "uiConfig");
    const next = foundry.utils.mergeObject(foundry.utils.deepClone(current),
      { colorScheme: { applications: mode, interface: mode } });
    await game.settings.set("core", "uiConfig", next);
    return true;
  } catch(err) {
    console.warn(`${MODULE_ID} | Could not set the colour scheme`, err);
    ui.notifications?.warn(game.i18n.localize("WUI.Mode.Failed"));
    return false;
  }
}

/** The scheme showing now: Foundry's setting, or the browser's preference when Foundry follows it. */
function currentScheme() {
  try {
    const s = game.settings.get("core", "uiConfig")?.colorScheme?.interface;
    if ( s ) return s;
  } catch(err) { /* fall through */ }
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/* -------------------------------------------- */

Hooks.once("init", () => {
  game.settings.register(MODULE_ID, "palette", {
    name: "WUI.Palette.Name", hint: "WUI.Palette.Hint",
    scope: "client", config: true, type: String, default: "auto", choices: LABELS,
    onChange: applyPalette
  });
  game.settings.register(MODULE_ID, "mode", {
    name: "WUI.Mode.Name", hint: "WUI.Mode.Hint",
    scope: "client", config: true, type: String, default: "",
    choices: { "": "WUI.Mode.Follow", light: "WUI.Mode.Light", dark: "WUI.Mode.Dark" },
    onChange: mode => { if ( mode ) setScheme(mode); }
  });
  game.settings.register(MODULE_ID, "fonts", {
    name: "WUI.Fonts.Name", hint: "WUI.Fonts.Hint",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: applyFonts
  });
  game.keybindings.register(MODULE_ID, "toggleMode", {
    name: "WUI.Mode.Toggle",
    editable: [{ key: "KeyL", modifiers: ["Alt"] }],
    onDown: () => {
      const mode = currentScheme() === "dark" ? "light" : "dark";
      setScheme(mode).then(ok => {
        if ( !ok ) return;
        ui.notifications?.info(game.i18n.format("WUI.Mode.Now",
          { mode: game.i18n.localize(mode === "dark" ? "WUI.Mode.Dark" : "WUI.Mode.Light") }));
      });
      return true;
    }
  });
});

Hooks.once("ready", () => {
  document.body.classList.add("wui");
  applyFonts();
  applyPalette();
});

// The "my character's house" palette changes when the character or its house does.
Hooks.on("updateUser", (user, changes) => { if ( user.isSelf && ("character" in changes) ) applyPalette(); });
Hooks.on("updateActor", (actor, changes) => {
  if ( (actor === game.user?.character) && foundry.utils.hasProperty(changes, `flags.${SHEET_MODULE}`) ) applyPalette();
});
for ( const hook of ["createItem", "updateItem", "deleteItem"] ) {
  Hooks.on(hook, item => { if ( item.parent && (item.parent === game.user?.character) ) applyPalette(); });
}
