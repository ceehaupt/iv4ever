/**
 * Emblems of the civilizations – our own design: a heater shield in the civilization's color with a metallic gold rim,
 * a soft gloss and a symbol. Built as SVG (crisp at any size, no image files). Motifs freely chosen and historically
 * inspired; deliberately no religious signs and no emblems from other games.
 */

/** Symbol per civilization (same order as PERSONAS). */
export const EMBLEM_MOTIFS = [
  'laurel', // Romans
  'owl', // Greeks
  'pyramid', // Egyptians
  'lion', // Persians
  'sun', // Aztecs
  'elephant', // Indians
  'tulip', // Ottomans
  'mountain', // Inca
  'blossom', // Japanese
  'soyombo', // Mongols
  'pagoda', // Chinese
  'ship', // Norsemen
  'fleur', // French
  'boar', // Germans
  'rose', // English
  'castle', // Spanish
  'armillary', // Portuguese
  'cowhide', // Zulu
] as const;
export type EmblemMotif = (typeof EMBLEM_MOTIFS)[number];

const OUTLINE = '#141820';

// ---------------------------------------------------------------- SVG building blocks (motif space −50…50)

const f = (n: number) => String(Math.round(n * 10) / 10);

/** Filled shape with outline (main motif parts). */
const P = (d: string) => `<path d="${d}" class="m"/>`;
/** Inner shading/detail in the outline color (no outline). */
const S = (d: string, o = 0.28) => `<path d="${d}" fill="var(--l)" opacity="${o}"/>`;
/** Outline-colored line (feathers, folds). */
const L = (d: string, w = 2.6) => `<path d="${d}" fill="none" stroke="var(--l)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** Thick motif-colored stroke with outline (stems, trunks, rings). */
const T = (d: string, w: number) =>
  `<path d="${d}" fill="none" stroke="var(--l)" stroke-width="${w + 4}" stroke-linecap="round" stroke-linejoin="round"/>` +
  `<path d="${d}" fill="none" stroke="url(#mf)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const C = (x: number, y: number, r: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" class="m"/>`;
const E = (x: number, y: number, rx: number, ry: number, rot = 0) =>
  `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${rot} ${f(x)} ${f(y)})" class="m"/>`;
