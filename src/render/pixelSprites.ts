/**
 * Pixelfiguren für die Einheiten – eigener Entwurf (Stil „klassische Rundenstrategie“, nichts nachgezeichnet).
 * Rein und ohne DOM: jede Figur ist ein 24×24-Raster aus Palettenbuchstaben, zusammengesetzt aus Bausteinen
 * (Köpfe, Rümpfe, Waffen, Schilde, Pferd …). Die dunkle Kontur entsteht am Schluss automatisch.
 * `t`/`T` sind die Spielerfarbe (hell/dunkel) und werden getrennt gezeichnet, damit sie sich einfärben lassen.
 */

export const PIXEL_SIZE = 24;

/** Palette: Buchstabe → Farbe. `t`/`T` (Spielerfarbe) stehen hier nur als Grauwert für die Maske. */
export const PIXEL_PALETTE: Readonly<Record<string, string>> = {
  k: '#141820', // Kontur
  s: '#e3b086', // Haut
  S: '#b07650', // Haut Schatten
  h: '#3b2a1f', // Haar, dunkles Leder
  m: '#dfe4ec', // Metall hell
  M: '#9aa4b2', // Metall mittel
  n: '#5c6470', // Metall dunkel, Eisen
  w: '#b07c43', // Holz
  W: '#6e4826', // Holz dunkel
  l: '#8e5d33', // Leder
  c: '#ece5cf', // Stoff hell, Segeltuch
  C: '#b9ab86', // Stoff Schatten
  g: '#6f7f45', // Oliv
  G: '#46542a', // Oliv dunkel
  y: '#e9c04c', // Gold, Bronze
  Y: '#a9822a', // Bronze dunkel
  b: '#9a6235', // Pferd braun
  B: '#5e3a1d', // Pferd dunkel, Stiefel
  e: '#9a9aa2', // Elefant
  E: '#6d6d75', // Elefant dunkel
  f: '#f0a038', // Feuer, Mündungsblitz
  x: '#fbfbf7', // Weiß
  t: '#ffffff', // Spielerfarbe hell (Maske)
  T: '#9e9e9e', // Spielerfarbe dunkel (Maske)
};

/** Helligkeit der Spielerfarben-Maske: hell = volle Farbe, dunkel = abgedunkelt. */
export const TEAM_SHADE: Readonly<Record<string, number>> = { t: 1, T: 0.62 };

type Rows = readonly string[];

/** Zeichenfläche mit einfachen Werkzeugen; außerhalb des Rasters wird stillschweigend nichts gezeichnet. */
class Grid {
  readonly px: string[][] = Array.from({ length: PIXEL_SIZE }, () => Array<string>(PIXEL_SIZE).fill('.'));

  set(x: number, y: number, c: string): this {
    if (x >= 0 && y >= 0 && x < PIXEL_SIZE && y < PIXEL_SIZE) this.px[y][x] = c;
    return this;
  }

  rect(x: number, y: number, w: number, h: number, c: string): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
    return this;
  }

  /** Linie (Bresenham). */
  line(x0: number, y0: number, x1: number, y1: number, c: string): this {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) return this;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Punkte als [x, y]-Paare. */
  dots(c: string, ...pts: [number, number][]): this {
    for (const [x, y] of pts) this.set(x, y, c);
    return this;
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: string): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / (rx + 0.5);
        const v = (y - cy) / (ry + 0.5);
        if (u * u + v * v <= 1) this.set(x, y, c);
      }
    }
    return this;
  }

  /** Ring einer Ellipse (Rand 1 px). */
  ring(cx: number, cy: number, rx: number, ry: number, c: string): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / (rx + 0.5);
        const v = (y - cy) / (ry + 0.5);
        const ui = (x - cx) / (rx - 0.5);
        const vi = (y - cy) / (ry - 0.5);
        if (u * u + v * v <= 1 && ui * ui + vi * vi > 1) this.set(x, y, c);
      }
    }
    return this;
  }

  /** Kleines Bild aus Zeichenketten; `.` bleibt durchsichtig. */
  stamp(x: number, y: number, rows: Rows): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] !== '.') this.set(x + i, y + j, row[i]);
    });
    return this;
  }

  /** Fertigstellen: leere Felder neben Farbe werden Kontur (4er-Nachbarschaft). */
  finish(): string[] {
    const src = this.px.map((r) => r.slice());
    const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < PIXEL_SIZE && y < PIXEL_SIZE && src[y][x] !== '.';
    for (let y = 0; y < PIXEL_SIZE; y++) {
      for (let x = 0; x < PIXEL_SIZE; x++) {
        if (src[y][x] === '.' && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) this.px[y][x] = 'k';
      }
    }
    return this.px.map((r) => r.join(''));
  }
}

// --- Köpfe -------------------------------------------------------------------------------
// Blick nach rechts. Die letzte Zeile (Kinn) liegt bei y = 7 (Fußvolk); dx verschiebt breitere Köpfe nach links.

interface Head {
  rows: Rows;
  dx?: number;
}

