# Delvebound (UESTRPG) for dnd5e (personal use)

A Foundry VTT module that layers the [UESTRPG / Delvebound](https://uestrpg.com/) rules, a 5e conversion set in
Tamriel, on top of the official `dnd5e` system. It keeps dnd5e's rules engine and gives characters a Tamriel-themed
sheet.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer.

## Why a dnd5e module and not a separate system

UESTRPG's Basic Rules describe themselves as a conversion that keeps most of D&D 5e: d20 checks, proficiency,
saving throws, hit dice, classes with 5e-style tables. What changes is vocabulary and a few systems (attribute
names, magicka instead of spell slots, birthsigns). That is exactly what a module on top of dnd5e can do, and it
keeps every 5e feature (advancement, activities, effects, rolls) working.

## Character sheet (v0.8)

| Area | What changes |
| --- | --- |
| Attributes | Strength, **Agility**, **Endurance**, Intelligence, **Willpower**, **Personality** (STR AGI END INT WIL PER). Underneath they are still dnd5e's str/dex/con/int/wis/cha, so all 5e content works. |
| Ancestry | dnd5e's "Species" is called **Ancestry** everywhere. |
| Magicka | A **Magicka** bar under Hit Points. Max is worked out from your class levels (see below), plus a bonus, or set by hand. Casting a leveled spell spends magicka instead of a slot, the cast dialog shows each level's cost, and a long rest restores it. Spell sections show their magicka cost instead of slot pips. |
| Birthsign | A constellation plaque in the stats card, under initiative and speed. Click it to open the birthsign feature. Pick one of the 13 signs in edit mode, or add a feature item with the new **Birthsign** feature type (its subtype picks the sign) to carry the sign's mechanics. |
| Header | Ancestry, background and birthsign under the class line. |
| Favorites | Favorites have their own **Favorites** tab (bookmark icon) instead of sitting in the sidebar, sorted into Weapons, Spells (by level), Features, Gear, Skills & Tools, Spell Slots and Effects, alphabetical within each. Drag items, skills or tools onto it as usual. |
| Sheet | **Delvebound Character Sheet**, the default for characters. Seven themes in Configure Settings → "Sheet theme" (each player picks their own, and a character can have its own style: see Character styles): **Imperial** (parchment, leather and gold under a night sky), **Daedric** (black and ember), **Dwemer** (brass and verdigris), and four styled after the games' menus: **Daggerfall** (bevelled steel-blue panels, yellow text), **Morrowind** (black glass, thin bronze frames), **Oblivion** (parchment and brown ink) and **Skyrim** (smoke black, silver rules, tapered bars). Health is red, magicka blue, hit dice gold. |
| Character styles | Each character can have its own look. Its owner (or the GM) picks **Sheet style** from the sheet window's menu (⋮) and chooses a theme, fonts, painted textures on or off, an accent colour, a trim colour and a header picture. Everyone who opens that sheet sees it, and the character's item and spell sheets match it. Anything left on its default follows each viewer's own settings. A viewer can untick Configure Settings → "Show characters in their own style" to see every sheet in their own theme. |
| Item sheets | Item, spell and activity sheets wear the same theme and fonts (Configure Settings → "Theme item and spell sheets"). NPC sheets keep dnd5e's look. |
| Art | Each theme's emblem hangs faintly in the header sky. Saving throws carry an attribute mark, Hit Points and Magicka a vitals mark, and spells a mark for their Tamrielic school (abjuration and transmutation → Alteration, conjuration and necromancy → Conjuration, evocation → Destruction, illusion and enchantment → Illusion, divination → Mysticism, any healing spell → Restoration). The bundled icons are from game-icons.net. The optional [Delvebound art](../delvebound-art/) pack (`delvebound-art`) swaps in original painted art; without it, or for any slot it doesn't fill yet, the bundled icons are used and birthsigns show their constellations. |
| Textures | Each theme has three painted textures made with the OpenAI image API: a sky picture behind the sheet header, and page and panel textures that add grain, stains and veins to windows, the sidebar card and the sidebar. They start off: turn them on with Configure Settings → "Painted textures". |
| Interface, dialogs and chat | The separate **Delvebound UI** module (the [`delvebound-ui`](../delvebound-ui/) folder) themes Foundry's whole interface, the cast, roll and rest dialogs and the chat cards. It follows this module's theme and fonts when both are on. |
| Fonts | Each theme has its own Google Fonts, bundled in the module so they work offline: Imperial (Cinzel, EB Garamond), Daedric (Grenze Gotisch, Alegreya), Dwemer (Marcellus SC, Spectral), Daggerfall (Jacquard 24, Pixelify Sans, Alegreya), Morrowind (Almendra SC, Sorts Mill Goudy), Oblivion (IM Fell English, Marcellus SC), Skyrim (Jost, Barlow Condensed). Configure Settings → "Sheet fonts" lets you use one theme's fonts with another theme. |

### Magicka

The UESTRPG class tables list magicka points (a Priest has 4 at 1st level, 14 at 3rd, 27 at 5th). Those totals
equal a 5e caster's spell slots priced at **2, 3, 5, 6, 7, 9, 10, 11, 13** magicka for spell levels 1 to 9. So the
module lets dnd5e work out slots from the class's spellcasting progression as usual, and adds them up at those
prices. The highest spell level you can cast is still the highest slot level you have.

If your table uses a different cost table, change it in Configure Settings ("Magicka cost per spell level"). To turn
magicka casting off and go back to slots, untick "Cast spells with magicka".

From 0.7 the module follows the Basic Rules 1.4 class tables more closely:

- A character with one casting class (Bard, Crusader, Mage, Nightblade, Sorcerer, Spellsword) uses that class's own
  magicka column. Multiclass casters still add up their slots.
- Items and features can add magicka (`flags.delvebound-dnd5e.magickaBonus`, a formula such as Highborn's scale) or
  change how much comes back on a long rest (`magickaRegen`, as the Atronach does).
- Sorcerers are **stunted**: a long rest restores half the magicka spent, rounded up.
- Spells of 6th level or higher can be cast once each per long rest ("Limit 6th-level and higher spells").
- Optional: regain twice your casting modifier in magicka on a short rest ("Regain magicka on a short rest").

## Charactermancer (v0.19)

A guided character builder inside Foundry. Open it with the **Charactermancer** button at the top of the Actors
sidebar (anyone allowed to create actors), from the menu (⋮) of a blank character's sheet (so a GM can make an empty
character for a player and the player builds it), or with `game.modules.get("delvebound-dnd5e").api.openCharactermancer(actor?)`.

1. **Identity**: name, portrait and token, starting level (1 to 20), gender, age, height, weight, eyes, hair, skin,
   faith and alignment.
2. **Ancestry**, **Class**, **Background** and **Birthsign**: searchable lists from the Delvebound compendiums (and any
   world items), with subraces grouped under their ancestry (Khajiit: Ohmes, Suthay, Cathay...). The right side shows
   the pick's attribute increases, proficiencies and skill choices, traits, hit die, saves, archetype level, starting
   wealth and its full text. Birthsigns show their constellation and season.
3. **Abilities**: Standard Array, Point Buy (27 points), Roll 4d6 (drop the lowest, posted to chat) or Manual, with
   the fixed bonuses from your ancestry and birthsign and the final scores and modifiers.
4. **Equipment**: roll the class's starting Septims, add the background's, and spend them in a shop of the Equipment
   compendium.
5. **Story**: personality traits, ideals, bonds, flaws, appearance and backstory.
6. **Review**, then **Create**. The character is made with your scores, and dnd5e's own advancement windows open for
   the ancestry, background, birthsign and class in turn, so skills, attribute increases, the archetype, hit points,
   features and birthsign spells are chosen exactly as when dropping them on a sheet. Close a window to skip that pick.
7. **Spells**: your class's (and archetype's) spell list up to the highest level you can cast, with how many cantrips
   and spells your class knows. Pick them and press Finish, and the sheet opens.

