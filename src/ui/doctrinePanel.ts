import { CATEGORY_NAMES, DOCTRINES, type DoctrineCategory } from '../sim/rules/doctrines';
import { TECHS } from '../sim/rules/techs';
import type { ReligionView } from '../protocol';
import { FAITH_TO_FOUND, TENETS, type TenetKey } from '../sim/religion';
import { confirmAction } from './actionModal';
import { bindWindowFocus, escapeUi, gameHeader, replaceWindowContents } from './gameChrome';

/** Doctrines (P): one active doctrine per category; changing costs one turn of upheaval. */
export class DoctrinePanel {
  private readonly el = document.getElementById('doctrinepanel')!;
  private active: number[] = [];
  private upheaval = 0;
  private known: number[] = [];
  private religion: ReligionView | null = null;
  private returnFocus: HTMLElement | null = null;

  constructor(onChoose: (doctrine: number) => void, onFoundReligion: (tenet: TenetKey) => void) {
    bindWindowFocus(this.el);
    this.el.addEventListener('click', async (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) {
        this.hide();
        return;
      }
      if (t.closest('[data-act="found-religion"]')) {
        const tenet = (this.el.querySelector('#tenet') as HTMLSelectElement).value as TenetKey;
        onFoundReligion(tenet);
        return;
      }
      const b = t.closest<HTMLElement>('[data-doctrine]');
      if (!b || b.hasAttribute('disabled')) return;
      const id = Number(b.dataset.doctrine);
      if (await confirmAction({ title: `Adopt ${DOCTRINES[id].name}?`, message: 'Changing doctrine costs one turn of upheaval, with no research or gold income.', confirmLabel: 'Adopt doctrine', cancelLabel: 'Keep doctrine' })) onChoose(id);
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (!this.el.hidden) { this.hide(); return; }
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.el.hidden = false;
    this.render();
    this.el.querySelector<HTMLElement>('.ui-close')?.focus();
  }

  hide(): void {
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    this.el.hidden = true;
    this.returnFocus?.focus({ preventScroll: true });
  }

  update(active: number[], upheaval: number, known: number[], religion: ReligionView): void {
    this.active = active;
    this.upheaval = upheaval;
    this.known = known;
    this.religion = religion;
    if (this.open) this.render();
  }

  private religionSection(): string {
    const r = this.religion;
    if (!r) return '';
    const list = r.religions.length
      ? `<ul>${r.religions.map((x) => `<li><b>${x.name}</b> (founded by ${x.founder}) – ${x.tenet} · ${x.cities} ${x.cities === 1 ? 'city' : 'cities'}</li>`).join('')}</ul>`
      : '<p class="hint">No religion founded yet.</p>';
    const found = r.foundBlocker === null
      ? `<div class="row"><label>Tenet <select id="tenet">${TENETS.map((t) => `<option value="${t.key}">${t.name} – ${t.description}</option>`).join('')}</select></label>
         <button type="button" data-act="found-religion">Found religion</button></div>`
      : `<p class="hint">Found a religion: ${r.foundBlocker}</p>`;
    return `<section class="religion"><h3>Religion</h3>
      <div class="religion-summary"><div><span>Faith</span><strong>${r.faith}</strong><small>+${r.faithPerTurn} per turn</small></div><div><span>State religion</span><strong>${escapeUi(r.state ?? 'None')}</strong><small>${FAITH_TO_FOUND} faith to found a religion</small></div></div>
      ${found}${list}
      <p class="hint">Cities spread their religion to their surroundings; missionaries (Theology) convert a city immediately.</p></section>`;
  }

  private render(): void {
    const cats: DoctrineCategory[] = ['gov', 'econ', 'society'];
    const cols = cats
      .map((cat, slot) => {
        const opts = DOCTRINES.map((d, id) => ({ d, id }))
          .filter(({ d }) => d.category === cat)
          .map(({ d, id }) => {
            const available = d.tech === null || this.known.includes(d.tech);
            const isActive = this.active[slot] === id;
            return `<button type="button" aria-pressed="${isActive}" class="tech ${isActive ? 'current' : available ? 'available' : 'locked'}" data-doctrine="${id}"
              ${available && !isActive && !this.upheaval ? '' : 'disabled'}>
              <strong>${d.name}</strong><small>${isActive ? 'In effect' : available ? 'Available' : `Requires ${TECHS[d.tech!].name}`}</small>
              <span class="unlocks">${d.description}</span></button>`;
          })
          .join('');
        return `<div class="tier"><h3>${CATEGORY_NAMES[cat]}</h3>${opts}</div>`;
      })
      .join('');
    replaceWindowContents(this.el, `<div class="tech-box panel doctrine-box ui-dialog">
      ${gameHeader('Doctrines and religion', 'The ideas and beliefs that shape your civilization.', 'doctrines')}
      <div class="window-content">
      <div class="tiers doctrines">${cols}</div>
      ${this.religionSection()}</div><footer class="ui-footer"><span>${this.upheaval ? 'Upheaval in progress. Choose again next turn.' : 'Changing doctrine costs one turn of upheaval.'}</span><button type="button" class="primary" data-close>Back to world</button></footer></div>`);
  }
}
