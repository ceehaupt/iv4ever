/**
 * Fetches a short text and an image per leader from the English Wikipedia / Wikimedia Commons – free licenses only.
 *   npm run leaders            fetch only what is missing (existing entries stay, the result is the cache)
 *   npm run leaders -- --force fetch everything again
 *   npm run leaders -- --texts fetch only the texts again (images stay)
 * Text: Wikipedia summary (CC BY-SA 4.0), shortened to two sentences.
 * Image: the article's page image, only if the Commons file is public domain or under CC0 / CC BY / CC BY-SA;
 * otherwise "imageSkipped" is recorded and not requested again.
 * Result: public/leaders/*.jpg|png, src/ui/leaderBios.json (texts + license details), docs/SOURCES.md (credits).
 * Saved after every leader – an abort (network, throttling) loses nothing.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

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

const BIOS = 'src/ui/leaderBios.json';
const UA = 'iv4ever-leader-fetch/1.0 (open-source game; build script)';
const TEXT_LICENSE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const force = process.argv.includes('--force');
/** Fetch only the texts again (images stay). */
const textsOnly = process.argv.includes('--texts');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const stripHtml = (s = '') => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** GET with a timeout and retry on throttling (429/503): waits Retry-After or increasingly, at most 5×. */
async function get(url, accept) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...(accept ? { Accept: accept } : {}) }, signal: AbortSignal.timeout(20_000) });
    if (r.ok) return r;
    if ((r.status === 429 || r.status === 503) && attempt < 5) {
      const wait = Math.min(30_000, Number(r.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt);
      console.warn(`  throttled, waiting ${Math.round(wait / 1000)} s …`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${r.status} ${url}`);
  }
}
const json = async (url) => (await get(url, 'application/json')).json();

/** Remove parenthetical additions (dates, pronunciation, other languages), tidy whitespace and punctuation. */
function clean(text) {
  let t = text.replace(/\[[^\]]*\]/g, '');
  for (let prev = ''; prev !== t; ) {
    prev = t;
    t = t.replace(/\s*\([^()]*\)/g, '');
  }
  // Parenthesis without a counterpart (happens in articles): remove up to the sentence's verb.
  t = t.replace(/\s*\([^()]*?(?=\s(?:was|is|were)\s)/, '');
  return t.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

/**
 * At most two sentences (and ≤ 360 characters); shortened texts are marked.
 * Sentence end only at ". " + capital letter/quote – "c. 1479" or "AD 14" stay whole.
 */
function shorten(raw) {
  const text = clean(raw);
  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z"“])/);
  let out = '';
  let n = 0;
  for (const s of sentences) {
    if (out && (n >= 2 || out.length > 160 || (out + ' ' + s).length > 360)) break;
    out = out ? `${out} ${s}` : s;
    n++;
  }
  return { text: out, shortened: out.length < text.length };
}

/** Free license? Public domain, CC0, CC BY, CC BY-SA (no NC/ND, no non-free files). */
function freeLicense(meta) {
  const code = (meta.License?.value ?? '').toLowerCase();
  const short = meta.LicenseShortName?.value ?? '';
  if (meta.NonFree?.value === 'true') return null;
  if (/(^|-)n[cd](-|$)/.test(code)) return null;
  if (code === 'pd' || code.startsWith('pd-') || /public domain/i.test(short)) return { name: short || 'Public domain', url: meta.LicenseUrl?.value ?? '' };
  if (code === 'cc0' || /^cc-by(-sa)?-\d/.test(code)) return { name: short, url: meta.LicenseUrl?.value ?? '' };
  return null;
}

async function fetchText(article) {
  // Intro as plain text (TextExtracts) – clean() removes parentheses itself, without leftovers as with the summary API.
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts|info&inprop=url&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  if (!page?.extract) throw new Error(`no text for "${article}"`);
  // Whole intro (paragraphs joined – some articles have breaks mid-sentence), then shorten.
  const { text, shortened } = shorten(page.extract.replace(/\n+/g, ' '));
  return { article: page.title, url: page.fullurl, text, shortened, textLicense: TEXT_LICENSE };
}

async function fetchImage(leader, article) {
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=name&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  if (!page?.pageimage) return { imageSkipped: 'no page image' };
  const title = `File:${page.pageimage}`;
  const c = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=240&titles=${encodeURIComponent(title)}`);
  const info = Object.values(c.query.pages)[0]?.imageinfo?.[0];
  if (!info) return { imageSkipped: `${title} not on Commons (probably not free)` };
  const meta = info.extmetadata ?? {};
  const license = freeLicense(meta);
  if (!license) return { imageSkipped: `${title}: license "${meta.LicenseShortName?.value ?? '?'}" not free enough` };
  const ext = /\.png($|\?)/i.test(info.thumburl) ? 'png' : 'jpg';
  const file = `leaders/${slug(leader)}.${ext}`;
  await writeFile(`public/${file}`, Buffer.from(await (await get(info.thumburl)).arrayBuffer()));
  return {
    image: { file, title, source: info.descriptionurl, artist: stripHtml(meta.Artist?.value) || 'unknown', license: license.name, licenseUrl: license.url },
  };
}

async function writeOutputs(bios) {
  await writeFile(BIOS, `${JSON.stringify(bios, null, 2)}\n`);
  const lines = [
    '# Sources and licenses',
    '',
    'Generated by `scripts/fetch-leaders.mjs` (`npm run leaders`) – do not edit by hand.',
    '',
    '## Leaders: short texts and images',
    '',
    `The short texts come from the English Wikipedia and are licensed under [${TEXT_LICENSE.name}](${TEXT_LICENSE.url});`,
    'they are shortened to at most two sentences. Authors: see the revision history of the respective article.',
    'The images come from Wikimedia Commons; author and license are listed per image below. Only public domain files',
    'or files under CC0, CC BY or CC BY-SA are used (scaled down to 240 px).',
    '',
    '| Leader | Text | Image | Author | License |',
    '|---|---|---|---|---|',
    ...Object.entries(bios).map(([leader, b]) =>
      `| ${leader} | [${b.article}](${b.url}) | ${b.image ? `[${b.image.title}](${b.image.source})` : `– (${b.imageSkipped ?? 'missing'})`} | ${b.image ? b.image.artist.replace(/\|/g, '/') : '–'} | ${b.image ? (b.image.licenseUrl ? `[${b.image.license}](${b.image.licenseUrl})` : b.image.license) : '–'} |`),
    '',
  ];
  await writeFile('docs/SOURCES.md', lines.join('\n'));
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
