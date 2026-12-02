import type { GameView } from '../protocol';

/**
 * Getting-started help: steps appear in order and count as done as soon as the game view shows
 * that the player has carried out the step.
 */
interface Step {
  title: string;
  text: string;
  done?: (v: GameView, start: { explored: number }) => boolean;
}

const STEPS: Step[] = [
  {
    title: 'Welcome to IV4ever',
    text: 'Drag the map with the mouse or WASD, zoom with the mouse wheel. A left click selects units, cities and tiles; a right click moves the selected unit there (or attacks). On touch screens: long press.',

  },
  {
    title: 'Found your capital',
    text: 'Select the settler (⛺) and press <kbd>B</kbd> – the start tile is a good spot.',
    done: (v) => v.cities.some((c) => c.owner === v.human),
  },
  {
    title: 'What should be built?',
    text: 'In the city view you choose what to build, e.g. a warrior for defense or a worker.',
    done: (v) => v.cities.some((c) => c.owner === v.human && !!c.own && c.own.queue.length > 0),
  },
  {
    title: 'Choose a research goal',
    text: 'Open the technology tree with <kbd>T</kbd> and click a goal. Prerequisites are researched automatically.',
    done: (v) => v.research.current >= 0 || v.research.known.length > 0,
  },
  {
    title: 'Explore the world',
    text: 'Select the scout (Tab) and right-click a distant target. The preview shows the turns.',
    done: (v, s) => countExplored(v) > s.explored + 25,
  },
  {
    title: 'End the turn',
    text: 'Once all units have orders, end the turn with <kbd>Enter</kbd>.',
    done: (v) => v.turn >= 3,
  },
  {
    title: 'Keep it up!',
    text: 'Diplomacy <kbd>K</kbd>, doctrines <kbd>P</kbd>, handbook <kbd>F1</kbd>, settings ⚙. Good luck!',
  },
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
    this.el.innerHTML = `<strong>${s.title}</strong> <small>${this.step + 1}/${STEPS.length}</small><p>${s.text}</p>
      <div>${s.done ? '' : '<button type="button" data-act="next">Next</button>'} <button type="button" data-act="skip">End tutorial</button></div>`;
    this.el.hidden = false;
  }
}
