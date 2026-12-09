/**
 * Build the "Powers" compendiums from the Mass Effect 5e data repository
 * (https://github.com/queryluke/masseffect-5e-data).
 *
 * Usage: node tools/build-powers.mjs <path-to-masseffect-5e-data> [node_modules dir]
 * Powers credited to an author (shown "homebrew by ..." on n7.world) go to packs/homebrew-powers, the rest to packs/powers.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-powers.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const fm = require("front-matter");
const md = require("markdown-it")({ html: true });
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const titleCase = s => s.replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());
const LEVEL_NAMES = ["Cantrips", "1st Level", "2nd Level", "3rd Level", "4th Level", "5th Level"];

const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});

function html(markdown) {
  const text = String(markdown ?? "")
    .replace(/<me-distance\s+length="(\d+)"(\s+adj)?\s*\/>/g, (_, n, adj) => adj ? `${n}-foot` : `${n} ft.`)
    .replace(/<me-condition\s+id="([^"]+)"\s+sub="([^"]+)"\s*\/>/g, "$1 ($2)")
    .replace(/<me-condition\s+id="([^"]+)"\s*\/>/g, "$1")
    .replace(/<me-weight\s+amount="(\d+)"\s*\/>/g, "$1 lbs.")
    .replace(/<me-[a-z-]+[^>]*\/>/g, "");
  return md.render(text).replace(/<a href="\/[^"]*">([^<]*)<\/a>/g, "$1").trim();
}

const SCHOOL = { biotic: "bio", tech: "tec", combat: "cmb" };
const ACTIVATION = { action: "action", bonus_action: "bonus", reaction: "reaction", minute: "minute", hour: "hour", attack: "special" };
const DURATION = { instant: "inst", round: "round", minute: "minute", hour: "hour", turn: "turn" };
const DAMAGE_TYPES = new Set(["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison",
  "psychic", "radiant", "slashing", "thunder"]);
const TEMPLATE = { cone: "cone", cube: "cube", sphere: "sphere", line: "line", cylinder: "cylinder" };

function damagePart(d, next) {
  const part = {
    number: null, denomination: null, bonus: "", types: DAMAGE_TYPES.has(d.type) ? [d.type] : [],
    custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" }
  };
  const bonus = [];
  if ( d.mod ) bonus.push("@mod");
  if ( d.bonus?.type === "flat" ) bonus.push(String(d.bonus.value));
  if ( typeof d.dieCount === "object" && d.dieCount?.type === "barrierTicks" ) {
    part.custom = { enabled: true, formula: `(@flags.${MODULE_ID}.barrier.ticks)d${d.dieType}${bonus.length ? ` + ${bonus.join(" + ")}` : ""}` };
    return part;
  }
  if ( Number.isFinite(d.dieCount) && d.dieType ) {
    part.number = d.dieCount;
    part.denomination = d.dieType;
    const step = Number.isFinite(next?.dieCount) ? next.dieCount - d.dieCount : 0;
    if ( step > 0 ) part.scaling = { mode: "whole", number: step, formula: "" };
  }
  part.bonus = bonus.join(" + ");
  if ( !part.number && !part.bonus ) return null;
  return part;
}

function activity(power, m, body) {
  const _id = "me5eactivity0000";
  const next = power.mechanics?.[1]?.damage ?? [];
  const parts = (m.damage || []).map((d, i) => damagePart(d, next[i])).filter(Boolean);
  const base = {
    _id, sort: 0, name: "", img: "",
    activation: { type: ACTIVATION[m.castingTime?.unit] ?? "action", value: m.castingTime?.length ?? 1, override: false,
      condition: power.reactionQualifier ?? (m.castingTime?.unit === "attack" ? "In place of one attack" : "") },
    consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
    description: { chatFlavor: "" },
    duration: { units: DURATION[m.duration?.unit] ?? "inst", concentration: !!m.concentration, override: false },
    effects: [], range: { override: false },
    target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
    uses: { spent: 0, recovery: [], max: "" },
    visibility: { level: { min: null, max: null } }
  };
  if ( m.attack ) return { ...base, type: "attack",
    attack: { ability: "", bonus: "", critical: { threshold: null }, flat: false,
      type: { value: m.attack.type === "melee" ? "melee" : "ranged", classification: "spell" } },
    damage: { critical: { bonus: "" }, includeBase: true, parts } };
  if ( m.dc?.save ) return { ...base, type: "save",
    damage: { onSave: /half as much/i.test(body) ? "half" : "none", parts },
    save: { ability: [m.dc.save], dc: { calculation: "spellcasting", formula: "" } } };
  if ( parts.length ) return { ...base, type: "damage", damage: { critical: { allow: false, bonus: "" }, parts } };
  return { ...base, type: "utility", roll: { formula: "", name: "", prompt: false, visible: false } };
}

function powerDoc(slug, folders) {
  const { attributes: a, body } = fm(fs.readFileSync(path.join(DATA_DIR, "data/powers", `${slug}.md`), "utf8"));
  const m = a.mechanics?.[0] ?? {};
  const range = m.range ?? {};
  const aoe = range.aoe && TEMPLATE[range.aoe.type] ? range.aoe : null;
  const rangeData = (range.short === 0 || range.short === undefined) ? { value: "", units: "self", special: "" }
    : range.short === 1 ? { value: "", units: "touch", special: "" }
    : { value: String(range.short), units: "ft", special: range.long ? `${range.long} ft. long` : "" };

  const tags = [
    m.primes ? `Primes ${m.primes === true ? "" : `(${m.primes})`}`.trim() : null,
    m.detonates ? "Detonates primed targets" : null
  ].filter(Boolean);
  const advancements = (a.advancements ?? []).map(adv => `<li><strong>${adv.name}.</strong> ${html(adv.text).replace(/^<p>|<\/p>$/g, "")}</li>`).join("");
  const description = (a.author ? `<p><em>Homebrew by ${a.author}</em></p>` : "")
    + html(body)
    + (tags.length ? `<p><strong>${tags.join(" · ")}</strong></p>` : "")
    + (advancements ? `<h3>Advancements</h3><p>When you cast this power at a higher level, you can choose one advancement.</p><ul>${advancements}</ul>` : "")
    + `<p><em>Classes: ${(a.classes ?? []).map(titleCase).join(", ")}</em></p>`;

  const act = activity(a, m, body);
  const _id = id(`power.${slug}`);
  return {
    _id, name: a.name ?? titleCase(slug), type: "spell",
    img: `modules/${MODULE_ID}/icons/powers/${SCHOOL[a.type] ?? "bio"}.svg`,
    folder: folders[a.level] ?? null,
    system: {
      description: { value: description, chat: "" },
      identifier: slug,
      source: { custom: "Mass Effect 5e (n7.world)", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2014", revision: 1 },
      activation: { type: act.activation.type, value: act.activation.value, condition: act.activation.condition },
      duration: { value: m.duration?.length ? String(m.duration.length) : "", units: DURATION[m.duration?.unit] ?? "inst" },
      target: {
        affects: { type: aoe ? "" : "creature", count: aoe ? "" : "1", choice: false, special: "" },
        template: aoe ? { count: "", contiguous: false, type: TEMPLATE[aoe.type], size: String(aoe.size), width: aoe.type === "line" ? "5" : "", height: "", units: "ft" }
          : { units: "", contiguous: false, type: "" }
      },
      range: rangeData,
      uses: { max: "", recovery: [], spent: 0 },
      level: a.level ?? 0,
      school: SCHOOL[a.type] ?? "bio",
      materials: { value: "", consumed: false, cost: 0, supply: 0 },
      method: "spell",
      prepared: 1,
      properties: m.concentration ? ["concentration"] : [],
      activities: { [act._id]: act }
    },
    effects: [],
    flags: { [MODULE_ID]: { powerType: a.type, classes: a.classes ?? [], primes: m.primes || null, detonates: !!m.detonates,
      tags: a.tags ?? [], author: a.author ?? null } },
    _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}`
  };
}

async function build(packName, slugs) {
  const folders = {};
  const folderDocs = LEVEL_NAMES.map((name, level) => {
    const _id = id(`${packName}.folder.${level}`);
    folders[level] = _id;
    return { _id, name, type: "Item", folder: null, sorting: "a", sort: level * 1000, color: null, description: "", flags: {},
      _stats: stats(), _key: `!folders!${_id}` };
  });
  const docs = slugs.map(s => powerDoc(s, folders));
  const used = new Set(docs.map(d => d.folder));
  const SRC = path.join(ROOT, `packs/_source/${packName}`);
  fs.rmSync(SRC, { recursive: true, force: true });
  fs.mkdirSync(SRC, { recursive: true });
  for ( const doc of [...folderDocs.filter(f => used.has(f._id)), ...docs] ) {
    const slug = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    fs.writeFileSync(path.join(SRC, `${slug}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
  }
  const out = path.join(ROOT, "packs", packName.startsWith("homebrew-") ? "homebrew" : "official", packName.replace(/^homebrew-/, ""));
  fs.rmSync(out, { recursive: true, force: true });
  await compilePack(SRC, out, { log: false });
  const byType = docs.reduce((o, d) => ({ ...o, [d.system.activities.me5eactivity0000.type]: (o[d.system.activities.me5eactivity0000.type] ?? 0) + 1 }), {});
  console.log(`${packName}: ${docs.length} powers`, byType);
}

const all = fs.readdirSync(path.join(DATA_DIR, "data/powers")).filter(f => f.endsWith(".md")).map(f => f.slice(0, -3));
const isHomebrew = slug => !!fm(fs.readFileSync(path.join(DATA_DIR, "data/powers", `${slug}.md`), "utf8")).attributes.author;
await build("powers", all.filter(s => !isHomebrew(s)));
await build("homebrew-powers", all.filter(isHomebrew));
