/**
 * Holt Kurztext und Bild je Herrscher aus der englischen Wikipedia bzw. Wikimedia Commons – nur mit freier Lizenz.
 *   npm run leaders            nur Fehlendes holen (vorhandene Einträge bleiben, Ergebnis ist der Zwischenspeicher)
 *   npm run leaders -- --force alles neu holen
 *   npm run leaders -- --texts nur die Texte neu holen (Bilder bleiben)
 * Text: Wikipedia-Zusammenfassung (CC BY-SA 4.0), auf zwei Sätze gekürzt.
 * Bild: Seitenbild des Artikels, nur wenn die Commons-Datei gemeinfrei ist oder unter CC0 / CC BY / CC BY-SA steht;
 * sonst wird „imageSkipped“ vermerkt und nicht erneut angefragt.
 * Ergebnis: public/leaders/*.jpg|png, src/ui/leaderBios.json (Texte + Lizenzangaben), docs/QUELLEN.md (Nachweise).
 * Nach jedem Herrscher wird gespeichert – ein Abbruch (Netz, Drosselung) verliert nichts.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

/** Herrschername im Spiel (rules/leaders.ts) → Titel des englischen Wikipedia-Artikels. Neue Herrscher hier eintragen. */
const ARTICLES = {
  Augustus: 'Augustus',
  Hadrian: 'Hadrian',
  Perikles: 'Pericles',
  Themistokles: 'Themistocles',
  Hatschepsut: 'Hatshepsut',
  'Thutmosis III.': 'Thutmose III',
  'Kyros II.': 'Cyrus the Great',
  'Schapur I.': 'Shapur I',
  'Itzcóatl': 'Itzcoatl',
  Ahuitzotl: 'Ahuitzotl',
  Chandragupta: 'Chandragupta Maurya',
  Harsha: 'Harsha',
  'Mehmed II.': 'Mehmed II',
  'Murad II.': 'Murad II',
  'Túpac Yupanqui': 'Topa Inca Yupanqui',
  'Viracocha Inca': 'Viracocha Inca',
  'Tokugawa Ieyasu': 'Tokugawa Ieyasu',
  'Toyotomi Hideyoshi': 'Toyotomi Hideyoshi',
  'Kublai Khan': 'Kublai Khan',
  'Möngke Khan': 'Möngke Khan',
  Kangxi: 'Kangxi Emperor',
  'Tang Taizong': 'Emperor Taizong of Tang',
  'Harald Schönhaar': 'Harald Fairhair',
  'Knut der Große': 'Cnut',
  'Heinrich IV.': 'Henry IV of France',
  'Ludwig IX.': 'Louis IX of France',
  'Otto I.': 'Otto the Great',
  'Karl IV.': 'Charles IV, Holy Roman Emperor',
  'Alfred der Große': 'Alfred the Great',
  'Heinrich II.': 'Henry II of England',
  'Karl V.': 'Charles V, Holy Roman Emperor',
  'Ferdinand III.': 'Ferdinand III of Castile',
  'Manuel I.': 'Manuel I of Portugal',
  'Johann II.': 'John II of Portugal',
};

