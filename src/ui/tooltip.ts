/**
 * Nested tooltips: elements with `data-tip="…"` show a tooltip after a short delay (content from
 * glossary.ts). A bar fills up; after that the tooltip is pinned – you can move the mouse into it and hover
 * further terms there (arbitrarily deep). When the pointer leaves a tooltip together with its term, it and all
 * deeper ones close. Keyboard: focus opens (pinned immediately), Esc closes. Touch: tapping opens pinned.
 */
import { PLAYER_COLORS } from '../render/palette';
import type { UnitStyle } from '../render/unitLayer';
import { unitPortraitUrl } from '../render/unitPortrait';
import { DEFAULT_FIGURE_STYLE, type FigureStyle } from '../render/unitFigureStyle';
import { PERSONAS } from '../sim/rules/leaders';
import { tipHtml } from './glossary';
import { leaderImageUrl } from './leaderBios';
import { techImageUrl } from './techImages';

/** Look of the unit images in tooltips: configured style, in-game in the own color. */
let unitLook: { style: UnitStyle; color: number; appearance: FigureStyle } = { style: 'lowpoly', color: PLAYER_COLORS[0], appearance: DEFAULT_FIGURE_STYLE };
export function setTooltipUnitLook(style: UnitStyle, color: number, appearance: FigureStyle = DEFAULT_FIGURE_STYLE): void {
  unitLook = { style, color, appearance };
}

/** Image for the term (units, leader portraits), otherwise empty. */
function tipImage(id: string): string {
  const [kind, key] = id.split(':');
  if (kind === 'leader') {
    const [slot, r] = key.split('.').map(Number);
    const name = PERSONAS[slot]?.leaders[r]?.name;
    const url = name && leaderImageUrl(name);
    return url ? `<img class="tt-img leader" alt="" src="${url}">` : '';
  }
  if (kind === 'tech') {
    const url = techImageUrl(Number(key));
    return url ? `<img class="tt-img tech" alt="" src="${url}">` : '';
  }
  if (kind !== 'unit') return '';
  const url = unitPortraitUrl(Number(key), unitLook.style, unitLook.color, unitLook.appearance);
  return url ? `<img class="tt-img" alt="" src="${url}">` : '';
}

const SHOW_MS = 250;
const LOCK_MS = 700;
const CLOSE_MS = 180;

interface Tip {
  anchor: HTMLElement;
  el: HTMLElement;
  locked: boolean;
  lockTimer: number;
}

const stack: Tip[] = [];
let showTimer = 0;
let closeTimer = 0;
let pending: HTMLElement | null = null;
let installed = false;

/** Stack depth an element belongs to (−1 = outside all tooltips). */
function depthOf(node: Node | null): number {
  for (let d = stack.length - 1; d >= 0; d--) if (stack[d].el.contains(node)) return d;
  return -1;
}

function closeFrom(depth: number): void {
  while (stack.length > depth) {
    const t = stack.pop()!;
    clearTimeout(t.lockTimer);
    t.anchor.removeAttribute('aria-describedby');
    t.el.remove();
  }
}

/** Close all tooltips (e.g. when a window is redrawn). */
export function closeTooltips(): void {
  clearTimeout(showTimer);
  clearTimeout(closeTimer);
  pending = null;
  closeFrom(0);
}

function place(el: HTMLElement, anchor: HTMLElement): void {
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const gap = 6;
  let x = r.left;
  let y = r.bottom + gap;
  if (x + w > innerWidth - 8) x = Math.max(8, innerWidth - 8 - w);
  if (y + h > innerHeight - 8) y = Math.max(8, r.top - gap - h);
  el.style.left = `${Math.round(x)}px`;
  el.style.top = `${Math.round(y)}px`;
}

function open(anchor: HTMLElement, lockNow: boolean): void {
  const id = anchor.dataset.tip;
  if (!id) return;
  const html = tipHtml(id);
  if (!html) return;
  // Depth: one below the tooltip containing the term; close deeper/equal ones first.
  const depth = depthOf(anchor) + 1;
  if (stack[depth]?.anchor === anchor) return;
  closeFrom(depth);
  const el = document.createElement('div');
  el.className = 'tooltip';
  el.setAttribute('role', 'tooltip');
  el.id = `tooltip-${depth}`;
  el.innerHTML = `${tipImage(id)}${html}<div class="tt-lock" aria-hidden="true"></div>`;
  // Inside a modal <dialog> (top layer) the tooltip must live in the dialog, otherwise it stays behind it.
  (anchor.closest('dialog[open]') ?? document.body).append(el);
  place(el, anchor);
  anchor.setAttribute('aria-describedby', el.id);
  const tip: Tip = { anchor, el, locked: false, lockTimer: 0 };
  const lock = () => {
    tip.locked = true;
    el.classList.add('locked');
  };
  if (lockNow) lock();
  else {
    el.style.setProperty('--tt-lock-ms', `${LOCK_MS}ms`);
    el.classList.add('locking');
    tip.lockTimer = window.setTimeout(lock, LOCK_MS);
  }
  stack.push(tip);
}

/** Where is the pointer? Everything above the deepest "hit" level stays, the rest closes (with a short grace period). */
function track(target: Node | null): void {
  let keep = -1;
  for (let d = stack.length - 1; d >= 0; d--) {
    const t = stack[d];
    if (t.anchor.contains(target) || (t.locked && t.el.contains(target))) {
      keep = d;
      break;
    }
  }
  clearTimeout(closeTimer);
  if (keep < stack.length - 1) closeTimer = window.setTimeout(() => closeFrom(keep + 1), CLOSE_MS);
}

/** Call once (main page, Storybook): events on the document, applies to all `data-tip` elements. */
export function installTooltips(): void {
  if (installed) return;
  installed = true;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const target = e.target as HTMLElement;
    track(target);
    const anchor = target.closest<HTMLElement>('[data-tip]');
    if (anchor === pending) return;
    clearTimeout(showTimer);
    pending = anchor;
    if (!anchor) return;
    // No further tooltips open inside a tooltip that is not pinned yet.
    const d = depthOf(anchor);
    if (d >= 0 && !stack[d].locked) return;
    showTimer = window.setTimeout(() => {
      pending = null;
      if (anchor.isConnected) open(anchor, false);
    }, SHOW_MS);
  });
  document.addEventListener('pointerout', (e) => {
    if (!e.relatedTarget) track(null);
  });
  document.addEventListener('focusin', (e) => {
    const anchor = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (anchor) open(anchor, true);
  });
  document.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as Node | null;
    if (depthOf(next) < 0 && !stack.some((t) => t.anchor === next)) closeTooltips();
  });
  // Touch: tapping a term opens it pinned, tapping elsewhere closes.
  document.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest<HTMLElement>('[data-tip]');
    if (e.pointerType === 'touch' && anchor) {
      e.preventDefault();
      open(anchor, true);
      return;
    }
    if (depthOf(target) < 0 && !anchor) closeTooltips();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && stack.length) {
      e.stopPropagation();
      closeFrom(stack.length - 1);
    }
  }, true);
  addEventListener('scroll', closeTooltips, true);
}