const FACE = ['hhsks', '.hsss', '..ss.'];
const H: Record<string, Head> = {
  bare: { rows: ['.hhh.', 'hhhhs', ...FACE] },
  band: { rows: ['.hhh.', 'ttttt', ...FACE] },
  hood: { rows: ['.ttt.', 'tttts', 'Ttsks', '.Tsss', '..ss.'] },
  monk: { rows: ['.www.', 'wwwws', 'Wwsks', '.Wsss', '..ss.'] },
  leather: { rows: ['.lll.', 'lllll', 'hhsks', '.hhss', '..hh.'] },
  fur: { rows: ['.hhh.', 'lllll', 'hlsks', '.hsss', '..ss.'] },
  round: { rows: ['.mMM.', 'mMMMM', 'MMsks', '.Msss', '..ss.'] },
  nasal: { rows: ['.mmM.', 'mmMMM', 'MMskM', '.Msss', '..ss.'] },
  crest: { rows: ['tttT.', '.yyy.', 'yyyyY', 'YYsky', '.Ysss', '..ss.'] },
  galea: { rows: ['..tT.', '.mMM.', 'mMMMM', 'MMskM', 'nMsss', '..ss.'] },
  tiara: { rows: ['.ccc.', 'ccccc', 'cyyyc', ...FACE] },
  morion: { dx: -1, rows: ['...m...', '..mmm..', 'mMMMMMm', '..hsks.', '..hsss.', '...ss..'] },
  kettle: { dx: -1, rows: ['..MMM..', '.MmmmM.', 'MMMMMMM', '..hsks.', '..hsss.', '...ss..'] },
  feather: { dx: -1, rows: ['.....c.', '..hhhc.', 'hhhhhhh', '..hsks.', '..hsss.', '...ss..'] },
  bork: { rows: ['cc...', 'ccc..', '.cccc', 'yyyyy', ...FACE] },
  shako: { rows: ['..t..', '.nnn.', '.nnn.', 'nnnnn', ...FACE] },
  steel: { dx: -1, rows: ['..ggg..', '.ggggg.', 'GGGGGGG', '..hsks.', '..hsss.', '...ss..'] },
  kabuto: { dx: -1, rows: ['...y.y.', '....y..', '..nnnn.', '.nnnnnn', 'TThhsks', '.TThsss', '....ss.'] },
  jaguar: { rows: ['.yyy.', 'ykyky', 'yyyyx', 'Yysks', '.Ysss', '..ss.'] },
  straw: { dx: -1, rows: ['..yyy..', 'yyyyyyy', '..hsks.', '..hsss.', '...ss..'] },
  brim: { dx: -1, rows: ['..WWW..', 'WWWWWWW', '..hsks.', '..hhss.', '...hh..'] },
  scout: { rows: ['...c.', '..c..', '.hhh.', 'ttttt', ...FACE] },
  cap: { rows: ['.TTT..', 'TTTTTt', 'hhsks.', '.hsss.', '..ss..'] },
  greathelm: { rows: ['..tt.', '.mmm.', 'mmmmm', 'mnnkn', 'mmmmm', '.MMM.'] },
  plume: { rows: ['..cc.', '.ccc.', '.mmm.', 'mmmmm', 'mkkkm', '.MMM.'] },
  kepi: { rows: ['.ttt.', '.nnn.', 'nnnnn', ...FACE] },
};

function head(g: Grid, h: Head, chinX: number, chinY: number): void {
  g.stamp(chinX + (h.dx ?? 0), chinY - h.rows.length + 1, h.rows);
}

// --- Fußvolk -----------------------------------------------------------------------------

type Body = 'tunic' | 'chain' | 'plate' | 'lamellar' | 'coat' | 'robe' | 'gambeson' | 'bare';

interface Foot {
  head: Head;
  body: Body;
  legs?: string;
  /** Langer Rock/Mantel bis über die Knie. */
  long?: boolean;
  /** Hintere Hand frei (sonst verdeckt Schild/Rücken). */
  backArm?: boolean;
}

/** Stehende Figur, Blick nach rechts; vordere Hand bei (15, 11). */
function foot(g: Grid, o: Foot): void {
  const legs = o.legs ?? 'h';
  // Beine und Stiefel
  const legTop = o.long ? 18 : 15;
  g.rect(9, legTop, 2, 20 - legTop, legs === 't' ? 'T' : legs).rect(12, legTop, 2, 20 - legTop, legs);
  g.dots('B', [9, 20], [10, 20], [12, 20], [13, 20], [14, 20]);
  // Rumpf
  const main = o.body === 'robe' ? 'w' : o.body === 'bare' ? 's' : 't';
  const shade = o.body === 'robe' ? 'W' : o.body === 'bare' ? 'S' : 'T';
  g.rect(8, 8, 6, 7, main).rect(8, 8, 1, 7, shade);
  if (o.long) g.rect(8, 15, 6, 3, main).rect(8, 15, 1, 3, shade).rect(9, 17, 5, 1, shade);
  switch (o.body) {
    case 'chain':
      g.rect(8, 8, 6, 2, 'M').rect(10, 10, 3, 4, 't');
      break;
    case 'plate':
      g.rect(9, 8, 5, 5, 'm').rect(9, 12, 5, 1, 'M').line(9, 8, 13, 12, 't');
      break;
    case 'lamellar':
      for (let x = 9; x < 14; x += 2) g.dots('k', [x, 10], [x + 1, 12]);
      break;
    case 'gambeson':
      for (let y = 9; y < 14; y += 2) g.rect(9, y, 5, 1, 'T');
      break;
    case 'robe':
      g.rect(10, 8, 1, 7, 't').rect(12, 8, 1, 7, 't');
      break;
    case 'bare':
      g.rect(8, 12, 6, 3, 't').rect(8, 12, 1, 3, 'T');
      break;
    default:
      break;
  }
  if (o.body !== 'robe' && o.body !== 'bare') g.rect(8, 13, 6, 1, 'l');
  // Arme
  const sleeve = o.body === 'plate' ? 'M' : o.body === 'bare' ? 's' : main;
  g.dots(sleeve, [14, 9], [14, 10]).set(15, 11, 's');
  if (o.backArm) g.dots(sleeve === 's' ? 'S' : shade, [7, 9], [7, 10], [7, 11]).set(7, 12, 'S');
  head(g, o.head, 9, 7);
}

