# Gestalt Characters for dnd5e

Play gestalt characters in Foundry's dnd5e system: two classes at once, levelling together, after the
"Gestalt 5e" homebrew (itself adapted from the 3.5e gestalt variant). Personal use.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer.

## Making a gestalt character

- Add a second class to a character the usual way (drag it onto the sheet). The module asks **Multiclass or
  Gestalt?** before the level-up window opens. Pick Gestalt.
- Or turn on **Gestalt character** in the sheet's Special Traits, then add the second class.
- The second class asks which of its proficiencies you take (see below). If it starts at a lower level than the
  first, you're offered to level it up to match in one go.
- **Gestalt** in the sheet's menu (the three dots in the window's title bar) shows the character's gestalt level,
  its classes, which class gives hit points and the rules in play, with **Level Up Both**, **Catch Up** (when a class
  is behind) and **Proficiencies Again**. Levelling one class the usual way also offers to level the other.

## The rules

- **Gestalt level** is the higher class level (a Fighter 5 / Wizard 5 is level 5). Proficiency bonus, XP, cantrip
  scaling, species features and the level cap use it. XP follows the normal single-class table.
- **Hit points and Hit Dice** come from the class with the larger hit die only: its maximum at 1st level, then its
  rolls or averages, with the Constitution modifier once per level. The Hit Dice pool is one die of that size per
  gestalt level.
- **Saving throws and skills:** the first class gives its saves and skills as usual. The second class gives one of
  its saving throws and one skill from its list, picked in a short dialog, instead of its multiclass proficiencies.
- **Armor, weapons and tools:** the second class adds its own. Instrument or tool choices aren't included; add those
  on the sheet.
- **Spell slots** follow the stronger caster's own table (a Paladin / Sorcerer uses the Sorcerer's slots, not the
  multiclass table). Spells are still learned, prepared and cast from both classes.
- **Features that both classes give** (Extra Attack, Unarmored Defense, Channel Divinity and the like) aren't merged
  automatically: use the stronger one.

## Variants (Configure Settings → Gestalt Characters)

- **Hit points: both classes.** Each class adds its hit die every level (both at maximum at 1st level), with the
  Constitution modifier once per level, and both dice go into the Hit Dice pool.
- **Spell slots: 1.5x.** The stronger caster's slots plus half the other's at each slot level, rounded up or down.
- **Ability Score Improvements: one per level.** Where both classes have one at the same level, only the first class's
  counts. Extra ones, like the Fighter's at 6th and 14th level, still come.
- **Delayed rests** (every character in the world): a long rest takes a week; a short rest becomes the night's 8-hour
  rest and also recovers half your Hit Dice and character level × Constitution modifier hit points; a 1-hour
  **Breather** lets you spend Hit Dice (a Breather button on dnd5e's sheet, and in the Gestalt window). Some features
  timed by rests should change with it: Song of Rest works on a Breather too, Natural Recovery and Divine
  Intervention come back after 24 hours, and Animate Dead's control lasts 48 hours.
- **Ask when a second class is added** and **Offer to level both classes** can be turned off.

**Balancing:** a party of four gestalt characters can usually take creatures about 1 CR higher than normal, except
save-or-die creatures (medusas, basilisks), which their better saves make weaker.

## Macro API

```js
const api = game.modules.get("gestalt-dnd5e").api;
api.isGestalt(actor);          // true for a gestalt character with two classes
api.gestaltLevel(actor);       // its gestalt level
api.gestaltOverview(actor);    // the Gestalt window
api.levelUpTogether(actor);    // both classes up one level, one level-up window
api.catchUp(actor);            // classes that are behind, up to the gestalt level
api.setUpGestaltClass(classItem, { force: true });  // the proficiency dialog again
api.takeBreather(actor);       // a Breather (delayed rests)
```

## With Mass Effect 5e or Delvebound

Both of those modules carry the same gestalt rules (with power slots, tech points, magicka and Stamina following the
stronger class). With this module also on, this module runs the rules and its settings are the ones used.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/gestalt/module.json
```

To release a new version, bump `version` and the `download` URL in `gestalt/module.json` and merge to main. The
`Release Gestalt Characters` workflow publishes it as a release tagged `gestalt-dnd5e-v<version>`, not marked latest.
