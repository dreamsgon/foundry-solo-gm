import { MODULE_ID, DEFAULT_CHEST_SHIELDS } from "./constants.mjs";
import {
  activateBarrier, endBarrier, getBarrier, getShields, getTechPoints, startShieldRecharge, restoreShields
} from "./resources.mjs";
import { getHeat, reloadWeapon } from "./heat.mjs";

const F = `flags.${MODULE_ID}`;
const L = key => game.i18n.localize(`ME5E.${key}`);
const pct = (v, m) => m ? Math.clamp(Math.round((v / m) * 100), 0, 100) : 0;

/* -------------------------------------------- */
/*  Actor sheets                                */
/* -------------------------------------------- */

function meter({ cls, label, value, max, name, extra = "", buttons = "", maxName = null, editable }) {
  const maxHtml = maxName && editable
    ? `<input type="number" class="me5e-max" name="${maxName}" value="${max}" min="0" step="1"
         data-tooltip="${L("Sheet.SetMax")}">`
    : `<span class="max">${max}</span>`;
  return `
  <div class="meter-group me5e-meter-group ${cls}">
    <div class="label roboto-condensed-upper">
      <span>${label}</span>
      <span class="me5e-buttons">${buttons}</span>
    </div>
    <div class="meter me5e-meter ${cls}">
      <div class="progress me5e-progress ${cls}" role="meter" aria-valuemin="0" aria-valuenow="${value}"
           aria-valuemax="${max}" style="--bar-percentage: ${pct(value, max)}%">
        <div class="label">
          <input type="number" class="me5e-value" name="${name}" value="${value}" min="0" step="1"
                 ${editable ? "" : "disabled"}>
          <span class="separator">&sol;</span>
          ${maxHtml}
          ${extra}
        </div>
      </div>
    </div>
  </div>`;
}

const button = (action, icon, tooltip) =>
  `<button type="button" class="unbutton me5e-action" data-me5e-action="${action}" data-tooltip="${tooltip}"
     aria-label="${tooltip}"><i class="${icon}" inert></i></button>`;

function renderActorResources(app, element) {
  const actor = app.document ?? app.actor;
  if ( !actor || !["character", "npc"].includes(actor.type) ) return;
  const root = element instanceof HTMLElement ? element : element[0];
  root.querySelectorAll(".me5e-resources, .me5e-npc-shields").forEach(e => e.remove());
  const anchor = root.querySelector(".meter.hit-points")?.closest(".meter-group");
  // NPC sheets keep HP in the header vitals and have no meter groups in the sidebar.
  const npcVitals = !anchor ? root.querySelector(".vitals .right") : null;
  const npcSidebar = !anchor ? root.querySelector(".sidebar") : null;
  if ( !anchor && !npcVitals ) return;

  const editable = app.isEditable;
  const shields = getShields(actor);
  const barrier = getBarrier(actor);
  const tech = getTechPoints(actor);
  const parts = [];

  if ( npcVitals ) {
    const bar = document.createElement("div");
    bar.className = `me5e-npc-shields${shields.recharging ? " recharging" : ""}`;
    bar.style.setProperty("--pct", `${pct(shields.value, shields.max)}%`);
    bar.innerHTML = `
      <div class="fill"></div>
      <span class="tag">${L("Shields.Label")}</span>
      <input type="number" name="${F}.shields.value" value="${shields.value}" min="0" ${editable ? "" : "disabled"}>
      <span>/</span>
      ${shields.fromItems || !editable ? `<span>${shields.max}</span>`
        : `<input type="number" name="${F}.shields.max" value="${shields.max}" min="0">`}
      <span class="regen">${L("Shields.Regen")}
        ${shields.fromItems || !editable ? shields.regen
          : `<input type="number" name="${F}.shields.regen" value="${shields.regen}" min="0">`}</span>
      ${editable ? button("recharge", "fa-solid fa-battery-half", L("Shields.Recharge")) : ""}`;
    npcVitals.append(bar);
    bindActions(bar, actor);
  } else {
  // Shields are always shown: anyone can wear armor.
  parts.push(meter({
    cls: `shields${shields.recharging ? " recharging" : ""}`,
    label: `${L("Shields.Label")} <span class="me5e-sub">${L("Shields.Regen")} ${shields.regen}</span>`,
    value: shields.value, max: shields.max, name: `${F}.shields.value`,
    maxName: shields.fromItems ? null : `${F}.shields.max`, editable,
    buttons: editable ? [
      shields.fromItems ? "" : `<input type="number" class="me5e-regen" name="${F}.shields.regen" value="${shields.regen}"
         min="0" step="1" data-tooltip="${L("Shields.Regen")}">`,
      button("recharge", "fa-solid fa-battery-half", L("Shields.Recharge")),
      button("restoreShields", "fa-solid fa-battery-full", L("Shields.Restore"))
    ].join("") : ""
  }));
  }

  if ( barrier.show ) {
    const usesText = Number.isFinite(barrier.uses) && barrier.uses
      ? `<span class="me5e-sub">${game.i18n.format("ME5E.Barrier.Uses", { remaining: barrier.remaining, max: barrier.uses })}</span>` : "";
    parts.push(meter({
      cls: `barrier${barrier.active ? " active" : ""}`,
      label: `${L("Barrier.Label")} ${usesText}`,
      value: barrier.ticks, max: barrier.maxTicks, name: `${F}.barrier.ticks`,
      maxName: barrier.fromClass ? null : `${F}.barrier.maxTicks`, editable,
      buttons: editable ? [
        button("barrier", "fa-solid fa-shield-halved", L("Barrier.Activate")),
        barrier.active ? button("endBarrier", "fa-solid fa-xmark", L("Barrier.End")) : ""
      ].join("") : ""
    }));
  }

  if ( tech.show ) {
    parts.push(meter({
      cls: "tech",
      label: `${L("Tech.Label")}${tech.limit ? ` <span class="me5e-sub">${game.i18n.format("ME5E.Tech.Limit", { limit: tech.limit })}</span>` : ""}`,
      value: tech.value, max: tech.max, name: `${F}.tech.value`,
      maxName: tech.fromClass ? null : `${F}.tech.max`, editable
    }));
  }

  if ( !parts.length ) return;
  const wrapper = document.createElement("div");
  wrapper.classList.add("me5e-resources");
  wrapper.innerHTML = parts.join("");
  if ( anchor ) anchor.after(wrapper);
  else npcSidebar?.prepend(wrapper);

  // Tech points are stored as "spent", but edited as "remaining".
  const techInput = wrapper.querySelector(`input[name="${F}.tech.value"]`);
  if ( techInput ) {
    techInput.removeAttribute("name");
    techInput.addEventListener("change", event => {
      event.stopPropagation();
      const value = Math.clamp(Number(event.currentTarget.value) || 0, 0, tech.max);
      actor.update({ [`${F}.tech.spent`]: tech.max - value });
    });
  }

  bindActions(wrapper, actor);
}

