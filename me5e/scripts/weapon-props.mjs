/**
 * Pure helpers for ME5e weapon properties and mods. No Foundry globals here, so the build tools can use them too.
 *
 * Property activities:
 *   Burst Fire (bst): a "Burst Fire" save activity: 10-ft cube in normal range, Dex save DC 8 + Dex + proficiency,
 *     normal weapon damage on a failure, costs 3 heat.
 *   Double Tap (dtp): a "Double Tap" bonus-action attack without the ability modifier on damage.
 *
 * Mods: a mod's effects ("fx") are applied to a snapshot of the weapon or armor taken before the first mod went in,
 * so mods can be added and removed in any order.
 */
export const MODULE_ID = "me5e-dnd5e";
export const BURST_ID = "me5eBurstFire000";
export const DOUBLE_TAP_ID = "me5eDoubleTap000";
export const MAIN_ATTACK_ID = "me5eactivity0000";
const DIE_STEPS = [2, 4, 6, 8, 10, 12];

const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

function baseActivity(_id, name) {
  return {
    _id, name, img: "", sort: 100000,
    activation: { type: "action", value: 1, override: false, condition: "" },
    consumption: { targets: [], scaling: { allowed: false, max: "" }, spellSlot: true },
    description: { chatFlavor: "" }, duration: { units: "inst", concentration: false, override: false },
    effects: [], range: { override: false },
    target: { prompt: true, template: { contiguous: false, units: "ft" }, affects: { choice: false }, override: false },
    uses: { spent: 0, recovery: [], max: "" },
    visibility: { requireMagic: false, level: { min: null, max: null } }, flags: {}
  };
}

/** The weapon's main attack activity (the first attack activity that isn't one of ours). */
export function mainAttack(system) {
  const acts = Object.values(system.activities ?? {});
  return acts.find(a => a._id === MAIN_ATTACK_ID) ?? acts.find(a => (a.type === "attack")
    && ![BURST_ID, DOUBLE_TAP_ID].includes(a._id) && !a.flags?.[MODULE_ID]?.mod);
}

function basePart(system, { withMod }) {
  const b = system.damage?.base ?? {};
  if ( !b.number || !b.denomination ) return null;
  const bonus = [withMod ? "@mod" : "", b.bonus ?? ""].filter(Boolean).join(" + ");
  return { number: b.number, denomination: b.denomination, bonus, types: [...(b.types ?? [])],
    custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } };
}

/** Add or remove the Burst Fire and Double Tap activities to match the weapon's properties. Mutates system. */
export function syncPropertyActivities(system) {
  system.activities ??= {};
  const props = new Set(system.properties ?? []);
  const main = mainAttack(system);
  delete system.activities[BURST_ID];
  delete system.activities[DOUBLE_TAP_ID];
  if ( props.has("bst") && basePart(system, { withMod: true }) ) {
    const a = baseActivity(BURST_ID, "Burst Fire");
    Object.assign(a, {
      type: "save", sort: 200000,
      range: { value: String(system.range?.value ?? ""), units: "ft", override: true },
      target: { prompt: true, override: true, template: { type: "cube", size: "10", count: "1", contiguous: false, units: "ft" },
        affects: { choice: false, type: "creature" } },
      damage: { onSave: "none", parts: [basePart(system, { withMod: true })] },
      save: { ability: ["dex"], dc: { calculation: "", formula: "8 + @abilities.dex.mod + @prof" } },
      flags: { [MODULE_ID]: { heatCost: 3 } }
    });
    a.description.chatFlavor = "Burst Fire: 10-ft cube, Dex save or take the weapon's damage. Uses 3 heat.";
    system.activities[BURST_ID] = a;
  }
  if ( props.has("dtp") && main && basePart(system, { withMod: false }) ) {
    const a = baseActivity(DOUBLE_TAP_ID, "Double Tap");
    Object.assign(a, {
      type: "attack", sort: 300000,
      activation: { type: "bonus", value: 1, override: false, condition: "After a ranged attack with this weapon" },
      attack: clone(main.attack),
      damage: { critical: { bonus: "" }, includeBase: false, parts: [basePart(system, { withMod: false }),
        ...clone(main.damage?.parts ?? [])] }
    });
    a.description.chatFlavor = "Double Tap: bonus-action second shot, no ability modifier to damage.";
    system.activities[DOUBLE_TAP_ID] = a;
  }
  return system;
}

/* -------------------------------------------- */
/*  Mods                                        */
/* -------------------------------------------- */

/** The parts of a weapon or armor item that mods may change. */
export function modBaseline(system, flags = {}) {
  return {
    properties: [...(system.properties ?? [])],
    damage: clone(system.damage ?? {}),
    range: clone(system.range ?? {}),
    activities: clone(system.activities ?? {}),
    heat: flags.heat ? { max: Number(flags.heat.max) || 0 } : null,
    armor: flags.armor ? clone(flags.armor) : null,
    shields: flags.shields ? clone(flags.shields) : null
  };
}

const stepDie = (d, steps) => {
  const i = DIE_STEPS.indexOf(d);
  return i < 0 ? d : DIE_STEPS[Math.clamp ? Math.clamp(i + steps, 0, DIE_STEPS.length - 1) : Math.min(Math.max(i + steps, 0), DIE_STEPS.length - 1)];
};
const addFormula = (a, n) => {
  if ( !n ) return a ?? "";
  const s = n > 0 ? `+ ${n}` : `- ${-n}`;
  return a ? `${a} ${s}` : String(n);
};

