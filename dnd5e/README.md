# Solo DM Helpers 5E (Foundry VTT module)

Helpers an AI DM (Claude, driving Foundry through the browser) uses to run creatures and keep state honest when running a solo **D&D 5th Edition** game through the Foundry API. Part of the Dungeon Turn solo-play kit.

This is the D&D 5E counterpart of [Solo GM Helpers](../README.md) (Pathfinder 2e), and lives in the same repository. It has its own module id (`solo-dm-5e`), its own flag scope and its own global (`SoloDM`), so both can be installed in the same Foundry and each is only switched on in worlds of its own system.

Requires Foundry v14 and the dnd5e system 6.1 or later (built against 6.1.2; both the 2014 and 2024 rules are handled). Item Piles is recommended. No other module is required: the PF2e version leaned on PF2e Toolbelt and PF2e Workbench, and their jobs here are done by dnd5e itself or by this module.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dnd5e/module.json
```

Then enable **Solo DM Helpers 5E** in the world's Manage Modules screen. Once in the world, run `SoloDM.installMacros()` once from the GM's console to get the player's **Hold!** and **Go** macros.

## What it does

dnd5e rolls and applies most things itself. These helpers cover what it leaves to the DM, so an AI DM can run a fair table:

- **Movement and positioning**: grid paths with the table's diagonal rule, difficult terrain and water, creature spaces (2024 rules), size-based squeezing past hostiles, Dash, Disengage, and opportunity attacks when a creature leaves reach (the player is asked before their PC's reaction is used).
- **Action economy**: action, bonus action, reaction, movement, Attack action attacks and Action Surge are tracked per turn and reported.
- **Attacks**: advantage and disadvantage from conditions (prone, restrained, blinded, invisible, poisoned, frightened, dodging, hiding, and so on), automatic crits on paralysed or unconscious targets within 5 ft, range checks, a reaction window the player can Hold before damage lands (Shield, Uncanny Dodge), and undo.
- **Saves and spells**: area templates (sphere, cube, cone, line, emanation), creature saves rolled with the right auto-fails, Legendary Resistance, half-on-save damage, riders on success or failure, spell slots, concentration (including the creature's own concentration save when hit), and the player's own save requests.
- **Damage**: resistances and immunities through dnd5e's `applyDamage`, damage at 0 HP adding death-save failures, massive-damage death, creatures marked dead at 0 HP.
- **Ongoing effects**: start- or end-of-turn damage and the repeated save that ends an effect, run as turns change.
- **Exploration**: passive Perception against hidden triggers, searches, secret checks, traps and Region triggers, doors that pause the game when first opened, the world clock.
- **Town and rest**: coins with change, buying and selling (half price except trade goods, gems and art), identifying, giving items, and short or long rests.

## API

Everything is on `SoloDM` (also `game.modules.get("solo-dm-5e").api`). Creatures are named by token name.

| Area | Functions |
| --- | --- |
| State and movement | `sync`, `state`, `tok`, `distance`, `move`, `approach`, `reach`, `perceive`, `perceiveLines`, `markTerrain`, `terrainMap`, `setTargets`, `area`, `economy` |
| Combat | `attack` (alias `strike`), `reactionAttack`, `cast`, `use`, `save`, `legendaryResistance`, `deathSave`, `applyHeld`, `undoDamage`, `rollDamage`, `flat` |
| Conditions and turns | `condition`, `applyEffect`, `removeEffect`, `ongoing`, `prolong`, `endTurn`, `unpause`, `endEncounter`, `turn`, `resume`, `lastTurn`, `continueTurn` |
| Player's rolls | `requestRoll`, `waitForRoll`, `waitForInitiative`, `secret`, `passive` |
| Table and exploration | `clock`, `advance`, `post`, `narrate`, `mark`, `roll`, `search`, `explore`, `barrier`, `barrierHit`, `unseen`, `addTrigger`, `armRegion`, `addDetectAround`, `triggers`, `rearm`, `retire`, `removeTrigger`, `markDoorsSeen` |
| Hold and Go | `announce`, `holder`, `clearHold`, `installMacros` |
| Town and rest | `identify`, `sell`, `buy`, `give`, `coins`, `resources`, `rest` |

A whole creature turn runs in one call:

```js
await SoloDM.turn("Goblin Boss", [
  { approach: "Nell", with: "Scimitar" },
  { attack: "Nell", with: "Scimitar", onHit: ["prone"] },
  { disengage: true, as: "bonus" },
  { move: [4, 7], why: "back to the doorway" },
]);
```

Steps: `move`, `approach`, `attack`, `cast`, `use`, `save`, `effect`, `condition`, `ongoing`, `dash`, `disengage`, `dodge`, `actionSurge`, `say`. Any step can carry `ifHit: true` and `as: "action" | "bonus" | "free"`. Each function's comment in `scripts/solo-dm-5e.js` gives its options.

## Settings

World settings: apply the player's damage and healing to targeted creatures automatically, auto-roll creature saves against the player's spells, mark dead creatures, the chat-card relay and its file path, the reaction window's length, and pausing when a new door opens.

## Status

Version 0.1.0 is a first port. It was checked against the dnd5e 6.1.2 source, linted, and its grid, area, damage-parsing and coin logic is unit-tested (`node test/geometry.test.mjs`), but it has not yet been run in a live world. Expect some first-session fixes.

## Developing

The module script is built from `src/` (run in this folder): `cat src/0*.js > scripts/solo-dm-5e.js`. The package installer helper is the shared `tools/install-packages.js` at the repository root.

## Releasing a new version

Bump `version` in `dnd5e/module.json` and set `download` to `https://github.com/dreamsgon/foundry-solo-gm/releases/download/solo-dm-5e-v<version>/solo-dm-5e.zip`, then push to `main`. The "Release Solo DM Helpers 5E" workflow builds `solo-dm-5e.zip` (the module's files at the zip's root) and publishes a release tagged `solo-dm-5e-v<version>`. It is never marked as the latest release, so the PF2e module's manifest URL is unaffected.
