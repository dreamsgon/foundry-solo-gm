import { MODULE_ID } from "./constants.mjs";
import { getShields, getTechPoints, getBarrier } from "./resources.mjs";
import { getMcConfig } from "./mc-config.mjs";

/* Data for the Mission Computer's Character (Squad) and Ship pages. */

const L = key => game.i18n.localize(key);
const pct = (v, m) => m > 0 ? Math.round(Math.clamp((Number(v) || 0) / m, 0, 1) * 100) : 0;
const signed = n => { n = Number(n) || 0; return n >= 0 ? `+${n}` : `−${Math.abs(n)}`; };
const num = n => (Number(n) || 0).toLocaleString(game.i18n.lang);
const get = (obj, path, fallback) => foundry.utils.getProperty(obj, path) ?? fallback;
const plain = (html, max = 140) => {
  const text = String(html ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const decoded = foundry.utils.unescapeHTML?.(text) ?? text;
  return decoded.length > max ? `${decoded.slice(0, max - 1).trimEnd()}…` : decoded;
};
const canSee = (actor, level = "LIMITED") => game.user.isGM || actor.testUserPermission(game.user, level);

/* -------------------------------------------- */
/*  Squad                                       */
/* -------------------------------------------- */

function primaryParty() {
  try {
    return game.actors?.party ?? game.settings.get("dnd5e", "primaryParty")?.actor ?? null;
  } catch(err) { return null; }
}

/** Everyone in the squad: the primary party's members, else player characters, with the user's own first. */
export function squadMembers(cfg = getMcConfig()) {
  // The GM's own list, in their order.
  if ( cfg.squad.mode === "custom" && cfg.squad.members.length ) {
    return cfg.squad.members.map(id => game.actors.get(id)).filter(a => a && canSee(a));
  }
  const party = primaryParty();
  let members = [];
  const raw = party?.system?.members;
  if ( raw ) members = Array.from(raw).map(m => m?.actor ?? m).filter(a => a?.type === "character");
  if ( !members.length ) members = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
  if ( !members.length && game.user.isGM ) members = game.actors.filter(a => a.type === "character");
  const own = game.user.character;
  if ( own && !members.includes(own) ) members.unshift(own);
  members = members.filter(a => canSee(a));
  if ( own ) members.sort((a, b) => (b === own) - (a === own));
  return members;
}

export function classLine(actor) {
  const classes = actor.itemTypes?.class ?? [];
  return classes.map(c => {
    const sub = c.subclass?.name;
    return `${c.name}${sub ? ` (${sub})` : ""} ${c.system.levels ?? ""}`.trim();
  }).join(" / ");
}

export function speciesName(actor) {
  return actor.itemTypes?.race?.[0]?.name ?? actor.system?.details?.race?.name ?? "";
}

function walkSpeed(actor) {
  const mv = actor.system?.attributes?.movement ?? {};
  const speeds = mv.speeds ?? mv;
  const keys = ["walk", "fly", "swim", "climb", "burrow"];
  const best = keys.map(k => Number(speeds[k]) || 0).find(v => v > 0) ?? 0;
  return { value: best, units: mv.units ?? "ft" };
}

function loadoutOf(actor) {
  const out = [];
  const equipped = i => i.system?.equipped;
  for ( const w of (actor.itemTypes?.weapon ?? []).filter(equipped) ) {
    const dmg = (w.labels?.damages ?? []).map(d => d.label ?? d.formula).filter(Boolean).join(", ");
    out.push({ name: w.name, note: dmg || "" });
  }
  for ( const e of (actor.itemTypes?.equipment ?? []).filter(equipped) ) {
    const ac = e.system?.armor?.value;
    out.push({ name: e.name, note: e.system?.isArmor && ac ? `${L("ME5E.MC.AC")} ${ac}` : "" });
  }
  return out;
}

function specialChip(actor) {
  try {
    const tech = getTechPoints(actor);
    if ( tech.show ) return { label: L("ME5E.MC.Squad.TechPoints"), value: `${tech.value}/${tech.max}` };
    const barrier = getBarrier(actor);
    if ( barrier.show && Number.isFinite(barrier.uses) ) return { label: L("ME5E.MC.Squad.Barrier"), value: `${barrier.remaining}/${barrier.uses}` };
  } catch(err) { /* fall through */ }
  const hd = actor.system?.attributes?.hd;
  if ( hd && Number.isFinite(hd.value) ) return { label: L("ME5E.MC.Squad.HitDice"), value: `${hd.value}/${hd.max}` };
  return { label: L("ME5E.MC.Squad.HitDice"), value: "—" };
}

function levelText(a) {
  const sys = a.system ?? {};
  if ( sys.details?.level ) return `${L("ME5E.MC.Squad.Level")} ${sys.details.level}`;
  if ( a.type === "npc" && sys.details?.cr != null ) return `${L("ME5E.MC.Squad.CR")} ${globalThis.dnd5e?.utils?.formatCR?.(sys.details.cr) ?? sys.details.cr}`;
  return "";
}

export function prepareCharacterContext(app) {
  const cfg = getMcConfig();
  const members = squadMembers(cfg);
  if ( !members.some(a => a.id === app.characterId) ) app.characterId = members[0]?.id ?? null;
  const portrait = a => (cfg.squad.portrait === "token" ? a.prototypeToken?.texture?.src : null) || a.img;
  const roster = members.map(a => ({
    id: a.id, name: a.name, img: portrait(a), active: a.id === app.characterId,
    sub: cfg.squad.roles[a.id] || [speciesName(a), levelText(a)].filter(Boolean).join(" · ")
  }));
  const panels = cfg.squad.panels;
  const actor = members.find(a => a.id === app.characterId);
  if ( !actor ) return { roster, actor: null, panels };

  const sys = actor.system;
  const role = cfg.squad.roles[actor.id];
  const line = [role, speciesName(actor), classLine(actor) || levelText(actor), actor.itemTypes?.background?.[0]?.name].filter(Boolean).join(" · ");
  const base = { id: actor.id, name: actor.name, img: portrait(actor), line, full: canSee(actor, "OBSERVER"), isCharacter: actor.type === "character" };
  if ( !base.full ) return { roster, actor: base, panels };

  const hp = sys.attributes?.hp ?? {};
  let shields = { value: 0, max: 0 };
  try { shields = getShields(actor); } catch(err) { /* no shields */ }
  const xp = sys.details?.xp ?? {};
  const speed = walkSpeed(actor);
  const abilities = Object.entries(CONFIG.DND5E.abilities).map(([key, cfg]) => {
    const a = sys.abilities?.[key] ?? {};
    return { key, abbr: (cfg.abbreviation ?? key).toUpperCase(), label: cfg.label, value: a.value ?? "—", mod: signed(a.mod) };
  });
  const skills = Object.entries(sys.skills ?? {}).map(([key, s]) => ({
    key, label: CONFIG.DND5E.skills[key]?.label ?? key, total: signed(s.total), raw: Number(s.total) || 0,
    prof: s.value >= 2 ? 2 : s.value >= 1 ? 1 : s.value > 0 ? "half" : 0
  }));
  skills.sort((a, b) => (b.prof === 0 ? 0 : 1) - (a.prof === 0 ? 0 : 1) || b.raw - a.raw || a.label.localeCompare(b.label));
  const shownSkills = cfg.squad.skills === "proficient" ? skills.filter(sk => sk.prof !== 0) : skills;
  const powers = (actor.itemTypes?.spell ?? []).length;

  return {
    roster, panels, showBottom: !!(panels.skills || panels.loadout),
    actor: {
      ...base,
      level: sys.details?.level ?? 0,
      hp: { value: hp.value ?? 0, max: hp.max ?? 0, temp: hp.temp || 0, pct: pct(hp.value, hp.max) },
      shields: { value: shields.value, max: shields.max, pct: pct(shields.value, shields.max) },
      xp: { value: num(xp.value), max: xp.max ? num(xp.max) : 0, pct: xp.max ? pct((xp.value ?? 0) - (xp.min ?? 0), xp.max - (xp.min ?? 0)) : 0 },
      ac: sys.attributes?.ac?.value ?? "—",
      init: signed(sys.attributes?.init?.total ?? sys.attributes?.init?.mod),
      prof: signed(sys.attributes?.prof),
      speed: speed.value, speedUnits: speed.units,
      credits: num(sys.currency?.cr),
      special: specialChip(actor),
      abilities, skills: shownSkills,
      loadout: loadoutOf(actor),
      powers
    }
  };
}

/* -------------------------------------------- */
/*  Ship                                        */
/* -------------------------------------------- */

export function primaryShipId() {
  const uuid = game.settings.get(MODULE_ID, "mcConfig")?.shipUuid ?? "";
  const id = uuid.split(".").pop();
  return game.actors.get(id)?.id ?? null;
}

export function fleet(cfg = getMcConfig()) {
  const primary = primaryShipId();
  const visible = a => game.user.isGM || primary === a.id || a.testUserPermission(game.user, "LIMITED");
  if ( cfg.fleet.mode === "custom" && cfg.fleet.ships.length ) {
    const ships = cfg.fleet.ships.map(id => game.actors.get(id)).filter(a => a && visible(a));
    const p = game.actors.get(primary);
    if ( p && !ships.includes(p) ) ships.unshift(p);
    return ships;
  }
  const ships = game.actors.filter(a => a.type === "vehicle" && visible(a));
  ships.sort((a, b) => (b.id === primary) - (a.id === primary) || a.name.localeCompare(b.name));
  return ships;
}

const titleCase = s => String(s ?? "").replace(/(^|[\s-])(\w)/g, (m, p, c) => p + c.toUpperCase());

export function prepareShipContext(app) {
  const cfg = getMcConfig();
  const ships = fleet(cfg);
  const image = a => cfg.fleet.images[a.id] || a.img;
  const primary = primaryShipId();
  if ( !ships.some(a => a.id === app.shipId) ) app.shipId = ships[0]?.id ?? null;
  const roster = ships.map(a => {
    const f = a.getFlag(MODULE_ID, "vehicle") ?? {};
    return {
      id: a.id, name: a.name, img: image(a), active: a.id === app.shipId,
      sub: [a.id === primary ? L("ME5E.MC.Ship.Primary") : "", cfg.fleet.taglines[a.id] || titleCase(f.class ?? a.system?.traits?.size ?? "")].filter(Boolean).join(" · ")
    };
  });
  const isGM = game.user.isGM;
  const panels = cfg.fleet.panels;
  const actor = ships.find(a => a.id === app.shipId);
  if ( !actor ) return { roster, ship: null, isGM, panels };

  const sys = actor.system;
  const f = actor.getFlag(MODULE_ID, "vehicle") ?? {};
  const hp = sys.attributes?.hp ?? {};
  let shields = { value: 0, max: 0 };
  try { shields = getShields(actor); } catch(err) { /* none */ }
  const sizeLabel = CONFIG.DND5E.actorSizes?.[sys.traits?.size]?.label ?? "";
  const kind = titleCase(f.kind ?? sys.details?.type ?? "");
  const speed = walkSpeed(actor);
  const range = f.range ? `${num(f.range.distance)} ${f.range.units === "ftlu" ? L("ME5E.MC.Ship.FTL") : f.range.units}` : "";
  const crewMin = sys.crew?.max ?? null;
  const crew = f.crewMaxText ? (crewMin ? `${crewMin}–${f.crewMaxText}` : f.crewMaxText) : (crewMin ?? "");
  const cargo = f.cargoText ?? sys.attributes?.capacity?.cargo?.value ?? "";
  const specs = [
    { label: L("ME5E.MC.Ship.Class"), value: titleCase(f.class) || sizeLabel },
    { label: L("ME5E.MC.Ship.Type"), value: kind },
    { label: L("ME5E.MC.Speed"), value: f.speed ?? (speed.value ? `${speed.value} ${speed.units}` : "") },
    { label: L("ME5E.MC.Ship.Range"), value: range },
    { label: L("ME5E.MC.Ship.Crew"), value: crew },
    { label: L("ME5E.MC.Ship.Cargo"), value: cargo !== "" ? `${cargo} ${sys.attributes?.capacity?.cargo?.units ?? ""}`.trim() : "" },
    { label: L("ME5E.MC.Ship.Size"), value: sizeLabel }
  ].filter(s => s.value !== "" && s.value != null).slice(0, 8);

  const weapons = (actor.itemTypes?.weapon ?? []).map(w => {
    const dmg = (w.labels?.damages ?? []).map(d => d.label ?? d.formula).filter(Boolean).join(", ");
    return { name: w.name, note: dmg || plain(w.system?.description?.value, 110) };
  });
  const systems = actor.items.filter(i => i.type !== "weapon").map(i => ({
    name: i.name, note: plain(i.system?.description?.value, 110)
  }));

  return {
    roster, isGM, panels,
    ship: {
      id: actor.id, name: actor.name, img: image(actor), isPrimary: actor.id === primary,
      line: cfg.fleet.taglines[actor.id] || [titleCase(f.class), kind].filter(Boolean).join(" · ") || sizeLabel,
      hp: { value: num(hp.value), max: num(hp.max), pct: pct(hp.value, hp.max) },
      shields: { value: num(shields.value), max: shields.max ? num(shields.max) : 0, pct: pct(shields.value, shields.max) },
      ac: sys.attributes?.ac?.value ?? sys.attributes?.ac?.flat ?? "—",
      threshold: hp.dt ?? null,
      challenge: f.challenge || "",
      specs, weapons, systems
    }
  };
}
