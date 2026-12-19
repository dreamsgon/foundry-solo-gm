/** The four colors a sheet theme sets, and what a valid one looks like. */
export const KEYS = ["primary", "secondary", "green", "background"];
export const HEX = /^#[0-9a-f]{6}$/i;

/** Defaults per base theme, matching theme.css. */
export const THEME_DEFAULTS = {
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
  amalgamate: { label: "ME5E.SheetColors.Preset.Amalgamate", colors: { primary: "#3fd1b4", secondary: "#e06bff", green: "#a6e86b", background: "#0d1a1c" } },
  // Mass Effect 2: orange frames, lime highlights, dark rust panels.
  omega: { label: "ME5E.SheetColors.Preset.Omega", colors: { primary: "#f47b20", secondary: "#4be53a", green: "#7be86b", background: "#1c0f07" } }
};