**Level Up.** On a character that already has a class, the same sheet menu entry becomes **Level Up**. It shows the
character (or gestalt) level and XP, a button to level each class, and **Level Up Both** and **Catch Up** for gestalt
characters (using the gestalt rules' own one-window level-up). Below that, **Add a class** lets you multiclass from the
class list; with gestalt rules on, you're asked whether it is a multiclass or a gestalt class, and a gestalt character
adds it as gestalt. dnd5e's level-up window makes the choices, then the Charactermancer offers new spells from every
class's list, leaving out the ones you already have.

The builder wears your sheet theme and fonts. Its words can be translated with `DELVE.CM.<key>` language keys (see
`CM_STRINGS` in `scripts/charactermancer.mjs`). The builder itself (`charactermancer.mjs` and
`styles/charactermancer.css`) is shared with the ME5e module; keep the copies the same.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound/module.json
```

The module never needs game art: without it, the bundled icons are used. Stand-in icons: game-icons.net (Lorc,
Delapouite and contributors), CC BY 3.0, https://game-icons.net.

### Art pack (optional)

Install the [Delvebound art](../delvebound-art/) pack of original painted art with its own manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound-art/module.json
```

### Game art pack (optional, personal)

The games' own art belongs to Bethesda, so it is not published here. Instead, the module ships a tool that builds a
personal pack from the UESP wiki on your own computer. It uses the same module id (`delvebound-art`), so it replaces
the painted pack. With Node 18 or newer, in a terminal:

```
cd <FoundryData>/modules/delvebound-dnd5e
node tools/fetch-game-art.mjs ../delvebound-art
```

`<FoundryData>` is Foundry's user data folder (on Windows, `%LOCALAPPDATA%\FoundryVTT\Data`). Restart Foundry, then
enable "Delvebound game art (personal)" in the world's module list. Run it again any time to fetch images that
failed; images already saved are kept. To swap one image, replace its file in `delvebound-art/art/` and keep the name.

## Releasing a new version

Bump `version` and the `download` URL in `delvebound/module.json` and merge to main. The `Release Delvebound` workflow
builds `delvebound-dnd5e.zip` and publishes it as a release tagged `delvebound-dnd5e-v<version>`, not marked latest.

## Macro API

```js
const api = game.modules.get("delvebound-dnd5e").api;
api.getMagicka(actor);        // { value, max, spent, maxLevel, ... }
api.setMagicka(actor, 10);    // set remaining magicka
api.restoreMagicka(actor);
api.getStamina(actor);        // { value, max, spent, dc, ... }
api.setStamina(actor, 4);     // set remaining Stamina
api.restoreStamina(actor);
api.staminaDC(actor);
api.birthsignOf(actor);       // { key, item }
```

## Compendiums (from Basic Rules 1.4)

All under a **Delvebound** folder in the Compendium tab:

- **Ancestries**: the ten ancestries with their subraces and traits.
- **Birthsigns**: the thirteen signs, with their effects, uses and magicka changes.
- **Backgrounds** and **Feats**: every background with its feature, and the racial feats.
- **Classes** and **Class Features**: all twelve classes in the book with their archetypes, advancement (hit points,
  proficiencies, scale values, features by level, spells granted) and the class options you pick from: Dragon Shouts,
  Metamagic, Combat, War, Defensive and Draconic Tactics, Assassin's Poisons, Imbuements, Eldritch Invocations and
  Debilitating Strikes.
- **Equipment**: weapons in the seven Tamrielic categories, armor and shields, soul gems, food and drink, packs.
- **Rules Reference**: a journal of the rules the sheet can't automate (magicka, schools, spellcrafting, Luck,
  birthsigns, money, lifestyle), plus the class **spell lists**. dnd5e reads those lists, so spell choices on level up
  only offer each class's own spells.

