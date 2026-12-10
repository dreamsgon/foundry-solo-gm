// Runs inside the headless Foundry GM client (a browser page that has joined the world).
// The MCP server evaluates this file's text once per page load, then calls
//   globalThis.__aigm[op](args)
// for each tool call. Every function takes one plain object and returns JSON-safe data.
// Written for Foundry v14 (scene levels) with fallbacks for v13, against core APIs only,
// so it works with any game system and needs no Foundry module installed in the world.
/* global game, ui, foundry, CONST, ChatMessage, Scene, JournalEntry, Roll, Folder, FilePicker */
function installAiGm() {
  const FLAG_SCOPE = "world";
  const CURSOR_FLAG = "aiGmCursor";
  const MAX_TEXT = 4000;

  // ---------- helpers ----------
  const fail = (msg) => { throw new Error(msg); };
  const iso = (t) => (t ? new Date(t).toISOString() : null);
  const decode = (s) => s
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&");
  function htmlToText(html = "") {
    return decode(String(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li[^>]*>/gi, "- ")
      .replace(/<\/(p|div|h[1-6]|li|blockquote|tr|section)>/gi, "\n")
      .replace(/<hr[^>]*>/gi, "\n---\n")
      .replace(/<[^>]+>/g, ""))
      .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const clip = (s, n = MAX_TEXT, fromEnd = false) => {
    if (s.length <= n) return s;
    return fromEnd ? `…${s.slice(-n)}` : `${s.slice(0, n)}…`;
  };
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  // Small, predictable Markdown: paragraphs, line breaks, **bold**, *italic*, _italic_, ### headings,
  // "- " lists, "> " quotes and --- rules. HTML passes through untouched when format is "html".
  function markdownToHtml(md = "") {
    const inline = (s) => esc(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*(?!\s)(.+?)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/(^|\W)_(?!\s)(.+?)_(?=\W|$)/g, "$1<em>$2</em>");
    return String(md).replace(/\r\n/g, "\n").split(/\n{2,}/).map((block) => {
      const b = block.trim();
      if (!b) return "";
      if (/^-{3,}$/.test(b)) return "<hr>";
      const h = b.match(/^(#{1,6})\s+(.*)$/);
      if (h && !b.includes("\n")) return `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`;
      const lines = b.split("\n");
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      if (lines.every((l) => /^>\s?/.test(l))) return `<blockquote><p>${lines.map((l) => inline(l.replace(/^>\s?/, ""))).join("<br>")}</p></blockquote>`;
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    }).join("");
  }
  const toHtml = (content, format = "markdown") => (format === "html" ? String(content) : markdownToHtml(content));

  const byNameOrId = (collection, key, what) => {
    if (!key) fail(`${what}: name or id is required`);
    const k = String(key);
    const hit = collection.get?.(k) ?? collection.find((d) => d.name === k) ?? collection.find((d) => d.name?.toLowerCase() === k.toLowerCase());
    return hit ?? fail(`${what} "${k}" not found`);
  };
  const findScene = (key) => (key ? byNameOrId(game.scenes, key, "Scene") : (game.scenes.active ?? fail("No scene given and none is active")));
  const findUser = (key) => byNameOrId(game.users, key, "User");
  const findActor = (key) => byNameOrId(game.actors, key, "Actor");
  const findJournal = (key) => byNameOrId(game.journal, key, "Journal entry");
  const userName = (u) => (typeof u === "string" ? game.users.get(u)?.name ?? u : u?.name ?? null);
  const roleName = (r) => Object.entries(CONST.USER_ROLES).find(([, v]) => v === r)?.[0] ?? String(r);
  const styleName = (m) => {
    const S = CONST.CHAT_MESSAGE_STYLES ?? {};
    const s = m.style ?? m.type;
    return ({ [S.IC]: "ic", [S.OOC]: "ooc", [S.EMOTE]: "emote" })[s] ?? "other";
  };
  const folderPath = (f) => { const parts = []; while (f) { parts.unshift(f.name); f = f.folder; } return parts.join("/"); };
  const inFolder = (doc, folder) => {
    if (!folder) return true;
    const want = String(folder).toLowerCase();
    let f = doc.folder;
    while (f) { if (f.id === folder || f.name.toLowerCase() === want) return true; f = f.folder; }
    return false;
  };

  // ---------- cursor (what the AI GM has already read) ----------
  // Kept as a flag on the AI GM's own Foundry user, so whichever AI logs in as that user next
  // picks up where the last one left off.
  const getCursor = () => Number(game.user.getFlag(FLAG_SCOPE, CURSOR_FLAG) ?? 0);
  const setCursor = async (t) => { await game.user.setFlag(FLAG_SCOPE, CURSOR_FLAG, Number(t)); return Number(t); };

  // ---------- status ----------
  function status() {
    const scene = game.scenes.active;
    return {
      world: { id: game.world.id, title: game.world.title },
      system: { id: game.system.id, title: game.system.title, version: game.system.version },
      foundryVersion: game.release?.version ?? game.version,
      me: { name: game.user.name, role: roleName(game.user.role), isGM: game.user.isGM },
      users: game.users.map((u) => ({ name: u.name, role: roleName(u.role), online: !!u.active, character: u.character?.name ?? null })),
      activeScene: scene ? { id: scene.id, name: scene.name } : null,
      paused: !!game.paused,
      worldTime: game.time?.worldTime ?? null,
      lastReadAt: iso(getCursor()) ?? "never",
      unreadChat: game.messages.filter((m) => (m.timestamp ?? 0) > getCursor() && userName(m.author) !== game.user.name).length,
    };
  }

  // ---------- posts ----------
  function messageInfo(m, maxChars) {
    const author = m.author ?? game.users.get(m.user);
    const whisper = (m.whisper ?? []).map((id) => userName(id));
    const rolls = (m.rolls ?? []).map((r) => ({ formula: r.formula, total: r.total }));
    return {
      id: m.id,
      at: iso(m.timestamp),
      author: author?.name ?? null,
      authorIsGM: !!author?.isGM,
      fromMe: author?.id === game.user.id,
      speaker: m.speaker?.alias ?? game.actors.get(m.speaker?.actor)?.name ?? author?.name ?? null,
      actor: game.actors.get(m.speaker?.actor)?.name ?? null,
      kind: rolls.length && !htmlToText(m.content) ? "roll" : styleName(m),
      whisperTo: whisper.length ? whisper : undefined,
      blind: m.blind || undefined,
      flavor: m.flavor ? htmlToText(m.flavor) : undefined,
      text: clip(htmlToText(m.content), maxChars),
      rolls: rolls.length ? rolls : undefined,
    };
  }

  function journalChanges(since, folder, maxChars) {
    const out = [];
    for (const j of game.journal) {
      if (!inFolder(j, folder)) continue;
      for (const p of j.pages) {
        const t = p._stats?.modifiedTime ?? 0;
        if (t <= since) continue;
        const by = game.users.get(p._stats?.lastModifiedBy);
        out.push({
          journalId: j.id, journal: j.name, pageId: p.id, page: p.name, at: iso(t),
          by: by?.name ?? null, fromMe: by?.id === game.user.id,
          // A play-by-post page grows at the bottom, so show its end.
          text: p.type === "text" ? clip(htmlToText(p.text?.content ?? ""), maxChars, true) : `(${p.type} page)`,
        });
      }
    }
    return out.sort((a, b) => a.at.localeCompare(b.at));
  }

  async function getPosts({ since, limit = 50, includeOwn = false, includeJournals = true, journalFolder = null, markRead = false, maxChars = 2000 } = {}) {
    const from = since ? Date.parse(since) : getCursor();
    if (Number.isNaN(from)) fail(`since: "${since}" is not a date`);
    let msgs = game.messages.contents.filter((m) => (m.timestamp ?? 0) > from && m.visible !== false);
    if (!includeOwn) msgs = msgs.filter((m) => (m.author?.id ?? m.user) !== game.user.id);
    msgs.sort((a, b) => a.timestamp - b.timestamp);
    const truncated = msgs.length > limit;
    msgs = msgs.slice(0, limit);
    let pages = includeJournals ? journalChanges(from, journalFolder, maxChars) : [];
    if (!includeOwn) pages = pages.filter((p) => !p.fromMe);
    const newest = Math.max(from, ...msgs.map((m) => m.timestamp ?? 0), ...pages.map((p) => Date.parse(p.at)));
    if (markRead && newest > from) await setCursor(newest);
    return {
      since: iso(from) ?? "the beginning",
      chat: msgs.map((m) => messageInfo(m, maxChars)),
      journalUpdates: pages,
      more: truncated ? `More than ${limit} messages; call again${markRead ? "" : " with markRead"} to page on.` : undefined,
      lastReadAt: markRead ? iso(newest) : iso(getCursor()),
    };
  }

  async function markRead({ until } = {}) {
    const t = until ? Date.parse(until) : Date.now();
    if (Number.isNaN(t)) fail(`until: "${until}" is not a date`);
    return { lastReadAt: iso(await setCursor(t)) };
  }

  function readChat({ limit = 30, before = null, maxChars = 2000 } = {}) {
    const b = before ? Date.parse(before) : Infinity;
    const msgs = game.messages.contents.filter((m) => (m.timestamp ?? 0) < b).sort((x, y) => x.timestamp - y.timestamp);
    return { chat: msgs.slice(-limit).map((m) => messageInfo(m, maxChars)), total: game.messages.size };
  }

  function speakerFor(as) {
    if (!as) return { alias: "GM" };
    if (typeof as === "string") as = { alias: as };
    if (as.token) {
      const scene = findScene(as.scene);
      const t = scene.tokens.find((x) => x.name === as.token || x.id === as.token) ?? fail(`Token "${as.token}" not on scene ${scene.name}`);
      return ChatMessage.getSpeaker({ token: t, alias: as.alias });
    }
    if (as.actor) {
      const a = findActor(as.actor);
      const sp = ChatMessage.getSpeaker({ actor: a });
      return as.alias ? { ...sp, alias: as.alias } : sp;
    }
    return { alias: as.alias ?? "GM" };
  }

  async function post({ content, format = "markdown", as = null, style = "ic", whisperTo = null, replyTo = null, flavor = null } = {}) {
    if (!content || !String(content).trim()) fail("post: content is empty");
    let html = toHtml(content, format);
    if (replyTo) {
      const q = game.messages.get(replyTo) ?? fail(`replyTo: message ${replyTo} not found`);
      const who = q.speaker?.alias ?? q.author?.name ?? "";
      html = `<blockquote class="ai-gm-reply"><p><strong>${esc(who)}:</strong> ${esc(clip(htmlToText(q.content), 200))}</p></blockquote>${html}`;
    }
    const S = CONST.CHAT_MESSAGE_STYLES;
    const data = {
      content: html,
      speaker: speakerFor(as),
      style: { ic: S.IC, ooc: S.OOC, emote: S.EMOTE, other: S.OTHER }[style] ?? S.IC,
      flags: { world: { aiGm: true } },
    };
    if (flavor) data.flavor = esc(flavor);
    if (whisperTo?.length) data.whisper = [].concat(whisperTo).map((n) => (n === "gm" ? game.users.filter((u) => u.isGM).map((u) => u.id) : findUser(n).id)).flat();
    const msg = await ChatMessage.create(data);
    return { id: msg.id, at: iso(msg.timestamp), speaker: msg.speaker?.alias ?? null };
  }

  // ---------- journals ----------
  function listJournals({ folder = null } = {}) {
    return game.journal.filter((j) => inFolder(j, folder)).map((j) => ({
      id: j.id, name: j.name, folder: j.folder ? folderPath(j.folder) : null,
      pages: j.pages.map((p) => ({ id: p.id, name: p.name, type: p.type, modified: iso(p._stats?.modifiedTime) })),
    }));
  }

  function readJournal({ journal, page = null, maxChars = 12000, fromEnd = true } = {}) {
    const j = findJournal(journal);
    const pages = page ? [byNameOrId(j.pages, page, `Page in ${j.name}`)] : j.pages.contents;
    return {
      id: j.id, name: j.name,
      pages: pages.map((p) => ({
        id: p.id, name: p.name, type: p.type, modified: iso(p._stats?.modifiedTime),
        text: p.type === "text" ? clip(htmlToText(p.text?.content ?? ""), maxChars, fromEnd) : p.src ?? null,
      })),
    };
  }

  async function writeJournal({ journal, page = null, content, format = "markdown", mode = "append", heading = null, folder = null, create = true } = {}) {
    if (!content) fail("writeJournal: content is empty");
    let j = game.journal.get(journal) ?? game.journal.find((x) => x.name === journal);
    if (!j) {
      if (!create) fail(`Journal entry "${journal}" not found`);
      const f = folder ? game.folders.find((x) => x.type === "JournalEntry" && (x.name === folder || x.id === folder)) ?? await Folder.create({ name: folder, type: "JournalEntry" }) : null;
      j = await JournalEntry.create({ name: journal, folder: f?.id ?? null });
    }
    const pageName = page ?? j.pages.contents.at(-1)?.name ?? journal;
    let p = j.pages.get(pageName) ?? j.pages.find((x) => x.name === pageName);
    let html = toHtml(content, format);
    if (heading) html = `<h3>${esc(heading)}</h3>${html}`;
    if (!p || mode === "new") {
      [p] = await j.createEmbeddedDocuments("JournalEntryPage", [{ name: mode === "new" && page == null ? `Post ${j.pages.size + 1}` : pageName, type: "text", text: { content: html, format: 1 } }]);
    } else {
      if (p.type !== "text") fail(`Page "${p.name}" is a ${p.type} page, not text`);
      const old = p.text?.content ?? "";
      await p.update({ "text.content": mode === "replace" || !old ? html : `${old}<hr>${html}` });
    }
    return { journalId: j.id, journal: j.name, pageId: p.id, page: p.name, mode };
  }

  // ---------- scenes and maps ----------
  const hasLevels = () => !!Scene.schema?.fields?.levels;
  function sceneBackground(s) {
    if (hasLevels()) {
      const lvl = s.levels?.get?.(s.initialLevel) ?? s.levels?.contents?.[0] ?? s.levels?.[0];
      return lvl?.background?.src ?? null;
    }
    return s.background?.src ?? null;
  }

  function listScenes({ folder = null } = {}) {
    return game.scenes.filter((s) => inFolder(s, folder)).map((s) => ({
      id: s.id, name: s.name, active: s.active, inNavigation: s.navigation,
      folder: s.folder ? folderPath(s.folder) : null, map: sceneBackground(s), tokens: s.tokens.size,
    }));
  }

  function gridOf(s) {
    const d = s.dimensions ?? s.getDimensions?.() ?? {};
    return { size: s.grid.size, distance: s.grid.distance, units: s.grid.units, type: s.grid.type, offsetX: d.sceneX ?? 0, offsetY: d.sceneY ?? 0 };
  }

  function getScene({ scene = null } = {}) {
    const s = findScene(scene);
    const g = gridOf(s);
    const cell = (px, off) => Math.round((px - off) / g.size);
    return {
      id: s.id, name: s.name, active: s.active, width: s.width, height: s.height, map: sceneBackground(s),
      grid: { size: g.size, distance: g.distance, units: g.units, columns: Math.round(s.width / g.size), rows: Math.round(s.height / g.size) },
      levels: hasLevels() ? (s.levels?.contents ?? []).map((l) => ({ id: l.id, name: l.name, bottom: l.elevation?.bottom, top: l.elevation?.top })) : undefined,
      tokens: s.tokens.map((t) => ({
        id: t.id, name: t.name, actor: t.actor?.name ?? null, col: cell(t.x, g.offsetX), row: cell(t.y, g.offsetY),
        elevation: t.elevation, hidden: t.hidden, disposition: t.disposition,
      })),
      notes: s.notes.map((n) => ({ id: n.id, text: n.text || n.entry?.name || null })),
      walls: s.walls.size, lights: s.lights.size,
    };
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function mediaSize(file) {
    const url = URL.createObjectURL(file);
    try {
      if (file.type.startsWith("video/")) {
        const v = document.createElement("video");
        v.preload = "metadata";
        await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error("Could not read the video's size")); v.src = url; });
        return { width: v.videoWidth, height: v.videoHeight };
      }
      const img = new Image();
      img.src = url;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    } finally { URL.revokeObjectURL(url); }
  }

  const FP = () => (foundry.applications?.apps?.FilePicker ?? FilePicker).implementation ?? (foundry.applications?.apps?.FilePicker ?? FilePicker);

  async function ensureDir(path) {
    let built = "";
    for (const part of path.split("/").filter(Boolean)) {
      built = built ? `${built}/${part}` : part;
      try { await FP().createDirectory("data", built, {}); } catch (e) { if (!/EEXIST|already exists/i.test(e.message)) throw e; }
    }
  }

  async function uploadFile({ base64, filename, mime, dir }) {
    const file = new File([b64ToBytes(base64)], filename, { type: mime });
    await ensureDir(dir);
    const res = await FP().upload("data", dir, file, {}, { notify: false });
    if (!res || res.status === "error" || !res.path) fail(`Upload failed: ${res?.message ?? "no response"}`);
    return { path: res.path, file };
  }

  async function uploadMap({ base64, filename, mime, name = null, dir = null, gridSize = null, gridColumns = null, gridDistance = null, gridUnits = null, gridType = null, padding = null, folder = null, activate = false, navigation = true, backgroundColor = null } = {}) {
    if (!base64) fail("uploadMap: no file data");
    const target = dir ?? `worlds/${game.world.id}/maps`;
    const { path, file } = await uploadFile({ base64, filename, mime, dir: target });
    const { width, height } = await mediaSize(file);
    if (!width || !height) fail("Could not read the map's size");
    const size = gridColumns ? Math.round(width / gridColumns) : (gridSize ?? 100);
    if (size < 20) fail(`Grid size ${size}px is too small (Foundry needs at least 20)`);
    const data = {
      name: name ?? filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "),
      width, height, navigation,
      grid: {
        size,
        ...(gridDistance != null ? { distance: gridDistance } : {}),
        ...(gridUnits != null ? { units: gridUnits } : {}),
        ...(gridType != null ? { type: typeof gridType === "string" ? CONST.GRID_TYPES[gridType.toUpperCase()] : gridType } : {}),
      },
    };
    if (padding != null) data.padding = padding;
    if (backgroundColor) data.backgroundColor = backgroundColor;
    if (folder) {
      const f = game.folders.find((x) => x.type === "Scene" && (x.name === folder || x.id === folder)) ?? await Folder.create({ name: folder, type: "Scene" });
      data.folder = f.id;
    }
    if (hasLevels()) data.levels = [{ name: "Ground", background: { src: path } }];
    else data.background = { src: path };
    let scene = await Scene.create(data);
    if (hasLevels()) {
      // Make sure the map ended up on the scene's starting level, whatever v14 did with the level we passed.
      const lvl = scene.levels.get(scene.initialLevel) ?? scene.levels.contents[0];
      if (!lvl) await scene.update({ levels: [{ name: "Ground", background: { src: path } }] });
      else if (lvl.background?.src !== path) await scene.updateEmbeddedDocuments("Level", [{ _id: lvl.id, "background.src": path }]);
      if (!scene.initialLevel && scene.levels.contents[0]) await scene.update({ initialLevel: scene.levels.contents[0].id });
      scene = game.scenes.get(scene.id);
    }
    if (activate) await scene.activate();
    return { id: scene.id, name: scene.name, map: path, width, height, grid: { size, columns: Math.round(width / size), rows: Math.round(height / size), distance: scene.grid.distance, units: scene.grid.units }, active: scene.active };
  }

  async function uploadAsset({ base64, filename, mime, dir = null } = {}) {
    const { path } = await uploadFile({ base64, filename, mime, dir: dir ?? `worlds/${game.world.id}/uploads` });
    return { path };
  }

  async function setScene({ scene, activate = false, navigation = null, name = null, gridSize = null, gridDistance = null, gridUnits = null } = {}) {
    const s = findScene(scene);
    const up = {};
    if (navigation != null) up.navigation = navigation;
    if (name) up.name = name;
    if (gridSize) up["grid.size"] = gridSize;
    if (gridDistance != null) up["grid.distance"] = gridDistance;
    if (gridUnits) up["grid.units"] = gridUnits;
    if (Object.keys(up).length) await s.update(up);
    if (activate) await s.activate();
    return { id: s.id, name: s.name, active: s.active, inNavigation: s.navigation };
  }

  // ---------- tokens ----------
  async function placeToken({ actor, scene = null, col, row, name = null, hidden = false, elevation = null } = {}) {
    const s = findScene(scene);
    const a = findActor(actor);
    const g = gridOf(s);
    const td = await a.getTokenDocument({ x: g.offsetX + col * g.size, y: g.offsetY + row * g.size, hidden, ...(name ? { name } : {}), ...(elevation != null ? { elevation } : {}) });
    const [t] = await s.createEmbeddedDocuments("Token", [td.toObject()]);
    return { id: t.id, name: t.name, scene: s.name, col, row };
  }

  async function moveToken({ token, scene = null, col = null, row = null, hidden = null, elevation = null } = {}) {
    const s = findScene(scene);
    const t = s.tokens.get(token) ?? s.tokens.find((x) => x.name === token) ?? fail(`Token "${token}" not on scene ${s.name}`);
    const g = gridOf(s);
    const up = {};
    if (col != null) up.x = g.offsetX + col * g.size;
    if (row != null) up.y = g.offsetY + row * g.size;
    if (hidden != null) up.hidden = hidden;
    if (elevation != null) up.elevation = elevation;
    await t.update(up);
    return { id: t.id, name: t.name, col: Math.round((t.x - g.offsetX) / g.size), row: Math.round((t.y - g.offsetY) / g.size), hidden: t.hidden };
  }

  async function removeToken({ token, scene = null } = {}) {
    const s = findScene(scene);
    const t = s.tokens.get(token) ?? s.tokens.find((x) => x.name === token) ?? fail(`Token "${token}" not on scene ${s.name}`);
    await t.delete();
    return { removed: t.name, scene: s.name };
  }

  // ---------- actors ----------
  function listActors({ type = null, folder = null, playerOwned = null } = {}) {
    return game.actors.filter((a) => (!type || a.type === type) && inFolder(a, folder) && (playerOwned == null || a.hasPlayerOwner === playerOwned))
      .map((a) => ({ id: a.id, name: a.name, type: a.type, playerOwned: a.hasPlayerOwner, folder: a.folder ? folderPath(a.folder) : null }));
  }

  function getActor({ actor } = {}) {
    const a = findActor(actor);
    const sys = a.system ?? {};
    const attr = sys.attributes ?? {};
    return {
      id: a.id, name: a.name, type: a.type, playerOwned: a.hasPlayerOwner,
      owners: game.users.filter((u) => !u.isGM && a.testUserPermission(u, "OWNER")).map((u) => u.name),
      hp: attr.hp ? { value: attr.hp.value, max: attr.hp.max, temp: attr.hp.temp ?? 0 } : undefined,
      ac: attr.ac?.value ?? undefined,
      level: sys.details?.level?.value ?? sys.details?.level ?? undefined,
      abilities: sys.abilities ? Object.fromEntries(Object.entries(sys.abilities).map(([k, v]) => [k, v.value ?? v.mod])) : undefined,
      conditions: [...(a.statuses ?? [])],
      effects: a.effects.filter((e) => !e.disabled).map((e) => e.name),
      items: a.items.map((i) => ({ name: i.name, type: i.type })),
      biography: sys.details?.biography?.value ? clip(htmlToText(sys.details.biography.value), 1500) : undefined,
    };
  }

  // ---------- dice and table ----------
  async function roll({ formula, flavor = null, mode = "public", post: toChat = true } = {}) {
    const r = await new Roll(formula).evaluate();
    if (toChat) {
      const rollMode = { public: "publicroll", gm: "gmroll", blind: "blindroll", self: "selfroll" }[mode] ?? "publicroll";
      await r.toMessage({ speaker: { alias: "GM" }, flavor: flavor ?? undefined }, { rollMode });
    }
    return { formula: r.formula, total: r.total, dice: r.dice.map((d) => ({ faces: d.faces, results: d.results.map((x) => x.result) })) };
  }

  async function table({ pause = null, advanceSeconds = null } = {}) {
    if (pause != null) game.togglePause(!!pause, { broadcast: true });
    if (advanceSeconds) await game.time.advance(advanceSeconds);
    return { paused: !!game.paused, worldTime: game.time.worldTime };
  }

  async function runScript({ code, args = {} } = {}) {
    const AsyncFunction = (async () => {}).constructor;
    const out = await new AsyncFunction("args", code)(args);
    return out === undefined ? null : JSON.parse(JSON.stringify(out));
  }

  globalThis.__aigm = {
    version: 1, status, getPosts, markRead, readChat, post,
    listJournals, readJournal, writeJournal,
    listScenes, getScene, uploadMap, uploadAsset, setScene,
    placeToken, moveToken, removeToken, listActors, getActor,
    roll, table, runScript,
    _test: { htmlToText, markdownToHtml },
  };
  return Object.keys(globalThis.__aigm);
}
