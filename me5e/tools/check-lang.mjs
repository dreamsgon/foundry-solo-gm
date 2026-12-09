// Foundry expands flat language keys into nested objects, so a key that is also the prefix of another key
// ("A.B" and "A.B.C") breaks the whole file and every string shows as its raw key. Run: node tools/check-lang.mjs
import fs from "fs";
const files = ["lang/en.json", "lang/en-powers.json"];
const keys = new Set(files.flatMap(f => Object.keys(JSON.parse(fs.readFileSync(f, "utf8")))));
const bad = [...keys].filter(k => [...keys].some(o => o.startsWith(`${k}.`)));
if ( bad.length ) { console.error("Keys that are also prefixes of other keys:", bad); process.exit(1); }
console.log(`OK: ${keys.size} keys, no prefix clashes.`);
