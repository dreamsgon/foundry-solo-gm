"""NPC stat blocks for The Seven Years campaign: students and staff, the Ministry, dark wizards,
creatures, and the campaign's own villains. Attack bonuses, damage averages and save DCs in the
text are computed from the numbers, so they always agree with what Foundry rolls."""
import html
from lib import make_id, stats, source, slug, MODULE

BOOK = "W&W Homebrew: The Seven Years"
PACK = "wnw-campaign-npcs"
I = "icons/"

FOLDERS = {
    "school": ("Students & Staff", "#1f4e79"),
    "ministry": ("The Ministry", "#4a4a4a"),
    "dark": ("Dark Wizards", "#2c1e2f"),
    "creature": ("Creatures", "#3f5a2a"),
    "villain": ("Villains of the Seven Years", "#6b1f1f"),
}

CR_XP = {0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000,
         10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000}
ABIL = ["str", "dex", "con", "int", "wis", "cha"]
SKILL_ABIL = {"acr": "dex", "ani": "wis", "arc": "int", "ath": "str", "dec": "cha", "his": "int", "ins": "wis", "itm": "cha",
              "inv": "int", "med": "wis", "nat": "int", "prc": "wis", "prf": "cha", "per": "cha", "rel": "int", "slt": "dex",
              "ste": "dex", "sur": "wis"}
SIZE = {"tiny": "tiny", "small": "sm", "medium": "med", "large": "lg", "huge": "huge", "gargantuan": "grg"}


def prof(cr):
    return 2 if cr < 5 else 3 if cr < 9 else 4 if cr < 13 else 5 if cr < 17 else 6


def mod(score):
    return (score - 10) // 2


def avg(n, d, bonus=0):
    return n * (d + 1) // 2 + bonus


def sign(v):
    return f"+{v}" if v >= 0 else str(v)


