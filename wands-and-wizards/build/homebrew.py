"""Homebrew: Lore & Legends. Original items, feats, spells, foes and rules inspired by the
Headmaster's Guide lore chapters (Hogsmeade, Diagon and Knockturn Alley, the timeline eras and
the villain ideas). Everything here is new material, marked as homebrew in its source."""
import html
from lib import Pack, make_id, stats, feat_system, source, md, slug, MODULE
from wnw import equipment_system
from spells import make_spell, consumable_system, activity_base, damage_part, ABILITIES
from extras import RawPack, _feature

BOOK = "W&W Homebrew: Lore & Legends"
FOE_PACK = "wnw-homebrew-foes"


def _uses_target():
    return {"targets": [{"type": "itemUses", "target": "", "value": "1", "scaling": {"mode": "", "formula": ""}}],
            "scaling": {"allowed": False, "max": ""}, "spellSlot": False}


def _save_act(key, ability, dc, dmg=None, on_save="none", activation="action"):
    aid = make_id(key, "save")
    a = activity_base(aid, "save")
    a["activation"]["type"] = activation
    a["consumption"] = _uses_target()
    a["save"] = {"ability": [ability], "dc": {"calculation": "", "formula": str(dc)}}
    a["damage"] = {"onSave": on_save, "parts": [damage_part(*dmg)] if dmg else []}
    return {aid: a}


def _use_act(key, activation="action", consume=True):
    aid = make_id(key, "use")
    a = activity_base(aid, "utility")
    a["activation"]["type"] = activation
    a["consumption"] = _uses_target() if consume else {"targets": [], "scaling": {"allowed": False, "max": ""}, "spellSlot": False}
    a["roll"] = {"formula": "", "name": "", "prompt": False, "visible": False}
    return {aid: a}


def _heal_act(key, number, die, bonus="", activation="bonus"):
    aid = make_id(key, "heal")
    a = activity_base(aid, "heal")
    a["activation"]["type"] = activation
    a["consumption"] = _uses_target()
    a["healing"] = {"number": number, "denomination": die, "bonus": bonus, "types": ["healing"],
                    "custom": {"enabled": False, "formula": ""}, "scaling": {"mode": "", "number": 1, "formula": ""}}
    return {aid: a}


# ------------------------------------------------------------------ #
#  Shop wares                                                         #
# ------------------------------------------------------------------ #
# (name, shop, kind, rarity, price, uses, img, text, activity)
# kind: "food" | "trinket" (wondrous) | "consumable" | "dark" (cursed wondrous)

SHOPS = {
    "honeydukes": ("Honeydukes (Hogsmeade)", "#a0522d"),
    "zonkos": ("Zonko's & Gambol and Japes", "#c0392b"),
    "dervish": ("Dervish and Banges (Hogsmeade)", "#5d6d7e"),
    "scrivenshaft": ("Scrivenshaft's & Tomes and Scrolls", "#6c4f2c"),
    "diagon": ("Diagon Alley", "#1f4e79"),
    "gringotts": ("Gringotts", "#9a7d0a"),
    "knockturn": ("Knockturn Alley: Borgin's Back Room", "#2c1e2f"),
}

