import { applySheetColors } from "../sheet-colors.mjs";
import { addFeatureSectionButtons } from "../section-add.mjs";
import { sheetThemeClass } from "../sheet-themes.mjs";
import { MODULE_ID } from "../constants.mjs";
import {
  activateBarrier, endBarrier, getBarrier, getReputation, getShields, getTechPoints, restoreShields, startShieldRecharge,
  REPUTATION_BADGES, REPUTATION_TYPES
} from "../resources.mjs";

/** Small inline emblems for the reputation columns. */
const REPUTATION_ICON = key => `modules/${MODULE_ID}/icons/reputation/${key}.png`;

/**
 * Morality ring around the circular portrait, like the ME1 squad screen. Angles are screen degrees
 * (0 = right, 90 = down). The left half holds Paragon (or Paragade), the right half Renegade (or Renegon);
 * each fills from the bottom up and thickens as it goes.
 */
const REPUTATION_ARCS = {
  paragon: { from: 124, to: 250 },
  renegade: { from: 56, to: -70 }
};

function arcSegments(key, value, segments=12) {
  const { from, to } = REPUTATION_ARCS[key];
  const C = 100, R_IN = 85, R0 = 89, R1 = 98, GAP = 1.8;
  const step = (to - from) / segments;
  const pt = (r, deg) => {
    const rad = deg * Math.PI / 180;
    return `${(C + r * Math.cos(rad)).toFixed(2)} ${(C + r * Math.sin(rad)).toFixed(2)}`;
  };
  const filled = Math.round((value / 100) * segments);
  const paths = [];
  for ( let i = 0; i < segments; i++ ) {
    let a0 = from + step * i, a1 = from + step * (i + 1);
    const g = Math.sign(step) * GAP / 2;
    a0 += g; a1 -= g;
    const [lo, hi] = a0 < a1 ? [a0, a1] : [a1, a0];
    const rOut = R0 + (R1 - R0) * ((i + 1) / segments);
    const d = `M ${pt(R_IN, lo)} A ${R_IN} ${R_IN} 0 0 1 ${pt(R_IN, hi)} L ${pt(rOut, hi)} `
      + `A ${rOut} ${rOut} 0 0 0 ${pt(rOut, lo)} Z`;
    paths.push(`<path class="seg${i < filled ? " on" : ""}" d="${d}"/>`);
  }
  // Emblem at the base of the arc, with the score just inside the ring.
  const base = from + (from > 90 ? -8 : 8);
  const at = (r, deg) => [C + r * Math.cos(deg * Math.PI / 180), C + r * Math.sin(deg * Math.PI / 180)];
  const [ex, ey] = at(91, base);
  const [tx, ty] = at(72, from + Math.sign(step) * 4);
  return `<g class="me5e-arc ${key}">${paths.join("")}
    <circle class="emblem-bg" cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="13"/>
    <image href="${REPUTATION_ICON(key)}" x="${(ex - 11).toFixed(1)}" y="${(ey - 11).toFixed(1)}" width="22" height="22"/>
    <text x="${tx.toFixed(1)}" y="${(ty + 3).toFixed(1)}">${value}</text></g>`;
}


import { getHeat, heatCost, reloadWeapon } from "../heat.mjs";
import { armorSummary } from "../armor.mjs";
import { canTakeMods, chooseMod } from "../mods.mjs";
import { BURST_ID, DOUBLE_TAP_ID, MAIN_ATTACK_ID } from "../weapon-props.mjs";

/** A plain-text signed modifier ("+2", "−1"). dnd5e's formatModifier returns HTML, which text fields would escape. */
export const signed = n => {
  const v = Number(n) || 0;
  return `${v < 0 ? "\u2212" : "+"}${Math.abs(v)}`;
};

const TEMPLATE = `modules/${MODULE_ID}/templates/combat-tab.hbs`;
const FAVORITES_TEMPLATE = `modules/${MODULE_ID}/templates/favorites-tab.hbs`;

/** Favorites tab groups, in the order they're shown. */
const FAVORITE_GROUPS = ["weapons", "powers", "gear", "features", "skills", "slots", "effects", "other"];

/** NPC templates that give the NPC sheet the character sheet's layout. */
const NPC_TEMPLATES = {
  header: `modules/${MODULE_ID}/templates/npc/header.hbs`,
  abilityScores: `modules/${MODULE_ID}/templates/npc/abilities.hbs`,
  sidebar: `modules/${MODULE_ID}/templates/npc/sidebar.hbs`
};

