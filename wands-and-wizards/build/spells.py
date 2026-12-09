"""Wands & Wizards spells and potions, read from the saved Notion pages."""
import re
from lib import Pack, make_id, source, slug
import ws

BOOK = "Wands & Wizards"

SPELL_PAGES = [pid for pid, p in ws.PAGES.items() if p["path"].endswith("Players Guide / Spells / Spells")]
POTION_PAGES = [pid for pid, p in ws.PAGES.items() if p["path"].endswith("Players Guide / Potions / Potions")]
INGREDIENT_PAGE = "41a9cb8aeab581e38fa7ce4e651c8d9c"

# Wizarding disciplines become custom dnd5e spell schools (registered by the module at init).
DISCIPLINES = {
    "charm": ("chm", "Charms", "#3a6ea5", "icons/magic/light/explosion-star-glow-blue-purple.webp"),
    "curse": ("jhc", "Jinxes, Hexes, and Curses", "#7a1a2a", "icons/magic/unholy/hand-weapon-glow-black-green.webp"),
    "transfiguration": ("trf", "Transfiguration", "#5b7a2e", "icons/magic/control/energy-stream-link-spiral-teal.webp"),
    "healing": ("hea", "Healing", "#2f7a5a", "icons/magic/life/heart-cross-strong-flame-green.webp"),
    "divination": ("div", "Divination", "#6a4a8a", "icons/magic/perception/orb-crystal-ball-scrying-blue.webp"),
}

ABILITIES = {"strength": "str", "dexterity": "dex", "constitution": "con", "intelligence": "int", "wisdom": "wis", "charisma": "cha"}
DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic",
                "radiant", "slashing", "thunder"]
UNITS = {"round": "round", "rounds": "round", "minute": "minute", "minutes": "minute", "hour": "hour", "hours": "hour",
         "day": "day", "days": "day", "week": "day", "turn": "turn"}


def ordinal_level(s):
    m = re.match(r"(\d)", s)
    return int(m.group(1)) if m else 0


def parse_activation(s):
    s = s.strip()
    low = s.lower()
    if re.match(r"(an? )?(bonus action|reaction|action)\b", low):
        low = "1 " + re.sub(r"^an? ", "", low)
    cond = ""
    m = re.search(r"which you take (.*)", s)
    if m:
        cond = m.group(1).rstrip(".")
    if low.startswith("1 bonus action"):
        return {"type": "bonus", "value": 1, "condition": cond}
    if low.startswith("1 reaction"):
        return {"type": "reaction", "value": 1, "condition": cond}
    if low.startswith("1 action"):
        return {"type": "action", "value": 1, "condition": cond}
    m = re.match(r"(\d+)\s+(minute|minutes|hour|hours)", low)
    if m:
        return {"type": "minute" if "minute" in m.group(2) else "hour", "value": int(m.group(1)), "condition": ""}
    return {"type": "action", "value": 1, "condition": cond}


def parse_duration(s):
    low = s.lower().strip()
    conc = low.startswith("concentration") or low.startswith("dedication")
    if "instantaneous" in low:
        return {"value": "", "units": "inst", "special": ""}, conc
    if "until dispelled" in low:
        return {"value": "", "units": "perm", "special": ""}, conc
    m = re.search(r"(\d+)\s+(round|rounds|minute|minutes|hour|hours|day|days|turn)", low)
    if m:
        return {"value": m.group(1), "units": UNITS[m.group(2)], "special": ""}, conc
    return {"value": "", "units": "spec", "special": s.strip()}, conc


