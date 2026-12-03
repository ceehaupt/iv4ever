/**
 * Fetches a short text and an image per technology from the English Wikipedia / Wikimedia Commons – free licenses only.
 *   npm run techs            fetch only what is missing (existing entries stay, the result is the cache)
 *   npm run techs -- --force fetch everything again
 * Text: intro of the article (CC BY-SA 4.0), shortened to two sentences.
 * Image: the article's lead image – or the file chosen in FILES – only if the Commons file is public domain or under
 * CC0 / CC BY / CC BY-SA; otherwise "imageSkipped" is recorded and not requested again (pick another file in FILES).
 * Result: public/techs/*.jpg|png, src/ui/techImages.json (texts + license details), docs/SOURCES.md (credits).
 * Saved after every technology – an abort (network, throttling) loses nothing.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { TECH_DATA, writeSources } from './sources.mjs';
import { commonsImage, fetchText, pageImage, sleep } from './wiki.mjs';

/** Technology key (rules/techs.ts) → English Wikipedia article. Add new technologies here. */
const ARTICLES = {
  agriculture: 'Agriculture',
  hunting: 'Hunting',
  mysticism: 'Mysticism',
  mining: 'Mining',
  fishing: 'Fishing',
  husbandry: 'Animal husbandry',
  pottery: 'Pottery',
  bronze: 'Bronze Age',
  wheel: 'Wheel',
  writing: 'History of writing',
  sailing: 'Sailing',
  irrigation: 'Irrigation',
  calendar: 'Calendar',
  woodworking: 'Woodworking',
  currency: 'Currency',
  masonry: 'Masonry',
  seafaring: 'Maritime history',
  iron: 'Ferrous metallurgy',
  mathematics: 'History of mathematics',
  astronomy: 'History of astronomy',
  philosophy: 'Philosophy',
  drama: 'Drama',
  law: 'Law',
  engineering: 'Engineering',
  architecture: 'Architecture',
  scholarship: 'Scholarly method',
  theology: 'Theology',
  fortification: 'Fortification',
  feudalism: 'Feudalism',
  banking: 'History of banking',
  printing: 'Printing press',
  gunpowder: 'Gunpowder',
  navigation: 'Navigation',
  economics: 'Economics',
  constitution: 'Constitution',
  physics: 'Physics',
  metallurgy: 'Metallurgy',
  military_tradition: 'Military tradition',
  education: 'Education',
  steam: 'Steam engine',
  chemistry: 'Chemistry',
  railroad: 'Rail transport',
  industrialization: 'Industrial Revolution',
  electricity: 'Electricity',
  rifling: 'Rifling',
  medicine: 'Medicine',
  combustion: 'Internal combustion engine',
  ideologies: 'Ideology',
  radio: 'Radio',
  motorization: 'Car',
  rocketry: 'Rocket',
  computers: 'Computer',
  spaceflight: 'Spaceflight',
  globalization: 'Globalization',
  aviation: 'Aviation',
  ecology: 'Ecology',
};

/**
 * Hand-picked Commons files where the lead image is missing, not free or unsuitable (map, diagram, portrait …).
 * Key → "File:…".
 */
const FILES = {};

const force = process.argv.includes('--force');

async function writeOutputs(data) {
  await writeFile(TECH_DATA, `${JSON.stringify(data, null, 2)}\n`);
  await writeSources();
}

async function main() {
  await mkdir('public/techs', { recursive: true });
  const data = existsSync(TECH_DATA) && !force ? JSON.parse(await readFile(TECH_DATA, 'utf8')) : {};
  let fetched = 0;
  for (const [key, article] of Object.entries(ARTICLES)) {
    const old = data[key];
    const wanted = FILES[key];
    const needText = !old?.text;
    // Image again when missing, when a different file was chosen in FILES, or when the file is gone.
    const needImage = (wanted ? old?.image?.title !== wanted : !old?.imageSkipped && !old?.image) ||
      (old?.image && !existsSync(`public/${old.image.file}`));
    if (!needText && !needImage) continue;
    process.stdout.write(`${key} … `);
    try {
      const entry = { ...(old ?? {}) };
      if (needText) Object.assign(entry, await fetchText(article));
      if (needImage) {
        delete entry.image;
        delete entry.imageSkipped;
        const title = wanted ?? (await pageImage(article)).title;
        Object.assign(entry, title ? await commonsImage(title, 320, 'techs', key) : { imageSkipped: 'no page image' });
      }
      data[key] = entry;
      await writeOutputs(data); // save right away
      console.log(entry.image ? `✓ image: ${entry.image.license}` : `✓ without image (${entry.imageSkipped})`);
      fetched++;
      await sleep(600);
    } catch (e) {
      console.log(`✗ ${e.message} – retrying on the next run`);
    }
  }
  await writeOutputs(data);
  const missing = Object.keys(ARTICLES).filter((k) => !data[k]?.image);
  console.log(`${fetched} fetched, ${Object.keys(ARTICLES).length - missing.length}/${Object.keys(ARTICLES).length} with image${missing.length ? ` – without: ${missing.join(', ')}` : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