function bindActions(container, actor) {
  container.querySelectorAll("[data-me5e-action]").forEach(btn => btn.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    switch ( btn.dataset.me5eAction ) {
      case "recharge": return startShieldRecharge(actor);
      case "restoreShields": return restoreShields(actor);
      case "barrier": return activateBarrier(actor);
      case "endBarrier": return endBarrier(actor);
    }
  }));
}

/* -------------------------------------------- */
/*  Item sheets                                 */
/* -------------------------------------------- */

function renderItemFields(app, element) {
  const item = app.document ?? app.item;
  if ( !item ) return;
  const root = element instanceof HTMLElement ? element : element[0];
  const details = root.querySelector('.tab[data-tab="details"]');
  if ( !details ) return;
  details.querySelector(".me5e-item-fields")?.remove();
  const disabled = app.isEditable ? "" : "disabled";
  let html = "";

  if ( item.type === "weapon" ) {
    const heat = getHeat(item) ?? { max: 0, value: 0 };
    html = `
      <fieldset class="me5e-item-fields">
        <legend>${L("Heat.Label")}</legend>
        <div class="form-group">
          <label>${L("Heat.Max")}</label>
          <div class="form-fields">
            <input type="number" name="${F}.heat.max" value="${heat.max}" min="0" step="1" ${disabled}>
          </div>
          <p class="hint">${L("Heat.Hint")}</p>
        </div>
        <div class="form-group">
          <label>${L("Heat.Current")}</label>
          <div class="form-fields">
            <input type="number" name="${F}.heat.value" value="${heat.value}" min="0" step="1" ${disabled}>
            ${item.actor && heat.max ? `<button type="button" class="me5e-reload" ${disabled}>
              <i class="fa-solid fa-rotate"></i> ${L("Heat.Reload")}</button>` : ""}
          </div>
        </div>
      </fieldset>`;
  }

  else if ( item.type === "equipment" ) {
    const s = item.getFlag(MODULE_ID, "shields") ?? {};
    html = `
      <fieldset class="me5e-item-fields">
        <legend>${L("Shields.Label")}</legend>
        <div class="form-group">
          <label>${L("Shields.Max")}</label>
          <div class="form-fields">
            <input type="number" name="${F}.shields.max" value="${s.max ?? 0}" min="0" step="1" ${disabled}>
          </div>
        </div>
        <div class="form-group">
          <label>${L("Shields.Regen")}</label>
          <div class="form-fields">
            <input type="number" name="${F}.shields.regen" value="${s.regen ?? 0}" min="0" step="1" ${disabled}>
          </div>
          <p class="hint">${game.i18n.format("ME5E.Shields.ItemHint", DEFAULT_CHEST_SHIELDS)}</p>
        </div>
      </fieldset>`;
  }

  if ( !html ) return;
  details.insertAdjacentHTML("afterbegin", html);
  details.querySelector(".me5e-reload")?.addEventListener("click", event => {
    event.preventDefault();
    reloadWeapon(item);
  });
}

export function registerSheetHooks() {
  // ApplicationV2 fires render hooks for each class in the hierarchy; these cover the dnd5e 6 sheets.
  Hooks.on("renderCharacterActorSheet", renderActorResources);
  Hooks.on("renderNPCActorSheet", renderActorResources);
  Hooks.on("renderItemSheet5e", renderItemFields);
}