def parse_range(s):
    low = s.lower()
    rng = {"value": None, "units": "", "special": ""}
    tpl = None
    m = re.search(r"(\d+)[ -]?(?:foot|feet|ft)[ -]?(?:radius[ -])?(cone|cube|sphere|hemisphere|line|cylinder)", low)
    if m:
        kind = {"hemisphere": "radius", "sphere": "sphere"}.get(m.group(2), m.group(2))
        tpl = {"count": "", "contiguous": False, "type": kind, "size": m.group(1), "width": "", "height": "", "units": "ft"}
    if low.startswith("self"):
        rng["units"] = "self"
    elif low.startswith("touch"):
        rng["units"] = "touch"
    else:
        m2 = re.match(r"(\d[\d,]*)\s*(feet|foot|ft|miles?)", low)
        if m2:
            rng["value"] = m2.group(1).replace(",", "")
            rng["units"] = "mi" if m2.group(2).startswith("mile") else "ft"
        else:
            rng["units"] = "spec"
            rng["special"] = s
    return rng, tpl


DICE = r"(\d+)d(\d+)"


def damage_part(number, die, dtype, bonus="", scale=None):
    return {"number": int(number), "denomination": int(die), "bonus": bonus, "types": [dtype],
            "custom": {"enabled": False, "formula": ""},
            "scaling": {"mode": "whole" if scale else "", "number": scale or 1, "formula": ""}}


def activity_base(aid, kind, name=""):
    return {"_id": aid, "type": kind, "name": name, "sort": 0,
            "activation": {"type": "action", "value": None, "condition": "", "override": False},
            "consumption": {"targets": [], "scaling": {"allowed": False, "max": ""}, "spellSlot": True},
            "description": {"chatFlavor": ""},
            "duration": {"concentration": False, "value": "", "units": "inst", "special": "", "override": False},
            "effects": [], "range": {"override": False}, "target": {"prompt": True, "override": False},
            "uses": {"spent": 0, "recovery": [], "max": ""}}


def spell_activities(key, text, level):
    """Make dnd5e activities from the rules text: spell attacks, saves, healing, or a plain utility."""
    acts = {}
    plain = ws.strip_tags(text)
    scale = None
    m = re.search(r"(?:damage|healing)[^.]*?increases by (\d+)d\d+", plain)
    if m:
        scale = int(m.group(1))
    if level == 0 and re.search(r"increases by \d+d\d+ when you reach", plain):
        scale = 1

    def first_damage(after=0):
        mm = re.search(DICE + r"\)? (" + "|".join(DAMAGE_TYPES) + r") damage", plain[after:])
        if not mm:
            mm = re.search(r"\(" + DICE + r"\) (" + "|".join(DAMAGE_TYPES) + r") damage", plain[after:])
        return mm

    atk = re.search(r"[Mm]ake a (ranged|melee) spell attack", plain)
    save = re.search(r"(?:make|succeed on) an? (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw", plain)
    heal = re.search(r"regains? (?:a number of )?(?:hit points equal to )?" + DICE + r"(?: \+ (?:your spellcasting ability modifier|2|3))?", plain)
    if not heal:
        heal = re.search(r"regains? hit points equal to " + DICE + r"( \+ your spellcasting ability modifier)?", plain)

    if atk:
        aid = make_id(key, "attack")
        a = activity_base(aid, "attack")
        a["attack"] = {"ability": "", "bonus": "", "critical": {"threshold": None}, "flat": False,
                       "type": {"value": atk.group(1), "classification": "spell"}}
        dm = first_damage(atk.start())
        a["damage"] = {"critical": {"bonus": ""}, "includeBase": True,
                       "parts": [damage_part(dm.group(1), dm.group(2), dm.group(3), scale=scale)] if dm else []}
        acts[aid] = a
        if save and save.start() > atk.start():
            sid = make_id(key, "save")
            s = activity_base(sid, "save", "Saving Throw")
            s["save"] = {"ability": [ABILITIES[save.group(1).lower()]], "dc": {"calculation": "spellcasting", "formula": ""}}
            s["damage"] = {"onSave": "half" if "half" in plain else "none", "parts": []}
            s["sort"] = 1
            acts[sid] = s
    elif save:
        sid = make_id(key, "save")
        s = activity_base(sid, "save")
        s["save"] = {"ability": [ABILITIES[save.group(1).lower()]], "dc": {"calculation": "spellcasting", "formula": ""}}
        dm = first_damage()
        s["damage"] = {"onSave": "half" if re.search(r"half as much damage|half the (initial )?damage", plain) else "none",
                       "parts": [damage_part(dm.group(1), dm.group(2), dm.group(3), scale=scale)] if dm else []}
        acts[sid] = s
    elif heal:
        hid = make_id(key, "heal")
        h = activity_base(hid, "heal")
        bonus = "@mod" if "spellcasting ability modifier" in plain[heal.start():heal.end() + 60] else ""
        h["healing"] = {"number": int(heal.group(1)), "denomination": int(heal.group(2)), "bonus": bonus, "types": ["healing"],
                        "custom": {"enabled": False, "formula": ""},
                        "scaling": {"mode": "whole" if scale else "", "number": scale or 1, "formula": ""}}
        acts[hid] = h
    else:
        uid = make_id(key, "utility")
        u = activity_base(uid, "utility")
        u["roll"] = {"formula": "", "name": "", "prompt": False, "visible": False}
        acts[uid] = u
    return acts


