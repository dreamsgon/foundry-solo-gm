# Mass Effect 5e for dnd5e (personal use)

A Foundry VTT module that layers the [Mass Effect 5e](https://n7.world/) rules on top of the official
`dnd5e` system. It keeps the normal 5e sheets and adds the ME5e pieces on top of them.

**Requires:** Foundry VTT v14, dnd5e 6.0 or newer.

## What iteration 1 does

| Area | What changes |
| --- | --- |
| Skills | Adds Electronics, Engineering, Science (Int) and Vehicle Handling (Dex). Removes Animal Handling, Arcana, Nature and Religion. |
| Weapons | Types and proficiencies become Assault Rifle, Heavy Pistol, SMG, Shotgun, Sniper Rifle, Melee. Adds the properties Arc, Burst Fire, Double Tap, Hip Fire, Recoil, Silent and **Bypasses Shields**. |
| Heat | Weapon sheets get a **Heat** section. Each attack roll uses 1 heat, and attacks are blocked at 0. **Reload** (on the weapon sheet or the inventory right-click menu) uses one Thermal Clip and refills the heat. With the world setting **Heat mode: Overheating** there are no clips, and the button becomes **Vent**, which uses an action. |
| Thermal clips | New ammunition subtype "Thermal Clip". Anything with that subtype, or "Thermal Clip" in its name, works for reloading. |
| Shields | A Shields bar under HP. Equipped equipment with shield values sets max and regen; otherwise you type them in (handy for NPCs). Damage hits shields first. Melee weapon attacks and anything with Bypasses Shields skip them. Lightning is doubled against shields and the overflow is halved, per the rules. |
| Shield regen | The battery button starts regenerating (after Hide, Dodge, Disengage or full cover). At the start of that creature's next turn it gains its regen if it took no damage, and keeps going each turn. Outside combat, after combat ends, and on any rest, shields refill. |
| Barrier | For Adepts, Sentinels and Vanguards (matched by class identifier), a Barrier Ticks bar with the class's tick count and uses per short rest. While ticks remain, each hit rolls 1d8, removes a tick and reduces the damage before shields. |
| Tech points | For Engineers and Infiltrators, a Tech Points bar with max from the class tables and the per-power limit. Refills on a long rest. |
| Conditions | Primed (Force, Necrotic, Fire, Cold, Lightning), Lifted, Frozen, Indoctrinated, Targeting. |
| Currency | Credits only. |

Class detection uses the class item's **Identifier** (`adept`, `engineer`, `infiltrator`, `sentinel`, `soldier`, `vanguard`).

## Install (local)

Copy this folder to `{Foundry user data}/Data/modules/me5e-dnd5e`, restart Foundry, and enable
"Mass Effect 5e for dnd5e" in a dnd5e world.

## Macro API

```js
const api = game.modules.get("me5e-dnd5e").api;
api.activateBarrier(actor);
api.startShieldRecharge(actor);
api.reloadWeapon(item);
```

## Planned next

- Importer for n7.world classes, species, powers, weapons and armor into compendiums.
- Power slots for biotic classes, and tech point casting from the spell dialog.
- Burst fire (3 heat), armor placements (head/chest/arms/legs), primer/detonator automation.

Rules content is from Mass Effect 5e by Luke Aeschleman and Hugh Thompson (n7.world). This is a
private, non-distributed fan project.

## Iteration 3 additions

- **Badges** re-drawn as holo shapes: hex level badge, angular AC shield, hex lozenges, diamond pips, chamfered ability scores, orange diamond inspiration.
- **Reputation**: Paragon and Renegade bars (0-100 each) in the character sidebar.
- **Optional trackers**: tick "Barrier" or "Tech Points" on the Combat tab for characters or NPCs that have them without the class (species, feats, enemies). Manual max ticks and uses per short rest.
- **ME5e Classes compendium**: the 6 classes and 18 subclasses from n7.world with hit dice, saves, skill and weapon choices, ASIs, subclass level, scale values (barrier, tech points, cantrips, powers known, sneak attack...) and all 170 class/subclass features as items granted by level.

Rebuild the compendium with:

```
node tools/build-classes.mjs <path to masseffect-5e-data clone> <node_modules dir with front-matter, markdown-it, @foundryvtt/foundryvtt-cli>
```

## Compendiums (v0.7)

Under **Mass Effect 5e** in the Compendium tab:

- **Official**: *Classes & Features* (the 6 core classes, their 18 core subclasses and every feature) and *Powers* (81 powers).
- **Homebrew Extras**: *Homebrew Classes & Features* (Experiment, Explorer, Musician, Tracker, plus the 47 community subclasses credited "by <author>" on n7.world) and *Homebrew Powers* (4).

Powers are dnd5e spells with the new power types Biotic, Tech and Combat. Rebuild with `tools/build-classes.mjs` and `tools/build-powers.mjs`.

## Powers (v0.9)

- dnd5e "Spells" are shown as **Powers** throughout (lang/en-powers.json, built by `tools/build-lang.mjs`).
- Adept, Vanguard, Explorer and the Experiment's Biotic subclass use their own ME5e power slot tables.
- Sentinels use pact-style slots from the Sentinel table.
- Engineer, Infiltrator, Musician, Tracker and Engi-Knight cast with **tech points**: a power costs points equal to its
  level, can't go over the tech point limit, and refills on a long rest.
- The tables are generated into `scripts/powercasting-data.mjs` by `tools/build-classes.mjs`.
- Not automated yet: casting tech powers at a higher level, multiclass slot conversion, and advanced power versions.

## Feats, Backgrounds and Tools (v0.10)

- **Feats** (75): General and Species folders. Ability increases, proficiencies, saves and expertise choices are
  advancements; flat bonuses (initiative, speed, senses, HP per level, AC, passive scores) are active effects; feats
  with an action, bonus action or reaction get an activity and their uses. PHB-reference feats show the n7.world summary.
- **Backgrounds** (16): skill and tool proficiencies, starting credits, and a specialty choice (Artisan trades,
  Criminal specialties, Scholar fields) from the Specialties folder.
- **Tools** (20): ME5e kits and starship systems, which replace the D&D tool list in `CONFIG.DND5E.tools`.
- Built by `tools/build-feats-backgrounds.mjs` from the rendered docs in the data repo.

## Mission Computer scenes (v0.26)

- **Every part is a scene.** The ME5e Scenes compendium (Mass Effect 5e folder) has a "Mission Computer" folder with four scenes: **Landing Page** (the menu), **Squad**, **Ship** and **Galaxy Map**. Import them (Import All works) and they show up in the scene navigation bar like any other scene, so anyone can jump to any part at any time.
- **It sits inside the scene.** Foundry's sidebar, scene navigation, controls and hotbar stay on top and usable; the Mission Computer fills the canvas area between them and resizes when the sidebar opens or closes.
- **Moving around.** Menu buttons for Squad, Ship and Galaxy Map switch to those scenes; Back on a page returns to the Landing Page scene; Resume goes to the active play scene (or the first play scene in the navigation bar). If a part has no scene, it opens in place as before.
- **Your own scenes.** In any scene's configuration, "Mission Computer scene" picks which part it shows (or none). Give it a background image or music like any other scene. A scene named "Landing Page" shows the menu automatically. These scenes are made viewable by players automatically.
- **Shortcuts.** Shift+M and the Esc menu entry jump to the Landing Page scene (and from there back to your play scene). Without a Landing Page scene, they open the Mission Computer over the screen as before. "Also show the Mission Computer on login" is off by default.

## More Mission Computer customization (v0.25)

- **Customize from anywhere.** As GM, the sliders button at the bottom left of the menu, and the Customize button on the Squad and Ship pages, open the settings at the right tab.
- **Menu layout.** Show or hide the greeting line, the center hub, the rotating rings and the tips bar, and turn animations off.
- **Squad.** Keep it automatic, or pick exactly who's in the squad (NPC companions too) and in what order. Give anyone a role or title ("Squad leader", "Ship's medic"), use token art instead of character art, show only proficient skills, and hide any panel (vitals, abilities, skills, loadout, sheet buttons). The remaining panels stretch to fill the space.
- **Ship.** Pick which ships are listed and their order, give each a tagline and its own picture, and hide any panel (status, specifications, weapons, systems).
- **Galaxy Map.** In Edit Map, Map Settings sets the map's title, galaxy tint, star count, number of spiral arms, core glow, rings, lane style (dashed, solid or hidden), when labels show (always, on hover, or never), label size, and the party-marker text. Each location can have a size, a label side and its own icon image. Add Regions (soft colored areas like "Terminus Space") and drag them around. Export the map to a file, import one, clear it, or reset to the default.

## Customizable Mission Computer, Pages and Sheet Colors (v0.24)

- **Customize it.** Game Settings > Configure Settings > Mass Effect 5e > Mission Computer > Customize (GM only). Change the title, the player and GM greetings (`{name}` is the character's name), the second line (ship or crew name), five colors with presets (Alliance, Paragon, Renegade, Cerberus, Geth, Biotic, Emerald), the two fonts, a backdrop image, the rotating tips, and what each of the 12 buttons says and does. A button can open a page, a compendium, a sidebar tab, or any document you drop onto its row (journal, scene, macro, actor, roll table...), or be hidden.
- **Squad page.** The party (or every player character), with portrait, species, class, background, health, shields, XP, AC, initiative, proficiency, speed, tech points or barrier, credits, abilities, skills and equipped loadout, plus buttons into the full sheet. Players need Observer access to see someone else's full file.
- **Ship page.** Your ships (vehicle actors), with the GM's primary ship first: hull and shield bars, AC, class, type, speed, range, crew, cargo, weapons and systems.
- **Galaxy Map page.** A star map with about twenty clusters and mass relay lanes, and a marker for where the party is. The GM can press Edit Map to add, move, link, hide or delete locations, set the party's location, attach a scene or journal by dropping it on a marker, or use a custom background image. Players see a read-only map without hidden locations.
- **Sheet Colors.** On any character, NPC or vehicle sheet you own, open the header menu and choose Sheet Colors to pick a main, highlight, positive and background color, or a preset (Alliance, Paragon, Renegade, Asari, Krogan, Turian, Salarian, Quarian, Geth, Cerberus, Amalgamate). Everyone who opens that sheet sees the colors; each user can turn this off with "Show custom sheet colors".

## Mission Computer and Colors (v0.21)

- **Mission Computer.** A full-screen landing menu inspired by the classic pause-menu layout (original art, CSS only). It opens on login (client setting "Show Mission Computer on login"), with Shift+M, from the Esc menu, or with `api.openMissionComputer()`.
  - Codex, Journal, Squad, Map, Equipment, Resume, Rules, Ship (Starship Operations), Options, Log Out, Mod Settings and Photo Mode. Photo Mode hides the UI; press Shift+M to bring it back.
  - Arrow keys move between buttons, Enter picks, Esc closes. A tip bar rotates ME5e play tips.
- **v0.22: cleaner Mission Computer.** Glassy angled panels around a central hub, closer to the original pause-menu feel, with smooth hover selection.
- **v0.23: orange selection and new fonts.** The selected or hovered panel turns orange with a pale rim and dark text. Titles and buttons use Orbitron and body text uses Archivo. Both fonts are bundled in `fonts/` under the SIL Open Font License 1.1 (license texts beside them), and are also offered in Foundry's text and journal font lists.
- **Landing Page scenes.** Any scene named "Landing Page", or with "Landing Page (Mission Computer)" ticked in its Scene configuration, shows the Mission Computer whenever it is viewed. A ready-made Landing Page scene is in the ME5e Scenes compendium.
- **Colors.** Blue stays the main color, with green for good or ready states (proficiency, active toggles, hit dice, credits, Paragade) and orange for highlights, heat, XP and section icons. dnd5e's leftover orange and crimson are recolored.
- **Fixes.** Ability save labels and the powercasting badge no longer show raw HTML. The dnd5e ampersand logo is replaced with a holo divider. Tables in descriptions have blue headers. Vehicle weapons that force a save show the save instead of "[[/attack extended]]", and vehicle weapons have ranges.

## Shields, Tech Upcasting, Monsters and the Amalgamates (v0.20)

- **Shields on tokens.** Every character, NPC and vehicle now has a derived `attributes.shields` value, so you can pick it as a token bar. Bestiary NPCs and vehicles with shields already show it as their second bar, and new actors default to it. Editing the bar from the token HUD changes the shield points. For existing actors and tokens, set Bar 2 to "attributes.shields" in token settings. The value is also available in roll formulas as `@attributes.shields.value`.
- **Tech power upcasting.** When an Engineer, Infiltrator, Musician, Tracker or Engi-Knight casts a tech power, the usage dialog lists every level they can cast it at, with its tech point cost and what's left. Levels above their tech point limit or remaining points are greyed out. Picking a higher level scales the power and spends that many points.
- **Amalgamates (Zxlth'rk).** A new homebrew species: a cultivated-biotech people whose minds join into the Confluence.
  - Homebrew Species compendium: Amalgamate and Amalgamate (Synthmorph) species, their traits (Panoramic Sight, Chitin Plating, Adaptive Skin, Resonance, Many Voices, Bioluminescence, Synthmorph Frame), and the K'thara Pod.
  - Homebrew Codex compendium: a codex entry covering biology, the Confluence, communication, homeworld, technology, food and open questions.
  - Three grown weapons in Signature Weapons, and the Amalgamate Seedship and Pollen Skiff in Vehicles.
- **Expanded Bestiary (Headcanon)** compendium: 60 new NPCs for creatures and foes without an official stat block. It covers kett, Remnant, Andromeda wildlife and factions, Milky Way militaries, mercenaries, extra Reaper forces and wildlife, plus the Quillari, Dhorrun, Ossurans, Vethrin and Amalgamates. Stats follow the ME5e CR benchmark table.

## Primers, Vehicles and Ships (v0.19)

- **Primers and detonations.** Powers flagged as primers or detonators now track the combo for you.
  - *Automatic* (default): when a priming power hits (or its target fails the save), the target gets the matching Primed condition. When a detonating power hits a primed target, every primed condition on it goes off: a chat card shows the effect with damage and save buttons, and the conditions are removed. Lifted counts as primed (force) and Frozen as primed (cold).
  - *Manual*: using a primer or detonator posts a card with Prime and Detonate buttons for each targeted creature.
  - *Off*: nothing happens, as the optional rule allows.
  - Settings: "Primer and detonation automation" (Off, Manual, Automatic) and "Roll detonation damage automatically". Players can prime creatures they don't own while a GM is connected. The module API exposes `comboOf(item)`.
- **Vehicles** compendium: 21 vehicle actors (ground vehicles, shuttles and fighters, starships, Reaper and Collector craft) with stations, siege weapons and shields. Weapon attacks roll from the vehicle with no bonus, so add the crew member's attack bonus in the roll dialog.
- **Ship Upgrades** compendium: 41 vehicle upgrades. Heavy armor, thrusters and multicore shielding apply effects; the rest are described.
- **Ship Facilities** compendium: 23 dnd5e Bastion facilities re-skinned as ship compartments (crew quarters, med bay, armory, fabricator, drive core room, war room and more), so your ship can be your Bastion.
- **Starship Operations** journal: crew roles, ship actions, power routing and heat, critical systems, travel and relays, and the ship as home base. Inspired by SW5E's starship rules but written fresh.
- **Signature Weapons (Headcanon)** compendium (Homebrew Extras): 79 weapons that give each species a few weapons of its own, so aliens aren't stuck with human gear. It covers every playable species, lore-only peoples (rachni, raloi, Inusannon and Leviathan relics, Remnant, keepers), and four invented peoples with short culture notes: the wind-borne Quillari, the deep-trench Dhorrun, the crystalline Ossurans and the light-speaking Vethrin. Every entry is marked as headcanon in its description.

## Matching Sheets and Power Lists (v0.18)

- **NPC sheet** now uses the character layout: round ringed portrait, AC hex with legendary pips beside it,
  initiative / speed / proficiency hexes, HP / shields / barrier meters, the name and CR hex across the top,
  the six ability cards (with rollable saves), and text tabs. Trait lists sit under the card.
- **Vehicle, group, encounter and faction sheets** get the same holo theme (round portraits, ME5e name font,
  framed panels, text tabs). The vehicle HP bar fills from the vehicle's HP. The "Theme other sheets" setting
  turns this and the item theme off.
- **Power Lists** compendium: one list per class, registered with dnd5e so class power browsing works.
- Fixes: NPC abilities that showed "(true/Day)" now show the real uses; the Turian edge grants Thulium Skin.
- **Starting equipment (v0.18.1)**: every class (official and homebrew) offers its ME5e starting gear when you
  take it at 1st level: one pick from each weapon line, the armor choice, and Cook's Utensils for the Tracker.
  Backgrounds already add their starting credits.

## Deep Lore and Lore-Nod Items (v0.17)

- **Codex: Species Cultures**: everyday life, customs and taboos for each major species. **Side Stories and
  Expansions**: the comics (Redemption, Evolution, Invasion, Foundation, Homeworlds, Discovery), the Paragon Lost
  anime and the story DLC (Overlord, Kasumi, Lair of the Shadow Broker, Arrival, Leviathan, Omega, Citadel).
  More novels pages, and deeper Andromeda pages (Pathfinders and SAM, the Scourge, Remnant vaults, the Archon,
  the Roekaar).
- **Lore-nod items** (35) in Tech, Implants and Ops Packs, Artifacts and Relics, and Keepsakes and Curios. Each
  has a working effect where it makes sense (shield bonuses, saves, heals, power bonuses) and a lore note saying
  what it nods to. These effects are homebrew, not ME5e rules.
- **Tables**: Prothean Finds, Reaper War Events, Shady Merchant Wares.
- All lore text is written in this module's own words.

## Extranet News and the Novels (v0.16)

- **Codex: Extranet News, 2185**: the storylines running in the Cerberus Daily News (the Garvug corporate
  occupation, the Taetrus war, the Omega gang war, medicine and science, crime, the Belan comet, entertainment), each
  with an adventure hook. **From the Novels and Comics**: Sidon, Grissom Academy and the Ascension Project, Cerberus
  experiments, the Shanxi incident, the Nexus uprising, the Hyperion and the quarian ark.
- New lore items (Reversal, Eupulmos inhaler, psyotics, Nekyia Corridor, Blasto vids, Lucky-88) and tables
  (Extranet Headlines 2185, Corporations).

## Lore (v0.15)

- **Codex** (8 journals, written for this module): the galaxy and its places, governments and organizations,
  technology, ships, a timeline with advice on picking an era, Andromeda, manufacturers (with the module's weapons each
  one makes) and the cost of living.
- **Lore Items** (40): food and drinks (dextro and levo), street drugs such as red sand and hallex, datapads, OSDs,
  credit chits, eezo shards, Prothean artifacts and mineral samples. Ryncol, red sand, hallex and Minagen X3 have
  simple homebrew effects you can apply from the item.
- **Roll Tables** (20): names for asari, turian, salarian, krogan, quarian (plus Migrant Fleet ships), drell,
  batarian, human, volus and elcor; planet type, gravity and points of interest; mission hooks and complications;
  galactic news; bar, club and ship names; salvage finds; street rumors.
- Built by `tools/build-lore.mjs` from `tools/lore-data.mjs`.

## Species, Bestiary, Class Options and Rules (v0.14)

- **Species** (26 species and variants): size, speed, ability increases, traits granted on drop, and the subspecies
  choice (Military Doctrine, Life Stage, Mobile Platform, Hardware, Adaptation, Avatar, Exaltation...). Traits carry
  resistances, senses, natural armor, natural weapons, proficiency and expertise choices, and their powers. Kett pick
  an Exalted Lineage (58).
- **Bestiary** (103 NPCs): abilities, saves, skills, AC, HP, speeds, senses, resistances and immunities, CR, shields,
  their ME5e weapons, natural attacks, save actions with DC, damage and area read from the text, innate powers,
  reactions and legendary actions. New creature types: Organic, Synthetic, Synthetic-Organic.
- **Class Options** (170): fighting styles, biotic maneuvers, commands, training regimens, augments, sneak toxins,
  tracker affinities, metabiotics, primers, bastion tactics, premium genetics and reputation benefits. 59 class
  features now open a choice from the right list when you level up.
- **Rules**: the Player's Manual (11 chapters), Conditions, Vehicles & Starships, Ship Upgrades and GM guides as
  journals. ME5e condition tooltips link to their rules page.
- Build order: `build-classes.mjs`, `build-species.mjs`, `build-class-options.mjs`, `build-bestiary.mjs` (after the
  items and powers builders), `build-rules.mjs`.

## Sheet (v0.13)

- **Desolas layout:** name, class line, level hex and XP bar across the top; the six ability cards (modifier, score,
  save bonus and a proficiency dot) show on every tab; tabs run across the top (icons only on narrow windows).
- **Sidebar:** portrait with Paragon/Renegade arcs, AC shield, Initiative/Speed/Proficiency lozenges, inspiration
  diamond, HP, shields, barrier, tech and hit-dice meters, reputation and favorites.
- **Combat tab:** shields, barrier and tech panels; a weapons table (equip toggle, type, property and mod chips, to hit,
  damage, range, heat pips, Fire, Burst/Double Tap buttons, Reload or Vent, Install Mod); weapon slots, heat mode and
  thermal clips; armor by slot (head, chest, arms, legs) with weight, AC, shields, mods, Dex cap, Strength and stealth;
  powercasting slots, DC and attack; grenades, medi-gel, omni-gel and clips with Use buttons; combat statuses.
- **Frames:** outlined shapes and panels are drawn with two layers, so cut corners keep an unbroken outline.
- **Item sheets** get the same theme (setting *Theme item sheets*, on by default). Themes: Alliance, Paragon,
  Renegade.

## Items (v0.11)

- **Official:** Weapons (108, heat on each gun), Armor (123 pieces with set bonuses), Gear (grenades and mines I-X,
  medi-gel, thermal clips, heavy weapons, omni-tool programs, shield generators, riot shield, games) and Mods (115).
- **Mix & match armor:** armor pieces are equipment typed Head, Chest, Arms, Legs or Body. Equipped pieces set AC from
  the ME5e table (10 + pieces + Dex, max +2 with medium, none with heavy), apply the Strength speed penalty and
  stealth disadvantage, and add their shields.
- **Homebrew Items (ME1 Arsenal, v0.12):** the original Mass Effect 1 armory, converted. All 67 ME1 weapon models
  (pistols, shotguns, assault rifles, sniper rifles, including Spectre HMW gear) at tiers I-X, every ME1 light, medium
  and heavy body armor at tiers I-X, and the ME1 upgrades: 17 ammo types, 13 weapon upgrades, 22 armor upgrades and 5
  grenade upgrades. Stats are converted from each model's ME1 damage, overheat and accuracy (see `tools/me1-data.mjs`).
  Also n7.world's two homebrew weapons (Klaive, Omni-Claws).
- **Mods install (v0.12):** right-click a weapon or armor that has a mod in the same inventory and choose
  *Install Mod*. The mod is checked against its slot (ranged: magazine, body, ammo, barrel; melee: grip, strike; ME1
  upgrades: two upgrade slots), the weapon type or armor weight, and the "special" property. Its numbers are applied
  (attack, damage, dice, damage type, die size, heat, range, properties, crit range, shields, AC, actor bonuses such as
  resistances and skill bonuses). Toggle ammo and "vs organics/synthetics" rounds add a separate attack. Right-click to
  remove a mod; it goes back to the inventory. Notes-only mods (rerolls, priming, auto-hit) stay as text.
- **Weapon properties (v0.12):** Burst Fire adds a 10-ft cube Dex save attack (DC 8 + Dex + prof, 3 heat), Double Tap
  adds a bonus-action attack without the ability modifier, Heavy gives disadvantage below Str 15, Recoil lets you use
  Str or Dex, Arc posts half damage for a second target, Vented weapons need no thermal clips. Hip fire stays text.
- ME1 grenade upgrades are equipped like gear: an equipped one adds its dice to all your grenades.
- Built by `tools/build-items.mjs`.

## v0.27

- **Favorites tab:** character favorites moved out of the sidebar into their own tab (after Combat), grouped into
  Weapons, Powers, Gear, Features, Skills & Tools, Power Slots and Effects, A to Z within each group.
- **Dragging fixed:** dnd5e treated the tab row (moved inside the window by this module) as hanging off the right
  edge, so character and NPC sheets couldn't be dragged sideways. The sheets now use Foundry's own window clamping.
- Under 900px wide, the character sheet's inactive tabs show icons instead of names.

## v0.35: Charactermancer

A guided character builder inside Foundry. Open it with the **Charactermancer** button at the top of the Actors
sidebar (anyone allowed to create actors), from the menu (three dots) of a blank character's sheet (so a GM can make
an empty character for a player and the player builds it), or with `game.modules.get("me5e-dnd5e").api.openCharactermancer(actor?)`.

1. **Identity**: name (the dice button rolls one from the species' name table), portrait and token, starting level
   (1 to 20), gender, age, height, weight, eyes, hair and skin.
2. **Species**, **Class** and **Background**: searchable lists from the official and homebrew compendiums (and any
   world items), with variants grouped under their species and a "Show homebrew" switch. The right side shows the
   pick's ability increases, proficiencies and skill choices, traits, hit die, saves, subclass level, starting
   equipment and its full text.
3. **Abilities**: Standard Array, Point Buy (27 points), Roll 4d6 (drop the lowest, posted to chat) or Manual, with
   the fixed bonuses from your picks and the final scores and modifiers.
4. **Equipment**: the class's and background's starting gear with every "(a) or (b)" choice, the background's
   credits, and a shop to spend them on weapons, armor, gear and mods. dnd5e only describes starting equipment, so
   this is the first time the ME5e starting gear is actually handed out.
5. **Story**: personality traits, ideals, bonds, flaws, appearance and backstory.
6. **Review**, then **Create**. The character is made with your scores, and dnd5e's own advancement windows open for
   the species, background and class in turn, so skills, ability increases, the subclass, hit points and features
   are chosen exactly as when dropping them on a sheet. Close a window to skip that pick.
7. **Powers**: your class's (and subclass's) power list up to the highest level you can use, with how many cantrips
   and powers your class knows. Pick them and press Finish, and the sheet opens.

**Level Up.** On a character that already has a class, the same sheet menu entry becomes **Level Up**. It shows the
character (or gestalt) level and XP, a button to level each class, and **Level Up Both** and **Catch Up** for gestalt
characters (using the gestalt rules' own one-window level-up). Below that, **Add a class** lets you multiclass from the
class list; with gestalt rules on, you're asked whether it is a multiclass or a gestalt class, and a gestalt character
adds it as gestalt. dnd5e's level-up window makes the choices, then the Charactermancer offers new powers from every
class's list, leaving out the ones you already have.

The builder is themed with your Sheet Theme colors. Its words can be translated with `ME5E.CM.<key>` language keys
(see `CM_STRINGS` in `scripts/charactermancer.mjs`). The builder itself (`charactermancer.mjs` and
`styles/charactermancer.css`) is shared with the Delvebound module; keep the copies the same.

## v0.32: easier gestalt characters and gestalt variants

- **Multiclass or gestalt?** Adding a second class to a character asks which it is before the level-up window opens.
- **Level Up Both:** "Gestalt" in the character sheet's menu (the three dots in the title bar) shows the gestalt
  level, both classes, which class gives hit points and the rules in play, with **Level Up Both** (one level-up window
  for both classes), **Catch Up** when a class is behind, and **Proficiencies Again**. Levelling one class the usual
  way offers to level the other to match, so a second class added at 1st level can catch up in one go.
- Species and other character-level features now come at the right gestalt level, once, instead of on every class
  level.
- Switching a multiclass character to gestalt offers to take away the proficiencies multiclassing gave.
- **Variants** (world settings, all starting with "Gestalt:"): Power slots and tech points at **1.5x** (the stronger caster plus half the
  other's, rounded up or down); **one ASI per level**; and **delayed rests** (a week-long long rest, an overnight
  short rest that recovers half your Hit Dice and level × Constitution modifier hit points, and a 1-hour **Breather** to
  spend Hit Dice). The two prompts can be turned off.
- The new **Gestalt Characters for dnd5e** module (module id `gestalt-dnd5e`) has the same rules for any dnd5e world.
  With it on, it runs the gestalt rules and its settings are the ones used.

## v0.31: gestalt characters and a Markdown chat log

- 0.31.1: the gestalt dialog names base weapons (such as a quarterstaff) properly.

- **Gestalt characters** (two classes at once, after the Gestalt 5e homebrew). Turn on "Gestalt character" under the
  sheet's Special Traits, then add the second class as you would for multiclassing and give both classes their levels
  together. While it's on:
  - Character level is the gestalt level (the higher class level), so proficiency bonus, XP and cantrip scaling count
    one level per pair.
  - Hit points come from the larger hit die alone, its 1st level at maximum, with the Constitution modifier once per
    level, and the Hit Dice pool uses that die. The world setting **Gestalt hit points** switches to adding both
    classes' hit dice.
  - Power slots and tech points follow the stronger caster instead of adding up. Powers are still learned and
    prepared from both classes.
  - The second class skips its multiclass proficiencies. A short dialog gives its armor, weapon and tool
    proficiencies, one of its saving throws and one skill from its list. The macro API can reopen it:
    `game.modules.get("me5e-dnd5e").api.setUpGestaltClass(classItem, { force: true })`.
- **Chat log export as Markdown.** The chat log's Export button (GM) now saves a `.md` file with each message's
  speaker, time, whisper, flavor, text, tables and rolls. The client setting **Chat log export format** goes back to
  Foundry's plain text.

## v0.30: the Mission Computer is scenes only

- The Mission Computer no longer opens over the screen. The menu, Squad, Ship and Galaxy Map are each a scene of their
  own, and every way in goes to them: menu buttons, clickable tiles and drawings, Shift+M and the Esc menu entry (on a
  Mission Computer scene they go back to the play scene), and the module API. If a part has no scene yet, the GM gets
  it built on the spot; a player is told the GM hasn't set it up. "Also show the Mission Computer on login" and
  "Save and Preview" are gone: "Start on the Mission Computer" and **Build Scenes** cover them.
- **Older Mission Computer scenes are converted.** Scenes from before 0.29 (and ones imported from the ME5e Scenes
  compendium) are resized and get their buttons drawn when the GM loads the world or imports them. If that part
  already has a scene, the older one is a duplicate: it leaves the navigation bar and stops being part of the Mission
  Computer, and the GM is told which ones. Nothing is deleted.
- **Any scene can be one of the parts.** "Mission Computer scene" in a scene's configuration now makes that scene the
  menu, Squad, Ship or Galaxy Map: it is resized and drawn to match, and keeps a background you set. Choosing none
  takes the drawn buttons off again.
- **The Galaxy Map is edited on its scene.** The GM clicks a location for Edit, Lanes, Hide or Show, and Delete;
  presses **Add Location** and then clicks the map to place one; drags a location's marker with the Drawings tool to
  move it; and opens **Map Tools** for the map's style, background, import, export, clear and reset.

## v0.29: the Mission Computer as real scenes

- The Mission Computer, Squad, Ship and Galaxy Map are now real scenes in a "Mission Computer" folder. The menu art is
  the scene's background, and every button is a drawing on the canvas, so nothing is drawn over an empty scene. The
  GM's first load builds them; **Build Scenes** in the Mission Computer settings builds or refreshes them, and changes
  to the buttons, labels and colors redraw them on their own.
- Everyone starts on the Mission Computer scene when they load the world (world setting "Start on the Mission
  Computer"). Resume takes them to the play scene.
- **Squad** and **Ship** show a card for each squad member or ship: portrait, name, class and live HP, shields and AC.
  Click a card to open the sheet. The GM gets hidden Customize and Refresh buttons there.
- **Galaxy Map** draws the GM's galaxy map on the scene. Click a location to read about it, open its journal, or (GM)
  travel to its scene or mark where the party is. The GM's map edits show up on the scene.
- **Click actions on any tile or drawing**, like Monk's Active Tiles: in a tile's or drawing's configuration, "When
  clicked" runs any Mission Computer action or opens a document (journal, scene, actor, item, macro, roll table,
  playlist, sound or compendium). Clickable things light up under the pointer. GMs move and edit them with the Tiles or
  Drawings tools, where clicks don't trigger them.
- **0.29.1:** the scenes now get their background art. In 0.29.0 Foundry 14 dropped it (it keeps a scene's
  background on the scene's level), so the scenes were blank. Scenes built by 0.29.0 get their art back the next time
  the GM loads the world; a background you set yourself is left alone.
- Drawing text can show live values: `{title}`, `{greeting}`, `{world}` and `{tip}` (rotating tips), plus `{name}`,
  `{hp}`, `{hpMax}`, `{shields}`, `{shieldsMax}`, `{ac}`, `{level}`, `{class}` and `{species}` for the actor the drawing
  is linked to.

## v0.28

- **Sheet themes for every player:** each player picks how the Mass Effect sheets look for them, from Sheet Theme in
  any ME5e sheet's header menu or Configure Settings > Choose Sheet Theme. Pick Alliance, Paragon, Renegade or one of
  the species palettes, or make themes of your own (name, four colors, live preview), and choose a font. The choice
  is saved on the player, so it follows them to any device and nobody else's view changes. A character's own Sheet
  Colors still show on top, unless the player turns that off in the same window.
- **Carolingian UI fix:** with Carolingian UI's sheet theming on (especially its horizontal sheet tabs), the ability
  row floated over the Shields panel, the tabs vanished and inventory headers turned orange. Carolingian UI adds its
  styles outside Foundry's style layers, where they beat every module's; while its sheet theming is on, this module
  now adds its own sheet styles beside them with stronger selectors, so ME5e sheets keep their layout and every
  other sheet keeps Carolingian UI's look.
- **0.28.1:** the Carolingian UI fix now actually loads in Foundry. 0.28.0 asked Foundry for the wrong file paths, so
  its stronger copy of the sheet styles came up empty and Carolingian UI still won.
- **0.28.2:** an NPC with no speed shows a dash in its Speed pill instead of the text "&mdash;". With Carolingian UI's
  horizontal tabs, the vehicle sheet's tab row stays on top of its content column instead of stretching across the
  window. The vehicle Effects tab has its name (dnd5e 6.1.2 leaves the label untranslated), and mounted weapon damage
  reads "35 (1d6 × 10)" instead of "35 ((1d6) * 10 + 0)".
- **0.28.3:** on a Mission Computer scene, the menu stays up when you press a button, and whatever it opens (a
  compendium, the journal tab, settings, a linked document) appears on top of it, like a tile's click action. Before,
  the menu closed and left the empty scene behind it. A button linked to a playlist or sound now plays or stops it.

## v0.33: import characters from n7.world

The n7.world character builder can download a character as JSON. To bring one into Foundry,
open the Actors tab and click **Import n7.world character** under the create buttons. Pick the
file, or paste its text, and click **Import**. You can also run it from a macro:

```js
game.modules.get("me5e-dnd5e").api.openImportDialog();
// or, with the file's text in hand:
game.modules.get("me5e-dnd5e").api.importN7Character(jsonText);
```

Each id in the file is matched against an item's Identifier in this module's compendiums,
homebrew compendiums included. The species, background and classes then go through dnd5e's
own advancement, run without the advancement window, so the character ends up the same as one
built by hand:

- **Species.** A subspecies (for example a turian military doctrine) is picked on its parent
  species. With the site's "Tasha's" option on, the file's own ability choices replace the
  species' fixed increases.
- **Classes.** Levels are added one at a time with the hit points the file rolled, the skill,
  weapon and armor picks, the subclass, the ability score improvements or feats at each level,
  fighting styles and other class options, and the powers the file lists.
- **Equipment.** Weapons, armor and gear come from the item compendiums with their equipped
  state, and any mods the file installed are installed again.
- **Everything else.** Ability score bonuses and overrides from the site's Settings tab,
  extra proficiencies and expertise, damage taken, temporary hit points, death saves,
  exhaustion, inspiration, credits, Paragon and Renegade, spent tech points and power slots,
  the character's description and notes.

A report opens when the import finishes. It lists anything the compendiums don't have (homebrew
made on the site, or a custom background) and any choice the file didn't answer. Unanswered
choices show on the sheet as unfinished advancement, the same as an unfinished level-up.

### Updating a character from n7.world (v0.34)

Like the D&D Beyond importer, an imported character can be brought up to date when it changes
on the site. Download it from n7.world again, then open the character sheet's header menu and
pick **Update from n7.world**. Choose the new file (or paste it) and click **Update**. The
species, background, classes, features, powers and equipment from the last import are replaced
with what the file has now. Options in the dialog decide what to keep:

- **Keep items I added in Foundry** (on by default). Anything an import didn't create stays.
  On a sheet that was built by hand and never imported, items from this module's compendiums
  count as imported and are replaced.
- **Take hit points, spent resources and credits from the file** (on by default). Turn it off
  to keep the damage taken and uses spent in Foundry.
- **Keep the biography written in Foundry** (on by default).
- **Keep the portrait and token art** (on by default).

From a macro: `game.modules.get("me5e-dnd5e").api.updateFromN7(actor, jsonText, { currentStats: false })`.

The rest buttons in the character sheet header (and the other small cut-corner buttons on the
group, encounter, faction and vehicle sheets) now draw their outline on the cut corners too,
instead of clipping it.
