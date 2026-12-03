import type { ResearchView } from '../protocol';
import { t } from '../i18n';
import * as N from '../i18n/rules';
import { canResearch, costTowards, nextStepTowards, TECHS, techCost } from '../sim/rules/techs';

import { techUnlocks } from '../sim/rules/catalog';
import { techUnlockHtml, tipTerm } from './glossary';
import { techImageUrl } from './techImages';
import { type People, PERSONAS } from '../sim/rules/leaders';
import { closeTooltips, installTooltips } from './tooltip';
import { bindWindowFocus, escapeUi, gameHeader, gameIcon, replaceWindowContents } from './gameChrome';

export { techUnlocks };

const plural = (n: number) => t('tech.turns', { n });

/** Inverse of the prerequisites: follow-up technologies per technology. */
const DEPENDENTS: number[][] = TECHS.map(() => []);
TECHS.forEach((t, id) => t.prereqs.forEach((p) => DEPENDENTS[p].push(id)));

/** One link: prerequisite `from` → follow-up technology `to`. */
interface Edge {
  from: number;
  to: number;
}
const EDGES: Edge[] = [];
TECHS.forEach((t, to) => t.prereqs.forEach((from) => EDGES.push({ from, to })));

/** All prerequisites of a technology, including indirect ones (the whole way there). */
function ancestorsOf(id: number): Set<number> {
  const out = new Set<number>();
  const visit = (k: number) => {
    for (const p of TECHS[k].prereqs) {
      if (out.has(p)) continue;
      out.add(p);
      visit(p);
    }
  };
  visit(id);
  return out;
}

/**
 * Layout of the cards: per tier the technologies from top to bottom. The order follows the
 * prerequisites (average of their positions) so the lines cross as little as possible.
 */
function planRows(): number[][] {
  const maxTier = Math.max(...TECHS.map((t) => t.tier));
  const pos = new Array<number>(TECHS.length).fill(0);
  const columns: number[][] = [];
  for (let tier = 1; tier <= maxTier; tier++) {
    const ids = TECHS.map((_, id) => id).filter((id) => TECHS[id].tier === tier);
    const key = (id: number) => {
      const ps = TECHS[id].prereqs;
      return ps.length ? ps.reduce((s, p) => s + pos[p], 0) / ps.length : id;
    };
    ids.sort((a, b) => key(a) - key(b) || a - b);
    ids.forEach((id, i) => {
      pos[id] = i;
    });
    columns.push(ids);
  }
  return columns;
}

/** Technology tree as an overlay: columns = tiers, a click sets the research goal. */
export class TechPanel {
  private readonly el = document.getElementById('techpanel')!;
  private research: ResearchView | null = null;
  /** Ongoing mouse panning: start point and scroll position of the box. */
  private drag: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;
  /** After panning, the following click should not trigger a research order. */
  private suppressClick = false;
  private returnFocus: HTMLElement | null = null;
  /** choice: compact window with only the technologies researchable now; tree: the whole tree. */
  private mode: 'choice' | 'tree' = 'tree';
  /** Own civilization: its unique unit replaces the standard unit, other civilizations' unique units are hidden. */
  private people: People | undefined;

