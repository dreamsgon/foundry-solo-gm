import { BIRTHSIGNS, MODULE_ID, loc } from "./constants.mjs";
import { addFeatureSectionButtons } from "./section-add.mjs";
import { costForLevel, getMagicka, magickaCosts, restoreMagicka, setMagicka } from "./magicka.mjs";
import { THEMES, applyTheme, currentTheme } from "./theme.mjs";
import { applyEmblem, artFor, artHTML, tamrielicSchool } from "./art.mjs";
import { actorStyle, editSheetStyle } from "./sheet-style.mjs";
import { birthsignHTML, headerSublineHTML, magickaMeterHTML, sortFavorites, spellSectionCostHTML, staminaMeterHTML } from "./sheet-parts.mjs";
import { getStamina, restoreStamina, setStamina } from "./stamina.mjs";

const F = `flags.${MODULE_ID}`;
const FAVORITES_TEMPLATE = `modules/${MODULE_ID}/templates/favorites-tab.hbs`;

const t = (key, data) => loc(key, data);
export const signName = key => game.i18n.localize(`DELVE.Birthsign.Signs.${key}`);

/** The birthsign shown for an actor: a Birthsign feature item wins over the picker. */
export function birthsignOf(actor) {
  const item = actor.itemTypes.feat.find(i => i.system.type?.value === "birthsign");
  const key = item?.system.type?.subtype || actor.getFlag(MODULE_ID, "birthsign") || "";
  return { key: key in BIRTHSIGNS ? key : "", item };
}