Spells come from the dnd5e SRD compendium where the book uses an SRD spell. Spells that aren't in the SRD are named
on the spell list pages so you can add them from your own books.

## Fighters Guild Training Manual (v0.8)

The optional Stamina system, switched on or off with the world setting "Stamina, Perks and Weapon Techniques".

- **Stamina bar** under Magicka (or Hit Points), with the Stamina save DC beside it. The maximum comes from class
  levels: 2 per level of barbarian, monk, ranger, rogue, thief and warrior, 1 per level of crusader, nightblade and
  spellsword, plus 2 or 1 more when the first class is one of those. Items add more with
  `flags.delvebound-dnd5e.staminaBonus` (the Stamina Initiate feat adds 3). A short or long rest restores it all.
- **Spending.** Techniques and perks keep their cost per activity in `flags.delvebound-dnd5e.staminaCost`
  (`{ <activity id>: { cost, step } }`). Using the activity spends it, refuses if there isn't enough, and the usage
  dialog shows the cost. "Spend up to" perks use the dialog's scaling: each step adds `step` Stamina.
- **Fighters Guild compendium**: the Stamina feature (Sprint, World as a Weapon, Power Attack), the 24 Weapon
  Techniques and 103 Perks (Novice to Master, with rank and perk prerequisites that level-up honours).
