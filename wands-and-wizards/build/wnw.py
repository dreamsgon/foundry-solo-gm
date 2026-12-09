"""Wands & Wizards (Player's Guide) compendium content."""
from lib import Pack, adv, feat_system, md, slug, source, make_id

BOOK = "Wands & Wizards"
ICON_HOUSE = "icons/sundries/flags/banner-standard-red.webp"

# ------------------------------------------------------------------ #
#  Houses                                                             #
# ------------------------------------------------------------------ #

HOUSES = [
    dict(key="gryffindor", name="Gryffindor", school="Hogwarts", colors=["#7f0909", "#d3a625"], ink="#fff6dc", text="#7f0909",
         motto="Courage, determination, and chivalry", fixed=["con", "cha"],
         img="icons/creatures/mammals/cat-hunched-glowing-red.webp",
         intro="With a lion as its crest, Gryffindor is the house which most values the virtues of determination, courage, and chivalry. Some call these traits recklessness or \"pointless heroics,\" but a Gryffindor is sure to take action. Gryffindor's house colors are red and gold.",
         traits=[("Bravehearted", "You have advantage on saving throws against being frightened from any source other than a Dementor."),
                 ("True Gryffindor", "In times of dire need, the Sword of Gryffindor may present itself to you.")]),
    dict(key="hufflepuff", name="Hufflepuff", school="Hogwarts", colors=["#e8b923", "#1f1b14"], ink="#1f1b14", text="#6b4f00",
         motto="Hard work, patience, loyalty, and fair play", fixed=["con", "wis"],
         img="icons/creatures/mammals/wolf-howl-moon-black.webp",
         intro="Hufflepuffs value hard work, patience, loyalty, and fair play, represented by the sturdy badger. Although often disparaged by others for their lack of competitiveness, the house has produced great wizards. Hufflepuff's house colors are yellow and black.",
         traits=[("Steadfast Loyalty", "You have advantage on saving throws against any effect that would make you attack or work against a creature you would normally consider an ally."),
                 ("Kitchen Trips", "Your experience with the Hogwarts house elves has taught you how to politely address and interact with magical beings. Oh, and you can get tons of snacks.")]),
    dict(key="ravenclaw", name="Ravenclaw", school="Hogwarts", colors=["#0e1a40", "#946b2d"], ink="#f3e6c8", text="#0e1a40",
         motto="Wit, learning, and wisdom", fixed=["int", "wis"],
         img="icons/creatures/birds/raptor-owl-flying-moon.webp",
         intro="Ravenclaws prize wit, learning, and wisdom. Despite the house's reputation for eccentricity and reclusiveness, Ravenclaws tend to make their mark on the world. Ravenclaw's house colors are blue and bronze.",
         traits=[("In-Depth Knowledge", "Whenever you make an Intelligence or Wisdom ability check that lets you add your proficiency bonus, you can treat a d20 roll of 5 or lower as a 6."),
                 ("Rowena's Library", "You can easily research a desired topic through enlisting your housemates' help and browsing books exclusively found in the Ravenclaw common room.")]),
    dict(key="slytherin", name="Slytherin", school="Hogwarts", colors=["#1a472a", "#aaaaaa"], ink="#eef2ee", text="#1a472a",
         motto="Ambition, cunning, and resourcefulness", fixed=["dex", "cha"],
         img="icons/creatures/reptiles/snake-fangs-bite-green.webp",
         intro="Slytherin produces more than its share of Dark wizards, but also turns out leaders who are proud, ambitious, resourceful, and cunning. What others may call cheating or manipulation, a Slytherin calls \"playing the game.\" Slytherin's house colors are green and silver.",
         traits=[("Compromising Information", "Whenever you make a Charisma check related to using a person's secrets, you are considered proficient in the appropriate skill and add double your proficiency bonus to the check, instead of your normal proficiency bonus."),
                 ("A Noble Quality", "You're able to adopt a persona of importance to blend in among high-ranking officials and prestigious witches and wizards.")]),
    dict(key="hornedSerpent", name="Horned Serpent", school="Ilvermorny", colors=["#0f5257", "#c9b37e"], ink="#f2ead3", text="#0f5257",
         motto="The mind: house of scholars", fixed=["int", "cha"],
         img="icons/creatures/reptiles/serpent-horned-green.webp",
         intro="Horned Serpent is the house of scholars, and represents the mind of the wizard. While it would be common to find a Horned Serpent student at the top of their class, you're just as likely to find them heading out to obtain first-hand practical experience.",
         traits=[("Scholar's Mind", "You add half your proficiency bonus to any Intelligence or Wisdom ability check you make that doesn't already include your proficiency bonus."),
                 ("Procedural Thinking", "You enjoy testing yourself with riddles and logic puzzles. If you get stuck on one, you might subconsciously connect a few dots.")]),
    dict(key="wampus", name="Wampus", school="Ilvermorny", colors=["#4b2e5e", "#d4a64a"], ink="#f6ecd6", text="#4b2e5e",
         motto="The body: house of warriors", fixed=["dex", "con"],
         img="icons/creatures/mammals/cat-hunched-glowing-red.webp",
         intro="The Wampus house represents the body of the wizard and favors warriors. Wampuses rarely back down from a fight, whether it's an argument, fisticuffs or exchanged hexes. Fiercely loyal too, a Wampus is a good person to have on your side and terrible to have against you.",
         traits=[("Warrior's Endurance", "When you roll a 16 or higher on a death saving throw, you instantly regain 1 hit point. You can't use this feature again until you finish a long rest."),
                 ("Contagious Valor", "Your moxie can be inspiring, and those around you feel more inclined to accompany you into battle against your foes.")]),
    dict(key="thunderbird", name="Thunderbird", school="Ilvermorny", colors=["#8c3b12", "#e6c35c"], ink="#fff3dc", text="#8c3b12",
         motto="The soul: house of adventurers", fixed=["str", "cha"],
         img="icons/creatures/birds/raptor-hawk-flying.webp",
         intro="Thunderbird is said to represent the soul of the wizard and is home to adventurers. Thunderbird students feel a yearning to venture beyond the ordinary, through literal or conceptual exploration.",
         traits=[("Adventurer's Footing", "Moving through nonmagical difficult terrain costs you no extra movement."),
                 ("Dependable Bearings", "You have a good sense of direction and can easily use notable landmarks and geography to remember the general layout of areas.")]),
    dict(key="pukwudgie", name="Pukwudgie", school="Ilvermorny", colors=["#6b1d2f", "#b8c4cc"], ink="#f8eef0", text="#6b1d2f",
         motto="The heart: house of healers", fixed=["wis", "cha"],
         img="icons/magic/life/heart-glowing-red.webp",
         intro="The Pukwudgie house represents the heart of the wizard, and is commonly associated with healers. Students of the Pukwudgie house are often caring and compassionate, but are just as capable of taking care of themselves.",
         traits=[("Healer's Knack", "Whenever you make a Wisdom (Medicine) check to stabilize a creature, add half your proficiency bonus to your roll."),
                 ("A Diplomatic Touch", "If you assist a hostile being in a meaningful way, they're more likely to reconsider their hostility towards you, potentially defusing the situation.")]),
]

ABILITY_NAMES = {"str": "Strength", "dex": "Dexterity", "con": "Constitution", "int": "Intelligence", "wis": "Wisdom", "cha": "Charisma"}


def house_item(pack, h, book, folder, trait_folder, extra_feat=True):
    """A house is a dnd5e species ("race") item: fixed +1/+1, +1 of choice, and granted trait features."""
    trait_uuids = []
    for tname, ttext in h["traits"]:
        doc = pack.item(tname, "feat", feat_system(md(ttext), book, kind="race", requirements=h["name"], name=tname),
                        "icons/magic/symbols/star-yellow.webp", folder=trait_folder, key=f"{h['key']}-{tname}")
        trait_uuids.append(pack.uuid(doc["_id"]))
    fixed = {a: (1 if a in h["fixed"] else 0) for a in ABILITY_NAMES}
    ability_line = ", ".join(ABILITY_NAMES[a] for a in h["fixed"])
    owner = f"{pack.name}-{h['key']}"
    advs = dict([
        adv(owner, "AbilityScoreImprovement", {"points": 1, "fixed": fixed, "cap": 1, "locked": list(h["fixed"]), "recommendation": None},
            level=0, value={"type": "asi"}, name="House Ability Scores",
            hint=f"<p>Your {ability_line} scores, and one other ability score of your choice, increase by 1.</p>"),
        adv(owner, "ItemGrant", {"items": [{"uuid": u, "optional": False, "sort": 0} for u in trait_uuids],
                                 "optional": False, "spell": None, "sorting": "m"}, level=0, name=f"{h['name']} Traits"),
    ])
    body = f"{h['intro']}\n\n### {h['name']} Traits\n\n- **Ability Score Increase.** Your {ability_line} scores, and one other ability score of your choice, increase by 1.\n"
    body += "".join(f"- **{t}.** {d}\n" for t, d in h["traits"])
    if extra_feat:
        body += "- **Feat.** You gain one feat of your choice.\n"
    system = {
        "description": {"value": md(body), "chat": ""}, "source": source(book), "identifier": slug(h["name"]),
        "advancement": advs, "type": {"value": "humanoid", "custom": "", "subtype": "human"},
        "movement": {"units": None, "hover": False, "speeds": {"walk": "30"}, "ignoredDifficultTerrain": []},
        "senses": {"units": None, "special": "", "ranges": {"darkvision": None, "blindsight": None, "tremorsense": None, "truesight": None}}
    }
    flags = {"kind": "house", "house": h["key"], "school": h["school"], "colors": h["colors"], "ink": h["ink"],
             "text": h["text"], "motto": h.get("motto", ""), "traits": [[t, d] for t, d in h["traits"]]}
    return pack.item(h["name"], "race", system, h["img"], folder=folder, flags=flags, key=f"house-{h['key']}")


