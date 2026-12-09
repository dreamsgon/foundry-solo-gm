"""Witches & Snitches compendium content, parsed from the Notion pages saved in build/notion/.

Every W&S document lives in its own ws-* pack so it never mixes with the Wands & Wizards packs.
"""
import glob, html, os, re
from lib import Pack, adv, feat_system, slug, source, make_id
import wnw

BOOK = "Witches & Snitches"
NOTION = os.path.join(os.path.dirname(__file__), "notion")
ABIL = wnw.ABILITY_NAMES
ABIL_KEY = {v.lower(): k for k, v in ABIL.items()}

# ------------------------------------------------------------------ #
#  Notion text helpers                                                #
# ------------------------------------------------------------------ #

PAGES = {}
for _f in glob.glob(os.path.join(NOTION, "*.md")):
    _t = open(_f).read()
    _title = _t.split("\n", 1)[0][len("# @title "):]
    _path = _t.split("\n", 2)[1][len("# @path "):]
    _body = _t.split("\n", 2)[2]
    PAGES[os.path.basename(_f)[:-3]] = dict(title=_title, path=_path, body=_body)


def page(*ids):
    """Concatenate one or more Notion pages, dropping the yaml block and top heading."""
    out = []
    for pid in ids:
        b = PAGES[pid]["body"]
        b = re.sub(r"```yaml.*?```\n*", "", b, flags=re.S)
        b = re.sub(r"^# .*\n", "", b, flags=re.M)
        out.append(b)
    return clean("\n\n".join(out))


def clean(t):
    t = re.sub(r"!\\\[\\\]\\\[image\d+\\\]", "", t)
    t = re.sub(r"\[(\w+)\.(\w+)\]\(http://[^)]*\)", r"\1. \2", t)  # Notion turned "word.Word" into links
    t = re.sub(r"\\([\[\]$*|_#])", r"\1", t)
    t = t.replace("<br />", "<br>")
    return t


def inline(s):
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"<b>", "<strong>", s).replace("</b>", "</strong>")
    s = re.sub(r"<i>", "<em>", s).replace("</i>", "</em>")
    s = re.sub(r"(?<![*\w])\*(?!\s)([^*]+?)(?<!\s)\*(?![*\w])", r"<em>\1</em>", s)
    return s


def to_html(text):
    """Notion's markdown flavour (with inline HTML) to Foundry description HTML."""
    lines, out, i = text.strip("\n").split("\n"), [], 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            i += 1
            continue
        m = re.match(r"(#{1,6})\s+(.*)", line)
        if m:
            lvl = min(len(m.group(1)) + 1, 6)
            out.append(f"<h{lvl}>{inline(m.group(2))}</h{lvl}>")
            i += 1
        elif re.match(r"\s*- ", line):
            block = []
            while i < len(lines) and (re.match(r"\s*- ", lines[i]) or (lines[i].startswith("  ") and lines[i].strip())
                                      or (not lines[i].strip() and i + 1 < len(lines) and lines[i + 1].startswith("  "))):
                block.append(lines[i])
                i += 1
            out.append(list_html(block))
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in re.split(r"(?<!\\)\|", lines[i].strip())[1:-1]]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells if c):
                    rows.append(cells)
                i += 1
            if not rows:
                continue
            head, body = rows[0], rows[1:]
            t = "<table><thead><tr>" + "".join(f"<th>{inline(c)}</th>" for c in head) + "</tr></thead><tbody>"
            t += "".join("<tr>" + "".join(f"<td>{inline(c)}</td>" for c in r) + "</tr>" for r in body)
            out.append(t + "</tbody></table>")
        else:
            para = [line.strip()]
            i += 1
            while i < len(lines) and lines[i].strip() and not re.match(r"\s*(- |\||#)", lines[i]):
                para.append(lines[i].strip())
                i += 1
            p = " ".join(para)
            out.append(inline(p) if p.startswith("<p>") else f"<p>{inline(p)}</p>")
    return "".join(out)


def list_html(block):
    items = []  # (depth, html)
    for raw in block:
        if not raw.strip():
            continue
        depth = (len(raw) - len(raw.lstrip())) // 2
        s = raw.strip()
        if s.startswith("- "):
            items.append([depth, inline(s[2:])])
        elif items:
            items[-1][1] += inline(s)
    html_out, stack = "", []
    for depth, content in items:
        while stack and stack[-1] > depth:
            html_out += "</li></ul>"
            stack.pop()
        if stack and stack[-1] == depth:
            html_out += "</li><li>" + content
        else:
            html_out += "<ul><li>" + content
            stack.append(depth)
    while stack:
        html_out += "</li></ul>"
        stack.pop()
    return html_out


def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s))


OPTION_RE = re.compile(r"^<b>\s*([^<]{2,70}?)\s*(:?)\s*</b>\s*(:?)\s*")


def blocks(text):
    """Split into blank-line separated blocks, keeping indented list continuations together."""
    return [b for b in re.split(r"\n\s*\n(?!  )", text.strip()) if b.strip()]


def option_name(block):
    m = OPTION_RE.match(block.strip())
    if m and (m.group(2) or m.group(3)):
        return m.group(1).strip().rstrip(":")
    return None