/** Status effects shown as toggles on the Combat tab. */
const STATUS_TOGGLES = [
  "primedForce", "primedNecrotic", "primedFire", "primedCold", "primedLightning",
  "lifted", "frozen", "targeting", "indoctrinated"
];

const WEAPON_SLOTS = 4;

/**
 * Adds the Mass Effect theme and a "Combat" tab to a dnd5e actor sheet class.
 * @param {typeof foundry.applications.api.ApplicationV2} Base
 */
function ME5eSheetMixin(Base, { firstTab, profile = false }) {
  return class ME5eSheet extends Base {
    static DEFAULT_OPTIONS = {
      classes: ["me5e-sheet"],
      actions: {
        me5eRecharge: ME5eSheet.#onRecharge,
        me5eRestoreShields: ME5eSheet.#onRestoreShields,
        me5eBarrier: ME5eSheet.#onBarrier,
        me5eEndBarrier: ME5eSheet.#onEndBarrier,
        me5eAttack: ME5eSheet.#onAttack,
        me5eReload: ME5eSheet.#onReload,
        me5eToggleStatus: ME5eSheet.#onToggleStatus,
        me5eEditItem: ME5eSheet.#onEditItem,
        me5eEquip: ME5eSheet.#onEquip,
        me5eActivity: ME5eSheet.#onActivity,
        me5eInstallMod: ME5eSheet.#onInstallMod,
        me5eUseItem: ME5eSheet.#onUseItem,
        me5eGoTab: ME5eSheet.#onGoTab
      }
    };

    /** Insert the Combat part right before the first normal tab, so it sits first among the tabs. */
    static PARTS = (() => {
      const parts = {};
      for ( let [key, part] of Object.entries(Base.PARTS) ) {
        // NPCs take the character layout: the collapser moves into the sidebar card, and the
        // ability scores get their own row under the header.
        if ( profile ) {
          if ( key === "sidebarCollapser" ) continue;
          if ( key in NPC_TEMPLATES ) part = { ...part, template: NPC_TEMPLATES[key] };
        }
        if ( key === firstTab ) {
          parts.combat = {
            container: { classes: ["tab-body"], id: "tabs" },
            template: TEMPLATE,
            scrollable: [""]
          };
          // Characters: favorites get a tab of their own, right after Combat.
          if ( !profile ) parts.favorites = {
            container: { classes: ["tab-body"], id: "tabs" },
            template: FAVORITES_TEMPLATE,
            scrollable: [""]
          };
        }
        parts[key] = part;
        if ( profile && (key === "header") ) parts.abilityScores = { template: NPC_TEMPLATES.abilityScores };
      }
      return parts;
    })();

    static TABS = [
      { tab: "combat", label: "ME5E.Sheet.CombatTab", icon: "fa-solid fa-crosshairs" },
      ...(profile ? [] : [{ tab: "favorites", label: "DND5E.Favorites", icon: "fa-solid fa-bookmark" }]),
      ...Base.TABS
    ];

    tabGroups = { primary: "combat" };

    /* -------------------------------------------- */

    /**
     * dnd5e keeps a sheet's side tabs on screen by treating the right-hand tab strip as hanging off the window's
     * edge. The ME5e layout moves that strip inside the window as a row of text tabs, so dnd5e counted its whole
     * width as overhang: the sheet couldn't be dragged sideways and shrank when moved. When the strip sits inside
     * the window, use Foundry's own clamping instead.
     * @inheritDoc
     */
    _updatePosition(position) {
      const el = this.element;
      const nav = el?.querySelector(":scope nav.tabs.tabs-right");
      if ( nav ) {
        const box = el.getBoundingClientRect();
        const strip = nav.getBoundingClientRect();
        const inside = (strip.right <= box.right + 1) && (strip.left >= box.left - 1);
        if ( inside ) return foundry.applications.api.ApplicationV2.prototype._updatePosition.call(this, position);
      }
      return super._updatePosition(position);
    }

    /* -------------------------------------------- */

    /** The favorites list is rendered by the sidebar part but shown in the Favorites tab: render them together. */
    _configureRenderOptions(options) {
      super._configureRenderOptions(options);
      const parts = options.parts;
      if ( profile || !Array.isArray(parts) ) return;
      if ( parts.includes("sidebar") && !parts.includes("favorites") ) parts.push("favorites");
      if ( parts.includes("favorites") && !parts.includes("sidebar") ) parts.push("sidebar");
    }

    /** Favorites sorted into groups (weapons, powers, gear...), A to Z within each. */
    async _prepareFavorites(context) {
      const favorites = await super._prepareFavorites(context);
      if ( profile ) return favorites;
      const actor = this.actor;
      const groupOf = f => {
        if ( (f.type === "skill") || (f.type === "tool") ) return "skills";
        if ( f.type === "slots" ) return "slots";
        if ( f.type === "effect" ) return "effects";
        const item = f.itemId ? actor.items.get(f.itemId) : null;
        switch ( item?.type ) {
          case "weapon": return "weapons";
          case "spell": return "powers";
          case "consumable": case "equipment": case "loot": case "tool": case "container": return "gear";
          case "feat": case "class": case "subclass": case "race": case "background": return "features";
        }
        return "other";
      };
      const plain = t => String(t ?? "").replace(/<[^>]*>/g, "").trim();
      for ( const f of favorites ) f.me5eGroup = groupOf(f);
      return this._me5eFavorites = favorites.sort((a, b) => (FAVORITE_GROUPS.indexOf(a.me5eGroup) - FAVORITE_GROUPS.indexOf(b.me5eGroup))
        || plain(a.title).localeCompare(plain(b.title), game.i18n.lang));
    }

    /**
     * Move the favorites list out of the sidebar into the Favorites tab, with a heading over each group.
     * @param {HTMLElement} el
     * @param {object[]} favorites  The prepared favorites, in display order.
     * @protected
     */
    _renderFavoritesTab(el, favorites) {
      const host = el.querySelector('.tab[data-tab="favorites"] .me5e-favorites-host');
      const list = el.querySelector(".sidebar > .favorites");
      if ( !host ) return;
      if ( list ) host.replaceChildren(list);
      const ul = host.querySelector(".favorites > ul");
      if ( !ul ) return;
      ul.querySelectorAll(":scope > .me5e-fav-group").forEach(h => h.remove());
      const groupById = new Map((favorites ?? []).map(f => [f.id, f.me5eGroup]));
      let last = null;
      for ( const li of ul.querySelectorAll(":scope > li[data-favorite-id]") ) {
        const group = groupById.get(li.dataset.favoriteId) ?? "other";
        li.classList.add("me5e-fav");
        if ( group === last ) continue;
        last = group;
        const h = document.createElement("li");
        h.className = `me5e-fav-group ${group}`;
        h.textContent = game.i18n.localize(`ME5E.Favorites.Group.${group}`);
        li.before(h);
      }
      host.closest(".tab")?.classList.toggle("me5e-favorites-empty", !groupById.size);
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    async _preparePartContext(partId, context, options) {
      context = await super._preparePartContext(partId, context, options);
      if ( partId === "combat" ) return this._prepareCombatContext(context, options);
      if ( profile && ["sidebar", "abilityScores"].includes(partId) ) {
        // The character-style card needs the portrait, abilities, and legendary pips from the header context.
        await this._prepareHeaderContext(context, options);
        const speed = context.speed?.find(s => s.value) ?? null;
        context.me5eSpeed = speed ? { value: speed.value, label: speed.label } : null;
      }
      return context;
    }

    /**
     * Data for the Combat tab.
     * @protected
     */
    async _prepareCombatContext(context, options) {
      const actor = this.actor;
      const pct = (v, m) => m ? Math.clamp(Math.round((v / m) * 100), 0, 100) : 0;
      const pips = (value, max) => Array.fromRange(Math.min(max, 30)).map(i => ({ filled: i < value }));

      const shields = getShields(actor);
      const barrier = getBarrier(actor);
      const tech = getTechPoints(actor);
      context.me5e = {
        flagPath: `flags.${MODULE_ID}`,
        shields: { ...shields, pct: pct(shields.value, shields.max), manual: !shields.fromItems },
        barrier: {
          ...barrier,
          show: barrier.show,
          pips: pips(barrier.ticks, barrier.maxTicks),
          usesLabel: Number.isFinite(barrier.uses) && barrier.uses
            ? game.i18n.format("ME5E.Barrier.Uses", { remaining: barrier.remaining, max: barrier.uses }) : "",
          manual: !barrier.fromClass
        },
        tech: { ...tech, pct: pct(tech.value, tech.max), manual: !tech.fromClass },
        optional: [
          !barrier.fromClass && { key: "barrier", label: "ME5E.Barrier.Label", enabled: barrier.enabled },
          !tech.fromClass && { key: "tech", label: "ME5E.Tech.Label", enabled: tech.enabled }
        ].filter(_ => _)
      };

      // Weapons: equipped first, then the rest.
      const L = key => game.i18n.localize(key);
      const modList = item => (item.getFlag(MODULE_ID, "mods") ?? []).map(m => ({ name: m.name, placement: m.placement }));
      let slotsUsed = 0;
      const weapons = actor.itemTypes.weapon.map(item => {
        const heat = getHeat(item);
        const attacks = item.system.activities?.getByType?.("attack") ?? [];
        const attack = attacks.find(a => a.id === MAIN_ATTACK_ID) ?? attacks[0];
        const twoHanded = item.system.properties?.has("two");
        if ( item.system.equipped ) slotsUsed += twoHanded ? 2 : 1;
        const extra = (item.system.activities?.contents ?? [])
          .filter(a => a.id !== attack?.id)
          .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
          .map(a => {
            const cost = heatCost(a);
            const label = a.id === BURST_ID ? L("ME5E.Sheet.BurstFire") : a.id === DOUBLE_TAP_ID ? L("ME5E.Sheet.DoubleTap") : a.name;
            const icon = a.id === BURST_ID ? "fa-solid fa-burst" : a.id === DOUBLE_TAP_ID ? "fa-solid fa-angles-right"
              : a.type === "save" ? "fa-solid fa-bullseye" : "fa-solid fa-crosshairs";
            return { id: a.id, label, icon, tooltip: cost > 1 ? `${a.name} (${cost} ${L("ME5E.Heat.Label")})` : a.name,
              disabled: heat ? heat.value < Math.max(cost, 1) : false };
          });
        return {
          id: item.id,
          name: item.name,
          img: item.img,
          equipped: item.system.equipped,
          type: CONFIG.DND5E.weaponTypes[item.system.type?.value] ?? "",
          toHit: attack?.labels?.toHit ?? "",
          damage: (attack?.labels?.damages ?? item.labels?.damages ?? []).map(d => d.label ?? d.formula).join(", "),
          range: item.labels?.range ?? item.labels?.reach ?? "",
          properties: Array.from(item.system.properties ?? [])
            .map(p => CONFIG.DND5E.itemProperties[p]?.label).filter(_ => _),
          mods: modList(item),
          heat: heat ? { ...heat, pips: pips(heat.value, heat.max), empty: heat.value <= 0 } : null,
          vented: item.system.properties?.has?.("vnt"),
          canAttack: !!attack,
          // Blades, omni-blades and fists swing; guns fire.
          melee: (attack?.attack?.type?.value ?? (/^(melee|natural|simpleM|martialM)$/.test(item.system.type?.value ?? "") ? "melee" : "")) === "melee",
          canMod: canTakeMods(item),
          extra
        };
      }).sort((a, b) => (b.equipped - a.equipped) || a.name.localeCompare(b.name));
      context.me5e.weapons = weapons;
      context.me5e.slots = { used: slotsUsed, max: WEAPON_SLOTS, over: slotsUsed > WEAPON_SLOTS,
        pips: Array.fromRange(Math.max(WEAPON_SLOTS, slotsUsed)).map(i => ({ filled: i < slotsUsed, over: i >= WEAPON_SLOTS })) };
      context.me5e.overheat = game.settings.get(MODULE_ID, "heatMode") === "overheat";
      context.me5e.clips = actor.itemTypes.consumable
        .filter(i => (i.system.type?.subtype === "thermalClip") || /thermal\s*clip/i.test(i.name))
        .reduce((n, i) => n + (i.system.quantity ?? 0), 0);

      // Armor: mix & match pieces by placement.
      const summary = armorSummary(actor);
      const placeOf = {};
      for ( const item of summary.items ) {
        const a = item.getFlag(MODULE_ID, "armor");
        const shields = item.getFlag(MODULE_ID, "shields");
        const entry = { id: item.id, name: item.name, weight: a.weight, bonus: Number(a.bonus) || 0,
          weightLabel: L(`ME5E.Armor.Weight.${a.weight}`), shields: shields?.max ?? 0, mods: modList(item),
          canMod: canTakeMods(item) };
        for ( const p of (a.placement === "body" ? ["chest", "arms", "legs"] : [a.placement]) ) placeOf[p] ??= entry;
      }
      const dexCap = summary.dexCap;
      const ac = actor.system.attributes?.ac;
      context.me5e.armor = {
        ac: ac?.value ?? 10,
        slots: ["head", "chest", "arms", "legs"].map(key => ({ key, label: L(`ME5E.Armor.Place.${key}`), item: placeOf[key] ?? null })),
        type: summary.items.length ? (summary.heavy ? L("ME5E.Armor.Weight.heavy") : summary.medium ? L("ME5E.Armor.Weight.medium")
          : L("ME5E.Armor.Weight.light")) : (ac?.label || L("ME5E.Sheet.ArmorNone")),
        dexCap: !Number.isFinite(dexCap) ? L("ME5E.Sheet.DexFull") : dexCap ? game.i18n.format("ME5E.Sheet.DexMax", { n: dexCap })
          : L("ME5E.Sheet.DexNone"),
        strength: summary.strength,
        strengthMet: (actor.system.abilities?.str?.value ?? 10) >= summary.strength,
        stealth: summary.stealthDisadvantage
      };

      // Powercasting: slots per level, pact slots, DC and attack.
      const spells = actor.system.spells ?? {};
      const slotRows = [];
      for ( let lvl = 1; lvl <= 9; lvl++ ) {
        const s = spells[`spell${lvl}`];
        if ( s?.max ) slotRows.push({ label: CONFIG.DND5E.spellLevels[lvl], value: s.value, max: s.max, pips: pips(s.value, s.max) });
      }
      if ( spells.pact?.max ) slotRows.push({ label: `${L("ME5E.Sheet.Pact")} (${CONFIG.DND5E.spellLevels[spells.pact.level] ?? spells.pact.level})`,
        value: spells.pact.value, max: spells.pact.max, pips: pips(spells.pact.value, spells.pact.max), css: "pact" });
      const spellAttr = actor.system.attributes?.spell ?? {};
      const known = actor.itemTypes.spell.length;
      context.me5e.powers = {
        show: slotRows.length > 0 || known > 0 || tech.show,
        slots: slotRows,
        dc: known ? spellAttr.dc : null,
        attack: signed(spellAttr.attack ?? 0),
        prepared: known ? game.i18n.format("ME5E.Sheet.Prepared", { n: known }) : ""
      };

      // Quick gear: grenades, medi-gel, omni-gel and thermal clips.
      const GEAR_ORDER = { grenade: 0, medigel: 1, omnigel: 2, ammo: 3 };
      context.me5e.gear = actor.itemTypes.consumable
        .filter(i => (i.system.type?.value in GEAR_ORDER) && ((i.system.type?.value !== "ammo") || (i.system.type?.subtype === "thermalClip")))
        .sort((a, b) => (GEAR_ORDER[a.system.type.value] - GEAR_ORDER[b.system.type.value]) || a.name.localeCompare(b.name))
        .map(i => ({ id: i.id, name: i.name, img: i.img, quantity: i.system.quantity ?? 0, css: i.system.type.value,
          uses: i.system.uses?.max ? `${i.system.uses.value}/${i.system.uses.max}` : "",
          canUse: i.system.activities?.size > 0 }));

      // Status toggles.
      context.me5e.statuses = STATUS_TOGGLES.map(id => {
        const cfg = CONFIG.DND5E.conditionTypes[id];
        return { id, name: cfg?.name ?? id, img: cfg?.img, active: actor.statuses.has(id) };
      });

      context.me5e.editable = this.isEditable;
      return context;
    }

    /* -------------------------------------------- */

    /** Force the dark holo look regardless of the user's light/dark UI setting. */
    _onRender(context, options) {
      super._onRender(context, options);
      const theme = sheetThemeClass();
      const el = this.element;
      el.classList.remove("theme-light", "me5e-theme-default", "me5e-theme-paragon", "me5e-theme-renegade");
      el.classList.add("themed", "theme-dark", `me5e-theme-${theme}`);
      applySheetColors(this);

      if ( !profile ) this._renderFavoritesTab(el, this._me5eFavorites);
      if ( this.actor.type === "character" ) {
        this._renderReputation(el);
        this._renderAbilitySaves(el);
      }
      addFeatureSectionButtons(this);

      // Tech points are stored as "spent" but edited as "remaining".
      const techInput = el.querySelector(".me5e-combat input[data-me5e-tech]");
      techInput?.addEventListener("change", event => {
        event.stopPropagation();
        const tech = getTechPoints(this.actor);
        const value = Math.clamp(Number(event.currentTarget.value) || 0, 0, tech.max);
        this.actor.update({ [`flags.${MODULE_ID}.tech.spent`]: tech.max - value });
      });
    }

    /**
     * Saving throw bonus under each ability card, like the mock-up ("15 · save +4").
     * @param {HTMLElement} el
     * @protected
     */
    _renderAbilitySaves(el) {
      for ( const card of el.querySelectorAll(".ability-scores .ability-score[data-ability]") ) {
        card.querySelector(".me5e-save, .me5e-prof-dot")?.remove();
        const ability = this.actor.system.abilities?.[card.dataset.ability];
        if ( !ability ) continue;
        const proficient = (ability.proficient ?? 0) > 0;
        const save = document.createElement("span");
        save.className = `me5e-save${proficient ? " proficient" : ""}`;
        save.textContent = game.i18n.format("ME5E.Sheet.SaveShort", { value: signed(ability.save?.value ?? ability.mod ?? 0) });
        card.querySelector(".score")?.append(save);
        if ( proficient ) {
          const dot = document.createElement("span");
          dot.className = "me5e-prof-dot";
          dot.dataset.tooltip = "DND5E.Proficient";
          card.append(dot);
        }
      }
    }

    /**
     * Paragon / Renegade tracker in the sidebar, styled after the games' morality bar.
     * @param {HTMLElement} el
     * @protected
     */
    _renderReputation(el) {
      el.querySelectorAll(".me5e-reputation, .me5e-rep-arcs").forEach(n => n.remove());
      const rep = getReputation(this.actor);
      const F = `flags.${MODULE_ID}.reputation`;
      const disabled = this.isEditable ? "" : "disabled";
      const label = key => game.i18n.localize(`ME5E.Reputation.${key.capitalize()}`);

      // Paragon / Renegade arcs around the portrait, like the ME1 squad screen, plus the optional badge.
      const portrait = el.querySelector(".sidebar .card .portrait");
      if ( portrait ) {
        const svg = document.createElement("div");
        svg.className = "me5e-rep-arcs";
        svg.innerHTML = `<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <circle class="me5e-ring" cx="100" cy="100" r="81"/>
          ${arcSegments("paragon", rep.paragon)}${arcSegments("renegade", rep.renegade)}
          ${rep.badge ? `<g class="me5e-rep-badge ${rep.badge}"><circle cx="176" cy="24" r="19"/>
            <image href="${REPUTATION_ICON(rep.badge)}" x="160" y="8" width="32" height="32"/></g>` : ""}</svg>`;
        portrait.classList.add("me5e-round");
        portrait.append(svg);
      }

      // Editable scores and badge toggles under the portrait.
      const stats = el.querySelector(".sidebar .stats");
      if ( !stats ) return;
      const chips = REPUTATION_TYPES.map(key => `
        <label class="me5e-rep-chip ${key}" data-tooltip="${label(key)}">
          <img src="${REPUTATION_ICON(key)}" alt="">
          <input type="number" name="${F}.${key}" value="${rep[key]}" min="0" max="100" step="1" ${disabled}
                 aria-label="${label(key)}">
        </label>`).join("");
      const badges = REPUTATION_BADGES.map(key => `
        <button type="button" class="me5e-rep-toggle ${key}" data-badge="${key}" aria-pressed="${rep.badge === key}" ${disabled}
                data-tooltip="${game.i18n.format("ME5E.Reputation.BadgeHint", { badge: label(key) })}">
          <img src="${REPUTATION_ICON(key)}" alt=""><span>${label(key)}</span>
        </button>`).join("");
      const div = document.createElement("div");
      div.className = "me5e-reputation";
      div.innerHTML = `
        <div class="me5e-rep-header">
          <span>${game.i18n.localize("ME5E.Reputation.Label")}</span>
          <span class="me5e-rep-total">${game.i18n.format("ME5E.Reputation.Total", { total: rep.total })}</span>
        </div>
        <div class="me5e-rep-chips">${chips}</div>
        <div class="me5e-rep-badges">${badges}</div>`;
      div.querySelectorAll("[data-badge]").forEach(btn => btn.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        const key = btn.dataset.badge;
        this.actor.update({ [`${F}.badge`]: rep.badge === key ? null : key });
      }));
      const after = stats.querySelector(".me5e-resources") ?? stats.querySelector(".meter.hit-points")?.closest(".meter-group");
      if ( after ) after.after(div);
      else stats.append(div);
    }

    /* -------------------------------------------- */
    /*  Actions                                     */
    /* -------------------------------------------- */

    static #onRecharge() { return startShieldRecharge(this.actor); }
    static #onRestoreShields() { return restoreShields(this.actor); }
    static #onBarrier() { return activateBarrier(this.actor); }
    static #onEndBarrier() { return endBarrier(this.actor); }

    static #item(target) {
      return this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
    }

    static #onAttack(event, target) {
      const item = ME5eSheet.#item.call(this, target);
      const attack = item?.system.activities?.getByType?.("attack")?.[0];
      if ( attack ) return attack.rollAttack({ event });
      return item?.use({ event });
    }

    static #onReload(event, target) {
      const item = ME5eSheet.#item.call(this, target);
      if ( item ) return reloadWeapon(item);
    }

    static #onEditItem(event, target) {
      return ME5eSheet.#item.call(this, target)?.sheet.render(true);
    }

    static #onEquip(event, target) {
      const item = ME5eSheet.#item.call(this, target);
      return item?.update({ "system.equipped": !item.system.equipped });
    }

    static #onActivity(event, target) {
      const item = ME5eSheet.#item.call(this, target);
      return item?.system.activities?.get(target.dataset.activityId)?.use({ event });
    }

    static #onInstallMod(event, target) {
      const item = ME5eSheet.#item.call(this, target);
      if ( item ) return chooseMod(item);
    }

    static #onUseItem(event, target) {
      return ME5eSheet.#item.call(this, target)?.use({ event });
    }

    static #onGoTab(event, target) {
      return this.changeTab(target.dataset.tab, "primary");
    }

    static #onToggleStatus(event, target) {
      return this.actor.toggleStatusEffect(target.dataset.statusId);
    }
  };
}

