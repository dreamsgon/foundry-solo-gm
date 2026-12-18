import { MODULE_ID } from "./constants.mjs";
import { configureDND5E } from "./config.mjs";
import { patchApplyDamage, registerDamageHooks } from "./damage.mjs";
import { registerHeatHooks, reloadWeapon } from "./heat.mjs";
import { registerSheetHooks } from "./sheets.mjs";
import { patchVehicleWeaponSummary, registerActorSheetTheme, registerItemSheetTheme, registerME5eSheets, registerSettings } from "./apps/sheets.mjs";
import { registerArmorHooks } from "./armor.mjs";
import { registerModHooks } from "./mods.mjs";
import { registerPowercastingHooks } from "./powercasting.mjs";
import { comboOf, registerPrimerHooks, registerPrimerSettings } from "./primers.mjs";
import { registerMissionComputer } from "./mission-computer.mjs";
import { registerMissionComputerScenes } from "./mc-scenes.mjs";
import { openSheetColors, registerSheetColors } from "./sheet-colors.mjs";
import { registerCrlngnCompat } from "./compat-crlngn.mjs";
import { openSheetThemes, registerSheetThemes } from "./sheet-themes.mjs";
import * as resources from "./resources.mjs";
import { registerGestalt } from "./gestalt.mjs";
import { registerChatExport } from "./chat-export.mjs";
import { importN7Character, openImportDialog, openUpdateDialog, registerImporter, updateFromN7 } from "./importer.mjs";
import { openME5eCharactermancer, registerME5eCharactermancer } from "./charactermancer-config.mjs";

const F = `flags.${MODULE_ID}`;

Hooks.once("init", () => {
  if ( game.system.id !== "dnd5e" ) return;
  console.log(`${MODULE_ID} | Initializing Mass Effect 5e`);
  configureDND5E();
  registerSettings();
  registerPrimerSettings();
  registerME5eSheets();
  registerItemSheetTheme();
  registerActorSheetTheme();
  patchVehicleWeaponSummary();
  patchApplyDamage();
  registerDamageHooks();
  registerHeatHooks();
  registerSheetHooks();
  registerPowercastingHooks();
  registerArmorHooks();
  registerModHooks();
  registerPrimerHooks();
  registerMissionComputer();
  registerMissionComputerScenes();
  registerSheetColors();
  registerSheetThemes();
  registerCrlngnCompat();
  registerRestAndCombatHooks();
  resources.registerShieldBar();

  // Small API for macros, e.g. game.modules.get("me5e-dnd5e").api.activateBarrier(actor)
  registerImporter();
  game.modules.get(MODULE_ID).api = { ...resources, reloadWeapon, comboOf, openSheetColors, openSheetThemes,
    importN7Character, openImportDialog, updateFromN7, openUpdateDialog, openCharactermancer: openME5eCharactermancer };
  registerME5eCharactermancer();
  // After the powercasting hooks, so ME5e's own slot tables come first.
  registerGestalt({ moduleId: MODULE_ID, prefix: "ME5E" });
  registerChatExport({ moduleId: MODULE_ID, prefix: "ME5E" });
});

Hooks.once("ready", () => {
  if ( game.system.id !== "dnd5e" ) return;
  if ( foundry.utils.isNewerVersion("6.0.0", game.system.version) ) {
    ui.notifications.warn(game.i18n.format("ME5E.Warn.OldSystem", { version: game.system.version }));
  }
});

/* -------------------------------------------- */

function registerRestAndCombatHooks() {
  // New weapons default to an ME5e weapon type instead of the removed "simpleM".
  Hooks.on("preCreateItem", (item, data) => {
    if ( item.type !== "weapon" ) return;
    if ( !(item.system.type?.value in CONFIG.DND5E.weaponTypes) ) item.updateSource({ "system.type.value": "heavyPistol" });
  });

  Hooks.on("dnd5e.preRestCompleted", (actor, result, config) => {
    const shields = resources.getShields(actor);
    const updates = {
      [`${F}.shields.value`]: shields.max,
      [`${F}.shields.recharging`]: false,
      [`${F}.barrier.ticks`]: 0,
      [`${F}.barrier.spent`]: 0
    };
    if ( result.type === "long" ) updates[`${F}.tech.spent`] = 0;
    Object.assign(result.updateData, updates);
  });

  // In-combat shield regeneration happens at the start of the recharging actor's turn.
  Hooks.on("updateCombat", (combat, changed) => {
    if ( !game.users.activeGM?.isSelf ) return;
    if ( !("turn" in changed) && !("round" in changed) ) return;
    const actor = combat.combatant?.actor;
    if ( actor ) resources.tickShieldRecharge(actor);
  });

  // Shields come back fully once combat is over.
  Hooks.on("deleteCombat", combat => {
    if ( !game.users.activeGM?.isSelf ) return;
    for ( const c of combat.combatants ) {
      if ( c.actor ) resources.restoreShields(c.actor);
    }
  });
}