def requirement(text):
    m = re.search(r"<i>\s*([^<]*?(?:Required|required|Prerequisite[^<]*))\.?\s*</i>", text)
    if m:
        return re.sub(r"\s*[Rr]equired$", "", m.group(1)).replace("Prerequisite: ", "").strip(" .")
    return ""


REF_TITLES = re.compile(r"Spell List|Spellbook|Metapotion Effects|Natural Evocations|Recipes List|Harmonic Tunes|Artisanal Imbuements|^Familiar$|Diviner's Curses|Professional Charms|Beast Companion|Animagus Form|Crafted Sorcerer")
LEVEL_OVERRIDE = {"Michelin Starred Chef": 18}
ORD = {"first": 1, "second": 2, "third": 3}


def find_level(text):
    t = strip_tags(text)
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)[ -][Ll]evel", t) or re.search(r"\b[Ll]evel (\d{1,2})\b", t)
    if m:
        return int(m.group(1))
    m = re.search(r"\bAt (first|second|third) level", t, re.I)
    return ORD[m.group(1).lower()] if m else None


def sections(text):
    """Split a page into (heading, body) sections on ## and ### headings.

    A ### heading only starts its own section when the ## section before it is a levelled feature;
    otherwise (a reference section such as a spell list) it stays part of that section."""
    out, cur = [], None
    for line in text.split("\n"):
        m = re.match(r"(#{2,3})\s+(.*)", line)
        if m and (m.group(1) == "##" or (cur and (cur["level"] is not None or cur["h"] == "###"))):
            title = strip_tags(m.group(2)).strip().rstrip(":")
            cur = dict(title=title, body="", level=LEVEL_OVERRIDE.get(title), h=m.group(1), ref=bool(REF_TITLES.search(title)))
            out.append(cur)
            continue
        if cur is None:
            cur = dict(title="", body="", level=None, h="##", ref=False)
            out.append(cur)
        cur["body"] += line + "\n"
        if cur["level"] is None and not cur["ref"] and len(strip_tags(cur["body"])) < 400:
            cur["level"] = find_level(cur["body"])
    for s in out:
        if s["ref"]:
            s["level"] = None
        elif s["level"] is None:
            s["level"] = find_level(s["body"][:500])
    return [s for s in out if s["title"] or s["body"].strip()]


# ------------------------------------------------------------------ #
#  Houses                                                             #
# ------------------------------------------------------------------ #

HOUSE_PAGE = "41a9cb8aeab5817798a5e8793f655941"
HOUSE_STYLE = {
    "Beauxbatons": dict(key="beauxbatons", school="Beauxbatons", colors=["#3d5a8c", "#c9b37e"], ink="#f4efe0", text="#2f4a78",
                        img="icons/creatures/birds/raptor-hawk-flying.webp", motto="Academy of Magic, France"),
    "Durmstrang": dict(key="durmstrang", school="Durmstrang", colors=["#6e1414", "#2b2522"], ink="#f3e6d8", text="#6e1414",
                       img="icons/magic/fire/flame-burning-fist-strike.webp", motto="Institute of the north"),
    "Uagadou": dict(key="uagadou", school="Uagadou", colors=["#b4581a", "#2f5d34"], ink="#fff1dc", text="#8a4210",
                    img="icons/magic/control/energy-stream-link-spiral-teal.webp", motto="School of Magic, Mountains of the Moon"),
    "Mahoutokoro": dict(key="mahoutokoro", school="Mahoutokoro", colors=["#b8467a", "#e0bf55"], ink="#fff3f7", text="#8f2c5b",
                        img="icons/magic/light/explosion-star-glow-blue-purple.webp", motto="School of Magic, Japan"),
    "Castelobruxo": dict(key="castelobruxo", school="Castelobruxo", colors=["#2c6e34", "#e2b93b"], ink="#f6f2dc", text="#245a2b",
                         img="icons/magic/life/heart-cross-strong-flame-green.webp", motto="School of Magic, Brazil"),
    "Koldovstoretz": dict(key="koldovstoretz", school="Koldovstoretz", colors=["#2e4a76", "#c2c9d3"], ink="#eef2f7", text="#2e4a76",
                          img="icons/magic/defensive/barrier-shield-dome-blue-purple.webp", motto="School of Magic, Russia"),
}
HOUSE_CHOICES = {  # W&S houses that offer a choice between traits
    "Gryffindor": [["Inspiring Presence", "Bravehearted"]],
    "Hufflepuff": [["Words of Encouragement", "Neg D4"], ["Steadfast Loyalty", "Kitchen Trips"]],
}


def parse_houses():
    text = page(HOUSE_PAGE)
    out = []
    for sec in sections(text):
        if not sec["title"] or sec["title"] == "Houses":
            continue
        name = sec["title"]
        bl = blocks(sec["body"])
        asi = next(b for b in bl if "Ability Score Increase" in b)
        fixed = [ABIL_KEY[w.lower()] for w in re.findall(r"(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) score", asi)]
        traits, cur, intro = [], None, []
        for b in bl:
            on = option_name(b)
            if on in ("Ability Score Increase", "Feat"):
                cur = None
                continue
            if on:
                cur = [on, OPTION_RE.sub("", b.strip(), count=1)]
                traits.append(cur)
            elif cur:
                cur[1] += "\n\n" + b
            else:
                intro.append(b)
        base = next((h for h in wnw.HOUSES if h["name"] == name or (name == "Wampus Cat" and h["key"] == "wampus")), None)
        style = dict(base) if base else dict(HOUSE_STYLE[name])
        style.update(name=name, fixed=fixed, traits=traits, note=" ".join(intro), key=style["key"])
        style["school"] = base["school"] if base else HOUSE_STYLE[name]["school"]
        out.append(style)
    return out