/* -------------------------------------------- */

export function registerME5eSheets() {
  const { CharacterActorSheet, NPCActorSheet } = dnd5e.applications.actor;
  const ME5eCharacterSheet = ME5eSheetMixin(CharacterActorSheet, { firstTab: "details" });
  const ME5eNPCSheet = ME5eSheetMixin(NPCActorSheet, { firstTab: "features", profile: true });
  Object.defineProperty(ME5eCharacterSheet, "name", { value: "ME5eCharacterSheet" });
  Object.defineProperty(ME5eNPCSheet, "name", { value: "ME5eNPCSheet" });

  const { DocumentSheetConfig } = foundry.applications.apps;
  DocumentSheetConfig.registerSheet(Actor, MODULE_ID, ME5eCharacterSheet, {
    types: ["character"], makeDefault: true, label: "ME5E.Sheet.CharacterLabel"
  });
  DocumentSheetConfig.registerSheet(Actor, MODULE_ID, ME5eNPCSheet, {
    types: ["npc"], makeDefault: true, label: "ME5E.Sheet.NPCLabel"
  });

  foundry.applications.handlebars.loadTemplates([TEMPLATE, FAVORITES_TEMPLATE, ...Object.values(NPC_TEMPLATES)]);
  Handlebars.registerHelper("me5e-signed", n => signed(n));
}

