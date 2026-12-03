import type { GameView } from '../protocol';
import { t } from '../i18n';

/**
 * Getting-started help: steps appear in order and count as done as soon as the game view shows
 * that the player has carried out the step. Texts: language files tutorial.<step> (title) and tutorial.<step>Html.
 */
interface Step {
  key: 'welcome' | 'found' | 'build' | 'research' | 'explore' | 'endTurn' | 'done';
  done?: (v: GameView, start: { explored: number }) => boolean;
}

const STEPS: Step[] = [
  { key: 'welcome' },
  { key: 'found', done: (v) => v.cities.some((c) => c.owner === v.human) },
  { key: 'build', done: (v) => v.cities.some((c) => c.owner === v.human && !!c.own && c.own.queue.length > 0) },
  { key: 'research', done: (v) => v.research.current >= 0 || v.research.known.length > 0 },
  { key: 'explore', done: (v, s) => countExplored(v) > s.explored + 25 },
  { key: 'endTurn', done: (v) => v.turn >= 3 },
  { key: 'done' },
];

function countExplored(v: GameView): number {
  let n = 0;
  for (let i = 0; i < v.fog.length; i++) if (v.fog[i]) n++;
  return n;
}

export class Tutorial {
  private readonly el = document.getElementById('tutorial')!;
  private step = 0;
  private active = false;
  private start = { explored: 0 };

  constructor(private readonly onFinish: () => void) {
    this.el.addEventListener('click', (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'next') this.advance();
      else if (act === 'skip') this.finish();
    });
  }

  begin(v: GameView): void {
    this.active = true;
    this.step = 0;
    this.start = { explored: countExplored(v) };
    this.render();
  }

  stop(): void {
    this.active = false;
    this.el.hidden = true;
  }

  update(v: GameView): void {
    if (!this.active) return;
    // Skip completed steps (several at once, too).
    while (this.step < STEPS.length && STEPS[this.step].done?.(v, this.start)) this.step++;
    if (this.step >= STEPS.length) this.finish();
    else this.render();
  }

  private advance(): void {
    this.step++;
    if (this.step >= STEPS.length) this.finish();
    else this.render();
  }

  private finish(): void {
    this.stop();
    this.onFinish();
  }

  private render(): void {
    const s = STEPS[this.step];
    this.el.innerHTML = `<strong>${t(`tutorial.${s.key}`)}</strong> <small>${this.step + 1}/${STEPS.length}</small><p>${t(`tutorial.${s.key}Html`)}</p>
      <div>${s.done ? '' : `<button type="button" data-act="next">${t('tutorial.next')}</button>`} <button type="button" data-act="skip">${t('tutorial.skip')}</button></div>`;
    this.el.hidden = false;
  }
}
