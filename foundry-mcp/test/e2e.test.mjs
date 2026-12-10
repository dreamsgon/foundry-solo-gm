// End-to-end: runs the real MCP server over stdio against a fake Foundry (test/fake-foundry), so the
// login, the headless browser, page-api.js and every tool are exercised without a real world.
// Run: npm test   (needs a Playwright Chromium; set FOUNDRY_BROWSER_PATH if it is somewhere unusual)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { startFakeFoundry } from "./fake-foundry/server.mjs";

let srv, client, base;
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0].text;
  if (r.isError) return { error: text };
  try { return JSON.parse(text); } catch { return text; }
};
const startClient = async (env) => {
  const c = new Client({ name: "test", version: "0" });
  await c.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL("../src/index.mjs", import.meta.url))],
    env: { ...process.env, FOUNDRY_URL: `${base}/game`, FOUNDRY_USER: "AI GM", FOUNDRY_PASSWORD: "secret", FOUNDRY_POLL_MS: "200", FOUNDRY_TIMEOUT_MS: "8000", FOUNDRY_READY_TIMEOUT_MS: "15000", ...env },
    stderr: "pipe",
  }));
  return c;
};

before(async () => {
  srv = await startFakeFoundry();
  base = `http://127.0.0.1:${srv.address().port}`;
  client = await startClient({ FOUNDRY_ALLOW_SCRIPTS: "true" });
});
after(async () => { await client?.close(); srv?.close(); });

test("lists the tools", async () => {
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name);
  for (const n of ["foundry_status", "foundry_get_new_posts", "foundry_post", "foundry_upload_map", "foundry_write_journal", "foundry_run_script"]) assert.ok(names.includes(n), n);
});

test("joins and reports status", async () => {
  const s = await call("foundry_status");
  assert.equal(s.me.name, "AI GM");
  assert.equal(s.system.id, "dnd5e");
  assert.equal(s.unreadChat, 1);
  assert.deepEqual(s.users.find((u) => u.name === "Nell"), { name: "Nell", role: "PLAYER", online: true, character: "Nell Ashby" });
});

test("reads new posts, then marks them read", async () => {
  const r = await call("foundry_get_new_posts");
  assert.equal(r.chat.length, 1);
  assert.equal(r.chat[0].text, "Nell pushes the door open & peers in.");
  assert.equal(r.chat[0].kind, "ic");
  assert.equal(r.chat[0].actor, "Nell Ashby");
  assert.equal(r.journalUpdates.length, 1);
  assert.match(r.journalUpdates[0].text, /I knock twice/);
  const r2 = await call("foundry_get_new_posts", { markRead: true });
  assert.equal(r2.chat.length, 1);
  const r3 = await call("foundry_get_new_posts");
  assert.equal(r3.chat.length, 0);
  assert.equal(r3.journalUpdates.length, 0);
});

test("posts a reply as an NPC, with Markdown and a quote", async () => {
  const hist = await call("foundry_read_chat", { limit: 5 });
  const nellPost = hist.chat.find((m) => m.author === "Nell");
  const p = await call("foundry_post", { content: "The hinges **shriek**.\n\nSomething *moves* inside.", as: { actor: "Goblin Boss" }, replyTo: nellPost.id });
  assert.equal(p.speaker, "Goblin Boss");
  const html = await call("foundry_run_script", { code: "return game.messages.get(args.id).content", args: { id: p.id } });
  assert.equal(html, '<blockquote class="ai-gm-reply"><p><strong>Nell Ashby:</strong> Nell pushes the door open &amp; peers in.</p></blockquote><p>The hinges <strong>shriek</strong>.</p><p>Something <em>moves</em> inside.</p>');
  // The AI's own post is not "new" for the AI.
  assert.equal((await call("foundry_get_new_posts")).chat.length, 0);
  const w = await call("foundry_post", { content: "Roll Perception.", whisperTo: ["Nell"], style: "ooc" });
  const msg = await call("foundry_run_script", { code: "const m = game.messages.get(args.id); return { whisper: m.whisper, style: m.style }", args: { id: w.id } });
  assert.equal(msg.style, 1);
  assert.equal(msg.whisper.length, 1);
});

test("waits for a player's post", async () => {
  // A player posts 0.5 s from now.
  await call("foundry_run_script", { code: `setTimeout(() => ChatMessage.create({ author: game.users.getName?.("Nell") ?? game.users.find(u => u.name === "Nell"), content: "<p>I draw my sword!</p>", style: 2 }), 500); return true` });
  const r = await call("foundry_wait_for_posts", { timeoutSeconds: 10, markRead: true });
  assert.equal(r.chat.length, 1);
  assert.equal(r.chat[0].text, "I draw my sword!");
  assert.equal((await call("foundry_get_new_posts")).chat.length, 0);
});

