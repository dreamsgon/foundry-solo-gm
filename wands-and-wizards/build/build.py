"""Build every compendium pack: python3 build.py && node compile.mjs"""
import os, shutil, sys
sys.path.insert(0, os.path.dirname(__file__))
from lib import Pack
import wnw

ROOT = os.path.join(os.path.dirname(__file__), "src")
shutil.rmtree(ROOT, ignore_errors=True)

houses = Pack("wnw-houses")
fh = houses.folder("Hogwarts", sort=1, color="#7f0909"); fi = houses.folder("Ilvermorny", sort=2, color="#0f5257")
ft = houses.folder("House Traits", sort=3)
for h in wnw.HOUSES:
    wnw.house_item(houses, h, wnw.BOOK, fh if h["school"] == "Hogwarts" else fi, ft)

classes = Pack("wnw-classes")
wnw.build_styles(classes)
wnw.build_schools(classes)

equipment = Pack("wnw-equipment")
wnw.build_equipment(equipment)

feats = Pack("wnw-feats")
wnw.build_feats(feats)
wnw.build_corruption(feats)

import spells
packs = [houses, classes, equipment, feats] + spells.build()
try:
    import ws
    packs += ws.build()
    import ws_spells
    packs.append(ws_spells.build([sp["name"] for sp in spells.parse_spells()]))
except ImportError:
    pass

import extras
extras.build_wand_traits(feats)
extras.build_variant_feats(feats)
print("5e equivalents added:", extras.add_equivalents(packs))
packs += [extras.RawPack("wnw-creatures", extras.build_pets()), extras.RawPack("wnw-rules", extras.build_journal())]

for p in packs:
    p.write(ROOT)
    print(p.name, len(p.docs))

import homebrew
hb = homebrew.build()
import campaign
hb += campaign.build(hb)
for p in hb:
    p.write(ROOT)
    print(p.name, len(p.docs))