/** Small dot in the outline color (eyes, seeds). */
const D = (x: number, y: number, r: number) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="var(--l)"/>`;
/** Left/right symmetric: the right half is drawn, the left half mirrored. */
const M = (half: string) => `<g>${half}</g><g transform="scale(-1 1)">${half}</g>`;
/** n copies rotated around the center. */
const R = (n: number, part: string, start = 0) =>
  Array.from({ length: n }, (_, k) => `<g transform="rotate(${f(start + (k * 360) / n)})">${part}</g>`).join('');

/** n short rays around (cx, cy) between radius r0 and r1. */
const rays = (cx: number, cy: number, n: number, r0: number, r1: number, w = 2.4) =>
  L(Array.from({ length: n }, (_, k) => {
    const a = (k * 2 * Math.PI) / n;
    return `M${f(cx + r0 * Math.cos(a))} ${f(cy + r0 * Math.sin(a))} L${f(cx + r1 * Math.cos(a))} ${f(cy + r1 * Math.sin(a))}`;
  }).join(" "), w);

/** Star/jagged ring with n points as path data. */
function star(n: number, ro: number, ri: number, cx = 0, cy = 0, rot = -90): string {
  const pts = Array.from({ length: n * 2 }, (_, k) => {
    const r = k % 2 ? ri : ro;
    const a = ((rot + (k * 180) / n) * Math.PI) / 180;
    return `${f(cx + r * Math.cos(a))} ${f(cy + r * Math.sin(a))}`;
  });
  return `M${pts.join(' L')}Z`;
}

/** Scalloped ring (mane, petals): n bulges between radius ri and ro. */
function scallop(n: number, ro: number, ri: number): string {
  let d = '';
  for (let k = 0; k < n; k++) {
    const a0 = ((-90 + (k * 360) / n) * Math.PI) / 180;
    const a1 = ((-90 + ((k + 1) * 360) / n) * Math.PI) / 180;
    const am = (a0 + a1) / 2;
    const p0 = `${f(ri * Math.cos(a0))} ${f(ri * Math.sin(a0))}`;
    const c = `${f(ro * 1.08 * Math.cos(am))} ${f(ro * 1.08 * Math.sin(am))}`;
    const p1 = `${f(ri * Math.cos(a1))} ${f(ri * Math.sin(a1))}`;
    d += k === 0 ? `M${p0} Q${c} ${p1}` : ` Q${c} ${p1}`;
  }
  return `${d}Z`;
}

const MOTIFS: Record<EmblemMotif, () => string> = {
  // Laurel wreath tied with a ribbon
  laurel: () => {
    // Right branch: leaves along an arc from the bottom (100°) up to the top (−70°), alternating outside/inside.
    let leaves = '';
    // Leaves follow the arc (long axis along the tangent), tilted alternately outwards and inwards.
    for (let k = 0; k <= 10; k++) {
      const deg = 88 - k * 15;
      const a = (deg * Math.PI) / 180;
      const side = k % 2 ? -1 : 1;
      const r = 35 + side * 4.5;
      leaves += E(r * Math.cos(a), -2 + r * Math.sin(a), 3.8, 8.5, deg + side * 32);
    }
    const branch = T('M3 33 A35 35 0 0 0 20 -30', 2.2) + leaves;
    return (
      M(branch) +
      P('M-3 33 C-8 38 -14 40 -16 46 C-10 44 -6 42 -2 38 Z') +
      P('M3 33 C8 38 14 40 16 46 C10 44 6 42 2 38 Z') +
      C(0, 34, 4)
    );
  },

  // Owl from the front with ear tufts, big eyes and feathered chest
  owl: () =>
    M(P('M8 -22 L19 -40 L23 -20 Z')) +
    E(0, 6, 25, 33) +
    M(S('M25 4 C24 20 16 32 4 38 C14 30 19 18 18 4 Z', 0.3)) +
    M(C(10, -11, 10) + `<circle cx="10" cy="-11" r="6.5" fill="var(--l)" opacity="0.18"/>` + D(10, -11, 4) +
      `<circle cx="8.6" cy="-12.4" r="1.4" fill="url(#mf)"/>`) +
    P('M-4 -2 L4 -2 L0 8 Z') +
    L('M-10 14 L-5 18 L0 14 L5 18 L10 14 M-12 23 L-6 27 L0 23 L6 27 L12 23 M-8 31 L-3 34 L2 31 L7 34') +
    M(L('M5 38 L5 43 M5 41 L1 44 M5 41 L9 44', 2.4)),

  // Two pyramids under a radiant sun disk
  pyramid: () =>
    C(24, -27, 10) +
    rays(24, -27, 12, 13, 18) +
    P('M-47 36 L-28 4 L-12 36 Z') +
    P('M-40 36 L-2 -28 L38 36 Z') +
    S('M-2 -28 L10 36 L38 36 Z', 0.32) +
    L('M-26 12 L22 12 M-14 -8 L9 -8 M-34 26 L31 26', 1.8) +
    L('M-46 36 L46 36', 3),

  // Lion's head from the front: scalloped mane, ears, muzzle
  lion: () =>
    `<path d="${scallop(14, 42, 31)}" class="m"/>` +
    `<path d="${scallop(14, 33, 26)}" fill="var(--l)" opacity="0.16"/>` +
    M(C(16, -18, 6.5) + `<circle cx="16" cy="-18" r="3" fill="var(--l)" opacity="0.3"/>`) +
    C(0, 2, 22) +
    M(D(8, -4, 2.6) + L('M4 -9 L12 -8', 2)) +
    E(0, 10, 9, 7) +
    P('M-5 5 L5 5 L0 10 Z') +
    L('M0 10 L0 13 M-7 15 Q0 20 7 15') +
    M(D(5, 11, 0.9) + D(7, 9, 0.9)),

  // Radiant sun: long and short rays, ring, face
  sun: () =>
    `<path d="${star(8, 46, 26)}" class="m"/>` +
    `<path d="${star(8, 38, 26, 0, 0, -67.5)}" class="m"/>` +
    C(0, 0, 24) +
    `<circle r="17" fill="none" stroke="var(--l)" stroke-width="2.2" stroke-dasharray="3 3"/>` +
    M(D(6, -4, 2.4) + L('M2 -9 L10 -8', 2)) +
    L('M-6 7 Q0 11 6 7') +
    P('M-2 -1 L2 -1 L0 4 Z'),

  // Elephant in profile, trunk raised, with tusk and ornamental saddle blanket
  elephant: () =>
    [-24, -12, 8, 19].map((x) => P(`M${x - 5} 12 L${x + 5} 12 L${x + 5} 36 Q${x} 38 ${x - 5} 36 Z`)).join('') +
    E(-4, 4, 30, 19) +
    L('M-34 0 C-40 2 -42 8 -40 14', 2.6) +
    C(20, -8, 15) +
    T('M30 -2 C38 6 40 18 36 26 C34 30 30 30 30 26', 7) +
    P('M10 -18 C2 -14 2 4 10 8 C16 4 16 -10 10 -18 Z') +
    S('M10 -14 C6 -10 6 0 10 4 C13 0 13 -8 10 -14 Z', 0.25) +
    P('M28 4 C34 8 40 8 44 4 C40 3 34 2 29 0 Z') +
    D(24, -12, 2.2) +
    P('M-22 -12 L4 -12 L2 4 L-20 4 Z') +
    L('M-20 -2 L2 -2', 1.8),

  // Three-petaled tulip with stem and leaves
  tulip: () =>
    T('M0 -2 C0 14 -1 28 0 42', 4) +
    M(P('M0 30 C10 22 22 10 28 -4 C24 14 14 24 0 36 Z') + S('M2 32 C10 26 18 16 24 4 C18 18 10 26 2 34 Z', 0.25)) +
    M(P('M2 -2 C16 -4 22 -20 18 -36 C12 -28 6 -20 2 -2 Z')) +
    P('M0 -40 C11 -32 13 -12 0 -2 C-13 -12 -11 -32 0 -40 Z') +
    S('M0 -36 C6 -28 7 -14 0 -5 C3 -14 3 -28 0 -36 Z', 0.25),

  // Mountain range with snow caps under the sun
  mountain: () =>
    C(-24, -28, 9) +
    rays(-24, -28, 8, 12, 17, 2.2) +
    P('M-46 36 L-22 -6 L-12 6 L4 -28 L22 2 L30 -8 L46 36 Z') +
    S('M4 -28 L12 36 L46 36 L30 -8 L22 2 Z', 0.3) +
    `<path d="M4 -28 L-5 -12 L0 -14 L4 -9 L9 -14 L13 -13 Z" fill="var(--snow)" stroke="var(--l)" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M-22 -6 L-28 4 L-24 2 L-21 5 L-17 1 Z" fill="var(--snow)" stroke="var(--l)" stroke-width="1.8" stroke-linejoin="round"/>` +
    L('M-36 26 L-26 20 L-16 26 L-6 18 L4 26 L14 20 L24 26 L36 20', 1.8),

  // Cherry blossom: five notched petals around a stamen center
  blossom: () =>
    R(5, P('M0 -6 C-13 -14 -17 -32 -6 -40 L0 -34 L6 -40 C17 -32 13 -14 0 -6 Z') + S('M0 -9 C-6 -16 -7 -28 -2 -34 L0 -30 Z', 0.2)) +
    C(0, 0, 8) +
    R(5, L('M0 -7 L0 -15', 1.6) + D(0, -16, 1.8), 36) +
    D(0, 0, 2.4),

  // Upper part of the Soyombo: three-tongued flame above the sun (circle) above the crescent moon
  soyombo: () =>
    // Flame as one piece: wide base, three wavy tongues licking outwards, a bright core
    P('M0 -19 C-10 -19 -16 -25 -14 -33 C-13 -38 -16 -43 -20 -48 C-13 -47 -9 -42 -8 -37 C-8 -44 -5 -51 0 -59 C5 -51 8 -44 8 -37 C9 -42 13 -47 20 -48 C16 -43 13 -38 14 -33 C16 -25 10 -19 0 -19 Z') +
    `<path d="M0 -23 C-6 -24 -8 -30 -4 -37 C-3 -33 -1 -32 0 -40 C2 -33 6 -31 5 -27 C4 -24 2 -23 0 -23 Z" fill="var(--l)" opacity="0.22"/>` +
    C(0, -2, 13) +
    `<circle cx="0" cy="-2" r="7" fill="var(--l)" opacity="0.18"/>` +
    // Crescent: outer half circle, inner flatter half ellipse through the same tips (radii must reach the tips)
    P('M-25 14 A25 25 0 0 0 25 14 A25 14 0 0 1 -25 14 Z') +
    S('M-20 20 A22 18 0 0 0 20 20 A20 11 0 0 1 -20 20 Z', 0.18),

  // Three-tiered pagoda with upturned eaves
  pagoda: () => {
    const roof = (y: number, w: number) =>
      P(`M${-w - 7} ${y + 1} C${-w * 0.7} ${y - 1} ${-w * 0.35} ${y - 6} 0 ${y - 10} C${w * 0.35} ${y - 6} ${w * 0.7} ${y - 1} ${w + 7} ${y + 1} L${w - 2} ${y + 5} L${-w + 2} ${y + 5} Z`);
    const body = (y: number, w: number, h: number) => P(`M${-w} ${y} L${w} ${y} L${w} ${y + h} L${-w} ${y + h} Z`);
    return (
      T('M0 -46 L0 -34', 2.4) + C(0, -46, 2.4) +
      body(-26, 9, 10) + roof(-26, 16) +
      body(-8, 13, 12) + roof(-8, 23) +
      body(12, 18, 24) + roof(12, 30) +
      `<path d="M-5 36 L-5 26 Q0 20 5 26 L5 36 Z" fill="var(--l)" opacity="0.55"/>` +
      M(`<rect x="9" y="22" width="4" height="7" fill="var(--l)" opacity="0.45"/>`) +
      L('M-24 36 L24 36', 3)
    );
  },

  // Longship with dragon prow, striped square sail, shields and waves
  ship: () =>
    T('M0 -42 L0 14', 3) +
    P('M-28 -34 L28 -34 L26 6 L-26 6 Z') +
    S('M-12 -34 L-4 -34 L-4 6 L-12 6 Z M4 -34 L12 -34 L12 6 L4 6 Z', 0.35) +
    L('M-30 -34 L30 -34', 3) +
    P('M-44 10 C-36 30 36 30 42 10 L36 14 L-36 14 Z') +
    P('M36 14 C42 4 46 -8 40 -16 C36 -20 31 -16 33 -12 C36 -8 36 0 32 10 Z') +
    D(38, -12, 1.4) +
    P('M-36 14 C-42 6 -46 -2 -42 -8 C-40 -4 -38 2 -34 8 Z') +
    [-24, -12, 0, 12, 24].map((x) => C(x, 18, 4.4) + D(x, 18, 1.4)).join('') +
    L('M-46 36 Q-40 32 -34 36 T-22 36 T-10 36 T2 36 T14 36 T26 36 T38 36 T50 36', 2.4),

  // Fleur-de-lis: tall middle petal, two curling side petals, binding band and lower spurs
  fleur: () =>
    M(P('M4 -2 C8 -16 20 -27 33 -23 C44 -19 45 -5 36 -1 C35 -9 29 -12 24 -8 C19 -4 15 1 9 4 Z') +
      S('M8 -2 C12 -13 22 -21 32 -19 C24 -17 16 -10 10 0 Z', 0.25) +
      P('M5 12 C10 18 18 26 28 27 C22 33 12 31 5 24 Z')) +
    P('M0 -46 C9 -35 13 -20 7 -6 L0 4 L-7 -6 C-13 -20 -9 -35 0 -46 Z') +
    S('M0 -42 C5 -32 7 -20 3 -8 L0 -2 C3 -16 3 -30 0 -42 Z', 0.25) +
    P('M-5 12 L5 12 L3 32 L0 37 L-3 32 Z') +
    P('M-17 3 L17 3 Q19 7.5 17 12 L-17 12 Q-19 7.5 -17 3 Z') +
    L('M-11 7.5 L11 7.5', 1.6),

  // Boar in profile with bristle crest and tusk
  boar: () =>
    L('M-40 2 C-46 -2 -46 -10 -42 -10', 2.6) +
    [-30, -22, 14, 22].map((x) => P(`M${x - 4} 10 L${x + 4} 10 L${x + 4} 34 Q${x} 36 ${x - 4} 34 Z`)).join('') +
    P('M-26 -15 L-22 -24 L-18 -18 L-12 -27 L-8 -20 L-2 -29 L2 -22 L8 -28 L10 -19 Z') +
    P('M-40 6 C-40 -10 -26 -20 -8 -20 C2 -26 12 -24 20 -16 C28 -12 36 -8 42 -2 L44 6 C40 10 32 10 26 8 C20 14 14 16 8 16 C-10 18 -30 18 -40 6 Z') +
    S('M-40 6 C-30 16 -10 16 8 14 C14 14 20 12 26 8 C20 16 0 20 -14 19 C-28 18 -38 12 -40 6 Z', 0.25) +
    P('M14 -18 L10 -30 L21 -20 Z') +
    `<path d="M33 6 C37 2 39 -4 37 -9 C35 -4 33 0 29 4 Z" fill="var(--snow)" stroke="var(--l)" stroke-width="2" stroke-linejoin="round"/>` +
    E(43, 2, 2.4, 4.2) +
    D(25, -8, 2.2),

  // Rose: two rings of petals, sepals between, seeded center
  rose: () =>
    R(5, `<path d="M-6 -42 L0 -50 L6 -42 Z" class="m"/>`, 36) +
    R(5, P('M0 -6 C-18 -10 -24 -34 -10 -42 C-6 -44 -2 -42 0 -38 C2 -42 6 -44 10 -42 C24 -34 18 -10 0 -6 Z')) +
    R(5, P('M0 -2 C-11 -6 -14 -20 -6 -25 C-3 -26 -1 -25 0 -22 C1 -25 3 -26 6 -25 C14 -20 11 -6 0 -2 Z'), 36) +
    C(0, 0, 9) +
    R(7, D(0, -5, 1.5)) +
    D(0, 0, 1.6),

  // Castle with three crenellated towers, gate and windows
  castle: () => {
    const tower = (x0: number, x1: number, y: number) => {
      const n = 3;
      const w = (x1 - x0) / (2 * n - 1);
      let d = `M${x0} 38 L${x0} ${y}`;
      for (let k = 0; k < 2 * n - 1; k++) {
        const x = x0 + k * w;
        const top = k % 2 ? y + 6 : y;
        d += ` L${f(x)} ${top} L${f(x + w)} ${top}`;
      }
      return P(`${d} L${x1} 38 Z`);
    };
    return (
      tower(-42, -18, -18) + tower(18, 42, -18) + tower(-17, 17, -40) +
      S('M8 -34 L17 -34 L17 38 L8 38 Z', 0.22) +
      `<path d="M-9 38 L-9 22 A9 9 0 0 1 9 22 L9 38 Z" fill="var(--l)" opacity="0.6"/>` +
      L('M-9 38 L-9 22 A9 9 0 0 1 9 22 L9 38', 2.4) +
      M(`<path d="M28 0 L28 -6 A2.5 2.5 0 0 1 33 -6 L33 0 Z" fill="var(--l)" opacity="0.6"/>`) +
      `<path d="M-2.5 -14 L-2.5 -20 A2.5 2.5 0 0 1 2.5 -20 L2.5 -14 Z" fill="var(--l)" opacity="0.6"/>` +
      L('M-42 14 L-18 14 M18 14 L42 14 M-17 4 L17 4', 1.6)
    );
  },

  // Tall oval cowhide shield with dappled patches and a central stick, two crossed spears behind
  cowhide: () =>
    M(T('M-28 40 L24 -34', 3) + P('M24 -34 C27 -40 32 -44 36 -46 C35 -41 32 -36 28 -32 Z')) +
    E(0, 0, 19, 40) +
    `<ellipse cx="-9" cy="-18" rx="6" ry="8" fill="var(--l)" opacity="0.55"/>` +
    `<ellipse cx="9" cy="6" rx="7" ry="9" fill="var(--l)" opacity="0.55"/>` +
    `<ellipse cx="-7" cy="24" rx="5" ry="6" fill="var(--l)" opacity="0.55"/>` +
    `<ellipse cx="8" cy="-28" rx="3.5" ry="4" fill="var(--l)" opacity="0.55"/>` +
    T('M0 -46 L0 46', 3) +
    L('M-6 -30 L6 -30 M-6 -20 L6 -20 M-6 20 L6 20 M-6 30 L6 30', 2),

  // Armillary sphere on a stand: meridian rings, tilted ecliptic band, axis
  armillary: () =>
    T('M0 30 L0 40', 4) +
    P('M-16 44 L16 44 L11 37 L-11 37 Z') +
    T('M0 -42 L0 34', 2.4) +
    `<circle cy="-4" r="34" fill="none" stroke="var(--l)" stroke-width="9"/><circle cy="-4" r="34" fill="none" stroke="url(#mf)" stroke-width="5"/>` +
    `<ellipse cy="-4" rx="12" ry="34" fill="none" stroke="var(--l)" stroke-width="7"/><ellipse cy="-4" rx="12" ry="34" fill="none" stroke="url(#mf)" stroke-width="3.4"/>` +
    `<ellipse cy="-4" rx="34" ry="11" transform="rotate(-22 0 -4)" fill="none" stroke="var(--l)" stroke-width="10"/>` +
    `<ellipse cy="-4" rx="34" ry="11" transform="rotate(-22 0 -4)" fill="none" stroke="url(#mf)" stroke-width="6"/>` +
    `<ellipse cy="-4" rx="34" ry="11" transform="rotate(-22 0 -4)" fill="none" stroke="var(--l)" stroke-width="1.2" stroke-dasharray="2 4"/>` +
    C(0, -4, 6) + D(0, -4, 2),
};

