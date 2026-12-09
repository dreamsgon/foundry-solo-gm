/**
 * Build the homebrew species packs: playable species items with their traits and gear ("homebrew-species", Item) and
 * their codex entries ("homebrew-codex", JournalEntry). Currently: the Amalgamates (Zxlth'rk).
 * Everything here is homebrew written for this module from the table's own setting notes.
 * Usage: node tools/build-homebrew-species.mjs <data repo (unused)> [node_modules dir]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const [, , , MODULES_DIR] = process.argv;
const require = createRequire(path.join(MODULES_DIR ?? process.cwd(), "noop.js"));
const { compilePack } = await import(require.resolve("@foundryvtt/foundryvtt-cli"));

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODULE_ID = "me5e-dnd5e";
const VERSION_SUFFIX = "-0.20";
const ITEM_PACK = "homebrew-species";
const JOURNAL_PACK = "homebrew-codex";

const id = key => crypto.createHash("sha1").update(`${MODULE_ID}.${key}`).digest("base64")
  .replace(/[^a-zA-Z0-9]/g, "").slice(0, 16).padEnd(16, "0");
const stats = () => ({
  coreVersion: "14.371", systemId: "dnd5e", systemVersion: "6.1.2",
  createdTime: 1797000000000, modifiedTime: 1797000000000, lastModifiedBy: "me5ebuilder00000"
});
const SOURCE = { custom: "Homebrew species (headcanon)", book: "Homebrew", page: "", license: "", rules: "2014", revision: 1 };
const uuid = (pack, _id) => `Compendium.${MODULE_ID}.${pack}.Item.${_id}`;
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const HB = "<p><em>Headcanon/homebrew: not part of the official Mass Effect 5e rules.</em></p>";

const folder = (pack, name, sort, type, description = "") => {
  const _id = id(`${pack}.folder.${name}`);
  return { _id, name, type, folder: null, sorting: "a", sort, color: null, description, flags: {}, _stats: stats(),
    _key: `!folders!${_id}` };
};

/* ------------------------------------------------------------------ */
/*  Traits                                                             */
/* ------------------------------------------------------------------ */

function trait(key, name, html, { requirements = "Amalgamate", advancement = {}, activities = {}, effects = [], uses,
  folderId } = {}) {
  const _id = id(`${ITEM_PACK}.trait.${key}`);
  return {
    _id, name, type: "feat", img: "systems/dnd5e/icons/svg/items/feature.svg", folder: folderId,
    system: {
      description: { value: html, chat: "" }, identifier: slug(name), source: SOURCE, advancement, activities,
      uses: uses ?? { max: "", spent: 0, recovery: [] }, type: { value: "race", subtype: "" }, requirements,
      properties: [], crewed: false, enchant: {}, prerequisites: { level: null, repeatable: false }
    },
    effects, flags: { [MODULE_ID]: { homebrew: true } }, _stats: stats(), sort: 0, ownership: { default: 0 },
    _key: `!items!${_id}`
  };
}

const profAdvancement = (key, grants) => ({
  [id(`${key}.adv.prof`)]: {
    _id: id(`${key}.adv.prof`), type: "Trait", name: "Proficiencies", hint: "", level: 0,
    configuration: { mode: "default", allowReplacements: false, grants, choices: [] }, value: { chosen: [] }, flags: {}
  }
});

function utilityActivity(key, { activation = "reaction", condition = "", effects = [], consume = true } = {}) {
  const _id = id(`${key}.activity`);
  return {
    [_id]: {
      _id, type: "utility", name: "", img: "", sort: 0,
      activation: { type: activation, value: 1, override: false, condition },
      consumption: { targets: consume ? [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }] : [],
        scaling: { allowed: false, max: "" }, spellSlot: true },
      description: { chatFlavor: "" },
      duration: { units: "inst", concentration: false, override: false },
      effects: effects.map(e => ({ _id: e })), range: { units: "self", override: false },
      target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
      uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } },
      roll: { formula: "", name: "", prompt: false, visible: false }
    }
  };
}

/* ------------------------------------------------------------------ */
/*  Amalgamates                                                        */
/* ------------------------------------------------------------------ */

const items = [];
const itemFolders = [];
const fAmal = folder(ITEM_PACK, "Amalgamates (Zxlth'rk)", 100, "Item",
  "<p>A playable homebrew species: the Amalgamates, a people whose minds can join into a shared consciousness.</p>");
