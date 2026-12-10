# Delvebound art

Original painted art for the [Delvebound sheet](../delvebound/) and [Delvebound UI](../delvebound-ui/) modules. It
fills their art slots: theme emblems, the attribute marks on saving throws, the Hit Points, Magicka and Stamina marks,
the Tamrielic spell-school marks, and the birthsign plaques. Every image here was made for these modules with AI image
generation; none is taken from a game.

Any slot without an image yet keeps the modules' bundled icon (or, for birthsigns, the drawn constellation), so the
pack can grow a few images at a time.

| Included | Slot |
|---|---|
| Crowned dragon | Imperial theme emblem |
| Golden arm | Strength |
| Fireball and lightning | Destruction |
| The Warrior | Warrior birthsign |

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound-art/module.json
```

Then enable "Delvebound art" in the world's module list. It uses the module id `delvebound-art`, so it replaces a
game-art pack built with the sheet module's `tools/fetch-game-art.mjs`.

## Adding images

Put the image in `art/` named after its slot (for example `art/attribute-dex.webp`) and add the slot to `art.json`.
The slot names are in `delvebound/scripts/art.mjs` (`ART_SLOTS`). Emblems are 1024 × 1024; the rest are 512 × 512,
square, on a transparent background. Then bump `version` and the `download` URL in `module.json` and merge to main:
the `Release Delvebound art` workflow publishes it as a release tagged `delvebound-art-v<version>`, not marked latest.
