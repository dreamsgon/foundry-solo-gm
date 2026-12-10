// A tiny stand-in for the Foundry client API, just enough of v14's shape for page-api.js.
// Served by test/fake-foundry/server.mjs; never used against a real world.
(() => {
  let n = 0;
  const id = () => `id${(++n).toString().padStart(14, "0")}`;
  const setPath = (o, path, v) => { const ks = path.split("."); let x = o; for (const k of ks.slice(0, -1)) x = x[k] ??= {}; x[ks.at(-1)] = v; };

  class Collection extends Map {
    get contents() { return [...this.values()]; }
    find(f) { return this.contents.find(f); }
    filter(f) { return this.contents.filter(f); }
    map(f) { return this.contents.map(f); }
    some(f) { return this.contents.some(f); }
    [Symbol.iterator]() { return this.values(); }
    add(d) { this.set(d.id, d); return d; }
  }
  class Doc {
    constructor(data = {}) { Object.assign(this, data); this.id ??= id(); this.flags ??= {}; this._stats = { modifiedTime: Date.now(), lastModifiedBy: globalThis.game?.user?.id }; if (typeof this.folder === "string") this.folder = folders.get(this.folder) ?? null; }
    async update(u) { for (const [k, v] of Object.entries(u)) setPath(this, k, v); this._stats.modifiedTime = Date.now(); this._stats.lastModifiedBy = game.user.id; return this; }
    getFlag(s, k) { return this.flags[s]?.[k]; }
    async setFlag(s, k, v) { (this.flags[s] ??= {})[k] = v; return this; }
    async delete() { this.parentCollection?.delete(this.id); return this; }
  }

  const users = new Collection();
  const mk = (name, role, extra = {}) => users.add(Object.defineProperty(Object.assign(new Doc({ name, role, active: false }), extra), "isGM", { get() { return this.role >= 3; } }));
  const aiGm = mk("AI GM", 4, { active: true });
  const dreams = mk("Dreams", 4);
  const nell = mk("Nell", 1, { active: true });

  const actors = new Collection();
  const mkActor = (name, type, owner) => actors.add(new Doc({
    name, type, hasPlayerOwner: !!owner, folder: null,
    system: { attributes: { hp: { value: 12, max: 15 }, ac: { value: 14 } }, details: { level: { value: 3 }, biography: { value: "<p>A <em>brave</em> soul.</p>" } }, abilities: { str: { value: 14 } } },
    statuses: new Set(owner ? [] : ["prone"]), effects: new Collection(), items: new Collection([["i1", { name: "Longsword", type: "weapon" }]]),
    testUserPermission: (u) => u === owner,
    async getTokenDocument(d) { const a = this; return { toObject: () => ({ name: a.name, actorId: a.id, ...d }) }; },
  }));
  const nellPc = mkActor("Nell Ashby", "character", nell);
  mkActor("Goblin Boss", "npc", null);
  nell.character = nellPc;

  const folders = new Collection();
  class Folder extends Doc { static async create(d) { return folders.add(new Folder(d)); } }

  const messages = new Collection();
  class ChatMessage extends Doc {
    static async create(d) { const m = new ChatMessage({ timestamp: Date.now(), author: game.user, whisper: [], rolls: [], ...d }); messages.add(m); return m; }
    static getSpeaker({ actor, token, alias } = {}) {
      if (token) return { scene: token.parent?.id, token: token.id, actor: token.actorId, alias: alias ?? token.name };
      if (actor) return { actor: actor.id, alias: alias ?? actor.name };
      return { alias: alias ?? game.user.name };
    }
    get visible() { return true; }
  }

  const journal = new Collection();
  class JournalEntry extends Doc {
    constructor(d) { super(d); this.pages = new Collection(); }
    static async create(d) { return journal.add(new JournalEntry(d)); }
    async createEmbeddedDocuments(type, list) { return list.map((d) => { const p = new Doc(d); p.parentCollection = this.pages; return this.pages.add(p); }); }
  }

  const scenes = new Collection();
  Object.defineProperty(scenes, "active", { get() { return this.find((s) => s.active) ?? null; } });
  class Scene extends Doc {
    static schema = { fields: { levels: {} } };
    constructor(d) {
      const levels = new Collection();
      for (const l of d.levels ?? []) levels.add(new Doc(l));
      super({ ...d, levels, padding: d.padding ?? 0.25, grid: { size: 100, distance: 5, units: "ft", type: 1, ...d.grid }, active: false });
      this.tokens = new Collection(); this.notes = new Collection(); this.walls = new Collection(); this.lights = new Collection();
      this.initialLevel = null;
    }
    static async create(d) { return scenes.add(new Scene(d)); }
    getDimensions() { const s = this.grid.size; const px = Math.ceil(this.width * this.padding / s) * s; const py = Math.ceil(this.height * this.padding / s) * s; return { sceneX: px, sceneY: py }; }
    async activate() { for (const s of scenes) s.active = false; this.active = true; return this; }
    async updateEmbeddedDocuments(type, list) { for (const u of list) { const { _id, ...rest } = u; await this.levels.get(_id).update(rest); } }
    async createEmbeddedDocuments(type, list) { return list.map((d) => { const t = new Doc({ hidden: false, elevation: 0, disposition: -1, ...d, parent: this }); t.actor = actors.get(d.actorId); t.parentCollection = this.tokens; return this.tokens.add(t); }); }
  }

  const files = {};
  const FilePicker = {
    async createDirectory(src, path) { if (files[path]) throw new Error(`EEXIST: ${path}`); files[path] = "dir"; },
    async upload(src, dir, file) { if (!files[dir]) return { status: "error", message: `no dir ${dir}` }; files[`${dir}/${file.name}`] = file.size; return { status: "success", path: `${dir}/${file.name}` }; },
  };
  FilePicker.implementation = FilePicker;

  class Roll {
    constructor(f) { this.formula = f; }
    async evaluate() { const m = this.formula.match(/^(\d+)d(\d+)([+-]\d+)?$/) ?? [0, 1, 20, "+0"]; const results = Array.from({ length: +m[1] }, (_, i) => ((i * 7 + 3) % +m[2]) + 1); this.dice = [{ faces: +m[2], results: results.map((result) => ({ result })) }]; this.total = results.reduce((a, b) => a + b, 0) + Number(m[3] ?? 0); return this; }
    async toMessage(data, { rollMode }) { return ChatMessage.create({ ...data, content: String(this.total), rolls: [this], rollMode }); }
  }

  Object.assign(globalThis, {
    CONST: { USER_ROLES: { NONE: 0, PLAYER: 1, TRUSTED: 2, ASSISTANT: 3, GAMEMASTER: 4 }, CHAT_MESSAGE_STYLES: { OTHER: 0, OOC: 1, IC: 2, EMOTE: 3 }, GRID_TYPES: { GRIDLESS: 0, SQUARE: 1, HEXODDR: 2, HEXEVENR: 3, HEXODDQ: 4, HEXEVENQ: 5 } },
    ChatMessage, JournalEntry, Scene, Folder, Roll, FilePicker,
    foundry: { applications: { apps: { FilePicker } } },
    __fakeFiles: files,
    game: {
      ready: false, world: { id: "oracle-test", title: "Oracle Test" }, system: { id: "dnd5e", title: "D&D 5e", version: "6.1.2" },
      release: { version: "14.371" }, user: aiGm, users, actors, messages, journal, scenes, folders, paused: false,
      time: { worldTime: 0, async advance(s) { this.worldTime += s; } },
      togglePause(p) { this.paused = p; },
    },
  });

  // Some history: an old post the AI has "read", and a new one from the player.
  const past = Date.now() - 60000;
  messages.add(new ChatMessage({ timestamp: past - 1000, author: dreams, content: "<p>Welcome to the game.</p>", speaker: { alias: "Dreams" }, style: 1, whisper: [], rolls: [] }));
  messages.add(new ChatMessage({ timestamp: past, author: nell, content: "<p>Nell pushes the <strong>door</strong> open &amp; peers in.</p>", speaker: { actor: nellPc.id, alias: "Nell Ashby" }, style: 2, whisper: [], rolls: [] }));
  aiGm.flags.world = { aiGmCursor: past - 500 };
  const thread = new JournalEntry({ name: "Chapter 1 PBP" });
  journal.add(thread);
  thread.createEmbeddedDocuments("JournalEntryPage", [{ name: "The Gate", type: "text", text: { content: "<p>Nell: I knock twice.</p>" } }])
    .then(([p]) => { p._stats.lastModifiedBy = nell.id; });
  setTimeout(() => { game.ready = true; }, 300);
})();