const fAmalTraits = folder(ITEM_PACK, "Amalgamate Traits", 200, "Item");
itemFolders.push(fAmal, fAmalTraits);

const T = {};
T.sight = trait("amal.panoramic-sight", "Panoramic Sight",
  "<p>Your eyes sit around your head and move independently, giving you nearly all-around vision. You have proficiency"
  + " in the Perception skill. Creatures can't gain advantage on attack rolls against you from flanking, and you have"
  + " advantage on Wisdom (Perception) checks made to notice a creature approaching from behind you.</p>",
  { advancement: profAdvancement("amal.panoramic-sight", ["skills:prc"]), folderId: fAmalTraits._id });

const plateEffect = id("amal.chitin-plating.effect");
T.plating = trait("amal.chitin-plating", "Chitin Plating",
  "<p>You can secrete temporary plates of chitin over your skin in an instant. When a creature you can see hits you with"
  + " an attack, you can use your reaction to gain a +2 bonus to AC against that attack and every other attack until"
  + " the start of your next turn, possibly turning the hit into a miss.</p>"
  + "<p>You can use this trait a number of times equal to your proficiency bonus, and regain all uses when you finish a"
  + " long rest.</p>",
  {
    folderId: fAmalTraits._id,
    uses: { max: "@prof", spent: 0, recovery: [{ period: "lr", type: "recoverAll", formula: "" }] },
    activities: utilityActivity("amal.chitin-plating", { condition: "When a creature you can see hits you with an attack",
      effects: [plateEffect] }),
    effects: [{
      _id: plateEffect, name: "Chitin Plating", img: "icons/svg/shield.svg", type: "base",
      system: { changes: [{ key: "system.attributes.ac.bonus", type: "add", value: "2", priority: null }] },
      disabled: false, transfer: false, duration: { value: 1, units: "rounds", expiry: "turnStart" },
      description: "<p>+2 AC until the start of your next turn.</p>", origin: null, statuses: [], flags: {}, tint: "#ffffff",
      sort: 0, _stats: stats(), _key: `!items.effects!${id(`${ITEM_PACK}.trait.amal.chitin-plating`)}.${plateEffect}`
    }]
  });

T.skin = trait("amal.adaptive-skin", "Adaptive Skin",
  "<p>You can change the texture and tone of your skin to blend in with your surroundings. You have proficiency in the"
  + " Stealth skill, and you can try to hide when you are only lightly obscured, as long as you are wearing light armor"
  + " or no armor.</p>",
  { advancement: profAdvancement("amal.adaptive-skin", ["skills:ste"]), folderId: fAmalTraits._id });

T.resonance = trait("amal.resonance", "Resonance",
  "<p>Your mind can join with other Amalgamates into a shared consciousness. While you are within 120 feet of another"
  + " willing Amalgamate, the two of you can share thoughts, images and sensations without speaking.</p>"
  + "<p><strong>Confluence.</strong> As a bonus action, you can link with up to five willing Amalgamates within 30 feet"
  + " for 1 minute. While linked, none of you can be surprised unless all of you are, and when one of you takes the Help"
  + " action, the creature it helps can be up to 30 feet away from it.</p>"
  + "<p><strong>Singular.</strong> When you are apart from your kind you act as an individual with your own"
  + " memories and judgment. Being cut off from other minds doesn't harm you.</p>",
  { folderId: fAmalTraits._id });

T.voice = trait("amal.many-voices", "Many Voices",
  "<p>You have several mouths and can use more than one at once: speaking while eating, or holding two notes at the same"
  + " time. You have advantage on Charisma (Performance) checks that involve singing. Your speech reaches other species"
  + " as layered harmonies, clicks and trills, so a translator works best when you slow down for it.</p>",
  { folderId: fAmalTraits._id });

T.glow = trait("amal.bioluminescence", "Bioluminescence",
  "<p>Glowing veins run under your skin. As a bonus action, you can make yourself shed dim light in a 10-foot radius, or"
  + " stop doing so. You can also flash simple messages in light to any creature that can see you and knows your"
  + " light-speech, which is silent and can carry as far as the creature can see you.</p>",
  { folderId: fAmalTraits._id });

