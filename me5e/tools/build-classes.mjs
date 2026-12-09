/**
 * Build the "ME5e Classes" compendium from the Mass Effect 5e data repository
 * (https://github.com/queryluke/masseffect-5e-data).
 *
 * Usage: node tools/build-classes.mjs <path-to-masseffect-5e-data> [node_modules dir]
 * Writes JSON sources to packs/_source/classes and compiles them into packs/classes (LevelDB).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , DATA_DIR, MODULES_DIR] = process.argv;
if ( !DATA_DIR ) throw new Error("Usage: node tools/build-classes.mjs <data repo> [node_modules dir]");
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const fm = require("front-matter");
const md = require("markdown-it")({ html: true });
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";

/* Official content is the six core classes and every subclass without an author. n7.world lists the rest as
   community "Expanded Class Options" (classes flagged homebrew, subclasses credited "by <author>"). */
const OFFICIAL_CLASSES = ["adept", "engineer", "infiltrator", "sentinel", "soldier", "vanguard"];
const HOMEBREW_CLASSES = ["experiment", "explorer", "musician", "tracker"];
const ALL_SUBCLASSES = fs.readdirSync(path.join(DATA_DIR, "data/subclasses")).filter(f => f.endsWith(".md")).map(f => f.slice(0, -3));
const authorOf = sub => fm(fs.readFileSync(path.join(DATA_DIR, "text/en/subclasses", `${sub}.md`), "utf8")).attributes.author;
const OFFICIAL_SUBCLASSES = ALL_SUBCLASSES.filter(s => !authorOf(s));
const HOMEBREW_SUBCLASSES = ALL_SUBCLASSES.filter(s => authorOf(s));

const SKILLS = {
  acrobatics: "acr", athletics: "ath", deception: "dec", electronics: "ele", engineering: "eng", history: "his",
  insight: "ins", intimidation: "itm", investigation: "inv", medicine: "med", perception: "prc", performance: "prf",
  persuasion: "per", science: "sci", "sleight-of-hand": "slt", stealth: "ste", survival: "sur", "vehicle-handling": "veh"
};
const WEAPONS = {
  assault_rifle: "assaultRifle", heavy_pistol: "heavyPistol", smg: "smg", shotgun: "shotgun",
  sniper_rifle: "sniperRifle", melee: "melee"
};
const ARMOR = { light: "lgt", medium: "med", heavy: "hvy" };
const COLOR = { adept: "#8d63ff", engineer: "#ff8a1f", infiltrator: "#4fe3ff", sentinel: "#2b9bff", soldier: "#e5372b", vanguard: "#b06bff",
  experiment: "#3fd27a", explorer: "#ffd23f", musician: "#ff5fa2", tracker: "#9bd35a" };
const COLUMN_LABELS = {
  barrier_uses: "Barrier Uses", barrier_ticks: "Barrier Ticks", cantrips: "Cantrips Known", powers_known: "Powers Known",
  tech_points: "Tech Points", tech_point_limit: "Tech Point Limit", combat_powers: "Combat Powers",
  sneak_attack_damage: "Sneak Attack", tactical_cloak_uses: "Tactical Cloak Uses", power_slots: "Power Slots",
  power_level: "Slot Level"
};

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const titleCase = s => s.replace(/(^|[-_ ])(\w)/g, (_, sep, c) => (sep ? " " : "") + c.toUpperCase());
const ordinal = n => `${n}${["th", "st", "nd", "rd"][((n % 100) - 20) % 10] || ["th", "st", "nd", "rd"][n % 100] || "th"}`;

function read(file) {
  const { attributes, body } = fm(fs.readFileSync(file, "utf8"));
  return { attributes, body };
}

