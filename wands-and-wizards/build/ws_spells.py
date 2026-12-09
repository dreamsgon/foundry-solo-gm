"""Witches & Snitches spell lists (school of magic lists), read from the saved Notion pages, plus the few spells
that only the Harry Potter 5e character sheet describes (kept in its cell notes, saved as sheet_spells.json)."""
import difflib, json, os, re
from lib import Pack
import ws
import spells as S

BOOK = "Witches & Snitches"

# Spell list name, Notion page, folder colour.
LISTS = [
    ("Ancient Spell List", "41a9cb8aeab581a28591c1d12f0eb18f", "#6b5a2e"),
    ("Astronomic Spell List", "41a9cb8aeab5815a92e3f14675178160", "#2c3e75"),
    ("Elemental Spell List", "41a9cb8aeab5813f9472c96a4e300d15", "#a0471c"),
    ("Forbidden Spell List", "41a9cb8aeab581abb2f0d72af9355927", "#3a0f18"),
    ("Grim Spell List (Diviner's Curses)", "41a9cb8aeab5815fb215f526cd4a3614", "#40304f"),
    ("Gravetouched Spell List", "41a9cb8aeab581eb99b6df6f6a60cbbc", "#2f3b2f"),
    ("Justice Spell List", "41a9cb8aeab58179b5fede7e0b32957d", "#8a6d1f"),
    ("Magizoo Spell List", "41a9cb8aeab5815aa581c37b907ce04d", "#4f6b2a"),
    ("Trickery Spell List", "41a9cb8aeab581aeb116ceea1caa5992", "#5b2f6b"),
    ("Valiant Spell List", "41a9cb8aeab5814e9de3fe70f6c34765", "#7a2a1a"),
]
SHEET_LIST = "Extra Spells (Character Sheet)"

HEAD_RE = re.compile(r"<b>([^<]{2,60}?)</b>\s*(?:<br\s*/?>|\n\s*\n)\s*Level:", re.I)


def disc_for(school):
    s = school.lower()
    if re.search(r"jinx|hex|curse", s): return "curse"
    if "transfig" in s: return "transfiguration"
    if "heal" in s: return "healing"
    if "divin" in s: return "divination"
    return "charm"


def parse_block(name, header, rules, list_name):
    fields = {}
    for part in re.split(r"<br\s*/?>|\n", header):
        m = re.match(r"\s*([A-Za-z ]+?):\s*(.*)", ws.strip_tags(part))
        if m:
            k = m.group(1).strip().lower()
            fields["range" if k == "rage" else k] = m.group(2).strip()
    lvl = fields.get("level", "0")
    level = 0 if "cantrip" in lvl.lower() else S.ordinal_level(lvl)
    tags = fields.get("tags", "")
    casting = fields.get("casting time", "") or "1 action"
    rules = re.sub(r"<br\s*/?>", "\n\n", rules).strip()
    return dict(name=ws.strip_tags(name).strip().rstrip(":"), epithet="", disc=disc_for(fields.get("school", "")),
                level=level, ritual="ritual" in tags.lower(), casting=casting, range=fields.get("range", ""),
                duration=fields.get("duration", ""), tags=tags, rules=rules, list=list_name,
                schoolLabel=fields.get("school", ""))


def parse_list(list_name, pid):
    text = ws.PAGES[pid]["body"]
    heads = list(HEAD_RE.finditer(text))
    out = []
    for i, h in enumerate(heads):
        start = h.start()
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        chunk = text[start:end]
        # Stop at the next heading (the page may carry on with other features).
        stop = re.search(r"\n#{1,4} ", chunk)
        if stop: chunk = chunk[:stop.start()]
        # Header: from "Level:" to the first blank line after it.
        lv = chunk.index("Level:", len(h.group(0)) - 6)
        rest = chunk[lv:]
        brk = re.search(r"\n\s*\n", rest)
        header = rest[:brk.start()] if brk else rest
        rules = rest[brk.end():] if brk else ""
        out.append(parse_block(h.group(1), header, rules, list_name))
    return out


def parse_sheet_note(name, note):
    lines = note.strip().split("\n")
    if lines and lines[0].strip().lower() == name.lower(): lines = lines[1:]
    text = "\n".join(lines).strip()
    brk = re.search(r"\n\s*\n", text)
    header, rules = (text[:brk.start()], text[brk.end():]) if brk else (text, "")
    return parse_block(name, header, rules, SHEET_LIST)


def build(core_names):
    pack = Pack("ws-spells")
    folders = {name: pack.folder(name, color=color, sort=i) for i, (name, _, color) in enumerate(LISTS)}
    known = {n.lower() for n in core_names}
    by_name = {}
    for list_name, pid, _ in LISTS:
        if pid not in ws.PAGES:
            print("  missing page for", list_name)
            continue
        for s in parse_list(list_name, pid):
            key = s["name"].lower()
            if key in known: continue
            if key in by_name:
                by_name[key]["lists"].append(list_name)
                continue
            s["lists"] = [list_name]
            by_name[key] = s

    # Spells only the character sheet describes.
    sheet = json.load(open(os.path.join(os.path.dirname(__file__), "sheet_spells.json")))
    pool = list(known | set(by_name))
    extras = []
    for name, note in sheet.items():
        k = name.lower()
        if k in pool or difflib.get_close_matches(k, pool, n=1, cutoff=0.9):
            continue
        if "level:" not in note.lower():
            continue
        s = parse_sheet_note(name, note)
        s["lists"] = [SHEET_LIST]
        extras.append(s)
    if extras:
        folders[SHEET_LIST] = pack.folder(SHEET_LIST, color="#555555", sort=len(LISTS))
        for s in extras: by_name[s["name"].lower()] = s

    for s in by_name.values():
        s["list"] = " / ".join(s["lists"])
        S.make_spell(pack, s, folders[s["lists"][0]], book=BOOK if s["lists"][0] != SHEET_LIST else "Harry Potter 5e Character Sheet",
                     extra_flags={"book": "ws", "spellLists": s["lists"], "schoolOfMagic": s["lists"][0]})
    print("  ws spells:", len(by_name), "of which from the sheet:", [s["name"] for s in extras])
    return pack