T.frame = trait("amal.synthmorph-frame", "Synthmorph Frame",
  "<p>Your body has been grown heavy with chitin and bio-alloy. You count as one size larger when determining your"
  + " carrying capacity and the weight you can push, drag or lift. While you are wearing light armor or no armor, you"
  + " gain a +1 bonus to AC.</p>",
  {
    requirements: "Amalgamate (Synthmorph)", folderId: fAmalTraits._id,
    effects: [{
      _id: id("amal.synthmorph-frame.effect"), name: "Synthmorph Frame", img: "icons/svg/upgrade.svg", type: "base",
      system: { changes: [{ key: "flags.dnd5e.powerfulBuild", type: "override", value: "true", priority: null }] },
      disabled: false, transfer: true, duration: { value: null, units: "seconds" }, description: "", origin: null,
      statuses: [], flags: {}, tint: "#ffffff", sort: 0, _stats: stats(),
      _key: `!items.effects!${id(`${ITEM_PACK}.trait.amal.synthmorph-frame`)}.${id("amal.synthmorph-frame.effect")}`
    }]
  });
items.push(...Object.values(T));

const LORE_SHORT = "<p><em>Amalgamates, or Zxlth'rk in their own light-speech, are a cultivated-biotech people from the"
  + " Murmuring nebula in the Attican Traverse whose minds can join into one shared consciousness: the Confluence.</em></p>";

function species(key, name, { asi, traits, size = "med", walk = 30, extra = "", subtype = "Amalgamate" }) {
  const _id = id(`${ITEM_PACK}.species.${key}`);
  const adv = (k, data) => ({ [id(`${key}.adv.${k}`)]: { _id: id(`${key}.adv.${k}`), hint: "", value: {}, flags: {}, ...data } });
  return {
    _id, name, type: "race", img: "systems/dnd5e/icons/svg/items/race.svg", folder: fAmal._id,
    system: {
      description: { value: LORE_SHORT + extra + HB, chat: "" }, identifier: slug(name), source: SOURCE,
      advancement: {
        ...adv("asi", { type: "AbilityScoreImprovement", name: "Ability Score Increase", level: 0,
          configuration: { cap: 2, fixed: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0, ...asi }, locked: [], points: 0 } }),
        ...adv("size", { type: "Size", name: "Size", level: 1,
          hint: "Amalgamates vary a great deal in shape, but most stand about as tall as a human. Your size is Medium.",
          configuration: { sizes: [size] } }),
        ...adv("traits", { type: "ItemGrant", name: "Traits", level: 0,
          configuration: { items: traits.map(t => ({ uuid: uuid(ITEM_PACK, t._id), optional: false })), optional: false, spell: null } })
      },
      movement: { speeds: { walk }, units: "ft", hover: false, ignoredDifficultTerrain: [] },
      senses: { ranges: {}, units: "ft", special: "" },
      type: { value: "humanoid", subtype, custom: "" }
    },
    effects: [], flags: { [MODULE_ID]: { group: "homebrew", galaxy: "milky_way", homebrew: true } },
    _stats: stats(), sort: 0, ownership: { default: 0 }, _key: `!items!${_id}`
  };
}

items.push(species("amalgamate", "Amalgamate (Zxlth'rk)", {
  asi: { wis: 2, con: 1 },
  traits: [T.sight, T.plating, T.skin, T.resonance, T.voice, T.glow],
  extra: "<p>Their bodies vary widely: some walk on two legs and some on three, some have two eyes and some seven, and"
    + " most have several sharp-toothed mouths, a few of them hidden beneath limb plating. Common to nearly all are an"
    + " elongated, chitin-covered head, mottled gray skin, glowing veins, and eyes that move independently. Many carry"
    + " small devices tucked into openings in their carapace.</p>"
    + "<p><strong>Languages.</strong> You can speak, read and write Galactic Common (through a translator if you"
    + " like) and Zxlth'rk light-speech.</p>"
    + "<p><strong>Biotics.</strong> Biotic Amalgamates are very rare. If you play one, talk with your GM about how the"
    + " Confluence treats a member who might need training elsewhere.</p>"
}));
items.push(species("synthmorph", "Amalgamate (Synthmorph)", {
  asi: { str: 2, con: 1 },
  traits: [T.sight, T.plating, T.resonance, T.voice, T.frame],
  extra: "<p>A synthmorph is an Amalgamate with an especially large or imposing body, often grown and reinforced with"
    + " chitin and bio-alloy for heavy work or defense. Synthmorphs keep the Resonance of their kind but trade the"
    + " flexible, camouflaging skin of other Amalgamates for a hardened frame.</p>"
    + "<p><strong>Languages.</strong> You can speak, read and write Galactic Common (through a translator if you"
    + " like) and Zxlth'rk light-speech.</p>"
}));