function html(markdown) {
  const text = markdown
    .replace(/<me-distance\s+length="(\d+)"\s*\/>/g, "$1 ft.")
    .replace(/<me-condition\s+id="([^"]+)"\s+sub="([^"]+)"\s*\/>/g, "$1 ($2)")
    .replace(/<me-condition\s+id="([^"]+)"\s*\/>/g, "$1")
    .replace(/<me-[a-z-]+[^>]*\/>/g, "");
  return md.render(text).replace(/<a href="\/[^"]*">([^<]*)<\/a>/g, "$1").trim();
}

const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});

function itemGrant(level, uuids) {
  const _id = id(`grant.${uuids.join()}.${level}`);
  return [_id, {
    _id, type: "ItemGrant", level, name: "", hint: "",
    configuration: { items: uuids.map(uuid => ({ uuid, optional: false })), optional: false, spell: null },
    value: {}, flags: {}
  }];
}

function trait(key, name, { grants = [], choices = [], classRestriction = "primary" }) {
  const _id = id(`trait.${key}`);
  return [_id, {
    _id, type: "Trait", level: 1, name: name, hint: "", classRestriction,
    configuration: { mode: "default", allowReplacements: false, grants, choices },
    value: { chosen: [] }, flags: {}
  }];
}

function scaleValue(cls, label, values) {
  const isDice = typeof values[0] === "string" && /d\d+/.test(values[0]);
  const scale = {};
  let last;
  values.forEach((v, i) => {
    const key = JSON.stringify(v);
    if ( key === last ) return;
    last = key;
    if ( isDice ) {
      const [number, faces] = String(v).split("d").map(Number);
      scale[i + 1] = { number, faces };
    } else scale[i + 1] = { value: Number(v) };
  });
  const identifier = label.replaceAll("_", "-");
  const _id = id(`scale.${cls}.${label}`);
  return [_id, {
    _id, type: "ScaleValue", level: 0, name: COLUMN_LABELS[label] ?? titleCase(label), hint: "",
    configuration: { identifier, type: isDice ? "dice" : "number", distance: { units: "" }, scale },
    value: {}, flags: {}
  }];
}

function icon(cls) {
  const dir = path.join(ROOT, "icons/classes");
  fs.mkdirSync(dir, { recursive: true });
  const c = COLOR[cls] ?? "#2b9bff";
  const letter = cls[0].toUpperCase();
  fs.writeFileSync(path.join(dir, `${cls}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs><radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#16283d"/><stop offset="1" stop-color="#05090f"/></radialGradient></defs>
  <rect width="100" height="100" fill="url(#g)"/>
  <polygon points="50,8 88,29 88,71 50,92 12,71 12,29" fill="none" stroke="${c}" stroke-width="4"/>
  <polygon points="50,18 79,34 79,66 50,82 21,66 21,34" fill="${c}" fill-opacity=".15" stroke="${c}" stroke-opacity=".5" stroke-width="1.5"/>
  <text x="50" y="63" text-anchor="middle" font-family="Arial Narrow, Arial, sans-serif" font-weight="bold" font-size="40" fill="#ffffff">${letter}</text>
</svg>`);
  return `modules/${MODULE_ID}/icons/classes/${cls}.svg`;
}

/* -------------------------------------------- */

/* ---------- Powercasting tables, written to scripts/powercasting-data.mjs for the runtime ---------- */
const POWERCASTING = {};
function recordPowercasting(owner, list) {
  for ( const f of list ) for ( const m of f.attributes.mechanics ?? [] ) {
    if ( !m.type?.startsWith("powercasting") ) continue;
    const entry = { classIdentifier: f.attributes.klass, subclass: f.attributes.subclass ?? null, mod: [m.mod].flat(),
      multiclassConversion: m.multiclassConversion ?? 1 };
    if ( m.type === "powercasting-slots" ) Object.assign(entry, { kind: "slots", slots: m.slots });
    else if ( m.type === "powercasting-pact" ) Object.assign(entry, { kind: "pact", numSlots: m.numSlots, slotLevel: m.slotLevel });
    else if ( m.type === "powercasting-points" ) Object.assign(entry, { kind: "points", points: m.points, limit: m.limit });
    else continue;
    POWERCASTING[owner] = entry;
  }
}
/* ---------- Starting equipment ---------- */

/** Item identifiers in the source data that don't match an item (typos). */
const EQUIPMENT_ALIAS = { "omni-hamer": "omni-hammer", "m-6-shuriken": "m-4-shuriken" };
/** Equipment lines with no item reference, matched by their text. */
const EQUIPMENT_BY_TEXT = { "Cook's Utensils": "cooks-utensils" };

/** Identifier → compendium UUID for every item in the module's equipment packs. */
const EQUIPMENT_UUIDS = (() => {
  const map = {};
  for ( const pack of ["weapons", "armor", "gear", "tools", "homebrew-items"] ) {
    const dir = path.join(ROOT, "packs/_source", pack);
    if ( !fs.existsSync(dir) ) continue;
    for ( const f of fs.readdirSync(dir).filter(f => f.endsWith(".json")) ) {
      const doc = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
      const ident = doc.system?.identifier;
      if ( !ident || doc._key?.startsWith("!folders") ) continue;
      map[ident] ??= `Compendium.${MODULE_ID}.${pack}.Item.${doc._id}`;
    }
  }
  return map;
})();
const CLASS_EQUIPMENT = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(DATA_DIR, "docs/v144/en/classes.json"), "utf8"))
  .map(c => [c.id, c.startingEquipment ?? []]));