# ------------------------------------------------------------------ #
#  Casting styles, features, metamagic                                #
# ------------------------------------------------------------------ #

METAMAGIC = [
    ("Careful Spell", "When you cast a spell that forces other creatures to make a saving throw, you can protect some of those creatures from the spell's full force. To do so, you spend 1 sorcery point and choose a number of those creatures up to your spellcasting ability modifier (minimum of one creature). A chosen creature automatically succeeds on its saving throw."),
    ("Distant Spell", "When you cast a spell that has a range of 5 feet or greater, you can spend 1 sorcery point to double the spell's range.\n\nWhen you cast a spell that has a range of touch, you can spend 1 sorcery point to make the range of the spell 30 feet."),
    ("Empowered Spell", "When you roll a spell's damage, you can spend 1 sorcery point to reroll a number of damage dice up to your spellcasting ability modifier (minimum one). You must use the new rolls.\n\nYou can use Empowered Spell even if you have already used a different Metamagic option during the spell's casting."),
    ("Extended Spell", "When you cast a spell that has a duration of 1 minute or longer, you can spend 1 sorcery point to double its duration, to a maximum duration of 24 hours."),
    ("Heightened Spell", "When you cast a spell that forces a creature to make a saving throw to resist its effects, you can spend 3 sorcery points to give one target of the spell disadvantage on its first saving throw made against the spell."),
    ("Quickened Spell", "When you cast a spell that has a casting time of 1 action, you can spend 2 sorcery points to change the casting time to 1 bonus action for this casting."),
    ("Subtle Spell", "When you cast a spell, you can spend 1 sorcery point to cast it without any somatic or verbal components."),
    ("Twinned Spell", "When you cast a spell that targets only one creature and doesn't have a range of self, you can spend a number of sorcery points equal to the spell's level to target a second creature in range with the same spell (1 sorcery point if the spell is a cantrip)."),
]

FONT_OF_MAGIC = """You can never have more sorcery points than shown on the table for your level. You regain all spent sorcery points when you finish a long rest.

### Flexible Casting

You can use your sorcery points to gain additional spell slots, or sacrifice spell slots to gain additional sorcery points.

**Creating Spell Slots.** You can transform unexpended sorcery points into one spell slot as a bonus action on your turn. The created spell slots vanish at the end of a long rest.

| Slot Level | SP Cost |
| --- | --- |
| 1st | 2 |
| 2nd | 3 |
| 3rd | 5 |
| 4th | 6 |
| 5th | 7 |

**Converting a Spell Slot to Sorcery Points.** As a bonus action on your turn, you can expend one spell slot and gain a number of sorcery points equal to the slot's level."""

FEATURES = {
    "Spellcasting": "You must use a wand as a spellcasting focus for your spells. Your spell slot progression is the standard for full casters.\n\nYou use your casting style's spellcasting ability whenever a spell refers to your spellcasting ability, when setting the saving throw DC for a spell you cast, and when making an attack roll with one.\n\nAdditionally, when you gain a level in this casting style, you can choose two of the cantrips or spells you know and replace them with two new cantrips or spells, which also must be of a level for which you have spell slots.",
    "School of Magic": "Choose a School of Magic to determine your subclass. You have access to the full spell list and can learn spells of any school of magic, except where signified with an asterisk in the Spell List.",
    "Sorcerous Resilience": "The accidental magic in your early childhood never stopped protecting you. Your AC equals 13 + your Dexterity modifier.",
    "Font of Magic": FONT_OF_MAGIC,
    "Metamagic": "You can twist your spells to suit your needs. You learn Metamagic options as shown in your casting style's table. You can use only one Metamagic option on a spell when you cast it, unless otherwise noted.",
    "Fierce Spell": "When you cast a spell, you can spend 2 sorcery points to cast that spell as if it were cast using a spell slot one level higher than its original level, or 4 sorcery points to cast that spell two levels higher. The spell's higher level cannot exceed your highest available level of spell slots. This does not count against your number of Metamagic options.",
    "Resistant Spell": "When you cast a spell, you can spend 1 sorcery point per increased level to make your spell be treated by spell deflection, *finite incantatem*, or *reparifors* as if your spell was cast using a spell slot higher than its original level, making your spell more resistant. The spell's higher level cannot exceed your highest available level of spell slots. This does not count against your number of Metamagic options.",
    "Apparition Lessons": "When you reach 9th level, you gain the Apparition ability.",
    "Signature Spells": "You gain mastery over two powerful spells and can cast them with little effort. Choose two of your known 3rd-level spells as your signature spells. You can cast each of them once at 3rd level without expending a spell slot. When you do so, you can't do so again until you finish a short or long rest.",
    "Spell Deflection": "When you are the target of a spell or included in the area of a spell, you can deflect the spell as a reaction. The spell must be on your list of known spells and you spend a number of sorcery points equal to twice that spell's level.\n\nUpon deflection, you automatically succeed on your saving throw against the spell and you can direct the spell's effect to a creature within 10 feet of you, if desired.\n\nIf the spell does not have a saving throw, it has no effect on you. If a creature was also targeted by the spell or included in the area of the spell, you cannot redirect the spell to that creature.",
    "Sorcerous Restoration": "You regain 4 expended sorcery points whenever you finish a short rest.",
    "Ritual Casting": "Your ability to recall information allows you to freely cast spells, as long as you have enough time to stop and focus. You can cast a spell as a ritual if that spell has the ritual tag and you know the spell. A ritual version of a spell takes only 1 minute longer to cast than normal. It also doesn't expend a spell slot, which means the ritual version of a spell can't be cast at a higher level.",
    "Diverse Studies": "You gain both level 1 features of your chosen School of Magic.",
    "Arcane Recovery": "You have learned to regain some of your magical energy by studying in your free time. Whenever you finish a short rest, you can choose expended spell slots to recover. The spell slots can have a combined level that is equal to or less than 10, and none of the slots can be 6th level or higher.",
}

FEATURE_ICONS = {
    "Spellcasting": "icons/weapons/wands/wand-gem-violet.webp",
    "School of Magic": "icons/sundries/books/book-embossed-jewel-silver-green.webp",
    "Sorcerous Resilience": "icons/magic/defensive/shield-barrier-glowing-blue.webp",
    "Font of Magic": "icons/magic/light/orb-lightbulb-gray.webp",
    "Metamagic": "icons/magic/symbols/runes-star-pentagon-blue.webp",
    "Fierce Spell": "icons/magic/fire/flame-burning-hand-orange.webp",
    "Resistant Spell": "icons/magic/defensive/barrier-shield-dome-blue-purple.webp",
    "Apparition Lessons": "icons/magic/movement/trail-streak-zigzag-yellow.webp",
    "Signature Spells": "icons/sundries/scrolls/scroll-runed-brown-purple.webp",
    "Spell Deflection": "icons/magic/defensive/shield-barrier-deflect-teal.webp",
    "Sorcerous Restoration": "icons/magic/life/heart-cross-strong-flame-green.webp",
    "Ritual Casting": "icons/sundries/books/book-open-purple.webp",
    "Diverse Studies": "icons/sundries/books/book-stack.webp",
    "Arcane Recovery": "icons/magic/time/hourglass-tilted-glowing-gold.webp",
}

