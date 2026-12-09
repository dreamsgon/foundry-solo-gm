# Solo GM Helpers (Foundry VTT module)

Helpers an AI GM uses to run creatures and keep state honest when GMing a solo Pathfinder 2e game through the Foundry API. Part of the Dungeon Turn solo-play kit.

Requires Foundry v14, the PF2e system, PF2e Toolbelt and PF2e Workbench. Item Piles is recommended.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://github.com/dreamsgon/foundry-solo-gm/releases/latest/download/module.json
```

## D&D 5E version

This repository also holds **Solo DM Helpers 5E** (module id `solo-dm-5e`), the same helpers for the dnd5e system, in the [`dnd5e`](dnd5e/) folder. The two modules install side by side. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dnd5e/module.json
```

See [dnd5e/README.md](dnd5e/README.md) for what it does and how it is released.

## Mass Effect 5e for dnd5e

This repository also holds **Mass Effect 5e for dnd5e** (module id `me5e-dnd5e`), a personal-use module that layers the Mass Effect 5e rules, sheets, gear, ships and compendiums onto the dnd5e system, in the [`me5e`](me5e/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/me5e/module.json
```

See [me5e/README.md](me5e/README.md) for what it does and how it is released.

## Releasing a new version

Bump `version` and the `download` URL in `module.json`, then create a GitHub release tagged `v<version>` with two assets: `module.json` and `solo-gm.zip` (the module's files at the zip's root).