export function registerSheets() {
  const { CharacterActorSheet } = dnd5e.applications.actor;

  class DelveboundCharacterSheet extends CharacterActorSheet {
    static DEFAULT_OPTIONS = {
      classes: ["delve-sheet", "delve-themed"],
      actions: { delveSheetStyle: DelveboundCharacterSheet.#onSheetStyle }
    };

    /** The character's owners (and the GM) get a "Sheet style" control in the window's menu. */
    _getHeaderControls() {
      const controls = super._getHeaderControls();
      if ( this.actor.isOwner ) controls.unshift({ icon: "fas fa-palette", label: "DELVE.Style.Title", action: "delveSheetStyle" });
      return controls;
    }

    /** Open the Sheet style dialog. The actor update re-renders the sheet in its new style. */
    static #onSheetStyle(event) {
      event?.preventDefault?.();
      return editSheetStyle(this.actor);
    }

    /** Favorites get a tab of their own, right after Details, instead of sitting under the sidebar card. */
    static PARTS = (() => {
      const parts = {};
      for ( const [key, part] of Object.entries(CharacterActorSheet.PARTS) ) {
        parts[key] = part;
        if ( key === "details" ) parts.favorites = {
          container: { classes: ["tab-body"], id: "tabs" },
          template: FAVORITES_TEMPLATE,
          scrollable: [""]
        };
      }
      return parts;
    })();

    static TABS = (() => {
      const tabs = [...CharacterActorSheet.TABS];
      const i = tabs.findIndex(t => t.tab === "details");
      tabs.splice(i + 1, 0, { tab: "favorites", label: "DND5E.Favorites", icon: "fas fa-bookmark" });
      return tabs;
    })();

    /** The favorites list lives in the sidebar part but shows in the Favorites tab, so render them together. */
    _configureRenderOptions(options) {
      super._configureRenderOptions(options);
      const parts = options.parts;
      if ( !Array.isArray(parts) ) return;
      if ( parts.includes("sidebar") && !parts.includes("favorites") ) parts.push("favorites");
      if ( parts.includes("favorites") && !parts.includes("sidebar") ) parts.push("sidebar");
    }

    /** Spell sections show their magicka cost (added in _onRender) instead of slot pips. */
    _prepareSpellbook(context) {
      const spellbook = super._prepareSpellbook(context);
      if ( !game.settings.get(MODULE_ID, "magickaCasting") ) return spellbook;
      for ( const section of Object.values(spellbook) ) {
        if ( section.usesSlots && Number(section.dataset?.level) ) delete section.pips;
      }
      return spellbook;
    }

    /** @inheritDoc */
    async _onRender(context, options) {
      await super._onRender(context, options);
      const el = this.element;
      applyTheme(el, actorStyle(this.actor));
      const editMode = this.isEditable && this.isEditMode;
      this.#moveFavorites(el);
      this.#renderHeader(el);
      this.#renderBirthsign(el, editMode);
      this.#renderMagicka(el, editMode);
      this.#renderStamina(el, editMode);
      this.#renderSpellCosts(el);
      this.#renderArt(el);
      addFeatureSectionButtons(this);
    }

    /** Theme emblem in the header, attribute and vitals art, and Tamrielic school marks on spells. */
    #renderArt(el) {
      applyEmblem(MODULE_ID, el, currentTheme(actorStyle(this.actor)).key);
      for ( const save of el.querySelectorAll(".saves li[data-ability] a.name") ) {
        if ( save.querySelector(".delve-save-art") ) continue;
        save.insertAdjacentHTML("afterbegin", artHTML(MODULE_ID, `attribute-${save.closest("li").dataset.ability}`, "delve-save-art"));
      }
      const vitals = [
        [el.querySelector(".sidebar .meter.hit-points")?.closest(".meter-group"), "vital-hp"],
        [el.querySelector(".sidebar .delve-magicka-group"), "vital-magicka"],
        [el.querySelector(".sidebar .delve-stamina-group"), "vital-stamina"]
      ];
      for ( const [group, key] of vitals ) {
        const label = group?.querySelector(":scope > .label > span:first-child");
        if ( !label || label.querySelector(".delve-vital-art") ) continue;
        label.insertAdjacentHTML("afterbegin", artHTML(MODULE_ID, key, "delve-vital-art"));
      }
      for ( const row of el.querySelectorAll('.items-section[data-type="spell"] .item[data-item-id]') ) {
        const title = row.querySelector(".item-name .title");
        if ( !title || title.querySelector(".delve-school") ) continue;
        const item = this.actor.items.get(row.dataset.itemId);
        const school = item && tamrielicSchool(item);
        if ( !school ) continue;
        const name = game.i18n.localize(`DELVE.School.${school}`);
        title.insertAdjacentHTML("beforeend", `<span class="delve-school" data-tooltip="${name}" aria-label="${name}">${
          artHTML(MODULE_ID, `school-${school}`)}</span>`);
      }
    }

    #renderSpellCosts(el) {
      if ( !game.settings.get(MODULE_ID, "magickaCasting") ) return;
      const costs = magickaCosts();
      for ( const section of el.querySelectorAll('.tab[data-tab="spells"] .items-section[data-type="spell"]') ) {
        const level = Number(section.dataset.level) || 0;
        const header = section.querySelector(".items-header h3");
        if ( !level || !header || header.querySelector(".delve-spell-cost") ) continue;
        header.insertAdjacentHTML("beforeend", spellSectionCostHTML(costForLevel(level, costs), t));
      }
    }

    #renderHeader(el) {
      el.querySelector(".delve-subline")?.remove();
      const anchor = el.querySelector(".sheet-header .left .class");
      if ( !anchor ) return;
      const { key, item } = birthsignOf(this.actor);
      anchor.insertAdjacentHTML("afterend", headerSublineHTML({
        ancestry: this.actor.system.details?.race?.name ?? this.actor.itemTypes.race?.[0]?.name,
        background: this.actor.system.details?.background?.name ?? this.actor.itemTypes.background?.[0]?.name,
        birthsign: item?.name ?? (key ? signName(key) : "")
      }));
    }

    /** The sidebar part renders the favorites list; move it into the Favorites tab. */
    #moveFavorites(el) {
      const host = el.querySelector('.tab[data-tab="favorites"] .delve-favorites-host');
      const favorites = el.querySelector(".sidebar > .favorites");
      if ( !host || !favorites ) return;
      host.replaceChildren(favorites);
      this.#sortFavorites(favorites);
    }

    /** Sort the Favorites tab into groups with headings; see sortFavorites. */
    #sortFavorites(favorites) {
      const list = favorites.querySelector(":scope > ul");
      if ( !list ) return;
      sortFavorites(list, li => {
        const item = this.actor.items.get(li.dataset.itemId ?? li.dataset.parentId);
        return { type: item?.type, level: item?.type === "spell" ? item.system.level : undefined };
      }, group => t(`Favorites.${group}`), game.i18n.lang);
    }

    /** Birthsign plaque in the stats card, between the lozenges and Hit Points. */
    #renderBirthsign(el, editMode) {
      el.querySelector(".delve-birthsign")?.remove();
      const anchor = el.querySelector(".sidebar .card .stats .lozenges");
      if ( !anchor ) return;
      const { key, item } = birthsignOf(this.actor);
      anchor.insertAdjacentHTML("afterend", birthsignHTML({
        key, signs: BIRTHSIGNS, signName, editable: editMode && !item, flag: `${F}.birthsign`, itemName: item?.name,
        art: key && artFor(MODULE_ID, `birthsign-${key}`) ? artHTML(MODULE_ID, `birthsign-${key}`, "delve-birthsign-art") : ""
      }, t));
      const box = anchor.nextElementSibling;
      if ( item ) box.addEventListener("click", () => item.sheet.render(true));
    }

    #renderMagicka(el, editMode) {
      el.querySelector(".delve-magicka-group")?.remove();
      const magicka = getMagicka(this.actor);
      if ( !magicka.show && !editMode ) return;
      const hp = el.querySelector(".sidebar .meter.hit-points")?.closest(".meter-group");
      if ( !hp ) return;
      hp.insertAdjacentHTML("afterend", magickaMeterHTML(magicka, {
        editable: editMode, owner: this.actor.isOwner, t, flag: `${F}.magicka`
      }));
      this.#wirePool(hp.nextElementSibling, "Magicka", setMagicka, restoreMagicka);
    }

    /** The Stamina bar, after Magicka (or Hit Points), when the Fighters Guild rules are on. */
    #renderStamina(el, editMode) {
      el.querySelector(".delve-stamina-group")?.remove();
      if ( !game.settings.get(MODULE_ID, "stamina") ) return;
      const stamina = getStamina(this.actor);
      if ( !stamina.show && !editMode ) return;
      const anchor = el.querySelector(".sidebar .delve-magicka-group")
        ?? el.querySelector(".sidebar .meter.hit-points")?.closest(".meter-group");
      if ( !anchor ) return;
      anchor.insertAdjacentHTML("afterend", staminaMeterHTML(stamina, {
        editable: editMode, owner: this.actor.isOwner, t, flag: `${F}.stamina`
      }));
      this.#wirePool(anchor.nextElementSibling, "Stamina", setStamina, restoreStamina);
    }

    /** Current-value input and restore button of a Magicka or Stamina bar. */
    #wirePool(group, kind, set, restore) {
      const input = group?.querySelector(".delve-pool-value");
      input?.addEventListener("change", event => {
        event.stopPropagation();
        set(this.actor, event.currentTarget.value);
      });
      input?.addEventListener("focus", event => event.currentTarget.select());
      group?.querySelector(`[data-delve-action="restore${kind}"]`)?.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        restore(this.actor);
      });
    }
  }
  Object.defineProperty(DelveboundCharacterSheet, "name", { value: "DelveboundCharacterSheet" });

  foundry.applications.handlebars.loadTemplates([FAVORITES_TEMPLATE]);
  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, MODULE_ID, DelveboundCharacterSheet, {
    types: ["character"], makeDefault: true, label: "DELVE.Sheet.CharacterLabel"
  });
}

