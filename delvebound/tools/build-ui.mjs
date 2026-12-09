// Builds the sheet's badge art (AC shield, level seal, lozenges, ability tabs, inspiration star) for each theme.
// Run from the module folder: node tools/build-ui.mjs
import fs from "node:fs";

const THEMES = {
  imperial: { metal: "#c9a24a", metalHi: "#f1d68e", metalLo: "#6e5019", fill: "#2e2219", fillHi: "#4a3626",
    night: "#1a2140", nightHi: "#3a3566", plaque: "#f3e8cf", plaqueLo: "#dcc9a0", star: "#fff4d6" },
  daedric: { metal: "#d0582a", metalHi: "#ffaa6b", metalLo: "#5c1a0c", fill: "#1a0f0e", fillHi: "#3a1a16",
    night: "#2a0b0a", nightHi: "#5a1612", plaque: "#2a1a18", plaqueLo: "#1a100f", star: "#ffd2b0" },
  dwemer: { metal: "#c48a3f", metalHi: "#f0c27e", metalLo: "#5e3d14", fill: "#26231b", fillHi: "#3e3a2b",
    night: "#123130", nightHi: "#2a5650", plaque: "#ece4d0", plaqueLo: "#d2c5a3", star: "#d9fff6" },
  daggerfall: { metal: "#9aa0bc", metalHi: "#e4e8f8", metalLo: "#3a3e52", fill: "#3b3f52", fillHi: "#5a6080",
    night: "#1a1d2a", nightHi: "#3a4060", plaque: "#4d5268", plaqueLo: "#3b3f52", star: "#fff09a" },
  morrowind: { metal: "#a07c42", metalHi: "#e0c088", metalLo: "#4a3518", fill: "#16120c", fillHi: "#2c2418",
    night: "#1b1712", nightHi: "#3b2e1c", plaque: "#1e1912", plaqueLo: "#120f0a", star: "#f0d79a" },
  oblivion: { metal: "#8b5a2b", metalHi: "#d4a868", metalLo: "#3e2510", fill: "#5a3c22", fillHi: "#7a5434",
    night: "#6b4a2a", nightHi: "#a07848", plaque: "#efdcae", plaqueLo: "#d8bf86", star: "#fff4d6" },
  skyrim: { metal: "#b8b8b8", metalHi: "#ffffff", metalLo: "#4a4a4a", fill: "#121212", fillHi: "#262626",
    night: "#0c0c0c", nightHi: "#2a2a2a", plaque: "#161616", plaqueLo: "#0c0c0c", star: "#ffffff" }
};

const grad = (id, a, b, vertical = true) => `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 0}">
  <stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const metalGrad = c => `<linearGradient id="m" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="${c.metalHi}"/><stop offset=".45" stop-color="${c.metal}"/>
  <stop offset=".7" stop-color="${c.metalLo}"/><stop offset="1" stop-color="${c.metal}"/></linearGradient>`;

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`;

