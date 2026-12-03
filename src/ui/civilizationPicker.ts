import { PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { emblemUrl } from '../render/emblems';
import { portraitStyle, unitPortraitUrl } from '../render/unitPortrait';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { lang, t } from '../i18n';
import * as N from '../i18n/rules';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS } from '../sim/rules/veterancy';
import { tipTerm } from './glossary';
import { leaderBio, leaderImageUrl } from './leaderBios';
import './civilizationPicker.css';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** Pointer-only terms inside the leader radio button. */
const cardTip = (id: string, icon: string): string => tipTerm(id, icon, false).replace('class="tt-term"', 'class="tt-term card-tip"');

/** Shared civilization profiles keep local setup and online seats visually identical. */
export function civilizationPicker(people: number, rulerIndex: number, colorIndex: number, disabled = false,
  takenPeople: ReadonlySet<number | undefined> = new Set(), takenColors: ReadonlySet<number | undefined> = new Set()) {
  const result = { list: '', head: '', info: '', leaders: '', bio: '', colors: '' };
  // Civilization list on the left (emblem, name), on the right the profile of the chosen civilization with its leaders.
  const row = (i: number, badge: string, name: string) => {
    const on = people === i;
    return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-people="${i}" class="people-row"${disabled || takenPeople.has(i) ? ' disabled' : ''}>
      ${badge}<span class="people-name">${esc(name)}${takenPeople.has(i) ? ` <small>${esc(t('civ.taken'))}</small>` : ''}</span></button>`;
  };
  result.list = [
    row(-1, '<span class="random-crest" aria-hidden="true">?</span>', t('civ.random')),
    ...PERSONAS.map((_, i) => row(i, `<img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}">`, N.peopleName(i))),
  ].join('');
  // Leader portrait from Wikimedia Commons (free license, see docs/SOURCES.md), otherwise a placeholder with the initial.
  // `id` = English name (identifies bio and portrait), `name` = shown name.
  const face = (id: string, name: string, size: 'small' | 'big') => {
    const url = leaderImageUrl(id);
    return url
      ? `<img class="leader-face ${size}" alt="" src="${url}">`
      : `<span class="leader-face ${size} none" aria-hidden="true">${esc(name.charAt(0))}</span>`;
  };
  const sel = PERSONAS[people];
  if (!sel) {
    result.head = `<span class="random-crest big" aria-hidden="true">?</span>
      <div class="people-title"><strong>${esc(t('civ.randomCiv'))}</strong><small>${esc(t('civ.randomCivText'))}</small></div>`;
    result.info = `<span class="newgame-random-emblems" aria-hidden="true">${[0, 2, 10].map((i) => `<img alt="" src="${emblemUrl(i, slotColor(i))}">`).join('')}</span><span>${esc(t('civ.randomInfo', { n: PERSONAS.length }))}</span>`;
  } else {
    // Profile: emblem and unique unit (3D figure) in the chosen color.
    const color = slotColor(colorIndex >= 0 ? colorIndex : people);
    const u = UNIT_TYPES[sel.unique];
    const baseId = u.replaces ?? sel.unique;
    const base = UNIT_TYPES[baseId];
    result.head = `<img class="emblem big" alt="" src="${emblemUrl(people, color, 96)}">
      <div class="people-title"><strong>${esc(N.peopleName(people))}</strong><small>${esc(t('civ.peopleSub', { leaders: sel.leaders.length, capital: sel.cities[0] }))}</small></div>
      <figure class="people-unit"><img alt="" src="${unitPortraitUrl(sel.unique, portraitStyle(), color, { people: sel.people })}"><figcaption>${esc(N.unitName(sel.unique))}</figcaption></figure>`;
    const diff: string[] = [];
    if (u.strength !== base.strength) diff.push(esc(t('civ.diffStrength', { a: u.strength, b: base.strength })));
    if (u.ranged !== base.ranged) diff.push(esc(t('civ.diffRanged', { a: u.ranged ?? 0, b: base.ranged ?? 0 })));
    if (u.moves !== base.moves) diff.push(esc(t('civ.diffMoves', { a: u.moves, b: base.moves })));
    if (u.workRate) diff.push(esc(t('civ.diffWorks', { pct: Math.round((u.workRate - 1) * 100) })));
    if (u.sight !== base.sight) diff.push(esc(t('civ.diffSight', { a: u.sight, b: base.sight })));
    if ((u.cityDefense ?? 0) !== (base.cityDefense ?? 0)) diff.push(esc(t('civ.diffCityDefense', { pct: (u.cityDefense ?? 0) - (base.cityDefense ?? 0) })));
    if ((u.cargo ?? 0) !== (base.cargo ?? 0)) diff.push(esc(t('civ.diffCargo', { a: u.cargo ?? 0, b: base.cargo ?? 0 })));
    if (u.trade && !base.trade) diff.push(esc(t('civ.diffTrade')));
    if (u.startRank) diff.push(t('civ.diffStartsAs', { rank: tipTerm(`rank:${u.startRank}`, esc(N.rankName(u.startRank))) }));
    for (const a of u.startAwards ?? []) diff.push(t('civ.diffStartsWith', { award: `${AWARDS[a].icon} ${tipTerm(`award:${AWARDS[a].key}`, esc(N.awardName(a)))}` }));
    // Nested tooltips: unique unit, replaced unit, rank and awards.
    const unit = `${u.icon} ${tipTerm(`unit:${sel.unique}`, esc(N.unitName(sel.unique)))}`;
    result.info = `<b>${esc(t('civ.uniqueUnit'))}</b> ${t('civ.unitReplaces', { unit, base: tipTerm(`unit:${baseId}`, esc(N.unitName(baseId))) })}${diff.length ? ` – ${diff.join(', ')}` : ''}.
      <br><b>${esc(t('civ.cities'))}</b> ${sel.cities.slice(0, 5).map(esc).join(', ')} …`;
    // Leader choice: compact buttons (portrait, name, trait symbols), plus "Random".
    const opt = (r: number, name: string, extra: string, img: string) => {
      const on = rulerIndex === r;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-ruler="${r}" class="leader-card"${disabled ? ' disabled' : ''}>
        ${img}<span class="leader-text"><strong>${name}</strong><span class="leader-traits">${extra}</span></span></button>`;
    };
    result.leaders = [
      ...sel.leaders.map((l, r) => opt(r, esc(N.leaderName(people, r)), l.traits.map((k) => cardTip(`trait:${k}`, TRAITS[k].icon)).join(''), face(l.name, N.leaderName(people, r), 'small'))),
      opt(-1, esc(t('civ.random')), '', '<span class="leader-face small none" aria-hidden="true">?</span>'),
    ].join('');
  }
  // Profile of the chosen leader: large portrait, traits with effect, short text (English Wikipedia,
  // CC BY-SA) with source and image credit – all in one block so it is clear what the text belongs to.
  const ruler = sel?.leaders[rulerIndex];
  if (ruler) {
    const shown = N.leaderName(people, rulerIndex);
    const bio = leaderBio(ruler.name);
    const credit = bio
      ? `<small class="leader-credit">${esc(t('civ.text'))} <a href="${bio.url}" target="_blank" rel="noopener">Wikipedia – ${esc(bio.article)}</a>${bio.shortened ? ` ${esc(t('civ.shortened'))}` : ''},
        <a href="${bio.textLicense.url}" target="_blank" rel="noopener">${esc(bio.textLicense.name)}</a>${bio.image
          ? ` · ${esc(t('civ.image'))} ${esc(bio.image.artist || t('ui.unknownArtist'))}, <a href="${bio.image.source}" target="_blank" rel="noopener">${esc(bio.image.license)}</a>` : ''}</small>`
      : '';
    // The biography is the English Wikipedia text – other languages say so.
    const bioLang = lang() === 'en' ? '' : ` <small class="leader-bio-lang">(${esc(t('civ.bioLanguage'))})</small>`;
    result.bio = `${face(ruler.name, shown, 'big')}
      <div class="leader-about">
        <strong class="leader-title">${esc(shown)}</strong>
        ${ruler.traits.map((k) => `<div class="trait-line">${TRAITS[k].icon} <b>${tipTerm(`trait:${k}`, esc(N.traitName(k)))}</b> – ${esc(N.traitDescription(k))}</div>`).join('')}
        ${bio ? `<details class="leader-history"><summary>${esc(t('civ.about', { name: shown }))}${bioLang}</summary><p${lang() === 'en' ? '' : ' lang="en"'}>${esc(bio.text)}</p>${credit}</details>` : credit}
      </div>`;
  }
  // "Civilization color" shows the color of the chosen civilization (a color wheel for random).
  const own = people >= 0 ? `background: ${hex(slotColor(people))}` : 'background: conic-gradient(#e8453c, #f2c230, #2fbf71, #4482ee, #9b4de0, #e8453c)';
  const dot = (c: number, style: string, label: string) => {
    const on = colorIndex === c;
    const text = esc(takenColors.has(c) ? t('civ.colorTaken', { color: label }) : label);
    return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-color="${c}" class="color-dot${c < 0 ? ' auto' : ''}"
      style="${style}" title="${text}" aria-label="${text}"${disabled || takenColors.has(c) ? ' disabled' : ''}></button>`;
  };
  result.colors = [
    dot(-1, own, t('civ.color')),
    ...Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) => dot(c, `background: ${hex(slotColor(c))}`, PLAYER_COLOR_NAMES[c] ?? t('civ.colorN', { n: c + 1 }))),
  ].join('');
  return result;
}