/** Re-render every open window wearing the theme, and the chat log. */
function rerenderSheets() {
  for ( const app of foundry.applications.instances?.values() ?? [] ) {
    if ( app.element?.classList?.contains("delve-themed") ) app.render();
  }
  document.querySelectorAll(".chat-message.delve-themed, .message.delve-themed").forEach(el => applyTheme(el));
}

export function registerSettings() {
  game.settings.register(MODULE_ID, "sheetTheme", {
    name: "DELVE.Settings.Theme.Name",
    hint: "DELVE.Settings.Theme.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: Object.fromEntries(THEMES.map(k => [k, `DELVE.Settings.Theme.${k}`])),
    default: "imperial",
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "sheetFonts", {
    name: "DELVE.Settings.Fonts.Name",
    hint: "DELVE.Settings.Fonts.Hint",
    scope: "client",
    config: true,
    type: String,
    choices: { theme: "DELVE.Settings.Fonts.theme", ...Object.fromEntries(THEMES.map(k => [k, `DELVE.Settings.Fonts.${k}`])) },
    default: "theme",
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "textures", {
    name: "DELVE.Settings.Textures.Name",
    hint: "DELVE.Settings.Textures.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false,
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "characterStyles", {
    name: "DELVE.Settings.CharacterStyles.Name",
    hint: "DELVE.Settings.CharacterStyles.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "themeApps", {
    name: "DELVE.Settings.ThemeApps.Name",
    hint: "DELVE.Settings.ThemeApps.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "magickaCasting", {
    name: "DELVE.Settings.MagickaCasting.Name",
    hint: "DELVE.Settings.MagickaCasting.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });
  game.settings.register(MODULE_ID, "magickaCosts", {
    name: "DELVE.Settings.MagickaCosts.Name",
    hint: "DELVE.Settings.MagickaCosts.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "2, 3, 5, 6, 7, 9, 10, 11, 13"
  });

  game.settings.register(MODULE_ID, "highLevelLimit", {
    name: "DELVE.Settings.HighLevelLimit.Name",
    hint: "DELVE.Settings.HighLevelLimit.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "shortRestMagicka", {
    name: "DELVE.Settings.ShortRestMagicka.Name",
    hint: "DELVE.Settings.ShortRestMagicka.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "stamina", {
    name: "DELVE.Settings.Stamina.Name",
    hint: "DELVE.Settings.Stamina.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerenderSheets
  });

  game.settings.register(MODULE_ID, "tamrielicSchools", {
    name: "DELVE.Settings.TamrielicSchools.Name",
    hint: "DELVE.Settings.TamrielicSchools.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
}