// K'thara Pod
{
  const _id = id(`${ITEM_PACK}.item.kthara-pod`);
  const aId = id(`${ITEM_PACK}.item.kthara-pod.activity`);
  items.push({
    _id, name: "K'thara Pod", type: "consumable", img: "systems/dnd5e/icons/svg/items/consumable.svg", folder: fAmal._id,
    system: {
      description: { value: "<p>A fist-sized fungal growth cultivated in geometric fields on the Amalgamate homeworld. To"
        + " Amalgamates it is both a meal and a sacrament: molds inside the pod bring their nervous systems into harmony, and"
        + " a shared pod lets thoughts touch across distance. The taste is earthy and intensely savory.</p>"
        + "<p><strong>Amalgamates.</strong> Eating a pod counts as a day's food. For the next hour, the range of your"
        + " Resonance becomes 1 mile, and Amalgamates who ate from the same pod can share senses with you as an action.</p>"
        + "<p><strong>Other species.</strong> Eating a pod counts as a day's food, but the sensory flood can be a lot. Make a"
        + " DC 12 Constitution saving throw. On a failure you are poisoned for 1 hour: phantom tastes, a confused hunger,"
        + " and a strange buzz at the edge of your senses.</p>" + HB, chat: "" },
      identifier: "kthara-pod", source: SOURCE, quantity: 1, weight: { value: 0.5, units: "lb" },
      price: { value: 50, denomination: "cr" }, rarity: "uncommon", identified: true, equipped: false, attunement: "",
      type: { value: "food", subtype: "" }, properties: [], magicalBonus: null,
      uses: { max: "1", spent: 0, recovery: [], autoDestroy: true },
      activities: {
        [aId]: {
          _id: aId, type: "save", name: "Eat", img: "", sort: 0,
          activation: { type: "action", value: 1, override: false, condition: "" },
          consumption: { targets: [{ type: "itemUses", target: "", value: "1", scaling: { mode: "", formula: "" } }],
            scaling: { allowed: false, max: "" }, spellSlot: true },
          description: { chatFlavor: "Non-Amalgamates make the save; Amalgamates skip it." },
          duration: { units: "inst", concentration: false, override: false }, effects: [],
          range: { units: "self", override: false },
          target: { prompt: false, template: { contiguous: false, units: "ft" }, affects: { type: "self", choice: false }, override: false },
          uses: { spent: 0, recovery: [], max: "" }, visibility: { level: { min: null, max: null } },
          damage: { onSave: "none", parts: [] },
          save: { ability: ["con"], dc: { calculation: "", formula: "12" } }
        }
      }
    },
    effects: [], flags: { [MODULE_ID]: { homebrew: true } }, _stats: stats(), sort: 0, ownership: { default: 0 },
    _key: `!items!${_id}`
  });
}

/* ------------------------------------------------------------------ */
/*  Codex                                                              */
/* ------------------------------------------------------------------ */

const journals = [];
const journalFolders = [folder(JOURNAL_PACK, "Homebrew Species", 100, "JournalEntry")];

function journal(key, name, pages) {
  const _id = id(`${JOURNAL_PACK}.${key}`);
  return {
    _id, name, folder: journalFolders[0]._id, sort: 0, flags: { [MODULE_ID]: { homebrew: true } }, ownership: { default: 0 },
    categories: [], _stats: stats(), _key: `!journal!${_id}`,
    pages: pages.map(([title, html], i) => {
      const pid = id(`${JOURNAL_PACK}.${key}.page.${i}`);
      return {
        _id: pid, name: title, type: "text", title: { show: true, level: 1 }, image: {},
        video: { controls: true, volume: 0.5 }, src: null, system: {},
        text: { content: html, format: 1, markdown: "" }, sort: (i + 1) * 100000, ownership: { default: -1 },
        flags: {}, _stats: stats(), category: null, _key: `!journal.pages!${_id}.${pid}`
      };
    })
  };
}