- **Classes** with Stamina get the Stamina feature (optional) and a Perks choice at the levels of their table.
- **Equipment**: the updated weapons table, each weapon listing and linking its techniques
  (`flags.delvebound-dnd5e.techniques`), the Tsojei, Scythe, Musket and Pistol, shields with Power Bash, and the four
  Potions of Stamina (they restore Stamina when used).
- **Feats**: Stamina Initiate. **Rules Reference**: a Fighters Guild journal (Stamina, techniques, perks by rank,
  and the conditions neither book defines yet).

## Mages Guild Arcanum (v0.9)

- **Mages Guild Arcanum compendium**: all 128 spells (10 cantrips to one 9th-level spell) with their school, casting
  time, range, area, components, duration, concentration and ritual tags. Each has a short summary of how it works and
  activities for its attacks, saving throws, damage and healing, which scale with the spell's level (cantrips by
  character level). Summoning spells carry their stat block in the description.
- **Spell lists**: the Arcanum spells join the bard, crusader, mage, nightblade, sorcerer, spellsword and warden lists,
  and two new lists are added: **Necromancer** (the sorcerer subclass, so necromancers get these on level up) and
  **Priest** (no Priest class yet). Three 9th-level spells the lists name but the book doesn't describe (Translocate
  Mass, Necromancer's Moon, Light's Paragon) are listed by name only.

## Terrors of Tamriel, Volume 1 (v0.10)

- **Terrors of Tamriel compendium** (Bestiary folder, GM only): all 25 stat blocks as ready-to-drop NPCs, from the
  Mudcrab of Eternal Doom to Mannimarco and Pelinal Whitestrake. Attacks, saving throws, recharge powers, legendary
  actions, legendary resistance, lair actions and Pelinal's mythic actions are clickable. Heroic actions (Lyris, Sai
  Sahan, Varen, the Prophet, the dynastor) use the legendary action counter. Spellcasters carry their SRD spells,
  moved to Tamrielic schools; innate spells count their daily uses. Stock dnd5e token art stands in for the book's.
  Each biography notes the book's quirks (Lyris's hit point range, Hollowjack's +4 Talons, the wraith's missing DC).
- **Equipment**: the Staff of Worms, the Soul Sword and the Bow of Shadows, with their bonuses, extra damage and
  charges. **Arcanum**: the Veiled Strike cantrip.
- **Delvebound Tables**: the Trove Scamp Treasures roll table (d100).

## Terrors of Tamriel, Volume 2 (v0.11)

- **Terrors of Tamriel compendium**: 20 more NPCs, mostly from Skyrim: the Adoring Fan, Fa-Nuit-Hen, Aela, Brynjolf,
  J'zargo, Lord Harkon, a generic Vampire Lord, the Gargoyle, Serana, Lydia, Astrid, Cicero, Galmar, Ulfric, Legate
  Rikke, General Tullius, Paarthurnax, Delphine, Miraak and Alduin. Dragon shouts are clickable recharge actions on
  Ulfric, Paarthurnax, Miraak and Alduin. Lair actions, mythic traits and mythic actions are included.
- **Equipment**: the Flame Monarch's Helm, Amulet of Articulation, Harkon's Sword, Firstblade, the mask Miraak,
  Miraak's Robes and Miraak's Staff. **Arcanum**: Conjure Gargoyle (summons the Gargoyle) and Detect Life.
- **Delvebound Tables**: J'zargo's Experimental Scrolls (a Scroll of... table and a Mishap table).

## Terrors of Tamriel, Volume 3 (v0.12)

