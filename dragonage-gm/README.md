# Solo GM Helpers: Dragon Age (Foundry VTT module)

Helpers an AI GM (Claude, driving Foundry through the browser) uses to run creatures and keep state honest when running a solo **Dragon Age RPG** game on the `dragonage` (AGE System) game system through the Foundry API. Part of the Dungeon Turn solo-play kit.

This is the Dragon Age counterpart of [Solo GM Helpers](../README.md) (Pathfinder 2e) and [Solo DM Helpers 5E](../dnd5e/README.md), and lives in the same repository. It has its own module id (`solo-gm-dragonage`), its own flag scope and its own global (`SoloAGE`), so all of them can be installed in the same Foundry and each is only switched on in worlds of its own system. In a Dragon Age world it also answers to `SoloGM`, the name Dungeon Turn's documents use, when no other helper module has taken it.

Requires Foundry v14 and the `dragonage` system 0.30.0 or later. No other module is required. [Dragon Age UI](../dragonage-ui/README.md) is a good companion.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dragonage-gm/module.json
```

Then enable **Solo GM Helpers: Dragon Age** in the world's Manage Modules screen. Once in the world, run `SoloAGE.installMacros()` once from the GM's console to get the player's **Hold!** and **Go** macros. A party character Claude plays (a GM-run companion) is marked with `SoloAGE.companion("Name")`; every other party character is the player's.

## What it does

The `dragonage` system rolls tests, attacks, damage and spells, shows stunt pickers, applies damage through armor, runs dying and defeat at 0 Health and ends "until your next turn" effects. These helpers drive it for the creatures and cover what it leaves to the GM, so an AI GM can run a fair table:

- **Movement**: routes on the grid in yards (2 yards a square unless the scene says otherwise) around walls and hostile creatures, difficult terrain at double cost, Move, Run and Charge distances, half Speed when prone, standing up, and Press the Attack (the player is asked before their PC's pursuit is used).
- **Turn economy**: a major and a minor action, or two minor actions, tracked per turn and reported; Aim, Guard Up (before the major action), Defend, Prepare and Press the Attack as steps.
- **Attacks**: melee adjacency and ranged range bands (long range −2), the circumstances the system detects plus Charge, All-Out Attack's damage and Defense penalty, a reaction window the player can Hold before the roll, and undo.
- **Stunts**: stunt points only on a hit, spent through the system's own stunt resolver. Automatic choice follows the creature's favored stunts from its stat block, then sensible defaults (Pierce Armor only against real armor, Knock Prone only on a standing target). Lightning Attack's extra attack is made at once; Skirmish moves are carried out; any other stunt comes back as a line to resolve.
- **Spells**: casting through the system with mana, stunts such as Skillful Casting, each target's test against Spellpower (creatures roll their best option secretly, the player's PCs are asked for theirs and waited for), and the spell's effects and damage applied by who resisted.
- **Tests**: creature tests with their best focus, secret tests, opposed tests (ties to the higher Dragon Die, then the higher ability), and the player's tests through the system's request card, waited for in the same call.
- **Ongoing effects**: damage at the start or end of a creature's turns and the repeated test that ends an effect, run as turns change, for creatures and the player's PCs alike.
- **Exploration**: hidden things noticed with Perception (each PC's secret test is rolled when the trigger is placed, so the token stops at the edge only for a PC who notices), searches, traps and Region triggers, doors that pause the game when first opened, the world clock.
- **Town and rest**: gold, silver and copper with change, buying and selling (half the listed cost), giving items, breathers and rests through the system's recovery rules.
- **The player's own actions**: optionally, their weapon damage is applied to the creatures they hit, and creatures' tests against their spells are rolled and announced.

## API

Everything is on `SoloAGE` (also `game.modules.get("solo-gm-dragonage").api`). Creatures are named by token name.

| Area | Functions |
| --- | --- |
| State and movement | `sync`, `state`, `tok`, `distance`, `move`, `approach`, `reach`, `perceive`, `perceiveLines`, `markTerrain`, `terrainMap`, `setTargets`, `area`, `inArea`, `economy`, `pressTheAttack`, `companion` |
| Combat | `attack`, `cast`, `test`, `opposed`, `damage`, `heal`, `undoDamage`, `skirmish`, `spellResists` |
| Conditions and turns | `condition`, `applyEffect`, `removeEffect`, `ongoing`, `endTurn`, `unpause`, `endEncounter`, `turn`, `resume`, `lastTurn`, `continueTurn` |
| Player's rolls | `requestRoll`, `waitForRoll`, `ask`, `waitForInitiative`, `rollInitiative`, `secret` |
| Table and exploration | `clock`, `advance`, `post`, `narrate`, `mark`, `roll`, `search`, `explore`, `barrier`, `barrierHit`, `unseen`, `addTrigger`, `armRegion`, `addDetectAround`, `triggers`, `rearm`, `retire`, `removeTrigger`, `markDoorsSeen` |
| Hold and Go | `announce`, `holder`, `clearHold`, `installMacros` |
| Town and rest | `sell`, `buy`, `give`, `coins`, `resources`, `rest` |

A whole creature turn runs in one call:

```js
await SoloAGE.turn("Genlock Alpha", [
  { approach: "Duran" },
  { attack: "Duran", with: "Short Sword", stunts: "auto" },
]);

