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

## Mass Effect 5e UI for dnd5e

**Mass Effect 5e UI for dnd5e** (module id `me5e-ui`) gives Foundry's interface, dnd5e's cast, roll and rest dialogs, and chat cards the Mass Effect 5e holo look, in the [`me5e-ui`](me5e-ui/) folder. It works alone and follows the ME5e sheet module's theme when both are on. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/me5e-ui/module.json
```

## Gestalt Characters for dnd5e

**Gestalt Characters for dnd5e** (module id `gestalt-dnd5e`) lets dnd5e characters play two classes at once, levelling together, after the Gestalt 5e homebrew: gestalt level, hit points from the larger hit die, spell slots from the stronger caster, the second class's proficiencies, Level Up Both, and variant rules. It is in the [`gestalt`](gestalt/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/gestalt/module.json
```

## Charactermancer for dnd5e

**Charactermancer for dnd5e** (module id `charactermancer-dnd5e`) is the Mass Effect 5e and Delvebound step-by-step character builder and on-sheet Level Up, for plain D&D 5e: species, class, background, ability scores, starting gear and money and story from dnd5e's 2024 or 2014 compendiums (and any others), then dnd5e's own advancement windows and new spells. With Gestalt Characters on, Level Up adds gestalt classes and has Level Up Both. It is in the [`charactermancer`](charactermancer/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/charactermancer/module.json
```

## Delvebound (UESTRPG) for dnd5e

**Delvebound (UESTRPG) for dnd5e** (module id `delvebound-dnd5e`) layers the UESTRPG / Delvebound rules onto dnd5e, with Tamriel attribute names, magicka instead of spell slots, birthsigns and a themed character sheet, in the [`delvebound`](delvebound/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound/module.json
```

See [delvebound/README.md](delvebound/README.md) for what it does and how it is released. The optional [Delvebound art](delvebound-art/) pack of original painted art installs with its own manifest URL, `https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound-art/module.json`. The games' own art is not published here; the module ships `tools/fetch-game-art.mjs`, which builds a personal pack on your own computer (see that README's "Game art pack" section).

## Delvebound UI for dnd5e

**Delvebound UI for dnd5e** (module id `delvebound-ui`) gives Foundry's interface, dnd5e's dialogs and chat cards the Delvebound Elder Scrolls themes, in the [`delvebound-ui`](delvebound-ui/) folder. It works alone and follows the Delvebound sheet module's theme when both are on. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound-ui/module.json
```

## Wands & Wizards for dnd5e

**Wands & Wizards** (module id `wands-and-wizards`) is a wizarding character sheet for dnd5e with the Wands & Wizards houses, casting styles, schools, spells, potions, wand traits and pets, an optional Witches & Snitches set, homebrew, and *The Seven Years*, a levels 1-20 campaign with its NPCs and lore, in the [`wands-and-wizards`](wands-and-wizards/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/wands-and-wizards/module.json
```

See [wands-and-wizards/README.md](wands-and-wizards/README.md) for what it does and how it is released.

## Wands & Wizards UI

**Wands & Wizards UI** (module id `wands-and-wizards-ui`) gives Foundry's interface and dnd5e chat cards a parchment or dark-leather look in house colours, in the [`wands-and-wizards-ui`](wands-and-wizards-ui/) folder. It works alone or with the sheet module. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/wands-and-wizards-ui/module.json
```

## Dragon Age UI

**Dragon Age UI** (module id `dragonage-ui`) styles Foundry's windows, interface and chat after each Dragon Age game: Origins, Dragon Age II, Inquisition and The Veilguard, each in light and dark. It is in the [`dragonage-ui`](dragonage-ui/) folder and is for the Dragon Age RPG (`dragonage`) game system, which is installed separately. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dragonage-ui/module.json
```

## Dragon Age version

**Solo GM Helpers: Dragon Age** (module id `solo-gm-dragonage`) is the same set of helpers for the Dragon Age RPG (`dragonage` AGE system), in the [`dragonage-gm`](dragonage-gm/) folder. It installs side by side with the others. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dragonage-gm/module.json
```

See [dragonage-gm/README.md](dragonage-gm/README.md) for what it does and how it is released.

## Fortune for Dragon Age

**Fortune for Dragon Age** (module id `dragonage-fortune`) adds a heroic Fortune pool beside Health for the `dragonage` system: on the sheet, spent from test and damage cards, every spend logged in chat. It is in the [`dragonage-fortune`](dragonage-fortune/) folder. Its manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/dragonage-fortune/module.json
```

## Hogwarts Journeys for Foundry VTT

Explore Hogwarts, its grounds and Hogsmeade across 60 scenes with 164 two-way routes, including 12 GM-controlled passages.

[Download the full pack and offline GM atlas](https://github.com/dreamsgon/foundry-solo-gm/releases/download/hogwarts-journeys-v1.1.0/Hogwarts-Journeys.zip) · [Setup guide (PDF)](https://github.com/dreamsgon/foundry-solo-gm/releases/download/hogwarts-journeys-v1.1.0/Setup.Guide.pdf)

To install just the module, paste this manifest URL into Foundry’s **Install Module** window.

```
https://github.com/dreamsgon/foundry-solo-gm/releases/download/hogwarts-journeys-v1.1.0/module.json
```

Enable the module and browse **Compendium Packs → Hogwarts Journeys**. Nine Scene packs let you drag individual maps into your world. Nothing imports automatically.

For linked travel, click **Hogwarts Journeys** in the sidebar or run **Open installer** from the Installer pack. Choose **Three-scene test**, a larger area, or **Link existing world scenes only** for manual imports. Routes connect when both maps are present.

**Upgrading from 1.0?** Back up your world, reinstall using the manifest above and keep your existing scenes. Use the link-only option to reconnect them. The maps include grids and travel regions. Walls and dynamic lighting are omitted. For private table use. Artwork credits are in the guide.

## Foundry GM MCP server

**Foundry GM MCP server** (in the [`foundry-mcp`](foundry-mcp/) folder) is not a Foundry module but an MCP server: it lets an AI GM such as Claude read new play-by-post posts, reply in chat or journals, upload maps as scenes, move tokens and roll dice in a Foundry world, through a headless GM client, with nobody's browser open. See [foundry-mcp/README.md](foundry-mcp/README.md) for setup.

## Releasing a new version

Bump `version` and the `download` URL in `module.json`, then create a GitHub release tagged `v<version>` with two assets: `module.json` and `solo-gm.zip` (the module's files at the zip's root).