// --- Waffen (vordere Hand bei 15,11) -----------------------------------------------------

const W = {
  spear(g: Grid, top = 2): void {
    g.line(16, top + 3, 16, 21, 'w').dots('m', [16, top], [16, top + 1]).dots('M', [16, top + 2], [15, top + 2], [17, top + 2]);
    g.set(16, 11, 's');
  },
  pike(g: Grid): void {
    g.line(13, 21, 20, 3, 'w').dots('m', [21, 1], [21, 2], [20, 2]);
    g.dots('s', [17, 11], [16, 11]).set(15, 10, 'M');
  },
  javelins(g: Grid): void {
    g.line(16, 5, 16, 19, 'w').line(18, 4, 18, 18, 'W').dots('m', [16, 3], [16, 4], [18, 2], [18, 3]);
    g.dots('s', [16, 11], [17, 11]);
  },
  club(g: Grid): void {
    g.line(16, 10, 18, 5, 'w').ellipse(18.5, 3.5, 1.5, 1.5, 'W').set(18, 3, 'w');
  },
  macuahuitl(g: Grid): void {
    g.line(16, 10, 18, 3, 'w').line(17, 10, 19, 3, 'w').dots('n', [16, 7], [16, 5], [20, 4], [20, 6], [19, 8]);
  },
  sword(g: Grid): void {
    g.line(16, 10, 19, 4, 'm').set(20, 3, 'm').line(17, 10, 19, 6, 'M').dots('y', [15, 9], [17, 11]);
  },
  gladius(g: Grid): void {
    g.line(16, 11, 20, 11, 'm').set(21, 11, 'M').dots('y', [16, 10], [16, 12]);
  },
  katana(g: Grid): void {
    g.line(15, 10, 17, 6, 'm').line(17, 6, 18, 2, 'm').dots('M', [16, 9], [18, 5]).dots('y', [15, 11], [16, 11]).set(14, 11, 's');
  },
  axe(g: Grid): void {
    g.line(16, 12, 17, 4, 'w').stamp(17, 3, ['MM', 'mMM', 'MM']);
  },
  bow(g: Grid, tall = false): void {
    const a = tall ? 1 : 4;
    const b = tall ? 20 : 17;
    g.line(16, a + 1, 16, b - 1, 'c');
    g.dots('w', [17, a], [18, a + 1], [18, b - 1], [17, b]).line(19, a + 2, 19, b - 2, 'w');
    g.dots('s', [16, 11], [15, 11]);
  },
  crossbow(g: Grid): void {
    g.line(13, 11, 19, 11, 'w').line(20, 8, 20, 14, 'n').dots('c', [19, 9], [18, 10], [19, 13], [18, 12]).set(14, 12, 's');
  },
  musket(g: Grid): void {
    g.line(12, 16, 14, 14, 'w').line(15, 13, 20, 4, 'n').set(14, 13, 's');
  },
  arquebus(g: Grid): void {
    g.line(12, 11, 14, 11, 'w').line(15, 10, 21, 10, 'n').line(19, 11, 19, 20, 'W').dots('W', [18, 11], [20, 11]).set(14, 11, 's');
  },
  rifle(g: Grid, bayonet = true): void {
    g.line(16, 4, 16, 13, 'n').line(16, 14, 16, 17, 'w').set(16, 11, 's');
    if (bayonet) g.dots('m', [16, 1], [16, 2], [16, 3]);
  },
  carbine(g: Grid): void {
    g.line(12, 15, 13, 14, 'w').line(14, 13, 19, 7, 'n').set(14, 12, 's');
  },
  staff(g: Grid): void {
    g.line(16, 4, 16, 20, 'W').stamp(15, 1, ['.y.', 'yfy', '.y.']).set(16, 11, 's');
  },
  pick(g: Grid): void {
    g.line(16, 12, 18, 3, 'w').stamp(15, 2, ['MM...', '.Mmm.', '....M']);
  },
  hoe(g: Grid): void {
    g.line(16, 4, 16, 20, 'w').stamp(17, 18, ['nn', 'n.']).set(16, 11, 's');
  },
  spyglass(g: Grid): void {
    g.line(14, 5, 17, 5, 'y').set(18, 5, 'Y').dots('s', [14, 6], [15, 7]);
  },
};

// --- Schilde und Rücken ------------------------------------------------------------------

