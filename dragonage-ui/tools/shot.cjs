// Preview of Dragon Age UI: each game in light and dark, in a mock of Foundry's windows, sidebar and chat.
// Usage: DRAGONAGE_SYSTEM=<path to the dragonage system folder> OUT=<folder> node dragonage-ui/tools/shot.cjs
(async () => {
const { chromium } = require("playwright");
const fs = require("fs");
const M = require("path").resolve(__dirname, "..");
const css = [...(process.env.DRAGONAGE_SYSTEM ? [`${process.env.DRAGONAGE_SYSTEM}/styles/dragonage.css`, `${process.env.DRAGONAGE_SYSTEM}/styles/interface.css`] : []),
  ...["fonts", "palette", "windows", "interface", "chat"].map(f => `${M}/styles/${f}.css`)]
  .map(f => fs.readFileSync(f, "utf8").replace(/url\("\.\.\/fonts\//g, `url("file://${M}/fonts/`)).join("\n");
const mock = `
body{margin:0;width:880px;height:520px;overflow:hidden;position:relative;background:#3b4048 radial-gradient(circle at 30% 40%,#56606a,#23272c);font-size:14px;color:var(--da-ink)}
.application{position:absolute;display:flex;flex-direction:column;background:var(--background, var(--da-bg));color:var(--da-ink);overflow:hidden}
.window-header{display:flex;align-items:center;gap:8px;padding:6px 10px;min-height:32px}
.window-content{padding:10px;flex:1;background-color:transparent}
nav.tabs{display:flex;gap:4px;border-bottom:1px solid var(--da-line);margin-bottom:8px} nav.tabs .item{padding:3px 10px;opacity:.8;border-bottom:2px solid transparent} nav.tabs .item.active{opacity:1}
fieldset{border:1px solid var(--da-line);padding:6px 10px;margin:0 0 8px} legend{color:var(--da-title);padding:0 4px}
.form-group{display:flex;justify-content:space-between;margin:4px 0} input,select{background:var(--da-surface);color:var(--da-ink);border:1px solid var(--da-line);padding:2px 6px}
.form-footer{display:flex;gap:8px} .form-footer button{flex:1;padding:6px}
h2,h3{margin:4px 0 6px}
#sidebar{position:absolute;right:0;top:0;bottom:0;width:250px;display:flex;flex-direction:column}
#sidebar-content{flex:1;display:flex}
.sidebar-tab{flex:1;background:var(--sidebar-background);color:var(--da-ink);padding:8px;border-left:1px solid var(--da-trim);overflow:hidden}
.directory-header .action-buttons{display:flex;gap:4px;margin-bottom:6px} .directory-header button{flex:1;padding:4px;font-size:12px}
.folder-header{padding:4px 6px;margin-top:4px} .entry-name{display:block;padding:4px 6px;border-bottom:1px solid color-mix(in srgb,var(--da-line) 50%,transparent)}
.chat-message{margin:6px 0;padding:6px 8px;background:var(--chat-message-background);border:1px solid var(--chat-message-border-color)}
.message-header{display:flex;justify-content:space-between;font-size:12px} .dice-total{text-align:center;font-size:22px;border:1px solid var(--da-line);margin-top:4px;background:var(--da-surface)}
.ui-control{position:absolute;width:36px;height:36px;display:grid;place-items:center;background:var(--control-bg-color);border:1px solid var(--control-border-color);color:var(--control-icon-color);font-weight:bold}
.ui-control.active{background:var(--control-active-bg-color);border-color:var(--control-active-border-color);color:var(--control-active-icon-color)}
.badge{position:absolute;left:10px;bottom:10px;font:bold 15px var(--daui-display);color:#fff;background:#0009;padding:4px 10px;border-radius:4px;letter-spacing:.05em}
#pause{position:absolute;left:300px;top:330px;width:150px;text-align:center} #pause figcaption{color:#fff;font-size:20px}
`;
const page = (g, m) => `<!DOCTYPE html><html><head><style>${css}\n${mock}</style></head>
<body class="daui daui-${g} theme-${m} da-ui daui-windows daui-interface daui-chat daui-colours daui-textures daui-emblem">
<div class="ui-control active" style="left:10px;top:10px">⚔</div><div class="ui-control" style="left:10px;top:52px">✦</div><div class="ui-control" style="left:10px;top:94px">☰</div>
<div class="application dragonage sheet themed theme-${m}" style="left:60px;top:14px;width:540px;height:300px">
 <header class="window-header"><span class="window-title">Ser Aldric of Redcliffe</span></header>
 <section class="window-content"><nav class="tabs"><a class="item active" data-tab="main">Main</a><a class="item" data-tab="talents">Talents</a><a class="item" data-tab="gear">Gear</a></nav>
 <h3>Abilities</h3>
 <fieldset><legend>Warrior, level 3</legend><div class="form-group"><label>Health</label><span>27 / 34</span></div><div class="form-group"><label>Defense</label><input value="12" size="3"></div></fieldset>
 <footer class="form-footer"><button type="button">Roll a test</button><button type="button">Level up</button></footer></section></div>
<figure id="pause"><div class="daui-pause-emblem"></div><figcaption>Game paused</figcaption></figure>
<div id="sidebar"><div id="sidebar-content"><section class="sidebar-tab">
 <div class="directory-header"><div class="action-buttons"><button>Create actor</button><button>GM Screen</button></div></div>
 <div class="directory-list"><div class="folder"><header class="folder-header">The Party</header></div>
 <span class="entry-name">Ser Aldric</span><span class="entry-name">Wren</span>
 <div class="chat-message"><header class="message-header"><span class="message-sender">Wren</span><span>now</span></header>
  <div class="dragonage chat-card"><header class="card-header"><h3>Perception test</h3><span class="card-subtitle">TN 13 · Seeing</span></header><div class="dice-total">17</div></div></div>
 </div></section></div></div>
<div class="badge">${{ origins: "Origins", da2: "Dragon Age II", inquisition: "Inquisition", veilguard: "The Veilguard" }[g]} · ${m}</div>
</body></html>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 880, height: 520 }, deviceScaleFactor: 1 });
const shots = [];
for (const g of ["origins", "da2", "inquisition", "veilguard"]) for (const m of ["light", "dark"]) {
  fs.writeFileSync(`/tmp/claude-daui-${g}-${m}.html`, page(g, m));
  await p.goto(`file:///tmp/claude-daui-${g}-${m}.html`); await p.waitForTimeout(150);
  const f = `${process.env.OUT ?? "/tmp"}/${g}-${m}.png`; await p.screenshot({ path: f }); shots.push(f);
}
// contact sheet
const imgs = shots.map(f => `<img src="file://${f}" style="width:880px;height:520px;display:block">`).join("");
fs.writeFileSync("/tmp/claude-daui-sheet.html", `<html><body style="margin:0;display:grid;grid-template-columns:880px 880px;gap:6px;background:#111">${imgs}</body></html>`);
const q = await b.newPage({ viewport: { width: 1766, height: 4 * 520 + 18 }, deviceScaleFactor: 1 });
await q.goto("file:///tmp/claude-daui-sheet.html"); await q.waitForTimeout(300);
await q.screenshot({ path: `${process.env.OUT ?? "/tmp"}/dragonage-ui-preview.png` });
await b.close();
})();