WARES = [
    # --- Honeydukes: sweets with small, fun effects -------------------------------------------
    ("Featherfloss", "honeydukes", "food", "common", 2, 1, "candy",
     "Pale pink spun sugar that weighs less than nothing. When you eat it, for the next minute you fall no faster than 60 feet per round and take no falling damage. Children eat it and jump off the stairs; prefects confiscate it on sight.",
     "use"),
    ("Thunderclap Toffee", "honeydukes", "food", "common", 2, 1, "candy",
     "A brick of black treacle toffee that cracks like a whip when bitten. For 1 minute your voice carries up to 300 feet as clearly as if you stood beside the listener, and you can't be deafened. Banned in the Hogwarts library.",
     "use"),
    ("Courage Caramels", "honeydukes", "food", "common", 5, 1, "candy",
     "Soft gold caramels stamped with a tiny roaring lion. When you eat one as a bonus action, you gain 1d4 + 1 temporary hit points and advantage on your next saving throw against being frightened before the end of your next turn.",
     "heal"),
    ("Peppermint Fog Drops", "honeydukes", "food", "common", 3, 3, "candy",
     "Mint so strong it turns your breath to mist. As an action, exhale a 10-foot cube of thick white fog centred on a point within 5 feet of you. The area is heavily obscured for 1 minute or until a moderate wind disperses it. A tin holds three drops.",
     "use"),
    ("Starlight Truffle", "honeydukes", "food", "uncommon", 15, 1, "candy",
     "A dark chocolate truffle dusted with something that glows. After you eat it, you can see normally in darkness, magical or not, out to 30 feet for 1 hour, and your eyes shine faintly silver.",
     "use"),
    ("Bertie's Honest Humbug", "honeydukes", "food", "uncommon", 10, 1, "candy",
     "A striped humbug, sold in pairs for courting couples and suspicious parents. A creature that eats it must succeed on a DC 13 Wisdom saving throw or be unable to speak a deliberate lie for 10 minutes. It knows it was affected.",
     ("save", "wis", 13)),

    # --- Joke shops ------------------------------------------------------------------------------
    ("Pocket Thunderstorm", "zonkos", "consumable", "common", 8, 1, "storm",
     "A walnut-sized grey sphere that rumbles when shaken. As an action, throw it at a point within 60 feet. It bursts into a small storm cloud: each creature within 10 feet of that point must succeed on a DC 12 Constitution saving throw or take 1d6 thunder damage and be deafened until the end of its next turn. The area is lightly obscured and drizzled on for 1 minute.",
     ("save", "con", 12, (1, 6, "thunder"))),
    ("Decoy Dungbomb", "zonkos", "consumable", "common", 4, 1, "smoke",
     "Looks like an ordinary Dungbomb and smells far worse. As an action, throw it up to 40 feet. Each creature within 10 feet of where it lands must succeed on a DC 12 Constitution saving throw or be poisoned until the end of its next turn. The smell lingers for an hour, and everyone in the corridor knows who did it.",
     ("save", "con", 12)),
    ("Echoing Footsteps", "zonkos", "consumable", "common", 6, 1, "boots",
     "A pair of paper shoe-soles. Stamp on them as a bonus action and choose a point within 60 feet: for 1 minute, the sound of your footsteps comes from that point instead of from you, and you can move the point up to 30 feet each turn as a bonus action. A Wisdom (Perception) check against your spell save DC (or DC 12) sees through it.",
     "use_bonus"),
    ("Backfiring Practice Wand", "zonkos", "trinket", "common", 5, 0, "wand-trick",
     "A trick wand that turns into a rubber haddock, a parrot or a bouquet of wilted daisies the moment anyone but its owner tries to cast with it. The owner can hand it over as their \"real\" wand: a creature that tries to use it wastes its action, and a creature disarming you of it must succeed on a DC 13 Intelligence (Investigation) check to notice the swap.",
     None),
    ("Self-Inking Rude Quill", "zonkos", "trinket", "common", 3, 0, "quill",
     "Writes whatever you dictate, then adds its own unflattering commentary in the margin. Once per day, as an action, you can set it to squirt ink at a creature within 10 feet: it must succeed on a DC 11 Dexterity saving throw or be blinded until it uses an action to wipe its eyes.",
     ("save", "dex", 11)),

    # --- Dervish and Banges: instruments ---------------------------------------------------------
    ("Tattle-Tale Teacup", "dervish", "trinket", "uncommon", 60, 0, "teacup",
     "A chipped china teacup that rattles in its saucer whenever someone within 10 feet speaks a deliberate lie. It can't tell you which person lied, only that someone did, and it is easily fooled by a speaker who believes what they say. It also rattles for anything said within 10 feet by a creature under the Imperius Curse.",
     None),
    ("Ward-Bell", "dervish", "trinket", "uncommon", 75, 1, "bell",
     "A small silver handbell. As an action, ring it and name a door, window or area no larger than a 20-foot cube within 30 feet. For the next 8 hours, the bell rings audibly (or, if you choose, only in your mind) whenever a Tiny or larger creature enters the area. You can name creatures that don't trigger it. Recharges at dawn.",
     "use"),
    ("Whispering Weathervane", "dervish", "trinket", "uncommon", 50, 1, "compass",
     "A brass rooster on a pin. Once per day, as an action, ask it about the next 24 hours of weather, or about one wizard's dwelling within 1 mile: it whispers the true weather, or turns to point at the dwelling and says whether anyone is home.",
     "use"),
    ("Pocket Sneak-Glass", "dervish", "trinket", "rare", 250, 0, "spyglass",
     "A collapsible brass spyglass whose lens is clouded with grey smoke. While you look through it, you can see invisible creatures and objects within 60 feet as ghostly outlines, and you can see through Disillusionment Charms. Looking through it takes your action each turn.",
     None),

    # --- Scrivenshaft's, Tomes and Scrolls ------------------------------------------------------
    ("Echo Ink", "scrivenshaft", "consumable", "common", 10, 1, "ink",
     "Dip any quill and leave it standing in a pot of Echo Ink. For the next hour, the quill writes down every word spoken within 10 feet of the pot, labelled by voice (\"Deep voice:\", \"Nervous boy:\"). Useful for lessons, interrogations and blackmail.",
     "use"),
    ("Vanishing Parchment", "scrivenshaft", "consumable", "common", 5, 1, "parchment",
     "A roll of grey parchment. Anything written on it disappears after 1 minute and reappears only when the reader touches it with a wand and speaks the password the writer chose. A Revelio-type spell of 2nd level or higher reveals it early.",
     "use"),
    ("Annotated Textbook", "scrivenshaft", "trinket", "uncommon", 100, 3, "book",
     "A second-hand textbook covered in a previous owner's sharp marginal notes. Choose one discipline (Charms; Jinxes, Hexes and Curses; Transfiguration; Healing; or Divination) when you first read it. While you carry it, you can expend one use when you cast a spell of that discipline to add 1d4 to its attack roll, or to make one target subtract 1d4 from its first saving throw against it. Regains all uses at dawn. The notes sometimes argue with you.",
     "use_free"),

    # --- Diagon Alley ---------------------------------------------------------------------------
    ("Ollivander's Wand Polish", "diagon", "consumable", "common", 15, 1, "polish",
     "A tin of dark beeswax. Polishing your wand takes 10 minutes. Until your next long rest, the first time you roll a 1 on a spell attack roll, you can reroll it and must use the new roll.",
     "use"),
    ("Quick-Draw Wand Holster", "diagon", "trinket", "uncommon", 120, 0, "holster",
     "A dragon-leather forearm holster. While you wear it, drawing or stowing your wand doesn't use your object interaction, you have advantage on checks and saving throws to keep hold of your wand against Expelliarmus and similar effects, and you roll initiative with a +1 bonus.",
     None),
    ("Self-Packing Trunk", "diagon", "trinket", "uncommon", 150, 0, "trunk",
     "A school trunk that folds clothes, corks bottles and stacks books when told to \"pack\". It holds 500 pounds but weighs only 25 pounds however full it is, and it can be locked with a password.",
     None),

    # --- Gringotts ------------------------------------------------------------------------------
    ("Gringotts Letter of Credit", "gringotts", "trinket", "common", 0, 0, "letter",
     "A sealed letter signed by a vault-goblin. Any Gringotts branch, and most respectable wizarding shops, will advance the bearer up to 100 Galleons against their vault. The goblins charge 10% and never forget a debt.",
     None),
    ("Goblin-Wrought Lockbox", "gringotts", "trinket", "rare", 400, 0, "chest",
     "A small steel box hammered by goblin smiths. Spells can't open, see into or move it, and it has 60 hit points, immunity to damage from spells, and resistance to everything else. It opens only for the person whose blood was dropped on its lid when it was sealed.",
     None),
    ("Curse-Breaker's Kit", "gringotts", "trinket", "uncommon", 80, 5, "kit",
     "Rune-chalk, a probing rod, a scrying-lens and a cold-iron key on a chain. With the kit, you have advantage on checks to find and disarm magical traps and curses on objects, places and tombs. As an action, you can expend one use to learn whether an object you touch is cursed. Regains all uses at dawn.",
     "use"),

    # --- Knockturn Alley: dark and cursed ---------------------------------------------------------
    ("Whispering Locket", "knockturn", "dark", "rare", 600, 0, "locket",
     "*Requires attunement.* A tarnished silver locket that will not open. While attuned, you gain a +1 bonus to your spell save DC and spell attack rolls. Each night, the locket whispers in your sleep: make a DC 13 Wisdom saving throw. On a failure, you gain 1 corruption and can't end your attunement until the curse is broken (Remove Curse, or a 5th-level Finite cast by someone else). On a success, the whispering stops for a week.",
     None),
    ("Grave-Silk Gloves", "knockturn", "dark", "uncommon", 200, 0, "gloves",
     "*Requires attunement.* Gloves spun from spider silk collected in a graveyard. While attuned, you have advantage on Dexterity (Sleight of Hand) checks, and your hands leave no fingerprints, residue or magical trace that a spell could follow. Anyone who knows dark artifacts recognises them on sight.",
     None),
    ("Mirror of Last Words", "knockturn", "dark", "very rare", 1500, 1, "mirror",
     "A hand mirror with a black glass. Hold it before the face of a creature that died within the last 10 days and ask one question: its reflection answers with the last thing it knew or thought, as truthfully as it could. Using it is a Dark act: roll for corruption. Recharges at the next new moon.",
     "use"),
    ("Morgana's Hairpin", "knockturn", "dark", "legendary", 0, 3, "hairpin",
     "*Requires attunement by a spellcaster.* A long hairpin of black bone. While attuned, you can cast *Disillusionment*-style invisibility on yourself as an action, expending one use; it lasts 1 hour or until you attack or cast a spell. It regains 1d3 uses at dusk.\n\n**Curse.** The pin belonged to Morgana, and she is not done with it. Each time you use it, the Headmaster gains one Whisper. Morgana's ghost may spend a Whisper to speak through you for one sentence, or to make you reroll a saving throw against her. At 7 Whispers, she can attempt to possess you (DC 17 Charisma saving throw).",
     "use"),
    ("Shard of the Veil", "knockturn", "dark", "very rare", 0, 1, "shard",
     "A splinter of the Death Chamber's ancient archway, its edge fluttering like cloth. As an action, hold it up and choose a creature within 30 feet: it must make a DC 15 Constitution saving throw, taking 6d8 necrotic damage on a failure, or half as much on a success. Each time you use it, you hear the dead whisper your name: gain 1 corruption. Recharges at midnight.",
     ("save", "con", 15, (6, 8, "necrotic"), "half")),
]