STYLES = [
    dict(key="willpower", name="Willpower", hd="d10", ability="cha", saves=["con", "cha"],
         img="icons/magic/fire/flame-burning-fist-strike.webp",
         skills=["ath", "dec", "itm", "mth", "per", "slt", "sur"],
         intro="When witches and wizards cast with feeling, they put all of their energy into their spells. Their \"gut instinct\" approach to magic taps into that willpower, but teaches them to take shortcuts. These wizards often have strong personalities and gravitate to the frontlines.",
         sp=[0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
         mm=[0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4],
         cantrips=[4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9],
         spells=[3, 4, 5, 6, 8, 8, 10, 11, 13, 14, 15, 15, 17, 17, 18, 18, 20, 20, 20, 20],
         features={1: ["Spellcasting", "Sorcerous Resilience", "School of Magic"], 2: ["Font of Magic"],
                   3: ["Metamagic", "Fierce Spell", "Resistant Spell"], 9: ["Apparition Lessons"], 20: ["Signature Spells"]}),
    dict(key="technique", name="Technique", hd="d6", ability="wis", saves=["int", "wis"],
         img="icons/magic/control/silhouette-hold-beam-blue.webp",
         skills=["acr", "her", "ins", "prc", "pot", "slt", "ste"],
         intro="These spellcasters have practiced countless hours to obtain their level of control of magic. They are specialists: powerful and reactive. Their eye for detail makes them formidable foes in the dueling world, and they are often credited as the best of their field.",
         sp=[0, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14, 15, 17, 18, 19, 20, 22, 23, 24, 25],
         mm=[0, 0, 2, 2, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8],
         cantrips=[4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 9],
         spells=[4, 5, 6, 7, 10, 11, 12, 13, 16, 17, 18, 18, 21, 21, 22, 22, 25, 25, 25, 25],
         features={1: ["Spellcasting", "School of Magic"], 2: ["Font of Magic"], 3: ["Metamagic", "Spell Deflection"],
                   9: ["Apparition Lessons"], 20: ["Sorcerous Restoration"]}),
    dict(key="intellect", name="Intellect", hd="d8", ability="int", saves=["dex", "int"],
         img="icons/sundries/books/book-embossed-blue.webp",
         skills=["acr", "her", "ins", "inv", "mcr", "mth", "med", "mug", "sur"],
         intro="Clever wizards delve into the underlying theory of magic. These academics are able to learn a wide variety of spells, although they might struggle in the heat of battle. Their expertise and magical versatility makes them invaluable companions across the wizarding world.",
         sp=[0, 2, 3, 4, 4, 5, 6, 7, 7, 8, 9, 10, 10, 11, 12, 13, 13, 14, 15, 15],
         mm=[0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3],
         cantrips=[6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
         spells=[6, 8, 10, 12, 16, 18, 20, 22, 26, 28, 30, 30, 34, 34, 36, 36, 40, 40, 40, 40],
         features={1: ["Spellcasting", "Ritual Casting", "School of Magic"], 2: ["Font of Magic"], 3: ["Metamagic", "Diverse Studies"],
                   9: ["Apparition Lessons"], 20: ["Arcane Recovery"]}),
]

ORD = {1: "1st", 2: "2nd", 3: "3rd"}
def ordinal(n):
    return ORD.get(n, f"{n}th")


def scale(owner, ident, name, values):
    sc, last = {}, None
    for lvl, v in enumerate(values, start=1):
        if v != last and v:
            sc[str(lvl)] = {"value": v}
        last = v
    return adv(owner, "ScaleValue", {"identifier": ident, "type": "number", "distance": {"units": ""}, "scale": sc},
               name=name, key=ident, classRestriction="")


def style_table(s):
    lines = ["| Level | Prof. | Sorcery Points | Metamagic | Features | Cantrips | Spells Known |", "| --- | --- | --- | --- | --- | --- | --- |"]
    asi = {4, 8, 12, 16, 19}
    for lvl in range(1, 21):
        feats = list(s["features"].get(lvl, []))
        if lvl in asi:
            feats.append("Ability Score Improvement")
        if lvl in (6, 10, 14, 18):
            feats.append("School of Magic Feature")
        prof = 2 + (lvl - 1) // 4
        sp = s["sp"][lvl - 1] or "-"
        mm = s["mm"][lvl - 1] or "-"
        lines.append(f"| {ordinal(lvl)} | +{prof} | {sp} | {mm} | {', '.join(feats) or '-'} | {s['cantrips'][lvl - 1]} | {s['spells'][lvl - 1]} |")
    return "\n".join(lines)


def build_styles(pack, book=BOOK):
    f_styles = pack.folder("Casting Styles", sort=1)
    f_features = pack.folder("Casting Style Features", sort=2)
    f_meta = pack.folder("Metamagic", sort=3)

    feature_uuid = {}
    for name, text in FEATURES.items():
        doc = pack.item(name, "feat", feat_system(md(text), book, kind="class", requirements="Casting Style", name=name),
                        FEATURE_ICONS[name], folder=f_features, key=f"feature-{name}")
        feature_uuid[name] = pack.uuid(doc["_id"])

    meta_uuids = []
    for name, text in METAMAGIC:
        doc = pack.item(name, "feat", feat_system(md(text), book, kind="class", subtype="metamagic", requirements="Metamagic", name=name),
                        "icons/magic/symbols/runes-star-pentagon-blue.webp", folder=f_meta, key=f"metamagic-{name}")
        meta_uuids.append(pack.uuid(doc["_id"]))

    classes = {}
    for s in STYLES:
        owner = f"{pack.name}-style-{s['key']}"
        advs = {}
        def add(pair):
            advs[pair[0]] = pair[1]
        add(adv(owner, "HitPoints", {}, name="", key="hp"))
        add(adv(owner, "Trait", {"mode": "default", "allowReplacements": False, "grants": [f"saves:{a}" for a in s["saves"]], "choices": []},
                level=1, value={"chosen": []}, name="Saving Throw Proficiencies", classRestriction="primary"))
        add(adv(owner, "Trait", {"mode": "default", "allowReplacements": False, "grants": [],
                                 "choices": [{"count": 2, "pool": [f"skills:{k}" for k in s["skills"]]}]},
                level=1, value={"chosen": []}, name="Skill Proficiencies", key="skills", classRestriction="primary"))
        for lvl, names in s["features"].items():
            grants = [n for n in names if n in feature_uuid]
            add(adv(owner, "ItemGrant", {"items": [{"uuid": feature_uuid[n], "optional": False, "sort": 0} for n in grants],
                                         "optional": False, "spell": None, "sorting": "m"}, level=lvl, name="Casting Style Features"))
        add(adv(owner, "Subclass", {}, level=1, value={"document": None, "uuid": None}, name="School of Magic", classRestriction=""))
        for lvl in (4, 8, 12, 16, 19):
            add(adv(owner, "AbilityScoreImprovement", {"points": 2, "fixed": {a: 0 for a in ABILITY_NAMES}, "cap": 2, "locked": [], "recommendation": None},
                    level=lvl, value={"type": "asi"}))
        choices, prev = {}, 0
        for lvl, n in enumerate(s["mm"], start=1):
            if n > prev:
                choices[str(lvl)] = {"count": n - prev, "replacement": False}
            prev = n
        add(adv(owner, "ItemChoice", {"choices": choices, "allowDrops": True, "type": "feat",
                                      "pool": [{"uuid": u, "sort": 0} for u in meta_uuids], "spell": None,
                                      "restriction": {"type": "class", "subtype": "metamagic", "list": [], "school": []}, "sorting": "a"},
                value={"added": {}, "replaced": {}}, name="Metamagic Options", key="metamagic"))
        add(scale(owner, "sorcery-points", "Sorcery Points", s["sp"]))
        add(scale(owner, "metamagic", "Metamagic Known", s["mm"]))
        add(scale(owner, "cantrips-known", "Cantrips Known", s["cantrips"]))
        add(scale(owner, "spells-known", "Spells Known", s["spells"]))

        skill_names = {"ath": "Athletics", "dec": "Deception", "itm": "Intimidation", "mth": "Magical Theory", "per": "Persuasion",
                       "slt": "Sleight of Hand", "sur": "Survival", "acr": "Acrobatics", "her": "Herbology", "ins": "Insight",
                       "prc": "Perception", "pot": "Potion-Making", "ste": "Stealth", "inv": "Investigation",
                       "mcr": "Magical Creatures", "med": "Medicine", "mug": "Muggle Studies"}
        hdn = int(s["hd"][1:])
        body = f"""{s['intro']}

### Hit Points

- **Hit Dice:** 1{s['hd']} per {s['name']} level
- **Hit Points at 1st Level:** {hdn} + your Constitution modifier
- **Hit Points at Higher Levels:** 1{s['hd']} (or {hdn // 2 + 1}) + your Constitution modifier per {s['name']} level after 1st

### Proficiencies

- **Saving Throws:** {', '.join(ABILITY_NAMES[a] for a in s['saves'])}
- **Skills:** Choose two from {', '.join(skill_names[k] for k in s['skills'])}

### Equipment

You start with the following equipment, in addition to the equipment granted by your background: a wand, a student's pack, a winter cloak, and a magical pet of your choice.

### Spellcasting

{ABILITY_NAMES[s['ability']]} is your spellcasting ability. You must use a wand as a spellcasting focus. Your spell slot progression is the standard for full casters.

Unless differences are shown in the table below, a {s['name']} caster has all Font of Magic, Sorcery Points, Flexible Casting, Metamagic, and Ability Score Improvement class features of a 5e Sorcerer. A wizard can only have one casting style and cannot multiclass or gain levels in any other casting style.

### The {s['name']} Caster

{style_table(s)}
"""
        system = {
            "description": {"value": md(body), "chat": ""}, "source": source(book), "identifier": s["key"], "levels": 1,
            "advancement": advs, "spellcasting": {"progression": "full", "ability": s["ability"],
                                                   "preparation": {"formula": f"@scale.{s['key']}.spells-known"}},
            "wealth": "", "primaryAbility": {"value": [s["ability"]], "all": True},
            "hd": {"denomination": s["hd"], "spent": 0, "additional": ""}, "properties": [], "startingEquipment": []
        }
        doc = pack.item(s["name"], "class", system, s["img"], folder=f_styles, flags={"kind": "castingStyle", "style": s["key"]},
                        key=f"style-{s['key']}")
        classes[s["key"]] = doc
    return classes


# ------------------------------------------------------------------ #
#  Schools of Magic                                                   #
# ------------------------------------------------------------------ #

SCHOOLS = [
    dict(key="charms", name="Charms", img="icons/magic/light/explosion-star-glow-blue-purple.webp",
         intro="Charms, a type of spell that alters properties of a thing, can be some of the most powerful spells in existence.\n\n**Duelists.** Many charms have been weaponized for magical combat. A duelist is a master of this art, competing in organized, refereed, and non-lethal duels to test and hone their skills.\n\n**Enchanters.** Other wizards try their hand at enchantments, a nearly permanent charm placed on an inanimate object. An enchanted or bewitched object can be powerful in the hands of the right wizard.",
         spells="| Spell Level | Spell |\n| --- | --- |\n| 2nd | *muffliato* |\n| 4th | *capacious extremis* |\n| 5th | *obliviate*, *piertotum locomotor* |",
         levels=[
             (1, "Bewitching Studies", [
                 ("Called Shot", "You've honed your aim to be able to strike very specifically with your dueling Charms. When casting a Charm, you can target specific items or body parts, as well as restrict the effects of the charm to only that specific item or body part."),
                 ("Protective Enchantments", "Any charm spell you cast that affects an area (cube, line, sphere, or cone) has its area's size doubled.")]),
             (6, "Advanced Charmswork", [
                 ("Target Practice", "Your steady hand and hours of practice have given you an edge. Whenever you add your spellcasting ability modifier to a spell attack roll, add half your Dexterity modifier (rounded up) as a bonus as well."),
                 ("Professional Charmer", "You've learned to weave your enchantments throughout objects. If you cast a single target Charm with a duration longer than Instantaneous on an individual object, the effects have a permanent duration, if desired, until dispelled by you. This feature does not remove Concentration or Dedication requirements.")]),
             (10, "Unique Talents", [
                 ("Muggle Dueling", "You've trained in non-magical dueling as a last-ditch effort. Add your proficiency bonus to your damage rolls for unarmed strikes and to any Strength checks involved with grappling or disarming a wizard."),
                 ("Obliviator", "Instead of simply erasing memories, when you cast *obliviate*, you can choose to implant very detailed false memories. These memories are undetectable by the target of the spell, but if others examine the target's memories (through Legilimency or a Pensieve), they might be able to detect that they're false.")]),
             (14, "Refined Techniques", [
                 ("Wand and Shield", "You've uncovered an ancient dueling style, allowing both offense and defense at the same time. When you cast *protego* or *protego maxima*, you can transition the spell's casting to your off-hand, freeing up your wand to cast other spells. The spell's dedication now expends a bonus action instead of an action, and you are able to cast and maintain another concentration or dedication spell with your wand. Any factor that affects maintaining concentration is applied individually to each effect."),
                 ("A Duty to Protect", "When you cast *piertotum locomotor*, concentration is no longer required, twice as many objects can be animated, and the duration is extended to 1 hour.")]),
             (18, "Pinnacle of Casting", [
                 ("Lightning-Fast Wand", "You've honed your skills in the dueling ring to be able to cast spells twice as fast as the average wizard. If you don't already have it, Quickened Spell is added to your metamagic options and does not count towards your metamagic count. When you use the Quickened Spell metamagic to cast a spell as a bonus action, you are able to cast any spell as your action and the normal bonus action spellcasting rules do not apply."),
                 ("Secret-Keeper", "You add the *fidelius mysteria celare* spell to your list of known spells. It does not count against your number of spells known, and cannot be forgotten to learn another spell.")]),
         ]),
    dict(key="jinxes", name="Jinxes, Hexes, and Curses", img="icons/magic/unholy/hand-weapon-glow-black-green.webp",
         intro="Formally referred to as Dark charms, jinxes, hexes and curses are often associated with the Dark Arts because they inflict malicious effects on the target.\n\n**Aurors.** Curses are mainstays in the arsenals of Aurors, highly-trained specialist officers tasked with upholding the law and protecting their magical communities from large-scale threats.\n\n**Curse-Breakers.** A curse-breaker removes, counters or breaks curses placed on objects or places for a living, whether for the Ministry of Magic or for Gringotts Wizarding Bank in ancient tombs and historical sites.",
         spells="| Spell Level | Spell |\n| --- | --- |\n| 3rd | *langlock* |\n| 4th | *sectumsempra* |\n| 5th | *nullum effugium*, *omnifracto* |",
         levels=[
             (1, "Practical Studies", [
                 ("Auror Training", "You've already started practicing the required skills to become an Auror. You learn one common potion recipe and gain proficiency in two of the following: Investigation, Potion-Making, Stealth, Survival."),
                 ("Curse-Breaking", "Your curiosity in taking apart spells and enchantments has found an outlet. Gain a set of Curse-breakers' Tools and gain proficiency in Curse-breakers' Tools.")]),
             (6, "Combat-Ready", [
                 ("Forceful Magic", "You cast every spell as if it were life-or-death. When you cast a spell that deals damage, add 1d6 to one damage roll."),
                 ("Magical Adrenaline", "Your magic invigorates you in times of dire need. As a bonus action, you can spend one hit die to recover hit points as you normally would after a short rest, equal to hit die + Constitution modifier. You have a number of uses equal to your proficiency bonus, and all uses are restored after a long rest.")]),
             (10, "Specialized Skills", [
                 ("Dark Traces", "You've learned the patterns and styles of Dark magic. You have advantage on any Investigation, Insight, or Perception roll that is involved with detecting Dark magic or a Dark wizard."),
                 ("Ward-Breaker", "*Curse-Breaking required.* It is impossible for anyone to magically detect the act of you successfully breaking a curse, removing an enchantment, or taking down a ward. If someone sees you curse-breaking or is actively looking for the removed magic, they will notice the magic's absence. If a spell is designed to notify the caster in some way, it no longer works and the caster will not be notified.")]),
             (14, "Cursemaster", [
                 ("Dark Duelist", "Your experience fighting Dark wizards has taught you how to use their own techniques against them. You have advantage on any saving throws made against Dark spells, and any Dark spells you cast are automatically cast one level higher than the consumed spell slot, not exceeding the highest available level of spell slots you have."),
                 ("Defensive Arts", "You've learned how to block the most dangerous of spells. Defensive spells are automatically cast two levels higher than the consumed spell slot, not exceeding the highest available level of spell slots you have.")]),
             (18, "Legendary", [
                 ("Auror Alert", "As a prominent combatant of Dark magic, you have connections in the Department of Magical Law Enforcement. You can call in a two-man auror team to apparate in on your location. You can't use this feature again until you finish a long rest."),
                 ("Unravelling Magic", "Automatically succeed whenever casting *finite incantatem*."),
                 ("Fractured Soul", "Your pursuit of Dark magic has uncovered the writings of Herpo the Foul. You can create a Horcrux by performing the Horcrux Ritual, committing murder, and selecting a target to become the Horcrux. Only one Horcrux may exist at one time.")]),
         ]),
    dict(key="transfiguration", name="Transfiguration", img="icons/magic/control/energy-stream-link-spiral-teal.webp",
         intro="Transfiguration is a branch of magic that focuses on the alteration of the form or appearance of an object, via the manipulation of the object's molecular structure. It is regarded as \"very hard work\" and \"more scientific\" than any other form of magic.\n\n**Animagi.** The most legendary practitioner of transfiguration is an Animagus, a witch or wizard who can self-transfigure into an animal at will. The power they possess requires registration with the Ministry of Magic.\n\n**Alchemists.** Alchemy is the ancient study of the structure, composition, and magical properties of the four basic elements, as well as the transmutation of substances. Many hold it to be the most difficult magic.",
         spells="| Spell Level | Spell |\n| --- | --- |\n| 2nd | *orbis*, *reparifarge* |\n| 3rd | *ignis laqueis* |\n| 4th | *lapifors* |",
         levels=[
             (1, "Scientific Studies", [
                 ("Anatomy Textbook", "Your knowledge of the inner workings of a creature make your transfigurations easier. If a Transfiguration spell must be cast at a higher level to involve a living creature, you can involve a living creature and consume a spell slot one level lower than what's required."),
                 ("Intuitive Conversion", "Conceptualizing a transfiguration just comes easily to you. When you cast *vera verto*, it automatically affects targets one size larger than specified by the spell slot level.")]),
             (6, "Transfiguration Prodigy", [
                 ("Animagus Transformation", "You can use your action to magically assume the shape of your animagus form. You can use this feature twice. You regain expended uses when you finish a short or long rest.\n\nYou can stay in animagus form for a number of hours equal to half your transfiguration level (rounded down). You can revert early as a bonus action, and you automatically revert if you fall unconscious, drop to 0 hit points, or die. While transformed, your game statistics are replaced by the beast's, but you keep your alignment, personality, and mental ability scores; you can't cast spells; and your equipment merges into your new form. When you gain this feature, choose a permanent Combat form or Evasion form."),
                 ("Elementalist", "Your study of Alchemy has given you insights in the nature of elements. Any spell that involves only fire, water, earth, or air is automatically cast one level higher than the consumed spell slot, not exceeding the highest available level of spell slots you have.")]),
             (10, "Precise Control", [
                 ("Partial Transfiguration", "Your understanding of magical theory has enabled you to compartmentalize your magic. Any transfiguration spell can be intentionally cast as a partial transfiguration, converting only the desired portion of the target. All the same capabilities and restrictions of casting those spells at higher levels apply."),
                 ("Molding the Elements", "You've learned to bend the elements to your will. Any spell that involves only fire, water, earth, or air can be cast in a different shape than the original spell intended. The new shape cannot exceed the approximate area or volume of the original spell.")]),
             (14, "Magically Reinforced", [
                 ("Durable Constructs", "You imbue your constructs of creatures with a more potent magic. Your transfigured or conjured living constructs gain additional hit points equal to your level and deal an additional 1d6 of damage."),
                 ("Fortified Structures", "You've learned to make magical objects stronger than the real thing. Your transfigured or conjured objects have twice as many hit points before breaking, and can support three times as much weight as their mundane equivalents.")]),
             (18, "Molecular Manipulator", [
                 ("Apex Predator", "*Animagus Transformation required.* You can transform on your turn as a bonus action, instead of an action. Additionally, you can select two additional creatures as your animagus shapes, and you can choose to keep these shapes hidden from the Ministry of Magic. You may also choose to use any of these animals as your corporeal patronus."),
                 ("True Alchemist", "Your lifelong study of Flamel's and Dumbledore's writings has finally come to fruition. You can create a Philosopher's Stone, turning any metal into gold and producing the Elixir of Life. You cannot die of natural causes, and you age at a slower rate. For every 10 years that pass, your body ages only 1 year. Only one Philosopher's Stone may exist at one time.")]),
         ]),
    dict(key="healing", name="Healing", img="icons/magic/life/cross-worn-green.webp",
         intro="Healing magic is devoted to improving the physical and mental condition, requiring a wizard to be well-versed in magical conditions and their different remedies.\n\n**Healers.** A healer is the wizarding world equivalent of a Muggle doctor, often finding employment in St Mungo's Hospital for Magical Maladies and Injuries.\n\n**Mediwizards.** A mediwizard takes a much more active role in preserving life; if a healer is a doctor, then a mediwizard is a first responder.",
         spells="| Spell Level | Spell |\n| --- | --- |\n| Cantrip | *anapneo* |\n| 3rd | *intus sunt* |\n| 6th | *protego totalum*, *vulnera sanentur* |",
         levels=[
             (1, "Medical Studies", [
                 ("Natural Remedies", "Your interest in healing has led you to study potions and poultices. You learn the recipe for star grass salve and gain proficiency in one of the following skills: Herbology, Medicine, Potion-Making."),
                 ("Unshakable Nerves", "Your study of injuries and magical diseases have given you a strong stomach and iron will. You have advantage on saving throws against being frightened.")]),
             (6, "Dedicated Protector", [
                 ("Accelerated Recovery", "Your healing spells are more effective. Whenever you use a spell of 1st level or higher to restore hit points to a creature, the creature regains additional hit points equal to 2 + the spell's level."),
                 ("Durable Shielding", "Your shield spells are more effective. Whenever you use a defensive spell of 1st level or higher that improves a creature's AC or grants temporary hit points, the creature gains additional temporary hit points equal to 2 + the spell's level, which last the duration of the spell's effect.")]),
             (10, "Moral Support", [
                 ("Phoenix Song", "You have a soothing presence. You gain proficiency in Persuasion and advantage on Charisma checks to ease someone's pain or help them maintain composure."),
                 ("Empathic Bond", "You feel others' pain deeply, which gives insight into their suffering. When you cast a Healing spell on another creature, they gain additional hit points and you lose hit points equal to your proficiency bonus, unless their hit points are fully restored by the Healing spell or unless this effect would reduce your hit points to 0.")]),
             (14, "Combat Medic", [
                 ("Extended Assistance", "You've pushed the limits of your healing magic to save lives on the front lines. All of your Healing spells' ranges are doubled. If a Healing spell has a range of touch, its new range is 60 feet."),
                 ("A Saving-People Thing", "You will throw yourself in the line of fire to protect others. If a creature you can see within 10 feet of you is targeted by a spell or attack, you can use your reaction to cast *protego* and leap in front of that creature, becoming the new target of the attack. If the spell or attack affects both of you and you step in front of that creature, you will be subject to the effects of that spell or attack twice.")]),
             (18, "Savior", [
                 ("Phoenix Tears", "Your saint-like devotion to others and bravery in the face of danger has earned the respect of phoenixes. If you spend 8 hours reaching out with your magic, a phoenix will appear in a flash of fire and shed tears into a vial for you. Phoenix tears remove all curses, diseases, and poisons affecting a creature, and the creature regains all its hit points. A phoenix will only fill a vial when you do not have any other tears, and the tears lose their healing properties if anyone other than you possesses or administers them."),
                 ("Healing Pulse", "Your healing and defensive magic have intertwined, energizing nearby allies. Whenever you cast a defensive spell, each non-hostile creature within 30 feet of you (including you) is healed a number of hit points equal to half its level.")]),
         ]),
    dict(key="divination", name="Divination", img="icons/magic/perception/orb-crystal-ball-scrying-blue.webp",
         intro="Divination is an unusual branch of magic involving gathering insights into past, present and future events. It is an inexact science, requiring interpretation of tea leaves and omens.\n\n**Seers.** Naturally gifted in divination, a seer is a wizard or witch who can see into the future with their Inner Eye.\n\n**Legilimens.** Legilimency is a far more tangible ability, navigating through the many layers of a person's mind and interpreting one's findings.",
         spells="**School of Magic Abilities.** All of these abilities require a Diviner's Kit. Without proficiency in the kit, there's a 33 percent chance the ability fails and you receive a random reading (the HM rolls in secret).\n\n| Required Level | Ability |\n| --- | --- |\n| 2nd | Cleromancy (2 SP, action: an ally within 30 ft. adds a d4 to their next attack, check, or save within 10 minutes) |\n| 3rd | Tasseomancy (3 SP, 10 minutes: weal, woe, both, or nothing for a course of action in the next 30 minutes) |\n| 7th | Cartomancy (6 SP, 10 minutes: a truthful reply about a goal, event, or activity within 7 days) |\n| 9th | Crystal-gazing (7 SP: see a creature or familiar location for 10 minutes; Wisdom save modified by familiarity) |",
         levels=[
             (1, "Clairvoyant Studies", [
                 ("Fortune Teller", "You've particularly taken to astronomy, tasseography, and crystal gazing. You gain a Diviner's Kit and proficiency in using a Diviner's Kit."),
                 ("Sensing Danger", "You add half your proficiency bonus to your Initiative and cannot be surprised while conscious.")]),
             (6, "Farseeing", [
                 ("Foresight", "You start to see omens everywhere you look. After a long rest, roll two d20s and record those rolls as your two foresight rolls.\n\nWhen you or a creature you can see is about to make an attack roll, saving throw, or ability check, you can expend one of your foresight rolls to use that number, once per turn. After a long rest, you lose and reroll your foresight rolls. At level 10, you gain another foresight roll, for a total of 3."),
                 ("Legilimency", "You add the *legilimens* spell to your list of known spells. It does not count against your number of spells known, and cannot be forgotten to learn another spell.")]),
             (10, "The Unseeable", [
                 ("Palmistry", "You've mastered reading life lines. After observing a creature for 30 seconds, as an action, you can sense its current hit points."),
                 ("Skilled Occlumens", "*Legilimens* and veritaserum will not work on you, unless you allow it. You can choose to let *legilimens* continue and reveal false information, false emotions, or false memories of your choosing.")]),
             (14, "Revealed Intentions", [
                 ("Aura Reading", "Your connection with your Inner Eye allows you to see colorful auras around intelligent beings. You can immediately sense if a being is hostile, friendly or neutral."),
                 ("Darting Eyes", "*Legilimency required.* As a bonus action, you can cast *legilimens* in combat to see the next spell or action a creature is planning, as long as their eyes are visible.")]),
             (18, "Mystical Knowledge", [
                 ("Vivid Visions", "Your connection to your Inner Eye gives you lucid visions of the immediate future. As a bonus action, you can see a vision of your next action and its immediate consequences, rolling any required rolls and hearing a description of the results. If you choose that action, your vision becomes reality, using all the same rolls. The vision is instantaneous. After you use this ability, you can't use it again until you finish a long rest."),
                 ("Master of Minds", "*Legilimency required.* Your skill in navigating thoughts is unparalleled. You can now cast *legilimens* at-will, verbally or non-verbally. Any attempt to resist your *legilimens* spell is made at disadvantage.")]),
         ]),
    dict(key="magizoology", name="Magizoology", img="icons/creatures/abilities/dragon-fire-breath-orange.webp",
         intro="Magizoologists study magical creatures, recording the unique traits of beasts for wizardkind's safety, from harmless X-class creatures to untameable XXXXX wizard-killers.\n\n**Dragon-Keepers.** Dragon-keepers call the dragon reserve home, often learning to see through the eyes of their ward and empathize with the plight of many magical beasts.\n\n**Monster Hunters.** Some take a confrontational style of protection, dealing with troll infestations, vampires, and other dark creatures, whether wand blazing or seeking a peaceful resolution.",
         spells="",
         levels=[
             (1, "Biological Studies", [
                 ("Caretaker", "Your study of magical creatures has taught you about their injuries and physiologies. You can cast any known Healing spells on beasts."),
                 ("Folio Bruti", "You have your own personal notebook of beasts where you record your findings. Whenever you add Magical Creatures proficiency to an Ability check, add your Intelligence modifier as a bonus as well.")]),
             (6, "Way of the Wild", [
                 ("Wizard's Best Friend", "Your care and compassion towards creatures earns you their trust and respect. You can have a beast companion.\n\nWith 8 hours of uninterrupted bonding, a non-hostile Medium or larger beast of challenge rating 1/4 or lower becomes your companion. It acts on your turn, makes unarmed strikes with a d4 damage die instead of natural attacks, gains two saving throw and two skill proficiencies of your choice, uses your proficiency bonus, and adds your proficiency bonus to its AC. Its maximum hit points equal its stat block's hit points + 5 times your caster level.\n\n**Commanding Your Beast.** You have Command Dice (d6, d8 at 14th level) equal to half your level + your Wisdom modifier, regained on a long rest. Your companion knows two beast commands (Attack, Down, Find, Grab, Rush) and learns another at 14th level."),
                 ("Prepared Ambush", "In learning to combat dangerous targets, you know how to place a magical trap. When you cast a spell that targets a single creature or area using a spell slot of 1st level or higher, you can weave that spell into your surroundings, having no immediate effect. The spell is cast when it is triggered by something you decide when setting the trap. Using this ability expends a spell slot two levels higher than the intended spell. A trap can be detected by a successful Intelligence (Investigation) check against your spell save DC, or by casting *specialis revelio*.")]),
             (10, "Outdoorswizard", [
                 ("Survivalist", "You are particularly adept at traveling through and surviving in natural environments. You gain proficiency in either Herbology or Survival; between the two, choose one you're proficient in and double your proficiency bonus for checks using it. Also, difficult terrain doesn't slow your group's travel, your group can't be surprised while resting as long as you keep watch, and if a hit die roll is lower than their proficiency bonus, your group can reroll it once and take the higher result."),
                 ("Monster Hunting", "If you spend 10 minutes studying a beast or dark being's tracks, you automatically learn what the creature is, its size, and its speed. If you choose, that creature becomes Hunted until you use this feature again. You have advantage on Wisdom checks to track a Hunted creature and on Intelligence checks to recall information about it, and while within 30 feet of it you sense its direction and distance.")]),
             (14, "Genus Genius", [
                 ("Beast Whisperer", "As an action, you can use a Wisdom (Magical Creatures) check to attempt to soothe and calm a hostile beast. On success, the beast believes you mean it no harm and is neutral to the party, until you or a party member harms it or identical beasts. You cannot use this feature again until you complete a short or long rest."),
                 ("Exploited Vulnerabilities", "As a bonus action, you can call out an enemy's weaknesses to your allies. The target takes an additional 2d8 damage from your allies' damaging spells until the start of your next turn. You have a number of uses equal to your Intelligence modifier, restored after a long rest.")]),
             (18, "Sixth Sense", [
                 ("Draconic Empathy", "*Wizard's Best Friend required.* If you've ever raised a dragon from an egg, it will view you as an ally and can serve as your beast companion. Tamed dragons have their own hit points, hit dice, and ability scores, and use natural attack actions."),
                 ("Hunter's Reflexes", "As a reaction to a creature you can see casting a spell or attacking, you can cast a spell with a casting time of one action, bonus action, or reaction, targeting only that creature. Conditions and damage are applied before the target completes their action, and damage dealt imposes disadvantage on its attack roll. You cannot use this feature again until you complete a short or long rest.")]),
         ]),
]


def build_schools(pack, book=BOOK):
    f_schools = pack.folder("Schools of Magic", sort=4)
    f_feat_root = pack.folder("School of Magic Features", sort=5)
    for sch in SCHOOLS:
        f_feat = pack.folder(sch["name"], parent="School of Magic Features")
        level_pools = []
        for lvl, group, options in sch["levels"]:
            uuids = []
            for oname, otext in options:
                doc = pack.item(oname, "feat", feat_system(md(f"*{group}, {ordinal(lvl)}-level {sch['name']} feature.*\n\n{otext}"), book,
                                                          kind="class", requirements=sch["name"], name=oname),
                                sch["img"], folder=f_feat, key=f"school-{sch['key']}-{oname}")
                uuids.append(pack.uuid(doc["_id"]))
            level_pools.append((lvl, group, uuids))

        body = sch["intro"] + "\n\n"
        if sch["spells"]:
            body += "### School of Magic Spells\n\n" + sch["spells"] + "\n\nOnce you gain a school of magic spell, it's added to your spells known, it doesn't count against your number of spells known, and it cannot be forgotten to learn another spell.\n\n"
        body += "### Subclass Features\n\n"
        for lvl, group, options in sch["levels"]:
            body += f"**{group} ({ordinal(lvl)} level).** Choose one: {', '.join(o[0] for o in options)}.\n\n"

        # One copy per casting style so dnd5e's subclass picker finds it for every style.
        for style in STYLES:
            owner = f"{pack.name}-school-{sch['key']}-{style['key']}"
            advs = {}
            for lvl, group, uuids in level_pools:
                aid, a = adv(owner, "ItemChoice", {
                    "choices": {str(lvl): {"count": 1, "replacement": False}}, "allowDrops": False, "type": "feat",
                    "pool": [{"uuid": u, "sort": 0} for u in uuids], "spell": None,
                    "restriction": {"type": "", "subtype": "", "list": [], "school": []}, "sorting": "m"},
                    value={"added": {}, "replaced": {}}, name=group, key=str(lvl))
                advs[aid] = a
            if style["key"] == "intellect":
                lvl1 = level_pools[0]
                aid, a = adv(owner, "ItemChoice", {
                    "choices": {"3": {"count": 1, "replacement": False}}, "allowDrops": False, "type": "feat",
                    "pool": [{"uuid": u, "sort": 0} for u in lvl1[2]], "spell": None,
                    "restriction": {"type": "", "subtype": "", "list": [], "school": []}, "sorting": "m"},
                    value={"added": {}, "replaced": {}}, name="Diverse Studies",
                    hint="<p>Take the 1st-level option you didn't choose before.</p>", key="diverse")
                advs[aid] = a
            system = {"description": {"value": md(body), "chat": ""}, "source": source(book), "identifier": slug(sch["name"]),
                      "classIdentifier": style["key"], "advancement": advs,
                      "spellcasting": {"progression": "none", "ability": "", "preparation": {"formula": ""}}}
            sub = pack.folder(f"For {style['name']} casters", parent="Schools of Magic")
            pack.item(sch["name"], "subclass", system, sch["img"], folder=sub,
                      flags={"kind": "school", "school": sch["key"]}, key=f"school-{sch['key']}-{style['key']}")


# ------------------------------------------------------------------ #
#  Equipment: wands, cloaks, tools                                    #
# ------------------------------------------------------------------ #

WAND_CORES = [
    ("unicorn", "Unicorn Hair", "icons/weapons/wands/wand-carved-pink.webp", "Unicorn hair generally produces the most consistent magic, and is least subject to fluctuations and blockages. Wands with unicorn cores are generally the most difficult to turn to the Dark Arts. They are the most faithful of all wands, and usually remain strongly attached to their first owner. Minor disadvantages are that they do not make the most powerful wands (although the wand wood may compensate) and that they are prone to melancholy if seriously mishandled."),
    ("dragon", "Dragon Heartstring", "icons/weapons/wands/wand-carved-fire.webp", "As a rule, dragon heartstrings produce wands with the most power, and which are capable of the most flamboyant spells. Dragon wands tend to learn more quickly than other types. While they can change allegiance if won from their original master, they always bond strongly with the current owner. The dragon wand tends to be easiest to turn to the Dark Arts, though it will not incline that way of its own accord. It is also the most prone of the three cores to accidents, being somewhat temperamental."),
    ("phoenix", "Phoenix Feather", "icons/weapons/wands/wand-gem-red.webp", "Phoenix feather is the rarest core type. Phoenix feathers are capable of the greatest range of magic, though they may take longer than either unicorn or dragon cores to reveal this. They show the most initiative, sometimes acting of their own accord. These wands are always the pickiest when it comes to potential owners, the hardest to tame and to personalize, and their allegiance is usually hard won."),
    ("other", "Uncommon Core", "icons/weapons/wands/wand-gem-green.webp", "Around the world and in the shops of other wand makers, you might find wands with cores of Kelpie hair, Dittany stalk, Kneazle whisker, Veela hair, coral, or even troll whisker. These unusual cores have a reputation for being less reliable, but sometimes an uncommon core produces a wand that's the perfect match for a one-of-a-kind wizard."),
]

WAND_INTRO = "Every witch and wizard purchases a wand before their first year at Hogwarts, and spends their entire life using that wand, unless they break it or win another wand in combat. The conduit through which their magic flows, a wand is a deeply personal and valuable possession. A wand's wood determines its core personality; its length and flexibility reflect the wand-and-owner pair.\n\nSet this wand's wood, length, and flexibility on the character sheet's Witch or Wizard tab, or roll for the wood to let the wand choose the wizard."


def equipment_system(desc, book, kind, base="", armor=None, weight=0, price=0, denom="gp", props=None):
    return {
        "description": {"value": desc, "chat": ""}, "source": source(book), "quantity": 1,
        "weight": {"value": weight, "units": "lb"}, "price": {"value": price, "denomination": denom},
        "attunement": "", "equipped": False, "rarity": "", "identified": True, "cover": None, "crewed": False,
        "uses": {"max": "", "spent": 0, "recovery": []},
        "armor": armor or {"value": None, "dex": None, "magicalBonus": None},
        "hp": {"value": 0, "max": 0, "dt": None, "conditions": ""}, "speed": {"value": None, "conditions": ""},
        "strength": None, "proficient": None, "type": {"value": kind, "baseItem": base},
        "unidentified": {"description": ""}, "container": None, "properties": props or [], "activities": {}, "attuned": False
    }


CLOAKS = [
    ("Winter Cloak", 9, 11, 2, True, 20, "medium", "One of the required supplies for attendance at Hogwarts, this heavy winter cloak keeps its wearer quite warm in cold, snowy winters. A winter cloak helps conceal a duelist's intended movements from their opponents, but the weight and bulk can be a hindrance."),
    ("Silk Cloak", 25, 11, None, False, 12, "light", "All of the concealing benefits of a cloak with none of the unwieldy bulk, a silk cloak is the preferred travel wear of experienced duelists. The smooth and lightweight material allows for a full range of movement and nimbleness."),
    ("Shield Cloak", 75, 12, None, False, 12, "light", "Popular in times of war and always in high demand among Aurors, a shield cloak is a standard silk cloak that's been enchanted with the *protego* charm. While nowhere near as effective as the actual Shield Charm, the enchantment provides minor spell resistance that can make the difference between life and death."),
    ("Demiguise Cloak", 400, 13, 2, False, 18, "medium", "A rough cloak woven with a thick silvery-white fiber from the hair of a Demiguise. The cloak functions as perfect camouflage from all angles, but when the wearer moves, there is a perceptible delay before the cloak matches its new surroundings. In combat, this often gives its wearer a visible but blurred appearance. It grants advantage on Dexterity (Stealth) checks."),
    ("Disillusionment Cloak", 750, 14, None, False, 10, "light", "Created by weaving *pellucidi pellis* and a few other enchantments into a silk cloak, the disillusionment cloak has no delay, functioning as an effective invisibility cloak. However, in a certain light, an onlooker may be able to see a slightly distorted outline of the cloak's shape. The wearer becomes partially visible if they open it to cast a spell. It grants advantage on Dexterity (Stealth) checks."),
]

TOOLS = [
    ("Astronomer's Tools", "int", "icons/tools/navigation/spyglass-telescope-brass.webp", "This tubular case contains a featherlight-charmed travel telescope, a sextant, an astro-compass, several star charts, spare parchment, ink and a quill."),
    ("Curse-breakers' Tools", "int", "icons/tools/hand/lockpicks-steel-grey.webp", "The Curse-breakers' tools include a curse sneakoscope, a compact secrecy sensor, an eye loupe set, a collapsible retriever tool with a hook on the end, a small mirror and a very large pair of tweezers. Proficiency with these tools lets you add your proficiency bonus to any ability check you make using *finite incantatem* or to remove a curse from an object or an area."),
    ("Diviner's Kit", "wis", "icons/magic/perception/orb-crystal-ball-scrying-blue.webp", "A small carpet bag containing a wide range of divination equipment, including tea leaves, a tea cup and saucer, a travel tea pot, grindylow bones, rune inscribed sticks, a deck of tarot cards and a small crystal ball. Proficiency with this kit allows you to make more accurate predictions with your Divination Abilities. Divination Abilities cannot be performed without this kit."),
    ("Herbologist's Tools", "int", "icons/tools/hand/shovel-spade-steel-grey.webp", "This set of tools includes a trowel, hand cultivator, pruning shears, dragon-hide gloves, twine, small burlap sacks, a few small pots and a pair of earmuffs."),
    ("Potioneer's Kit", "wis", "icons/tools/laboratory/alembic-glass-ball-blue.webp", "The Potioneer's Kit includes a set of brass scales, silver knife, cutting board, mortar and pestle, measuring cups, eye dropper and vials, jars and flasks, as well as some staple ingredients that aren't included in recipes."),
]


def build_equipment(pack, book=BOOK):
    f_wands = pack.folder("Wands", sort=1)
    f_cloaks = pack.folder("Cloaks (Armor)", sort=2)
    f_tools = pack.folder("Tools", sort=3)
    for key, label, img, lore in WAND_CORES:
        desc = md(f"{WAND_INTRO}\n\n### {label}\n\n{lore}")
        pack.item(f"Wand ({label})", "equipment", equipment_system(desc, book, "trinket", weight=0.1, price=7, denom="gp"),
                  img, folder=f_wands, flags={"kind": "wand", "wand": {"core": key, "wood": "", "length": None, "flexibility": "", "coreOther": ""}},
                  key=f"wand-{key}")
    for name, price, ac, dexmax, stealth, weight, kind, text in CLOAKS:
        line = f"**Armor Class:** {ac} + Dex modifier{f' (max {dexmax})' if dexmax else ''}. **Stealth:** {'Disadvantage' if stealth else ('Advantage' if 'Advantage' in text or 'advantage' in text else '-')}. **Donning/Doffing:** 1 action each."
        props = ["stealthDisadvantage"] if stealth else []
        pack.item(name, "equipment", equipment_system(md(f"{text}\n\n{line}"), book, kind, armor={"value": ac, "dex": dexmax, "magicalBonus": None},
                                                       weight=weight, price=price, props=props),
                  "icons/equipment/back/cloak-collared-blue.webp" if "Silk" in name or "Shield" in name else "icons/equipment/back/cloak-brown-collared-padded.webp",
                  folder=f_cloaks, flags={"kind": "cloak"}, key=f"cloak-{name}")
    for name, ability, img, text in TOOLS:
        system = {
            "description": {"value": md(text), "chat": ""}, "source": source(book), "quantity": 1,
            "weight": {"value": 5, "units": "lb"}, "price": {"value": 25, "denomination": "gp"}, "attunement": "",
            "equipped": False, "rarity": "", "identified": True, "uses": {"max": "", "spent": 0, "recovery": []},
            "type": {"value": "", "baseItem": ""}, "ability": ability, "chatFlavor": "", "proficient": None, "bonus": "",
            "unidentified": {"description": ""}, "container": None, "properties": [], "activities": {}, "attuned": False
        }
        pack.item(name, "tool", system, img, folder=f_tools, flags={"kind": "tool"}, key=f"tool-{name}")


# ------------------------------------------------------------------ #
#  Feats and corruption                                               #
# ------------------------------------------------------------------ #

INNATE_FEATS = [
    ("Giant's Blood", "Even though they are few and far between, it's hard for half-giants and part-giants to hide their genealogy. With a broad build, impressive strength and a genetic resistance to magic, wizards with giant blood are powerful allies.\n\n- Increase your Strength score by 1, to a maximum of 20.\n- Adult part-giants are between 7 and 9 feet tall and weigh between 300 and 420 pounds. Your size is Medium.\n- You are considered one size larger when determining carrying capacity and weight you can push, drag, or lift.\n- When a spell or other magical effect inflicts a condition on you, you can use your reaction to resist one condition of your choice. You can't use this ability again until you finish a long rest."),
    ("Goblin Cunning", "Part-goblins have inherited goblins' cleverness and often come with big hearts and big personalities.\n\n- Adult part-goblins are between 3 and 5 feet tall and weigh around 110 pounds. Your size is Small.\n- You can move through the space of any creature that is of a size larger than yours.\n- You have advantage on all Intelligence and Wisdom saving throws against magic.\n- You can speak, read, and write Gobbledegook."),
    ("Metamorph Magic", "Once in a great many years, a metamorphmagus is born with the talent of morphing every aspect of their human appearance.\n\n- At will, as an action, you decide what you look like, including your height, weight, facial features, sound of your voice, hair length, coloration, and distinguishing characteristics. None of your statistics change, you don't appear as a creature of a different size, and your basic shape stays the same.\n- You can also adapt your body to an aquatic environment, growing webbing between your fingers. As an action, you gain a swimming speed equal to your walking speed."),
    ("Parseltongue", "Almost exclusively hereditary, to speak Parseltongue is to magically comprehend and verbally communicate with all snakes and snake-like beasts.\n\n- You can speak Parseltongue."),
    ("Veela Charm", "A wizard or witch who inherited veela blood will almost always be the center of attention, a picture of grace and beauty.\n\n- You gain proficiency in one Charisma skill of your choice.\n- As an action, you can attempt to charm a humanoid you can see within 30 ft who would be attracted to you. It must make a Wisdom saving throw (with advantage if hostile). If it fails, it is charmed by you for one hour or until you or your companions harm it. Afterward, the creature knows it was charmed by you. You can't use this ability again until you finish a long rest."),
]

STANDARD_FEATS = [
    ("Aerial Combatant", "You're able to keep yourself oriented and lead your targets while flying a broomstick.\n\n- You gain tool proficiency in Vehicles (Broomstick).\n- You no longer suffer disadvantage on attack rolls due to flying."),
    ("Detecting Traces", "You've learned to feel magic and recognize styles of spells and curses. Using concentration, you sense the presence of magic within 30 feet of you. If you sense magic in this way, you can use your action to see a faint aura around any visible creature or object in the area that bears magic, and you learn the associated spell's school of magic, if any. This ability can penetrate most barriers, but is blocked by 1 foot of stone, 1 inch of common metal, or 3 feet of wood or dirt."),
    ("Lycanthropy", "You've been attacked by a transformed werewolf, infecting you with the blood curse of lycanthropy.\n\n- Increase your Strength and Constitution scores by 1, to a maximum of 20.\n- You have advantage on Wisdom (Perception) checks that rely on smell.\n\nYou also gain the following penalties.\n\n- From sunset to sunrise on the night of the full moon, you undergo your werewolf transformation. Your alignment changes to Chaotic Evil and your character is placed under HM control.\n- For the day of and three days after your transformation, you suffer a -3 penalty to your Constitution score, gain two levels of exhaustion that cannot be removed, and have disadvantage on Constitution saving throws.\n- If your condition becomes known, fellow witches and wizards might fear or discriminate against you."),
    ("Martial Artist", "You're trained in striking and grappling.\n\n- Your unarmed strike uses a d6 for damage.\n- When you hit a creature with an unarmed strike on your turn, you can try to grapple the target as a bonus action.\n- You have advantage on attack rolls against creatures you are grappling.\n- While a creature is grappled by you, you can use your action and make another grapple check to Pin (both restrained), Takedown (unarmed strike and knock prone), or Disarm (the creature drops one item of your choice)."),
    ("Occlumency Training", "You have developed the presence of mind to resist a mental invasion. When targeted by *legilimens*, you make a Wisdom saving throw to resist its initial effects, and you have advantage on the Intelligence contests. If you fail your initial saving throw, you are immediately aware that the spell is targeting you. If you succeed on a saving throw or contest, you can let the spell continue and reveal false information, false emotions, or false memories of your choosing.\n\nVeritaserum will not work on you, unless you allow it."),
    ("Remarkable Aim", "You have unerring accuracy with projectile spells. Your ranged spell attacks ignore half cover and treat three-quarters cover as if it were half cover."),
    ("Steady Caster", "You're able to maintain focus, even in stressful situations. You have advantage on Constitution saving throws that you make to maintain concentration on a spell when you take damage."),
    ("Vampirism", "You gain the following benefits:\n\n- You can see in dim light within 120 feet of you as if it were bright light, and in darkness as if it were dim light (shades of gray only).\n- You can't die of old age, you suffer none of the drawbacks of old age, and you can't be aged magically.\n- You gain proficiency in Charisma (Persuasion).\n\nYou also gain the following penalties:\n\n- You take 1 damage when you start your turn in direct sunlight.\n- You have disadvantage on attack rolls and on sight-based Wisdom (Perception) checks when you, your target, or what you are trying to perceive is in direct sunlight.\n- You can't enter a residence without an invitation from one of the occupants.\n- You are repelled by the smell of garlic, and touching or eating it causes intense pain.\n- Instead of food and water, you must drink animal, human or magical being blood to sustain yourself."),
    ("Wandless Magic", "Through studying ancient tomes or channeling some of the volatile magic of your youth, you're able to perform small magical feats without your wand. If you know any of the following spells, you can cast them without needing a wand or somatic component: *accio*, *alohomora*, *colovaria*, *illegibilus*, *incendio glacia*, *pereo*, *wingardium leviosa*.\n\nYou cannot expend a higher level spell slot when casting in this way."),
]


def build_feats(pack, book=BOOK):
    f_innate = pack.folder("Innate Feats (level 1 only)", sort=1)
    f_std = pack.folder("Standard Feats", sort=2)
    for name, text in INNATE_FEATS:
        pack.item(name, "feat", feat_system(md(text + "\n\n*Innate feat: must be taken at level 1, through house traits at character creation.*"), book,
                                            kind="feat", subtype="origin", name=name),
                  "icons/magic/symbols/question-stone-yellow.webp", folder=f_innate, key=f"feat-{name}")
    for name, text in STANDARD_FEATS:
        pack.item(name, "feat", feat_system(md(text), book, kind="feat", subtype="general", name=name),
                  "icons/magic/symbols/star-solid-gold.webp", folder=f_std, key=f"feat-{name}")


CORRUPTION_BOONS = [
    ("Empowered Darkness", "Pragmatic (1-4 points)", "When you have Empowered Spell as one of your metamagic options and use it on a Dark spell, it costs 0 sorcery points."),
    ("Heightened Darkness", "Vicious (8-11 points)", "You can use the Heightened Spell metamagic when casting a Dark spell, whether it's one of your metamagic options or not. When you use Heightened Spell on a Dark spell, it costs 1 sorcery point."),
    ("Inferi Ritual", "Vile (12+ points)", "By focusing for 10 minutes and expending a 5th level spell slot, this ritual creates an undead servant. Choose a corpse of a Medium or Small humanoid you can touch. Your spell imbues the target with a foul mimicry of life, raising it as an inferius (the HM has the creature's stats).\n\nAs a bonus action, you can mentally command any of your inferi if one is within 60 feet of you. You decide its action and movement during its next turn, or you can issue a general command. If you issue no commands, the creature only defends itself against hostile creatures.\n\nThe Dark magic that binds the corpse is permanent. The inferius will only deanimate if you die or if it is destroyed."),
]

CORRUPTION_EFFECTS = [
    ("Hoarder", "Mild (d6: 1)", "You are compelled to collect anything that might be remotely useful in protecting you from your greatest fears. Appropriate items stumbled upon must be gathered and carried, if able, until at carrying capacity."),
    ("Compulsive", "Mild (d6: 2)", "You begin to exhibit a mild, compulsive ritual of the HM's choice, likely associated with some fear. You take 1.5 times as long to complete a short rest."),
    ("Cough", "Mild (d6: 3)", "You develop an uncontrollable cough that creeps up every now and then. You have disadvantage on Dexterity (Stealth) checks."),
    ("Reckless", "Mild (d6: 4)", "You've become impulsive in the face of dangerous situations. The first attack made against you in any combat encounter has advantage on the attack roll."),
    ("Scent of Decay", "Mild (d6: 5)", "Your body emits a faint stench of death. You have disadvantage on Charisma (Persuasion) checks."),
    ("Mildly Phobic", "Mild (d6: 6)", "You begin to obsess over a specific creature or person, believing them to be the cause of your demise. During the first round of combat with a creature of the chosen type, you are frightened."),
    ("Phobic", "Severe (d8: 1)", "A specific creature or person invades your dreams, turning them to nightmares. When you enter combat with a creature of the chosen type, you must make a Wisdom saving throw (DC is 10 + your total corruption points). On a failure, you are frightened of them for 1 minute."),
    ("Jittery", "Severe (d8: 2)", "You become far too easy to spook or startle. You have disadvantage on initiative rolls."),
    ("Unnatural Pallor", "Severe (d8: 3)", "Your skin has become pale and waxy and your features oddly distorted. You have disadvantage on Charisma ability checks, except for Charisma (Intimidation) and Charisma saving throws."),
    ("Paranoid", "Severe (d8: 4)", "You no longer trust the people you meet. You do not count as a \"friendly\" creature to strangers and acquaintances, and they do not count as \"friendly\" to you, in regards to abilities or spells. You can only target yourself and your closest allies with your beneficial spells and abilities."),
    ("Crimson Pupils", "Severe (d8: 5)", "Your eyes are bloodshot and in the right lighting, even the blackest part of your pupils seem to shine red. You have disadvantage on attack rolls when you are facing the sun or a bright light."),
    ("Distracted", "Severe (d8: 6)", "Your mind has grown scattered and easily clouded. You have disadvantage on Intelligence ability checks, except for Intelligence saving throws."),
    ("Hallucinations", "Severe (d8: 7)", "Strange visions and sourceless whispers occasionally tug at your perception. You have disadvantage on Wisdom (Perception) checks."),
    ("Sadistic", "Severe (d8: 8)", "Your bloodlust makes you become entranced by the pain you cause. Whenever you deal damage, the next attack made against you by anything other than the creature you damaged has advantage on the attack roll."),
]


def build_corruption(pack, book=BOOK):
    f_boon = pack.folder("Corruption Boons", sort=6, color="#3a1d2a")
    f_eff = pack.folder("Corruption Effects", sort=7, color="#3a1d2a")
    for name, tier, text in CORRUPTION_BOONS:
        pack.item(name, "feat", feat_system(md(f"*Corruption boon: {tier}.*\n\n{text}"), book, kind="feat", subtype="", name=name),
                  "icons/magic/unholy/orb-glowing-purple.webp", folder=f_boon, flags={"kind": "corruptionBoon"}, key=f"boon-{name}")
    for name, tier, text in CORRUPTION_EFFECTS:
        pack.item(name, "feat", feat_system(md(f"*Corruption effect: {tier}.*\n\n{text}"), book, kind="feat", subtype="", name=name),
                  "icons/magic/unholy/silhouette-evil-horned-giant.webp", folder=f_eff, flags={"kind": "corruptionEffect"}, key=f"effect-{name}")