# Each NPC: dict with
#   name, folder, cr, size, type, sub, align, ac, (ac_note), hd=(n, die), abil=(6 scores), speed={walk..},
#   saves=[...], skills=[...], (expert=[...]), senses dict, langs, resist/immune/vuln/cimm lists,
#   cast = casting ability (for {DC}/{ATK} in text), traits=[(name, text)],
#   attacks=[(name, icon, kind, cls, ability, n, d, dtype, extra, reach_or_range)],
#   actions/bonus/reactions/legendary=[(name, text)], legact=int, img, bio
NPCS = [
    # ------------------------------------------------------------ Students & Staff
    dict(name="Hogwarts First-Year", folder="school", cr=0, size="small", type="humanoid", sub="wizard", align="any alignment",
         ac=10, hd=(2, 6), abil=(8, 10, 10, 11, 10, 10), speed={"walk": 30}, cast="int", skills=[], langs="English",
         img="equipment/head/hat-belted-simple.webp",
         traits=[("Eager Beginner", "The first-year knows Lumos and Wingardium Leviosa, and gets them right about half the time.")],
         attacks=[("Fumbled Jinx", "magic/light/hand-sparks-glow-yellow.webp", "ranged", "spell", "int", 1, 4, "force", "", (30, None))],
         bio="Eleven years old, wide-eyed and in robes a size too big. Use it for the party's classmates in Year One, or for younger students the party has to protect later."),
    dict(name="Hogwarts Student", folder="school", cr=0.25, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=11, hd=(4, 8), abil=(10, 12, 10, 12, 10, 11), speed={"walk": 30}, cast="int", skills=["arc"], langs="English",
         img="equipment/head/hat-belted-grey.webp",
         traits=[("Spellcasting", "The student casts with a wand (spell save DC {DC}, {ATK} to hit with spell attacks). At will: Lumos, Wingardium Leviosa. 1/day each: Expelliarmus, Flipendo.")],
         attacks=[("Jinx", "magic/light/hand-sparks-smoke-teal.webp", "ranged", "spell", "int", 1, 8, "force", "", (60, None))],
         bio="A second- to fourth-year from any house. Change their house, name and favourite jinx freely."),
    dict(name="Prefect", folder="school", cr=1, size="medium", type="humanoid", sub="wizard", align="any lawful alignment",
         ac=12, hd=(6, 8), abil=(10, 12, 12, 14, 12, 13), speed={"walk": 30}, cast="int", skills=["arc", "itm", "prc"], langs="English",
         img="equipment/neck/amulet-carved-stone-eye.webp",
         traits=[("Badge of Office", "The prefect can take house points and hand out detentions. Students of its house have disadvantage on Charisma checks to talk their way past it."),
                 ("Spellcasting", "The prefect casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Lumos, Accio, Finite. 2/day each: Expelliarmus, Petrificus Totalus (Wisdom save or paralysed for 1 minute, save again each turn).")],
         attacks=[("Stunning Spell", "magic/lightning/bolt-blue.webp", "ranged", "spell", "int", 2, 6, "force", "On a hit, the target can't take reactions until the start of its next turn.", (60, None))],
         reactions=[("Protego", "When the prefect is hit by an attack it can see, it adds 2 to its AC against that attack.")],
         bio="Fifth- to seventh-years trusted with a badge, a password book and far too much power over first-years."),
    dict(name="Quidditch Beater", folder="school", cr=1, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=13, hd=(6, 8), abil=(15, 14, 14, 9, 11, 10), speed={"walk": 30}, cast="wis", skills=["ath", "acr"], langs="English",
         img="weapons/clubs/bat.webp",
         traits=[("Broom Rider", "While mounted on a broomstick, the beater has a flying speed of 60 feet and doesn't provoke opportunity attacks when it flies out of reach.")],
         attacks=[("Beater's Bat", "weapons/clubs/bat.webp", "melee", "weapon", "str", 1, 6, "bludgeoning", "", 5),
                  ("Bludger Drive", "skills/melee/strike-club-red.webp", "ranged", "weapon", "str", 2, 6, "bludgeoning", "Only when a Bludger is within 5 feet. The target must succeed on a DC 12 Strength save or be knocked prone (or off its broom).", (30, 90))],
         actions=[("Multiattack", "The beater makes two Beater's Bat attacks.")],
         bio="House team muscle. Useful as a bully in early years and a brave ally in the late ones."),
    dict(name="Seventh-Year Duelist", folder="school", cr=3, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=13, hd=(10, 8), abil=(10, 14, 12, 16, 12, 14), speed={"walk": 30}, cast="int", saves=["dex", "int"], skills=["arc", "ins", "per"],
         langs="English", img="skills/ranged/wand-attack-beam-blue.webp",
         traits=[("Duelist's Footwork", "The duelist has advantage on initiative rolls and on saving throws against being disarmed."),
                 ("Spellcasting", "The duelist casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Protego, Accio. 2/day each: Incarcerous (Dexterity save or restrained), Confundo (Wisdom save or confused for 1 round).")],
         attacks=[("Hex", "magic/light/hand-sparks-smoke-green.webp", "ranged", "spell", "int", 2, 8, "force", "", (60, None))],
         actions=[("Multiattack", "The duelist casts Hex twice, or casts Hex once and Expelliarmus once."),
                  ("Expelliarmus", "One creature within 60 feet holding a wand must succeed on a DC {DC} Strength saving throw or drop it 10 feet away.")],
         reactions=[("Shield Charm", "When the duelist is hit by an attack it can see, it adds 3 to its AC against that attack.")],
         bio="An N.E.W.T. student good enough to scare the party in Year Two and to stand beside them in Year Seven."),
    dict(name="House Ghost", folder="school", cr=1, size="medium", type="undead", sub="", align="any alignment",
         ac=11, hd=(5, 8), abil=(7, 13, 10, 12, 11, 14), speed={"walk": 0, "fly": 40, "hover": True}, cast="cha", skills=["his", "ste"],
         senses={"darkvision": 60}, langs="English and any languages it knew in life",
         resist=["acid", "fire", "lightning", "thunder", "bludgeoning", "piercing", "slashing"], immune=["cold", "necrotic", "poison"],
         cimm=["charmed", "exhaustion", "grappled", "paralyzed", "petrified", "poisoned", "prone", "restrained"],
         img="creatures/magical/spirit-undead-ghost-tan-teal.webp",
         traits=[("Incorporeal Movement", "The ghost can move through creatures and objects as if they were difficult terrain."),
                 ("Centuries of Gossip", "The ghost knows the castle's history and most of its secrets. A creature that wins its trust (DC 13 Charisma check, and something it wants) learns one secret.")],
         actions=[("Chilling Pass", "The ghost moves through a creature. It must succeed on a DC {DC} Constitution saving throw or take 2d6 cold damage and be unable to take reactions until the start of its next turn.")],
         bio="A resident ghost of the castle or one of its houses. Ghosts rarely fight; they remember, warn, gossip and, now and then, take sides."),
    dict(name="Castle Caretaker", folder="school", cr=0.5, size="medium", type="humanoid", sub="squib", align="lawful neutral",
         ac=11, hd=(5, 8), abil=(12, 12, 12, 10, 14, 7), speed={"walk": 30}, cast="wis", skills=["prc", "inv", "itm"], expert=["prc"],
         langs="English", img="tools/hand/broom-straw-brown.webp",
         traits=[("Knows Every Passage", "The caretaker knows every ordinary passage of the castle, and has advantage on checks to find students who are somewhere they shouldn't be."),
                 ("Squib", "The caretaker can't cast spells, and has disadvantage on saving throws against being charmed by magic.")],
         attacks=[("Mop Handle", "tools/hand/broom-straw-brown.webp", "melee", "weapon", "str", 1, 6, "bludgeoning", "", 5)],
         actions=[("Caught You", "The caretaker grabs one Small or Medium student within 5 feet: it must succeed on a DC 11 Dexterity saving throw or be grappled (escape DC 11) and marched to detention.")],
         bio="Every castle needs someone who knows where the mud comes from. Use it for any caretaker, groundskeeper or night watchman."),
    dict(name="Hogwarts Professor", folder="school", cr=8, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=15, ac_note="Protego Totalum", hd=(18, 8), abil=(10, 14, 12, 18, 16, 14), speed={"walk": 30}, cast="int",
         saves=["int", "wis"], skills=["arc", "his", "ins", "prc"], langs="English and two other languages",
         img="sundries/books/book-embossed-jewel-silver-green.webp",
         traits=[("Mastery", "The professor has advantage on saving throws against spells from the discipline it teaches."),
                 ("Spellcasting", "The professor casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Finite, Accio, Lumos. 3/day each: Petrificus Totalus, Incarcerous, Protego Maxima. 1/day each: a 5th-level spell of its subject (for example a mass transfiguration, a powerful charm, or a Patronus that drives off dementors).")],
         attacks=[("Spell Bolt", "magic/lightning/bolt-forked-blue.webp", "ranged", "spell", "int", 3, 8, "force", "", (120, None))],
         actions=[("Multiattack", "The professor casts Spell Bolt three times, or casts Spell Bolt once and one of its spells.")],
         reactions=[("Protego Maxima", "When the professor or a creature within 30 feet is hit by an attack or fails a saving throw against a spell, the professor adds 4 to that creature's AC or saving throw against it, possibly changing the result.")],
         bio="Any of the castle's teachers. Change Mastery to the subject they teach. Professors almost never fight students; when the castle is attacked, they fight for them."),
    # ------------------------------------------------------------ Ministry
    dict(name="Ministry Wizard", folder="ministry", cr=0.5, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=11, hd=(5, 8), abil=(10, 12, 10, 13, 12, 12), speed={"walk": 30}, cast="int", skills=["his", "per"], langs="English",
         img="equipment/head/hat-bowler.webp",
         traits=[("Paperwork", "Once per day, the wizard can produce a form, permit or regulation that makes one obstacle legally go away (or appear).")],
         attacks=[("Stunner", "magic/lightning/bolt-blue.webp", "ranged", "spell", "int", 1, 10, "force", "", (60, None))],
         bio="Clerks, inspectors, and departmental under-secretaries. Mostly harmless. Mostly."),
    dict(name="Hit Wizard", folder="ministry", cr=4, size="medium", type="humanoid", sub="wizard", align="lawful neutral",
         ac=14, ac_note="dragonhide coat", hd=(12, 8), abil=(14, 14, 14, 10, 14, 10), speed={"walk": 30}, cast="wis",
         saves=["con", "wis"], skills=["ath", "itm", "prc"], langs="English", img="weapons/clubs/baton-night-stick-truncheon.webp",
         traits=[("Apparition", "As a bonus action once per short rest, the hit wizard teleports to an unoccupied space it can see within 60 feet."),
                 ("Spellcasting", "The hit wizard casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Incarcerous (Dexterity save or restrained). 1/day: Anti-Disapparition Jinx (no creature within 100 feet can apparate for 1 hour).")],
         attacks=[("Stunner", "magic/lightning/bolt-blue.webp", "ranged", "spell", "wis", 2, 10, "force", "On a hit, the target can't take reactions until the start of its next turn.", (60, None))],
         actions=[("Multiattack", "The hit wizard casts Stunner twice.")],
         bio="The Magical Law Enforcement Squad: the Ministry's riot police. They arrest first and file the forms later."),
    dict(name="Auror", folder="ministry", cr=6, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=15, ac_note="Protego", hd=(15, 8), abil=(10, 16, 14, 13, 16, 12), speed={"walk": 30}, cast="wis",
         saves=["dex", "wis"], skills=["ins", "inv", "prc", "ste"], langs="English and one other language", img="equipment/back/cloak-hooded-blue.webp",
         traits=[("Constant Vigilance", "The auror can't be surprised and has advantage on Wisdom (Perception) checks to spot hidden creatures and traps."),
                 ("Apparition", "As a bonus action once per short rest, the auror teleports to an unoccupied space it can see within 60 feet."),
                 ("Spellcasting", "The auror casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Finite, Homenum Revelio. 2/day each: Incarcerous, Petrificus Totalus, Protego Maxima. 1/day: Expecto Patronum (drives dementors off).")],
         attacks=[("Stupefy", "magic/lightning/bolt-forked-blue.webp", "ranged", "spell", "wis", 2, 10, "force", "On a hit, the target must succeed on a DC {DC} Constitution save or be stunned until the end of its next turn.", (120, None))],
         actions=[("Multiattack", "The auror casts Stupefy three times, or casts Stupefy once and one of its spells.")],
         reactions=[("Shield Charm", "When the auror is hit by an attack it can see, it adds 3 to its AC against that attack.")],
         bio="Dark wizard catchers. An auror on the party's side changes a fight; an auror who's been lied to about them is a nightmare."),
    dict(name="Senior Auror", folder="ministry", cr=10, size="medium", type="humanoid", sub="wizard", align="any alignment",
         ac=16, ac_note="Protego", hd=(22, 8), abil=(10, 16, 14, 16, 18, 14), speed={"walk": 30}, cast="wis",
         saves=["dex", "int", "wis"], skills=["ins", "inv", "prc", "ste"], langs="English and two other languages", img="equipment/back/cloak-hooded-green-gold.webp",
         traits=[("Constant Vigilance", "The auror can't be surprised and has advantage on Wisdom (Perception) checks."),
                 ("Legendary Resistance (1/Day)", "If the auror fails a saving throw, it can choose to succeed instead."),
                 ("Spellcasting", "The auror casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Finite, Homenum Revelio, Apparition (60 feet, bonus action). 3/day each: Incarcerous, Protego Maxima, Petrificus Totalus. 1/day each: Expecto Patronum, Anti-Disapparition Jinx.")],
         attacks=[("Stupefy", "magic/lightning/bolt-forked-large-blue-yellow.webp", "ranged", "spell", "wis", 3, 10, "force", "On a hit, the target must succeed on a DC {DC} Constitution save or be stunned until the end of its next turn.", (120, None))],
         actions=[("Multiattack", "The auror casts Stupefy three times.")],
         reactions=[("Protego Maxima", "When the auror or an ally within 30 feet is hit by an attack, the auror adds 4 to the target's AC against it.")],
         bio="Head of a field office, or a war-hardened veteran. The party's patron in Year Five, or their hunter if the Ministry falls."),
    # ------------------------------------------------------------ Dark wizards
    dict(name="Snatcher", folder="dark", cr=1, size="medium", type="humanoid", sub="wizard", align="neutral evil",
         ac=12, hd=(6, 8), abil=(14, 12, 12, 8, 11, 9), speed={"walk": 30}, cast="wis", skills=["ath", "sur", "itm"],
         langs="English", img="weapons/clubs/club-banded-barbed-black.webp",
         traits=[("Pack Tactics", "The snatcher has advantage on an attack roll against a creature if an ally is within 5 feet of it and isn't incapacitated."),
                 ("Bounty Hunter", "The snatcher has advantage on Wisdom (Survival) checks to track someone with a price on their head.")],
         attacks=[("Cudgel", "weapons/clubs/club-banded-barbed-black.webp", "melee", "weapon", "str", 1, 6, "bludgeoning", "", 5),
                  ("Crude Jinx", "magic/light/hand-sparks-smoke-green.webp", "ranged", "spell", "wis", 2, 6, "psychic", "", (60, None))],
         actions=[("Multiattack", "The snatcher makes two Cudgel attacks, or one Cudgel attack and one Crude Jinx.")],
         bio="Scavengers who hunt wanted witches and wizards for gold during the dark years. Cowards alone, dangerous in gangs."),
    dict(name="Masked Follower", folder="dark", cr=5, size="medium", type="humanoid", sub="wizard", align="any evil alignment",
         ac=13, hd=(13, 8), abil=(10, 14, 14, 13, 12, 16), speed={"walk": 30}, cast="cha", saves=["wis", "cha"], skills=["arc", "dec", "itm"],
         langs="English", img="creatures/magical/spirit-undead-masked-blue.webp",
         traits=[("Apparition", "As a bonus action (recharge 5-6), the follower teleports to an unoccupied space it can see within 60 feet."),
                 ("Spellcasting", "The follower casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Morsmordre. 2/day each: Incarcerous, Confundo. 1/day: the Cruciatus Curse (see below).")],
         attacks=[("Dark Curse", "magic/unholy/hand-weapon-glow-black-green.webp", "ranged", "spell", "cha", 3, 8, "necrotic", "", (90, None))],
         actions=[("Multiattack", "The follower casts Dark Curse twice."),
                  ("Cruciatus Curse (1/Day)", "One creature the follower can see within 60 feet must make a DC {DC} Wisdom saving throw. On a failure, it takes 4d6 psychic damage and is incapacitated until the end of its next turn. On a success, it takes half as much damage and isn't incapacitated. Using it is an Unforgivable act.")],
         bio="The masked, hooded rank-and-file of a dark lord's army: old families, frightened opportunists, and true believers. Many have a name the party will recognise once the mask comes off."),
    dict(name="Dark Lieutenant", folder="dark", cr=11, size="medium", type="humanoid", sub="wizard", align="any evil alignment",
         ac=15, ac_note="Protego Diabolica", hd=(24, 8), abil=(10, 16, 14, 18, 14, 18), speed={"walk": 30}, cast="cha",
         saves=["int", "wis", "cha"], skills=["arc", "dec", "itm", "ins"], langs="English and three other languages", legact=2,
         img="magic/unholy/silhouette-evil-horned-giant.webp",
         traits=[("Legendary Resistance (2/Day)", "If the lieutenant fails a saving throw, it can choose to succeed instead."),
                 ("Spellcasting", "The lieutenant casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Finite, Apparition (60 feet, bonus action). 3/day each: Incarcerous, Confundo, Protego Maxima. 1/day each: the Imperius Curse, a fiendfyre or inferi ritual of the Headmaster's choice.")],
         attacks=[("Dark Curse", "magic/unholy/hand-weapon-glow-black-green.webp", "ranged", "spell", "cha", 4, 8, "necrotic", "", (120, None))],
         actions=[("Multiattack", "The lieutenant casts Dark Curse three times, or casts Dark Curse once and Cruciatus Curse."),
                  ("Cruciatus Curse (Recharge 5-6)", "One creature within 60 feet must make a DC {DC} Wisdom saving throw, taking 8d6 psychic damage and being incapacitated until the end of its next turn on a failure, or half as much damage on a success.")],
         legendary=[("Curse", "The lieutenant casts Dark Curse."), ("Apparate", "The lieutenant teleports up to 60 feet to a space it can see."),
                    ("Shield of Smoke (Costs 2 Actions)", "Until the start of its next turn, attacks against the lieutenant have disadvantage.")],
         bio="One of a dark lord's inner circle: a duellist, a torturer, a strategist. Run them as a mini-boss in Years Five to Seven."),
    dict(name="Inferius", folder="dark", cr=2, size="medium", type="undead", sub="", align="neutral evil",
         ac=9, hd=(8, 8), abil=(16, 6, 16, 3, 6, 5), speed={"walk": 20, "swim": 20}, cast="wis", saves=["con"],
         senses={"darkvision": 60}, langs="none", vuln=["fire"], immune=["poison", "necrotic"], resist=["cold"],
         cimm=["charmed", "exhaustion", "frightened", "poisoned"], img="magic/death/hand-dirt-undead-zombie.webp",
         traits=[("Mindless Puppet", "The inferius obeys the dark wizard who raised it. If that wizard dies, it keeps following its last order."),
                 ("Fear of Fire", "The inferius won't willingly move into fire or bright magical flame, and is frightened of a creature wielding it.")],
         attacks=[("Cold Grip", "magic/death/hand-dirt-undead-zombie.webp", "melee", "weapon", "str", 1, 6, "bludgeoning", "The target is grappled (escape DC 13). Until the grapple ends, the inferius can't attack another target.", 5)],
         actions=[("Drag Under", "The inferius moves up to its swimming speed with a creature it is grappling. If they end in water, the creature can't breathe until the grapple ends.")],
         bio="A corpse raised by dark magic to guard something its master never wants found. Inferi wait in lakes and caves by the hundred."),
    # ------------------------------------------------------------ Creatures
    dict(name="Grindylow", folder="creature", cr=0.25, size="small", type="beast", sub="", align="unaligned",
         ac=12, hd=(3, 6), abil=(12, 14, 12, 3, 10, 4), speed={"walk": 10, "swim": 30}, cast="wis", skills=["ste"],
         senses={"darkvision": 60}, langs="none", img="creatures/invertebrates/spider-pink-purple.webp",
         traits=[("Water Breathing", "The grindylow can breathe only underwater."), ("Pack Grip", "The grindylow has advantage on attacks against a creature another grindylow is grappling.")],
         attacks=[("Grasping Fingers", "commodities/biological/hand-clawed-green.webp", "melee", "weapon", "dex", 1, 4, "slashing", "The target is grappled (escape DC 11).", 5)],
         bio="Small, horned, green water demons with long brittle fingers. They live in the lake's weeds and pull swimmers down."),
    dict(name="Boggart", folder="creature", cr=2, size="medium", type="monstrosity", sub="shapechanger", align="chaotic neutral",
         ac=12, hd=(6, 8), abil=(10, 14, 10, 6, 12, 16), speed={"walk": 30}, cast="cha", skills=["dec", "ste"],
         senses={"darkvision": 60}, langs="none", immune=["psychic"], cimm=["frightened"], img="magic/control/fear-fright-jackolantern-yellow.webp",
         traits=[("Worst Fear", "When a creature first sees the boggart on a turn, the boggart takes the shape of that creature's greatest fear. If several creatures see it at once, it flickers between shapes and has disadvantage on attack rolls."),
                 ("Riddikulus", "A creature that can see the boggart can use its action to make a DC 12 Charisma (Performance) check while casting Riddikulus. On a success, the boggart takes 2d6 + the creature's spellcasting modifier psychic damage and can't use Fearful Form until the end of its next turn. Laughter from two or more creatures doubles that damage.")],
         attacks=[("Phantom Strike", "magic/control/fear-fright-jackolantern-yellow.webp", "melee", "weapon", "cha", 2, 6, "psychic", "", 5)],
         actions=[("Fearful Form", "Each creature within 30 feet that can see the boggart must succeed on a DC {DC} Wisdom saving throw or be frightened of it for 1 minute (save again at the end of each turn).")],
         bio="A shapeshifter that lives in dark enclosed spaces: wardrobes, desk drawers, the cupboard under a staircase."),
    dict(name="Hippogriff", folder="creature", cr=2, size="large", type="monstrosity", sub="", align="unaligned",
         ac=12, hd=(6, 10), abil=(18, 13, 13, 3, 12, 8), speed={"walk": 40, "fly": 60}, cast="wis", skills=["prc"], expert=[],
         langs="none", img="creatures/birds/corvid-watchful-glowing-green.webp",
         traits=[("Proud", "A hippogriff that isn't bowed to before it is approached, or that is insulted, becomes hostile. One that is bowed to and bows back can be ridden."),
                 ("Keen Sight", "The hippogriff has advantage on Wisdom (Perception) checks that rely on sight.")],
         attacks=[("Beak", "creatures/abilities/fangs-teeth-bite.webp", "melee", "weapon", "str", 1, 10, "piercing", "", 5),
                  ("Talons", "commodities/biological/hand-clawed-grey.webp", "melee", "weapon", "str", 2, 6, "slashing", "", 5)],
         actions=[("Multiattack", "The hippogriff makes one Beak and one Talons attack.")],
         bio="Half horse, half eagle, wholly dignified. A Care of Magical Creatures favourite, and a fine escape mount."),
    dict(name="Werewolf (Transformed)", folder="creature", cr=3, size="medium", type="monstrosity", sub="shapechanger", align="chaotic evil",
         ac=12, hd=(10, 8), abil=(16, 14, 15, 6, 12, 8), speed={"walk": 40}, cast="wis", skills=["prc", "ste"],
         senses={"darkvision": 60}, langs="none while transformed", img="creatures/abilities/wolf-howl-moon-purple.webp",
         traits=[("Keen Hearing and Smell", "The werewolf has advantage on Wisdom (Perception) checks that rely on hearing or smell."),
                 ("Lost to the Moon", "While transformed, the werewolf can't cast spells and doesn't know friend from foe. At sunrise it returns to human form, exhausted (two levels of exhaustion).")],
         attacks=[("Bite", "creatures/abilities/fangs-teeth-bite.webp", "melee", "natural", "str", 2, 6, "piercing", "A humanoid bitten must succeed on a DC 12 Constitution saving throw or be cursed with lycanthropy (see the Lycanthropy (Variant) feat).", 5),
                  ("Claws", "commodities/biological/hand-clawed-brown.webp", "melee", "natural", "str", 2, 4, "slashing", "", 5)],
         actions=[("Multiattack", "The werewolf makes one Bite and one Claws attack.")],
         bio="On the night of the full moon, a witch or wizard with the curse becomes this. In the morning, they'll remember nothing and fear everything."),
    dict(name="Mountain Troll", folder="creature", cr=5, size="large", type="giant", sub="", align="chaotic neutral",
         ac=13, ac_note="thick hide", hd=(10, 10), abil=(21, 8, 20, 4, 7, 6), speed={"walk": 30}, cast="wis", saves=["con"],
         senses={"darkvision": 60}, langs="grunts", img="creatures/magical/humanoid-giant-forest-blue.webp",
         traits=[("Thick Skull", "The troll has advantage on saving throws against spells that would stun, charm, or knock it unconscious."),
                 ("Stench", "Any creature that starts its turn within 5 feet of the troll must succeed on a DC 13 Constitution saving throw or be poisoned until the start of its next turn.")],
         attacks=[("Club", "weapons/clubs/club-banded-barbed-black.webp", "melee", "weapon", "str", 2, 10, "bludgeoning", "", 10),
                  ("Thrown Debris", "commodities/stone/masonry-block-cube-pink-white.webp", "ranged", "weapon", "str", 2, 8, "bludgeoning", "", (30, 90))],
         actions=[("Multiattack", "The troll makes two Club attacks.")],
         bio="Twelve feet of grey stupidity with a club. The classic first-year emergency; still dangerous in Year Seven if three of them come through a wall."),
    dict(name="Acromantula", folder="creature", cr=5, size="large", type="monstrosity", sub="", align="neutral evil",
         ac=14, ac_note="natural armor", hd=(10, 10), abil=(17, 15, 15, 8, 12, 6), speed={"walk": 40, "climb": 40}, cast="con", skills=["ste", "prc"],
         senses={"darkvision": 120, "tremorsense": 30}, langs="speaks its own clicking tongue and broken English", img="creatures/invertebrates/spider-mandibles-brown.webp",
         traits=[("Spider Climb", "The acromantula can climb difficult surfaces, including ceilings, without a check."),
                 ("Web Sense", "While in contact with a web, the acromantula knows the exact location of any other creature touching the same web.")],
         attacks=[("Bite", "creatures/abilities/fang-tooth-poison-green.webp", "melee", "natural", "str", 1, 10, "piercing", "The target must make a DC 13 Constitution saving throw, taking 3d8 poison damage on a failure, or half as much on a success.", 5)],
         actions=[("Multiattack", "The acromantula makes two Bite attacks."),
                  ("Web (Recharge 5-6)", "Ranged attack, range 30/60 ft., one creature: on a hit, it is restrained by webbing (DC 13 Strength check to escape; the web has AC 10 and 10 hit points).")],
         bio="Spiders the size of carthorses, clever enough to talk and old enough to hold grudges. A colony lives deep in the forest."),
    dict(name="Dementor", folder="creature", cr=6, size="medium", type="undead", sub="", align="neutral evil",
         ac=13, hd=(12, 8), abil=(10, 16, 16, 8, 14, 18), speed={"walk": 0, "fly": 40, "hover": True}, cast="cha", saves=["wis", "cha"],
         senses={"blindsight": 60}, langs="none", resist=["bludgeoning", "piercing", "slashing"], immune=["cold", "necrotic", "poison"],
         cimm=["blinded", "charmed", "exhaustion", "frightened", "paralyzed", "petrified", "poisoned", "prone"], img="creatures/magical/spirit-undead-winged-ghost.webp",
         traits=[("Aura of Despair", "Each creature that starts its turn within 30 feet of a dementor must succeed on a DC {DC} Wisdom saving throw or be frightened of it until the start of its next turn, and can't regain hit points while frightened this way. Chocolate eaten as a bonus action gives advantage on this save until the end of the eater's next turn."),
                 ("Patronus-Bane", "A dementor touched by a Patronus takes 4d10 radiant damage and must spend its next turn moving away from it. Spells other than the Patronus Charm deal half damage to it."),
                 ("Cold Presence", "Water within 30 feet of the dementor freezes, and lights within 30 feet dim.")],
         attacks=[("Draining Touch", "magic/death/hand-undead-skeleton-fire-pink.webp", "melee", "spell", "cha", 4, 6, "cold", "The target's Wisdom score is reduced by 1d4 until it finishes a long rest. A creature reduced to 0 Wisdom falls unconscious.", 5)],
         actions=[("Multiattack", "The dementor uses Draining Touch twice."),
                  ("The Kiss", "The dementor targets one incapacitated, frightened, or unconscious humanoid within 5 feet. It must succeed on a DC {DC} Charisma saving throw or have its soul drawn out: it is alive but empty, beyond any magic short of the Headmaster's say-so. Use this only when the story calls for it.")],
         bio="Hooded, rotting things that feed on happiness. They guard the wizard prison, and during the dark years they breed in the mist."),
    dict(name="Mountain Giant", folder="creature", cr=9, size="huge", type="giant", sub="", align="chaotic neutral",
         ac=15, ac_note="hide armor", hd=(14, 12), abil=(25, 9, 22, 8, 11, 9), speed={"walk": 50}, cast="wis", saves=["str", "con"],
         skills=["ath", "prc"], langs="Giant, a little English", img="magic/unholy/silhouette-evil-horned-giant.webp",
         traits=[("Spell-Shrug", "The giant has advantage on saving throws against spells, and spell damage of 10 or less from a single spell is ignored."),
                 ("Siege Monster", "The giant deals double damage to objects and structures.")],
         attacks=[("Greatclub", "weapons/clubs/club-banded-barbed-black.webp", "melee", "weapon", "str", 3, 8, "bludgeoning", "", 15),
                  ("Rock", "commodities/stone/masonry-block-cube-pink-white.webp", "ranged", "weapon", "str", 4, 10, "bludgeoning", "", (60, 240))],
         actions=[("Multiattack", "The giant makes two Greatclub attacks.")],
         bio="Giants were driven into the mountains centuries ago. A dark lord promising them their land back will find them listening."),
    dict(name="Ancient Basilisk", folder="creature", cr=12, size="huge", type="monstrosity", sub="", align="neutral evil",
         ac=17, ac_note="natural armor", hd=(16, 12), abil=(22, 12, 18, 4, 12, 8), speed={"walk": 40, "swim": 40}, cast="con",
         saves=["con", "wis"], skills=["ste", "prc"], senses={"darkvision": 120, "tremorsense": 60}, langs="Parseltongue",
         resist=["poison"], cimm=["poisoned", "petrified"], img="creatures/reptiles/serpent-horned-green.webp",
         traits=[("Killing Gaze", "A creature that starts its turn within 60 feet and can see the basilisk's eyes must make a DC {DC} Constitution saving throw unless the basilisk is incapacitated. A creature meeting its gaze directly drops to 0 hit points and begins dying on a failure. A creature seeing the eyes only indirectly (in a reflection, through water, through a camera, or as a ghost) is petrified on a failure instead, until cured with mandrake restorative. A creature can avert its eyes at the start of its turn: it can't see the basilisk until its next turn, and has disadvantage on attacks against it."),
                 ("Rooster's Crow", "The crow of a rooster is fatal to a basilisk: if one crows within 60 feet, the basilisk takes 10d10 thunder damage and flees."),
                 ("Legendary Resistance (1/Day)", "If the basilisk fails a saving throw, it can choose to succeed instead.")],
         attacks=[("Bite", "creatures/reptiles/snake-fangs-bite-green.webp", "melee", "natural", "str", 3, 10, "piercing", "The target takes 6d10 poison damage. Only phoenix tears can cure this venom; otherwise the target loses 2d10 hit points at the start of each of its turns until it dies or is healed by magic of 6th level or higher.", 15),
                  ("Tail", "creatures/reptiles/serpent-horned-green.webp", "melee", "natural", "str", 2, 8, "bludgeoning", "", 15)],
         actions=[("Multiattack", "The basilisk makes one Bite and one Tail attack.")],
         bio="The king of serpents, hatched from a chicken's egg under a toad, a thousand years old. There is something very old and very large in the castle's plumbing."),
    dict(name="Tournament Dragon", folder="creature", cr=15, size="huge", type="dragon", sub="", align="chaotic neutral",
         ac=18, ac_note="natural armor", hd=(18, 12), abil=(25, 10, 23, 8, 12, 15), speed={"walk": 40, "fly": 80}, cast="con",
         saves=["dex", "con", "wis", "cha"], skills=["prc"], senses={"blindsight": 60, "darkvision": 120}, langs="none",
         immune=["fire"], legact=3, img="creatures/reptiles/dragon-horned-blue.webp",
         traits=[("Spell-Proof Hide", "The dragon has advantage on saving throws against spells, and a Stunning Charm works on it only if at least four casters hit it in the same round."),
                 ("Legendary Resistance (3/Day)", "If the dragon fails a saving throw, it can choose to succeed instead."),
                 ("Mother's Fury", "While the dragon guards its eggs, it has advantage on attack rolls against creatures within 30 feet of them.")],
         attacks=[("Bite", "creatures/abilities/dragon-fire-breath-orange.webp", "melee", "natural", "str", 2, 10, "piercing", "Plus 2d6 fire damage.", 10),
                  ("Claw", "commodities/biological/hand-clawed-scale-grey.webp", "melee", "natural", "str", 2, 6, "slashing", "", 5),
                  ("Spiked Tail", "creatures/reptiles/dragon-winged-blue.webp", "melee", "natural", "str", 2, 8, "piercing", "", 15)],
         actions=[("Multiattack", "The dragon makes one Bite and two Claw attacks."),
                  ("Fire Breath (Recharge 5-6)", "The dragon exhales fire in a 60-foot cone. Each creature in it must make a DC {DC} Dexterity saving throw, taking 16d6 fire damage on a failure, or half as much on a success.")],
         legendary=[("Detect", "The dragon makes a Wisdom (Perception) check."), ("Tail Attack", "The dragon makes a Spiked Tail attack."),
                    ("Wing Buffet (Costs 2 Actions)", "Each creature within 15 feet must succeed on a DC {DC} Dexterity saving throw or take 2d6 + 7 bludgeoning damage and be knocked prone. The dragon can then fly up to half its flying speed.")],
         bio="A fully grown dragon of an aggressive breed: the kind used in tournaments, kept on reserves, and stolen by people who should know better."),
    # ------------------------------------------------------------ Villains of the Seven Years
    dict(name="Cassius Vane (Year Two)", folder="villain", cr=1, size="medium", type="humanoid", sub="wizard", align="lawful neutral",
         ac=12, hd=(6, 8), abil=(10, 14, 12, 14, 10, 16), speed={"walk": 30}, cast="cha", skills=["dec", "per", "itm"],
         langs="English, French", img="equipment/finger/ring-band-engraved-scrolls-gold.webp",
         traits=[("Two Friends and a Grudge", "Cassius never fights alone: he's always with two Hogwarts Students who do what he says."),
                 ("Spellcasting", "Cassius casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Flipendo, Lumos. 2/day each: Expelliarmus, Tarantallegra (Dexterity save or dance helplessly for 1 round).")],
         attacks=[("Stinging Hex", "magic/light/hand-sparks-smoke-green.webp", "ranged", "spell", "cha", 2, 6, "psychic", "", (60, None))],
         reactions=[("Blame Someone Else", "When a teacher or prefect would catch Cassius, he makes a Charisma (Deception) check contested by their Insight; on a success, a nearby student gets the detention instead.")],
         bio="The party's rival: clever, charming, cruel to anyone without a famous surname, and terrified of disappointing his father. See the Classmates page of the lore journal."),
    dict(name="Cassius Vane (Year Six)", folder="villain", cr=7, size="medium", type="humanoid", sub="wizard", align="lawful neutral",
         ac=14, ac_note="Protego", hd=(16, 8), abil=(10, 16, 14, 16, 12, 18), speed={"walk": 30}, cast="cha", saves=["dex", "cha"],
         skills=["arc", "dec", "per", "itm"], langs="English, French", img="equipment/finger/ring-band-engraved-scrolls-gold.webp",
         traits=[("Torn", "Each time Cassius is reduced below half his hit points, or a party member he respects appeals to him (DC 15 Charisma (Persuasion) check, made as an action), he must succeed on a DC 13 Wisdom saving throw or stop fighting for 1 round and listen. Three failures and he lowers his wand for good."),
                 ("Spellcasting", "Cassius casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Protego, Confundo. 2/day each: Sectumsempra-style Cutting Curse (4d8 slashing, Dexterity save for half), Incarcerous. 1/day: Imperio (he hates himself for it).")],
         attacks=[("Dark Curse", "magic/unholy/hand-weapon-glow-black-green.webp", "ranged", "spell", "cha", 3, 8, "necrotic", "", (90, None))],
         actions=[("Multiattack", "Cassius casts Dark Curse twice, or Dark Curse once and one of his spells.")],
         reactions=[("Shield Charm", "When Cassius is hit by an attack he can see, he adds 3 to his AC against that attack.")],
         bio="Cassius at sixteen, wearing his father's signet and his father's orders. Whether he finishes Year Seven as an enemy, a defector or a corpse depends on the party."),
    dict(name="Sister Agatha Crane, Witch-Finder General", folder="villain", cr=8, size="medium", type="humanoid", sub="squib", align="lawful evil",
         ac=16, ac_note="cold-iron breastplate", hd=(17, 8), abil=(14, 14, 15, 14, 18, 16), speed={"walk": 30}, cast="wis",
         saves=["con", "wis", "cha"], skills=["ins", "inv", "itm", "rel"], langs="English, Latin", legact=1, img="equipment/head/hat-cocked-purple.webp",
         traits=[("Cold Iron and Old Prayers", "Agatha has advantage on saving throws against spells. A creature that targets her with a spell must first succeed on a DC {DC} Wisdom saving throw or the spell fails and the slot or use is wasted."),
                 ("Witch-Sight", "Agatha knows if a creature within 60 feet can use magic, and where any spell was cast within 60 feet in the last hour."),
                 ("Squib's Grudge", "Agatha was born to a wizarding family and cast out. She knows the Leaky Cauldron, the Floo, and the Statute's weak points.")],
         attacks=[("Witch-Finder's Blade", "commodities/metal/fragments-sword-steel.webp", "melee", "weapon", "str", 1, 8, "slashing", "Plus 2d6 radiant damage against a creature that can cast spells.", 5),
                  ("Silver Pistol", "weapons/guns/gun-pistol-flintlock-white.webp", "ranged", "weapon", "dex", 2, 10, "piercing", "", (30, 90))],
         actions=[("Multiattack", "Agatha makes three Witch-Finder's Blade attacks, or two Silver Pistol attacks."),
                  ("Denounce (Recharge 5-6)", "Each muggle and Inquisitor within 60 feet that can hear Agatha can use its reaction to move up to its speed and make one attack.")],
         legendary=[("Rally", "One Witch-Finder Inquisitor within 60 feet moves and makes one attack.")],
         bio="The leader of the surviving witch-finders, allied with the Grand Father's Club for her own reasons: she believes the Club will expose the wizarding world, and that she will burn it."),
    dict(name="Rourke, the Packblood Alpha", folder="villain", cr=9, size="medium", type="humanoid", sub="wizard, shapechanger", align="chaotic evil",
         ac=15, ac_note="natural armor", hd=(18, 8), abil=(18, 16, 18, 10, 14, 14), speed={"walk": 40}, cast="wis", saves=["str", "con", "wis"],
         skills=["ath", "itm", "prc", "sur"], senses={"darkvision": 60}, langs="English", legact=2, img="creatures/abilities/wolf-heads-swirl-purple.webp",
         traits=[("Moon-Strong", "Rourke has kept his mind through a hundred full moons. He can transform at will on any night, and keeps his intelligence while transformed (but can't cast spells)."),
                 ("Pack Leader", "Packblood Zealots within 30 feet of Rourke have advantage on saving throws against being frightened and deal an extra 1d6 damage with their attacks."),
                 ("Regeneration", "Rourke regains 10 hit points at the start of his turn unless he took silver or radiant damage since his last turn.")],
         attacks=[("Bite", "creatures/abilities/fang-tooth-blood-red.webp", "melee", "natural", "str", 2, 8, "piercing", "A humanoid bitten must succeed on a DC 15 Constitution save or be cursed with lycanthropy.", 5),
                  ("Claws", "commodities/biological/hand-clawed-brown.webp", "melee", "natural", "str", 2, 6, "slashing", "", 5)],
         actions=[("Multiattack", "Rourke makes one Bite and two Claws attacks."),
                  ("Howl (Recharge 5-6)", "Each creature of Rourke's choice within 60 feet must succeed on a DC {DC} Wisdom saving throw or be frightened of him for 1 minute.")],
         legendary=[("Lunge", "Rourke moves up to half his speed without provoking opportunity attacks."), ("Claw", "Rourke makes one Claws attack.")],
         bio="The werewolf who leads the Packblood cult, bitten as a child and raised to hate the people who turned him away. He wants every child in the castle to share his curse."),
    dict(name="Morgana's Shade", folder="villain", cr=13, size="medium", type="undead", sub="", align="neutral evil",
         ac=16, hd=(20, 8), abil=(8, 18, 16, 20, 18, 22), speed={"walk": 0, "fly": 50, "hover": True}, cast="cha",
         saves=["int", "wis", "cha"], skills=["arc", "dec", "his", "ins"], senses={"truesight": 60}, langs="English, Latin, Old Welsh, French",
         resist=["acid", "fire", "lightning", "thunder", "bludgeoning", "piercing", "slashing"], immune=["cold", "necrotic", "poison"],
         cimm=["charmed", "exhaustion", "frightened", "grappled", "paralyzed", "petrified", "poisoned", "prone", "restrained"], legact=3,
         img="creatures/magical/spirit-undead-ghost-purple.webp",
         traits=[("Incorporeal Movement", "The shade can move through creatures and objects as if they were difficult terrain."),
                 ("Anchored", "While any of her four anchors exists (the Whispering Locket, the Mirror of Last Words, Morgana's Hairpin and the Shard of the Veil), the shade reforms 1d10 days after being destroyed, next to an anchor."),
                 ("Legendary Resistance (3/Day)", "If the shade fails a saving throw, it can choose to succeed instead."),
                 ("Spellcasting", "The shade casts wandlessly (spell save DC {DC}, {ATK} to hit). At will: Confundo, Disillusionment, Finite. 2/day each: Imperio, Velum Mortis. 1/day: Possession (below).")],
         attacks=[("Withering Touch", "magic/death/hand-undead-skeleton-fire-pink.webp", "melee", "spell", "cha", 4, 10, "necrotic", "", 5),
                  ("Enchantress's Bolt", "magic/lightning/bolt-forked-green.webp", "ranged", "spell", "cha", 4, 8, "psychic", "", (120, None))],
         actions=[("Multiattack", "The shade makes two attacks."),
                  ("Possession (1/Day)", "One humanoid within 5 feet must succeed on a DC {DC} Charisma saving throw or be possessed: the shade vanishes into it and controls it. The host repeats the save each time it takes damage and at the end of each hour, ending it on a success. A creature attuned to one of her anchors has disadvantage on this save.")],
         legendary=[("Whisper", "One creature within 60 feet that can hear the shade must succeed on a DC {DC} Wisdom save or use its reaction to move up to its speed in a direction the shade chooses."),
                    ("Bolt", "The shade makes an Enchantress's Bolt attack."), ("Fade (Costs 2 Actions)", "The shade turns invisible until the start of its next turn.")],
         bio="What remains of Morgana, the enchantress of the old stories, held to the world by four objects she made before she died. She is patient, polite, and has waited a very long time."),
    dict(name="Lord Aldric Vane, the Grand Father", folder="villain", cr=17, size="medium", type="humanoid", sub="wizard", align="lawful evil",
         ac=18, ac_note="Protego Diabolica", hd=(30, 8), abil=(10, 16, 16, 20, 18, 22), speed={"walk": 30}, cast="cha",
         saves=["con", "int", "wis", "cha"], skills=["arc", "dec", "his", "ins", "per"], expert=["dec", "per"], langs="English, French, Latin, Gobbledegook",
         legact=3, img="equipment/finger/ring-stone-snake-gold.webp",
         traits=[("Legendary Resistance (3/Day)", "If Aldric fails a saving throw, he can choose to succeed instead."),
                 ("Governor's Reach", "Outside combat, Aldric can call on Ministry officials, school governors and the Club's members. Each chapter, he does one thing to the party through other people before he does anything himself."),
                 ("Spellcasting", "Aldric casts with an elder-wood wand (spell save DC {DC}, {ATK} to hit). At will: Expelliarmus, Finite, Protego Maxima, Apparition (60 feet, bonus action). 3/day each: Imperio, Velum Mortis, a mass Incarcerous. 1/day each: Fiendfyre (a 60-foot line of living fire, 12d6 fire, Dexterity save for half), Avada Kedavra (below).")],
         attacks=[("Killing Edge", "magic/unholy/hand-weapon-glow-black-green.webp", "ranged", "spell", "cha", 6, 8, "necrotic", "", (120, None))],
         actions=[("Multiattack", "Aldric casts Killing Edge three times, or Killing Edge once and one of his spells."),
                  ("Avada Kedavra (1/Day)", "One creature Aldric can see within 60 feet must succeed on a DC {DC} Constitution saving throw or drop to 0 hit points and fail one death saving throw. On a success it takes 6d10 necrotic damage. Protego can't stop it, but an object or creature in the way can: a creature with half cover or better has advantage on the save. Using it is an Unforgivable act.")],
         reactions=[("Redirect", "When a spell attack misses Aldric, he can turn it on another creature within 30 feet: the caster makes the attack roll again against that creature.")],
         legendary=[("Cast", "Aldric casts Killing Edge."), ("Command", "One creature under Aldric's Imperius Curse uses its reaction to make one attack."),
                    ("Unmake (Costs 2 Actions)", "Aldric ends one spell or magical effect within 60 feet, as a 9th-level Finite.")],
         bio="School governor, Wizengamot elder, philanthropist, and the twenty-third Grand Father of the Club. He backs whichever dark lord is winning, and plans to outlast all of them with Morgana's help."),
    dict(name="Morgana Unbound", folder="villain", cr=20, size="large", type="undead", sub="", align="neutral evil",
         ac=19, hd=(28, 10), abil=(14, 20, 20, 22, 20, 26), speed={"walk": 40, "fly": 60, "hover": True}, cast="cha",
         saves=["dex", "con", "int", "wis", "cha"], skills=["arc", "dec", "his", "ins"], senses={"truesight": 120}, langs="all",
         resist=["fire", "lightning", "bludgeoning", "piercing", "slashing"], immune=["cold", "necrotic", "poison", "psychic"],
         cimm=["charmed", "exhaustion", "frightened", "paralyzed", "petrified", "poisoned"], legact=3,
         img="creatures/magical/spirit-undead-horned-blue.webp",
         traits=[("Legendary Resistance (3/Day)", "If Morgana fails a saving throw, she can choose to succeed instead."),
                 ("Veil-Born", "Morgana stands half in the world and half behind the Veil. Spells of 3rd level or lower can't affect her unless she chooses. Within 30 feet of her, creatures can't regain hit points except from potions and from spells of 4th level or higher."),
                 ("Bound to the Living", "Each anchor destroyed before the final battle reduces Morgana's hit point maximum by 50 and removes one use of Legendary Resistance."),
                 ("Spellcasting", "Morgana casts wandlessly (spell save DC {DC}, {ATK} to hit). At will: Imperio, Velum Mortis (at 7th level, 8d8). 2/day each: Nebula Ferox, a mass Confundo. 1/day: Death's Door (below).")],
         attacks=[("Veil Lash", "magic/death/hand-undead-skeleton-fire-green.webp", "melee", "spell", "cha", 6, 10, "necrotic", "", 10),
                  ("Enchantress's Bolt", "magic/lightning/bolt-forked-green.webp", "ranged", "spell", "cha", 6, 8, "psychic", "", (150, None))],
         actions=[("Multiattack", "Morgana makes three attacks."),
                  ("Death's Door (1/Day)", "Every creature within 60 feet that can hear Morgana must make a DC {DC} Charisma saving throw. On a failure, it takes 10d10 necrotic damage and is pulled 30 feet toward the Veil. On a success, it takes half damage and isn't pulled. A creature that touches the Veil is lost unless a friend spends an action to pull it back.")],
         legendary=[("Bolt", "Morgana makes an Enchantress's Bolt attack."), ("Glide", "Morgana flies up to half her speed."),
                    ("Rewrite (Costs 2 Actions)", "One creature within 60 feet must succeed on a DC {DC} Wisdom save or forget who its allies are until the end of its next turn, treating every creature as an enemy.")],
         bio="The campaign's last enemy: Morgana pulled whole through the Veil. Every anchor the party destroys makes her weaker; every one the Club holds makes her worse."),
    dict(name="Clockwork Sentinel", folder="creature", cr=0.5, size="small", type="construct", sub="", align="unaligned",
         ac=14, ac_note="brass plating", hd=(4, 6), abil=(12, 12, 12, 3, 10, 1), speed={"walk": 30, "climb": 20}, cast="con",
         senses={"darkvision": 60}, langs="understands Latin but can't speak", immune=["poison", "psychic"],
         cimm=["charmed", "exhaustion", "frightened", "poisoned"], img="commodities/tech/cog-brass.webp",
         traits=[("Wound Spring", "The sentinel stops for 1 round when it rolls a 1 on an attack roll (its spring slips)."),
                 ("On the Hour", "Each round on initiative count 0, every sentinel within earshot of the Clock Tower takes an extra turn, then can't take reactions until its next turn.")],
         attacks=[("Gear Blade", "commodities/tech/cog-gear-crank-steel.webp", "melee", "weapon", "str", 1, 6, "slashing", "", 5)],
         bio="Brass guardians the size of a dog, built by a forgotten founder's apprentice to keep the Clockwork Hollow. They tick when they think."),
    dict(name="Clockwork Warden", folder="creature", cr=3, size="large", type="construct", sub="", align="unaligned",
         ac=16, ac_note="brass plating", hd=(8, 10), abil=(18, 8, 16, 3, 10, 1), speed={"walk": 30}, cast="con",
         senses={"darkvision": 60}, langs="understands Latin but can't speak", immune=["poison", "psychic"], resist=["force"],
         cimm=["charmed", "exhaustion", "frightened", "paralyzed", "poisoned"], img="creatures/magical/construct-iron-stomping-yellow.webp",
         traits=[("Pendulum Heart", "A creature that spends an action and succeeds on a DC 13 Dexterity (Sleight of Hand) or Intelligence (Arcana) check while within 5 feet stops the warden's pendulum: it is incapacitated until the end of its next turn."),
                 ("Stop the Clock", "Spells that would slow, stun or paralyse the warden instead make it lose its next reaction.")],
         attacks=[("Hammer Arm", "commodities/tech/gear-wheels-double-steel.webp", "melee", "weapon", "str", 2, 8, "bludgeoning", "", 10)],
         actions=[("Multiattack", "The warden makes two Hammer Arm attacks."),
                  ("Chime (Recharge 5-6)", "The warden tolls. Each creature within 20 feet must succeed on a DC 13 Constitution saving throw or take 3d8 thunder damage and be deafened for 1 minute, or take half damage on a success.")],
         bio="The great brass keeper of the Clockwork Hollow, the Year One finale."),
    dict(name="Merperson Guard", folder="creature", cr=1, size="medium", type="humanoid", sub="merfolk", align="lawful neutral",
         ac=13, ac_note="shell armour", hd=(6, 8), abil=(14, 13, 14, 11, 12, 10), speed={"walk": 10, "swim": 40}, cast="wis",
         skills=["prc", "ath"], senses={"darkvision": 60}, langs="Mermish (understands English above the water)", img="weapons/polearms/spear-flared-bronze-teal.webp",
         traits=[("Amphibious", "The merperson can breathe air and water, but its voice only carries underwater."),
                 ("Songs of the Deep", "Merfolk know every wreck, grave and secret on the lake bed. They trade knowledge for respect, not gold.")],
         attacks=[("Spear", "weapons/polearms/spear-flared-bronze-teal.webp", "melee", "weapon", "str", 1, 8, "piercing", "", 5)],
         actions=[("Multiattack", "The merperson makes two Spear attacks.")],
         bio="Guards of the merfolk village in the lake. Proud, wary of wizards, and bound by promises older than the castle."),
    dict(name="Professor Ignatius Thorne", folder="school", cr=9, size="medium", type="humanoid", sub="wizard", align="neutral good",
         ac=15, ac_note="Protego", hd=(19, 8), abil=(9, 14, 12, 20, 16, 13), speed={"walk": 30}, cast="int", saves=["int", "wis"],
         skills=["arc", "his", "inv", "ins"], expert=["arc"], langs="English, Latin, Gobbledegook, Mermish", img="tools/navigation/compass-brass-blue-red.webp",
         traits=[("Clock-Keeper", "Thorne always knows the exact time, and can feel when anyone tampers with time or the Clock Tower."),
                 ("Borrowed Moment (2/Day)", "When a creature Thorne can see within 60 feet makes an attack roll, ability check or saving throw, he can make it roll again and use either result."),
                 ("Spellcasting", "Thorne casts with a wand (spell save DC {DC}, {ATK} to hit). At will: Finite, Claudo Firmus, Memoria Revelio. 3/day each: Protego Maxima, Petrificus Totalus, Arresto Momentum (one creature or object's speed becomes 0 until the end of its next turn). 1/day: a 6th-level time charm (the Headmaster's choice).")],
         attacks=[("Spell Bolt", "magic/lightning/bolt-forked-blue.webp", "ranged", "spell", "int", 3, 8, "force", "", (120, None))],
         actions=[("Multiattack", "Thorne casts Spell Bolt three times, or Spell Bolt once and one of his spells.")],
         reactions=[("Not Yet", "When an ally within 30 feet drops to 0 hit points, Thorne casts a delaying charm: it drops to 1 hit point instead. Once per long rest.")],
         bio="The Arithmancy professor and keeper of the Clock Tower: fussy, kind, and guarding a founder's secret he never asked for. The party's mentor."),
]


