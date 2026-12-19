# Wands & Wizards for Foundry VTT

A custom character sheet for the Wands & Wizards homebrew, built as an extension of the dnd5e system's own character sheet. Everything from the 5e sheet still works (sidebar, rolls, inventory, spells, effects, rests); this module adds a wizarding layer on top and re-themes the whole sheet.

**Requires:** Foundry VTT v14 (build 14.367 or later) and the dnd5e system 6.x (built against 6.1.2).

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/wands-and-wizards/module.json
```

Then open your world and enable **Wands & Wizards** under *Manage Modules*. The sheet becomes the default for characters. To switch a sheet by hand: open a character, click the sheet configuration (gear/“Sheet”) in the title bar, and choose **Wands & Wizards Character Sheet**.

## Releasing a new version

Bump `version` and the `download` URL in `module.json` and merge to `main`. The *Release Wands & Wizards* workflow zips the module and publishes a release tagged `wands-and-wizards-v<version>`.

The compendiums are built from the Notion source pages with `cd build && python3 build.py && node compile.mjs`. The Notion page dumps (`build/notion/`) are kept out of the repository, so rebuilding needs them copied back in; the compiled packs in `packs/` are what Foundry uses.

## Compendiums

Four compendium folders appear in the Compendium sidebar:

- **Wands & Wizards**: Houses, Casting Styles & Schools, Wands & Equipment, Feats & Corruption, Spells, and Potions & Ingredients.
- **The Seven Years (Campaign)**: a homebrew campaign for levels 1 to 20 across seven school years, with its NPCs and lore (see below).
- **Homebrew: Lore & Legends**: original, optional homebrew built on the Headmaster's Guide lore (see below).
- **Witches & Snitches** (optional, kept separate, and hidden from players until the GM turns it on in the module settings): Spells (91 spells from the school spell lists: Ancient, Astronomic, Elemental, Forbidden, Grim, Gravetouched, Justice, Magizoo, Trickery, and Valiant, plus five Healing spells that only the Harry Potter 5e character sheet describes), Houses (Hogwarts, Ilvermorny, and the other schools such as Beauxbatons, Durmstrang, Uagadou, Mahoutokoro, Castelobruxo, and Koldovstoretz), Casting Styles & Schools (Willpower, Technique, Intellect, Vigor, and every school of magic), Backgrounds, and Feats.

**Spells** (144) are sorted into folders by discipline: Charms, Jinxes/Hexes/Curses, Transfiguration, Healing, and Divination, which show as spell schools on the sheet. Each spell has its casting time, range, area, components, concentration (Dedication counts as concentration), and an attack, save, or healing roll with its damage and how it scales. Dark and Unforgivable spells are marked in the description and in item flags.

**Potions** (69) are consumables in Potions, Poisons, and Love Potions folders, with rarity, recipe, Flawed and Exceptional versions, the antidote, and a healing or saving-throw roll where the text has one. Ingredients are loot items with a price by rarity and a list of the potions that use them. Gillyweed and Polyjuice have no recipe in the source.

Drag an entry onto a character to add it. Houses, casting styles, and schools run through the normal dnd5e advancement steps (ability scores, trait choices, features per level).

Notes:
- A house is a dnd5e *species* item, so a character has one at a time. Remove any old species first.
- Witches & Snitches casting styles use the standard sorcerer numbers for sorcery points and metamagic, because the Notion tables are images. Sorcery points come back on a short rest for these styles, as the supplement says.
- Each school of magic comes in one copy per casting style (in folders “For Willpower casters” and so on), so the subclass attaches to the right class.

**Feats & Corruption** also has the 14 **Wand Traits** from the Headmaster's Guide (Alert to Tough, each with its awakened and exalted benefit) and two variant-rule feats (Animagus, Realistic Lycanthropy).

**Magical Pets** (Actors): the Pet Owl, Pet Cat, and Pet Toad stat blocks from the Players Guide, each with its breed table. Drag one onto the Magical Creature card to link it.

**Headmaster's Guide Rules** (Journal): Variant Rules, Wand Advancement, Potions & Brewing (potion quality and 5e conversions), and Spell Conversions.

**5e equivalents:** spells and potions with a 5e counterpart in the books say so at the end of their description ("Similar to the 5e spell: Mage Hand").

### The Seven Years (Campaign)

A homebrew campaign that takes the party from their Sorting at level 1 to level 20, one chapter per school year, while the famous story of those years plays out around them. The party's own mystery is the Grand Father's Club, an old-blood society gathering Morgana's four anchors to bring her back through the Veil, and the Clock Tower's hidden door that can stop it.

- **Campaign journal:** Running the Campaign (levels by year, school-year structure, House Points, exams, detention), then Year One to Year Seven, the Finale and the Epilogue. Each chapter has a hook, scenes by term, a finale, level milestones and rewards, with links to every stat block and item.
- **Lore journal:** The Grand Father's Club, Morgana's Anchors, the Clockwork Hollow, Classmates and Allies, plus the Headmaster's Guide's Hogwarts castle and grounds guide, Hogsmeade, History of Magic and Wizarding Adventures pages.
- **NPCs** (37 actors): students and staff (First-Year to Hogwarts Professor, House Ghost, Professor Ignatius Thorne), the Ministry (Ministry Wizard to Senior Auror), dark wizards (Snatcher, Masked Follower, Dark Lieutenant, Inferius), creatures (Grindylow, Boggart, Hippogriff, Werewolf, Mountain Troll, Acromantula, Dementor, Mountain Giant, Ancient Basilisk, Tournament Dragon, clockwork guardians, merfolk) and the villains (Cassius Vane at two ages, Sister Agatha Crane, Rourke, Morgana's Shade, Lord Aldric Vane, Morgana Unbound). Attack bonuses and save DCs in their text are computed from their stats.
- **Treasures of the Seven Years** (in the homebrew items pack): the Sundial Key, Thorne's Pocket Watch, Mermaid-Scale Charm, Wolfsbane Locket, Shadow Tournament Medal, Vane Signet Ring and the Lantern of the Living.

### Homebrew: Lore & Legends

New material, not from the books, inspired by the lore chapters (Hogsmeade, Diagon and Knockturn Alley, the timeline, and the villain ideas in *Wizarding Adventures*). Its source reads "W&W Homebrew: Lore & Legends".

- **Items, Feats & Spells:** 29 shop wares foldered by shop (Honeydukes sweets, joke-shop gags, Dervish and Banges instruments, Scrivenshaft's stationery, Diagon Alley and Gringotts goods, and five dark artifacts from Borgin's back room, including Morgana's Hairpin and a Shard of the Veil); 8 feats (Obliviator Training, Curse-Breaker, Formal Duelist, Wandless Spark, Goblin-Friend, Veil-Touched, Werewolf Hunter, Muggle-Born Ingenuity); and 9 spells (Statera, Silentium Gradus, Claudo Firmus, Memoria Revelio, Scutum Fraternum, Cor Lupi, Catena Fulgur, Nebula Ferox, and the Dark curse Velum Mortis). Spells work with the Spell Book like any other.
- **Foes** (Actors): Witch-Finder Inquisitor (CR 2), Acolyte of the Grand Father (CR 1), Packblood Zealot (CR 3), Gringotts Enforcer (CR 2), Rogue Obliviator (CR 4), and Veil-Wraith (CR 5).
- **Lore & Legends** (Journal): shopping lists with prices and links, an optional Statute of Secrecy breach track, homebrew Dueling rules (Composure, Feint, Read the Wand) until the book's dueling chapter arrives, Hogsmeade weekend scenes, a hook for every era of the timeline, and adventure hooks for each villain idea.

## What the sheet adds

The sheet uses Google fonts throughout (Cinzel, Cinzel Decorative, EB Garamond, and IM Fell English, bundled so they work offline). It opens at 760 × 820 and can be made smaller than the stock 5e sheet.

**Spell Book tab** (after the Spellbook tab): the spells dragged onto the character, grouped by discipline and level like the spellbook page of the Harry Potter 5e character sheet. Each spell has three marks to tick (Learned, Practised, Mastered by default; rename them in the settings), a ✱ for school-of-magic-only spells, R for rituals, and a skull for Dark spells. Search and "only marked spells" filter the list. Witches & Snitches spells show under their spell list headings. Spells that aren't from either compendium are listed under Other spells. Spells you ticked before but have since removed stay in a "Marked, not on the sheet" group with a + to add them back; untick them to clear them.

**Favorites tab** (second tab, bookmark): the system's favorites list moves out of the sidebar into its own tab. Drag spells, items, features, effects, or skills onto it as usual.

**Witch or Wizard tab** (first tab, wizard hat):
- **House**: shows the house item you dragged in. The sheet recolours itself (header, tabs, crest, accents) in that house's colours and shows its motto and traits (hover a trait for its text). With no house, buttons open the house compendiums.
- **Wand**: shows the wand item you dragged in (the equipped one if there are several). Wood (with a d100 “let the wand choose” roll), core, length, and flexibility are saved on the wand item. With no wand, you can open the wand compendium or make one on the spot. The wand line also shows under the character's name.
- **Casting Style**: read from the class item and its school of magic (subclass); click either to open it. Shows hit die, spellcasting ability, saving throws, metamagic options, cantrips and spells known for the level against what is on the sheet, a 20-level progression strip with each level's features, and the next feature coming up.
- **Gestalt characters** (with the *Gestalt characters* setting on), from the Gestalt 5e variant:
  - *Two casting styles:* drag a second casting style onto a character and choose **Gestalt** (or **Multiclass** for the usual one-level-at-a-time multiclass). The gestalt style joins at the first style's level and always levels with it, through the normal level-up steps. The character's level, proficiency bonus, and experience count the pair once. Hit points take the better of the two styles at each level (the gestalt style's 1st level counts its full die), hit dice use the bigger die only, and spell slots and sorcery points come from the better progression instead of adding up. The gestalt style gives one saving throw and one skill picked from its own lists. Its school, hit die, spellcasting ability, spells known, and what it gave show in a Gestalt style box on the Casting Style card.
  - *Two schools of magic:* drag a second school onto a casting style that already has one. It shows beside the first with a Gestalt mark, and its feature choices (1st, 6th, 10th, 14th, 18th level) come up in the same level-up steps. A school made for another casting style is moved to the character's own.
  - Removing the first casting style removes the gestalt style and schools with it. Gestalt items carry the flag `flags.wands-and-wizards.gestalt`; dnd5e still sees the first school as the style's subclass.
- **Sorcery Points**: tracker with spend/regain/refill buttons. The maximum comes from the class's Sorcery Points scale (plus an optional bonus). Refills on a long rest; Technique casters at 20th level regain 4 on a short rest.
- **Dark Magic Corruption**: corruption points, current tier, save DC, alignment shift, boons earned, mild/severe effect slots that open as tiers are reached (pick or roll d6/d8), and which restricted Dark spells are unlocked. The **Save** button rolls the Wisdom save against the tier's DC and adds a point on a failure (can be turned off in settings).
- **Blood Status** (in the House card).
- **Casting by Discipline**: Charms (DEX), Transfiguration (STR), Healing (INT), Jinxes/Hexes/Curses (CHA), and Divination (WIS), each a wand bonus you enter plus the ability modifier. Click a total to roll a casting check.
- **Trackers**: any number of named counters with a maximum, refilled on a short rest, a long rest, or never.
- **Magical Creature**: name, role (companion, familiar, or pet), breed, and size. Drag a creature actor onto the card to show its AC, HP (editable), initiative, CR, speeds, and ability scores, and to open its sheet.

Characters made with 0.1.0 keep working: an old house choice still colours the sheet until a house item is added, and old wand details become a wand item with one click.

**Wand bond:** the Wand card has Bond (Dormant, Awakened, Exalted) and Trait fields; an awakened or exalted wand shows its trait's benefit under them.

**Wizarding skills:** Herbology (INT), Magical Theory (INT), Muggle Studies (INT), Magical Creatures (WIS), and Potion-Making (WIS) are added as real, rollable skills. History is shown as History of Magic. The retired 5e skills (Arcana, Nature, Religion, Animal Handling) are hidden on this sheet; a world setting shows them again.

**Re-themed tabs:** Studies (skills & traits), School Trunk (inventory), Talents (features), Spellbook, Enchantments (effects), Chronicle (biography).

## Charactermancer

A step-by-step character builder. Open it with the **Charactermancer** button at the top of the Actors sidebar, from
the header of any character sheet, or with `game.modules.get("wands-and-wizards").api.openCharactermancer(actor?)`.

1. **Identity**: name, portrait and token, starting level (1 to 20), and looks.
2. **House**, **Casting Style**, **Background** and **Wand**: searchable lists with each pick's full text. The window
   takes on the colours of the house you pick. Backgrounds and the Witches & Snitches houses and styles only show
   when the Witches & Snitches setting is on (a "Show W&S" switch hides them again).
3. **Abilities**: Standard Array, Point Buy, Roll 4d6 or Manual, with your house's fixed bonuses.
4. **Equipment**: a Gringotts vault of 4d4 × 10 Galleons and a Diagon Alley shop (wands, cloaks, tools, potions,
   ingredients and the homebrew wares).
5. **Story** and **Review**, then **Create**. dnd5e's own windows open for the house, background and casting style,
   so skills, ability increases, your **school of magic**, hit points and features are chosen as usual. The wand is
   equipped; set its wood, length and flexibility on the Wizard tab.
6. **Spells**: every spell you may learn, up to the highest level you can cast, with your style's cantrips and spells
   known as a guide. Spells kept for a school of magic only show if you study it; Witches & Snitches lists show with
   the schools whose text names them.

**On an existing sheet.** A blank or half-made character (say, a house already dropped on it) opens the builder with
what it has: the house is kept as it is and marked "On the sheet", and its ability scores carry over as Manual.

**Level Up.** A character with a casting style gets **Level Up** in the sheet header instead. It shows the level and
XP, a button to level each style, and **Add a casting style** to multiclass (or add a gestalt style when gestalt
rules are on). dnd5e's level-up window makes the choices, then you pick new spells.

The builder (`scripts/charactermancer.mjs`, `styles/charactermancer.css`) is shared with the ME5e and Delvebound
modules; keep the copies the same.

## Sheet themes

Each player can give their own character's sheet its own look. Open the character sheet and click the **palette** button in the title bar (only owners of the character see it). Then pick:

- **Colours:** your house's colours (the default), any Hogwarts or Ilvermorny house, one of ten other themes (Parchment and ink, Midnight, Rose, Forest, Ocean, Ember, Silver, Plum, Phoenix, Patronus), or **Custom colours** with your own main and trim colours.
- **Light or dark:** follow each viewer's setting, always light parchment, or always dark leather.
- **Page:** Parchment, Aged scroll, Clean page, or Pale vellum.
- **Text font:** Old book (IM Fell) or Easy reading (Garamond).

The sheet previews each change as you make it. **Save theme** keeps it, **Back to default** clears it, and **Cancel** puts it back. The theme is saved on the character, so the GM and other players see the same sheet, and items the character owns pick up its colours. A viewer's own *Sheet light or dark mode* setting still wins on their screen.

## Settings

- *Hide retired 5e skills* (world, on)
- *Failed corruption saves add a point* (world, on)
- *Witches & Snitches compendiums* (world, off, GM only): when on, players can see and drag from the four Witches & Snitches compendiums. GMs always see them.
- *Wizarding look on all sheets* (per user, on): item, NPC, vehicle, group, and encounter sheets get the parchment and house-colour look. Items on a sorted character use that house's colours.
- *Spell Book marks* (world): names for the three marks beside each spell.
- *Gestalt characters* (world, off): lets characters take two casting styles at once or two schools of magic on one style (see Gestalt above). Needs this module's sheet: the stock dnd5e sheet allows one subclass per class and treats a second class as a multiclass.
- *Wizarding coins* (world, on, reloads): Knuts, Sickles, Galleons, and Rubies in place of copper, silver, gold, and platinum, at the book's exchange rates. Electrum is unchanged.
- *Sheet light or dark mode* (per user, Follow Foundry): light parchment or dark leather for the Wands & Wizards sheets. Follow Foundry uses Foundry's own Color Scheme setting (Settings > Core).

## Data

House, wand, casting style, and school are items on the actor. Sorcery points, corruption, and pet are stored on the actor under `flags.wands-and-wizards`, so they travel with the actor on export/import. A small API is available at `game.modules.get("wands-and-wizards").api`.

## Credits

Fonts: Cinzel, Cinzel Decorative, EB Garamond, and IM Fell English from Google Fonts, under the SIL Open Font License (see the fonts folder).


Fonts: Cinzel Decorative (Natanael Gama) and IM Fell English (Igino Marini), both under the SIL Open Font License (see `fonts/`). All artwork (crests, textures) is drawn in CSS/SVG for this module.
