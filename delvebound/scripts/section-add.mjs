/**
 * Shared by the ME5e and Delvebound character sheets (keep both copies identical).
 *
 * Adds a + button to each section header on the Features tab. It makes a new feature that lands in that section:
 * a class's features, species features, background features, other features, or active / passive when the list is
 * grouped that way. dnd5e sorts features by the item that granted them, so the new feature records that item as its
 * advancement root (no advancement is involved, so levelling down never removes it).
 */

/**
 * @param {ActorSheetV2} sheet  A dnd5e character sheet, from its _onRender.
 * @param {object} [options]
 * @param {string} [options.label]  Tooltip for the button.
 */
export function addFeatureSectionButtons(sheet, { label } = {}) {
  const actor = sheet.actor;
  if ( !sheet.isEditable || (actor?.type !== "character") ) return;
  const tip = label ?? game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(CONFIG.Item.typeLabels?.feat ?? "TYPES.Item.feat") });
  const sections = sheet.element.querySelectorAll('.tab[data-tab="features"] .items-section');
  for ( const section of sections ) {
    const header = section.querySelector(":scope > .items-header");
    if ( !header || header.querySelector(".section-add") ) continue;
    const { groupOrigin, groupActivation } = section.dataset;
    if ( !groupOrigin && !groupActivation ) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-add unbutton always-interactive";
    button.dataset.tooltip = "";
    button.ariaLabel = tip;
    button.innerHTML = '<i class="fa-solid fa-plus" inert></i>';
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      createFeature(actor, { origin: groupOrigin, activation: groupActivation });
    });
    header.querySelector(".item-name")?.after(button);
  }
}

/**
 * Make a feature that dnd5e will list in the given section.
 * @param {Actor5e} actor
 * @param {object} group
 * @param {string} [group.origin]      A class identifier, "species", "background" or "other".
 * @param {string} [group.activation]  "active" or "passive".
 */
export async function createFeature(actor, { origin, activation } = {}) {
  const data = {
    type: "feat",
    name: game.i18n.format("DOCUMENT.New", { type: game.i18n.localize(CONFIG.Item.typeLabels?.feat ?? "TYPES.Item.feat") }),
    system: {}
  };
  let root = null;
  if ( origin === "species" ) {
    root = actor.system.details?.race;
    data.system.type = { value: "race" };
  } else if ( origin === "background" ) {
    root = actor.system.details?.background;
    data.system.type = { value: "background" };
  } else if ( origin && (origin !== "other") ) {
    root = actor.classes?.[origin] ?? actor.items.find(i => (i.type === "class") && (i.identifier === origin));
    data.system.type = { value: "class" };
  }
  if ( root?.id ) data.flags = { dnd5e: { advancementRoot: `${root.id}.sheet` } };
  if ( activation === "passive" ) data.system.properties = ["trait"];
  return getDocumentClass("Item").create(data, { parent: actor, renderSheet: true });
}