def build_houses(pack):
    fh = pack.folder("Hogwarts", sort=1, color="#7f0909")
    fo = pack.folder("Other Schools", sort=2, color="#2e4a76")
    fi = pack.folder("Ilvermorny", sort=3, color="#0f5257")
    ft = pack.folder("House Traits", sort=4)
    for h in parse_houses():
        folder = fh if h["school"] == "Hogwarts" else fi if h["school"] == "Ilvermorny" else fo
        owner = f"{pack.name}-{h['key']}"
        uuid = {}
        for tname, ttext in h["traits"]:
            doc = pack.item(tname, "feat", feat_system(to_html(ttext), BOOK, kind="race", requirements=h["name"], name=tname),
                            "icons/magic/symbols/star-yellow.webp", folder=ft, key=f"{h['key']}-{tname}")
            uuid[tname] = pack.uuid(doc["_id"])
        choices = HOUSE_CHOICES.get(h["name"], [])
        chosen = {n for grp in choices for n in grp}
        fixed = {a: (1 if a in h["fixed"] else 0) for a in ABIL}
        ability_line = ", ".join(ABIL[a] for a in h["fixed"])
        advs = dict([
            adv(owner, "AbilityScoreImprovement", {"points": 1, "fixed": fixed, "cap": 1, "locked": list(h["fixed"]), "recommendation": None},
                level=0, value={"type": "asi"}, name="House Ability Scores",
                hint=f"<p>Your {ability_line} scores, and one other ability score of your choice, increase by 1.</p>"),
            adv(owner, "ItemGrant", {"items": [{"uuid": uuid[t], "optional": False, "sort": 0} for t, _ in h["traits"] if t not in chosen],
                                     "optional": False, "spell": None, "sorting": "m"}, level=0, name=f"{h['name']} Traits"),
        ])
        for n, grp in enumerate(choices):
            aid, a = adv(owner, "ItemChoice", {"choices": {"0": {"count": 1, "replacement": False}}, "allowDrops": False, "type": "feat",
                                               "pool": [{"uuid": uuid[t], "sort": 0} for t in grp], "spell": None,
                                               "restriction": {"type": "", "subtype": "", "list": [], "school": []}, "sorting": "m"},
                         value={"added": {}, "replaced": {}}, name=f"{' or '.join(grp)}", key=str(n))
            advs[aid] = a
        body = f"<p><em>{BOOK} house ({h['school']}).</em></p>"
        body += f"<p><strong>Ability Score Increase.</strong> Your {ability_line} scores, and one other ability score of your choice, increase by 1.</p>"
        if h["note"]:
            body += to_html(h["note"])
        for tname, ttext in h["traits"]:
            body += to_html(f"<b>{tname}.</b> {ttext}")
        body += "<p><strong>Feat.</strong> You gain one feat of your choice.</p>"
        system = {
            "description": {"value": body, "chat": ""}, "source": source(BOOK), "identifier": slug(h["name"]),
            "advancement": advs, "type": {"value": "humanoid", "custom": "", "subtype": "human"},
            "movement": {"units": None, "hover": False, "speeds": {"walk": "30"}, "ignoredDifficultTerrain": []},
            "senses": {"units": None, "special": "", "ranges": {"darkvision": None, "blindsight": None, "tremorsense": None, "truesight": None}}
        }
        flags = {"kind": "house", "house": h["key"], "school": h["school"], "colors": h["colors"], "ink": h["ink"], "text": h["text"],
                 "motto": h.get("motto", ""), "book": "ws", "traits": [[t, strip_tags(d)[:400]] for t, d in h["traits"]]}
        pack.item(h["name"], "race", system, h["img"], folder=folder, flags=flags, key=f"house-{h['key']}")


# ------------------------------------------------------------------ #
#  Casting styles                                                     #
# ------------------------------------------------------------------ #

SORCERER_PAGE = "41a9cb8aeab5813797a9dc0154ebfdb9"
STYLE_PAGES = {"willpower": "41a9cb8aeab58151a247fe6b92c08d91", "technique": "41a9cb8aeab581cb84e1f51ee4f10464",
               "intellect": "41a9cb8aeab58161bb1ec06d88e89241", "vigor": "41a9cb8aeab581e99d21ce5b727c49f8"}
SKILLS = {"Athletics": "ath", "Acrobatics": "acr", "Deception": "dec", "Intimidation": "itm", "History of Magic": "his",
          "Magical Creatures": "mcr", "Persuasion": "per", "Sleight of Hand": "slt", "Survival": "sur", "Herbology": "her",
          "Magical Theory": "mth", "Insight": "ins", "Perception": "prc", "Potion-Making": "pot", "Potion-making": "pot",
          "Potion Making": "pot", "Stealth": "ste", "Investigation": "inv", "Medicine": "med", "Muggle Studies": "mug",
          "Performance": "prf"}
