import { MODULE_ID } from "./constants.mjs";
import { THEMES } from "./theme.mjs";

/**
 * Per-character sheet styles. A character's owner picks a theme, fonts, textures, two colours and a header
 * picture from the sheet's "Sheet style" control. They are kept on the actor (flags.delvebound-dnd5e.sheetStyle),
 * so everyone who opens that sheet sees them, unless they turn "Show characters in their own style" off.
 * Anything left blank follows the viewer's own settings.
 */
export const STYLE_FLAG = "sheetStyle";

const HEX = /^#[0-9a-f]{6}$/i;
const color = v => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : null);
const theme = v => (THEMES.includes(v) ? v : null);

/** The style saved on an actor, cleaned up. Blank fields are null. */
export function savedStyle(actor) {
  const s = actor?.getFlag?.(MODULE_ID, STYLE_FLAG) ?? {};
  return {
    theme: theme(s.theme),
    fonts: theme(s.fonts),
    textures: s.textures === "on" ? true : s.textures === "off" ? false : null,
    accent: color(s.accent),
    trim: color(s.trim),
    header: typeof s.header === "string" && s.header.trim() ? s.header.trim() : null
  };
}

/** The style to draw an actor's sheet with on this computer: empty when the viewer turned character styles off. */
export function actorStyle(actor) {
  if ( !actor || !game.settings.get(MODULE_ID, "characterStyles") ) return {};
  return savedStyle(actor);
}

/** Set (or clear) the custom colours and header picture on an element as CSS variables. */
export function applyStyleVars(el, style = {}) {
  const s = el.style;
  const set = (name, value) => (value ? s.setProperty(name, value) : s.removeProperty(name));
  set("--delve-accent", style.accent);
  set("--delve-accent-bright", style.accent && `color-mix(in srgb, ${style.accent} 72%, white)`);
  set("--delve-gold", style.trim);
  set("--delve-gold-bright", style.trim && `color-mix(in srgb, ${style.trim} 60%, white)`);
  set("--delve-gold-dark", style.trim && `color-mix(in srgb, ${style.trim} 62%, black)`);
  const src = style.header && (/^([a-z]+:|\/)/i.test(style.header) ? style.header : foundry.utils.getRoute(style.header));
  const header = src && `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")`;
  set("--delve-custom-header", header);
  el.classList.toggle("delve-custom-header", !!header);
}

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const option = (value, label, selected) => `<option value="${esc(value)}"${value === selected ? " selected" : ""}>${esc(label)}</option>`;

/** The "Sheet style" dialog: saves the choices on the actor, or clears them with "Reset". */
export async function editSheetStyle(actor) {
  const L = k => game.i18n.localize(`DELVE.Style.${k}`);
  const saved = actor.getFlag(MODULE_ID, STYLE_FLAG) ?? {};
  const cur = savedStyle(actor);
  const textures = saved.textures === "on" || saved.textures === "off" ? saved.textures : "";
  const themeOptions = [option("", L("ThemeDefault"), cur.theme ?? ""),
    ...THEMES.map(k => option(k, game.i18n.localize(`DELVE.Settings.Theme.${k}`), cur.theme))].join("");
  const fontOptions = [option("", L("FontsDefault"), cur.fonts ?? ""),
    ...THEMES.map(k => option(k, game.i18n.localize(`DELVE.Settings.Fonts.${k}`), cur.fonts))].join("");
  const textureOptions = [option("", L("TexturesDefault"), textures), option("on", L("TexturesOn"), textures),
    option("off", L("TexturesOff"), textures)].join("");
  const group = (label, field, hint = "") => `<div class="form-group"><label>${esc(label)}</label>
    <div class="form-fields">${field}</div>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}</div>`;
  const content = `<p class="hint">${esc(L("Intro"))}</p>
    ${group(L("Theme"), `<select name="theme">${themeOptions}</select>`)}
    ${group(L("Fonts"), `<select name="fonts">${fontOptions}</select>`)}
    ${group(L("Textures"), `<select name="textures">${textureOptions}</select>`)}
    ${group(L("Accent"), `<color-picker name="accent" value="${esc(cur.accent ?? "")}"></color-picker>`, L("AccentHint"))}
    ${group(L("Trim"), `<color-picker name="trim" value="${esc(cur.trim ?? "")}"></color-picker>`, L("TrimHint"))}
    ${group(L("Header"), `<file-picker name="header" type="image" value="${esc(cur.header ?? "")}"></file-picker>`, L("HeaderHint"))}`;

  const result = await foundry.applications.api.DialogV2.wait({
    window: { title: `${L("Title")}: ${actor.name}`, icon: "fas fa-palette" },
    classes: ["delve-style-dialog"],
    position: { width: 480 },
    content,
    buttons: [
      { action: "save", label: L("Save"), icon: "fas fa-check", default: true,
        callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object },
      { action: "reset", label: L("Reset"), icon: "fas fa-rotate-left" },
      { action: "cancel", label: L("Cancel"), icon: "fas fa-xmark" }
    ],
    rejectClose: false
  });
  if ( result === "reset" ) return actor.unsetFlag(MODULE_ID, STYLE_FLAG);
  if ( !result || typeof result !== "object" ) return;
  const next = {
    theme: theme(result.theme) ?? "",
    fonts: theme(result.fonts) ?? "",
    textures: ["on", "off"].includes(result.textures) ? result.textures : "",
    accent: color(result.accent) ?? "",
    trim: color(result.trim) ?? "",
    header: typeof result.header === "string" ? result.header.trim() : ""
  };
  if ( Object.values(next).every(v => !v) ) return actor.unsetFlag(MODULE_ID, STYLE_FLAG);
  return actor.setFlag(MODULE_ID, STYLE_FLAG, next);
}
