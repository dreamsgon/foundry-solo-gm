// Run with: node dragonage-ui/tools/smoke-test.mjs
const ROOT = decodeURIComponent(new URL("..", import.meta.url).pathname).replace(/\/$/, "");
// Smoke test of dragonage-ui/scripts/main.mjs with stubbed Foundry globals.
const hooks = {}; const store = new Map(); const reg = new Map();
const cls = new Set(["theme-dark"]);
globalThis.document = { body: { classList: { add: (...c) => c.forEach(x => cls.add(x)), remove: (...c) => c.forEach(x => cls.delete(x)), toggle: (c, on) => on ? cls.add(c) : cls.delete(c), contains: c => cls.has(c) } } };
globalThis.Hooks = { once: (n, f) => (hooks[n] ??= []).push(f), on: (n, f) => (hooks[n] ??= []).push(f) };
let sysMode = "foundry";
const settings = new Map([["dragonage.colorMode", {}]]);
globalThis.game = { system: { id: "dragonage" }, modules: new Map([["dragonage-ui", {}]]),
  settings: { settings, register: (m, k, d) => { reg.set(`${m}.${k}`, d); store.set(`${m}.${k}`, d.default); settings.set(`${m}.${k}`, d); },
    get: (m, k) => m === "dragonage" ? (k === "styleInterface" ? false : sysMode) : store.get(`${m}.${k}`),
    set: async (m, k, v) => { if (m === "dragonage") { sysMode = v; return v; } store.set(`${m}.${k}`, v); await reg.get(`${m}.${k}`).onChange?.(v); return v; } } };
globalThis.__fs = await import("fs");
const M = await import(`${ROOT}/scripts/main.mjs`);
for (const f of hooks.init) f();
const lang = JSON.parse((await import("fs")).readFileSync(`${ROOT}/lang/en.json`, "utf8"));
const L = k => k.split(".").reduce((o, p) => o?.[p], lang);
let fails = 0; const check = (n, ok) => { console.log(ok ? "  ok  " : "  FAIL", n); if (!ok) fails++; };
check("9 settings registered, all with English text", reg.size === 9 && [...reg.values()].every(d => L(d.name) && L(d.hint) && Object.values(d.choices ?? {}).every(c => L(c))));
check("starts on Origins with every part on", ["daui", "daui-origins", "daui-windows", "daui-interface", "daui-chat", "daui-colours", "daui-textures", "daui-emblem", "daui-nexus", "da-ui"].every(c => cls.has(c)));
await M.setLook("da2", "dark");
check("setLook switches game and hands the mode to the system", cls.has("daui-da2") && !cls.has("daui-origins") && sysMode === "dark");
await game.settings.set("dragonage-ui", "chat", false);
check("a part can be switched off", !cls.has("daui-chat") && cls.has("daui-windows"));
await game.settings.set("dragonage-ui", "interface", false);
check("with the interface off the system skin class goes too", !cls.has("daui-interface") && !cls.has("da-ui"));
cls.delete("da-ui"); await game.settings.set("dragonage-ui", "interface", true);
for (const f of hooks.clientSettingChanged ?? []) f("dragonage.styleInterface");
check("turning the system's own skin off leaves ours on", cls.has("da-ui"));
const css = (await import("fs")).readFileSync(`${ROOT}/styles/palette.css`, "utf8");
check("eight palettes (four games, light and dark)", M.GAMES.every(g => ["light", "dark"].every(m => css.includes(`daui-colours.daui-${g}.theme-${m}`))));
await game.settings.set("dragonage-ui", "nexus", false);
check("the Nexus colours can be switched off", !cls.has("daui-nexus") && cls.has("daui-colours"));
const nx = (await import("fs")).readFileSync(`${ROOT}/styles/nexus.css`, "utf8");
check("Nexus tokens for every game", M.GAMES.every(g => nx.includes(`daui-nexus.daui-${g} {`)));
check("no remote URLs in the styles", !/https?:\/\/(?!www\.w3\.org)/.test(["fonts", "palette", "windows", "interface", "chat", "nexus", "menus", "maps"].map(f => (globalThis.fsx ??= require_fs()).readFileSync(`${ROOT}/styles/${f}.css`, "utf8")).join("")));
function require_fs() { return { readFileSync: (p, e) => (globalThis.__fs).readFileSync(p, e) }; }
console.log("FAILS", fails);
