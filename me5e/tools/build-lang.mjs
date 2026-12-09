// Builds lang/en-powers.json: dnd5e's English strings with "Spell" terms renamed to ME5e "Power" terms.
// Usage: node tools/build-lang.mjs <path to dnd5e lang/en.json>
import fs from "node:fs";
const src = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const RULES = [
  [/Pact Magic/g, "Pact Powers"], [/pact magic/g, "pact powers"],
  [/Spellcasting/g, "Powercasting"], [/spellcasting/g, "powercasting"],
  [/Spellcaster/g, "Powercaster"], [/spellcaster/g, "powercaster"],
  [/Spellbook/g, "Powers"], [/spellbook/g, "powers"],
  [/\bSpell(s?)\b/g, "Power$1"], [/\bspell(s?)\b/g, "power$1"],
  [/\bSPELL(S?)\b/g, "POWER$1"]
];
let count = 0;
function walk(o) {
  if ( typeof o === "string" ) {
    if ( o.includes("{") && /\{[^}]*pell/i.test(o) ) {
      // Leave format placeholders intact: only rename text outside braces.
      return o.split(/(\{[^}]*\})/).map((part, i) => i % 2 ? part : rename(part)).join("");
    }
    return rename(o);
  }
  if ( o && typeof o === "object" ) {
    const out = {};
    for ( const [k, v] of Object.entries(o) ) {
      const r = walk(v);
      if ( r !== undefined ) out[k] = r;
    }
    return Object.keys(out).length ? out : undefined;
  }
}
function rename(s) {
  let r = s;
  for ( const [re, to] of RULES ) r = r.replace(re, to);
  if ( r === s ) return undefined;
  count++;
  return r;
}
const out = walk(src) ?? {};
fs.writeFileSync(new URL("../lang/en-powers.json", import.meta.url), JSON.stringify(out, null, 2) + "\n");
console.log(`renamed ${count} strings`);