  constructor(onGoal: (tech: number) => void) {
    bindWindowFocus(this.el);
    this.el.addEventListener('pointerdown', (e) => {
      const box = this.el.querySelector<HTMLElement>('.tech-scroll');
      if (!box || e.button !== 0 || !box.contains(e.target as Node)) return;
      this.suppressClick = false;
      this.drag = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop, moved: false };
    });
    window.addEventListener('pointermove', (e) => {
      const d = this.drag;
      const box = this.el.querySelector<HTMLElement>('.tech-scroll');
      if (!d || !box) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved) {
        if (Math.abs(dx) + Math.abs(dy) < 5) return;
        d.moved = true;
        box.classList.add('dragging');
      }
      box.scrollLeft = d.left - dx;
      box.scrollTop = d.top - dy;
    });
    window.addEventListener('pointerup', () => {
      if (this.drag?.moved) this.suppressClick = true;
      this.drag = null;
      this.el.querySelector('.tech-scroll')?.classList.remove('dragging');
    });
    this.el.addEventListener('click', (e) => {
      if (this.suppressClick) {
        this.suppressClick = false;
        return;
      }
      const t = e.target as HTMLElement;
      if (t.closest('[data-close]') || t === this.el) {
        this.hide();
        return;
      }
      if (t.closest('[data-full-tree]')) {
        this.mode = 'tree';
        this.render();
        this.el.querySelector<HTMLElement>('.ui-close')?.focus();
        return;
      }
      const node = t.closest<HTMLElement>('[data-tech]');
      if (node && !node.classList.contains('known')) {
        onGoal(Number(node.dataset.tech));
        // In the choice window the pick is the whole decision – back to the map.
        if (this.mode === 'choice') this.hide();
      }
    });
    // Hovering a technology highlights its path and the direct follow-up technologies.
    this.el.addEventListener('pointerover', (e) => {
      const node = (e.target as HTMLElement).closest<HTMLElement>('[data-tech]');
      this.highlight(node ? Number(node.dataset.tech) : -1);
    });
    window.addEventListener('resize', () => {
      if (this.open) this.drawLinks();
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  toggle(): void {
    if (this.open) this.hide();
    else this.show();
  }

  hide(): void {
    closeTooltips();
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    this.el.hidden = true;
    this.returnFocus?.focus({ preventScroll: true });
  }

  /** Whole technology tree. */
  show(): void {
    this.mode = 'tree';
    if (this.open) this.render();
    else this.reveal();
  }

  /**
   * Compact choice of the technologies researchable right now (after a discovery without a further goal),
   * with a button to the whole tree. Does nothing when everything is researched.
   */
  showChoice(): void {
    if (this.research && !this.choices(this.research).length) return;
    this.mode = 'choice';
    if (this.open) this.render();
    else this.reveal();
  }

  private reveal(): void {
    this.returnFocus = document.activeElement as HTMLElement | null;
    installTooltips(); // nested tooltips (units, buildings, prerequisites)
    this.el.hidden = false;
    this.render();
    this.el.querySelector<HTMLElement>('.ui-close')?.focus();
  }

  update(r: ResearchView): void {
    this.research = r;
    if (this.open) this.render();
  }

  /** Civilization of the player viewing the tree (PERSONAS slot); undefined = none (standard units only). */
  setPeople(slot: number | undefined): void {
    const people = slot !== undefined ? PERSONAS[slot] : undefined;
    if (people === this.people) return;
    this.people = people;
    if (this.open) this.render();
  }

  /** Short description for the turn display. */
  static summary(r: ResearchView): string {
    if (r.current < 0) return t('tech.none');
    const left = Math.max(0, techCost(r.current) - r.progress);
    const turns = r.perTurn > 0 ? plural(Math.max(1, Math.ceil(left / r.perTurn))) : '–';
    return `${N.techName(r.current)} (${Math.min(r.progress, techCost(r.current))}/${techCost(r.current)}, ${turns})`;
  }

  private highlight(id: number): void {
    const nodes = this.el.querySelectorAll<HTMLElement>('[data-tech]');
    nodes.forEach((n) => n.classList.remove('hl-self', 'hl-req', 'hl-dep'));
    // The whole way there: all prerequisites back to the roots (blue), direct follow-ups purple.
    const anc = id >= 0 ? ancestorsOf(id) : new Set<number>();
    if (id >= 0) {
      const dep = new Set(DEPENDENTS[id]);
      nodes.forEach((n) => {
        const k = Number(n.dataset.tech);
        if (k === id) n.classList.add('hl-self');
        else if (anc.has(k)) n.classList.add('hl-req');
        else if (dep.has(k)) n.classList.add('hl-dep');
      });
    }
    const svg = this.el.querySelector<SVGSVGElement>('.tech-links');
    svg?.classList.toggle('has-hl', id >= 0);
    this.el.querySelectorAll<SVGPathElement>('.tech-links path').forEach((p) => {
      const from = Number(p.dataset.from);
      const to = Number(p.dataset.to);
    // A link lies on the path if its target lies on the path (then its source does too).
      p.classList.toggle('hl-req', id >= 0 && (to === id || anc.has(to)));
      p.classList.toggle('hl-dep', id >= 0 && from === id && to !== id);
    });
  }

  /**
   * Draws every link at right angles: horizontally from card to card at the middle height of the tiles,
   * vertically in the middle of the gap between two tiers. Between tiers each link picks
   * the gaps with the shortest vertical path.
   */
  private drawLinks(): void {
    const box = this.el.querySelector<HTMLElement>('.tiers');
    const svg = this.el.querySelector<SVGSVGElement>('.tech-links');
    if (!box || !svg) return;
    const origin = box.getBoundingClientRect();
    const known = new Set(this.research?.known ?? []);
    const colEls = Array.from(this.el.querySelectorAll<HTMLElement>('.tier'));
    const cols = colEls.map((c) => c.getBoundingClientRect());
    const rects = new Map<number, DOMRect>();
    this.el.querySelectorAll<HTMLElement>('[data-tech]').forEach((n) => {
      rects.set(Number(n.dataset.tech), n.getBoundingClientRect());
    });
    const yOf = (r: DOMRect) => r.top + r.height / 2 - origin.top;

    // Possible pass-through heights in a tier: the gaps above, between and below the tiles.
    const gapCache = new Map<number, number[]>();
    const gapsOf = (tier: number): number[] => {
      const hit = gapCache.get(tier);
      if (hit) return hit;
      const cards = Array.from(colEls[tier - 1].querySelectorAll<HTMLElement>('[data-tech]')).map((c) =>
        c.getBoundingClientRect(),
      );
      const ys: number[] = [];
      let prevBottom = cards[0].top - 16;
      for (const r of cards) {
        ys.push((prevBottom + r.top) / 2 - origin.top);
        prevBottom = r.bottom;
      }
      ys.push(prevBottom + 8 - origin.top);
      gapCache.set(tier, ys);
      return ys;
    };

    // Shortest path through the gaps: one height per intermediate tier, the sum of the vertical segments is minimal.
    const shortestRoute = (y0: number, y1: number, tiers: number[]): number[] => {
      const layers = tiers.map(gapsOf);
      let prevCost = [0];
      let prevY = [y0];
      const back: number[][] = [];
      for (const ys of layers) {
        const cost: number[] = [];
        const from: number[] = [];
        for (const y of ys) {
          let best = Infinity;
          let arg = 0;
          prevY.forEach((py, i) => {
            const c = prevCost[i] + Math.abs(y - py);
            if (c < best) {
              best = c;
              arg = i;
            }
          });
          cost.push(best);
          from.push(arg);
        }
        back.push(from);
        prevCost = cost;
        prevY = ys;
      }
      let bestI = 0;
      let bestC = Infinity;
      prevY.forEach((py, i) => {
        const c = prevCost[i] + Math.abs(y1 - py);
        if (c < bestC) {
          bestC = c;
          bestI = i;
        }
      });
      const out: number[] = new Array(layers.length).fill(0);
      let idx = bestI;
      for (let k = layers.length - 1; k >= 0; k--) {
        out[k] = layers[k][idx];
        idx = back[k][idx];
      }
      return out;
    };

    interface Route {
      e: Edge;
      y0: number;
      x0: number;
      x1: number;
      stops: { tier: number; y: number }[];
    }
    const routes: Route[] = [];
    for (const e of EDGES) {
      const from = rects.get(e.from);
      const to = rects.get(e.to);
      if (!from || !to) continue;
      const tiers: number[] = [];
      for (let t = TECHS[e.from].tier + 1; t < TECHS[e.to].tier; t++) tiers.push(t);
      const ys = shortestRoute(yOf(from), yOf(to), tiers);
      const stops = tiers.map((tier, k) => ({ tier, y: ys[k] }));
      stops.push({ tier: TECHS[e.to].tier, y: yOf(to) });
      routes.push({ e, y0: yOf(from), x0: from.right - origin.left, x1: to.left - origin.left, stops });
    }

    // Vertical segments run centered in the gap in front of the respective tier. Overlaps are allowed.
    const gapCenter = (tier: number) => (cols[tier - 2].right + cols[tier - 1].left) / 2 - origin.left;

    const parts: string[] = [];
    for (const route of routes) {
      const { e } = route;
      let y = route.y0;
      const pts = [`${route.x0},${y}`];
      for (const st of route.stops) {
        const x = gapCenter(st.tier);
        pts.push(`${x},${y}`, `${x},${st.y}`);
        y = st.y;
      }
      pts.push(`${route.x1},${y}`);
      const cls = known.has(e.from) ? 'link met' : 'link';
      parts.push(`<path class="${cls}" data-from="${e.from}" data-to="${e.to}" d="M${pts.join(' L')}"/>`);
    }
    const w = box.scrollWidth;
    const h = box.scrollHeight;
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = parts.join('');
  }

  /** Technologies whose prerequisites are all known (not yet researched). */
  private choices(r: ResearchView): number[] {
    const known = new Uint8Array(TECHS.length);
    for (const t of r.known) known[t] = 1;
    return TECHS.flatMap((_, id) => (!known[id] && canResearch(known, id) ? [id] : []));
  }

  private render(): void {
    const r = this.research;
    if (!r) return;
    const known = new Uint8Array(TECHS.length);
    for (const t of r.known) known[t] = 1;
    const path = new Set<number>();
    if (r.goal >= 0) {
      // Mark all remaining steps up to the goal.
      const sim = known.slice();
      for (let k = 0; k < TECHS.length; k++) {
        const step = nextStepTowards(sim, r.goal);
        if (step < 0) break;
        path.add(step);
        sim[step] = 1;
      }
    }
    const card = (id: number): string => {
      const tech = TECHS[id];
      const state = known[id]
        ? 'known'
        : id === r.current
          ? 'current'
          : path.has(id)
            ? 'path'
            : canResearch(known, id)
              ? 'available'
              : 'locked';
      const reqs = tech.prereqs.length
        ? `<span class="reqs">${t('tech.requires')} ${tech.prereqs
            .map((p) => `<span class="req${known[p] ? ' met' : ''}">${tipTerm(`tech:${p}`, escapeUi(N.techName(p)), false)}</span>`)
            .join(', ')}</span>`
        : `<span class="reqs none">${t('tech.noPrereqs')}</span>`;
      const unlocks = techUnlockHtml(id, false, { people: this.people });
      const cost = known[id] ? t('tech.researched') : `${techCost(id)} 🔬`;
      const turns = !known[id] && r.perTurn > 0 ? ` · ~${plural(Math.ceil(costTowards(known, id) / r.perTurn))}` : '';
      // Choice window: period image and descriptive text – there is room, and it is the moment of decision.
      const pic = this.mode === 'choice' ? techImageUrl(id) : undefined;
      const about = this.mode === 'choice' ? `<span class="tech-about">${escapeUi(N.techDescription(id))}</span>` : '';
      return `<button type="button" class="tech ${state}" data-tech="${id}">
        ${pic ? `<img class="tech-pic" alt="" src="${pic}">` : ''}<strong>${escapeUi(N.techName(id))}</strong><small>${cost}${turns}</small>
        ${about}${reqs}
        ${unlocks.length ? `<span class="unlocks">${unlocks.join('<br>')}</span>` : ''}
      </button>`;
    };
    if (this.mode === 'choice') {
      // Cheapest first: what is done soonest comes first.
      const ids = this.choices(r).sort((a, b) => techCost(a) - techCost(b) || a - b);
      replaceWindowContents(this.el, `
        <div class="tech-box tech-choice panel ui-dialog">
          ${gameHeader(t('tech.choiceTitle'), t('tech.choiceSubtitle'), 'research')}
          <div class="tech-choice-grid">${ids.map(card).join('')}</div>
          <footer class="ui-footer"><span>${t('tech.choiceFooter')}</span><div class="ui-footer-actions"><button type="button" class="ui-button" data-full-tree>${gameIcon('research')}<span>${t('tech.fullTree')}</span></button></div></footer>
        </div>`);
      return;
    }
    const columns = planRows().map(
      (ids, i) => `<div class="tier"><h3>${t('tech.tier', { n: i + 1 })}</h3>${ids.map(card).join('')}</div>`,
    );
    replaceWindowContents(this.el, `
      <div class="tech-box panel ui-dialog">
        ${gameHeader(t('tech.title'), t('tech.subtitle'), 'research')}
        <div class="research-status"><strong>${escapeUi(TechPanel.summary(r))}</strong><small>${t('tech.status', { perTurn: r.perTurn, known: r.known.length, total: TECHS.length })}</small></div>
        <div class="tech-scroll"><div class="tiers"><svg class="tech-links" aria-hidden="true"></svg>${columns.join('')}</div></div>
        <footer class="ui-footer"><span>${t('tech.footerGoal')}<br />${t('tech.footerDrag')}</span><div class="research-legend"><span><i></i>${t('tech.legendKnown')}</span><span class="current"><i></i>${t('tech.legendCurrent')}</span><span class="available"><i></i>${t('tech.legendAvailable')}</span></div></footer>
      </div>`);
    this.drawLinks();
  }
}