ICONS = {}  # filled from icon choices below; keys are the short names above


def build_wares(pack, icons):
    folders = {k: pack.folder(v[0], sort=i, color=v[1]) for i, (k, v) in enumerate(SHOPS.items())}
    for name, shop, kind, rarity, price, uses, ico, text, act in WARES:
        key = f"hb-{name}"
        desc = md(text)
        if kind == "dark":
            desc += "<p><em>Dark artifact. Owning or using it openly may call for a corruption roll, and the Ministry would like a word.</em></p>"
        activities = {}
        activation = "action"
        if act in ("use", "use_bonus", "use_free"):
            activation = {"use": "action", "use_bonus": "bonus", "use_free": "special"}[act]
            activities = _use_act(key, activation, consume=bool(uses))
        elif act == "heal":
            activities = _heal_act(key, 1, 4, "1")
        elif isinstance(act, tuple) and act[0] == "save":
            dmg = act[3] if len(act) > 3 else None
            on_save = act[4] if len(act) > 4 else "none"
            activities = _save_act(key, act[1], act[2], dmg, on_save)
        if kind in ("food", "consumable"):
            sub = "food" if kind == "food" else ""
            ctype = "food" if kind == "food" else "trinket"
            system = consumable_system(desc, rarity, price, ctype, sub, uses=uses or 1, activities=activities,
                                       weight=0.1 if kind == "food" else 0.5)
            system["source"] = source(BOOK)
            system["properties"] = ["mgc"]
            itype = "consumable"
        else:
            system = equipment_system(desc, BOOK, "trinket", weight=1, price=price)
            system["rarity"] = rarity
            system["properties"] = ["mgc"]
            system["activities"] = activities
            if "Requires attunement" in text:
                system["attunement"] = "required"
            if uses:
                system["uses"] = {"max": str(uses), "spent": 0,
                                  "recovery": [{"period": "dawn", "type": "recoverAll"}]}
            itype = "equipment"
        pack.item(name, itype, system, ICON_NAMES.get(name, icons[ico]), folder=folders[shop], key=key,
                  flags={"kind": "homebrew", "shop": shop, "dark": kind == "dark"})


# ------------------------------------------------------------------ #
#  Feats                                                              #
# ------------------------------------------------------------------ #

FEATS = [
    ("Obliviator Training", "", "scroll",
     "You served, or trained, with the Ministry's Obliviator Squad, cleaning up after breaches of the Statute of Secrecy.\n\n"
     "- You gain proficiency in Deception, or expertise if you are already proficient.\n"
     "- You know how muggles think and live. You have advantage on checks to blend in among muggles, explain away strange events, and use muggle money, transport and devices.\n"
     "- When you reduce a creature's memory with a memory charm, you can add a false memory of up to 1 minute that the creature believes completely."),
    ("Curse-Breaker", "", "kit",
     "You worked tombs and vaults for Gringotts, unpicking curses older than the Ministry.\n\n"
     "- You gain proficiency in Investigation and with the Curse-Breaker's Kit.\n"
     "- You have advantage on saving throws against traps and curses laid on objects and places.\n"
     "- When you fail a check to disarm a magical trap, you can choose to set it off on yourself alone, sparing your companions."),
    ("Formal Duelist", "", "wand",
     "You learned dueling the proper way: bow, salute, step, and never turn your back.\n\n"
     "- When a creature you can see casts a spell that targets only you, you can use your reaction to add your proficiency bonus to your AC or to your saving throw against it.\n"
     "- In a formal duel (see the Dueling rules in *Homebrew: Lore & Legends*), you have advantage on initiative and on your first Composure check.\n"
     "- You can't be disarmed while you have your reaction available: spend it instead to keep your wand."),
    ("Wandless Spark", "Prerequisite: 4th level", "spark",
     "Through sheer stubbornness, you can coax small magic out of your bare hands.\n\n"
     "- You can cast cantrips you know without a wand. When you do, their damage dice drop by one size (d10 becomes d8, and so on).\n"
     "- Once per long rest, you can cast one 1st-level spell you know without a wand, at its lowest level, without expending a spell slot."),
    ("Goblin-Friend", "", "coin",
     "You earned a goblin's respect, a rarer prize than any vault. Perhaps your family stood with the goblins in the Rebellion of 1890.\n\n"
     "- You can speak, read and write Gobbledegook.\n"
     "- You have advantage on Charisma checks with goblins, and Gringotts charges you no fees.\n"
     "- You can identify goblin-made items on sight, and you know their owners' laws: such items belong to their maker, not the buyer."),
    ("Veil-Touched", "", "veil",
     "You went too near the Veil, or something came back through it with you.\n\n"
     "- You can see invisible creatures and ghosts within 10 feet of you, and you can hear the dead when they speak quietly.\n"
     "- You have advantage on death saving throws.\n"
     "- Once per long rest, when you would drop to 0 hit points, you drop to 1 instead. Each time you do, gain 1 corruption as the Veil pulls at you."),
    ("Werewolf Hunter", "", "wolf",
     "You hunt the cults that would make every wizard a wolf.\n\n"
     "- You have advantage on Wisdom (Survival) checks to track lycanthropes and on Wisdom (Insight) checks to tell when someone is hiding the curse.\n"
     "- Your spells and weapon attacks count as silver against shapechangers.\n"
     "- You have advantage on saving throws against being frightened by shapechangers, and against contracting lycanthropy."),
    ("Muggle-Born Ingenuity", "", "gear",
     "You grew up with plugs, bicycles and comics, and you're not afraid to use them.\n\n"
     "- You gain proficiency with one set of artisan's tools or with vehicles (land).\n"
     "- When you use a muggle object in a clever way, the Headmaster can give you advantage on that check.\n"
     "- You have advantage on Intelligence checks to understand muggle technology that has been enchanted or cursed."),
]


