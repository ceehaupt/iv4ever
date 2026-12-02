import { CATEGORY_NAMES, DOCTRINES, type DoctrineCategory } from '../sim/rules/doctrines';
import { TECHS } from '../sim/rules/techs';
import type { ReligionView } from '../protocol';
import { FAITH_TO_FOUND, TENETS, type TenetKey } from '../sim/religion';
import { confirmDialog } from '../diag/diag';

/** Doctrines (P): one active doctrine per category; changing costs one turn of upheaval. */
export class DoctrinePanel {
  private readonly el = document.getElementById('doctrinepanel')!;
  private active: number[] = [];
  private upheaval = 0;
  private known: number[] = [];
  private religion: ReligionView | null = null;

  constructor(onChoose: (doctrine: number) => void, onFoundReligion: (tenet: TenetKey) => void) {
    this.el.addEventListener('click', (e) => {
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
      if (confirmDialog(`Adopt ${DOCTRINES[id].name}? This costs one turn of upheaval (no research, no gold).`)) onChoose(id);
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    this.el.hidden = !this.el.hidden;
    if (!this.el.hidden) this.render();
  }

  hide(): void {
    this.el.hidden = true;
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
      <p>Faith: <b>${r.faith}</b> (+${r.faithPerTurn}/turn from Shrine, Cathedral, Eternal Flame) · ${FAITH_TO_FOUND} to found ·
        State religion: <b>${r.state ?? 'none'}</b></p>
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
            return `<button type="button" class="tech ${isActive ? 'current' : available ? 'available' : 'locked'}" data-doctrine="${id}"
              ${available && !isActive && !this.upheaval ? '' : 'disabled'}>
              <strong>${d.name}</strong><small>${isActive ? 'active' : available ? 'available' : `requires ${TECHS[d.tech!].name}`}</small>
              <span class="unlocks">${d.description}</span></button>`;
          })
          .join('');
        return `<div class="tier"><h3>${CATEGORY_NAMES[cat]}</h3>${opts}</div>`;
      })
      .join('');
    this.el.innerHTML = `<div class="tech-box panel doctrine-box">
      <header><h2>Doctrines and religion</h2><span>${this.upheaval ? 'Upheaval – selectable again next turn' : 'A change costs one turn of upheaval'}</span>
      <button type="button" class="x" data-close title="Close (P / Esc)">✕</button></header>
      <div class="tiers doctrines">${cols}</div>
      ${this.religionSection()}</div>`;
  }
}
