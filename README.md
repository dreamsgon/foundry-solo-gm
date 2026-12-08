# Solo GM Helpers (Foundry VTT module)

Helpers an AI GM uses to run creatures and keep state honest when GMing a solo Pathfinder 2e game through the Foundry API. Part of the Dungeon Turn solo-play kit.

Requires Foundry v14, the PF2e system, PF2e Toolbelt and PF2e Workbench. Item Piles is recommended.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://github.com/dreamsgon/foundry-solo-gm/releases/latest/download/module.json
```

## Releasing a new version

Bump `version` and the `download` URL in `module.json`, then create a GitHub release tagged `v<version>` with two assets: `module.json` and `solo-gm.zip` (the module's files at the zip's root).