def build_feats(pack, icons):
    f = pack.folder("Feats", sort=10, color="#3b2a1a")
    for name, req, ico, text in FEATS:
        body = (f"*{req}.*\n\n" if req else "") + text
        pack.item(name, "feat", feat_system(md(body), BOOK, kind="feat", subtype="general", requirements=req.replace("Prerequisite: ", ""), name=name),
                  icons[ico], folder=f, key=f"hb-feat-{name}", flags={"kind": "homebrew"})


# ------------------------------------------------------------------ #
#  Spells                                                             #
# ------------------------------------------------------------------ #

SPELLS = [
    dict(name="Statera", epithet="The Steadying Charm", disc="charm", level=0, ritual=False,
         casting="1 action", range="Touch", duration="1 minute", tags="",
         rules="You touch a willing creature and steady its feet. Once before the spell ends, the target can add 1d4 to one Strength (Athletics) or Dexterity (Acrobatics) check, or to a saving throw against being knocked prone or shoved."),
    dict(name="Silentium Gradus", epithet="The Muffling Charm", disc="charm", level=1, ritual=True,
         casting="1 action", range="Self (30-foot radius)", duration="Concentration, up to 1 hour", tags="",
         rules="Your steps, and those of up to five creatures of your choice within 30 feet of you, make no sound. Each target has advantage on Dexterity (Stealth) checks that rely on moving quietly while it stays within 30 feet of you."),
    dict(name="Claudo Firmus", epithet="The Sealing Charm", disc="charm", level=1, ritual=True,
         casting="1 minute", range="Touch", duration="8 hours", tags="",
         rules="You seal a door, window, gate, chest or other entryway. It can't be opened by mundane means for the duration, and Alohomora must be cast at 2nd level or higher to open it. You and creatures you name when you cast the spell can open it normally. Breaking it takes a DC 20 Strength check."),
    dict(name="Memoria Revelio", epithet="The Memory-Trace Charm", disc="divination", level=2, ritual=True,
         casting="1 action", range="Self (20-foot radius)", duration="Concentration, up to 1 minute", tags="",
         rules="Faint silver mist rises wherever memory magic has been used in the last 7 days within 20 feet of you. You learn how many memory charms were cast, roughly when, and whether any creature in the area has had its memory altered. A creature whose memory was altered must make a Wisdom saving throw against your spell save DC; on a failure, it recovers a fragment of the lost memory."),
    dict(name="Scutum Fraternum", epithet="The Shield-Brother Charm", disc="charm", level=2, ritual=False,
         casting="1 reaction, which you take when a creature you can see within 30 feet is hit by an attack", range="30 feet",
         duration="1 round", tags="Defensive",
         rules="A shimmering shield flicks between the attacker and your friend. The target gains a +5 bonus to AC until the start of your next turn, including against the triggering attack, and you take half of any damage it takes from attacks during that time."),
    dict(name="Catena Fulgur", epithet="The Chain-Spark Hex", disc="curse", level=3, ritual=False,
         casting="1 action", range="60 feet", duration="Instantaneous", tags="",
         rules="A crackling white bolt leaps from your wand to a creature you can see, then jumps to up to two other creatures within 20 feet of the first. Each target must make a Dexterity saving throw. A target takes 4d8 lightning damage on a failed save, or half as much damage on a successful one.\n\n**At Higher Levels.** When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d8 for each slot level above 3rd."),
    dict(name="Nebula Ferox", epithet="The Storm-Cloud Transfiguration", disc="transfiguration", level=3, ritual=False,
         casting="1 action", range="120 feet", duration="Concentration, up to 1 minute", tags="",
         rules="You transfigure the air into a 20-foot-radius sphere of roiling storm cloud centred on a point you can see. The area is heavily obscured. When a creature enters the cloud for the first time on a turn or starts its turn there, it must make a Constitution saving throw. A creature takes 2d6 thunder damage on a failed save, or half as much damage on a successful one, and can't speak above a whisper while inside."),
    dict(name="Velum Mortis", epithet="The Veil-Breath Curse", disc="curse", level=4, ritual=False,
         casting="1 action", range="Self (30-foot cone)", duration="Instantaneous", tags="Dark",
         rules="You open a crack onto whatever lies behind the Veil and let it breathe out. Each creature in a 30-foot cone must make a Constitution saving throw. A creature takes 5d8 necrotic damage on a failed save, or half as much damage on a successful one. A creature that fails can't regain hit points until the start of your next turn.\n\n**At Higher Levels.** When you cast this spell using a spell slot of 5th level or higher, the damage increases by 1d8 for each slot level above 4th."),
    dict(name="Cor Lupi", epithet="The Wolfsbane Ward", disc="healing", level=2, ritual=False,
         casting="1 action", range="Touch", duration="8 hours", tags="",
         rules="You trace a sprig of wolfsbane's shape over a willing creature's heart. For the duration, it has advantage on saving throws against lycanthropy and against being frightened by shapechangers, and a creature infected with lycanthropy keeps its own mind through one transformation. When the spell ends, the target regains 2d8 hit points."),
]


def build_spells(pack):
    f = pack.folder("Homebrew Spells", sort=20, color="#4a3a6a")
    for s in SPELLS:
        make_spell(pack, s, f, book=BOOK, extra_flags={"homebrew": True})


# ------------------------------------------------------------------ #
#  Foes (npc actors)                                                  #
# ------------------------------------------------------------------ #