WS_STYLES = [
    dict(key="willpower", name="Willpower", hd="d10", ability="cha", saves=["con", "cha"], img="icons/magic/fire/flame-burning-fist-strike.webp",
         skills=["ath", "acr", "dec", "itm", "his", "mcr", "per", "slt", "sur"]),
    dict(key="technique", name="Technique", hd="d6", ability="wis", saves=["dex", "wis"], img="icons/magic/control/silhouette-hold-beam-blue.webp",
         skills=["acr", "her", "mth", "ins", "prc", "pot", "slt", "ste"]),
    dict(key="intellect", name="Intellect", hd="d8", ability="int", saves=["int", "wis"], img="icons/sundries/books/book-embossed-blue.webp",
         skills=["acr", "her", "mth", "ins", "inv", "mcr", "his", "med", "mug", "sur"]),
    dict(key="vigor", name="Vigor", hd="d12", ability="con", saves=["str", "con"], img="icons/magic/life/heart-cross-strong-flame-green.webp",
         skills=["ath", "acr", "dec", "ste", "mcr", "med", "sur", "itm", "prf"]),
]
# The W&S progression tables are images in Notion, so the standard sorcerer numbers are used.
SP = [0] + list(range(2, 21))
MM = [0, 0, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4]
SKIP_FEATURES = ("Font of Magic, Metamagic",)


def style_features(key):
    text = page(STYLE_PAGES[key])
    feats_text = text.split("### Features", 1)[1] if "### Features" in text else text
    feats, cur = [], None
    for b in blocks(feats_text):
        m = re.match(r"^<b>\s*([^<]{2,70}?)\s*:?\s*</b>\s*:?\s*(<br>)?", b.strip())
        if m:
            cur = [m.group(1).strip().rstrip(":"), b.strip()[m.end():]]
            feats.append(cur)
        elif cur:
            cur[1] += "\n\n" + b
    out = []
    for name, body in feats:
        if name.startswith(SKIP_FEATURES):
            continue
        m = re.match(r"\s*(?:At|Starting at|Beginning at|When you reach) (\d+)(?:st|nd|rd|th) level", strip_tags(body), re.I)
        out.append((name.replace("Metamagic: ", ""), body, int(m.group(1)) if m else 1))
    return out


def sorcerer_parts():
    secs = {s["title"]: s["body"] for s in sections(page(SORCERER_PAGE))}
    font = secs["Font of Magic"] + "\n\n" + secs.get("Creating Spell Slots", "")
    meta = []
    for line in secs["Metamagic"].split("\n"):
        m = re.match(r"- <b>([^<]+?)\.</b>\s*(.*)", line)
        if m:
            meta.append([m.group(1), m.group(2)])
        elif line.startswith("  - ") and meta:
            meta[-1][1] += "\n\n" + line.strip()[2:]
    return font, meta


def ws_style_table(s):
    lines = ["| Level | Prof. | Sorcery Points | Metamagic | Features |", "| --- | --- | --- | --- | --- |"]
    for lvl in range(1, 21):
        f = list(s["levels"].get(lvl, []))
        if lvl in (4, 8, 12, 16, 19):
            f.append("Ability Score Improvement")
        lines.append(f"| {wnw.ordinal(lvl)} | +{2 + (lvl - 1) // 4} | {SP[lvl - 1] or '-'} | {MM[lvl - 1] or '-'} | {', '.join(f) or '-'} |")
    return "\n".join(lines)


