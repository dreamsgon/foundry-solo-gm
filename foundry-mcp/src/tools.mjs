// The MCP tools. Each one is a thin wrapper over an operation in page-api.js.
import { readFile, stat } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { z } from "zod";

const MIME = {
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".gif": "image/gif", ".avif": "image/avif", ".svg": "image/svg+xml",
  ".webm": "video/webm", ".mp4": "video/mp4", ".m4v": "video/mp4",
  ".pdf": "application/pdf", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
};
const MAX_BYTES = 100 * 1024 * 1024;

const text = (data) => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reads a file for upload from a local path, an http(s) URL or base64, and checks it is media.
export async function loadMedia({ file, url, base64, filename }, { allowedDirs = [] } = {}) {
  let bytes, name = filename;
  if (file) {
    const p = resolve(file);
    if (allowedDirs.length && !allowedDirs.some((d) => p === resolve(d) || p.startsWith(resolve(d) + "/"))) {
      throw new Error(`${p} is outside FOUNDRY_UPLOAD_DIRS (${allowedDirs.join(", ")})`);
    }
    const s = await stat(p);
    if (s.size > MAX_BYTES) throw new Error(`${p} is ${(s.size / 1e6).toFixed(1)} MB; the limit is ${MAX_BYTES / 1e6} MB`);
    bytes = await readFile(p);
    name ??= basename(p);
  } else if (url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed: ${res.status} ${res.statusText}`);
    bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error(`The download is over ${MAX_BYTES / 1e6} MB`);
    name ??= decodeURIComponent(basename(new URL(url).pathname)) || "map";
    if (!extname(name)) name += { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" }[res.headers.get("content-type")?.split(";")[0]] ?? "";
  } else if (base64) {
    bytes = Buffer.from(base64.replace(/^data:[^,]+,/, ""), "base64");
    if (!name) throw new Error("filename is required with base64");
  } else {
    throw new Error("Give one of file, url or base64");
  }
  name = name.replace(/[^\w.\- ]+/g, "_").replace(/\s+/g, "-");
  const mime = MIME[extname(name).toLowerCase()];
  if (!mime) throw new Error(`${name}: unsupported file type (use ${Object.keys(MIME).join(" ")})`);
  return { base64: bytes.toString("base64"), filename: name, mime, bytes: bytes.length };
}

const sceneRef = z.string().optional().describe("Scene name or id. Default: the active scene.");
const speaker = z.union([
  z.string().describe("A display name, e.g. \"Narrator\" or an NPC's name"),
  z.object({
    alias: z.string().optional().describe("Display name"),
    actor: z.string().optional().describe("Speak as this actor (name or id)"),
    token: z.string().optional().describe("Speak as this token on a scene"),
    scene: z.string().optional(),
  }),
]).optional().describe("Who the post is from. Default: \"GM\".");

export function registerTools(server, foundry, cfg) {
  const tool = (name, description, inputSchema, handler, annotations = {}) =>
    server.registerTool(name, { description, inputSchema, annotations }, async (args) => {
      try { return text(await handler(args ?? {})); }
      catch (e) { return { ...text(`Error: ${e.message}`), isError: true }; }
    });
  const RO = { readOnlyHint: true };

  tool("foundry_status",
    "Check the connection and see the world: system, users (and who is online), active scene, pause state, and how many chat posts are unread by the AI GM. Call this first in a session.",
    {}, () => foundry.call("status"), RO);

  // ---- play-by-post ----
  tool("foundry_get_new_posts",
    "Get the play-by-post activity since the AI GM last read: new chat messages (in-character, out-of-character, emotes, rolls, whispers) and journal pages that players changed. Set markRead once you have taken them in, so the next AI or session does not see them again. The read marker is stored in the world on the AI GM's user, so it carries over between AIs.",
    {
      markRead: z.boolean().default(false).describe("Move the read marker past what is returned"),
      since: z.string().optional().describe("ISO time to read from instead of the read marker"),
      limit: z.number().int().min(1).max(200).default(50),
      includeOwn: z.boolean().default(false).describe("Also include the AI GM's own posts"),
      includeJournals: z.boolean().default(true),
      journalFolder: z.string().optional().describe(`Only journals in this folder${cfg.pbpFolder ? ` (default: ${cfg.pbpFolder})` : ""}`),
      maxChars: z.number().int().min(200).max(20000).default(2000).describe("Longest text returned per post"),
    },
    (a) => foundry.call("getPosts", { ...a, journalFolder: a.journalFolder ?? cfg.pbpFolder ?? null }));

  tool("foundry_wait_for_posts",
    "Wait until a player posts something new (chat or journal), up to timeoutSeconds, then return it like foundry_get_new_posts. Use during live play instead of asking repeatedly.",
    {
      timeoutSeconds: z.number().int().min(5).max(600).default(120),
      markRead: z.boolean().default(false),
      journalFolder: z.string().optional(),
    },
    async ({ timeoutSeconds = 120, markRead = false, journalFolder }) => {
      const end = Date.now() + timeoutSeconds * 1000;
      const args = { journalFolder: journalFolder ?? cfg.pbpFolder ?? null };
      for (;;) {
        const r = await foundry.call("getPosts", { ...args, markRead: false });
        if (r.chat.length || r.journalUpdates.length) return markRead ? foundry.call("getPosts", { ...args, markRead: true }) : r;
        if (Date.now() > end) return { ...r, note: `Nothing new in ${timeoutSeconds}s` };
        await sleep(cfg.pollMs);
      }
    }, RO);

  tool("foundry_mark_read",
    "Move the AI GM's read marker to now (or to a given time) without fetching posts.",
    { until: z.string().optional().describe("ISO time; default now") },
    (a) => foundry.call("markRead", a));

  tool("foundry_read_chat",
    "Read recent chat history, read or not (for catching up on a scene). Newest last.",
    { limit: z.number().int().min(1).max(200).default(30), before: z.string().optional().describe("ISO time: only messages before this"), maxChars: z.number().int().default(2000) },
    (a) => foundry.call("readChat", a), RO);

  tool("foundry_post",
    "Post to Foundry's chat as the GM, a narrator or an NPC: narration, dialogue, out-of-character notes or a whisper. Content is Markdown (**bold**, *italic*, paragraphs, - lists, > quotes) unless format is html.",
    {
      content: z.string().describe("The post"),
      as: speaker,
      style: z.enum(["ic", "ooc", "emote", "other"]).default("ic"),
      whisperTo: z.array(z.string()).optional().describe("User names to whisper to; \"gm\" for all GMs. Omit for a public post."),
      replyTo: z.string().optional().describe("Chat message id this answers; a short quote of it is shown above the post"),
      flavor: z.string().optional().describe("Small header line above the post"),
      format: z.enum(["markdown", "html"]).default("markdown"),
    },
    (a) => foundry.call("post", a));

  // ---- journals ----
  tool("foundry_list_journals",
    "List journal entries and their pages (with last-changed times). Play-by-post threads, handouts and GM notes often live here.",
    { folder: z.string().optional().describe("Only this folder (name or id), including subfolders") },
    (a) => foundry.call("listJournals", a), RO);

  tool("foundry_read_journal",
    "Read a journal entry's pages as plain text. Long pages are cut; by default the end is kept, where the newest play-by-post replies are.",
    { journal: z.string(), page: z.string().optional(), maxChars: z.number().int().min(200).max(100000).default(12000), fromEnd: z.boolean().default(true) },
    (a) => foundry.call("readJournal", a), RO);

  tool("foundry_write_journal",
    "Write to a journal page: append a reply to a play-by-post thread, replace a page, or add a new page. Creates the journal if it does not exist.",
    {
      journal: z.string().describe("Journal entry name or id"),
      page: z.string().optional().describe("Page name or id. Default: the last page"),
      content: z.string(),
      mode: z.enum(["append", "replace", "new"]).default("append"),
      heading: z.string().optional().describe("A heading put above this post, e.g. the speaker or the in-game time"),
      folder: z.string().optional().describe("Folder for a newly created journal"),
      format: z.enum(["markdown", "html"]).default("markdown"),
    },
    (a) => foundry.call("writeJournal", a));

  // ---- maps and scenes ----
  tool("foundry_upload_map",
    "Upload a battle map or scene image (or webm video) into the world's files and make a scene from it, sized to the image. Give the grid either as gridSize (pixels per square) or gridColumns (squares across the image).",
    {
      file: z.string().optional().describe("Path to the image on the machine running this server"),
      url: z.string().url().optional().describe("Or: an http(s) link to download"),
      base64: z.string().optional().describe("Or: the image's bytes in base64 (needs filename)"),
      filename: z.string().optional(),
      name: z.string().optional().describe("Scene name. Default: from the file name"),
      gridSize: z.number().int().min(20).optional().describe("Pixels per grid square (default 100)"),
      gridColumns: z.number().int().min(1).optional().describe("Squares across the image; overrides gridSize"),
      gridDistance: z.number().optional().describe("Distance per square, e.g. 5"),
      gridUnits: z.string().optional().describe("e.g. ft or m"),
      gridType: z.enum(["GRIDLESS", "SQUARE", "HEXODDR", "HEXEVENR", "HEXODDQ", "HEXEVENQ"]).optional(),
      padding: z.number().min(0).max(0.5).optional(),
      folder: z.string().optional().describe("Scene folder (created if missing)"),
      dir: z.string().optional().describe("Where to store the file in Foundry's data. Default worlds/<world>/maps"),
      activate: z.boolean().default(false).describe("Make it the scene players see now"),
      navigation: z.boolean().default(true).describe("Show it in the scene navigation bar"),
    },
    async (a) => {
      const media = await loadMedia(a, { allowedDirs: cfg.uploadDirs });
      if (!/^(image|video)\//.test(media.mime)) throw new Error(`${media.filename} is not an image or video`);
      const { file, url, base64, filename, ...rest } = a;
      return foundry.call("uploadMap", { ...rest, ...media, dir: a.dir ?? cfg.mapDir ?? null });
    });

  tool("foundry_upload_file",
    "Upload any image, token art, handout, audio or PDF into Foundry's files and get its path (to use in journals, actors or scenes).",
    {
      file: z.string().optional(), url: z.string().url().optional(), base64: z.string().optional(), filename: z.string().optional(),
      dir: z.string().optional().describe("Default worlds/<world>/uploads"),
    },
    async (a) => {
      const media = await loadMedia(a, { allowedDirs: cfg.uploadDirs });
      return foundry.call("uploadAsset", { base64: media.base64, filename: media.filename, mime: media.mime, dir: a.dir ?? null });
    });

  tool("foundry_list_scenes", "List scenes, which is active, and their map files.",
    { folder: z.string().optional() }, (a) => foundry.call("listScenes", a), RO);

  tool("foundry_get_scene",
    "See a scene: size, grid, levels, tokens with grid positions (col, row from the top-left square), notes, and wall and light counts.",
    { scene: sceneRef }, (a) => foundry.call("getScene", a), RO);

  tool("foundry_set_scene",
    "Change a scene: activate it for the players, show or hide it in navigation, rename it or fix its grid.",
    {
      scene: z.string(), activate: z.boolean().default(false), navigation: z.boolean().optional(), name: z.string().optional(),
      gridSize: z.number().int().min(20).optional(), gridDistance: z.number().optional(), gridUnits: z.string().optional(),
    },
    (a) => foundry.call("setScene", a));

  // ---- tokens and actors ----
  tool("foundry_place_token", "Put an actor's token on a scene at a grid square (col, row counted from 0 at the top-left).",
    { actor: z.string(), col: z.number().int(), row: z.number().int(), scene: sceneRef, name: z.string().optional(), hidden: z.boolean().default(false), elevation: z.number().optional() },
    (a) => foundry.call("placeToken", a));

  tool("foundry_move_token", "Move, hide or reveal a token on a scene.",
    { token: z.string().describe("Token name or id"), scene: sceneRef, col: z.number().int().optional(), row: z.number().int().optional(), hidden: z.boolean().optional(), elevation: z.number().optional() },
    (a) => foundry.call("moveToken", a));

  tool("foundry_remove_token", "Remove a token from a scene.",
    { token: z.string(), scene: sceneRef }, (a) => foundry.call("removeToken", a), { destructiveHint: true });

  tool("foundry_list_actors", "List actors (PCs, NPCs, monsters).",
    { type: z.string().optional().describe("e.g. character, npc"), folder: z.string().optional(), playerOwned: z.boolean().optional() },
    (a) => foundry.call("listActors", a), RO);

  tool("foundry_get_actor", "Read an actor: HP, AC, level, abilities, conditions, effects, items and a short biography.",
    { actor: z.string() }, (a) => foundry.call("getActor", a), RO);

  // ---- dice and table ----
  tool("foundry_roll", "Roll dice with Foundry's roller (honest, visible rolls) and optionally show it in chat.",
    {
      formula: z.string().describe("e.g. 1d20+5, 2d6, 4d6kh3"), flavor: z.string().optional(),
      mode: z.enum(["public", "gm", "blind", "self"]).default("public"), post: z.boolean().default(true),
    },
    (a) => foundry.call("roll", a));

  tool("foundry_table", "Pause or unpause the game, or advance the world clock.",
    { pause: z.boolean().optional(), advanceSeconds: z.number().int().optional() },
    (a) => foundry.call("table", a));

  if (cfg.allowScripts) {
    tool("foundry_run_script",
      "Run JavaScript in the GM client (Foundry's full API, and helper modules such as SoloDM). The code is an async function body that gets `args`; return JSON-safe data. Use for anything the other tools do not cover.",
      { code: z.string(), args: z.record(z.string(), z.any()).optional() },
      (a) => foundry.call("runScript", a), { destructiveHint: true });
  }
}