await SoloAGE.turn("Genlock Emissary", [
  { cast: "Winter's Grasp", targets: ["Duran"], onResist: "half" },
  { move: [4, 7], why: "back behind the pillar" },
]);
```

Steps: `move`, `approach`, `attack`, `cast`, `test`, `use`, `heal`, `defend`, `guardUp`, `aim`, `pressTheAttack`, `prepare`, `effect`, `condition`, `ongoing`, `say`. Any step can carry `ifHit: true` and `as: "major" | "minor" | "free"`. The turn ends itself and reports who is next, the board and, on the player's turn, what their PCs see. A step that cannot run as written stops the turn unended with a line saying why; `continueTurn` picks it up. Each function's comment in `scripts/solo-gm-dragonage.js` gives its options.

The player's tests in one call:

```js
await SoloAGE.ask("Duran", "Perception (Hearing)", { tn: 13, label: "Something in the dark" });
```

## Settings

World settings: apply the player's weapon damage to the creatures they hit (off by default), roll creatures' tests against the player's spells, yards per grid square, the reaction window's length, pausing when a new door opens, and an optional chat-card relay and its file path.

## Status

Version 0.1.x is a first port. `resources` includes each PC's Fortune when [Fortune for Dragon Age](../dragonage-fortune/README.md) is active. It was checked against the `dragonage` 0.30.0 source, linted, its grid, area, test-parsing, stunt-choice and money logic is unit-tested (`node test/geometry.test.mjs`), and a whole creature turn (move, attack with stunts, Lightning Attack, end of turn) runs against a stand-in for Foundry and the system (`node test/turn.test.mjs`). It has not yet been run in a live world. Expect some first-session fixes.

## Developing

The module script is built from `src/` (run in this folder): `cat src/0*.js > scripts/solo-gm-dragonage.js`. Then run the tests above.

The module carries no rulebook text: stunt names and costs, spell tests and rules come from the installed `dragonage` system at run time.

## Releasing

Bump `version` in `dragonage-gm/module.json` and set `download` to `https://github.com/dreamsgon/foundry-solo-gm/releases/download/solo-gm-dragonage-v<version>/solo-gm-dragonage.zip`, then push to `main`. The "Release Solo GM Helpers Dragon Age" workflow builds `solo-gm-dragonage.zip` (the module's files at the zip's root; the same file name in every release) and publishes a release tagged `solo-gm-dragonage-v<version>`. It is never marked as the latest release, so the PF2e module's manifest URL is unaffected.