SPELL_RE = re.compile(r"^### \[(?:<b>)?(.+?)(?:</b>)?\]\([^)]*\)\s*$", re.M)


def parse_spells():
    text = "\n".join(ws.page(pid) for pid in sorted(SPELL_PAGES, key=lambda p: ws.PAGES[p]["title"]))
    heads = list(SPELL_RE.finditer(text))
    spells = []
    for i, h in enumerate(heads):
        body = text[h.end(): heads[i + 1].start() if i + 1 < len(heads) else len(text)]
        name = h.group(1).strip()
        sub = re.search(r"<i>(.+?)</i>", body)
        subtitle = ws.strip_tags(sub.group(1)) if sub else ""
        epithet, _, kind = subtitle.rpartition(" - ")
        ritual = "(ritual)" in kind.lower()
        kind_l = kind.lower()
        disc = next((d for d in DISCIPLINES if d in kind_l), "charm")
        level = 0 if "cantrip" in kind_l else ordinal_level(kind)
        fields = dict(re.findall(r"- <b>([^<]+?):</b>\s*(.+)", body))
        # Rules text: everything after the second horizontal rule (or after the field list).
        parts = re.split(r"\n---\n", body)
        rules = parts[2] if len(parts) > 2 else re.sub(r".*- <b>Duration:</b>[^\n]*\n", "", body, flags=re.S)
        rules = rules.strip()
        spells.append(dict(name=name, epithet=epithet.strip(), disc=disc, level=level, ritual=ritual,
                           casting=fields.get("Casting Time", "1 action"), range=fields.get("Range", ""),
                           duration=fields.get("Duration", ""), tags=fields.get("Tags", ""), rules=rules))
    return spells