def build_styles(pack):
    f_styles = pack.folder("Casting Styles", sort=1)
    f_feat = pack.folder("Casting Style Features", sort=2)
    f_meta = pack.folder("Metamagic", sort=3)
    font, meta = sorcerer_parts()
    common = {}
    doc = pack.item("Font of Magic", "feat", feat_system(to_html(font), BOOK, kind="class", requirements="Casting Style", name="Font of Magic"),
                    "icons/magic/time/hourglass-tilted-glowing-gold.webp", folder=f_feat, key="ws-font")
    common["Font of Magic"] = pack.uuid(doc["_id"])
    doc = pack.item("Metamagic", "feat", feat_system(to_html("At 3rd level, you gain the ability to twist your spells to suit your needs. You gain two Metamagic options of your choice. You gain another one at 10th and 17th level.\n\nYou can use only one Metamagic option on a spell when you cast it, unless otherwise noted."),
                                                   BOOK, kind="class", requirements="Casting Style", name="Metamagic"),
                    "icons/magic/symbols/runes-star-pentagon-blue.webp", folder=f_feat, key="ws-metamagic")
    common["Metamagic"] = pack.uuid(doc["_id"])
    meta_uuids = []
    for name, text in meta:
        doc = pack.item(name, "feat", feat_system(to_html(text), BOOK, kind="class", subtype="metamagic", requirements="Metamagic", name=name),
                        "icons/magic/symbols/runes-star-pentagon-blue.webp", folder=f_meta, key=f"ws-meta-{name}")
        meta_uuids.append(pack.uuid(doc["_id"]))

    for s in WS_STYLES:
        owner = f"{pack.name}-style-{s['key']}"
        feats = style_features(s["key"])
        s["levels"] = {1: ["Spellcasting", "School of Magic"], 2: ["Font of Magic"], 3: ["Metamagic"]}
        by_level = {}
        for name, body, lvl in feats:
            doc = pack.item(name, "feat", feat_system(to_html(body), BOOK, kind="class", requirements=f"{s['name']} caster", name=name),
                            s["img"], folder=f_feat, key=f"ws-{s['key']}-{name}")
            by_level.setdefault(lvl, []).append(pack.uuid(doc["_id"]))
            s["levels"].setdefault(lvl, []).append(name)
        by_level.setdefault(2, []).append(common["Font of Magic"])
        by_level.setdefault(3, []).append(common["Metamagic"])
        advs = {}
        def add(pair):
            advs[pair[0]] = pair[1]
        add(adv(owner, "HitPoints", {}, name="", key="hp"))
        add(adv(owner, "Trait", {"mode": "default", "allowReplacements": False, "grants": [f"saves:{a}" for a in s["saves"]], "choices": []},
                level=1, value={"chosen": []}, name="Saving Throw Proficiencies", classRestriction="primary"))
        add(adv(owner, "Trait", {"mode": "default", "allowReplacements": False, "grants": [],
                                 "choices": [{"count": 2, "pool": [f"skills:{k}" for k in s["skills"]]}]},
                level=1, value={"chosen": []}, name="Skill Proficiencies", key="skills", classRestriction="primary"))
        for lvl, uuids in sorted(by_level.items()):
            add(adv(owner, "ItemGrant", {"items": [{"uuid": u, "optional": False, "sort": 0} for u in uuids],
                                         "optional": False, "spell": None, "sorting": "m"}, level=lvl, name="Casting Style Features"))
        add(adv(owner, "Subclass", {}, level=1, value={"document": None, "uuid": None}, name="School of Magic", classRestriction=""))
        for lvl in (4, 8, 12, 16, 19):
            add(adv(owner, "AbilityScoreImprovement", {"points": 2, "fixed": {a: 0 for a in ABIL}, "cap": 2, "locked": [], "recommendation": None},
                    level=lvl, value={"type": "asi"}))
        add(adv(owner, "ItemChoice", {"choices": {"3": {"count": 2, "replacement": False}, "10": {"count": 1, "replacement": False},
                                                  "17": {"count": 1, "replacement": False}}, "allowDrops": True, "type": "feat",
                                      "pool": [{"uuid": u, "sort": 0} for u in meta_uuids], "spell": None,
                                      "restriction": {"type": "class", "subtype": "metamagic", "list": [], "school": []}, "sorting": "a"},
                value={"added": {}, "replaced": {}}, name="Metamagic Options", key="metamagic"))
        add(wnw.scale(owner, "sorcery-points", "Sorcery Points", SP))
        add(wnw.scale(owner, "metamagic", "Metamagic Known", MM))

        page_text = page(STYLE_PAGES[s["key"]])
        pre = page_text.split("### Features", 1)[0]
        pre = re.sub(r"^##\s+Class Features\s*\n", "", pre, flags=re.M)
        body = to_html(pre) + to_html(f"### The {s['name']} Caster\n\n" + ws_style_table(s))
        body += "<p><em>The Notion progression table for this style is an image, so sorcery points and metamagic follow the standard sorcerer progression. Adjust the Sorcery Points scale on the class if your table differs. Font of Magic in Witches &amp; Snitches recovers on a short rest.</em></p>"
        system = {
            "description": {"value": body, "chat": ""}, "source": source(BOOK), "identifier": s["key"], "levels": 1,
            "advancement": advs, "spellcasting": {"progression": "full", "ability": s["ability"], "preparation": {"formula": ""}},
            "wealth": "", "primaryAbility": {"value": [s["ability"]], "all": True},
            "hd": {"denomination": s["hd"], "spent": 0, "additional": ""}, "properties": [], "startingEquipment": []
        }
        pack.item(s["name"], "class", system, s["img"], folder=f_styles,
                  flags={"kind": "castingStyle", "style": s["key"], "book": "ws", "sorceryRecovery": "short"}, key=f"style-{s['key']}")


# ------------------------------------------------------------------ #
#  Subclasses                                                         #
# ------------------------------------------------------------------ #

