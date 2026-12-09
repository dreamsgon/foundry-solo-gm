"""Headmaster's Guide extras: wand traits, the variant Animagus feat, magical pets (actors),
the rules journal, and the 5e-equivalent notes on spells and potions."""
import html, os, re
from lib import Pack, make_id, stats, feat_system, source, md, slug, MODULE
import ws

BOOK = "Wands & Wizards"
HERE = os.path.dirname(__file__)
HM = os.path.join(HERE, "hm")


def hm(name):
    return open(os.path.join(HM, name)).read()


# ------------------------------------------------------------------ #
#  Wand traits                                                        #
# ------------------------------------------------------------------ #

def wand_traits():
    """Parse the Wand Traits section of the Treasure chapter."""
    text = hm("treasure.md")
    body = text.split("# Wand Traits", 1)[1]
    out = []
    for m in re.finditer(r"### (.+?)\n+<i>(?:Recommended )?Backgrounds:</i> (.+?)\n+- <b>Awakened\.</b> (.+?)\n- <b>Exalted\.</b> (.+?)(?:\n|$)", body):
        out.append(dict(name=m.group(1).strip(), backgrounds=m.group(2).strip(), awakened=m.group(3).strip(), exalted=m.group(4).strip()))
    return out


def build_wand_traits(pack):
    f = pack.folder("Wand Traits (Headmaster's Guide)", sort=5, color="#6b4a1a")
    for t in wand_traits():
        desc = (f"<p><em>Suggested backgrounds: {html.escape(t['backgrounds'])}.</em></p>"
                f"<p><strong>Awakened.</strong> {html.escape(t['awakened'])}</p>"
                f"<p><strong>Exalted.</strong> {html.escape(t['exalted'])}</p>"
                "<p><em>The Headmaster assigns a wand's trait and decides when it advances. The benefits are not cumulative: "
                "an exalted wand replaces its awakened benefit. They last as long as you stay attuned to the wand. "
                "On the Witch or Wizard tab, set the wand's Bond and Trait to show the benefit.</em></p>")
        pack.item(f"Wand Trait: {t['name']}", "feat",
                  feat_system(desc, BOOK, kind="feat", subtype="", name=f"wand-trait-{t['name']}"),
                  "icons/weapons/wands/wand-carved-pink.webp", folder=f, key=f"wand-trait-{t['name']}",
                  flags={"wandTrait": slug(t["name"])})


def build_variant_feats(pack):
    f = pack.folder("Variant Rules (Headmaster's Guide)", sort=6, color="#5a4630")
    pack.item("Animagus (Variant)", "feat", feat_system(md(
        "*Prerequisite: 8th level. Variant rule: Marauding Animagi.*\n\n"
        "Your dedicated study of self-transfiguration has culminated in the animagus ceremony. Regardless of your School of Magic, "
        "you gain the *Animagus Transformation* feature, but you can only use this feature once per short or long rest.\n\n"
        "**Variant: Animagus Transformation.** Transfiguration School of Magic characters can use their action to magically assume "
        "the shape of their animagus form three times, regaining expended uses on a short or long rest.\n\n"
        "*Not intended for a normal game: grant it to the whole party at a fitting story moment, instead of spending an ASI.*"),
        BOOK, kind="feat", subtype="general", requirements="8th level", name="animagus-variant"),
        "icons/creatures/mammals/wolf-howl-moon-black.webp", folder=f, key="feat-animagus-variant")
    pack.item("Lycanthropy (Variant)", "feat", feat_system(md(
        "*Variant rule: Realistic Lycanthropy.* You've been attacked by a transformed werewolf, infecting you with the blood curse of lycanthropy.\n\n"
        "- From sunset to sunrise on the night of the full moon, you undergo your werewolf transformation. During the transformation, "
        "your alignment changes to Chaotic Evil and your character is placed under HM control.\n"
        "- For the day of and three days after your werewolf transformation, you suffer a -3 penalty to your Constitution score, gain two "
        "levels of exhaustion that cannot be removed and have disadvantage on Constitution saving throws.\n"
        "- If your condition becomes known, fellow witches and wizards might fear or discriminate against you."),
        BOOK, kind="feat", subtype="", name="lycanthropy-variant"),
        "icons/creatures/abilities/wolf-howl-moon-purple.webp", folder=f, key="feat-lycanthropy-variant")


# ------------------------------------------------------------------ #
#  Magical pets                                                       #
# ------------------------------------------------------------------ #