/** Eight-pointed star path centred on (cx, cy). */
function star(cx, cy, r1, r2, points = 8) {
  const pts = [];
  for ( let i = 0; i < points * 2; i++ ) {
    const r = i % 2 ? r2 : r1;
    const a = (Math.PI / points) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return `M${pts.join("L")}Z`;
}

const shield = "M34 2 L64 8 C64 34 56 52 34 66 C12 52 4 34 4 8 Z";
const shieldIn = "M34 7 L59 12 C59 34 52 49 34 61 C16 49 9 34 9 12 Z";

const build = {
  "ac-badge": c => svg(68, 68, `<defs>${metalGrad(c)}${grad("f", c.fillHi, c.fill)}</defs>
    <path d="${shield}" fill="url(#m)"/><path d="${shieldIn}" fill="url(#f)" stroke="${c.metalLo}" stroke-width="1"/>
    <path d="M34 11 L56 15 C56 33 50 46 34 57" fill="none" stroke="${c.metalHi}" stroke-opacity=".25" stroke-width="1.2"/>`),

  "level-badge": c => {
    const notches = [];
    for ( let i = 0; i < 24; i++ ) {
      const a = (Math.PI * 2 / 24) * i;
      notches.push(`<circle cx="${(39 + 35 * Math.cos(a)).toFixed(2)}" cy="${(39 + 35 * Math.sin(a)).toFixed(2)}" r="3.6" fill="url(#m)"/>`);
    }
    const dots = [[24, 26, .9], [54, 22, 1.1], [58, 50, .8], [20, 52, .7], [44, 60, .9], [30, 40, .6]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.star}" opacity=".8"/>`).join("");
    return svg(78, 78, `<defs>${metalGrad(c)}<radialGradient id="n" cx="40%" cy="35%" r="70%">
      <stop offset="0" stop-color="${c.nightHi}"/><stop offset="1" stop-color="${c.night}"/></radialGradient></defs>
      ${notches.join("")}<circle cx="39" cy="39" r="35" fill="url(#m)"/>
      <circle cx="39" cy="39" r="29" fill="url(#n)" stroke="${c.metalLo}" stroke-width="1.2"/>
      <circle cx="39" cy="39" r="26" fill="none" stroke="${c.metalHi}" stroke-opacity=".35" stroke-width=".8" stroke-dasharray="2 3"/>
      ${dots}`);
  },

  lozenge: c => svg(68, 45, `<defs>${metalGrad(c)}${grad("f", c.fillHi, c.fill)}</defs>
    <path d="M10 1 H58 L67 14 L58 27 H10 L1 14 Z" fill="url(#m)"/>
    <path d="M12 4 H56 L63 14 L56 24 H12 L5 14 Z" fill="url(#f)"/>`),

  "ability-tab": c => svg(70, 100, `<defs>${metalGrad(c)}${grad("p", c.plaque, c.plaqueLo)}</defs>
    <path d="M2 2 H68 V76 L35 98 L2 76 Z" fill="url(#m)"/>
    <path d="M5 5 H65 V74 L35 94 L5 74 Z" fill="url(#p)"/>
    <path d="M5 30 H65" stroke="${c.metalLo}" stroke-opacity=".35" stroke-width="1"/>`),

  inspiration: c => svg(36, 36, `<defs>${metalGrad(c)}</defs>
    <path d="${star(18, 18, 17, 7)}" fill="url(#m)" stroke="${c.metalLo}" stroke-width=".8"/>
    <circle cx="18" cy="18" r="6" fill="${c.fill}" stroke="${c.metalLo}" stroke-width=".8"/>`)
};

fs.mkdirSync("ui", { recursive: true });
for ( const [theme, colors] of Object.entries(THEMES) ) {
  for ( const [name, fn] of Object.entries(build) ) fs.writeFileSync(`ui/${theme}-${name}.svg`, fn(colors));
}
// One stylesheet that points each theme at its own art.
const S = ".dnd5e2.sheet.delve-sheet";
const C = ".dnd5e2.sheet.actor.character.delve-sheet";
const css = ["/* Generated by tools/build-ui.mjs: badge art per theme. */"];
for ( const theme of Object.keys(THEMES) ) {
  const u = name => `url("../ui/${theme}-${name}.svg")`;
  css.push(`${S}.delve-theme-${theme} .level-badge { background-image: ${u("level-badge")}; }`,
    `${S}.delve-theme-${theme} .ac-badge { background-image: ${u("ac-badge")}; }`,
    `${C}.delve-theme-${theme} .sheet-header > .right .inspiration { background-image: ${u("inspiration")}; }`,
    `${C}.delve-theme-${theme} .sheet-body .sidebar .card .stats .lozenges .lozenge { background-image: ${u("lozenge")}; }`,
    `${C}.delve-theme-${theme} .ability-scores .ability-score::before { background-image: ${u("ability-tab")}; }`);
}
fs.writeFileSync("styles/badges.css", `${css.join("\n")}\n`);
console.log(`Wrote ${Object.keys(THEMES).length * Object.keys(build).length} files to ui/ and styles/badges.css`);
