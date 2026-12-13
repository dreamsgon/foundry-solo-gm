# Fortune for Dragon Age (Foundry VTT module)

A heroic **Fortune** pool beside Health for the Dragon Age RPG on the `dragonage` (AGE System) game system. Fortune is luck and plot armour: a hero spends it to push a roll higher or to turn a hit into a near miss. The idea comes from the Fantasy AGE optional rule; this module keeps it **alongside** Health rather than replacing it.

Requires Foundry v14 and the `dragonage` system 0.30.0 or later. Works on its own; [Solo GM Helpers: Dragon Age](../dragonage-gm/README.md) lists each PC's Fortune in `SoloAGE.resources()` when both are active.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dragonage-fortune/module.json
```

Then enable **Fortune for Dragon Age** in the world's Manage Modules screen and set its world settings (below).

## What it does

- **On the sheet**: every player character (and, if the setting is on, every adversary) shows a Fortune box at the top of its sheet: the pool, a button to spend 1, and for the GM a button to add 1 and one to set this character's own maximum.
- **On test, attack and spell cards**: a **Spend Fortune** button for the character who rolled. The dialog lists what Fortune buys (from the settings) and posts a card with the cost and the result: a bonus re-totals the test against its TN and each target's Defense, a stunt point adds to the roll's stunt points.
- **On damage cards**: a **Shrug it off** button for each player character the card can hit. It buys back Health the hit took, at the setting's rate, and posts the spend.
- Every spend and gain is a chat card, so the table always sees what was paid.

## Settings

| Setting | Default | What it is |
| --- | --- | --- |
| Fortune maximum | `3 + @level` | A formula with the character's roll data (`@level`, `@cons`, `@will`, any ability key). A character's own maximum can be set on their sheet. |
| What Fortune buys on a test | +1 to the result for 2; +1 stunt point for 2 | A JSON list of `{"id", "label", "cost", "effect": "bonus" | "stunt" | "note", "amount", "repeat"}`. `note` options are posted for the GM to rule on. |
| Fortune per point of Health shrugged off | 1 | The cost of Shrug It Off. |
| Adversaries have Fortune too | off | |
| Mark the costs as placeholders | on | Shows a note in the spend dialog until the table's own costs are entered. |

**The defaults are placeholders.** They are not the Fantasy AGE rule; set the settings to your table's Fortune rule, then turn the placeholder note off.

## API

`DragonAgeFortune` (also `game.modules.get("dragonage-fortune").api`):

- `get(actor)` → `{name, value, max}`
- `gain(actor, n, {reason})` (negative to take away)
- `spend(actor, message, optionId, times)` on a test card
- `shrug(actor, health, {source})`
- `restore(actors?, {amount: "full" | n, reason})` (every party character when none are named), for a rest or a new session
- `setMax(actor, n | null)`
- `options()`

## Testing and releasing

`node test/fortune.test.mjs` runs the spend, price and pool logic. Bump `version` and `download` in `dragonage-fortune/module.json` and push to `main`: the "Release Fortune for Dragon Age" workflow publishes `dragonage-fortune.zip` (the same file name every release) on the tag `dragonage-fortune-v<version>`, never marked latest.