/**
 * dnd5e starting equipment entries for a class: one line per source entry, an OR group where the
 * player picks one item, a linked item otherwise.
 */
function startingEquipment(cls) {
  const entries = [];
  const missing = [];
  const linked = (key, ident, group, sort) => {
    const uuid = EQUIPMENT_UUIDS[EQUIPMENT_ALIAS[ident] ?? ident];
    if ( !uuid ) { missing.push(ident); return null; }
    return { _id: id(key), group, sort, type: "linked", count: 1, key: uuid, requiresProficiency: false };
  };
  (CLASS_EQUIPMENT[cls] ?? []).forEach((line, i) => {
    const sort = (i + 1) * 100000;
    // "has" with several items reads "(a) … or (b) …" in the text: it is a choice, not all of them.
    const options = line.choices?.items ?? line.has ?? (EQUIPMENT_BY_TEXT[line.text] ? [EQUIPMENT_BY_TEXT[line.text]] : []);
    const pickOne = line.choices || /\(b\)|\bor\b/.test(line.text ?? "");
    if ( options.length === 1 || !pickOne ) {
      options.forEach((ident, j) => {
        const e = linked(`class.${cls}.equipment.${i}.${j}`, ident, null, sort + j);
        if ( e ) entries.push(e);
      });
      return;
    }
    const groupId = id(`class.${cls}.equipment.${i}`);
    const children = options.map((ident, j) => linked(`class.${cls}.equipment.${i}.${j}`, ident, groupId, (j + 1) * 100000))
      .filter(Boolean);
    if ( !children.length ) return;
    entries.push({ _id: groupId, group: null, sort, type: "OR", requiresProficiency: false }, ...children);
  });
  if ( missing.length ) console.warn(`${cls}: no item for starting equipment ${missing.join(", ")}`);
  return entries;
}

const PROGRESSION_FOR = { slots: "full", pact: "pact", points: "none" };

/* ---------- Powers granted or chosen through advancement ---------- */
const POWERS = fs.readdirSync(path.join(DATA_DIR, "data/powers")).filter(f => f.endsWith(".md")).map(f => {
  const slug = f.slice(0, -3);
  const a = read(path.join(DATA_DIR, "data/powers", f)).attributes;
  const pack = a.author ? "homebrew-powers" : "powers";
  return { slug, name: a.name, level: a.level ?? 0, classes: a.classes ?? [],
    uuid: `Compendium.${MODULE_ID}.${pack}.Item.${id(`power.${slug}`)}` };
});
const powerUuid = slug => POWERS.find(p => p.slug === slug)?.uuid;
const spellConfig = mod => ({ ability: [mod].flat().filter(Boolean), method: "spell", prepared: 1, uses: { max: "", per: "", requireSlot: false } });

