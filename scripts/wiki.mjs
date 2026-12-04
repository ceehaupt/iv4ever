/**
 * Helpers for the fetch scripts (leaders, technologies): requests to Wikipedia / Wikimedia Commons with a timeout and
 * backoff on throttling, the license check, and downloading a scaled Commons image.
 */
import { writeFile } from 'node:fs/promises';
import { TEXT_LICENSE } from './sources.mjs';

const UA = 'iv4ever-content-fetch/1.0 (open-source game; build script)';

export const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
export const stripHtml = (s = '') => s.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
export const slug = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** GET with a timeout and retry on throttling (429/503): waits Retry-After or increasingly, at most 5×. */
export async function get(url, accept) {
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
export const json = async (url) => (await get(url, 'application/json')).json();

/** Free license? Public domain, CC0, CC BY, CC BY-SA (no NC/ND, no non-free files). */
export function freeLicense(meta) {
  const code = (meta.License?.value ?? '').toLowerCase();
  const short = meta.LicenseShortName?.value ?? '';
  if (meta.NonFree?.value === 'true') return null;
  if (/(^|-)n[cd](-|$)/.test(code)) return null;
  if (code === 'pd' || code.startsWith('pd-') || /public domain/i.test(short)) return { name: short || 'Public domain', url: meta.LicenseUrl?.value ?? '' };
  if (code === 'cc0' || /^cc-by(-sa)?-\d/.test(code)) return { name: short, url: meta.LicenseUrl?.value ?? '' };
  return null;
}

/** Lead image ("page image") of an English Wikipedia article as a Commons file title, or null. */
export async function pageImage(article) {
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages|info&inprop=url&piprop=name&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  return { title: page?.pageimage ? `File:${page.pageimage}` : null, article: page?.title ?? article, url: page?.fullurl ?? '' };
}

/** Rendered description page of a Commons file as plain text (templates expanded – author notes often live in them). */
export async function descriptionText(title) {
  const q = await json(`https://commons.wikimedia.org/w/api.php?action=parse&format=json&prop=text&page=${encodeURIComponent(title)}`);
  return stripHtml(q.parse?.text?.['*'] ?? '');
}

/**
 * Wishes beyond the license that we do not want to deal with (notify the author, send an e-mail, ask first …).
 * Returns the matching passage or null.
 */
export function extraRequest(text) {
  const m = text.match(/[^.]{0,60}\b(notify|inform(?:ed)? (?:me|the (?:author|photographer|creator|uploader))|let me know|e-?mail me|send me|contact (?:me|the author)|drop me|ask (?:me|for permission)|benachrichtig|informier|teilen sie mir)\w*[^.]{0,60}/i);
  return m ? m[0].trim() : null;
}

/**
 * Downloads a Commons file scaled to `width` px as public/<dir>/<name>.jpg|png – only with a free license.
 * Returns { image } with credits, or { imageSkipped } with the reason.
 */
export async function commonsImage(title, width, dir, name) {
  const c = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&titles=${encodeURIComponent(title)}`);
  const info = Object.values(c.query.pages)[0]?.imageinfo?.[0];
  if (!info) return { imageSkipped: `${title} not on Commons (probably not free)` };
  const meta = info.extmetadata ?? {};
  const license = freeLicense(meta);
  if (!license) return { imageSkipped: `${title}: license "${meta.LicenseShortName?.value ?? '?'}" not free enough` };
  const ask = extraRequest(await descriptionText(title));
  if (ask) return { imageSkipped: `${title}: the author asks for more than attribution ("${ask}")` };
  if (/\.(svg|gif|tiff?|webm|ogv|pdf)$/i.test(title) && !/\.(png|jpe?g)($|\?)/i.test(info.thumburl)) return { imageSkipped: `${title}: no raster thumbnail` };
  const ext = /\.png($|\?)/i.test(info.thumburl) ? 'png' : 'jpg';
  const file = `${dir}/${name}.${ext}`;
  await writeFile(`public/${file}`, Buffer.from(await (await get(info.thumburl)).arrayBuffer()));
  return {
    // artist: empty = unknown (the game shows it in the reader's language)
    image: { file, title, source: info.descriptionurl, artist: stripHtml(meta.Artist?.value), license: license.name, licenseUrl: license.url },
  };
}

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

export async function fetchText(article) {
  // Intro as plain text (TextExtracts) – clean() removes parentheses itself, without leftovers as with the summary API.
  const q = await json(`https://en.wikipedia.org/w/api.php?action=query&format=json&prop=extracts|info&inprop=url&exintro=1&explaintext=1&redirects=1&titles=${encodeURIComponent(article)}`);
  const page = Object.values(q.query.pages)[0];
  if (!page?.extract) throw new Error(`no text for "${article}"`);
  // Whole intro (paragraphs joined – some articles have breaks mid-sentence), then shorten.
  const { text, shortened } = shorten(page.extract.replace(/\n+/g, ' '));
  return { article: page.title, url: page.fullurl, text, shortened, textLicense: TEXT_LICENSE };
}