// ---------------------------------------------------------------- Shield

/** Light background? Then the motif is drawn dark. */
function isLight(color: number): boolean {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const mix = (c: number, t: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * (1 - k) + t * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

const SHIELD = 'M-50 -50 Q0 -58 50 -50 L50 -6 C50 28 26 46 0 58 C-26 46 -50 28 -50 -6 Z';

/** Complete emblem as an SVG document (viewBox −60…60 × −64…64). */
export function emblemSvg(motif: EmblemMotif, color: number): string {
  const light = isLight(color);
  // Motif: ivory on dark shields, dark on light ones; outline accordingly.
  const [m0, m1, line] = light ? ['#2a3242', '#151b26', 'rgba(255,255,255,0.6)'] : ['#fffdf6', '#e4dccb', OUTLINE];
  const snow = light ? '#cfd6e0' : '#ffffff';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -64 120 128">
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0.8" y2="1">
    <stop offset="0" stop-color="${mix(color, 255, 0.3)}"/><stop offset="0.55" stop-color="${css(color)}"/><stop offset="1" stop-color="${mix(color, 0, 0.4)}"/>
  </linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fbe9a6"/><stop offset="0.35" stop-color="#e2b84c"/><stop offset="0.6" stop-color="#b8862a"/><stop offset="0.8" stop-color="#f0d27c"/><stop offset="1" stop-color="#a87a22"/>
  </linearGradient>
  <linearGradient id="mf" x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stop-color="${m0}"/><stop offset="1" stop-color="${m1}"/></linearGradient>
  <radialGradient id="gloss" cx="0.3" cy="0.12" r="0.75"><stop offset="0" stop-color="#fff" stop-opacity="0.38"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.06"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <filter id="ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-color="#000" flood-opacity="0.45"/></filter>
  <clipPath id="clip"><path d="${SHIELD}"/></clipPath>
</defs>
<style>.m{fill:url(#mf);stroke:${line};stroke-width:3;stroke-linejoin:round;stroke-linecap:round}</style>
<g>
  <path d="${SHIELD}" fill="none" stroke="${OUTLINE}" stroke-width="10" stroke-linejoin="round"/>
  <path d="${SHIELD}" fill="url(#bg)"/>
  <g clip-path="url(#clip)">
    <path d="${SHIELD}" fill="url(#gloss)"/>
    <path d="${SHIELD}" fill="none" stroke="#fff" stroke-opacity="0.18" stroke-width="5" transform="scale(0.9) translate(0 -2)"/>
  </g>
  <g transform="translate(0 -3) scale(0.8)" filter="url(#ds)">${MOTIFS[motif]().replaceAll('var(--l)', line).replaceAll('var(--snow)', snow)}</g>
  <path d="${SHIELD}" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linejoin="round"/>
</g>
</svg>`;
}

const cache = new Map<string, string>();

/**
 * A civilization's emblem (index in PERSONAS) as an SVG data URL, e.g. for selection cards and the handbook.
 * `size` is kept for callers and the cache key; the SVG scales freely.
 */
export function emblemUrl(people: number, color: number, size = 96): string {
  const key = `${people}|${color}|${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(emblemSvg(EMBLEM_MOTIFS[people % EMBLEM_MOTIFS.length], color))}`;
  cache.set(key, url);
  return url;
}
