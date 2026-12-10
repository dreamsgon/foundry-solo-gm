/**
 * Builds the personal "delvebound-art" pack: Elder Scrolls game art for the Delvebound modules' art slots,
 * downloaded from the UESP wiki (https://en.uesp.net). The art belongs to Bethesda: keep the pack for your own
 * table and never publish it with the modules.
 *
 * Run it from the installed sheet module's folder (or from delvebound/ in this repository):
 *
 *   cd <FoundryData>/modules/delvebound-dnd5e
 *   node tools/fetch-game-art.mjs ../delvebound-art
 *
 * A second run keeps the images already saved and only fetches what is missing.
 * Then enable "Delvebound game art (personal)" in the world's module list. Needs Node 18 or newer.
 * To swap one image, replace its file in art/ and keep the name, or edit art.json.
 */
import fs from "node:fs";
import path from "node:path";
import { ART_SLOTS } from "../scripts/art.mjs";

const out = process.argv[2];
if ( !out ) {
  console.error("Usage: node tools/fetch-game-art.mjs <folder for the delvebound-art module>");
  process.exit(1);
}
const API = "https://en.uesp.net/w/api.php";
const UA = "delvebound-art-pack/1.0 (personal Foundry VTT module)";
fs.mkdirSync(path.join(out, "art"), { recursive: true });

const slots = Object.entries(ART_SLOTS).filter(([, s]) => s.source);
const titles = slots.map(([, s]) => `File:${s.source}`);
const info = {};
for ( let i = 0; i < titles.length; i += 40 ) {
  const url = `${API}?action=query&format=json&prop=imageinfo&iiprop=url&titles=${
    encodeURIComponent(titles.slice(i, i + 40).join("|"))}`;
  const data = await (await fetch(url, { headers: { "User-Agent": UA } })).json();
  const norm = Object.fromEntries((data.query.normalized ?? []).map(n => [n.to, n.from]));
  for ( const page of Object.values(data.query.pages) ) {
    if ( !page.imageinfo ) continue;
    info[norm[page.title] ?? page.title] = { url: page.imageinfo[0].url, page: page.imageinfo[0].descriptionurl };
  }
}

/** Fetch with a timeout and three tries; null when the server won't send the file. */
async function download(url) {
  for ( let attempt = 1; attempt <= 3; attempt++ ) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(45000) });
      if ( res.ok ) return Buffer.from(await res.arrayBuffer());
      console.warn(`  ${res.status} for ${url}`);
    } catch(err) {
      console.warn(`  try ${attempt}: ${err.cause?.code ?? err.name} for ${url}`);
    }
    await new Promise(r => setTimeout(r, 1500 * attempt));
  }
  return null;
}

// Keep images a previous run saved; only fetch what is missing.
const indexPath = path.join(out, "art.json");
const previous = fs.existsSync(indexPath) ? JSON.parse(fs.readFileSync(indexPath, "utf8")).files ?? {} : {};
const files = {};
const credits = [];
for ( const [key, slot] of slots ) {
  if ( previous[key] && fs.existsSync(path.join(out, previous[key])) ) {
    files[key] = previous[key];
    credits.push(`${key}: ${slot.source}`);
    continue;
  }
  const found = info[`File:${slot.source}`] ?? info[`File:${slot.source.replaceAll("_", " ")}`];
  if ( !found ) {
    console.warn(`  missing on UESP: ${slot.source} (${key})`);
    continue;
  }
  const ext = path.extname(new URL(found.url).pathname).toLowerCase() || ".png";
  const bytes = await download(found.url);
  if ( !bytes ) {
    console.warn(`  FAILED ${key} <- ${slot.source}: skipped, re-run later to try again`);
    continue;
  }
  const file = `art/${key}${ext}`;
  fs.writeFileSync(path.join(out, file), bytes);
  files[key] = file;
  credits.push(`${key}: ${slot.source} (${found.page})`);
  console.log(`  ${key} <- ${slot.source}`);
  await new Promise(r => setTimeout(r, 150));
}

fs.writeFileSync(path.join(out, "art.json"), `${JSON.stringify({ files }, null, 2)}\n`);
fs.writeFileSync(path.join(out, "CREDITS.txt"), [
  "Images from The Elder Scrolls games, (c) Bethesda Softworks / ZeniMax Media, via the UESP wiki.",
  "Personal use only. Do not redistribute.", "", ...credits, ""
].join("\n"));
const manifest = path.join(out, "module.json");
if ( !fs.existsSync(manifest) ) fs.writeFileSync(manifest, `${JSON.stringify({
  id: "delvebound-art",
  title: "Delvebound game art (personal)",
  description: "Elder Scrolls game art for the Delvebound sheet and UI modules. Personal use only: not for distribution.",
  version: "1.0.0",
  compatibility: { minimum: "14", verified: "14" },
  relationships: { recommends: [{ id: "delvebound-dnd5e", type: "module" }, { id: "delvebound-ui", type: "module" }] }
}, null, 2)}\n`);
console.log(`Saved ${Object.keys(files).length} of ${slots.length} images to ${out}`);
