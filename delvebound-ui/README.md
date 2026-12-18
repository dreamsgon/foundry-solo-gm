# Delvebound UI for dnd5e (personal use)

The Delvebound themes for everything in Foundry that isn't a character sheet:

- **The interface:** scene controls, the players list, scene navigation, the hotbar, the sidebar tabs and every
  directory, the chat log and chat input, the main menu, context menus, tooltips, notifications, the pause banner
  and Foundry's own windows (settings, configs, popouts) and core document sheets (scenes, playlists, cards, folders,
  journals and the like).
- **dnd5e's windows:** the cast (activity usage) dialog, roll dialogs, short and long rest dialogs and dnd5e's other
  small windows.
- **Chat cards** with their dice rolls.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer. Works on its own.

## Themes

Imperial, Daedric, Dwemer, Daggerfall, Morrowind, Oblivion and Skyrim, each with its own Google Fonts (bundled, so
they work offline). With the **Delvebound (UESTRPG) for dnd5e** sheet module also on, this module follows that
module's "Sheet theme" and "Sheet fonts" settings and hides its own. Alone, pick them in Configure Settings →
Delvebound UI. "Theme the interface", "Theme dialogs" and "Theme chat cards" switch each part off.

## Art

Each theme has an emblem: it replaces Foundry's spinning pause icon and sits faintly at the foot of the sidebar.
Bundled stand-ins come from game-icons.net. The optional [Delvebound art](../delvebound-art/) pack swaps in original painted emblems.

## Chat input toolbar (v0.3.5)

The chat input's formatting toolbar keeps Foundry's own compact buttons (the sidebar button style no longer applies to
it), so it fits the sidebar. If the sidebar is narrower still, the toolbar scrolls sideways instead of being cut off.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/delvebound-ui/module.json
```

"Painted textures" (Configure Settings; the sheet module's setting when it is on) gives windows and the sidebar the
theme's painted page texture, made with the OpenAI image API. It never needs an art pack; the
optional [Delvebound art](../delvebound-art/) pack only swaps in painted emblems.
To release a new version, bump `version` and the `download` URL in `delvebound-ui/module.json` and merge to main.
The `Release Delvebound UI` workflow publishes it as a release tagged `delvebound-ui-v<version>`, not marked latest.