PETS = [
    dict(name="Pet Owl", img="icons/creatures/birds/raptor-owl-flying-moon.webp", size="tiny",
         ac=11, hp=1, formula="1d4-1", move=dict(walk=5, fly=60), abil=(3, 13, 8, 4, 12, 7),
         skills=["prc", "ste"], dark=120,
         breeds=["Tawny Owl", "Screech Owl", "Snowy Owl", "Barn Owl", "Great Grey Owl", "Scops Owl", "Eagle Owl", "Barred Owl"],
         feats=[("Flyby", "The owl doesn't provoke opportunity attacks when it flies out of an enemy's reach."),
                ("Keen Hearing and Sight", "The owl has advantage on Wisdom (Perception) checks that rely on hearing or sight."),
                ("Magical Post", "When given a note, letter, or package, the owl will magically know the location of the recipient and fly to deliver the letter.")]),
    dict(name="Pet Cat", img="icons/creatures/mammals/cat-hunched-glowing-red.webp", size="tiny",
         ac=12, hp=2, formula="1d4", move=dict(walk=40, climb=30), abil=(3, 15, 10, 6, 12, 7),
         skills=["prc", "ste"], dark=0,
         breeds=["Black Cat", "Calico Cat", "Ginger Cat", "Manx Cat", "Nebelung Cat", "Ocicat", "Tabby Cat", "Tonkinese Cat", "Tortoiseshell Cat", "White Cat"],
         feats=[("Hunting Instincts", "The cat can follow or patrol for a specific target. When doing so, it has advantage on Dexterity (Stealth) checks."),
                ("Keen Smell", "The cat has advantage on Wisdom (Perception) checks that rely on smell.")],
         claws=True),
    dict(name="Pet Toad", img="icons/creatures/amphibians/treefrog-leaf-green.webp", size="tiny",
         ac=11, hp=2, formula="1d4", move=dict(walk=20, swim=20), abil=(1, 13, 10, 2, 8, 3),
         skills=["prc", "ste"], dark=30,
         breeds=["Common Toad", "Crested Toad", "Dragon Toad", "Giant Purple Toad", "Harlequin Toad", "Horned Toad", "Three-Toed Tree Toad", "Western Green Toad"],
         feats=[("Amphibious", "The toad can breathe air and water."),
                ("Standing Leap", "The toad's long jump is up to 10 ft. and its high jump is up to 5 ft., with or without a running start.")]),
]


