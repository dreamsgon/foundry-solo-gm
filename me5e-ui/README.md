# Mass Effect 5e UI for dnd5e (personal use)

The Mass Effect 5e holo look for everything in Foundry that isn't an actor or item sheet:

- **The interface:** scene controls, the players list, scene navigation, the hotbar, the sidebar tabs and every
  directory, the chat log and chat input, the combat tracker, the main menu, context menus, tooltips,
  notifications, the pause screen (a spinning holo ring) and Foundry's own windows (settings, configs, popouts).
- **dnd5e's windows:** the cast/use dialog, roll dialogs, short and long rest dialogs and dnd5e's other small windows.
- **Chat cards** with their dice rolls. Criticals glow green, fumbles red.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer. Works on its own.

## Themes

Alliance, Paragon and Renegade (the ME5e sheet themes) plus Asari, Krogan, Turian, Salarian, Quarian, Geth, Cerberus
and Amalgamate (the sheet module's Sheet Colors presets). With **Mass Effect 5e for dnd5e** also on:

- "Match the ME5e sheet theme" (the default) follows that module's "Mass Effect sheet theme".
- "Match the Mission Computer" fonts uses the fonts picked in the Mission Computer's configuration.
- "Chat cards use character colours": each character's chat cards take the Sheet Colors picked on its sheet.

Fonts: Orbitron and Archivo (bundled, SIL Open Font License; licences in `fonts/`), or Roboto Condensed like the sheets.
"Theme the interface", "Theme dialogs" and "Theme chat cards" switch each part off. ME5e's own sheets and the
Mission Computer keep their own styles.

## Chat input toolbar (v0.1.2)

The chat input's formatting toolbar keeps Foundry's own compact buttons (the sidebar button style no longer applies to
it), so it fits the sidebar. If the sidebar is narrower still, the toolbar scrolls sideways instead of being cut off.

## Install

In Foundry's setup screen: Add-on Modules → Install Module → paste this manifest URL:

```
https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/me5e-ui/module.json
```

To release a new version, bump `version` and the `download` URL in `me5e-ui/module.json` and merge to main. The
`Release Mass Effect 5e UI` workflow publishes it as a release tagged `me5e-ui-v<version>`, not marked latest.