/**
 * Apply mods to a baseline. Returns { system: partial system changes, flags: partial flags, actorChanges }.
 * fx fields (all optional):
 *   attack, damage: flat bonuses; dice: [{ number, denomination, type }] extra damage;
 *   conditional: [{ label, number, denomination, type, damageType, heatCost }] a separate attack for situational or
 *     toggled ammo ("Shredder Rounds (vs organics)", "Cryo Ammo (on)");
 *   damageType: replace damage type; dieStep: change the damage die size by n steps;
 *   heatAdd, heatPct (percent of base heat, may be negative), heatCost (extra heat per attack);
 *   addProps, removeProps: property keys; rangeMax: { value, long }; rangePct; crit: critical threshold;
 *   shields, regen, ac: armor numbers; changes: [{ key, type, value }] actor effects while worn.
 */
export function applyMods(base, mods = []) {
  const system = { properties: [...base.properties], damage: clone(base.damage), range: clone(base.range),
    activities: clone(base.activities) };
  const out = { system, flags: {}, actorChanges: [] };
  const fxs = mods.map(m => m.fx ?? {});
  const props = new Set(system.properties);
  for ( const fx of fxs ) {
    for ( const p of fx.removeProps ?? [] ) props.delete(p);
    for ( const p of fx.addProps ?? [] ) props.add(p);
  }
  system.properties = [...props];

  const main = mainAttack(system);
  const b = system.damage?.base;
  let heatCost = 0;
  for ( const fx of fxs ) {
    if ( b ) {
      if ( fx.damage ) b.bonus = addFormula(b.bonus, fx.damage);
      if ( fx.damageType ) b.types = [fx.damageType];
      if ( fx.dieStep && b.denomination ) b.denomination = stepDie(b.denomination, fx.dieStep);
    }
    if ( main ) {
      if ( fx.attack ) main.attack.bonus = addFormula(main.attack.bonus, fx.attack);
      if ( fx.crit ) main.attack.critical.threshold = Math.min(main.attack.critical.threshold ?? 20, fx.crit);
      for ( const d of fx.dice ?? [] ) main.damage.parts.push({ number: d.number, denomination: d.denomination, bonus: "",
        types: [d.type], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } });
    }
    if ( fx.rangeMax && system.range?.value ) {
      system.range.value = Math.min(system.range.value, fx.rangeMax.value ?? Infinity);
      if ( system.range.long ) system.range.long = Math.min(system.range.long, fx.rangeMax.long ?? Infinity);
    }
    if ( fx.rangePct && system.range?.value ) {
      system.range.value = Math.round(system.range.value * (1 + fx.rangePct / 100));
      if ( system.range.long ) system.range.long = Math.round(system.range.long * (1 + fx.rangePct / 100));
    }
    heatCost += fx.heatCost ?? 0;
  }
  // Conditional damage becomes its own attack, e.g. "Shredder Rounds (vs organics)".
  fxs.forEach((fx, i) => {
    (fx.conditional ?? []).forEach((c, j) => {
      if ( !main ) return;
      const _id = `me5eMod${String(i).padStart(2, "0")}${String(j).padStart(2, "0")}00000`.slice(0, 16);
      const a = clone(main);
      a._id = _id;
      a.name = c.label;
      a.sort = 400000 + (i * 10) + j;
      a.flags = { ...(a.flags ?? {}), [MODULE_ID]: { ...(a.flags?.[MODULE_ID] ?? {}), mod: true } };
      if ( c.damageType ) {
        const part = basePart(system, { withMod: true });
        if ( part ) {
          part.types = [c.damageType];
          a.damage.includeBase = false;
          a.damage.parts.unshift(part);
        }
      }
      if ( c.number && c.denomination ) a.damage.parts.push({ number: c.number, denomination: c.denomination, bonus: "",
        types: [c.type], custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null, formula: "" } });
      if ( c.attack ) a.attack.bonus = addFormula(a.attack.bonus, c.attack);
      a.flags[MODULE_ID].heatCost = 1 + heatCost + (c.heatCost ?? 0);
      system.activities[_id] = a;
    });
  });
  if ( main ) main.flags = { ...(main.flags ?? {}), [MODULE_ID]: { ...(main.flags?.[MODULE_ID] ?? {}), heatCost: 1 + heatCost } };
  syncPropertyActivities(system);

  if ( base.heat ) {
    const baseHeat = base.heat.max;
    let max = baseHeat;
    for ( const fx of fxs ) {
      max += fx.heatAdd ?? 0;
      if ( fx.heatPct ) max += Math.trunc(baseHeat * fx.heatPct / 100);
    }
    out.flags.heat = { max: Math.max(1, max) };
  }
  if ( base.armor ) out.flags.armor = { ...base.armor, bonus: (Number(base.armor.bonus) || 0) + fxs.reduce((n, fx) => n + (fx.ac ?? 0), 0) };
  const shieldAdd = fxs.reduce((n, fx) => n + (fx.shields ?? 0), 0);
  const regenAdd = fxs.reduce((n, fx) => n + (fx.regen ?? 0), 0);
  if ( base.shields || shieldAdd || regenAdd ) out.flags.shields = {
    max: (Number(base.shields?.max) || 0) + shieldAdd, regen: (Number(base.shields?.regen) || 0) + regenAdd };
  out.actorChanges = fxs.flatMap(fx => fx.changes ?? []);
  return out;
}

/* -------------------------------------------- */
/*  Slots                                       */
/* -------------------------------------------- */

export const RANGED_SLOTS = ["magazine", "body", "ammo", "barrel", "upgrade"];
export const MELEE_SLOTS = ["grip", "strike", "upgrade"];
/** How many mods of a placement fit. ME1 upgrades share two "upgrade" slots; everything else is one per slot. */
export const SLOT_LIMIT = { upgrade: 2 };