def make_spell(pack, s, folder, book=BOOK, extra_flags=None):
    """Write one spell item. `s` holds name, epithet, disc, level, ritual, casting, range, duration, tags, rules."""
    school, label, _, img = DISCIPLINES[s["disc"]]
    tags = ws.strip_tags(s["tags"])
    dark = "Dark" in tags
    unforgivable = "Unforgivable" in tags
    defensive = "Defensive" in tags
    som = re.search(r"School of Magic - (.+)", tags)
    activation = parse_activation(s["casting"])
    duration, conc = parse_duration(s["duration"])
    rng, tpl = parse_range(s["range"])
    dedication = s["duration"].lower().startswith("dedication")
    key = f"spell-{s['name']}"
    props = ["vocal", "somatic"] + (["concentration"] if conc else []) + (["ritual"] if s["ritual"] else [])
    head = f"<em>{s['epithet']}</em>" if s.get("epithet") else ""
    if tags:
        head += (" &middot; " if head else "") + f"<strong>{tags}</strong>"
    if s.get("list"):
        head += (" &middot; " if head else "") + f"{s['list']}"
    header = f"<p>{head}</p>" if head else ""
    notes = []
    if dedication:
        notes.append("<p><strong>Dedication.</strong> Keep concentration and use your action at the start of each of your turns to maintain this spell. Casting another spell, losing line of sight to the target, or losing concentration ends it.</p>")
    if dark:
        notes.append("<p><strong>Dark.</strong> Damage from this spell can kill. Using it on beings may call for a corruption roll.</p>")
    elif re.search(r"damage", s["rules"]):
        notes.append("<p><em>Non-lethal: a creature reduced to 0 hit points by this spell is knocked out, not killed.</em></p>")
    desc = header + ws.to_html(s["rules"]) + "".join(notes)
    system = {
        "description": {"value": desc, "chat": ""}, "source": source(book), "identifier": slug(s["name"]),
        "activation": activation, "duration": duration, "range": rng,
        "target": {"affects": {"count": "", "type": "", "choice": False, "special": ""},
                   "template": tpl or {"count": "", "contiguous": False, "type": "", "size": "", "width": "", "height": "", "units": "ft"}},
        "level": s["level"], "school": school, "properties": props,
        "materials": {"value": "A wand", "consumed": False, "cost": 0, "supply": 0},
        "method": "spell", "prepared": 0, "sourceClass": "",
        "activities": spell_activities(key, s["rules"], s["level"]), "uses": {"max": "", "spent": 0, "recovery": []}
    }
    if conc:
        for a in system["activities"].values():
            a["duration"]["concentration"] = True
    flags = {"kind": "spell", "discipline": s["disc"], "dark": dark, "unforgivable": unforgivable,
             "defensive": defensive, "dedication": dedication, "schoolOfMagic": ws.strip_tags(som.group(1)) if som else ""}
    flags.update(extra_flags or {})
    if dark:
        img = "icons/magic/unholy/orb-glowing-purple.webp" if not unforgivable else "icons/magic/unholy/silhouette-evil-horned-giant.webp"
    pack.item(s["name"], "spell", system, img, folder=folder, flags=flags, key=key)


def build_spells(pack):
    folders = {d: pack.folder(v[1], color=v[2], sort=i) for i, (d, v) in enumerate(DISCIPLINES.items())}
    spells = parse_spells()
    for s in spells:
        make_spell(pack, s, folders[s["disc"]])
    return spells


# ------------------------------------------------------------------ #
#  Potions                                                            #
# ------------------------------------------------------------------ #

RARITY = {"common": "common", "uncommon": "uncommon", "rare": "rare", "very rare": "veryRare", "legendary": "legendary"}
PRICE = {"common": 50, "uncommon": 150, "rare": 500, "veryRare": 5000, "legendary": 25000}
INGREDIENT_PRICE = {"common": 2, "uncommon": 10, "rare": 50, "veryRare": 250, "legendary": 1000}
POTION_IMG = {"potion": "icons/consumables/potions/bottle-round-corked-orange.webp",
              "poison": "icons/consumables/potions/bottle-bulb-corked-green.webp",
              "love": "icons/consumables/potions/bottle-round-corked-pink.webp"}