SUBCLASSES = [
    ("Alchemist", ["41a9cb8aeab58157b8bacc010c9b907e"], "icons/tools/laboratory/alembic-glass-ball-blue.webp"),
    ("Arithmancy & Runes", ["41a9cb8aeab581b59fbed86ee79d1f89", "41a9cb8aeab581a28591c1d12f0eb18f"], "icons/sundries/scrolls/scroll-runed-brown-purple.webp"),
    ("Artisan", ["41a9cb8aeab58144bcb5f6dc9ebc1e66", "41a9cb8aeab58166bc8bf1ed6da088c0", "41a9cb8aeab58146bc5ecde8e826ca37"], "icons/tools/hand/shovel-spade-steel-grey.webp"),
    ("Astronomy", ["41a9cb8aeab5815a92e3f14675178160"], "icons/tools/navigation/spyglass-telescope-brass.webp"),
    ("Charms", ["41a9cb8aeab581539197e9af70805be0"], "icons/magic/light/explosion-star-glow-blue-purple.webp"),
    ("Culinarian", ["41a9cb8aeab58128af56f2acdcfd610a", "41a9cb8aeab58118ae5df9f9537b6d38"], "icons/magic/fire/flame-burning-hand-orange.webp"),
    ("Dark Arts", ["41a9cb8aeab581abb2f0d72af9355927"], "icons/magic/unholy/hand-weapon-glow-black-green.webp"),
    ("Defender", ["41a9cb8aeab58179b5fede7e0b32957d"], "icons/magic/defensive/shield-barrier-glowing-blue.webp"),
    ("Divinations", ["41a9cb8aeab58181ad4fd500bec3fc89"], "icons/magic/perception/orb-crystal-ball-scrying-blue.webp"),
    ("Ghoul Studies and Ancient Studies", ["41a9cb8aeab58166b162f7da52b03471"], "icons/magic/unholy/silhouette-evil-horned-giant.webp"),
    ("Grim Diviner", ["41a9cb8aeab581aaa660cda491878fa5", "41a9cb8aeab5815fb215f526cd4a3614"], "icons/magic/unholy/orb-glowing-purple.webp"),
    ("Healing", ["41a9cb8aeab581d58311fb17bbfba2b3"], "icons/magic/life/cross-worn-green.webp"),
    ("Herbology & Potions", ["41a9cb8aeab58110ab78f6f262c132f1", "41a9cb8aeab581648719c63e08a17db6"], "icons/tools/laboratory/alembic-glass-ball-blue.webp"),
    ("Historian", ["41a9cb8aeab5816a95e1f998b15c5e08"], "icons/sundries/books/book-stack.webp"),
    ("Jinxes, Hexes, and Curses", ["41a9cb8aeab58153800ee8ef567f6b08"], "icons/magic/unholy/hand-weapon-glow-black-green.webp"),
    ("Magizoology", ["41a9cb8aeab581a2aa9ac75a155f7c65", "41a9cb8aeab5815aa581c37b907ce04d"], "icons/creatures/abilities/dragon-fire-breath-orange.webp"),
    ("Necromantic Healer", ["41a9cb8aeab581eb99b6df6f6a60cbbc"], "icons/magic/unholy/orb-glowing-purple.webp"),
    ("Obscurial Magic", ["41a9cb8aeab58126b3e1d396f372097e"], "icons/magic/unholy/silhouette-evil-horned-giant.webp"),
    ("Quidditch", ["41a9cb8aeab5810c82aff184e19f537a"], "icons/magic/movement/trail-streak-zigzag-yellow.webp"),
    ("Transfigurations", ["41a9cb8aeab581898793cf9a0507059a", "41a9cb8aeab5813b9ee7cb3faf0b4160"], "icons/magic/control/energy-stream-link-spiral-teal.webp"),
    ("Trickery", ["41a9cb8aeab581aeb116ceea1caa5992"], "icons/tools/hand/lockpicks-steel-grey.webp"),
]
CHOICE_WORDS = re.compile(r"one of the following|your choice|choose one|may choose|can choose|choose either|pick either|following features|following options|you may also choose", re.I)


def parse_subclass(name, ids):
    text = page(*ids)
    feats, refs = [], []
    for sec in sections(text):
        if not sec["title"] or sec["title"] == name:
            continue
        if sec["level"] is None:
            refs.append(sec)
            continue
        bl = blocks(sec["body"])
        intro, options, cur = [], [], None
        for b in bl:
            on = option_name(b)
            if on:
                cur = [on, OPTION_RE.sub("", b.strip(), count=1)]
                options.append(cur)
            elif cur:
                cur[1] += "\n\n" + b
            else:
                intro.append(b)
        intro_text = "\n\n".join(intro)
        plain = strip_tags(intro_text)
        optional = bool(re.search(r"in place of an Ability Score Improvement", plain, re.I))
        cut = CHOICE_WORDS.search(plain)
        pre = plain[:cut.start()] if cut else plain
        granted = [o for o in options if re.search(re.escape(o[0]), pre, re.I)] if options else []
        choices = [o for o in options if o not in granted]
        # Keep the section's own rules text as a feature when it says more than "choose one of the following".
        keep = [x for x in re.split(r"(?<=[.!?])\s+", plain) if x.strip()
                and not CHOICE_WORDS.search(x) and not re.search(r"in place of an Ability Score", x, re.I)]
        rest = re.sub(r"^(At|Starting at|Beginning at|When you reach) \w+ [Ll]evel,?\s*", "", " ".join(keep)).strip()
        own = intro_text if (len(rest) > 25 and not all(re.search(re.escape(o[0]), rest, re.I) for o in granted or [["\x00"]])) else ""
        if not options:
            own, granted = sec["body"], []
        feats.append(dict(title=sec["title"], level=sec["level"], optional=optional, own=own,
                          granted=granted, choices=choices))
    return feats, refs