export function registerSettings() {
  // Kept for older worlds and as a per-device fallback: players now pick in "Sheet Themes" (sheet-themes.mjs).
  game.settings.register(MODULE_ID, "sheetTheme", {
    name: "ME5E.Settings.Theme.Name",
    hint: "ME5E.Settings.Theme.Hint",
    scope: "client",
    config: false,
    type: String,
    choices: {
      default: "ME5E.Settings.Theme.Default",
      paragon: "ME5E.Settings.Theme.Paragon",
      renegade: "ME5E.Settings.Theme.Renegade"
    },
    default: "default",
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "themeItemSheets", {
    name: "ME5E.Settings.ThemeItems.Name",
    hint: "ME5E.Settings.ThemeItems.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerenderSheets
  });
  game.settings.register(MODULE_ID, "heatMode", {
    name: "ME5E.Settings.HeatMode.Name",
    hint: "ME5E.Settings.HeatMode.Hint",
    scope: "world",
    config: true,
    type: String,
    choices: {
      clips: "ME5E.Settings.HeatMode.Clips",
      overheat: "ME5E.Settings.HeatMode.Overheat"
    },
    default: "clips",
    onChange: rerenderSheets
  });
}

function rerenderSheets() {
  for ( const app of foundry.applications.instances.values() ) {
    if ( app.element?.classList.contains("me5e-sheet") || (app.document instanceof Item)
      || THEMED_ACTOR_TYPES.has(app.document?.type) ) app.render();
  }
}

/* -------------------------------------------- */

const THEME_CLASSES = ["me5e-sheet", "me5e-item-sheet", "me5e-theme-default", "me5e-theme-paragon", "me5e-theme-renegade"];

/**
 * Give dnd5e item sheets (weapons, armor, mods, powers, containers...) the same holo theme.
 * Classes are added on every render, so switching the setting off and re-rendering restores dnd5e's look.
 */
export function registerItemSheetTheme() {
  Hooks.on("renderItemSheet5e", (app, element) => {
    const el = app.element ?? element;
    if ( !el ) return;
    el.classList.remove(...THEME_CLASSES);
    if ( !game.settings.get(MODULE_ID, "themeItemSheets") ) return;
    const theme = sheetThemeClass();
    el.classList.remove("theme-light");
    el.classList.add("me5e-sheet", "me5e-item-sheet", "themed", "theme-dark", `me5e-theme-${theme}`);
    applySheetColors(app);
  });
}

/* -------------------------------------------- */

/** Actor types whose dnd5e sheets get the ME5e theme by render hook rather than a sheet of their own. */
const THEMED_ACTOR_TYPES = new Set(["vehicle", "group", "encounter", "faction"]);

/**
 * Give dnd5e's vehicle, group, encounter and faction sheets the same holo theme as the character sheet.
 * Classes are added on every render, so switching the setting off and re-rendering restores dnd5e's look.
 */
export function registerActorSheetTheme() {
  Hooks.on("renderActorSheetV2", (app, element) => {
    const el = app.element ?? element;
    const type = app.document?.type;
    if ( !el || !THEMED_ACTOR_TYPES.has(type) ) return;
    el.classList.remove(...THEME_CLASSES, "me5e-actor-themed");
    if ( !game.settings.get(MODULE_ID, "themeItemSheets") ) return;
    const theme = sheetThemeClass();
    el.classList.remove("theme-light");
    el.classList.add("me5e-sheet", "me5e-actor-themed", "themed", "theme-dark", `me5e-theme-${theme}`);
    applySheetColors(app);

    // Vehicle HP is a heading, not a meter: give the themed bar its fill.
    if ( type === "vehicle" ) {
      const { value = 0, max = 0 } = app.document.system.attributes?.hp ?? {};
      const pct = max ? Math.clamp(Math.round((value / max) * 100), 0, 100) : 100;
      el.querySelector(".sheet-sidebar .pills-group > h3:has(> .fa-heart)")?.style.setProperty("--me5e-hp-pct", `${pct}%`);
    }
  });
}

/* -------------------------------------------- */

/**
 * dnd5e's vehicle sheet always summarizes a mounted weapon with "[[/attack extended]]", which prints raw text for
 * weapons that only force a saving throw (missiles, spore pods). Show the save instead for those.
 * Starship-scale damage ("(1d6) * 10") also reads better as "1d6 × 10", without the "+ 0" a vehicle's ability adds.
 */
export function patchVehicleWeaponSummary() {
  const Sheet = globalThis.dnd5e?.applications?.actor?.VehicleActorSheet;
  const original = Sheet?.prototype?._prepareItemPhysical;
  if ( !original ) return;
  Sheet.prototype._prepareItemPhysical = async function(item, ctx) {
    await original.call(this, item, ctx);
    if ( (item.type !== "weapon") || !ctx.enriched ) return;
    const activities = Array.from(item.system.activities?.values() ?? []);
    if ( !activities.some(a => a.type === "attack") ) {
      if ( !activities.some(a => a.type === "save") ) delete ctx.enriched.attack;
      else {
        const TextEditor = foundry.applications.ux.TextEditor.implementation;
        ctx.enriched.attack = await TextEditor.enrichHTML("[[/save extended]]", {
          secrets: item.isOwner, relativeTo: item, rollData: item.getRollData()
        });
      }
    }
    for ( const key of ["attack", "damage"] ) {
      if ( typeof ctx.enriched[key] === "string" ) ctx.enriched[key] = tidyDamageText(ctx.enriched[key]);
    }
  };
}

/**
 * Tidy the formula shown in a damage roll link, leaving the roll itself alone: "35 ((1d6) * 10 + 0)" becomes
 * "35 (1d6 × 10)".
 * @param {string} html
 * @returns {string}
 */
export function tidyDamageText(html) {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  for ( const link of tpl.content.querySelectorAll('[data-type="damage"]') ) {
    const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT);
    for ( let node = walker.nextNode(); node; node = walker.nextNode() ) {
      node.textContent = node.textContent
        .replace(/\s*[+-]\s*0(?![\d.])/g, "")
        .replace(/\((\d*d\d+)\)\s*\*\s*(\d+)/g, "$1 × $2");
    }
  }
  return tpl.innerHTML;
}