/** Turn the cumulative "known" column into per-level ItemChoice counts, starting at the feature's level. */
function choicesFrom(known, from = 1) {
  const choices = {};
  let prev = 0;
  known.forEach((n, i) => {
    const level = i + 1;
    if ( level < from ) { prev = n; return; }
    if ( level === from ) prev = 0;
    if ( n > prev ) choices[level] = { count: n - prev, replacement: Object.keys(choices).length > 0 };
    prev = Math.max(prev, n);
  });
  return choices;
}

/** Advancement for the powercasting mechanics of a list of features (class or subclass). */
function powerAdvancement(owner, list) {
  const out = [];
  let mod = null;
  let prepFormula = "";
  for ( const f of list ) {
    const mech = f.attributes.mechanics ?? [];
    const cantripList = mech.find(m => m.type === "use-class-for-cantrip-list")?.klass ?? f.attributes.klass;
    const powerList = mech.find(m => m.type === "use-class-for-power-list")?.klass ?? f.attributes.klass;
    for ( const m of mech ) {
      if ( m.type?.startsWith("powercasting") && m.mod ) mod = m.mod;
      if ( m.type?.startsWith("powercasting") && m.prepared?.levelMultiplier ) {
        const lvl = `@classes.${f.attributes.klass}.levels`;
        const base = m.prepared.levelMultiplier === 1 ? lvl : `floor(${lvl} * ${m.prepared.levelMultiplier})`;
        prepFormula = `max(1, ${base}${m.prepared.modBonus ? ` + @abilities.${[m.mod].flat()[0]}.mod` : ""})`;
      }
      const known = Array.isArray(m.known) ? m.known : null;
      if ( m.type === "cantrips" && known ) {
        const label = m.columnName ?? "Cantrips";
        const pool = POWERS.filter(p => (p.level === 0) && p.classes.includes(cantripList));
        out.push(choice(`${owner}.${f.slug}.cantrips`, label, f.attributes.level, choicesFrom(known, f.attributes.level), pool, "0"));
      }
      if ( m.type?.startsWith("powercasting") && known ) {
        const pool = POWERS.filter(p => (p.level > 0) && p.classes.includes(powerList));
        out.push(choice(`${owner}.${f.slug}.powers`, "Powers Known", f.attributes.level, choicesFrom(known, f.attributes.level), pool, ""));
      }
      if ( m.type === "powers" && powerUuid(m.value) ) {
        const _id = id(`grant-power.${owner}.${f.slug}.${m.value}`);
        out.push([_id, { _id, type: "ItemGrant", level: f.attributes.level, name: `${f.attributes.name ?? titleCase(f.slug)}: Power`, hint: "",
          configuration: { items: [{ uuid: powerUuid(m.value), optional: false }], optional: false, spell: null },
          value: {}, flags: {} }]);
      }
    }
  }
  // Apply the powercasting ability to every power choice and grant.
  for ( const [, adv] of out ) adv.configuration.spell = mod ? spellConfig(mod) : null;
  return { advancement: out, mod, prepFormula };
}

function choice(key, name, level, choices, pool, spellLevel) {
  const _id = id(`choice.${key}`);
  return [_id, {
    _id, type: "ItemChoice", level: 0, name, hint: "",
    configuration: {
      allowDrops: true, choices, type: "spell", sorting: "a",
      pool: pool.map((p, i) => ({ uuid: p.uuid, sort: i })),
      restriction: { level: spellLevel, list: [], school: [], subtype: "", type: "" },
      spell: null
    },
    value: { added: {}, replaced: {} }, flags: {}
  }];
}