const BIOS = 'src/ui/leaderBios.json';
const UA = 'iv4ever-leader-fetch/1.0 (open-source game; build script)';
const TEXT_LICENSE = { name: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' };
const force = process.argv.includes('--force');
/** Nur die Texte neu holen (Bilder bleiben). */
const textsOnly = process.argv.includes('--texts');

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const stripHtml = (s = '') => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** GET mit Zeitlimit und Wiederholung bei Drosselung (429/503): wartet Retry-After bzw. wachsend, höchstens 5×. */
async function get(url, accept) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA, ...(accept ? { Accept: accept } : {}) }, signal: AbortSignal.timeout(20_000) });
    if (r.ok) return r;
    if ((r.status === 429 || r.status === 503) && attempt < 5) {
      const wait = Math.min(30_000, Number(r.headers.get('retry-after')) * 1000 || 2000 * 2 ** attempt);
      console.warn(`  gedrosselt, warte ${Math.round(wait / 1000)} s …`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${r.status} ${url}`);
  }
}
const json = async (url) => (await get(url, 'application/json')).json();

/** Klammerzusätze (Lebensdaten, Aussprache, andere Sprachen) entfernen, Leerraum und Satzzeichen glätten. */
function clean(text) {
  let t = text.replace(/\[[^\]]*\]/g, '');
  for (let prev = ''; prev !== t; ) {
    prev = t;
    t = t.replace(/\s*\([^()]*\)/g, '');
  }
  // Klammer ohne Gegenstück (kommt in Artikeln vor): bis vor das Verb des Satzes entfernen.
  t = t.replace(/\s*\([^()]*?(?=\s(?:was|is|were)\s)/, '');
  return t.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

/**
 * Höchstens zwei Sätze (und ≤ 360 Zeichen); gekürzte Texte werden markiert.
 * Satzende nur bei „. “ + Großbuchstabe/Anführung – „c. 1479“ oder „AD 14“ bleiben ganz.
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

/** Freie Lizenz? Gemeinfrei, CC0, CC BY, CC BY-SA (keine NC/ND, keine nicht-freien Dateien). */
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
  // Einleitung als Klartext (TextExtracts) – Klammern entfernt clean() selbst, ohne Reste wie bei der Zusammenfassungs-API.
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts|info&inprop=url&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  if (!page?.extract) throw new Error(`kein Text für „${article}“`);
  // Ganze Einleitung (Absätze zusammengezogen – manche Artikel haben Umbrüche mitten im Satz), dann kürzen.
  const { text, shortened } = shorten(page.extract.replace(/\n+/g, ' '));
  return { article: page.title, url: page.fullurl, text, shortened, textLicense: TEXT_LICENSE };
}

async function fetchImage(leader, article) {
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=name&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  if (!page?.pageimage) return { imageSkipped: 'kein Seitenbild' };
  const title = `File:${page.pageimage}`;
  const c = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=240&titles=${encodeURIComponent(title)}`);
  const info = Object.values(c.query.pages)[0]?.imageinfo?.[0];
  if (!info) return { imageSkipped: `${title} nicht auf Commons (vermutlich nicht frei)` };
  const meta = info.extmetadata ?? {};
  const license = freeLicense(meta);
  if (!license) return { imageSkipped: `${title}: Lizenz „${meta.LicenseShortName?.value ?? '?'}“ nicht frei genug` };
  const ext = /\.png($|\?)/i.test(info.thumburl) ? 'png' : 'jpg';
  const file = `leaders/${slug(leader)}.${ext}`;
  await writeFile(`public/${file}`, Buffer.from(await (await get(info.thumburl)).arrayBuffer()));
  return {
    image: { file, title, source: info.descriptionurl, artist: stripHtml(meta.Artist?.value) || 'unbekannt', license: license.name, licenseUrl: license.url },
  };
}

async function writeOutputs(bios) {
  await writeFile(BIOS, `${JSON.stringify(bios, null, 2)}\n`);
  const lines = [
    '# Quellen und Lizenzen',
    '',
    'Erzeugt von `scripts/fetch-leaders.mjs` (`npm run leaders`) – nicht von Hand bearbeiten.',
    '',
    '## Herrscher: Kurztexte und Bilder',
    '',
    `Die Kurztexte stammen aus der englischen Wikipedia und stehen unter [${TEXT_LICENSE.name}](${TEXT_LICENSE.url});`,
    'sie sind auf höchstens zwei Sätze gekürzt. Autoren: siehe Versionsgeschichte des jeweiligen Artikels.',
    'Die Bilder stammen von Wikimedia Commons; Urheber und Lizenz stehen je Bild unten. Übernommen werden nur gemeinfreie',
    'Dateien oder Dateien unter CC0, CC BY oder CC BY-SA (auf 240 px verkleinert).',
    '',
    '| Herrscher | Text | Bild | Urheber | Lizenz |',
    '|---|---|---|---|---|',
    ...Object.entries(bios).map(([leader, b]) =>
      `| ${leader} | [${b.article}](${b.url}) | ${b.image ? `[${b.image.title}](${b.image.source})` : `– (${b.imageSkipped ?? 'fehlt'})`} | ${b.image ? b.image.artist.replace(/\|/g, '/') : '–'} | ${b.image ? (b.image.licenseUrl ? `[${b.image.license}](${b.image.licenseUrl})` : b.image.license) : '–'} |`),
    '',
  ];
  await writeFile('docs/QUELLEN.md', lines.join('\n'));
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
      await writeOutputs(bios); // sofort sichern
      console.log(entry.image ? `✓ Bild: ${entry.image.license}` : `✓ ohne Bild (${entry.imageSkipped})`);
      fetched++;
      await sleep(600);
    } catch (e) {
      console.log(`✗ ${e.message} – beim nächsten Lauf erneut`);
    }
  }
  await writeOutputs(bios);
  const missing = Object.keys(ARTICLES).filter((l) => !bios[l]?.text);
  console.log(`${fetched} geholt, ${Object.keys(ARTICLES).length - missing.length}/${Object.keys(ARTICLES).length} vollständig${missing.length ? ` – fehlt noch: ${missing.join(', ')}` : ''}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