def parse_potions():
    text = "\n".join(ws.page(pid) for pid in sorted(POTION_PAGES, key=lambda p: ws.PAGES[p]["title"]))
    text = re.sub(r"^# .*$", "", text, flags=re.M)
    heads = list(re.finditer(r"^### (?:<b>)?(.+?)(?:</b>)?\s*$", text, re.M))
    out = []
    for i, h in enumerate(heads):
        body = text[h.end(): heads[i + 1].start() if i + 1 < len(heads) else len(text)]
        body = re.split(r"\n(?=# )", body)[0]
        name = h.group(1).strip()
        m = re.search(r"<i>\s*(Potion|Poison|Love potion),\s*(common|uncommon|rare|very rare|legendary)\s*</i>", body, re.I)
        if not m:
            continue
        kind = m.group(1).lower().split()[0]
        rarity = RARITY[m.group(2).lower()]
        rest = body[m.end():]
        recipe = re.search(r"<b>Recipe:</b>\s*\n((?:\s*- .*\n?)*)", rest)
        ingredients = re.findall(r"- (.+)", recipe.group(1)) if recipe else []
        variants = re.findall(r"- <b>(Flawed|Exceptional) [^<]*?:\s*</b>\s*\n?\s*(?:- )?(.+)", rest)
        effect = rest[:recipe.start()] if recipe else re.split(r"\n- <b>(?:Flawed|Exceptional)", rest)[0]
        antidote = re.search(r"<b>Antidote to:</b>\s*(.+)", effect)
        effect = re.sub(r"\n?-?\s*<b>Antidote to:</b>.*", "", effect)
        effect = re.sub(r"\n---\n", "\n", "\n" + effect).strip()
        out.append(dict(name=name, kind=kind, rarity=rarity, effect=effect, ingredients=ingredients,
                        antidote=ws.strip_tags(antidote.group(1)) if antidote else "",
                        variants=[(q, ws.strip_tags(t)) for q, t in variants]))
    return out


def potion_activity(key, p):
    plain = ws.strip_tags(p["effect"])
    heal = re.search(r"regain (" + DICE + r"(?: \+ \d+)?) hit points", plain)
    save = re.search(r"DC (\d+) (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) saving throw", plain)
    acts = {}
    if heal:
        hid = make_id(key, "heal")
        a = activity_base(hid, "heal")
        a["consumption"] = {"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}],
                            "scaling": {"allowed": False, "max": ""}, "spellSlot": False}
        bonus = re.search(r"\+ (\d+)", heal.group(1))
        a["healing"] = {"number": int(heal.group(2)), "denomination": int(heal.group(3)), "bonus": bonus.group(1) if bonus else "",
                        "types": ["healing"], "custom": {"enabled": False, "formula": ""}, "scaling": {"mode": "", "number": 1, "formula": ""}}
        acts[hid] = a
    elif save:
        sid = make_id(key, "save")
        a = activity_base(sid, "save")
        a["consumption"] = {"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}],
                            "scaling": {"allowed": False, "max": ""}, "spellSlot": False}
        a["save"] = {"ability": [ABILITIES[save.group(2).lower()]], "dc": {"calculation": "", "formula": save.group(1)}}
        dm = re.search(r"\((" + DICE + r")\) poison damage", plain)
        a["damage"] = {"onSave": "half" if "half as much" in plain else "none",
                       "parts": [damage_part(dm.group(2), dm.group(3), "poison")] if dm else []}
        acts[sid] = a
    else:
        uid = make_id(key, "use")
        a = activity_base(uid, "utility")
        a["consumption"] = {"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}],
                            "scaling": {"allowed": False, "max": ""}, "spellSlot": False}
        a["roll"] = {"formula": "", "name": "", "prompt": False, "visible": False}
        acts[uid] = a
    return acts


def consumable_system(desc, rarity, price, kind, subtype, uses=1, activities=None, weight=0.1):
    return {
        "description": {"value": desc, "chat": ""}, "source": source(BOOK), "quantity": 1,
        "weight": {"value": weight, "units": "lb"}, "price": {"value": price, "denomination": "gp"},
        "attunement": "", "equipped": False, "rarity": rarity, "identified": True,
        "uses": {"max": str(uses) if uses else "", "spent": 0, "recovery": [], "autoDestroy": bool(uses)},
        "type": {"value": kind, "subtype": subtype}, "unidentified": {"description": ""}, "container": None,
        "properties": ["mgc"] if kind == "potion" else [], "activities": activities or {}, "damage": {"base": None, "replace": False},
        "magicalBonus": None, "attuned": False, "identifier": ""
    }