def build_subclasses(pack):
    f_root = pack.folder("Schools of Magic", sort=4)
    f_feat_root = pack.folder("School of Magic Features", sort=5)
    f_ref_root = pack.folder("School References", sort=6)
    for name, ids, img in SUBCLASSES:
        feats, refs = parse_subclass(name, ids)
        f_feat = pack.folder(name, parent="School of Magic Features")
        key = slug(name)
        ref_links = []
        if refs:
            f_ref = pack.folder(name, parent="School References")
            for r in refs:
                doc = pack.item(r["title"], "feat", feat_system(to_html(r["body"]), BOOK, kind="", requirements=name, name=r["title"]),
                                "icons/sundries/books/book-open-purple.webp", folder=f_ref, key=f"ws-ref-{key}-{r['title']}")
                ref_links.append(f"@UUID[{pack.uuid(doc['_id'])}]{{{r['title']}}}")

        def mk(fname, ftext, lvl, group):
            req = requirement(ftext)
            desc = f"<p><em>{group}, {wnw.ordinal(lvl)}-level {name} feature.</em></p>" + to_html(ftext)
            doc = pack.item(fname, "feat", feat_system(desc, BOOK, kind="class", requirements=req or name, name=fname),
                            img, folder=f_feat, key=f"ws-{key}-{group}-{fname}")
            return pack.uuid(doc["_id"])

        plan, summary = [], []
        for f in feats:
            g_uuids = []
            if f["own"]:
                g_uuids.append(mk(f["title"], f["own"], f["level"], f["title"]))
            g_uuids += [mk(o[0], o[1], f["level"], f["title"]) for o in f["granted"]]
            c_uuids = [mk(o[0], o[1], f["level"], f["title"]) for o in f["choices"]]
            plan.append((f, g_uuids, c_uuids))
            line = f"**{f['title']} ({wnw.ordinal(f['level'])} level{', optional in place of an ASI or feat' if f['optional'] else ''}).**"
            parts = []
            if f["granted"]:
                parts.append("You gain " + ", ".join(o[0] for o in f["granted"]) + ".")
            if f["choices"]:
                parts.append(("Choose one: " if len(f["choices"]) > 1 else "") + ", ".join(o[0] for o in f["choices"]) + ".")
            summary.append(f"<p>{inline(line)} {' '.join(parts) or ''}</p>")

        body = f"<p><em>{BOOK} School of Magic.</em></p><h3>Features</h3>" + "".join(summary)
        if ref_links:
            body += "<h3>References</h3><ul>" + "".join(f"<li>{l}</li>" for l in ref_links) + "</ul>"
        first = next((p for p in plan if p[0]["level"] == 1), None)

        for style in WS_STYLES:
            owner = f"{pack.name}-school-{key}-{style['key']}"
            advs = {}
            for f, g_uuids, c_uuids in plan:
                tag = f"{f['title']}-{f['level']}"
                if f["optional"]:
                    items = g_uuids + c_uuids
                    aid, a = adv(owner, "ItemGrant", {"items": [{"uuid": u, "optional": True, "sort": 0} for u in items],
                                                      "optional": True, "spell": None, "sorting": "m"},
                                 level=f["level"], name=f["title"], key=tag,
                                 hint="<p>Optional: take this instead of an Ability Score Improvement or feat.</p>")
                    advs[aid] = a
                    continue
                if g_uuids:
                    aid, a = adv(owner, "ItemGrant", {"items": [{"uuid": u, "optional": False, "sort": 0} for u in g_uuids],
                                                      "optional": False, "spell": None, "sorting": "m"}, level=f["level"], name=f["title"], key=tag)
                    advs[aid] = a
                if len(c_uuids) == 1:
                    aid, a = adv(owner, "ItemGrant", {"items": [{"uuid": c_uuids[0], "optional": False, "sort": 0}],
                                                      "optional": False, "spell": None, "sorting": "m"}, level=f["level"], name=f["title"], key=tag + "-1")
                    advs[aid] = a
                elif c_uuids:
                    aid, a = adv(owner, "ItemChoice", {
                        "choices": {str(f["level"]): {"count": 1, "replacement": False}}, "allowDrops": False, "type": "feat",
                        "pool": [{"uuid": u, "sort": 0} for u in c_uuids], "spell": None,
                        "restriction": {"type": "", "subtype": "", "list": [], "school": []}, "sorting": "m"},
                        value={"added": {}, "replaced": {}}, name=f["title"], key=tag + "-choice")
                    advs[aid] = a
            if style["key"] == "intellect" and first and len(first[2]) > 1:
                aid, a = adv(owner, "ItemChoice", {
                    "choices": {"3": {"count": 1, "replacement": False}}, "allowDrops": False, "type": "feat",
                    "pool": [{"uuid": u, "sort": 0} for u in first[2]], "spell": None,
                    "restriction": {"type": "", "subtype": "", "list": [], "school": []}, "sorting": "m"},
                    value={"added": {}, "replaced": {}}, name="Diverse Studies",
                    hint="<p>Take a 1st-level option you didn't choose before.</p>", key="diverse")
                advs[aid] = a
            system = {"description": {"value": body, "chat": ""}, "source": source(BOOK), "identifier": key,
                      "classIdentifier": style["key"], "advancement": advs,
                      "spellcasting": {"progression": "none", "ability": "", "preparation": {"formula": ""}}}
            sub = pack.folder(f"For {style['name']} casters", parent="Schools of Magic")
            pack.item(name, "subclass", system, img, folder=sub,
                      flags={"kind": "school", "school": key, "book": "ws"}, key=f"school-{key}-{style['key']}")


# ------------------------------------------------------------------ #
#  Backgrounds                                                        #
# ------------------------------------------------------------------ #