const SH = {
  round(g: Grid): void {
    g.ellipse(7, 12, 3, 3, 't').ring(7, 12, 3, 3, 'M').set(7, 12, 'm');
  },
  aspis(g: Grid): void {
    g.ellipse(7, 12, 4, 4, 't').ring(7, 12, 4, 4, 'y').rect(6, 11, 3, 3, 'T').set(7, 12, 'y');
  },
  scutum(g: Grid): void {
    g.rect(4, 8, 5, 10, 't').rect(4, 8, 1, 10, 'T').rect(4, 8, 5, 1, 'Y').rect(4, 17, 5, 1, 'Y').rect(6, 12, 2, 2, 'y');
  },
  heater(g: Grid): void {
    g.stamp(4, 9, ['MMMMM', 'ttTtt', 'ttTtt', 'tTTTt', 'ttTtt', '.tTt.', '..t..']);
  },
  wicker(g: Grid): void {
    g.rect(4, 8, 4, 10, 'y');
    for (let y = 9; y < 18; y += 2) g.rect(4, y, 4, 1, 'Y');
    g.rect(5, 11, 2, 3, 't');
  },
  quiver(g: Grid): void {
    g.rect(6, 8, 2, 6, 'l').dots('c', [6, 6], [7, 7], [5, 7]);
  },
  pack(g: Grid, c = 'C'): void {
    g.rect(5, 9, 3, 5, c).rect(5, 9, 3, 1, c === 'C' ? 'c' : 'G');
  },
  bundle(g: Grid): void {
    g.ellipse(6, 9, 2, 2, 'C').set(6, 8, 'c').line(7, 7, 8, 11, 'l');
  },
  basket(g: Grid): void {
    g.rect(4, 8, 4, 5, 'w').rect(4, 10, 4, 1, 'W').dots('M', [5, 7], [6, 7], [6, 6]);
  },
};

// --- Pferd und Reiter --------------------------------------------------------------------

interface Horse {
  body?: string;
  shade?: string;
  /** Satteldecke bzw. Schabracke in Spielerfarbe über dem Rumpf. */
  caparison?: boolean;
  /** Gepanzerter Kopf (Rossstirn). */
  armored?: boolean;
}

function horse(g: Grid, o: Horse = {}): void {
  const b = o.body ?? 'b';
  const d = o.shade ?? 'B';
  // Beine (hintere dunkler), Schweif
  g.rect(5, 16, 1, 5, d).rect(14, 16, 1, 5, d).rect(7, 16, 1, 5, b).rect(16, 16, 1, 5, b);
  g.dots('n', [5, 21], [7, 21], [14, 21], [16, 21]);
  g.line(4, 12, 2, 17, 'h').set(3, 12, 'h');
  // Rumpf, Hals, Kopf
  g.ellipse(10.5, 14, 6.5, 2.5, b).rect(5, 16, 12, 1, d);
  g.line(15, 12, 18, 7, b).line(16, 12, 19, 7, b).line(15, 13, 18, 8, b).line(14, 12, 17, 7, 'h');
  g.stamp(17, 5, ['.hb..', 'hbbbb', '.bkbbb', '..bbbb', '...bbd'.replace('d', d)]);
  if (o.armored) g.stamp(18, 6, ['mmm', '.mmm']);
  if (o.caparison) {
    g.ellipse(10.5, 14, 6.5, 2.5, 't').rect(4, 15, 14, 2, 'T').rect(5, 17, 12, 1, 'T');
    for (let x = 6; x < 17; x += 3) g.set(x, 17, '.');
  } else {
    g.rect(8, 11, 5, 4, 't').rect(8, 14, 5, 1, 'T');
  }
}

interface Rider {
  head: Head;
  body: Body;
  legs?: string;
}

/** Reiter im Sattel; Hand bei (14, 10). */
function rider(g: Grid, o: Rider): void {
  const main = o.body === 'plate' ? 'm' : 't';
  g.rect(9, 7, 4, 5, main).rect(9, 7, 1, 5, o.body === 'plate' ? 'M' : 'T');
  if (o.body === 'plate') g.line(10, 7, 12, 10, 't');
  if (o.body === 'chain') g.rect(9, 7, 4, 2, 'M');
  g.rect(9, 11, 4, 1, 'l');
  const legs = o.legs ?? 'h';
  g.dots(legs, [11, 12], [12, 12], [12, 13], [12, 14]).dots('B', [12, 15], [13, 15]);
  g.dots(o.body === 'plate' ? 'M' : main, [13, 8], [13, 9]).set(14, 10, 's');
  head(g, o.head, 9, 6);
}

// --- Sonstige Bausteine ------------------------------------------------------------------

/** Wimpel an einer Stange (Spielerfarbe) – für Geschütze ohne Mannschaft. */
function banner(g: Grid, x: number, top: number, len = 11): void {
  g.line(x, top, x, top + len, 'W').rect(x + 1, top, 4, 3, 't').rect(x + 1, top + 2, 4, 1, 'T').set(x + 5, top + 1, 't');
}

function wheel(g: Grid, cx: number, cy: number, r: number, rim = 'W', hub = 'n'): void {
  g.ring(cx, cy, r, r, rim);
  if (r >= 3) g.line(cx - r + 1, cy, cx + r - 1, cy, rim).line(cx, cy - r + 1, cx, cy + r - 1, rim);
  g.set(cx, cy, hub);
}

/** Holzrumpf eines Segel-/Ruderschiffs (Kiellinie bei y = 19). */
function hull(g: Grid, x0: number, x1: number, top: number, wood = 'w', dark = 'W'): void {
  for (let y = top; y <= 19; y++) {
    const inset = Math.max(0, y - 17);
    g.rect(x0 + inset, y, x1 - x0 + 1 - 2 * inset, 1, y === top ? dark : wood);
  }
  g.rect(x0 + 2, 19, x1 - x0 - 3, 1, dark);
}

function sail(g: Grid, x: number, y: number, w: number, h: number, c = 't', d = 'T'): void {
  g.rect(x, y, w, h, c).rect(x, y + h - 1, w, 1, d).rect(x + w - 1, y, 1, h, d);
}

// --- Die Figuren -------------------------------------------------------------------------

type Draw = (g: Grid) => void;