def _feature(owner, name, text):
    _id = make_id(owner, "feat", name)
    return {"_id": _id, "name": name, "type": "feat", "img": "icons/magic/symbols/question-stone-yellow.webp",
            "system": {"description": {"value": f"<p>{html.escape(text)}</p>", "chat": ""}, "source": source(BOOK),
                       "type": {"value": "monster", "subtype": ""}, "activities": {}, "uses": {"max": "", "spent": 0, "recovery": []},
                       "properties": [], "requirements": "", "identifier": slug(name)},
            "effects": [], "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


def _claws(owner):
    _id = make_id(owner, "weapon", "Claws")
    act = make_id(owner, "attack", "Claws")
    return {"_id": _id, "name": "Claws", "type": "weapon", "img": "icons/creatures/claws/claw-curved-jagged-gray.webp",
            "system": {"description": {"value": "<p><em>Melee Weapon Attack:</em> +4 to hit, reach 5 ft., one target. <em>Hit:</em> 1 slashing damage.</p>", "chat": ""},
                       "source": source(BOOK), "type": {"value": "natural", "baseItem": ""}, "equipped": True, "proficient": 1,
                       "range": {"value": None, "long": None, "reach": 5, "units": "ft"},
                       "damage": {"base": {"number": None, "denomination": None, "bonus": "1", "types": ["slashing"], "custom": {"enabled": False}, "scaling": {"number": 1}}},
                       "properties": ["fin"], "identifier": "claws",
                       "activities": {act: {"_id": act, "type": "attack", "activation": {"type": "action", "value": 1},
                                            "attack": {"ability": "dex", "bonus": "", "flat": False, "type": {"value": "melee", "classification": "weapon"}},
                                            "damage": {"includeBase": True, "parts": []}, "name": "", "sort": 0}}},
            "effects": [], "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


def build_pets():
    docs = []
    fid = make_id("wnw-creatures", "folder", "Magical Pets")
    docs.append({"_id": fid, "_key": f"!folders!{fid}", "name": "Magical Pets", "type": "Actor", "folder": None, "sorting": "a",
                 "sort": 0, "color": "#5a4630", "description": "", "flags": {}, "_stats": stats()})
    for p in PETS:
        _id = make_id("wnw-creatures", p["name"])
        abil = dict(zip(["str", "dex", "con", "int", "wis", "cha"], p["abil"]))
        items = [_feature(_id, n, t) for n, t in p["feats"]]
        if p.get("claws"):
            items.append(_claws(_id))
        for it in items:
            it["_key"] = f"!actors.items!{_id}.{it['_id']}"
        breeds = "".join(f"<tr><td>{i + 1}</td><td>{html.escape(b)}</td></tr>" for i, b in enumerate(p["breeds"]))
        bio = (f"<p>A magical pet from the Players Guide. Drag it onto the Magical Creature card of the Witch or Wizard tab to link it.</p>"
               f"<table><thead><tr><th>d{len(p['breeds'])}</th><th>Breed</th></tr></thead><tbody>{breeds}</tbody></table>")
        docs.append({
            "_id": _id, "_key": f"!actors!{_id}", "name": p["name"], "type": "npc", "img": p["img"],
            "system": {
                "abilities": {k: {"value": v, "proficient": 0} for k, v in abil.items()},
                "attributes": {"ac": {"flat": p["ac"], "calc": "natural"},
                               "hp": {"value": p["hp"], "max": p["hp"], "formula": p["formula"]},
                               "movement": {**{k: None for k in ("burrow", "climb", "fly", "swim", "walk")}, **p["move"], "units": "ft", "hover": False},
                               "senses": {"darkvision": p["dark"] or None, "units": "ft"}},
                "details": {"type": {"value": "beast", "subtype": "", "swarm": "", "custom": ""}, "cr": 0, "alignment": "unaligned",
                            "biography": {"value": bio, "public": ""}, "source": source(BOOK)},
                "traits": {"size": p["size"]},
                "skills": {k: {"value": 1, "ability": "wis" if k == "prc" else "dex"} for k in p["skills"]},
            },
            "items": items, "effects": [], "folder": fid, "sort": 0, "ownership": {"default": 0},
            "prototypeToken": {"name": p["name"], "actorLink": False, "width": 0.5, "height": 0.5, "texture": {"src": p["img"]}},
            "flags": {MODULE: {"pet": True}}, "_stats": stats()})
    return docs


# ------------------------------------------------------------------ #
#  Rules journal                                                      #
# ------------------------------------------------------------------ #

def notion_html(text):
    text = re.sub(r"```yaml.*?```\n*", "", text, flags=re.S)
    return ws.to_html(ws.clean(text))


def build_journal():
    jid = make_id("wnw-rules", "Headmaster's Guide")
    pages = [("Variant Rules", hm("variant-rules.md")), ("Wand Advancement", hm("treasure.md")),
             ("Potions & Brewing", hm("potions-brewing.md"))]
    conv = [p for p in ws.PAGES.values() if p["title"] == "Spell Conversions"]
    if conv:
        pages.append(("Spell Conversions", conv[0]["body"]))
    docs, page_docs = [], []
    for i, (name, text) in enumerate(pages):
        pid = make_id("wnw-rules", "page", name)
        page_docs.append({"_id": pid, "_key": f"!journal.pages!{jid}.{pid}", "name": name, "type": "text",
                          "title": {"show": True, "level": 1}, "text": {"format": 1, "content": notion_html(text)},
                          "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {}, "_stats": stats()})
    docs.append({"_id": jid, "_key": f"!journal!{jid}", "name": "Headmaster's Guide: Rules", "pages": page_docs,
                 "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()})
    return docs


# ------------------------------------------------------------------ #
#  5e equivalents on spells and potions                               #
# ------------------------------------------------------------------ #

def _conversion_tables(text):
    out = {}
    for row in re.finditer(r"^\| (?!<b>)(.+?) \| (.+?) \|$", text, re.M):
        names, equiv = row.group(1), row.group(2)
        if set(names) <= set("- "):
            continue
        for n in re.split(r",\s*", names):
            out[n.strip().lower()] = equiv.strip()
    return out


def add_equivalents(packs):
    conv = [p for p in ws.PAGES.values() if p["title"] == "Spell Conversions"]
    spells = _conversion_tables(conv[0]["body"]) if conv else {}
    potions = _conversion_tables(hm("potions-brewing.md"))
    done = 0
    for pack in packs:
        table = spells if pack.name == "wnw-spells" else potions if pack.name == "wnw-potions" else None
        if not table:
            continue
        for doc in pack.docs:
            eq = table.get(doc.get("name", "").lower())
            if eq and "system" in doc:
                d = doc["system"]["description"]
                d["value"] += f"<p class=\"wnw-equivalent\"><em>Similar to the 5e {'spell' if table is spells else 'item'}: {html.escape(eq)}.</em></p>"
                doc.setdefault("flags", {}).setdefault(MODULE, {})["equivalent5e"] = eq
                done += 1
    return done


class RawPack:
    """A pack of ready-made documents (actors, journals)."""
    def __init__(self, name, docs):
        self.name, self.docs = name, docs

    def write(self, root):
        import json
        d = os.path.join(root, self.name)
        os.makedirs(d, exist_ok=True)
        for doc in self.docs:
            with open(os.path.join(d, f"{slug(doc['name'])}_{doc['_id']}.json"), "w") as f:
                json.dump(doc, f, indent=1, ensure_ascii=False)