def _feature(owner, name, text, activation=None, img="icons/magic/symbols/question-stone-yellow.webp"):
    _id = make_id(owner, "feat", name)
    acts = {}
    if activation:
        aid = make_id(owner, "feat", name, "use")
        acts[aid] = {"_id": aid, "type": "utility", "name": "", "sort": 0,
                     "activation": {"type": activation, "value": 1, "condition": "", "override": False},
                     "consumption": {"targets": [], "scaling": {"allowed": False, "max": ""}, "spellSlot": False},
                     "description": {"chatFlavor": ""},
                     "duration": {"concentration": False, "value": "", "units": "inst", "special": "", "override": False},
                     "effects": [], "range": {"override": False}, "target": {"prompt": True, "override": False},
                     "uses": {"spent": 0, "recovery": [], "max": ""}, "roll": {"formula": "", "name": "", "prompt": False, "visible": False}}
    return {"_id": _id, "name": name, "type": "feat", "img": img,
            "system": {"description": {"value": f"<p>{html.escape(text)}</p>", "chat": ""}, "source": source(BOOK),
                       "type": {"value": "monster", "subtype": ""}, "activities": acts, "uses": {"max": "", "spent": 0, "recovery": []},
                       "properties": [], "requirements": "", "identifier": slug(name)},
            "effects": [], "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


def _attack(owner, a, abil, pb):
    name, img, kind, cls, ab, n, d, dtype, extra, rng = a
    _id = make_id(owner, "weapon", name)
    act = make_id(owner, "attack", name)
    m = mod(abil[ab])
    to_hit = m + pb
    dmg_bonus = 0 if cls == "spell" else m
    label = {"spell": "Spell", "weapon": "Weapon", "natural": "Weapon"}[cls]
    where = f"reach {rng} ft." if kind == "melee" else f"range {rng[0]}{'/' + str(rng[1]) if rng[1] else ''} ft."
    dmg = f"{avg(n, d, dmg_bonus)} ({n}d{d}{' ' + sign(dmg_bonus).replace('+', '+ ').replace('-', '- ') if dmg_bonus else ''})"
    text = f"<p><em>{kind.title()} {label} Attack:</em> {sign(to_hit)} to hit, {where}, one target. <em>Hit:</em> {dmg} {dtype} damage.{(' ' + html.escape(extra)) if extra else ''}</p>"
    system = {"description": {"value": text, "chat": ""}, "source": source(BOOK),
              "type": {"value": "natural" if cls != "weapon" else ("simpleM" if kind == "melee" else "simpleR"), "baseItem": ""},
              "equipped": True, "proficient": 1,
              "range": {"value": rng[0] if kind == "ranged" else None, "long": rng[1] if kind == "ranged" else None,
                        "reach": rng if kind == "melee" else None, "units": "ft"},
              "damage": {"base": {"number": n, "denomination": d, "bonus": "" if cls == "spell" else "@mod", "types": [dtype],
                                  "custom": {"enabled": False}, "scaling": {"number": 1}}},
              "properties": [], "identifier": slug(name),
              "activities": {act: {"_id": act, "type": "attack", "activation": {"type": "action", "value": 1},
                                   "attack": {"ability": ab, "bonus": "", "flat": False,
                                              "type": {"value": kind, "classification": "spell" if cls == "spell" else "weapon"}},
                                   "damage": {"includeBase": True, "parts": []}, "name": "", "sort": 0}}}
    return {"_id": _id, "name": name, "type": "weapon", "img": I + img, "system": system,
            "effects": [], "folder": None, "sort": 0, "ownership": {"default": 0}, "flags": {}, "_stats": stats()}


def fill(text, dc, atk):
    return text.replace("{DC}", str(dc)).replace("{ATK}", sign(atk))


def all_icons():
    out = set()
    for p in NPCS:
        out.add(I + p["img"])
        out.update(I + a[1] for a in p.get("attacks", []))
    return out


def build():
    docs, folder_ids = [], {}
    for i, (key, (label, color)) in enumerate(FOLDERS.items()):
        fid = make_id(PACK, "folder", label)
        folder_ids[key] = fid
        docs.append({"_id": fid, "_key": f"!folders!{fid}", "name": label, "type": "Actor", "folder": None, "sorting": "m",
                     "sort": (i + 1) * 1000, "color": color, "description": "", "flags": {}, "_stats": stats()})
    for n, p in enumerate(NPCS):
        _id = make_id(PACK, p["name"])
        abil = dict(zip(ABIL, p["abil"]))
        pb = prof(p["cr"])
        cm = mod(abil[p["cast"]])
        dc, atk = 8 + pb + cm, pb + cm
        hn, hd = p["hd"]
        hp = max(1, avg(hn, hd, hn * mod(abil["con"])))
        formula = f"{hn}d{hd}" + (f" {sign(hn * mod(abil['con'])).replace('+', '+ ').replace('-', '- ')}" if mod(abil["con"]) else "")
        items = []
        for name, text in p.get("traits", []):
            items.append(_feature(_id, name, fill(text, dc, atk)))
        for a in p.get("attacks", []):
            items.append(_attack(_id, a, abil, pb))
        for group, act in (("actions", "action"), ("bonus", "bonus"), ("reactions", "reaction"), ("legendary", "legendary")):
            for name, text in p.get(group, []):
                items.append(_feature(_id, name, fill(text, dc, atk), activation=act))
        for k, it in enumerate(items):
            it["_key"] = f"!actors.items!{_id}.{it['_id']}"
            it["sort"] = (k + 1) * 100
        speed = {k: None for k in ("burrow", "climb", "fly", "swim", "walk")}
        speed.update({k: v for k, v in p["speed"].items() if k != "hover"})
        senses = {"darkvision": None, "blindsight": None, "tremorsense": None, "truesight": None, "units": "ft", "special": ""}
        senses.update(p.get("senses", {}))
        skills = {}
        for k in p.get("skills", []):
            skills[k] = {"value": 2 if k in p.get("expert", []) else 1, "ability": SKILL_ABIL[k]}
        crlabel = {0.125: "1/8", 0.25: "1/4", 0.5: "1/2"}.get(p["cr"], str(p["cr"]))
        bio = (f"<p>{html.escape(p['bio'])}</p>"
               f"<p><em>Challenge {crlabel} ({CR_XP[p['cr']]:,} XP). Proficiency bonus {sign(pb)}. Spell save DC {dc}, spell attack {sign(atk)}."
               f"{' Armor: ' + html.escape(p['ac_note']) + '.' if p.get('ac_note') else ''}</em></p>"
               "<p>From <em>The Seven Years</em> campaign (W&W Homebrew). See the campaign journal for where they appear.</p>")
        system = {
            "abilities": {k: {"value": v, "proficient": 1 if k in p.get("saves", []) else 0} for k, v in abil.items()},
            "attributes": {"ac": {"flat": p["ac"], "calc": "flat"},
                           "hp": {"value": hp, "max": hp, "formula": formula},
                           "movement": {**speed, "units": "ft", "hover": bool(p["speed"].get("hover"))},
                           "senses": senses, "spellcasting": p["cast"]},
            "details": {"type": {"value": p["type"], "subtype": p["sub"], "swarm": "", "custom": ""}, "cr": p["cr"],
                        "alignment": p["align"], "biography": {"value": bio, "public": ""}, "source": source(BOOK)},
            "traits": {"size": SIZE[p["size"]], "languages": {"value": [], "custom": p.get("langs", "")},
                       "dr": {"value": p.get("resist", [])}, "di": {"value": p.get("immune", [])},
                       "dv": {"value": p.get("vuln", [])}, "ci": {"value": p.get("cimm", [])}},
            "skills": skills,
        }
        if p.get("legact"):
            system["resources"] = {"legact": {"value": p["legact"], "max": p["legact"]},
                                   "legres": {"value": 0, "max": 0}}
        tok = {"lg": 2, "huge": 3, "grg": 4}.get(SIZE[p["size"]], 1)
        docs.append({"_id": _id, "_key": f"!actors!{_id}", "name": p["name"], "type": "npc", "img": I + p["img"],
                     "system": system, "items": items, "effects": [], "folder": folder_ids[p["folder"]], "sort": (n + 1) * 100,
                     "ownership": {"default": 0},
                     "prototypeToken": {"name": p["name"].split(",")[0], "actorLink": p["folder"] == "villain", "width": tok, "height": tok,
                                        "disposition": -1 if p["folder"] in ("dark", "villain", "creature") else 0,
                                        "texture": {"src": I + p["img"]}},
                     "flags": {MODULE: {"homebrew": True, "campaign": "seven-years"}}, "_stats": stats()})
    return docs