const SPRITES: Record<string, Draw> = {
  // Zivil
  settler(g) {
    wheel(g, 4, 18, 2);
    g.rect(2, 13, 6, 3, 'w').rect(2, 12, 6, 1, 'W').ellipse(4.5, 10.5, 2.5, 1.5, 'C').set(4, 10, 'c').line(8, 14, 9, 13, 'W');
    foot(g, { head: H.straw, body: 'tunic', legs: 'C' });
    g.line(16, 3, 16, 20, 'W').set(16, 11, 's');
  },
  worker(g) {
    foot(g, { head: H.cap, body: 'tunic', legs: 'C', backArm: true });
    W.pick(g);
  },
  terrace_builder(g) {
    SH.basket(g);
    foot(g, { head: H.straw, body: 'bare', legs: 's' });
    W.hoe(g);
  },
  scout(g) {
    SH.pack(g, 'C');
    foot(g, { head: H.scout, body: 'tunic', legs: 'l' });
    W.spyglass(g);
  },
  bandeirante(g) {
    SH.pack(g, 'C');
    g.line(5, 15, 15, 2, 'n').line(4, 16, 6, 14, 'w');
    foot(g, { head: H.brim, body: 'coat', legs: 'l' });
    g.dots('s', [15, 11]).line(15, 10, 15, 13, 'W');
  },
  missionary(g) {
    foot(g, { head: H.monk, body: 'robe', long: true, backArm: true, legs: 'B' });
    W.staff(g);
    g.rect(6, 11, 2, 2, 'c');
  },
  merchant(g) {
    // Kamel mit Lasten in Spielerfarbe
    g.rect(6, 15, 1, 6, 'Y').rect(15, 15, 1, 6, 'Y').rect(8, 15, 1, 6, 'y').rect(17, 15, 1, 6, 'y');
    g.dots('W', [6, 21], [8, 21], [15, 21], [17, 21]);
    g.ellipse(11.5, 13, 6, 2.5, 'y').ellipse(10.5, 9.5, 3, 2.5, 'y').rect(5, 14, 13, 1, 'Y');
    g.line(16, 12, 18, 6, 'y').line(17, 12, 19, 6, 'y').stamp(18, 4, ['yyy.', 'ykyyy', '.yyyY']);
    g.line(4, 12, 3, 15, 'Y');
    g.rect(6, 10, 3, 5, 't').rect(13, 10, 3, 5, 't').rect(6, 14, 3, 1, 'T').rect(13, 14, 3, 1, 'T').rect(9, 7, 4, 2, 'c');
  },

  // Nahkampf
  warrior(g) {
    foot(g, { head: H.band, body: 'bare', legs: 's', backArm: true });
    W.club(g);
  },
  jaguar(g) {
    foot(g, { head: H.jaguar, body: 'bare', legs: 's', backArm: true });
    g.rect(8, 12, 6, 3, 'y').dots('k', [9, 13], [11, 12], [12, 14]).rect(8, 8, 1, 4, 't');
    W.macuahuitl(g);
  },
  spearman(g) {
    foot(g, { head: H.round, body: 'tunic', legs: 's' });
    SH.round(g);
    W.spear(g);
  },
  hoplite(g) {
    foot(g, { head: H.crest, body: 'tunic', legs: 'y' });
    W.spear(g, 1);
    SH.aspis(g);
  },
  immortal(g) {
    SH.quiver(g);
    foot(g, { head: H.tiara, body: 'tunic', long: true, legs: 'h' });
    g.rect(9, 15, 5, 1, 'y');
    SH.wicker(g);
    W.spear(g);
  },
  swordsman(g) {
    foot(g, { head: H.nasal, body: 'chain', legs: 'h' });
    SH.heater(g);
    W.sword(g);
  },
  legionary(g) {
    foot(g, { head: H.galea, body: 'chain', legs: 's' });
    g.rect(9, 10, 5, 1, 'm').rect(9, 12, 5, 1, 'm');
    W.gladius(g);
    SH.scutum(g);
  },
  almogavar(g) {
    foot(g, { head: H.leather, body: 'tunic', legs: 's', backArm: true });
    g.line(8, 8, 13, 13, 'l');
    W.javelins(g);
  },
  pikeman(g) {
    foot(g, { head: H.morion, body: 'plate', legs: 't' });
    g.dots('T', [12, 16], [13, 18], [9, 17]);
    W.pike(g);
  },
  samurai(g) {
    foot(g, { head: H.kabuto, body: 'lamellar', legs: 'T', backArm: true });
    g.rect(14, 8, 1, 2, 'T');
    W.katana(g);
  },
  musketeer(g) {
    foot(g, { head: H.feather, body: 'coat', legs: 'h', backArm: true });
    g.line(8, 8, 13, 13, 'c');
    W.musket(g);
  },
  janissary(g) {
    foot(g, { head: H.bork, body: 'coat', long: true, legs: 'c', backArm: true });
    g.rect(8, 13, 6, 1, 'y');
    W.musket(g);
  },
  arquebusier(g) {
    foot(g, { head: H.morion, body: 'gambeson', legs: 'h', backArm: true });
    W.arquebus(g);
  },
  rifleman(g) {
    foot(g, { head: H.shako, body: 'coat', legs: 'c', backArm: true });
    g.line(8, 8, 13, 13, 'x').line(13, 8, 8, 13, 'x');
    W.rifle(g);
  },
  infantry(g) {
    SH.pack(g, 'g');
    foot(g, { head: H.steel, body: 'coat', legs: 'g' });
    g.rect(8, 13, 6, 1, 'G');
    W.carbine(g);
  },
  flak(g) {
    // Zwillingsgeschütz auf Lafette
    g.rect(3, 17, 18, 2, 'G').rect(4, 19, 2, 2, 'n').rect(18, 19, 2, 2, 'n').rect(7, 13, 10, 4, 't').rect(7, 16, 10, 1, 'T');
    g.line(10, 12, 18, 3, 'n').line(12, 12, 20, 4, 'n').rect(9, 11, 5, 2, 'g').dots('m', [18, 2], [20, 3]);
    g.rect(13, 14, 2, 2, 'G');
  },

  // Fernkampf
  archer(g) {
    SH.quiver(g);
    foot(g, { head: H.hood, body: 'tunic', legs: 'h' });
    W.bow(g);
  },
  longbow(g) {
    SH.quiver(g);
    foot(g, { head: H.feather, body: 'tunic', legs: 'T' });
    g.stamp(8, 2, ['.....c.', '..ggggc', 'ggggggg']);
    W.bow(g, true);
  },
  crossbowman(g) {
    foot(g, { head: H.kettle, body: 'gambeson', legs: 'h', backArm: true });
    W.crossbow(g);
  },

  // Beritten
  horseman(g) {
    horse(g);
    rider(g, { head: H.bare, body: 'tunic', legs: 's' });
    g.line(15, 3, 15, 15, 'w').dots('m', [15, 1], [15, 2]).set(15, 10, 's');
  },
  horse_archer(g) {
    horse(g, { body: 'y', shade: 'Y' });
    rider(g, { head: H.fur, body: 'tunic', legs: 'h' });
    g.line(15, 4, 15, 14, 'c').dots('w', [16, 3], [17, 4], [17, 14], [16, 15]).line(18, 5, 18, 13, 'w').set(15, 10, 's');
  },
  chariot(g) {
    // Pferd vorn (verkleinert), Wagen mit Rad dahinter
    g.rect(13, 15, 1, 6, 'B').rect(19, 15, 1, 6, 'b').dots('n', [13, 21], [19, 21]);
    g.ellipse(16.5, 13, 4, 2, 'b').line(18, 11, 20, 7, 'b').line(19, 11, 21, 7, 'b').stamp(19, 5, ['hbb', 'bkbb', '.bbb']);
    g.line(8, 14, 13, 14, 'W');
    g.rect(2, 10, 7, 5, 't').rect(2, 10, 7, 1, 'y').rect(2, 14, 7, 1, 'T');
    wheel(g, 5, 17, 3, 'W', 'y');
    g.rect(4, 6, 3, 4, 't').rect(4, 6, 1, 4, 'T').stamp(3, 1, ['.mMM.', 'mMMMM', 'MMsks', '.Msss', '..ss.']);
    g.line(8, 3, 8, 12, 'w').dots('m', [8, 1], [8, 2]).set(7, 7, 's');
  },
  knight(g) {
    horse(g, { caparison: true, armored: true, body: 'b' });
    rider(g, { head: H.greathelm, body: 'plate', legs: 'M' });
    g.stamp(6, 7, ['MMM', 'tTt', 'tTt', '.t.']);
    g.line(11, 10, 22, 2, 'w').dots('m', [22, 1], [21, 1]).dots('t', [19, 3], [20, 3], [18, 4], [19, 4]).dots('T', [20, 4], [21, 4]);
  },
  gendarme(g) {
    horse(g, { body: 'B', shade: 'h', armored: true });
    g.ellipse(10.5, 13, 5.5, 2, 'M').rect(6, 13, 10, 1, 'm').rect(8, 11, 5, 3, 't').rect(8, 13, 5, 1, 'T');
    rider(g, { head: H.plume, body: 'plate', legs: 'M' });
    g.line(11, 10, 22, 3, 'w').dots('m', [22, 2], [21, 2]);
  },
  cavalry(g) {
    horse(g, { body: 'B', shade: 'h' });
    rider(g, { head: H.kepi, body: 'coat', legs: 'c' });
    g.line(15, 8, 18, 2, 'm').line(16, 8, 19, 2, 'M').set(19, 1, 'm').dots('y', [14, 8], [15, 9]);
  },
  war_elephant(g) {
    g.rect(4, 17, 3, 4, 'E').rect(13, 17, 3, 4, 'E').rect(7, 17, 3, 4, 'e').rect(15, 17, 2, 4, 'e');
    g.ellipse(10.5, 13.5, 7, 4, 'e').rect(4, 16, 13, 1, 'E');
    g.ellipse(17.5, 10, 3, 3.5, 'e').rect(16, 8, 2, 4, 'E').set(19, 9, 'k');
    g.line(20, 12, 21, 19, 'e').line(19, 13, 20, 19, 'e').dots('x', [18, 14], [19, 15], [20, 15]);
    g.line(3, 11, 2, 15, 'E');
    g.rect(6, 6, 7, 4, 't').rect(6, 9, 7, 1, 'T').rect(6, 5, 7, 1, 'y').rect(5, 10, 9, 2, 'T');
    g.stamp(8, 1, ['.mMM.', 'mMMMM', 'MMsks', '.Msss']);
    g.line(14, 2, 14, 8, 'w').set(14, 1, 'm');
  },

  // Belagerung und Geschütze
  catapult(g) {
    banner(g, 2, 3);
    g.rect(4, 16, 15, 2, 'w').rect(4, 17, 15, 1, 'W');
    wheel(g, 6, 19, 2);
    wheel(g, 16, 19, 2);
    g.line(8, 16, 11, 10, 'W').line(14, 16, 11, 10, 'W').rect(9, 10, 5, 1, 'w');
    g.line(7, 15, 18, 5, 'w').ellipse(19, 4, 1.5, 1, 'W').set(19, 3, 'M');
  },
  trebuchet(g) {
    banner(g, 2, 9, 9);
    g.rect(5, 19, 14, 2, 'w').rect(5, 20, 14, 1, 'W');
    g.line(7, 19, 11, 6, 'W').line(15, 19, 11, 6, 'W').line(8, 15, 14, 15, 'w');
    g.line(4, 2, 19, 10, 'w').rect(17, 9, 4, 4, 'n').rect(17, 9, 4, 1, 'M');
    g.line(4, 2, 4, 7, 'c').ellipse(4, 8, 1, 1, 'M');
  },
  cannon(g) {
    banner(g, 2, 4, 14);
    g.rect(6, 15, 9, 3, 'w').rect(6, 17, 9, 1, 'W').line(4, 18, 6, 17, 'w');
    g.line(7, 14, 19, 8, 'n').line(7, 13, 19, 7, 'n').line(8, 12, 19, 6, 'M').ellipse(7, 13, 1.5, 1.5, 'n');
    wheel(g, 11, 18, 3, 'W', 'n');
  },
  artillery(g) {
    g.line(2, 20, 9, 16, 'G').line(3, 21, 10, 17, 'G');
    g.rect(7, 13, 8, 6, 't').rect(7, 18, 8, 1, 'T').rect(7, 13, 1, 6, 'T');
    g.line(12, 13, 21, 5, 'g').line(12, 14, 21, 6, 'G').line(11, 12, 15, 9, 'g');
    wheel(g, 14, 18, 3, 'h', 'g');
  },

  // Schiffe
  galley(g) {
    g.line(11, 3, 11, 14, 'W');
    sail(g, 7, 4, 9, 8);
    g.rect(7, 4, 9, 1, 'W');
    hull(g, 2, 20, 15);
    g.dots('W', [2, 14], [1, 13], [20, 14], [21, 13]);
    for (let x = 5; x <= 17; x += 3) g.line(x, 20, x - 1, 22, 'W');
  },
  war_galley(g) {
    g.line(11, 2, 11, 14, 'W');
    sail(g, 6, 3, 11, 9);
    g.rect(6, 3, 11, 1, 'W').rect(6, 6, 11, 1, 'c').rect(6, 9, 11, 1, 'c');
    hull(g, 2, 19, 14);
    g.rect(16, 13, 4, 1, 'W').dots('M', [20, 18], [21, 18], [22, 18]);
    for (let x = 4; x <= 16; x += 3) g.dots('t', [x, 15], [x + 1, 15]).set(x + 2, 15, 'M');
    for (let x = 5; x <= 17; x += 4) g.line(x, 20, x - 1, 22, 'W');
  },
  longship(g) {
    g.line(11, 3, 11, 14, 'W');
    sail(g, 7, 4, 9, 8);
    for (let x = 8; x < 16; x += 2) g.rect(x, 4, 1, 7, 'c');
    hull(g, 3, 19, 15);
    g.line(19, 15, 21, 10, 'w').stamp(20, 7, ['yy.', 'yky', '.yy']).line(3, 15, 2, 11, 'w').set(1, 10, 'w');
    for (let x = 5; x <= 17; x += 3) g.ellipse(x, 15, 1, 0.6, 't').set(x, 15, 'y');
  },
  caravel(g) {
    g.line(8, 3, 8, 14, 'W').line(15, 1, 15, 14, 'W');
    g.stamp(9, 4, ['t....', 'tt...', 'ttt..', 'tttt.', 'ttttt', 'TTTTT']);
    g.stamp(16, 2, ['t.....', 'tt....', 'ttt...', 'tttt..', 'ttttt.', 'tttttt', 'TTTTTT']);
    hull(g, 3, 20, 14);
    g.rect(3, 11, 5, 3, 'w').rect(3, 11, 5, 1, 'W').set(21, 13, 'W');
  },
  frigate(g) {
    for (const x of [6, 11, 16]) g.line(x, 1, x, 14, 'W');
    for (const x of [6, 11, 16]) {
      sail(g, x - 3, 2, 7, 4);
      sail(g, x - 3, 7, 7, 5);
    }
    hull(g, 1, 21, 13);
    g.rect(2, 15, 19, 1, 'y');
    for (let x = 4; x <= 18; x += 3) g.set(x, 15, 'k');
    g.line(21, 13, 22, 11, 'W');
  },
  east_indiaman(g) {
    for (const x of [6, 12, 17]) g.line(x, 2, x, 13, 'W');
    for (const x of [6, 12, 17]) {
      sail(g, x - 3, 3, 7, 4, 'c', 'C');
      sail(g, x - 3, 8, 7, 4, 'c', 'C');
    }
    g.dots('t', [6, 1], [7, 1], [8, 1], [12, 1], [13, 1], [17, 1], [18, 1]);
    hull(g, 2, 21, 12);
    g.rect(2, 10, 5, 3, 'w').rect(2, 10, 5, 1, 'y').rect(3, 14, 18, 2, 't').rect(3, 16, 18, 1, 'T');
  },
  ironclad(g) {
    g.rect(11, 5, 2, 7, 't').rect(11, 5, 2, 1, 'k').rect(12, 5, 1, 7, 'T').dots('M', [12, 3], [13, 2], [11, 2], [12, 1]);
    g.rect(6, 12, 11, 3, 'M').rect(6, 12, 11, 1, 'm').dots('k', [8, 13], [11, 13], [14, 13]);
    g.rect(2, 15, 19, 3, 'n').rect(3, 18, 17, 1, 'h').rect(2, 15, 19, 1, 't').line(21, 15, 22, 17, 'n');
  },
  destroyer(g) {
    g.rect(1, 15, 20, 2, 'M').rect(2, 17, 18, 1, 'n').line(21, 14, 22, 16, 'M').rect(1, 14, 21, 1, 'm');
    g.rect(8, 11, 7, 3, 'M').rect(10, 8, 3, 3, 'M').rect(10, 8, 3, 1, 'm').line(11, 3, 11, 7, 'n');
    g.rect(14, 9, 2, 2, 't').rect(7, 9, 2, 2, 't').rect(7, 8, 2, 1, 'k').rect(14, 8, 2, 1, 'k');
    g.rect(17, 12, 2, 2, 'n').line(19, 12, 21, 12, 'n').rect(4, 12, 2, 2, 'n').line(1, 12, 3, 12, 'n');
    g.rect(1, 15, 20, 1, 'T');
  },
  transport(g) {
    g.rect(2, 12, 19, 5, 't').rect(2, 16, 19, 1, 'T').rect(3, 17, 17, 1, 'n').line(21, 12, 22, 15, 't');
    g.rect(3, 8, 6, 4, 'x').rect(3, 8, 6, 1, 'c').dots('k', [4, 9], [6, 9], [8, 9]).rect(5, 4, 2, 4, 'n');
    g.rect(11, 9, 3, 3, 'C').rect(15, 9, 3, 3, 'C').line(12, 3, 12, 8, 'W').line(12, 3, 17, 8, 'W');
  },
  carrier(g) {
    g.rect(1, 12, 22, 2, 'n').rect(1, 12, 22, 1, 'M').dots('x', [3, 12], [7, 12], [11, 12]);
    g.rect(2, 14, 19, 3, 'M').rect(2, 14, 19, 1, 't').rect(3, 17, 17, 1, 'n');
    g.rect(15, 6, 3, 6, 'M').rect(15, 6, 3, 1, 'm').rect(16, 3, 1, 3, 'n').rect(17, 7, 1, 2, 't');
    g.stamp(4, 9, ['..t.', 'tttt', '..t.']);
  },

  // Flugzeuge (von oben, Blick nach rechts)
  fighter(g) {
    g.rect(4, 11, 15, 2, 't').rect(4, 12, 15, 1, 'T').rect(19, 11, 1, 2, 'n').line(20, 9, 20, 14, 'M');
    g.stamp(10, 3, ['ttt.', 'ttt.', 'tttt', 'tttt', 'tttt', 'tttt', 'tttt', 'tttt', '....', '....', 'TTTT', 'TTTT', 'TTTT', 'TTTT', 'TTT.', 'TTT.']);
    g.rect(10, 11, 4, 2, 't').rect(15, 11, 2, 1, 'c');
    g.rect(4, 8, 2, 8, 'T').rect(4, 8, 2, 4, 't');
  },
  bomber(g) {
    g.rect(2, 11, 19, 3, 't').rect(2, 13, 19, 1, 'T').rect(20, 11, 1, 3, 'c');
    g.rect(9, 1, 5, 10, 't').rect(9, 14, 5, 9, 'T').rect(13, 1, 1, 22, 'T');
    g.rect(14, 3, 2, 2, 'n').rect(14, 7, 2, 2, 'n').rect(14, 15, 2, 2, 'n').rect(14, 19, 2, 2, 'n');
    g.rect(2, 8, 3, 9, 'T').rect(2, 8, 3, 4, 't');
    g.rect(16, 11, 2, 1, 'c');
  },
  tank(g) {
    g.rect(3, 17, 18, 4, 'n').rect(4, 21, 16, 1, 'h').rect(2, 18, 1, 2, 'n').rect(21, 18, 1, 2, 'n');
    for (let x = 4; x <= 19; x += 3) g.set(x, 19, 'M');
    g.rect(3, 14, 18, 3, 't').rect(3, 16, 18, 1, 'T').rect(3, 14, 18, 1, 'g');
    g.rect(7, 10, 8, 4, 't').rect(7, 13, 8, 1, 'T').rect(8, 9, 5, 1, 'g').rect(15, 11, 7, 1, 'n').set(22, 11, 'n').set(9, 8, 'n');
  },
};

/** Fertige Raster je Einheitenschlüssel (`UNIT_TYPES[i].key`). */
export const PIXEL_SPRITES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(SPRITES).map(([key, draw]) => {
    const g = new Grid();
    draw(g);
    return [key, g.finish()];
  }),
);

/** Endgültige Farbe eines Rasterpunkts mit eingefärbter Spielerfarbe (Vorschau/Galerie); null = durchsichtig. */
export function pixelColor(ch: string, team: number): string | null {
  if (ch === '.') return null;
  const shade = TEAM_SHADE[ch];
  if (shade === undefined) return PIXEL_PALETTE[ch] ?? null;
  const c = (v: number) => Math.round(v * shade).toString(16).padStart(2, '0');
  return `#${c((team >> 16) & 255)}${c((team >> 8) & 255)}${c(team & 255)}`;
}

/** Raster für einen Einheitenschlüssel; unbekannte fallen auf den Krieger zurück. */
export function pixelSprite(key: string): readonly string[] {
  return PIXEL_SPRITES[key] ?? PIXEL_SPRITES.warrior;
}
