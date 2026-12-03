import { DOCTRINES, type DoctrineCategory } from '../sim/rules/doctrines';
import type { ReligionView } from '../protocol';
import { FAITH_TO_FOUND, TENETS, type TenetKey } from '../sim/religion';
import { t } from '../i18n';
import { msg } from '../i18n/msg';
import * as N from '../i18n/rules';
import { say } from '../i18n/say';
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
      const target = e.target as HTMLElement;
      if (target === this.el || target.closest('[data-close]')) {
        this.hide();
        return;
      }
      if (target.closest('[data-act="found-religion"]')) {
        const tenet = (this.el.querySelector('#tenet') as HTMLSelectElement).value as TenetKey;
        onFoundReligion(tenet);
        return;
      }
      const b = target.closest<HTMLElement>('[data-doctrine]');
      if (!b || b.hasAttribute('disabled')) return;
      const id = Number(b.dataset.doctrine);
      if (await confirmAction({ title: t('doctrine.adopt', { name: N.doctrineName(id) }), message: t('doctrine.adoptText'), confirmLabel: t('doctrine.adoptOk'), cancelLabel: t('doctrine.adoptCancel') })) onChoose(id);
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
    // Founder: the reader ("you"), a met civilization (named as the view knows it) or an unknown one.
    const founder = (x: ReligionView['religions'][number]) => x.own ? t('doctrine.founderYou')
      : x.founder === null ? t('doctrine.founderUnknown') : say(msg('doctrine.founderName', { p: { player: x.founder } }));
    const list = r.religions.length
      ? `<ul>${r.religions.map((x) => `<li><b>${escapeUi(x.name)}</b> ${escapeUi(t('doctrine.foundedBy', { founder: founder(x) }))} – ${escapeUi(`${N.tenetName(x.tenet)}: ${N.tenetDescription(x.tenet)}`)} · ${t('doctrine.cities', { n: x.cities })}</li>`).join('')}</ul>`
      : `<p class="hint">${t('doctrine.noReligion')}</p>`;
    const found = r.foundBlocker === null
      ? `<div class="row"><label>${t('doctrine.tenet')} <select id="tenet">${TENETS.map((x) => `<option value="${x.key}">${escapeUi(`${N.tenetName(x.key)} – ${N.tenetDescription(x.key)}`)}</option>`).join('')}</select></label>
         <button type="button" data-act="found-religion">${t('doctrine.foundReligion')}</button></div>`
      : `<p class="hint">${escapeUi(t('doctrine.foundBlocked', { reason: say(r.foundBlocker) }))}</p>`;
    return `<section class="religion"><h3>${t('doctrine.religion')}</h3>
      <div class="religion-summary"><div><span>${t('doctrine.faith')}</span><strong>${r.faith}</strong><small>${t('doctrine.perTurn', { n: r.faithPerTurn })}</small></div><div><span>${t('doctrine.stateReligion')}</span><strong>${escapeUi(r.state ?? t('doctrine.none'))}</strong><small>${t('doctrine.faithToFound', { n: FAITH_TO_FOUND })}</small></div></div>
      ${found}${list}
      <p class="hint">${t('doctrine.spreadHint')}</p></section>`;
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
              <strong>${escapeUi(N.doctrineName(id))}</strong><small>${isActive ? t('doctrine.inEffect') : available ? t('doctrine.available') : escapeUi(t('doctrine.requires', { tech: N.techName(d.tech!) }))}</small>
              <span class="unlocks">${escapeUi(N.doctrineDescription(id))}</span></button>`;
          })
          .join('');
        return `<div class="tier"><h3>${escapeUi(N.doctrineCategoryName(cat))}</h3>${opts}</div>`;
      })
      .join('');
    replaceWindowContents(this.el, `<div class="tech-box panel doctrine-box ui-dialog">
      ${gameHeader(t('doctrine.title'), t('doctrine.subtitle'), 'doctrines')}
      <div class="window-content">
      <div class="tiers doctrines">${cols}</div>
      ${this.religionSection()}</div><footer class="ui-footer"><span>${this.upheaval ? t('doctrine.upheaval') : t('doctrine.changeCost')}</span><button type="button" class="primary" data-close>${t('doctrine.back')}</button></footer></div>`);
  }
}
