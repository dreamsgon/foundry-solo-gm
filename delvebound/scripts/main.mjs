import { MODULE_ID } from "./constants.mjs";
import { configureDND5E } from "./config.mjs";
import { getMagicka, registerMagickaHooks, restoreMagicka, setMagicka } from "./magicka.mjs";
import { birthsignOf, registerSettings, registerSheets } from "./sheet.mjs";
import { getStamina, registerStaminaHooks, restoreStamina, setStamina, staminaDC } from "./stamina.mjs";
import { registerThemeHooks } from "./theme.mjs";
import { loadArtPack } from "./art.mjs";
import { registerSchoolHooks, tamrielicSchoolKey } from "./schools.mjs";
import { registerConditions } from "./conditions.mjs";

Hooks.once("init", () => {
  if ( game.system.id !== "dnd5e" ) return;
  console.log(`${MODULE_ID} | Initializing Delvebound`);
  configureDND5E();
  registerConditions();
  registerSettings();
  registerSheets();
  registerMagickaHooks();
  registerStaminaHooks();
  registerThemeHooks();
  registerSchoolHooks();
  loadArtPack();

  // Macro API, e.g. game.modules.get("delvebound-dnd5e").api.getMagicka(actor)
  game.modules.get(MODULE_ID).api = { getMagicka, setMagicka, restoreMagicka, getStamina, setStamina, restoreStamina, staminaDC,
    birthsignOf, tamrielicSchoolKey };
});

Hooks.once("ready", async () => {
  if ( game.system.id !== "dnd5e" ) return;
  await loadArtPack();
  if ( foundry.utils.isNewerVersion("6.0.0", game.system.version) ) {
    ui.notifications.warn(game.i18n.format("DELVE.Warn.OldSystem", { version: game.system.version }));
  }
});