test("appends to a journal play-by-post thread and creates a new one", async () => {
  const a = await call("foundry_write_journal", { journal: "Chapter 1 PBP", content: "The gate creaks open.", heading: "GM" });
  assert.equal(a.page, "The Gate");
  const read = await call("foundry_read_journal", { journal: "Chapter 1 PBP" });
  assert.match(read.pages[0].text, /I knock twice\.\n\n---\nGM\nThe gate creaks open\./);
  const b = await call("foundry_write_journal", { journal: "Chapter 2 PBP", folder: "PBP", content: "A new day." });
  assert.equal(b.journal, "Chapter 2 PBP");
  const list = await call("foundry_list_journals", { folder: "PBP" });
  assert.ok(Array.isArray(list), JSON.stringify(list));
  assert.deepEqual(list.map((j) => j.name), ["Chapter 2 PBP"]);
});

test("uploads a map from a file and makes a v14 scene with a level", async () => {
  const r = await call("foundry_upload_map", { file: fileURLToPath(new URL("./fixtures/map.png", import.meta.url)), name: "Goblin Cave", gridColumns: 12, gridDistance: 5, gridUnits: "ft", folder: "Maps", activate: true });
  assert.equal(r.map, "worlds/oracle-test/maps/map.png");
  assert.deepEqual([r.width, r.height, r.grid.size, r.grid.columns, r.grid.rows], [1200, 800, 100, 12, 8]);
  assert.equal(r.active, true);
  const scenes = await call("foundry_list_scenes");
  assert.equal(scenes[0].map, "worlds/oracle-test/maps/map.png");
  const s = await call("foundry_get_scene", { scene: "Goblin Cave" });
  assert.equal(s.levels.length, 1);
  assert.equal(s.grid.columns, 12);
});

test("uploads a map from a URL, rejects non-images", async () => {
  const r = await call("foundry_upload_map", { url: `${base}/map.png`, name: "From URL", gridSize: 50 });
  assert.equal(r.grid.columns, 24);
  const bad = await call("foundry_upload_map", { base64: "aGVsbG8=", filename: "notes.txt" });
  assert.match(bad.error, /unsupported file type/);
});

test("places, moves and removes tokens by grid square", async () => {
  const p = await call("foundry_place_token", { actor: "Goblin Boss", col: 3, row: 2, scene: "Goblin Cave", hidden: true });
  assert.equal(p.name, "Goblin Boss");
  let s = await call("foundry_get_scene", { scene: "Goblin Cave" });
  assert.deepEqual([s.tokens[0].col, s.tokens[0].row, s.tokens[0].hidden], [3, 2, true]);
  const m = await call("foundry_move_token", { token: "Goblin Boss", col: 5, row: 4, hidden: false });
  assert.deepEqual([m.col, m.row, m.hidden], [5, 4, false]);
  await call("foundry_remove_token", { token: "Goblin Boss" });
  s = await call("foundry_get_scene", { scene: "Goblin Cave" });
  assert.equal(s.tokens.length, 0);
});

test("reads actors, rolls dice, pauses", async () => {
  const pcs = await call("foundry_list_actors", { playerOwned: true });
  assert.deepEqual(pcs.map((a) => a.name), ["Nell Ashby"]);
  const a = await call("foundry_get_actor", { actor: "nell ashby" });
  assert.deepEqual([a.hp.value, a.ac, a.level, a.owners[0], a.biography], [12, 14, 3, "Nell", "A brave soul."]);
  const r = await call("foundry_roll", { formula: "2d6+1", flavor: "Damage" });
  assert.equal(r.total, 10); // fake dice: 4 and 5, +1
  const t = await call("foundry_table", { pause: true, advanceSeconds: 600 });
  assert.deepEqual(t, { paused: true, worldTime: 600 });
});

test("gives clear errors", async () => {
  assert.match((await call("foundry_get_actor", { actor: "Nobody" })).error, /Actor "Nobody" not found/);
  assert.match((await call("foundry_post", { content: "  " })).error, /content is empty/);
});

test("script tool is off unless allowed; bad password and taken user are explained", async () => {
  const c = await startClient({ FOUNDRY_ALLOW_SCRIPTS: "false", FOUNDRY_PASSWORD: "wrong" });
  try {
    assert.ok(!(await c.listTools()).tools.some((t) => t.name === "foundry_run_script"));
    const r = await c.callTool({ name: "foundry_status", arguments: {} });
    assert.match(r.content[0].text, /Could not join as AI GM: Incorrect password/);
  } finally { await c.close(); }
  const c2 = await startClient({ FOUNDRY_USER: "Nell" });
  try {
    const r = await c2.callTool({ name: "foundry_status", arguments: {} });
    assert.match(r.content[0].text, /already logged in/);
  } finally { await c2.close(); }
});