BACKGROUNDS = ["41a9cb8aeab5818b8005dfbcce9c4420", "41a9cb8aeab5812cbb1cd1877f391644", "41a9cb8aeab581dd8bd8d14e8634ea21",
               "41a9cb8aeab5811ebd29fa27299087eb", "41a9cb8aeab581c58be0c5b836918ff2", "41a9cb8aeab581a59331e87654dd1b5f",
               "41a9cb8aeab58158a4d9ee06db7f4849", "41a9cb8aeab581718dcdd9a02c9aa282", "41a9cb8aeab58191ace2d277e86609f7",
               "41a9cb8aeab581c78019fe2b8c0ab458", "41a9cb8aeab581f39ecadca23f1c2a8b", "41a9cb8aeab58187a568cb2797055793",
               "41a9cb8aeab5817d8b8dd2074a425dd9", "41a9cb8aeab5814aa92fdf33e342852f", "41a9cb8aeab581d881e9fbb2377d248f",
               "41a9cb8aeab581ca941ef88ed9f19a6e", "41a9cb8aeab581a5904ad2ead589065a"]


def build_backgrounds(pack):
    f_bg = pack.folder("Backgrounds", sort=1)
    f_ft = pack.folder("Background Features", sort=2)
    for pid in BACKGROUNDS:
        name = PAGES[pid]["title"]
        text = page(pid)
        m = re.search(r"<b>Skill Proficiencies:</b>\s*([^\n]+)", text)
        skills = [SKILLS[s.strip()] for s in m.group(1).split(",")] if m else []
        fm = (re.search(r"<b>(?:Background )?Feature:\s*</b>\s*(?:<i><b>|<b>)?([^<]+?)(?:</b></i>|</b>)?(?:<br>)\s*(.*)", text, re.S)
              or re.search(r"<b>(?:Background )?Feature:\s*([^<]+?)</b>\s*<br>\s*(.*)", text, re.S))
        fname, ftext = (fm.group(1).replace("Feature:", "").strip(), fm.group(2).strip()) if fm else (f"{name} Feature", "")
        fdoc = pack.item(fname, "feat", feat_system(to_html(ftext), BOOK, kind="background", requirements=name, name=fname),
                         "icons/magic/symbols/star-yellow.webp", folder=f_ft, key=f"ws-bgf-{name}")
        owner = f"{pack.name}-bg-{slug(name)}"
        advs = dict([
            adv(owner, "Trait", {"mode": "default", "allowReplacements": False, "grants": [f"skills:{k}" for k in skills], "choices": []},
                level=0, value={"chosen": []}, name="Skill Proficiencies"),
            adv(owner, "ItemGrant", {"items": [{"uuid": pack.uuid(fdoc["_id"]), "optional": False, "sort": 0}],
                                     "optional": False, "spell": None, "sorting": "m"}, level=0, name="Background Feature"),
        ])
        desc = to_html(re.sub(r"<b>(?:Background )?Feature:.*", "", text, flags=re.S)) + f"<p><strong>Feature: {fname}.</strong> {inline(ftext)}</p>"
        system = {"description": {"value": desc, "chat": ""}, "source": source(BOOK), "identifier": slug(name),
                  "advancement": advs, "startingEquipment": [], "wealth": ""}
        pack.item(name, "background", system, "icons/sundries/books/book-embossed-jewel-silver-green.webp", folder=f_bg,
                  flags={"kind": "background", "book": "ws"}, key=f"ws-bg-{name}")


# ------------------------------------------------------------------ #
#  Feats                                                              #
# ------------------------------------------------------------------ #

INNATE = ["41a9cb8aeab581ea8874e0458d512ffd", "41a9cb8aeab5813586b1e0c2e6c5a59b"]
STANDARD = ["41a9cb8aeab5815b813bdd60738f91fa", "41a9cb8aeab5813090afde4077f1cbd4", "41a9cb8aeab5819c9658c4eeaaef9696"]


def build_feats(pack):
    for label, ids, subtype, icon, sort in (("Innate Feats", INNATE, "origin", "icons/magic/symbols/question-stone-yellow.webp", 1),
                                           ("Standard Feats", STANDARD, "general", "icons/magic/symbols/star-solid-gold.webp", 2)):
        folder = pack.folder(label, sort=sort)
        for sec in sections(page(*ids)):
            if not sec["title"] or sec["title"] in ("Innate Feats", "Standard Feats"):
                continue
            body = sec["body"]
            if sec["h"] == "###" or not body.strip():
                continue
            title = sec["title"].rstrip(":")
            req = requirement(body)
            extra = "<p><em>Innate feat: taken at 1st level.</em></p>" if subtype == "origin" else ""
            pack.item(title, "feat", feat_system(extra + to_html(body), BOOK, kind="feat", subtype=subtype, requirements=req, name=title),
                      icon, folder=folder, flags={"book": "ws"}, key=f"ws-feat-{title}")


def build():
    houses = Pack("ws-houses")
    build_houses(houses)
    classes = Pack("ws-classes")
    build_styles(classes)
    build_subclasses(classes)
    backgrounds = Pack("ws-backgrounds")
    build_backgrounds(backgrounds)
    feats = Pack("ws-feats")
    build_feats(feats)
    return [houses, classes, backgrounds, feats]
