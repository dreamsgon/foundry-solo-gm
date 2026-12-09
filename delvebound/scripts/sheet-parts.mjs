/**
 * HTML for the pieces the Delvebound sheet adds to the dnd5e character sheet. These are plain functions of their
 * inputs (no Foundry globals), so the preview tool can render them outside Foundry too.
 */

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** A constellation as inline SVG. */
export function constellationSVG(sign, { cls = "delve-constellation" } = {}) {
  if ( !sign ) return "";
  const lines = sign.lines.map(([a, b]) => {
    const [x1, y1] = sign.stars[a];
    const [x2, y2] = sign.stars[b];
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join("");
  const stars = sign.stars.map(([x, y, r]) =>
    `<circle class="halo" cx="${x}" cy="${y}" r="${(r * 2.6).toFixed(1)}"/><circle class="star" cx="${x}" cy="${y}" r="${r}"/>`
  ).join("");
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><g class="lines">${lines}</g><g class="stars">${stars}</g></svg>`;
}

/**
 * The Magicka meter, styled like dnd5e's hit point meter.
 * @param {object} m          From getMagicka().
 * @param {object} opts
 * @param {boolean} opts.editable   Edit mode: shows the bonus/override inputs.
 * @param {boolean} opts.owner      Can change the current value.
 * @param {function} opts.t         Localizer for DELVE.* keys.
 * @param {string} opts.flag        Flag path prefix.
 */
export function magickaMeterHTML(m, { editable, owner, t, flag }) {
  const maxField = editable
    ? `<input type="number" class="delve-magicka-override" name="${flag}.override" value="${m.override || ""}"
         placeholder="${m.fromSlots}" min="0" step="1" data-tooltip="${esc(t("Magicka.OverrideHint"))}">`
    : "";
  const bonusField = editable
    ? `<label class="delve-magicka-bonus" data-tooltip="${esc(t("Magicka.BonusHint"))}">
         <span>${esc(t("Magicka.Bonus"))}</span>
         <input type="number" name="${flag}.bonus" value="${m.bonus || 0}" step="1">
       </label>` : "";
  const maxLevel = m.maxLevel
    ? `<span class="delve-sub" data-tooltip="${esc(t("Magicka.MaxLevelHint"))}">${esc(t("Magicka.MaxLevel"))} ${m.maxLevel}</span>` : "";
  return `
  <div class="meter-group delve-magicka-group">
    <div class="label roboto-condensed-upper">
      <span>${esc(t("Magicka.Label"))} ${maxLevel}</span>
      <span class="delve-buttons">
        ${owner ? `<button type="button" class="unbutton delve-action" data-delve-action="restoreMagicka"
            data-tooltip="${esc(t("Magicka.Restore"))}" aria-label="${esc(t("Magicka.Restore"))}">
            <i class="fa-solid fa-rotate-left" inert></i></button>` : ""}
      </span>
    </div>
    <div class="meter sectioned magicka meter-lg">
      <div class="progress magicka" role="meter" aria-valuemin="0" aria-valuenow="${m.value}" aria-valuemax="${m.max}"
           style="--bar-percentage: ${m.pct}%">
        <div class="label">
          <input type="number" class="delve-magicka-value uninput" value="${m.value}" min="0" max="${m.max}" step="1"
                 aria-label="${esc(t("Magicka.Label"))}" ${owner ? "" : "disabled"}>
          <span class="separator">&sol;</span>
          <span class="max">${m.max}</span>
        </div>
      </div>
    </div>
    ${editable ? `<div class="delve-magicka-config">${bonusField}<label class="delve-magicka-max"
       data-tooltip="${esc(t("Magicka.OverrideHint"))}"><span>${esc(t("Magicka.Override"))}</span>${maxField}</label></div>` : ""}
  </div>`;
}

/**
 * The birthsign medallion that sits on the portrait.
 * @param {object} b
 * @param {string} b.key            Selected sign key, or "".
 * @param {object} b.signs          BIRTHSIGNS.
 * @param {function} b.signName     key -> display name.
 * @param {boolean} b.editable
 * @param {string} b.flag           Flag path for the select.
 * @param {function} t
 */
export function birthsignHTML({ key, signs, signName, editable, flag, itemName, art }, t) {
  const sign = signs[key];
  const name = itemName || (sign ? signName(key) : "");
  const guardian = sign?.guardian ? t("Birthsign.ChargeOf", { guardian: signName(sign.guardian) })
    : key === "serpent" ? t("Birthsign.Wanderer") : sign ? t("Birthsign.Guardian") : "";
  const select = editable ? `<select name="${flag}" class="delve-birthsign-select" aria-label="${esc(t("Birthsign.Label"))}">
      <option value="">${esc(t("Birthsign.None"))}</option>
      ${Object.keys(signs).map(k => `<option value="${k}" ${k === key ? "selected" : ""}>${esc(signName(k))}</option>`).join("")}
    </select>` : "";
  return `
  <div class="delve-birthsign ${sign ? "" : "empty"}" data-sign="${esc(key)}"
       data-tooltip="${esc(sign ? `${name}${guardian ? ` · ${guardian}` : ""}` : t("Birthsign.Choose"))}">
    <div class="delve-birthsign-disc ${art ? "has-art" : ""}">${art || (sign ? constellationSVG(sign) : `<i class="fa-solid fa-star" inert></i>`)}</div>
    <div class="delve-birthsign-text">
      <span class="delve-birthsign-caption">${esc(t("Birthsign.Label"))}</span>
      ${editable ? select : `<span class="delve-birthsign-name">${esc(name || t("Birthsign.None"))}</span>`}
    </div>
  </div>`;
}

/** Ancestry · Birthsign line under the class line in the header. */
export function headerSublineHTML({ ancestry, background, birthsign }) {
  const parts = [ancestry, background, birthsign].filter(Boolean).map(p => `<span>${esc(p)}</span>`);
  if ( !parts.length ) return "";
  return `<div class="delve-subline">${parts.join(`<i class="delve-dot" aria-hidden="true">◆</i>`)}</div>`;
}

/** Spell section label with its magicka cost, e.g. "1st Level · 2 Magicka". */
export function spellSectionCostHTML(cost, t) {
  return `<span class="delve-spell-cost" data-tooltip="${esc(t("Magicka.CostHint"))}">
    <i class="fa-solid fa-droplet" inert></i> ${cost} ${esc(t("Magicka.Short"))}</span>`;
}

/** The order of the Favorites tab's groups. */
export const FAVORITE_GROUPS = ["weapons", "spells", "features", "gear", "skills", "slots", "effects", "other"];

/**
 * Sort a favorites list (dnd5e's <ul> of li[data-favorite-id]) into groups, each under a heading: weapons, spells,
 * features, gear, skills and tools, spell slots, effects. Spells go by level, everything else by name.
 * @param {HTMLUListElement} list
 * @param {(li: HTMLLIElement) => {type?: string, level?: number}} itemOf  The favorite's item type and spell level.
 * @param {(group: string) => string} label  The heading for a group.
 * @param {string} [lang]
 */
export function sortFavorites(list, itemOf, label, lang) {
  const groupOf = (li, type) => {
    if ( li.classList.contains("effect") ) return "effects";
    if ( li.classList.contains("slots") ) return "slots";
    if ( li.classList.contains("skill") || li.classList.contains("tool") ) return "skills";
    if ( !type ) return "other";
    if ( type === "weapon" ) return "weapons";
    if ( type === "spell" ) return "spells";
    if ( ["feat", "race", "background", "class", "subclass", "facility"].includes(type) ) return "features";
    return "gear";
  };
  const entries = Array.from(list.querySelectorAll(":scope > li[data-favorite-id]"), li => {
    const { type, level } = itemOf(li) ?? {};
    return { li, group: groupOf(li, type), level: Number(level ?? li.dataset.level) || 0,
      name: li.querySelector(".title")?.textContent.trim() ?? "" };
  });
  list.querySelectorAll(":scope > .delve-fav-group").forEach(h => h.remove());
  if ( !entries.length ) return;
  entries.sort((a, b) => (FAVORITE_GROUPS.indexOf(a.group) - FAVORITE_GROUPS.indexOf(b.group)) || (a.level - b.level)
    || a.name.localeCompare(b.name, lang));
  const drop = list.querySelector(":scope > li.drop");
  let current;
  for ( const entry of entries ) {
    if ( entry.group !== current ) {
      current = entry.group;
      const heading = document.createElement("li");
      heading.className = "delve-fav-group";
      heading.setAttribute("role", "presentation");
      heading.textContent = label(current);
      list.insertBefore(heading, drop);
    }
    list.insertBefore(entry.li, drop);
  }
}
