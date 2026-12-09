/**
 * Build the "Power Lists" compendium: one dnd5e "spells" journal page per class, listing that class's powers.
 * Reads the already-built sources in packs/_source (classes, homebrew-classes, powers, homebrew-powers), so run it after those.
 * Usage: node tools/build-power-lists.mjs <path-to-masseffect-5e-data> [node_modules dir] [unused]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-power-lists.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.18";
const PACK = "power-lists";

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});

const readDir = pack => {
  const dir = path.join(ROOT, "packs/_source", pack);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(".json"))
    .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))) : [];
};

// Classes (official and homebrew), keyed by identifier.
const classes = new Map();
for ( const pack of ["classes", "homebrew-classes"] ) {
  for ( const doc of readDir(pack) ) if ( doc.type === "class" ) classes.set(doc.system.identifier, doc.name);
}

// Powers: source pack name -> items. Each power lists its classes in flags[MODULE_ID].classes.
const byClass = new Map();
for ( const pack of ["powers", "homebrew-powers"] ) {
  for ( const doc of readDir(pack) ) {
    if ( doc.type !== "spell" ) continue;
    const uuid = `Compendium.${MODULE_ID}.${pack}.Item.${doc._id}`;
    for ( const cls of doc.flags?.[MODULE_ID]?.classes ?? [] ) {
      if ( !classes.has(cls) ) { console.warn(`Unknown class "${cls}" on power ${doc.name}`); continue; }
      (byClass.get(cls) ?? byClass.set(cls, []).get(cls)).push({ uuid, name: doc.name });
    }
  }
}

const KEY = "power-lists";
const journalId = id(`${PACK}.${KEY}`);
const page = (name, type, system, text, sort) => {
  const _id = id(`${PACK}.${KEY}.page.${name}`);
  return {
    _id, name, type, title: { show: true, level: 1 }, image: {}, video: { controls: true, volume: 0.5 }, src: null,
    system, text: text ? { content: text, format: 1, markdown: "" } : { format: 1 }, sort,
    ownership: { default: -1 }, flags: {}, _stats: stats(), category: null,
    _key: `!journal.pages!${journalId}.${_id}`
  };
};

const pages = [page("About Power Lists", "text", {},
  "<p>Each Mass Effect class that can use powers has its own power list here. Foundry uses these lists to show which powers a class can learn, " +
  "for example when you pick powers on the character sheet or browse powers for a class.</p>" +
  "<p>The lists come from the \"Classes\" line on each power. Powers from the Homebrew Powers compendium are included when they name a class.</p>" +
  "<p>Classes with no powers of their own do not have a list.</p>", 100000)];

const counts = {};
let n = 1;
for ( const [identifier, name] of [...classes].sort((a, b) => a[1].localeCompare(b[1])) ) {
  const list = byClass.get(identifier);
  if ( !list?.length ) continue;
  counts[name] = list.length;
  pages.push(page(name, "spells", {
    type: "class", identifier, grouping: "level",
    description: { value: `<p>Powers available to the ${name} class.</p>` },
    spells: list.map(p => p.uuid).sort(), unlinkedSpells: []
  }, null, 100000 * ++n));
}

const journal = {
  _id: journalId, name: "Power Lists", folder: null, sort: 0, flags: {}, ownership: { default: 0 }, categories: [],
  pages, _stats: stats(), _key: `!journal!${journalId}`
};

const SRC = path.join(ROOT, "packs/_source", PACK);
const out = path.join(ROOT, "packs/official", PACK + VERSION_SUFFIX);
fs.rmSync(SRC, { recursive: true, force: true });
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(SRC, { recursive: true });
fs.writeFileSync(path.join(SRC, `journal-power-lists-${journal._id}.json`), `${JSON.stringify(journal, null, 2)}\n`);
await compilePack(SRC, out, { log: false });

console.log(`power-lists: 1 journal, ${pages.length - 1} lists`);
for ( const [name, c] of Object.entries(counts) ) console.log(`  ${name}: ${c} powers`);
console.log("module.json flags.dnd5e.spellLists:");
console.log(JSON.stringify(pages.filter(p => p.type === "spells")
  .map(p => `Compendium.${MODULE_ID}.${PACK}.JournalEntry.${journalId}.JournalEntryPage.${p._id}`), null, 2));