async function build(PACKNAME, CLASSES, SUBCLASSES, SUBONLY = []) {
const PACK = `Compendium.${MODULE_ID}.${PACKNAME}.Item`;
const features = fs.readdirSync(path.join(DATA_DIR, "data/class-features"))
  .filter(f => f.endsWith(".md"))
  .map(f => ({ slug: f.slice(0, -3), ...read(path.join(DATA_DIR, "data/class-features", f)) }))
  .filter(f => (CLASSES.includes(f.attributes.klass) && !f.attributes.subclass) || SUBCLASSES.includes(f.attributes.subclass));

const docs = [];
const folders = [];
const folder = (key, name, parent = null, sort = 0) => {
  const _id = id(`folder.${key}`);
  folders.push({
    _id, name, type: "Item", folder: parent, sorting: "a", sort, color: null, description: "", flags: {},
    _stats: stats(), _key: `!folders!${_id}`
  });
  return _id;
};

[...CLASSES, ...SUBONLY].forEach((cls, index) => {
  const subOnly = SUBONLY.includes(cls);
  const data = read(path.join(DATA_DIR, "data/classes", `${cls}.md`)).attributes;
  const text = read(path.join(DATA_DIR, "text/en/classes", `${cls}.md`));
  const name = text.attributes.name ?? titleCase(cls);
  const img = icon(cls);
  const clsFolder = folder(cls, subOnly ? `${name} Subclasses` : name, null, index * 100000);
  const featFolder = subOnly ? null : folder(`${cls}.features`, "Class Features", clsFolder, 1);
  const subFolder = folder(`${cls}.subclass-features`, "Subclass Features", clsFolder, 2);

  // Features
  const featureDoc = (f, folderId, owner) => {
    const _id = id(`feature.${f.slug}`);
    docs.push({
      _id, name: f.attributes.name ?? titleCase(f.slug), type: "feat", img, folder: folderId,
      system: {
        description: { value: html(f.body), chat: "" },
        identifier: f.slug,
        type: { value: "class", subtype: "" },
        requirements: `${owner} ${f.attributes.level}`,
        source: { custom: "Mass Effect 5e (n7.world)", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2014", revision: 1 }
      },
      effects: [], flags: { [MODULE_ID]: { level: f.attributes.level } },
      _stats: stats(), sort: f.attributes.level * 1000, ownership: { default: 0 }, _key: `!items!${_id}`
    });
    return { level: f.attributes.level, uuid: `${PACK}.${_id}` };
  };
  const grants = list => {
    const byLevel = {};
    for ( const g of list ) (byLevel[g.level] ??= []).push(g.uuid);
    return Object.entries(byLevel).map(([lvl, uuids]) => itemGrant(Number(lvl), uuids));
  };

  if ( !subOnly ) {
  const baseGrants = features.filter(f => (f.attributes.klass === cls) && !f.attributes.subclass)
    .map(f => featureDoc(f, featFolder, name));

  // Advancement
  const advancement = [];
  advancement.push([id(`hp.${cls}`), { _id: id(`hp.${cls}`), type: "HitPoints", configuration: {}, value: {}, flags: {}, name: "", hint: "" }]);
  advancement.push(...grants(baseGrants));
  const classPowers = powerAdvancement(cls, features.filter(f => (f.attributes.klass === cls) && !f.attributes.subclass));
  recordPowercasting(cls, features.filter(f => (f.attributes.klass === cls) && !f.attributes.subclass));
  advancement.push(...classPowers.advancement);
  const profs = data.profs ?? {};
  advancement.push(trait(`${cls}.saves`, "Saving Throw Proficiencies",
    { grants: (profs["saving-throw"]?.has ?? []).map(a => `saves:${a}`) }));
  if ( profs.skill?.choices ) advancement.push(trait(`${cls}.skills`, "Skill Proficiencies", {
    choices: [{ count: profs.skill.choices.count, pool: profs.skill.choices.items.map(s => `skills:${SKILLS[s] ?? s}`) }]
  }));
  if ( profs.armor?.has?.length ) advancement.push(trait(`${cls}.armor`, "Armor Proficiencies",
    { grants: profs.armor.has.map(a => `armor:${ARMOR[a] ?? a}`) }));
  const wGrants = (profs.weapon?.has ?? []).map(w => `weapon:${WEAPONS[w] ?? w}`);
  const wChoices = profs.weapon?.choices
    ? [{ count: profs.weapon.choices.count, pool: profs.weapon.choices.items.map(w => `weapon:${WEAPONS[w] ?? w}`) }] : [];
  if ( wGrants.length || wChoices.length ) advancement.push(trait(`${cls}.weapons`, "Weapon Proficiencies",
    { grants: wGrants, choices: wChoices }));
  for ( const lvl of data.progression?.abi ?? [] ) {
    const _id = id(`asi.${cls}.${lvl}`);
    advancement.push([_id, {
      _id, type: "AbilityScoreImprovement", level: lvl, name: "", hint: "",
      configuration: { points: 2, fixed: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 }, cap: 2, locked: [] },
      value: { type: "asi" }, flags: {}
    }]);
  }
  const subLevel = data.progression?.subclass?.[0];
  if ( subLevel ) {
    const _id = id(`subclass.${cls}`);
    advancement.push([_id, { _id, type: "Subclass", level: subLevel, configuration: {}, value: { document: null, uuid: null }, flags: {}, name: "", hint: "" }]);
  }
  const columns = (data.progression?.columns ?? []).filter(c => Array.isArray(c.values) && !Array.isArray(c.values[0]));
  for ( const col of columns ) advancement.push(scaleValue(cls, col.label, col.values));

  // Description with a progression table
  const tableCols = columns.map(c => c.label);
  const featuresAt = lvl => baseGrants.filter(g => g.level === lvl)
    .map(g => docs.find(d => `${PACK}.${d._id}` === g.uuid)?.name).join(", ")
    + (data.progression?.subclass?.includes(lvl) ? `${baseGrants.some(g => g.level === lvl) ? ", " : ""}Subclass feature` : "")
    + (data.progression?.abi?.includes(lvl) ? ", Ability Score Improvement" : "");
  const rows = Array.from({ length: 20 }, (_, i) => `<tr><td>${ordinal(i + 1)}</td><td>+${Math.ceil((i + 1) / 4) + 1}</td><td>${featuresAt(i + 1).replace(/^, /, "") || "—"}</td>${
    columns.map(c => `<td>${c.values[i]}</td>`).join("")}</tr>`).join("");
  const table = `<table><thead><tr><th>Level</th><th>Prof.</th><th>Features</th>${
    tableCols.map(c => `<th>${COLUMN_LABELS[c] ?? titleCase(c)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>`;
  const profList = ["armor", "weapon", "tool", "skill", "saving-throw"].filter(k => text.attributes.profs?.[k]?.text)
    .map(k => `<li><strong>${titleCase(k)}:</strong> ${text.attributes.profs[k].text}</li>`).join("");
  const equipment = (text.attributes.startingEquipment ?? []).map(e => `<li>${e.text}</li>`).join("");

  const classId = id(`class.${cls}`);
  docs.push({
    _id: classId, name, type: "class", img, folder: clsFolder,
    system: {
      description: {
        value: `${text.attributes.author ? `<p><em>Homebrew by ${text.attributes.author}</em></p>` : ""}${html(text.body)}<h3>Hit Points</h3><p><strong>Hit Dice:</strong> 1d${data.hitDie} per ${name} level</p>`
          + `<h3>Proficiencies</h3><ul>${profList}</ul>`
          + (equipment ? `<h3>Starting Equipment</h3><ul>${equipment}</ul>` : "")
          + `<h3>The ${name}</h3>${table}`,
        chat: ""
      },
      identifier: cls,
      levels: 1,
      hd: { denomination: `d${data.hitDie}`, spent: 0, additional: "" },
      primaryAbility: { value: data.primaryAbility ?? [], all: false },
      spellcasting: { progression: PROGRESSION_FOR[POWERCASTING[cls]?.kind] ?? "none", ability: [classPowers.mod].flat()[0] ?? "",
        preparation: { formula: classPowers.prepFormula } },
      advancement: Object.fromEntries(advancement),
      source: { custom: "Mass Effect 5e (n7.world)", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2014", revision: 1 },
      properties: [], startingEquipment: startingEquipment(cls), wealth: ""
    },
    effects: [], flags: {}, _stats: stats(), sort: index * 100000, ownership: { default: 0 }, _key: `!items!${classId}`
  });

  }

  // Subclasses
  for ( const sub of SUBCLASSES ) {
    const subData = read(path.join(DATA_DIR, "data/subclasses", `${sub}.md`)).attributes;
    if ( subData.klass !== cls ) continue;
    const subText = read(path.join(DATA_DIR, "text/en/subclasses", `${sub}.md`));
    const subName = subText.attributes.name ?? titleCase(sub);
    const by = subText.attributes.author ? `<p><em>Homebrew by ${subText.attributes.author}</em></p>` : "";
    const subGrants = features.filter(f => f.attributes.subclass === sub).map(f => featureDoc(f, subFolder, subName));
    const subPowers = powerAdvancement(sub, features.filter(f => f.attributes.subclass === sub));
    recordPowercasting(sub, features.filter(f => f.attributes.subclass === sub));
    const _id = id(`subclass-item.${sub}`);
    docs.push({
      _id, name: subName, type: "subclass", img, folder: clsFolder,
      system: {
        description: { value: by + html(subText.body), chat: "" },
        identifier: sub, classIdentifier: cls,
        advancement: Object.fromEntries([...grants(subGrants), ...subPowers.advancement]),
        spellcasting: { progression: PROGRESSION_FOR[POWERCASTING[sub]?.kind] ?? "none", ability: [subPowers.mod].flat()[0] ?? "" },
        source: { custom: "Mass Effect 5e (n7.world)", book: "ME5e", page: "", license: "OGL 1.0a", rules: "2014", revision: 1 }
      },
      effects: [], flags: {}, _stats: stats(), sort: 50000, ownership: { default: 0 }, _key: `!items!${_id}`
    });
  }
});

const SRC = path.join(ROOT, `packs/_source/${PACKNAME}`);
fs.rmSync(SRC, { recursive: true, force: true });
fs.mkdirSync(SRC, { recursive: true });
for ( const doc of [...folders, ...docs] ) {
  const slug = `${doc.type ?? "folder"}-${doc.name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  fs.writeFileSync(path.join(SRC, `${slug}-${doc._id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
}
const out = path.join(ROOT, "packs", PACKNAME.startsWith("homebrew-") ? "homebrew" : "official", PACKNAME.replace(/^homebrew-/, "") + "-0.18");
fs.rmSync(out, { recursive: true, force: true });
await compilePack(SRC, out, { log: false });
console.log(`${PACKNAME}: ${docs.filter(d => d.type === "class").length} classes, ${docs.filter(d => d.type === "subclass").length} subclasses, `
  + `${docs.filter(d => d.type === "feat").length} features, ${folders.length} folders.`);
}

await build("classes", OFFICIAL_CLASSES, OFFICIAL_SUBCLASSES);
const officialWithHomebrewSubs = OFFICIAL_CLASSES.filter(c => HOMEBREW_SUBCLASSES.some(s =>
  read(path.join(DATA_DIR, "data/subclasses", `${s}.md`)).attributes.klass === c));
await build("homebrew-classes", HOMEBREW_CLASSES, HOMEBREW_SUBCLASSES, officialWithHomebrewSubs);

fs.writeFileSync(path.join(ROOT, "scripts/powercasting-data.mjs"), `/* Generated by tools/build-classes.mjs from the ME5e data. Do not edit by hand. */
export const POWERCASTING = ${JSON.stringify(POWERCASTING, null, 2)};
`);
console.log("powercasting:", Object.entries(POWERCASTING).map(([k, v]) => `${k}=${v.kind}`).join(", "));