def _attack(owner, name, img, bonus_text, dmg, ability="dex", kind="melee", reach=5, rng=None, cls="weapon", wtype="simpleM"):
    _id = make_id(owner, "weapon", name)
    act = make_id(owner, "attack", name)
    n, d, b, t = dmg
    return {"_id": _id, "name": name, "type": "weapon", "img": img,
            "system": {"description": {"value": f"<p>{bonus_text}</p>", "chat": ""}, "source": source(BOOK),
                       "type": {"value": "natural" if cls == "natural" else wtype, "baseItem": ""}, "equipped": True, "proficient": 1,
                       "range": {"value": rng[0] if rng else None, "long": rng[1] if rng else None, "reach": reach if kind == "melee" else None, "units": "ft"},
                       "damage": {"base": {"number": n, "denomination": d, "bonus": b, "types": [t], "custom": {"enabled": False}, "scaling": {"number": 1}}},
                       "properties": ["fin"] if ability == "dex" and kind == "melee" else [], "identifier": slug(name),
                       "activities": {act: {"_id": act, "type": "attack", "activation": {"type": "action", "value": 1},
                                            "attack": {"ability": ability, "bonus": "", "flat": False,
                                                       "type": {"value": kind, "classification": "spell" if cls == "spell" else "weapon"}},
                                            "damage": {"includeBase": True, "parts": []}, "name": "", "sort": 0}}},
            "effects": [], "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


FOES = [
    dict(name="Witch-Finder Inquisitor", era="Witch Hunt (1692)", img="inquisitor", cr=2, ac=15, ac_calc="flat", hp=45, formula="7d8+14",
         abil=(14, 12, 14, 11, 14, 13), type="humanoid", sub="human", align="lawful neutral", walk=30, skills=["ins", "prc", "itm"],
         saves=["wis"],
         feats=[("Cold Iron Charm", "The Inquisitor carries cold iron and a scrap of a witch's confession. It has advantage on saving throws against spells, and a creature that fails a saving throw against one of its attacks can't cast spells with a range greater than touch until the end of its next turn."),
                ("Witch-Sight", "The Inquisitor knows if a creature within 30 feet has cast a spell in the last minute."),
                ("Multiattack", "The Inquisitor makes two Witch-Finder's Blade attacks, or one Flintlock attack.")],
         attacks=[("Witch-Finder's Blade", "sword", "Melee Weapon Attack: +4 to hit, reach 5 ft. Hit: 1d8 + 2 slashing damage. Its cold iron edge bites deeper into spellcasters (an extra 1d6 against a creature concentrating on a spell).", (1, 8, "@mod", "slashing"), "str", "melee", None),
                  ("Flintlock", "pistol", "Ranged Weapon Attack: +3 to hit, range 30/90 ft. Hit: 1d10 + 1 piercing damage. Takes an action to reload.", (1, 10, "@mod", "piercing"), "dex", "ranged", (30, 90))],
         bio="Muggle witch-hunters of the late 1600s, sometimes guided by a squib or a turncoat wizard. A few of their orders survived the Statute of Secrecy in secret, keeping lists of families and waiting."),
    dict(name="Acolyte of the Grand Father", era="Any era", img="cultist", cr=1, ac=12, ac_calc="flat", hp=27, formula="6d8",
         abil=(10, 14, 10, 12, 10, 15), type="humanoid", sub="wizard", align="lawful evil", walk=30, skills=["dec", "rel"],
         saves=[],
         feats=[("Pureblood Pride", "The acolyte has advantage on saving throws against being charmed or frightened while another acolyte is within 30 feet."),
                ("Spellcasting", "The acolyte casts with a wand (spell save DC 12, +4 to hit). At will: Flipendo, Lumos. 2/day each: Expelliarmus, Petrificus Totalus. 1/day: Silentium Gradus.")],
         attacks=[("Stinging Hex", "hex", "Ranged Spell Attack: +4 to hit, range 60 ft. Hit: 2d6 psychic damage.", (2, 6, "", "psychic"), "cha", "ranged", (60, None), "spell")],
         bio="A dining-club of old families that calls itself a gentleman's society. Members address their leader only as \"the Grand Father\" and are sworn to bring the old order back, starting with the Ministry's seating plan."),
    dict(name="Packblood Zealot", era="Post-Battle and Modern", img="wolf", cr=3, ac=13, ac_calc="flat", hp=58, formula="9d8+18",
         abil=(16, 14, 15, 10, 12, 11), type="humanoid", sub="wizard, shapechanger", align="chaotic evil", walk=30, skills=["prc", "sur", "itm"],
         saves=["con"],
         feats=[("Pack Tactics", "The zealot has advantage on an attack roll against a creature if at least one of its allies is within 5 feet of the creature and the ally isn't incapacitated."),
                ("Moon-Mad", "On the three nights around the full moon, the zealot transforms. It loses its spellcasting, its speed becomes 40 feet, and its bite can pass on lycanthropy (DC 12 Constitution save)."),
                ("Multiattack", "The zealot makes two Claw attacks, or one Claw attack and casts a cantrip.")],
         attacks=[("Claw", "claw", "Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 1d8 + 3 slashing damage.", (1, 8, "@mod", "slashing"), "str", "melee", None, "natural"),
                  ("Bite", "bite", "Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 1d6 + 3 piercing damage. While transformed only.", (1, 6, "@mod", "piercing"), "str", "melee", None, "natural")],
         bio="Members of a werewolf-supremacist cult that believes the bite is a gift. They recruit the bitten and the bitter, and they choose their victims carefully."),
    dict(name="Gringotts Enforcer", era="Goblin Rebellion (1890) to Modern", img="goblin", cr=2, ac=16, ac_calc="flat", hp=33, formula="6d6+12",
         abil=(12, 16, 14, 14, 12, 10), type="humanoid", sub="goblin", align="lawful neutral", walk=30, skills=["ins", "inv", "ste"],
         saves=["dex"],
         feats=[("Goblin Magic", "The enforcer can cast Alohomora, Claudo Firmus and Disillusionment without a wand, once each per day. Its spells can't be ended by wizard counter-charms of 3rd level or lower."),
                ("Goblin-Wrought Mail", "The enforcer's armour absorbs magic. It has resistance to force and lightning damage."),
                ("Nimble Escape", "The enforcer can take the Disengage or Hide action as a bonus action.")],
         attacks=[("Goblin Sword", "goblin-sword", "Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 1d8 + 3 slashing damage. The blade is goblin-made and grows stronger from what it cuts.", (1, 8, "@mod", "slashing"), "dex", "melee", None)],
         bio="Sent to collect debts, recover goblin-made items from wizards who \"bought\" them, or protect the bank's growing interests above and below ground."),
    dict(name="Rogue Obliviator", era="Any era", img="obliviator", cr=4, ac=13, ac_calc="flat", hp=52, formula="8d8+16",
         abil=(10, 14, 14, 13, 16, 15), type="humanoid", sub="wizard", align="neutral evil", walk=30, skills=["dec", "ins", "prs"],
         saves=["wis", "cha"],
         feats=[("Clean-Up", "As an action, the obliviator targets a creature within 30 feet: it must succeed on a DC 14 Wisdom saving throw or forget the last 10 minutes. A creature that succeeds is immune for 24 hours. Recharge 5-6."),
                ("Spellcasting", "The obliviator casts with a wand (spell save DC 14, +6 to hit). At will: Lumos, Confundo. 3/day each: Expelliarmus, Stupefy, Memoria Revelio. 1/day: Imperio (as Dark, Unforgivable).")],
         attacks=[("Stunning Charm", "stun", "Ranged Spell Attack: +6 to hit, range 60 ft. Hit: 2d8 force damage, and the target can't take reactions until the start of its next turn.", (2, 8, "", "force"), "wis", "ranged", (60, None), "spell")],
         bio="A Ministry memory-charmer who has started removing more than the Statute requires: witnesses, rivals, and inconvenient truths."),
    dict(name="Veil-Wraith", era="Post-Battle and Modern", img="wraith", cr=5, ac=13, ac_calc="flat", hp=67, formula="9d8+27",
         abil=(6, 16, 16, 12, 14, 15), type="undead", sub="", align="neutral evil", walk=0, fly=40, skills=["ste"],
         saves=["wis"], resist=["cold", "lightning", "fire", "bludgeoning", "piercing", "slashing"], immune=["necrotic", "poison"],
         feats=[("Incorporeal Movement", "The wraith can move through creatures and objects as if they were difficult terrain. It takes 1d10 force damage if it ends its turn inside an object."),
                ("Not Quite Dead", "Spells that affect ghosts affect the wraith. A creature killed by it rises after 1 hour as a Veil-wraith under the Headmaster's control, unless its body is laid to rest."),
                ("Echo of the Arch", "The wraith whispers the names of the dead. A creature that starts its turn within 10 feet of it must succeed on a DC 13 Wisdom saving throw or be frightened until the start of its next turn.")],
         attacks=[("Grave Touch", "touch", "Melee Spell Attack: +6 to hit, reach 5 ft. Hit: 3d8 necrotic damage, and the target's hit point maximum is reduced by the same amount until it finishes a long rest.", (3, 8, "", "necrotic"), "dex", "melee", None, "spell")],
         bio="Something that came back through the Veil, wearing the memory of who it used to be. Veil-wraiths seek the living who knew them in life, and they don't understand why those people scream."),
]


def build_foes(icons):
    docs = []
    fid = make_id(FOE_PACK, "folder", "Foes")
    docs.append({"_id": fid, "_key": f"!folders!{fid}", "name": "Foes from the Lore", "type": "Actor", "folder": None, "sorting": "a",
                 "sort": 0, "color": "#4a1f1f", "description": "", "flags": {}, "_stats": stats()})
    for p in FOES:
        _id = make_id(FOE_PACK, p["name"])
        abil = dict(zip(["str", "dex", "con", "int", "wis", "cha"], p["abil"]))
        items = [_feature(_id, n, t) for n, t in p["feats"]]
        for a in p["attacks"]:
            name, ico, text, dmg, ab, kind, rng = a[:7]
            cls = a[7] if len(a) > 7 else "weapon"
            items.append(_attack(_id, name, icons[ico], text, dmg, ability=ab, kind=kind, rng=rng, cls=cls))
        for it in items:
            it["_key"] = f"!actors.items!{_id}.{it['_id']}"
        move = {k: None for k in ("burrow", "climb", "fly", "swim", "walk")}
        move["walk"] = p.get("walk") or 0
        if p.get("fly"):
            move["fly"] = p["fly"]
        bio = (f"<p><em>Era: {html.escape(p['era'])}.</em></p><p>{html.escape(p['bio'])}</p>"
               "<p>See <em>Homebrew: Lore & Legends</em> for adventure hooks.</p>")
        skills = {}
        for k in p["skills"]:
            ab = {"ins": "wis", "prc": "wis", "sur": "wis", "itm": "cha", "dec": "cha", "prs": "cha", "rel": "int", "inv": "int", "ste": "dex"}[k]
            skills[k] = {"value": 1, "ability": ab}
        system = {
            "abilities": {k: {"value": v, "proficient": 1 if k in p["saves"] else 0} for k, v in abil.items()},
            "attributes": {"ac": {"flat": p["ac"], "calc": "flat"},
                           "hp": {"value": p["hp"], "max": p["hp"], "formula": p["formula"]},
                           "movement": {**move, "units": "ft", "hover": bool(p.get("fly"))},
                           "senses": {"darkvision": 60 if p["type"] == "undead" or p.get("sub") == "goblin" else None, "units": "ft"}},
            "details": {"type": {"value": p["type"], "subtype": p["sub"], "swarm": "", "custom": ""}, "cr": p["cr"], "alignment": p["align"],
                        "biography": {"value": bio, "public": ""}, "source": source(BOOK)},
            "traits": {"size": "sm" if p.get("sub") == "goblin" else "med",
                       "dr": {"value": p.get("resist", [])}, "di": {"value": p.get("immune", [])}},
            "skills": skills,
        }
        docs.append({"_id": _id, "_key": f"!actors!{_id}", "name": p["name"], "type": "npc", "img": icons[p["img"]],
                     "system": system, "items": items, "effects": [], "folder": fid, "sort": 0, "ownership": {"default": 0},
                     "prototypeToken": {"name": p["name"], "actorLink": False, "disposition": -1, "texture": {"src": icons[p["img"]]}},
                     "flags": {MODULE: {"homebrew": True}}, "_stats": stats()})
    return docs


# ------------------------------------------------------------------ #
#  Journal                                                            #
# ------------------------------------------------------------------ #

def _link(pack_name, doc_type, _id, name):
    return f"@UUID[Compendium.{MODULE}.{pack_name}.{doc_type}.{_id}]{{{name}}}"


def build_journal(items_pack, foe_docs):
    by_name = {d["name"]: d["_id"] for d in items_pack.docs if not d["_key"].startswith("!folders")}
    foe_ids = {d["name"]: d["_id"] for d in foe_docs if d["_key"].startswith("!actors")}
    item = lambda n: _link(items_pack.name, "Item", by_name[n], n)
    foe = lambda n: _link(FOE_PACK, "Actor", foe_ids[n], n)

    shops = []
    for key, (label, _) in SHOPS.items():
        rows = "".join(f"<tr><td>{item(n)}</td><td>{r.title()}</td><td>{f'{p} gp' if p else ('10% fee' if s == 'gringotts' else 'Not for sale')}</td></tr>"
                       for n, s, _, r, p, *_ in WARES if s == key)
        shops.append(f"<h2>{html.escape(label)}</h2><table><thead><tr><th>Item</th><th>Rarity</th><th>Price</th></tr></thead><tbody>{rows}</tbody></table>")
    shopping = ("<p>New wares for the shops of Hogsmeade and Diagon Alley, and a few things Borgin keeps in the back room. "
                "Prices are in gold pieces; a Galleon is worth about 5 gp at the Headmaster's table. Knockturn Alley prices are "
                "whatever Borgin thinks you can pay, and Morgana's Hairpin and the Shard of the Veil aren't for sale at all: they have to be found.</p>" + "".join(shops))

    secrecy = md(
        "The International Statute of Secrecy has hidden the wizarding world since 1692. This optional rule turns it into a pressure the whole party feels.\n\n"
        "### Breach Points\n\n"
        "The party shares a **Breach** track from 0 to 10. Add points when muggles see magic:\n\n"
        "| Event | Breach |\n|---|---|\n"
        "| A muggle glimpses something odd but explainable | +1 |\n"
        "| A spell is clearly seen by a few muggles | +2 |\n"
        "| A crowd, photograph or recording captures magic | +3 |\n"
        "| A muggle is hurt by magic, or a creature runs loose | +4 |\n\n"
        "Remove 1 Breach for each witness the party talks round, obliviates or misdirects (a DC 13 check, or a memory charm). "
        "The track drops by 2 every week the party keeps its head down.\n\n"
        "### What Breach Brings\n\n"
        "- **3+:** The *Daily Prophet* runs a small item. Muggle-world NPCs are suspicious (disadvantage on Charisma checks with them).\n"
        f"- **6+:** An Obliviator team arrives within a day and asks pointed questions. A {foe('Rogue Obliviator')} may decide the party are the problem.\n"
        "- **8+:** A formal Ministry hearing. Wands can be confiscated until it's over.\n"
        f"- **10:** Something worse notices: a surviving order of {foe('Witch-Finder Inquisitor')}s, or a muggle government department. Reset to 6 and start a new arc.\n\n"
        "Characters with the *Obliviator Training* feat remove 2 Breach instead of 1 with each successful clean-up.")

    dueling = md(
        "The book's dueling chapter is still to come. Until it arrives, here's a homebrew way to run a formal duel as its own little game, "
        "separate from a fight to the death.\n\n"
        "### The Bow\n\n"
        "Duelists stand 30 feet apart, bow and raise their wands. A duelist who attacks before the bow, or who strikes a bowing opponent, "
        "loses the duel and their standing: everyone watching will remember.\n\n"
        "### Composure\n\n"
        "Each duelist has **Composure** equal to 3 + their spellcasting ability modifier. Damage from spells is still dealt, but in a formal duel "
        "a duelist reduced to half their hit points or fewer loses 1 Composure at the start of each of their turns.\n\n"
        "- When a duelist is hit by a spell attack or fails a saving throw against a spell, they lose 1 Composure.\n"
        "- When a duelist makes their opponent waste a spell (a miss, a successful save, or a successful Protego), they regain 1 Composure.\n"
        "- At 0 Composure, the duelist is disarmed or stunned (their choice) and loses the duel.\n\n"
        "### Duel Actions\n\n"
        "- **Feint (bonus action).** Make a Charisma (Deception) check contested by your opponent's Wisdom (Insight). On a success, your next spell attack this turn has advantage.\n"
        "- **Read the Wand (reaction).** When your opponent casts a spell, make an Intelligence (Arcana) check against 10 + the spell's level. On a success, you know the spell before it lands and gain +2 to AC or the saving throw against it.\n"
        "- **Yield.** You can yield at any time, ending the duel. Yielding with Composure left keeps your honour; being beaten does not.\n\n"
        f"*Duelists with the* Formal Duelist *feat have advantage on initiative and on their first Read the Wand check. A* {item('Quick-Draw Wand Holster')} *is the duelist's favourite accessory.*")

    eras = md(
        "Each era from the timeline comes with a hook and the homebrew that fits it best.\n\n"
        "| Era | Hook | Use |\n|---|---|---|\n"
        "| Golden Age of Greece | A philosopher's apprentice brings a living statue to the marketplace; it remembers the gods were wizards. | Nebula Ferox, Annotated Textbook |\n"
        f"| Founding of Hogwarts (c. 993) | The four founders hire the party to clear the castle grounds of something older than the castle. | Claudo Firmus, Cor Lupi |\n"
        "| Triwizard Tournament (c. 1294) | The first tournament's third task went wrong, and the maze is still out there. | Formal Duelist, the Dueling rules |\n"
        f"| Founding of Ilvermorny (1634) | Gormlaith's agents hunt a girl and her two adopted sons across the colonies. | {foe('Acolyte of the Grand Father')} (as a Slytherin-blood cult) |\n"
        f"| The Witch Hunt (1692) | Salem burns, the Statute is being signed, and every spell risks the gallows. | {foe('Witch-Finder Inquisitor')}, Statute of Secrecy |\n"
        f"| Goblin Rebellion (1890) | Ranrok's rebels want their silver back, and some of them have a point. | {foe('Gringotts Enforcer')}, Goblin-Friend, {item('Goblin-Wrought Lockbox')} |\n"
        "| Grindelwald's War (1918-37) | A Ministry ball, an assassin with a Portkey, and a muggle war on the horizon. | Muggle-Born Ingenuity, Silentium Gradus |\n"
        f"| Before the Death Eaters | A charming young prefect is building a dining club. Somebody should check its guest list. | {foe('Acolyte of the Grand Father')} |\n"
        f"| After the Marauders | Four friends left maps and secrets behind them. A werewolf cult wants the maps. | {foe('Packblood Zealot')}, Werewolf Hunter |\n"
        f"| After the Battle | The Department of Mysteries was wrecked, and the Veil was left unguarded for a night. | {foe('Veil-Wraith')}, Veil-Touched, {item('Shard of the Veil')} |\n"
        f"| Modern Day | Phones film everything, and the Statute is creaking. | Statute of Secrecy, {foe('Rogue Obliviator')}, Echo Ink |\n")

    villains = md(
        "Hooks for the villain ideas in *Wizarding Adventures*, with stat blocks from this homebrew.\n\n"
        f"- **The Grand Father's Club.** An old-blood society meets at a manor near Hogsmeade. Every member has a vote in the Wizengamot or a relative who does. Start the party as waiters at one of its dinners. *Foes:* {foe('Acolyte of the Grand Father')}.\n"
        f"- **The Packblood Cult.** A werewolf-supremacist cult is biting students during the summer holidays. One of the party's friends comes back in September a little too hungry. *Foes:* {foe('Packblood Zealot')}. *Rewards:* Cor Lupi, Werewolf Hunter.\n"
        f"- **Morgana's Ghost.** A hairpin turns up in a Hogsmeade jumble sale. Whoever wears it starts sleepwalking to the Forbidden Forest. *Item:* {item('Morgana' + chr(39) + 's Hairpin')}.\n"
        f"- **The Inquisitors.** A muggle order that survived 1692 has learned to spot the Leaky Cauldron. Its leader is a squib with a grudge. *Foes:* {foe('Witch-Finder Inquisitor')}.\n"
        f"- **Gringotts Incorporated.** The bank is quietly buying Diagon Alley shop by shop, and the leases have goblin fine print. *Foes:* {foe('Gringotts Enforcer')}. *Rewards:* Goblin-Friend, {item('Gringotts Letter of Credit')}.\n"
        f"- **The Memory Thief.** A respected Ministry charmer is editing the past, one witness at a time. The party's own memories have gaps. *Foes:* {foe('Rogue Obliviator')}. *Tools:* Memoria Revelio, {item('Echo Ink')}, {item('Tattle-Tale Teacup')}.\n"
        f"- **Through the Veil.** Someone who died twenty years ago walks into the Three Broomsticks and orders their usual. More follow. *Foes:* {foe('Veil-Wraith')}. *Items:* {item('Shard of the Veil')}, {item('Mirror of Last Words')}.\n"
        "- **The Fading.** Magic is getting weaker everywhere at once. Is it a curse, a paradox, or something the goblins did? Use Wandless Spark as the party's last resort.\n\n"
        "*Running them:* give each villain something they want that the party can sympathise with, a place where they're strong, and a person they protect.")

    hogsmeade = md(
        "Small scenes for each Hogsmeade stop, so a weekend visit can turn into an adventure.\n\n"
        f"- **Honeydukes.** A new line of sweets is in, and one batch is wrong: everyone who ate a {item('Courage Caramels')} last Saturday is picking fights. The cellar trapdoor has been opened from below.\n"
        f"- **Zonko's.** A {item('Pocket Thunderstorm')} goes off in the shop. In the chaos, someone steals the till and a box of {item('Echoing Footsteps')}.\n"
        "- **The Three Broomsticks.** A traveller is paying in very old Galleons. They're stamped with a goblin rebel's mark.\n"
        "- **The Hog's Head.** A hooded figure is hiring 'students who can keep their mouths shut' for a job in the Shrieking Shack.\n"
        f"- **Dervish and Banges.** Every {item('Tattle-Tale Teacup')} in the window started rattling at once when a Ministry official walked past.\n"
        "- **Scrivenshaft's.** A box of old exam papers, with the answers, has been 'lost'. The shopkeeper suspects a prefect.\n"
        "- **Tomes and Scrolls.** A secondhand textbook keeps finding its way back into the party's bags. Its notes are getting more urgent.\n"
        "- **Hogsmeade Station.** A trunk was left on the platform after the train left. It's breathing.\n"
        "- **Gladrags, Puddifoot's, the Post Office.** Rumours, romance and owls: a misdelivered letter warns someone named in it to 'leave before the full moon'.")

    pages = [("About this Homebrew", md(
        "Original homebrew for **Wands & Wizards**, built on the lore chapters of the Headmaster's Guide: the shops of Hogsmeade and "
        "Diagon Alley, Knockturn Alley's back rooms, the timeline of eras, and the villain ideas in *Wizarding Adventures*.\n\n"
        "- **Homebrew (W&W) items:** shop wares, dark artifacts, feats and spells, foldered by shop.\n"
        "- **Homebrew Foes (W&W):** six stat blocks for the villains.\n"
        "- **This journal:** shopping lists, optional Statute of Secrecy and Dueling rules, era hooks and villain hooks.\n\n"
        "Everything here is optional. Use what fits your table and change the numbers freely: none of it is from the official book.")),
        ("Shopping Lists", shopping), ("Statute of Secrecy", secrecy), ("Dueling", dueling),
        ("Hogsmeade Weekend", hogsmeade), ("Eras and Hooks", eras), ("Villains", villains)]
    jid = make_id("wnw-homebrew-guide", "Lore & Legends")
    page_docs = []
    for i, (name, content) in enumerate(pages):
        pid = make_id("wnw-homebrew-guide", "page", name)
        page_docs.append({"_id": pid, "_key": f"!journal.pages!{jid}.{pid}", "name": name, "type": "text",
                          "title": {"show": True, "level": 1}, "text": {"format": 1, "content": content},
                          "sort": (i + 1) * 100000, "ownership": {"default": -1}, "flags": {}, "_stats": stats()})
    return [{"_id": jid, "_key": f"!journal!{jid}", "name": "Homebrew: Lore & Legends", "pages": page_docs,
             "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}]


def build(icons=None):
    icons = icons or ICON_KEYS
    items = Pack("wnw-homebrew")
    build_wares(items, icons)
    build_feats(items, icons)
    build_spells(items)
    foes = build_foes(icons)
    journal = build_journal(items, foes)
    return [items, RawPack(FOE_PACK, foes), RawPack("wnw-homebrew-guide", journal)]


ICON_KEYS = {
    "candy": "icons/consumables/food/candy-taffy-yellow.webp",
    "storm": "icons/magic/lightning/bolt-strike-cloud-gray.webp",
    "smoke": "icons/commodities/tech/smoke-bomb-yellow.webp",
    "boots": "icons/equipment/feet/shoes-leather-simple-brown.webp",
    "wand-trick": "icons/weapons/wands/wand-crook-yellow.webp",
    "quill": "icons/tools/scribal/ink-quill-red.webp",
    "teacup": "icons/containers/kitchenware/goblet-clay-grey.webp",
    "bell": "icons/tools/instruments/bell-silver.webp",
    "compass": "icons/tools/navigation/compass-worn-copper.webp",
    "spyglass": "icons/tools/navigation/spyglass-telescope-brass.webp",
    "ink": "icons/tools/scribal/ink-quill-pink.webp",
    "parchment": "icons/sundries/documents/parchment-plain-tan.webp",
    "book": "icons/sundries/books/book-backed-wood-tan.webp",
    "polish": "icons/consumables/food/preserves-jam-jelly-jar-brown-red.webp",
    "holster": "icons/equipment/wrist/bracer-armored-steel-worn.webp",
    "trunk": "icons/containers/chest/chest-elm-steel-brown.webp",
    "letter": "icons/sundries/documents/envelope-sealed-red-tan.webp",
    "chest": "icons/containers/chest/chest-reinforced-steel-green.webp",
    "kit": "icons/tools/hand/lockpicks-steel-grey.webp",
    "locket": "icons/equipment/neck/amulet-carved-stone-eye.webp",
    "gloves": "icons/equipment/hand/glove-cuffed-leather-grey.webp",
    "mirror": "icons/sundries/survival/mirror-plain.webp",
    "hairpin": "icons/commodities/metal/pin-cottar-steel.webp",
    "shard": "icons/weapons/wands/wand-carved-stone-shard.webp",
    "scroll": "icons/sundries/scrolls/scroll-bound-black-brown.webp",
    "wand": "icons/skills/ranged/wand-attack-beam-blue.webp",
    "spark": "icons/magic/light/hand-sparks-glow-yellow.webp",
    "coin": "icons/commodities/currency/coin-embossed-crown-gold.webp",
    "veil": "icons/creatures/magical/spirit-undead-ghost-purple.webp",
    "wolf": "icons/creatures/abilities/wolf-howl-moon-white.webp",
    "gear": "icons/commodities/tech/cog-brass.webp",
    "inquisitor": "icons/equipment/head/hat-cocked-purple.webp",
    "cultist": "icons/equipment/back/cloak-hooded-red.webp",
    "goblin": "icons/commodities/currency/coins-plain-pouch-gold.webp",
    "obliviator": "icons/magic/control/hypnosis-mesmerism-swirl.webp",
    "wraith": "icons/creatures/magical/spirit-undead-ghost-blue.webp",
    "sword": "icons/commodities/metal/fragments-sword-steel.webp",
    "pistol": "icons/weapons/guns/gun-pistol-flintlock-metal.webp",
    "hex": "icons/magic/light/hand-sparks-smoke-green.webp",
    "claw": "icons/commodities/biological/hand-clawed-grey.webp",
    "bite": "icons/creatures/abilities/fangs-teeth-bite.webp",
    "goblin-sword": "icons/commodities/currency/coin-embossed-sword-copper.webp",
    "stun": "icons/magic/control/hypnosis-mesmerism-eye.webp",
    "touch": "icons/magic/death/hand-undead-skeleton-fire-green.webp",
}
# Per-item variety for the sweets.
ICON_NAMES = {
    "Featherfloss": "icons/consumables/food/candy-pattie-pink-white.webp",
    "Thunderclap Toffee": "icons/consumables/food/candy-bar.webp",
    "Courage Caramels": "icons/consumables/food/candy-taffy-yellow.webp",
    "Peppermint Fog Drops": "icons/consumables/food/candy-taffy-blue-white.webp",
    "Starlight Truffle": "icons/consumables/food/candy-lollipop.webp",
    "Bertie's Honest Humbug": "icons/consumables/food/candy-taffy-blue-white.webp",
}