const speciesLink = name => {
  const it = items.find(i => i.name === name);
  return `@UUID[${uuid(ITEM_PACK, it._id)}]{${name}}`;
};

journals.push(journal("amalgamates", "Amalgamates (Zxlth'rk)", [
  ["Overview", "<p><em>Codex entry. Headcanon/homebrew species for this table.</em></p>"
    + "<p>The Amalgamates call themselves Zxlth'rk, a name that is really a pattern of light and sound. They are a"
    + " people whose minds can join through resonance into a single shared consciousness, and whose ships, cities and"
    + " tools are grown rather than built. Most of the galaxy knows them only as strange, polite visitors who flash"
    + " light at each other and ask a great many questions.</p>"
    + `<p>Play them with ${speciesLink("Amalgamate (Zxlth'rk)")} or ${speciesLink("Amalgamate (Synthmorph)")}.</p>`],
  ["Biology", "<p>No two Amalgamates look quite alike. Most are loosely humanoid, with elongated heads sheathed in"
    + " chitin, mottled gray skin, and eyes that track on their own, giving them nearly panoramic sight. Some walk on"
    + " two legs, some on three; some have two eyes, some as many as seven. Nearly all have several mouths lined with"
    + " sharp teeth, scattered across the head, torso or limbs, and they think nothing of eating with one while talking"
    + " with another.</p>"
    + "<p>Bioluminescent veins under the skin help shed heat and double as a signaling system. The skin itself can"
    + " change texture to blend in or harden, and an Amalgamate under threat can secrete temporary plates of chitin."
    + " Many have retractable sensory pads, and openings in the carapace where they keep small tools and devices.</p>"
    + "<p><strong>Synthmorphs.</strong> An Amalgamate with an especially large or imposing body is called a"
    + " synthmorph. Some are born that way and some are grown into it, reinforced with chitin and bio-alloy for heavy"
    + " cultivation work or defense.</p>"],
  ["The Confluence", "<p>The word <em>confluence</em> means two things. <strong>The</strong> Confluence is the whole:"
    + " every Amalgamate society joined through resonance. <strong>A</strong> confluence is a small linked group,"
    + " such as a work crew or a ship's company, sharing intention so that work proceeds without spoken orders or"
    + " any visible chain of command.</p>"
    + "<p>Outsiders often describe them as a true hive mind with no individuals. That is only half right. An"
    + " Amalgamate apart from the others acts as a singular person, with its own curiosity, attachments and habits,"
    + " while still remembering the whole and belonging to it. Young Amalgamates go through an initial integration"
    + " into the Confluence. Exactly how the Confluence decides things, and how it is governed, remains unclear to"
    + " outsiders.</p>"],
  ["Communication", "<p>Among themselves, Amalgamates speak in complex pulses of bioluminescence and in direct"
    + " neural resonance. With other species they speak aloud through several mouths at once, in layered harmonies,"
    + " clicks and trills that translators flatten into ordinary speech.</p>"
    + "<p>Their perception does not map neatly onto humanoid language. An Amalgamate may recognize a person by scent"
    + " and habit rather than by face, describe a building by how it feels, or call a comm network a \"quiet net\"."
    + " What sounds cryptic is usually sincere: the oddness comes from translation and from a different way of"
    + " sensing the world.</p>"
    + "<p>Deep resonance contact with a non-Amalgamate mind is possible but rare and taxing. It seems to work best with"
    + " minds that think in mathematics, and it can carry memories, multiple viewpoints and even tastes. It is not"
    + " safe for long.</p>"
    + "<h2>Words of Note</h2><ul>"
    + "<li><strong>Khy'trix'al</strong>, \"Mender of Paths\": a healer and bio-engineer role.</li>"
    + "<li><strong>Remembrance Archives</strong>: living repositories that hold knowledge and preserved minds across"
    + " generations.</li>"
    + "<li><strong>Connection songs</strong>: their term for harmonic relationships within the relay network.</li>"
    + "<li><strong>Song-makers</strong>: their term for beings whose minds touch relay space.</li></ul>"],
  ["Homeworld", "<p>The Amalgamates come from <strong>the Murmuring</strong>, a nebula in the Attican Traverse that"
    + " spacers say hides Prothean ruins. Their homeworld, <strong>Nx'thar-3</strong>, lies within it.</p>"
    + "<ul><li>The upper atmosphere is partly ionized, so auroras wash across the sky most nights.</li>"
    + "<li>Cities of bio-crystal grow up from the ground like coral reefs.</li>"
    + "<li>Geometric fields cultivate K'thara pods and other fungal crops.</li>"
    + "<li>Three moons hang overhead. One shows electromagnetic interference and the scars of an ancient war.</li>"
    + "<li>The Murmuring itself fills the sky.</li>"
    + "<li>Memorials across the world remember the <strong>Thalaxian Incursions</strong>.</li></ul>"
    + "<p>Elsewhere in the system, shielded asteroid facilities provide stable chambers where ship components are"
    + " grown.</p>"],
  ["Technology", "<p>Amalgamate technology is cultivated. It mixes living tissue with crystal and inorganic"
    + " structures, and much of it seems to think in a distributed way through bio-crystalline substrates.</p>"
    + "<ul><li>Living ships with glowing veins and crystalline optical sensors.</li>"
    + "<li>Grown ship parts, grown cities, and bio-alloys that reinforce both bodies and machines.</li>"
    + "<li>Walls that carry messages as patterns through crystal matrices.</li>"
    + "<li>Quantum resonance chambers in their FTL systems.</li>"
    + "<li>Navigation devices that join physically with an Amalgamate's body.</li></ul>"
    + "<p>They claim FTL travel and communication that don't depend on the mass relays, and speak of civilizations"
    + " living in the spaces between relay networks. How far those claims reach has not been tested.</p>"
    + "<p>For grown vehicles, see the Amalgamate Seedship and Pollen Skiff in the Vehicles compendium, and the"
    + " Amalgamate weapons in Signature Weapons (Headcanon).</p>"],
  ["Food and Communion", "<p><strong>K'thara pods</strong> are fungal growths with both practical and sacred weight."
    + " Molds inside them bring Amalgamate neural structures into harmony, so a shared pod lets thoughts touch across"
    + ` distance. Other species find them earthy and intensely savory, and sometimes overwhelming. See ${speciesLink("K'thara Pod")}.</p>`
    + "<p>Amalgamates tend many other growths, and some give living plants as gifts. A well-kept one, they say, will"
    + " sing when it is content.</p>"],
  ["History and Mysteries", "<p><strong>The Thalaxian Incursions.</strong> Ancient wars that shaped Amalgamate"
    + " biotechnology and their organic defenses. Who the Thalaxians were, why they came, and when, are all"
    + " unknown.</p>"
    + "<p><strong>The apex civilization.</strong> The Amalgamates say they first learned from the technology of an"
    + " older, greater civilization they call only an apex civilization. They have never said it was the"
    + " Protheans.</p>"
    + "<h2>Open Questions for the GM</h2><ul>"
    + "<li>How many Amalgamates are there, and how many worlds do they hold?</li>"
    + "<li>How is the Confluence governed, if at all?</li>"
    + "<li>What do they really want from the wider galaxy?</li>"
    + "<li>Who was the apex civilization, and what did it leave behind?</li></ul>"
    + "<p>They come across as cooperative, curious and careful not to cause harm, but nothing guarantees that every"
    + " Amalgamate is benevolent or fully truthful. Treat these as open hooks for your own table.</p>"]
]));

/* ------------------------------------------------------------------ */
/*  Write                                                              */
/* ------------------------------------------------------------------ */

async function writePack(pack, docs, kind) {
  const src = path.join(ROOT, "packs/_source", pack);
  const out = path.join(ROOT, "packs/homebrew", `${pack}${VERSION_SUFFIX}`);
  fs.rmSync(src, { recursive: true, force: true });
  fs.mkdirSync(src, { recursive: true });
  for ( const d of docs ) {
    const prefix = d._key.startsWith("!folders") ? "folder" : (d.type ?? kind);
    fs.writeFileSync(path.join(src, `${prefix}-${slug(d.name)}-${d._id}.json`), `${JSON.stringify(d, null, 2)}\n`);
  }
  fs.rmSync(out, { recursive: true, force: true });
  await compilePack(src, out, { log: false });
  return docs.length;
}

console.log("homebrew-species:", await writePack(ITEM_PACK, [...itemFolders, ...items], "item"));
console.log("homebrew-codex:", await writePack(JOURNAL_PACK, [...journalFolders, ...journals], "journal"));
