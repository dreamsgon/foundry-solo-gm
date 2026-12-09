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

## Character sheet (v0.6)

| Area | What changes |
| --- | --- |
| Attributes | Strength, **Agility**, **Endurance**, Intelligence, **Willpower**, **Personality** (STR AGI END INT WIL PER). Underneath they are still dnd5e's str/dex/con/int/wis/cha, so all 5e content works. |
| Ancestry | dnd5e's "Species" is called **Ancestry** everywhere. |
| Magicka | A **Magicka** bar under Hit Points. Max is worked out from your class levels (see below), plus a bonus, or set by hand. Casting a leveled spell spends magicka instead of a slot, the cast dialog shows each level's cost, and a long rest restores it. Spell sections show their magicka cost instead of slot pips. |
| Birthsign | A constellation plaque in the stats card, under initiative and speed. Click it to open the birthsign feature. Pick one of the 13 signs in edit mode, or add a feature item with the new **Birthsign** feature type (its subtype picks the sign) to carry the sign's mechanics. |
| Header | Ancestry, background and birthsign under the class line. |
| Favorites | Favorites have their own **Favorites** tab (bookmark icon) instead of sitting in the sidebar, sorted into Weapons, Spells (by level), Features, Gear, Skills & Tools, Spell Slots and Effects, alphabetical within each. Drag items, skills or tools onto it as usual. |
| Sheet | **Delvebound Character Sheet**, the default for characters. Seven themes in Configure Settings → "Sheet theme" (a per-user setting): **Imperial** (parchment, leather and gold under a night sky), **Daedric** (black and ember), **Dwemer** (brass and verdigris), and four styled after the games' menus: **Daggerfall** (bevelled steel-blue panels, yellow text), **Morrowind** (black glass, thin bronze frames), **Oblivion** (parchment and brown ink) and **Skyrim** (smoke black, silver rules, tapered bars). Health is red, magicka blue, hit dice gold. |
| Item sheets | Item, spell and activity sheets wear the same theme and fonts (Configure Settings → "Theme item and spell sheets"). NPC sheets keep dnd5e's look. |
| Art | Each theme's emblem hangs faintly in the header sky. Saving throws carry an attribute mark, Hit Points and Magicka a vitals mark, and spells a mark for their Tamrielic school (abjuration and transmutation → Alteration, conjuration and necromancy → Conjuration, evocation → Destruction, illusion and enchantment → Illusion, divination → Mysticism, any healing spell → Restoration). The bundled icons are from game-icons.net. A separate personal art pack (`delvebound-art`), which is not published here, can swap in other art; without it the bundled icons are used and birthsigns show their constellations. |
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

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound/module.json
```

The personal game-art pack (`delvebound-art`) is not published here. The module never needs it: without it, the
bundled icons are used. Stand-in icons: game-icons.net (Lorc, Delapouite and contributors), CC BY 3.0,
https://game-icons.net.

## Releasing a new version

Bump `version` and the `download` URL in `delvebound/module.json` and merge to main. The `Release Delvebound` workflow
builds `delvebound-dnd5e.zip` and publishes it as a release tagged `delvebound-dnd5e-v<version>`, not marked latest.

## Macro API

```js
const api = game.modules.get("delvebound-dnd5e").api;
api.getMagicka(actor);        // { value, max, spent, maxLevel, ... }
api.setMagicka(actor, 10);    // set remaining magicka
api.restoreMagicka(actor);
api.birthsignOf(actor);       // { key, item }
```

## Not done yet

- Skills: still the 5e list. UESTRPG's own skill list wasn't readable yet.
- Weapon and armor categories (long blade, short blade, blunt, axe, marksman...), currency (septims), stamina
  (Fighters Guild), birthsign mechanics, and compendiums for classes, ancestries and spells.
- NPC sheets.

Fonts: all from Google Fonts (via Fontsource), SIL Open Font License; licences in `fonts/`. UESTRPG is a fan project by its authors at
uestrpg.com; this module is an unofficial fan conversion.
