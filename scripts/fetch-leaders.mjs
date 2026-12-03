/**
 * Fetches a short text and an image per leader from the English Wikipedia / Wikimedia Commons – free licenses only.
 *   npm run leaders            fetch only what is missing (existing entries stay, the result is the cache)
 *   npm run leaders -- --force fetch everything again
 *   npm run leaders -- --texts fetch only the texts again (images stay)
 * Text: Wikipedia summary (CC BY-SA 4.0), shortened to two sentences.
 * Image: the article's page image, only if the Commons file is public domain or under CC0 / CC BY / CC BY-SA;
 * otherwise "imageSkipped" is recorded and not requested again.
 * Result: public/leaders/*.jpg|png, src/ui/leaderBios.json (texts + license details), docs/SOURCES.md (credits, scripts/sources.mjs).
 * Saved after every leader – an abort (network, throttling) loses nothing.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { LEADER_DATA, writeSources } from './sources.mjs';
import { commonsImage, fetchText, pageImage, sleep, slug } from './wiki.mjs';

/** Leader name in the game (rules/leaders.ts) → title of the English Wikipedia article. Add new leaders here. */
const ARTICLES = {
  Augustus: 'Augustus',
  Hadrian: 'Hadrian',
  Pericles: 'Pericles',
  Themistocles: 'Themistocles',
  Hatshepsut: 'Hatshepsut',
  'Thutmose III': 'Thutmose III',
  'Cyrus II': 'Cyrus the Great',
  'Shapur I': 'Shapur I',
  'Itzcóatl': 'Itzcoatl',
  Ahuitzotl: 'Ahuitzotl',
  Chandragupta: 'Chandragupta Maurya',
  Harsha: 'Harsha',
  'Mehmed II': 'Mehmed II',
  'Murad II': 'Murad II',
  'Túpac Yupanqui': 'Topa Inca Yupanqui',
  'Viracocha Inca': 'Viracocha Inca',
  'Tokugawa Ieyasu': 'Tokugawa Ieyasu',
  'Toyotomi Hideyoshi': 'Toyotomi Hideyoshi',
  'Kublai Khan': 'Kublai Khan',
  'Möngke Khan': 'Möngke Khan',
  Kangxi: 'Kangxi Emperor',
  'Tang Taizong': 'Emperor Taizong of Tang',
  'Harald Fairhair': 'Harald Fairhair',
  'Cnut the Great': 'Cnut',
  'Henry IV': 'Henry IV of France',
  'Louis IX': 'Louis IX of France',
  'Otto I': 'Otto the Great',
  'Charles IV': 'Charles IV, Holy Roman Emperor',
  'Alfred the Great': 'Alfred the Great',
  'Henry II': 'Henry II of England',
  'Charles V': 'Charles V, Holy Roman Emperor',
  'Ferdinand III': 'Ferdinand III of Castile',
  'Manuel I': 'Manuel I of Portugal',
  'John II': 'John II of Portugal',
  Shaka: 'Shaka',
};

const BIOS = LEADER_DATA;
const force = process.argv.includes('--force');
/** Fetch only the texts again (images stay). */
const textsOnly = process.argv.includes('--texts');

async function fetchImage(leader, article) {
  const { title } = await pageImage(article);
  if (!title) return { imageSkipped: 'no page image' };
  return commonsImage(title, 240, 'leaders', slug(leader));
}

async function writeOutputs(bios) {
  await writeFile(BIOS, `${JSON.stringify(bios, null, 2)}\n`);
  await writeSources();
}

async function main() {
  await mkdir('public/leaders', { recursive: true });
  const bios = existsSync(BIOS) && !force ? JSON.parse(await readFile(BIOS, 'utf8')) : {};
  let fetched = 0;
  for (const [leader, article] of Object.entries(ARTICLES)) {
    const old = bios[leader];
    const needText = !old?.text || textsOnly;
    const needImage = !old?.imageSkipped && !(old?.image && existsSync(`public/${old.image.file}`));
    if (!needText && !needImage) continue;
    process.stdout.write(`${leader} … `);
    try {
      const entry = { ...(old ?? {}) };
      if (needText) Object.assign(entry, await fetchText(article));
      if (needImage) {
        delete entry.image;
        delete entry.imageSkipped;
        Object.assign(entry, await fetchImage(leader, article));
      }
      bios[leader] = entry;
      await writeOutputs(bios); // save right away
      console.log(entry.image ? `✓ image: ${entry.image.license}` : `✓ without image (${entry.imageSkipped})`);
      fetched++;
      await sleep(600);
    } catch (e) {
      console.log(`✗ ${e.message} – retrying on the next run`);
    }
  }
  await writeOutputs(bios);
  const missing = Object.keys(ARTICLES).filter((l) => !bios[l]?.text);
  console.log(`${fetched} fetched, ${Object.keys(ARTICLES).length - missing.length}/${Object.keys(ARTICLES).length} complete${missing.length ? ` – still missing: ${missing.join(', ')}` : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
