import { PERSONAS, PLAYER_COLOR_COUNT } from '../sim/rules/leaders';
import { emblemUrl } from '../render/emblems';
import { unitPortraitUrl } from '../render/unitPortrait';
import { PLAYER_COLOR_NAMES, slotColor } from '../render/palette';
import { TRAITS } from '../sim/rules/traits';
import { UNIT_TYPES } from '../sim/rules/units';
import { AWARDS, RANKS } from '../sim/rules/veterancy';
import { tipTerm } from './glossary';
import { leaderBio, leaderImageUrl } from './leaderBios';
import './civilizationPicker.css';

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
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
      ${badge}<span class="people-name">${esc(name)}${takenPeople.has(i) ? ' <small>Taken</small>' : ''}</span></button>`;
  };
  result.list = [
    row(-1, '<span class="random-crest" aria-hidden="true">?</span>', 'Random'),
    ...PERSONAS.map((p, i) => row(i, `<img class="emblem" alt="" src="${emblemUrl(i, slotColor(i))}">`, p.people)),
  ].join('');
  // Leader portrait from Wikimedia Commons (free license, see docs/SOURCES.md), otherwise a placeholder with the initial.
  const face = (name: string, size: 'small' | 'big') => {
    const url = leaderImageUrl(name);
    return url
      ? `<img class="leader-face ${size}" alt="" src="${url}">`
      : `<span class="leader-face ${size} none" aria-hidden="true">${esc(name.charAt(0))}</span>`;
  };
  const sel = PERSONAS[people];
  if (!sel) {
    result.head = `<span class="random-crest big" aria-hidden="true">?</span>
      <div class="people-title"><strong>Random civilization</strong><small>Civilization and leader are drawn at the start.</small></div>`;
    result.info = `<span class="newgame-random-emblems" aria-hidden="true">${[0, 2, 10].map((i) => `<img alt="" src="${emblemUrl(i, slotColor(i))}">`).join('')}</span><span>Leave your beginnings to chance, or choose from ${PERSONAS.length} civilizations. Every people has a unique unit and its own cities. Every leader brings two traits.</span>`;
  } else {
    // Profile: emblem and unique unit (3D figure) in the chosen color.
    const color = slotColor(colorIndex >= 0 ? colorIndex : people);
    const u = UNIT_TYPES[sel.unique];
    const base = UNIT_TYPES[u.replaces ?? sel.unique];
    result.head = `<img class="emblem big" alt="" src="${emblemUrl(people, color, 96)}">
      <div class="people-title"><strong>${esc(sel.people)}</strong><small>${sel.leaders.length === 1 ? '1 leader' : `${sel.leaders.length} leaders to choose from`} · capital ${esc(sel.cities[0])}</small></div>
      <figure class="people-unit"><img alt="" src="${unitPortraitUrl(sel.unique, 'lowpoly', color)}"><figcaption>${esc(u.name)}</figcaption></figure>`;
    const diff: string[] = [];
    if (u.strength !== base.strength) diff.push(`strength ${u.strength} instead of ${base.strength}`);
    if (u.ranged !== base.ranged) diff.push(`ranged ${u.ranged} instead of ${base.ranged}`);
    if (u.moves !== base.moves) diff.push(`movement ${u.moves} instead of ${base.moves}`);
    if (u.workRate) diff.push(`works ${Math.round((u.workRate - 1) * 100)}% faster`);
    if (u.sight !== base.sight) diff.push(`sight ${u.sight} instead of ${base.sight}`);
    if ((u.cityDefense ?? 0) !== (base.cityDefense ?? 0)) diff.push(`+${(u.cityDefense ?? 0) - (base.cityDefense ?? 0)}% defense in cities`);
    if ((u.cargo ?? 0) !== (base.cargo ?? 0)) diff.push(`cargo ${u.cargo ?? 0} instead of ${base.cargo ?? 0}`);
    if (u.trade && !base.trade) diff.push('can establish trade routes');
    if (u.startRank) diff.push(`starts as ${tipTerm(`rank:${u.startRank}`, esc(RANKS[u.startRank].name))}`);
    for (const a of u.startAwards ?? []) diff.push(`starts with ${AWARDS[a].icon} ${tipTerm(`award:${AWARDS[a].key}`, esc(AWARDS[a].name))}`);
    // Nested tooltips: unique unit, replaced unit, rank and awards.
    result.info = `<b>Unique unit:</b> ${u.icon} ${tipTerm(`unit:${sel.unique}`, esc(u.name))} replaces ${tipTerm(`unit:${u.replaces ?? sel.unique}`, esc(base.name))}${diff.length ? ` – ${diff.join(', ')}` : ''}.
      <br><b>Cities:</b> ${sel.cities.slice(0, 5).map(esc).join(', ')} …`;
    // Leader choice: compact buttons (portrait, name, trait symbols), plus "Random".
    const opt = (r: number, name: string, extra: string, img: string) => {
      const on = rulerIndex === r;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-ruler="${r}" class="leader-card"${disabled ? ' disabled' : ''}>
        ${img}<span class="leader-text"><strong>${name}</strong><span class="leader-traits">${extra}</span></span></button>`;
    };
    result.leaders = [
      ...sel.leaders.map((l, r) => opt(r, esc(l.name), l.traits.map((t) => cardTip(`trait:${t}`, TRAITS[t].icon)).join(''), face(l.name, 'small'))),
      opt(-1, 'Random', '', '<span class="leader-face small none" aria-hidden="true">?</span>'),
    ].join('');
  }
  // Profile of the chosen leader: large portrait, traits with effect, short text (English Wikipedia,
  // CC BY-SA) with source and image credit – all in one block so it is clear what the text belongs to.
  const ruler = sel?.leaders[rulerIndex];
  if (ruler) {
    const bio = leaderBio(ruler.name);
    const credit = bio
      ? `<small class="leader-credit">Text: <a href="${bio.url}" target="_blank" rel="noopener">Wikipedia – ${esc(bio.article)}</a>${bio.shortened ? ' (shortened)' : ''},
        <a href="${bio.textLicense.url}" target="_blank" rel="noopener">${esc(bio.textLicense.name)}</a>${bio.image
          ? ` · Image: ${esc(bio.image.artist)}, <a href="${bio.image.source}" target="_blank" rel="noopener">${esc(bio.image.license)}</a>` : ''}</small>`
      : '';
    result.bio = `${face(ruler.name, 'big')}
      <div class="leader-about">
        <strong class="leader-title">${esc(ruler.name)}</strong>
        ${ruler.traits.map((t) => `<div class="trait-line">${TRAITS[t].icon} <b>${tipTerm(`trait:${t}`, esc(TRAITS[t].name))}</b> – ${esc(TRAITS[t].description)}</div>`).join('')}
        ${bio ? `<details class="leader-history"><summary>About ${esc(ruler.name)}</summary><p>${esc(bio.text)}</p>${credit}</details>` : credit}
      </div>`;
  }
  // "Civilization color" shows the color of the chosen civilization (a color wheel for random).
  const own = people >= 0 ? `background: ${hex(slotColor(people))}` : 'background: conic-gradient(#e8453c, #f2c230, #2fbf71, #3c7be8, #9b4de0, #e8453c)';
  const dot = (c: number, style: string, label: string) => {
    const on = colorIndex === c;
    return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-color="${c}" class="color-dot${c < 0 ? ' auto' : ''}"
      style="${style}" title="${label}${takenColors.has(c) ? ' (taken)' : ''}" aria-label="${label}${takenColors.has(c) ? ' (taken)' : ''}"${disabled || takenColors.has(c) ? ' disabled' : ''}></button>`;
  };
  result.colors = [
    dot(-1, own, 'Civilization color'),
    ...Array.from({ length: PLAYER_COLOR_COUNT }, (_, c) => dot(c, `background: ${hex(slotColor(c))}`, PLAYER_COLOR_NAMES[c] ?? `Color ${c + 1}`)),
  ].join('');
  return result;
}
