"""Helpers for building Foundry compendium source documents for Wands & Wizards."""
import hashlib, html, json, os, re

MODULE = "wands-and-wizards"
CORE_VERSION = "14.371"
SYSTEM_VERSION = "6.1.2"
ALNUM = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"


def make_id(*parts):
    """Deterministic 16-character Foundry id."""
    h = int(hashlib.sha256("|".join(parts).encode()).hexdigest(), 16)
    out = ""
    for _ in range(16):
        h, r = divmod(h, 62)
        out += ALNUM[r]
    return out


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def inline(s):
    s = html.escape(s, quote=False)
    s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
    s = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])", r"<em>\1</em>", s)
    return s


def md(text):
    """Very small markdown subset to HTML: paragraphs, - lists (two levels), | tables |, ### headings."""
    out, lines = [], text.strip("\n").split("\n")
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            i += 1
            continue
        if line.startswith("#"):
            level = min(len(line) - len(line.lstrip("#")) + 1, 5)
            out.append(f"<h{level}>{inline(line.lstrip('#').strip())}</h{level}>")
            i += 1
        elif line.lstrip().startswith("- "):
            items = []
            while i < len(lines) and lines[i].lstrip().startswith("- "):
                raw = lines[i]
                depth = (len(raw) - len(raw.lstrip())) // 2
                content = inline(raw.lstrip()[2:])
                if depth and items:
                    items[-1][1].append(content)
                else:
                    items.append([content, []])
                i += 1
            parts = []
            for content, subs in items:
                sub = "<ul>" + "".join(f"<li>{s}</li>" for s in subs) + "</ul>" if subs else ""
                parts.append(f"<li>{content}{sub}</li>")
            out.append("<ul>" + "".join(parts) + "</ul>")
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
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
            out.append(f"<p>{inline(' '.join(para))}</p>")
    return "".join(out)


def stats():
    return {"coreVersion": CORE_VERSION, "systemId": "dnd5e", "systemVersion": SYSTEM_VERSION,
            "createdTime": 1797000000000, "modifiedTime": 1797000000000, "lastModifiedBy": "wnwbuilder000000"}


def source(book):
    return {"custom": "", "book": book, "page": "", "license": "", "rules": "2014"}


class Pack:
    def __init__(self, name):
        self.name, self.docs, self.folders = name, [], {}

    def folder(self, name, parent=None, color="#3b2a1a", sort=0):
        key = (name, parent)
        if key not in self.folders:
            fid = make_id(self.name, "folder", name, parent or "")
            self.folders[key] = fid
            self.docs.append({
                "_id": fid, "_key": f"!folders!{fid}", "name": name, "type": "Item",
                "folder": self.folders.get(parent) if parent else None, "sorting": "a", "sort": sort,
                "color": color, "description": "", "flags": {}, "_stats": stats()
            })
        return self.folders[key]

    def uuid(self, _id):
        return f"Compendium.{MODULE}.{self.name}.Item.{_id}"

    def item(self, name, type, system, img, folder=None, flags=None, key=None, effects=None):
        _id = make_id(self.name, key or name, type)
        doc = {
            "_id": _id, "_key": f"!items!{_id}", "name": name, "type": type, "img": img,
            "system": system, "effects": effects or [], "folder": folder, "sort": 0,
            "ownership": {"default": 0}, "flags": {MODULE: flags} if flags else {}, "_stats": stats()
        }
        self.docs.append(doc)
        return doc

    def write(self, root):
        d = os.path.join(root, self.name)
        os.makedirs(d, exist_ok=True)
        for doc in self.docs:
            kind = "folder" if doc["_key"].startswith("!folders") else "item"
            fn = f"{kind}_{slug(doc['name'])}_{doc['_id']}.json"
            with open(os.path.join(d, fn), "w") as f:
                json.dump(doc, f, indent=1, ensure_ascii=False)


def adv(owner, kind, cfg, level=None, name="", value=None, hint="", key=None, **extra):
    aid = make_id(owner, kind, str(level), name, key or "")
    a = {"_id": aid, "type": kind, "configuration": cfg, "value": value if value is not None else {},
         "name": name, "hint": hint, "flags": {}, **extra}
    if level is not None:
        a["level"] = level
    return aid, a


def feat_system(desc, book, kind="class", subtype="", requirements="", identifier=None, name=""):
    return {
        "description": {"value": desc, "chat": ""}, "source": source(book),
        "uses": {"max": "", "spent": 0, "recovery": []},
        "type": {"value": kind, "subtype": subtype}, "requirements": requirements,
        "properties": [], "activities": {}, "advancement": {}, "identifier": identifier or slug(name)
    }
