# Charactermancer for dnd5e

A step-by-step character builder and an on-sheet Level Up for Foundry's dnd5e system. It is the same Charactermancer
the Mass Effect 5e and Delvebound modules carry, set up for plain D&D 5e. Personal use.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer. **Works with:** Gestalt Characters for dnd5e (`gestalt-dnd5e`).

## Making a character

Click **Charactermancer** at the top of the Actors sidebar (or open a blank character's sheet menu, the three dots in
its title bar). The steps:

1. **Identity:** name, portrait, token, starting level and the details on the sheet's Biography.
2. **Species**, 3. **Class**, 4. **Background:** pick from a searchable list with each one's description.
5. **Abilities:** standard array, point buy, rolling (4d6, drop the lowest) or typing them in.
6. **Equipment:** the class's and background's starting equipment with their choices, or their gold instead, and a
   shop for spending what's left.
7. **Story:** personality, ideals, bonds, flaws and backstory.
8. **Review**, then **Create Character**.

Create makes the character and hands each pick to dnd5e's own advancement windows, so skills, feats, ability score
increases, subclasses, hit points and features are chosen exactly as when dropping the item on a sheet. Afterwards it
offers the class's cantrips and spells, limited to what the class allows (classes that choose spells in their own
advancement, skip this).

## Levelling up

**Level Up** in a character's sheet menu (the three dots in its title bar) shows the character's level and XP, a
button to level each class, and **Add a class** to multiclass. dnd5e's level-up window makes the choices, then the
Charactermancer offers any new spells.

**Gestalt characters:** with the Gestalt Characters module on, adding a class asks whether it is a multiclass or a
gestalt class, and gestalt characters get **Level Up Both** and **Catch Up**. Gestalt works without the
Charactermancer too: drag a second class onto the sheet, or tick "Gestalt character" in the sheet's Special Traits.

## Settings (Configure Settings → Charactermancer for dnd5e)

- **Rules:** list species, classes, backgrounds and gear from dnd5e's 2024 compendiums (SRD 5.2), the 2014 ones
  (SRD 5.1), or both. Content from the Player's Handbook module is listed too when it's installed.
- **Include other compendiums:** also list everything in the world's other Item compendiums (other modules and your
  own). The window's **Show other compendiums** switch hides them for a moment.

Items in the world's Items sidebar are always listed.

In a world running Mass Effect 5e or Delvebound, those modules' own Charactermancer is used instead and this one
stays hidden.

## Macro

`game.modules.get("charactermancer-dnd5e").api.openCharactermancer(actor?)`: no actor to make a new character, a
character to level it up.

## Install

Manifest URL: `https://raw.githubusercontent.com/dreamsgon/foundry-solo-gm/main/charactermancer/module.json`