- **Terrors of Tamriel compendium**: 21 more NPCs, mostly from Morrowind: the Mudcrab Merchant, Lucien Lachance,
  Shadowmere, Gentleman Jim Stacey, Caius Cosades, Fargoth, Tzirzhalir, Queen Barenziah, M'aiq the Liar, Sotha Sil,
  Vivec, Almalexia, Dagoth Ur, and the Sixth House: corprus stalker, swollen corprus, dreamer, ascended sleeper, ash
  ghoul, ash slave, ash vampire (all seven Heartwrights' traits in one stat block) and ash zombie.
- **Equipment**: the Poisoned Apple, Ghost Scroll of Past Sacraments, the Skeleton Key, the "A Missing Ring" potions and
  scrolls, the Engraved Ring of Healing, the Unhallowed Grave treasures (Aegis Caller, Draugrkin's Grip, Grave
  Guardian, Kjalnar's Nightmare), the Ash Statue, and Kagrenac's Tools (Wraithguard, Keening, Sunder) with the Heart
  of Lorkhan.
- **Delvebound Tables**: Caius's Covert Operations and the Heart of Lorkhan's Divine Mishaps.
- **Rules journal**: "Terrors of Tamriel Vol 3" with the Mudcrab Merchant's wares, the "A Missing Ring" side quest
  (with Arrille's stock and silt strider fares), corprus and blackheart blight, and Dagoth Ur's lair and weakening rule.
  M'aiq's table of sayings isn't reproduced.

## Tamrielic rules on the sheet

- Weapon categories: Axe, Blunt, Hand-to-Hand, Long Blade, Marksman, Polearm and Short Blade.
- Seven schools of magic (Alteration, Conjuration, Destruction, Illusion, Mysticism, Necromancy, Restoration). Spells
  added to a character move to their Tamrielic school ("Use Tamrielic schools of magic").
- Tamrielic languages (standard, exotic and beast tongues), Septims for gold, and Luck in place of Inspiration.

## Anthropology Companion (v0.13)

- **Delvebound Ancestries**: the book's heritages as race items, using its flexible +2/+1 attribute increase and
  Tamrielic plus one language: Ayleid (Aedra-Worshiper, Daedra-Worshiper, Wild Elf), Chimer, Dwemer, Half-Giant (Land and
  Sea), Imga, Kothringi, Lilmothiit, Maormer, the Nedic tribes (Duraki, Nede, Orma), Reachfolk, Snow Elf, and from
  chapter 2 the Argonian Paatru and Sarpa and the Khajiit Dro-m'Athra and Mane. About 100 trait items, with uses,
  activities and effects where they help (Tempest's save, Metal Skin's AC, Plane Shift's resistances, and so on).
- **Cultures**: River Horse (Breton), Clockwork Apostle, Rim-Men (Imperial), Iron Orc, Ash'abah and Silverhoof Horsefolk
  as feature items carrying their own proficiencies.
- **Delvebound Feats**: the 15 heritage feats, from Celestial Sympathy to Wear Lore as Armor.
- **Rules journal**: "Anthropology Companion" with the Heritage rules, how to mix an ancestry with another culture, and
  notes on readings the book leaves open. Its flavour tables and name lists aren't reproduced.

## Five more books (v0.14)

- **Enemies of Elsweyr**: the **Necromancer class** (with its subclasses, Art Spells and its own spell list), the
  monk's Way of the Desert Wind, Khajiit furstocks and other new ancestries, necromancy spells, magic items and
  artifacts, dragon shouts as feats, and every stat block (dragons, Khajiit foes, undead, beasts, named NPCs). Its magicka
  uses the mage's table.
- **Legionnaire's Guide to Cyrodiil**: 36 subclasses for the existing classes, Legion tactics, new backgrounds, about
  165 spells and 165 pieces of gear, and a rules journal (17 pages). Its class spell lists are merged into the journal.
- **Shadows Over Skyrim**: about 105 stat blocks, 84 items and 22 roll tables. Two creatures share names with older
  ones and are called "Dwarven Sphere (Skyrim)" and "Dwarven Spider (Skyrim)".
- **Bestiary of Summerset** and **Monsters of Murkmire**: their stat blocks, plus Murkmire's Argonian (Naga) ancestry,
  backgrounds and gear.
- Each book has a short "Notes" journal page listing readings chosen where the text is unclear. Enemies of Elsweyr and
  the Legionnaire's Guide both define twelve necromancy spells with the same rules; the Legionnaire's Guide versions
  are kept and Elsweyr's links point to them.

## GM tools (v0.15)

- **Delvebound GM Guide** (rules compendium): every Terrors of Tamriel stat block indexed by challenge rating, by region
  (Skyrim, Elsweyr, Summerset Isles, Black Marsh, Morrowind, across Tamriel) and by creature type; the named characters;
  and the magic items by rarity. It is built from the packs, so it always matches them.
- **Random encounter tables** (tables compendium), one per region and tier (CR 0 to 1, 2 to 4, 5 to 10, 11 and up),
  without named characters or summoned creatures, and **treasure tables** for common to legendary magic items.
- **Tamrielic conditions on tokens**: the Legionnaire's Guide's twelve conditions are in dnd5e's condition list, so they
  appear on the token HUD and in the sheet's effects, each linked to its page in the "Tamrielic Conditions" journal. Halved
  speed (chilled), disadvantage on attribute checks (burning, chilled, dazed), chilled's -1 AC, frozen's
  incapacitation and intoxicated's poisoning are applied for you; the rest is in the text.

## Easier gestalt characters and gestalt variants (v0.18)

- **Multiclass or gestalt?** Adding a second class to a character asks which it is before the level-up window opens.
- **Level Up Both:** "Gestalt" in the character sheet's menu (the three dots in the title bar) shows the gestalt
  level, both classes, which class gives hit points and the rules in play, with **Level Up Both** (one level-up window
  for both classes), **Catch Up** when a class is behind, and **Proficiencies Again**. Levelling one class the usual
  way offers to level the other to match, so a second class added at 1st level can catch up in one go.
- Species and other character-level features now come at the right gestalt level, once, instead of on every class
  level.
- Switching a multiclass character to gestalt offers to take away the proficiencies multiclassing gave.
- **Variants** (world settings, all starting with "Gestalt:"): Spell slots and magicka at **1.5x** (the stronger caster plus half the
  other's, rounded up or down); **one ASI per level**; and **delayed rests** (a week-long long rest, an overnight
  short rest that recovers half your Hit Dice and level × Endurance modifier hit points, and a 1-hour **Breather** to
  spend Hit Dice). The two prompts can be turned off.
- The new **Gestalt Characters for dnd5e** module (module id `gestalt-dnd5e`) has the same rules for any dnd5e world.
  With it on, it runs the gestalt rules and its settings are the ones used.

## Gestalt characters and a Markdown chat log (v0.17)

- 0.17.1: the gestalt dialog names base weapons (such as a quarterstaff) properly.

- **Gestalt characters** (two classes at once, after the Gestalt 5e homebrew). Turn on "Gestalt character" under the
  sheet's Special Traits, then add the second class as you would for multiclassing and give both classes their levels
  together. While it's on:
  - Character level is the gestalt level (the higher class level), so proficiency bonus, XP and cantrip scaling count
    one level per pair.
  - Hit points come from the larger hit die alone, its 1st level at maximum, with the Endurance modifier once per
    level, and the Hit Dice pool uses that die. The world setting **Gestalt hit points** switches to adding both
    classes' hit dice.
  - Spell slots, magicka and Stamina follow the stronger class instead of adding up. Spells are still learned and
    prepared from both classes.
  - The second class skips its multiclass proficiencies. A short dialog gives its armor, weapon and tool
    proficiencies, one of its saving throws and one skill from its list. The macro API can reopen it:
    `game.modules.get("delvebound-dnd5e").api.setUpGestaltClass(classItem, { force: true })`.
- **Chat log export as Markdown.** The chat log's Export button (GM) now saves a `.md` file with each message's
  speaker, time, whisper, flavor, text, tables and rolls. The client setting **Chat log export format** goes back to
  Foundry's plain text. With the ME5e module also on, whichever loads first adds it, once.

## Not done yet

- The Warden and Priest classes: the book says the Warden is coming in version 1.4.1. Their spell lists are already in
  the journal; the Legionnaire's Guide's priest and warden subclasses wait for them.
- Multiclassing a Necromancer: its magicka is not added to the multiclass total yet.
- Spells that aren't in the dnd5e SRD (about 135, many from Xanathar's): only listed by name.
- Delvebound styling for NPC sheets (NPCs use the stock dnd5e sheet).
- Tamrielic conditions: the parts dnd5e can't apply by itself (attack advantage and disadvantage, per-attribute save
  disadvantage, halved damage, the d10 hysteria roll) are applied by the GM. Choking is still undefined.
- Summoned creatures (atronachs, Daedra, ghosts) as actors: for now their stat blocks are in the spell text.
- Spells from other UESTRPG supplements that NPCs name (Miraak's Mora spells, the Morrowind spells the Tribunal and
  Sixth House use): noted in their Spellcasting text. Flame skull, bone armor and the Legionnaire's Guide spells are
  now in the Arcanum compendium, but older stat blocks still name them in text rather than carrying them.
  The Anthropology Companion's stonefist, finger of the mountain, impaling shards and frozen gate are named only.

Fonts: all from Google Fonts (via Fontsource), SIL Open Font License; licences in `fonts/`. UESTRPG is a fan project by its authors at
uestrpg.com; this module is an unofficial fan conversion. Compendium text paraphrases the rules of the UESTRPG books it names;
the books' art, prose and creative tables are not included.