def build_potions(pack):
    labels = {"potion": "Potions", "poison": "Poisons", "love": "Love Potions"}
    f_kind = {k: pack.folder(v, sort=i) for i, (k, v) in enumerate(labels.items())}
    f_ing = pack.folder("Ingredients", sort=9, color="#5a4630")
    potions = parse_potions()
    for p in potions:
        key = f"potion-{p['name']}"
        recipe = "".join(f"<li>{ws.inline(x)}</li>" for x in p["ingredients"])
        var = "".join(f"<li><strong>{q}.</strong> {t}</li>" for q, t in p["variants"])
        desc = ws.to_html(p["effect"])
        if p["antidote"]:
            desc += f"<p><strong>Antidote to:</strong> {p['antidote']}</p>"
        if recipe:
            desc += f"<h3>Recipe</h3><ul>{recipe}</ul>"
        if var:
            desc += f"<h3>Quality</h3><ul>{var}</ul>"
        kind = "poison" if p["kind"] == "poison" else "potion"
        sub = "ingested" if kind == "poison" else ""
        system = consumable_system(desc, p["rarity"], PRICE[p["rarity"]], kind, sub, activities=potion_activity(key, p))
        flags = {"kind": "potion", "potionKind": p["kind"], "recipe": p["ingredients"], "antidoteTo": p["antidote"],
                 "quality": "normal", "variants": {q.lower(): t for q, t in p["variants"]}}
        pack.item(p["name"], "consumable", system, POTION_IMG[p["kind"]], folder=f_kind[p["kind"]], flags=flags, key=key)
    # Ingredients
    body = ws.page(INGREDIENT_PAGE)
    rarity = None
    n = 0
    for line in body.split("\n"):
        m = re.match(r"###\s*(?:<b>)?(Common|Uncommon|Rare|Very Rare|Legendary) Ingredients", line)
        if m:
            rarity = RARITY[m.group(1).lower()]
            continue
        m = re.match(r"- (.+)", line)
        if m and rarity:
            name = m.group(1).strip()
            name = name[0].upper() + name[1:]
            desc = f"<p>A {('very rare' if rarity == 'veryRare' else rarity)} potion ingredient.</p>"
            used = [p["name"] for p in potions if any(name.lower().split(" of ")[-1].rstrip("s") in x.lower() for x in p["ingredients"])]
            if used:
                desc += "<p><strong>Used in:</strong> " + ", ".join(used) + "</p>"
            sysd = consumable_system(desc, rarity, INGREDIENT_PRICE[rarity], "trinket", "", uses=0, weight=0.1)
            sysd["properties"] = []
            pack.item(name, "loot", {k: v for k, v in sysd.items() if k in ("description", "source", "quantity", "weight", "price", "rarity", "identified", "unidentified", "container", "properties")} | {"type": {"value": "material", "subtype": ""}},
                      ingredient_img(name), folder=f_ing, flags={"kind": "ingredient"}, key=f"ingredient-{name}")
            n += 1
    return potions, n


def ingredient_img(name):
    n = name.lower()
    if n.startswith("bundle") or "leaves" in n or "root" in n or "cabbage" in n or "grass" in n:
        return "icons/consumables/plants/leaf-herb-green.webp"
    if n.startswith("powdered"):
        return "icons/commodities/materials/powder-grey.webp"
    if n.startswith(("flask", "vial", "tincture")):
        return "icons/consumables/potions/vial-cork-empty.webp"
    if "mushroom" in n or "cap" in n:
        return "icons/consumables/mushrooms/bell-shiitake-brown.webp"
    if "feather" in n:
        return "icons/commodities/materials/feather-blue-grey.webp"
    if "hair" in n:
        return "icons/commodities/materials/hair-tuft-brown.webp"
    if "egg" in n:
        return "icons/consumables/eggs/egg-spotted-cyan.webp"
    if "berr" in n:
        return "icons/consumables/fruit/berries-hanging-red.webp"
    return "icons/commodities/biological/organ-brain-pink-purple.webp"


def build():
    spells = Pack("wnw-spells")
    build_spells(spells)
    potions = Pack("wnw-potions")
    build_potions(potions)
    return [spells, potions]
