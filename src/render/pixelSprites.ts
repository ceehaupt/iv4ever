/**
 * Pixelfiguren für die Einheiten – eigener Entwurf (Stil „klassische Rundenstrategie“, nichts nachgezeichnet).
 * Rein und ohne DOM: jede Figur ist ein 32×32-Raster aus Palettenbuchstaben, zusammengesetzt aus Bausteinen
 * (Köpfe, Rümpfe, Waffen, Schilde, Pferd …). Kontur und Licht/Schatten (Licht von oben links) entstehen am
 * Schluss automatisch. `t`/`T` sind die Spielerfarbe (hell/dunkel) und werden getrennt gezeichnet, damit sie
 * sich einfärben lassen.
 */

export const PIXEL_SIZE = 32;
/** Rasterzeile, auf der die Füße stehen. */
export const PIXEL_FEET_ROW = 28;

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
  f: '#f0a038', // Feuer, Glut
  x: '#fbfbf7', // Weiß
  t: '#ffffff', // Spielerfarbe hell (Maske)
  T: '#8f8f8f', // Spielerfarbe dunkel (Maske)
};

/** Helligkeit der Spielerfarben-Maske ohne Licht/Schatten. */
export const TEAM_SHADE: Readonly<Record<string, number>> = { t: 0.84, T: 0.58 };

/** Licht (`+`) und Schatten (`-`) je Rasterpunkt; `.` = unverändert. */
export interface PixelSprite {
  readonly rows: readonly string[];
  readonly shade: readonly string[];
}

/** Farben, die nicht aufgehellt/abgedunkelt werden (Kontur, Glut). */
const UNSHADED = new Set(['k', 'f']);

type Rows = readonly string[];

/** Zeichenfläche mit einfachen Werkzeugen; außerhalb des Rasters wird stillschweigend nichts gezeichnet. */
class Grid {
  readonly px: string[][] = Array.from({ length: PIXEL_SIZE }, () => Array<string>(PIXEL_SIZE).fill('.'));

  set(x: number, y: number, c: string): this {
    if (x >= 0 && y >= 0 && x < PIXEL_SIZE && y < PIXEL_SIZE) this.px[y][x] = c;
    return this;
  }

  get(x: number, y: number): string {
    return x >= 0 && y >= 0 && x < PIXEL_SIZE && y < PIXEL_SIZE ? this.px[y][x] : '.';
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

  /** Doppelt breite Linie (für Schäfte, Hälse, Rohre). */
  thick(x0: number, y0: number, x1: number, y1: number, c: string): this {
    return this.line(x0, y0, x1, y1, c).line(x0 + 1, y0, x1 + 1, y1, c);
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

  /**
   * Fertigstellen: leere Felder neben Farbe werden Kontur (4er-Nachbarschaft), dann Licht und Schatten:
   * Oberkante bzw. linke Kante einer Farbfläche hell, Unterkante bzw. rechte Kante dunkel.
   */
  finish(): PixelSprite {
    const src = this.px.map((r) => r.slice());
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < PIXEL_SIZE && y < PIXEL_SIZE ? src[y][x] : '.');
    for (let y = 0; y < PIXEL_SIZE; y++) {
      for (let x = 0; x < PIXEL_SIZE; x++) {
        if (src[y][x] === '.' && (at(x - 1, y) !== '.' || at(x + 1, y) !== '.' || at(x, y - 1) !== '.' || at(x, y + 1) !== '.')) {
          this.px[y][x] = 'k';
        }
      }
    }
    const shade = this.px.map((row, y) =>
      row
        .map((c, x) => {
          if (c === '.' || UNSHADED.has(c)) return '.';
          const same = (dx: number, dy: number) => this.get(x + dx, y + dy) === c;
          const up = same(0, -1);
          const down = same(0, 1);
          const left = same(-1, 0);
          const right = same(1, 0);
          const light = (!up && down) || (!left && right && up && down);
          const dark = (!down && up) || (!right && left && up);
          return light && !dark ? '+' : dark && !light ? '-' : '.';
        })
        .join(''),
    );
    return { rows: this.px.map((r) => r.join('')), shade };
  }
}

// --- Köpfe -------------------------------------------------------------------------------
// Blick nach rechts, 7 Pixel breit. Die letzte Zeile (Kinn) liegt bei y = 10 (Fußvolk) bzw. 7 (Reiter);
// dx verschiebt breitere Köpfe nach links.

interface Head {
  rows: Rows;
  dx?: number;
}

const FACE = ['hhsssks', 'hhsssss', '.hsssS.', '..sss..'];
const BEARD = ['hhsssks', 'hhsssss', '.hhhhh.', '..hhh..'];
const H: Record<string, Head> = {
  bare: { rows: ['.hhhh..', 'hhhhhh.', 'hhhhsss', ...FACE] },
  band: { rows: ['.hhhh..', 'hhhhhh.', 'tttttTt', ...FACE] },
  hood: { rows: ['..ttt..', '.ttttt.', 'tttttss', 'Ttsssks', 'Ttsssss', '.TtssS.', '..sss..'] },
  monk: { rows: ['..www..', '.wwwww.', 'wwwwwss', 'Wwsssks', 'Wwsssss', '.WwssS.', '..sss..'] },
  leather: { rows: ['.llll..', 'lllllll', 'hhhhsss', ...BEARD] },
  fur: { rows: ['..hlh..', 'lllllll', 'lhlllhl', ...FACE] },
  round: { rows: ['..mmM..', '.mmMMMM', 'mMMMMMM', 'nMsssks', 'nMsssss', '.nsssS.', '..sss..'] },
  nasal: { rows: ['..mmM..', '.mmMMMM', 'MMMMMMM', 'nMssskM', 'nMssssM', '.nsssS.', '..sss..'] },
  crest: { rows: ['ttttT..', '.TTttt.', '..yyyy.', '.yyyyyY', 'yYsssky', 'yYsssss', '.YsssS.', '..sss..'] },
  galea: { rows: ['...tT..', '..mmM..', '.mmMMMM', 'mMMMMMM', 'nMssskM', 'nnsssss', '.nsssS.', '..sss..'] },
  tiara: { rows: ['..ccc..', '.ccccc.', 'cyyyyyc', 'hhhhsss', ...FACE] },
  morion: { dx: -1, rows: ['....m....', '...mmm...', '..mMMMM..', 'mMMMMMMMm', '..hhsssks', '..hhsssss', '...hsssS.', '....sss..'] },
  kettle: { dx: -1, rows: ['...MMM...', '..MmmmM..', '.MmmmmmM.', 'MMMMMMMMM', '..hhsssks', '..hhsssss', '...hsssS.', '....sss..'] },
  feather: { dx: -1, rows: ['.......cc', '...hhhhc.', '..hhhhhh.', 'hhhhhhhhh', '..hhsssks', '..hhsssss', '...hsssS.', '....sss..'] },
  bork: { rows: ['cc.....', 'ccc....', '.ccccc.', '.cccccc', 'yyyyyyy', 'hhhhsss', ...FACE] },
  shako: { rows: ['...t...', '..nnnn.', '..nnnn.', '.nnnnn.', 'nnnnnnn', 'hhhyyyy', ...FACE] },
  steel: { dx: -1, rows: ['...ggg...', '..ggggg..', '.ggggggg.', 'GGGGGGGGG', '..hhsssks', '..hhsssss', '...hsssS.', '....sss..'] },
  kabuto: { dx: -1, rows: ['....y.y..', '.....y...', '...nnnnn.', '..nnnnnnn', 'TTTnnnnnn', 'TTThsssks', '.TThsssss', '...hsssS.', '....sss..'] },
  jaguar: { rows: ['..yyy..', '.ykyyky', 'yyyyyyx', 'yYyyx.x', 'Yysssks', '.YsssS.', '..sss..'] },
  straw: { dx: -1, rows: ['...yyy...', '..yYyyy..', 'yyyyyyyyy', '..hhsssks', '..hhsssss', '...hsssS.', '....sss..'] },
  brim: { dx: -1, rows: ['...WWW...', '..WWWWW..', 'WWWWWWWWW', '..hhsssks', '..hhsssss', '...hhhhh.', '....hhh..'] },
  scout: { rows: ['....c..', '...cc..', '.hhhh..', 'hhhhhh.', 'tttttTt', ...FACE] },
  cap: { rows: ['.TTTT...', 'TTTTTTtt', 'hhhhsss.', ...FACE] },
  greathelm: { rows: ['..ttt..', '.mmmmm.', 'mmmmmmm', 'mnnnnkn', 'mmmmmmm', 'MmmMmmm', '.MMMMM.'] },
  plume: { rows: ['..ccc..', '.ccc...', '.mmmmm.', 'mmmmmmm', 'mkkkkkm', 'mmmmmmm', '.MMMMM.'] },
  kepi: { rows: ['.ttt...', '.nnnnn.', 'nnnnnnn', ...FACE] },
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

/** Stehende Figur, Blick nach rechts; vordere Hand bei (21, 15), Füße auf Zeile 28. */
function foot(g: Grid, o: Foot): void {
  const legs = o.legs ?? 'h';
  const legShade = legs === 's' ? 'S' : legs === 't' ? 'T' : legs === 'c' ? 'C' : legs === 'g' ? 'G' : legs === 'y' ? 'Y' : legs;
  // Beine und Stiefel (hinteres Bein dunkler)
  const legTop = o.long ? 25 : 21;
  g.rect(12, legTop, 2, 27 - legTop, legShade).rect(15, legTop, 2, 27 - legTop, legs);
  const boot = legs === 's' ? 'l' : 'B';
  g.rect(12, 27, 3, 2, boot).rect(15, 27, 4, 2, boot);
  if (legs === 's') g.rect(12, 27, 2, 1, 'S').rect(15, 27, 2, 1, 's');
  // Rumpf
  const main = o.body === 'robe' ? 'w' : o.body === 'bare' ? 's' : 't';
  const shade = o.body === 'robe' ? 'W' : o.body === 'bare' ? 'S' : 'T';
  g.dots('s', [14, 11], [15, 11], [16, 11]).set(13, 11, 'S');
  g.rect(11, 12, 8, 9, main).rect(11, 12, 1, 9, shade).rect(11, 20, 8, 1, shade);
  if (o.long) g.rect(11, 21, 8, 4, main).rect(11, 21, 1, 4, shade).rect(11, 24, 8, 1, shade).set(15, 24, '.');
  switch (o.body) {
    case 'chain':
      g.rect(11, 12, 8, 3, 'M').rect(12, 13, 6, 1, 'n').rect(13, 14, 4, 6, 't').rect(13, 14, 1, 6, 'T');
      break;
    case 'plate':
      g.rect(12, 12, 7, 6, 'm').rect(12, 16, 7, 2, 'M').rect(11, 12, 1, 6, 'M').line(12, 12, 17, 17, 't').line(13, 12, 18, 17, 't');
      break;
    case 'lamellar':
      for (let y = 13; y < 20; y += 2) for (let x = 12 + (y % 4 === 1 ? 1 : 0); x < 19; x += 2) g.set(x, y, 'k');
      g.rect(11, 12, 8, 1, 'y');
      break;
    case 'gambeson':
      for (let y = 13; y < 20; y += 2) g.rect(12, y, 7, 1, 'T');
      break;
    case 'coat':
      g.line(15, 12, 15, 20, 'T').dots('y', [16, 13], [16, 15], [16, 17]).dots('c', [14, 12], [16, 12]);
      break;
    case 'robe':
      g.rect(13, 12, 1, 9, 't').rect(16, 12, 1, 9, 't');
      if (o.long) g.rect(13, 21, 1, 3, 't').rect(16, 21, 1, 3, 't');
      break;
    case 'bare':
      g.rect(11, 18, 8, 3, 't').rect(11, 18, 1, 3, 'T').dots('S', [14, 14], [16, 14], [15, 15]);
      break;
    default:
      g.dots('T', [13, 13], [14, 14], [15, 13]);
      break;
  }
  if (o.body !== 'robe' && o.body !== 'bare') g.rect(11, 18, 8, 1, 'l').set(16, 18, 'y');
  // Arme
  const sleeve = o.body === 'plate' ? 'M' : o.body === 'bare' ? 's' : main;
  g.dots(sleeve, [18, 12], [19, 12], [19, 13], [19, 14], [20, 14]).dots('s', [20, 15], [21, 15]);
  if (o.backArm) {
    const back = sleeve === 's' ? 'S' : shade;
    g.dots(back, [10, 12], [10, 13], [10, 14], [10, 15], [9, 15]).dots('S', [9, 16], [10, 16]);
  }
  head(g, o.head, 12, 10);
}

// --- Waffen (vordere Hand bei 21,15) -----------------------------------------------------

const W = {
  spear(g: Grid, top = 2): void {
    g.line(22, top + 4, 22, 28, 'w').dots('m', [22, top], [22, top + 1], [22, top + 2]).dots('M', [21, top + 2], [23, top + 2], [22, top + 3]);
    g.dots('s', [22, 15], [22, 16]);
  },
  pike(g: Grid): void {
    g.line(17, 28, 27, 5, 'w').dots('m', [28, 2], [28, 3], [27, 3], [28, 4]).set(27, 4, 'M');
    g.dots('s', [21, 15], [22, 15], [22, 16]);
  },
  javelins(g: Grid): void {
    g.line(22, 6, 22, 26, 'w').line(24, 5, 24, 24, 'W').dots('m', [22, 3], [22, 4], [22, 5], [24, 2], [24, 3], [24, 4]);
    g.dots('s', [22, 15], [23, 15], [24, 15]);
  },
  club(g: Grid): void {
    g.thick(21, 14, 24, 7, 'w').ellipse(25, 5, 2, 2, 'W').dots('n', [24, 3], [27, 5], [25, 7]);
  },
  macuahuitl(g: Grid): void {
    g.thick(21, 14, 24, 4, 'w').dots('n', [21, 11], [22, 8], [23, 5], [24, 3], [26, 5], [25, 8], [24, 11]);
  },
  sword(g: Grid): void {
    g.line(22, 13, 27, 5, 'm').line(23, 13, 27, 6, 'M').set(28, 4, 'm').dots('y', [20, 12], [21, 13], [23, 15], [24, 16]);
  },
  gladius(g: Grid): void {
    g.line(22, 15, 27, 15, 'm').line(22, 16, 27, 16, 'M').set(28, 15, 'm').dots('y', [22, 14], [22, 17]);
  },
  katana(g: Grid): void {
    g.line(21, 13, 24, 8, 'm').line(24, 8, 25, 3, 'm').line(22, 13, 25, 8, 'M').dots('y', [20, 14], [22, 14]).dots('h', [20, 15], [21, 16]);
  },
  bow(g: Grid, tall = false): void {
    const a = tall ? 1 : 5;
    const b = tall ? 28 : 25;
    g.line(22, a + 1, 22, b - 1, 'c');
    g.dots('w', [23, a], [24, a + 1], [25, a + 2], [24, b - 1], [23, b], [25, b - 2]).line(26, a + 3, 26, b - 3, 'w');
    g.dots('s', [22, 15], [21, 15]);
  },
  crossbow(g: Grid): void {
    g.rect(17, 15, 9, 2, 'w').rect(17, 16, 9, 1, 'W').line(26, 10, 26, 21, 'n').line(25, 11, 22, 15, 'c').line(25, 20, 22, 16, 'c');
    g.dots('s', [18, 17], [19, 17]);
  },
  musket(g: Grid): void {
    g.thick(15, 22, 18, 19, 'w').line(20, 18, 27, 6, 'n').line(19, 18, 26, 6, 'M').dots('s', [19, 16], [20, 16]);
  },
  arquebus(g: Grid): void {
    g.rect(15, 15, 5, 2, 'w').line(20, 14, 29, 14, 'n').line(20, 15, 28, 15, 'M').line(26, 16, 26, 28, 'W').dots('W', [25, 15], [27, 15]);
    g.dots('s', [19, 16], [20, 16]);
  },
  rifle(g: Grid, bayonet = true): void {
    g.line(22, 5, 22, 18, 'n').line(23, 7, 23, 17, 'M').rect(22, 19, 2, 5, 'w').dots('s', [22, 15], [22, 16]);
    if (bayonet) g.dots('m', [22, 1], [22, 2], [22, 3], [22, 4]);
  },
  carbine(g: Grid): void {
    g.thick(15, 21, 17, 19, 'w').line(18, 18, 26, 9, 'n').line(19, 18, 26, 10, 'G').dots('s', [19, 16], [20, 16]);
  },
  staff(g: Grid): void {
    g.line(22, 6, 22, 28, 'W').stamp(21, 1, ['.n.', 'nfn', 'fyf', 'nfn', '.n.']).dots('s', [22, 15], [22, 16]);
  },
  pick(g: Grid): void {
    g.thick(21, 16, 24, 5, 'w').stamp(20, 3, ['nn......', '.nMMmm..', '.....mM.', '......M.']);
  },
  hoe(g: Grid): void {
    g.line(22, 4, 22, 27, 'w').stamp(23, 25, ['nnn', 'nn.']).dots('s', [22, 15], [22, 16]);
  },
  spyglass(g: Grid): void {
    g.rect(18, 7, 6, 2, 'y').rect(18, 8, 6, 1, 'Y').rect(24, 7, 1, 2, 'n').dots('s', [18, 9], [19, 10], [19, 11]);
  },
};

// --- Schilde und Rücken (hintere Seite, Mitte etwa bei 9,16) ------------------------------

const SH = {
  round(g: Grid): void {
    g.ellipse(9, 16, 4, 4, 't').ring(9, 16, 4, 4, 'M').ring(9, 16, 2, 2, 'T').set(9, 16, 'm');
  },
  aspis(g: Grid): void {
    g.ellipse(9, 16, 5, 5, 't').ring(9, 16, 5, 5, 'y').ring(9, 16, 2, 2, 'T').dots('y', [9, 16], [9, 13], [9, 19], [6, 16], [12, 16]);
  },
  scutum(g: Grid): void {
    g.rect(5, 11, 6, 13, 't').rect(5, 11, 1, 13, 'T').rect(5, 11, 6, 1, 'Y').rect(5, 23, 6, 1, 'Y');
    g.ellipse(8, 17, 1, 1, 'y').line(6, 13, 9, 13, 'T').line(6, 21, 9, 21, 'T');
  },
  heater(g: Grid): void {
    g.stamp(5, 12, ['MMMMMM', 'tttttt', 'tTttTt', 'ttTTtt', 'tttttt', 'tttttt', '.tttt.', '..tt..']);
  },
  wicker(g: Grid): void {
    g.rect(5, 11, 5, 13, 'y');
    for (let y = 12; y < 24; y += 2) g.rect(5, y, 5, 1, 'Y');
    g.rect(6, 15, 3, 4, 't');
  },
  quiver(g: Grid): void {
    g.rect(8, 10, 3, 8, 'l').rect(8, 10, 3, 1, 'h').dots('c', [8, 8], [9, 7], [10, 8]).dots('x', [9, 8], [8, 9]);
  },
  pack(g: Grid, c = 'C'): void {
    const d = c === 'C' ? 'c' : 'G';
    g.rect(6, 12, 4, 7, c).rect(6, 12, 4, 2, d).rect(7, 15, 2, 1, 'l');
  },
  basket(g: Grid): void {
    g.rect(5, 11, 5, 7, 'w').rect(5, 13, 5, 1, 'W').rect(5, 16, 5, 1, 'W').dots('M', [6, 10], [7, 9], [8, 10], [7, 10]);
  },
};

// --- Pferd und Reiter --------------------------------------------------------------------

interface Horse {
  body?: string;
  shade?: string;
  /** Schabracke in Spielerfarbe über dem Rumpf. */
  caparison?: boolean;
  /** Gepanzerter Kopf (Rossstirn). */
  armored?: boolean;
}

function horse(g: Grid, o: Horse = {}): void {
  const b = o.body ?? 'b';
  const d = o.shade ?? 'B';
  // Beine (hintere dunkler), Hufe, Schweif
  g.rect(6, 21, 2, 7, d).rect(18, 21, 2, 7, d).rect(9, 21, 2, 7, b).rect(21, 21, 2, 7, b);
  g.dots('n', [6, 28], [7, 28], [9, 28], [10, 28], [18, 28], [19, 28], [21, 28], [22, 28]);
  g.line(5, 15, 3, 22, 'h').line(4, 15, 2, 21, 'h').set(5, 14, 'h');
  // Rumpf, Hals, Kopf
  g.ellipse(14, 18, 9, 3.5, b).rect(6, 21, 17, 1, d);
  g.thick(19, 16, 23, 9, b).thick(20, 16, 24, 10, b).line(18, 15, 22, 8, 'h').line(19, 15, 23, 8, 'h');
  g.stamp(22, 5, ['..hb...', '.hbbb..', 'hbbkbbb', '.bbbbbbb', '..bbbbb' + d, '...bb' + d + 'n']);
  g.dots('l', [24, 7], [25, 8], [26, 9], [27, 9]);
  if (o.armored) g.stamp(23, 6, ['.mmm.', 'mmmMm', '.mmmm']);
  if (o.caparison) {
    g.ellipse(14, 18, 9, 3.5, 't').rect(5, 20, 19, 2, 'T').rect(6, 22, 17, 1, 'T');
    for (let x = 7; x < 23; x += 3) g.set(x, 22, '.');
    g.rect(5, 17, 19, 1, 'y');
  } else {
    g.rect(11, 14, 7, 5, 't').rect(11, 18, 7, 1, 'T').rect(11, 14, 7, 1, 'y').rect(12, 13, 5, 1, 'l');
  }
}

interface Rider {
  head: Head;
  body: Body;
  legs?: string;
}

/** Reiter im Sattel; Hand bei (20, 12). */
function rider(g: Grid, o: Rider): void {
  const main = o.body === 'plate' ? 'm' : 't';
  const shade = o.body === 'plate' ? 'M' : 'T';
  g.dots('s', [14, 8], [15, 8], [16, 8]);
  g.rect(12, 9, 6, 6, main).rect(12, 9, 1, 6, shade);
  if (o.body === 'plate') g.line(13, 9, 17, 13, 't').rect(13, 13, 5, 1, 'M');
  if (o.body === 'coat') g.line(15, 9, 15, 14, 'T').dots('y', [16, 10], [16, 12]);
  g.rect(12, 14, 6, 1, 'l');
  const legs = o.legs ?? 'h';
  g.dots(legs, [15, 15], [16, 15], [16, 16], [16, 17], [17, 17]).rect(16, 18, 3, 2, 'B');
  g.dots(shade === 'M' ? 'M' : main, [18, 9], [18, 10], [19, 10], [19, 11]).dots('s', [19, 12], [20, 12]);
  head(g, o.head, 12, 7);
}

// --- Sonstige Bausteine ------------------------------------------------------------------

/** Wimpel an einer Stange (Spielerfarbe) – für Geschütze ohne Mannschaft. */
function banner(g: Grid, x: number, top: number, len = 14): void {
  g.line(x, top, x, top + len, 'W').rect(x + 1, top, 6, 4, 't').rect(x + 1, top + 3, 6, 1, 'T').dots('t', [x + 7, top + 1], [x + 7, top + 2]);
  g.set(x, top - 1, 'y');
}

function wheel(g: Grid, cx: number, cy: number, r: number, rim = 'W', hub = 'n'): void {
  g.ring(cx, cy, r, r, rim);
  if (r >= 3) g.line(cx - r + 1, cy, cx + r - 1, cy, rim).line(cx, cy - r + 1, cx, cy + r - 1, rim);
  if (r >= 4) g.line(cx - 2, cy - 2, cx + 2, cy + 2, rim).line(cx - 2, cy + 2, cx + 2, cy - 2, rim);
  g.set(cx, cy, hub);
}

/** Holzrumpf eines Segel-/Ruderschiffs (Kiel bei y = 26). */
function hull(g: Grid, x0: number, x1: number, top: number, wood = 'w', dark = 'W'): void {
  for (let y = top; y <= 26; y++) {
    const inset = Math.max(0, y - 23);
    g.rect(x0 + inset, y, x1 - x0 + 1 - 2 * inset, 1, y === top ? dark : wood);
  }
  for (let y = top + 2; y < 25; y += 2) g.rect(x0 + 1, y, x1 - x0 - 1, 1, 'W');
  g.rect(x0 + 3, 26, x1 - x0 - 5, 1, dark);
}

function sail(g: Grid, x: number, y: number, w: number, h: number, c = 't', d = 'T'): void {
  g.rect(x, y, w, h, c).rect(x, y + h - 1, w, 1, d).rect(x + w - 1, y, 1, h, d).rect(x, y, w, 1, 'W');
}

/** Dreiecksegel, Spitze oben links an der Mastspitze. */
function lateen(g: Grid, x: number, y: number, h: number): void {
  for (let j = 0; j < h; j++) g.rect(x, y + j, Math.max(1, Math.round((j + 1) * 0.85)), 1, 't');
  g.rect(x, y + h - 1, Math.round(h * 0.85), 1, 'T');
}

// --- Die Figuren -------------------------------------------------------------------------

type Draw = (g: Grid) => void;

const SPRITES: Record<string, Draw> = {
  // Zivil
  settler(g) {
    wheel(g, 6, 24, 3);
    g.rect(2, 17, 8, 4, 'w').rect(2, 16, 8, 1, 'W').rect(2, 20, 8, 1, 'W').line(10, 18, 12, 17, 'W');
    g.ellipse(5.5, 14, 3.5, 2, 'C').ellipse(5, 13, 2, 1, 'c').dots('l', [4, 15], [7, 15]);
    foot(g, { head: H.straw, body: 'tunic', legs: 'C' });
    g.line(22, 4, 22, 28, 'W').dots('s', [22, 15], [22, 16]);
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
    g.line(6, 21, 20, 3, 'n').thick(4, 23, 7, 20, 'w');
    foot(g, { head: H.brim, body: 'coat', legs: 'l' });
    g.line(21, 13, 21, 18, 'W').dots('s', [20, 15], [21, 15]);
  },
  missionary(g) {
    foot(g, { head: H.monk, body: 'robe', long: true, backArm: true, legs: 'B' });
    W.staff(g);
    g.rect(7, 15, 3, 3, 'c').rect(7, 15, 3, 1, 'C');
  },
  merchant(g) {
    // Kamel mit Lasten in Spielerfarbe
    g.rect(7, 20, 2, 8, 'Y').rect(19, 20, 2, 8, 'Y').rect(10, 20, 2, 8, 'y').rect(22, 20, 2, 8, 'y');
    g.dots('W', [7, 28], [8, 28], [10, 28], [11, 28], [19, 28], [20, 28], [22, 28], [23, 28]);
    g.ellipse(15, 17, 8, 3.5, 'y').ellipse(13.5, 12.5, 4, 3, 'y').rect(7, 20, 17, 1, 'Y');
    g.thick(21, 16, 24, 8, 'y').thick(22, 16, 25, 9, 'y').stamp(23, 5, ['.yyy..', 'yyyyy.', 'yykyyyy', '.yyyyyY', '...yyY.']);
    g.line(6, 16, 4, 21, 'Y');
    g.rect(7, 13, 4, 7, 't').rect(17, 13, 4, 7, 't').rect(7, 19, 4, 1, 'T').rect(17, 19, 4, 1, 'T').rect(7, 15, 4, 1, 'y').rect(17, 15, 4, 1, 'y');
    g.rect(11, 9, 6, 3, 'c').rect(11, 11, 6, 1, 'C').rect(12, 8, 4, 1, 'l');
  },

  // Nahkampf
  warrior(g) {
    foot(g, { head: H.band, body: 'bare', legs: 's', backArm: true });
    W.club(g);
  },
  jaguar(g) {
    foot(g, { head: H.jaguar, body: 'bare', legs: 's', backArm: true });
    g.rect(11, 17, 8, 4, 'y').dots('k', [12, 18], [14, 17], [16, 19], [17, 17], [13, 20]).rect(11, 12, 1, 6, 't').rect(10, 12, 1, 9, 'T');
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
    g.rect(11, 21, 8, 1, 'y').rect(11, 12, 8, 1, 'y');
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
    g.rect(12, 14, 7, 1, 'm').rect(12, 16, 7, 1, 'm').rect(12, 15, 7, 1, 'M').dots('l', [12, 19], [14, 19], [16, 19], [18, 19]);
    W.gladius(g);
    SH.scutum(g);
  },
  almogavar(g) {
    foot(g, { head: H.leather, body: 'tunic', legs: 's', backArm: true });
    g.line(11, 12, 18, 18, 'l').line(12, 12, 18, 17, 'h');
    W.javelins(g);
  },
  pikeman(g) {
    foot(g, { head: H.morion, body: 'plate', legs: 't' });
    g.dots('T', [15, 22], [16, 24], [12, 23], [13, 25]).rect(11, 19, 8, 2, 't').dots('T', [12, 19], [14, 20], [17, 19]);
    W.pike(g);
  },
  samurai(g) {
    foot(g, { head: H.kabuto, body: 'lamellar', legs: 'T', backArm: true });
    g.rect(18, 11, 2, 3, 'T').rect(9, 11, 2, 3, 'T');
    W.katana(g);
  },
  musketeer(g) {
    foot(g, { head: H.feather, body: 'coat', legs: 'h', backArm: true });
    g.line(11, 12, 18, 19, 'c').dots('y', [13, 14], [15, 16], [17, 18]);
    W.musket(g);
  },
  janissary(g) {
    foot(g, { head: H.bork, body: 'coat', long: true, legs: 'c', backArm: true });
    g.rect(11, 18, 8, 1, 'y');
    W.musket(g);
  },
  arquebusier(g) {
    foot(g, { head: H.morion, body: 'gambeson', legs: 'h', backArm: true });
    W.arquebus(g);
  },
  rifleman(g) {
    foot(g, { head: H.shako, body: 'coat', legs: 'c', backArm: true });
    g.line(11, 12, 18, 19, 'x').line(18, 12, 11, 19, 'x').set(15, 16, 'y');
    W.rifle(g);
  },
  infantry(g) {
    SH.pack(g, 'g');
    foot(g, { head: H.steel, body: 'coat', legs: 'g' });
    g.rect(11, 18, 8, 1, 'G').dots('G', [13, 17], [17, 17]);
    W.carbine(g);
  },
  flak(g) {
    // Zwillingsgeschütz auf Lafette
    g.rect(4, 23, 24, 3, 'G').rect(4, 23, 24, 1, 'g').rect(5, 26, 3, 3, 'n').rect(24, 26, 3, 3, 'n').rect(14, 26, 3, 3, 'n');
    g.rect(9, 17, 14, 6, 't').rect(9, 22, 14, 1, 'T').rect(9, 17, 1, 6, 'T').rect(11, 19, 3, 2, 'c');
    g.thick(13, 16, 24, 4, 'n').thick(16, 16, 27, 5, 'n').rect(11, 14, 8, 3, 'g').rect(11, 14, 8, 1, 'G');
    g.dots('m', [24, 3], [25, 3], [27, 4], [28, 4]).rect(18, 19, 3, 3, 'G');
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
    g.stamp(11, 3, ['.......c', '...ggggc', '..gggggg', 'gggggggg']);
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
    g.line(21, 4, 21, 20, 'w').dots('m', [21, 1], [21, 2], [21, 3]).dots('M', [20, 3], [22, 3]).dots('s', [21, 12], [21, 13]);
  },
  horse_archer(g) {
    horse(g, { body: 'y', shade: 'Y' });
    rider(g, { head: H.fur, body: 'tunic', legs: 'h' });
    g.line(21, 4, 21, 19, 'c').dots('w', [22, 3], [23, 4], [24, 5], [23, 19], [22, 20], [24, 18]).line(25, 6, 25, 17, 'w').dots('s', [21, 12], [20, 12]);
  },
  chariot(g) {
    // Pferd vorn (verkleinert), Wagen mit Rad dahinter
    g.rect(17, 20, 2, 8, 'B').rect(25, 20, 2, 8, 'b').dots('n', [17, 28], [18, 28], [25, 28], [26, 28]);
    g.ellipse(22, 17, 5.5, 2.5, 'b').thick(25, 15, 27, 9, 'b').stamp(25, 6, ['hbb..', 'bbkbb', '.bbbB']).line(24, 14, 26, 9, 'h');
    g.line(10, 19, 17, 18, 'W').rect(18, 15, 4, 3, 't');
    g.rect(2, 13, 9, 6, 't').rect(2, 13, 9, 1, 'y').rect(2, 18, 9, 1, 'T').rect(2, 13, 1, 6, 'T');
    wheel(g, 6, 23, 4, 'W', 'y');
    g.rect(5, 7, 4, 6, 't').rect(5, 7, 1, 6, 'T').stamp(4, 1, ['..mmM..', '.mmMMMM', 'mMMMMMM', 'nMsssks', '.nsssS.', '..sss..']);
    g.line(11, 3, 11, 16, 'w').dots('m', [11, 1], [11, 2]).dots('s', [9, 9], [10, 9]);
  },
  knight(g) {
    horse(g, { caparison: true, armored: true, body: 'b' });
    rider(g, { head: H.greathelm, body: 'plate', legs: 'M' });
    g.stamp(8, 9, ['MMMMM', 'ttttt', 'tTtTt', 'ttTtt', '.ttt.', '..t..']);
    g.line(14, 13, 29, 2, 'w').dots('m', [29, 1], [28, 1], [30, 1]).stamp(24, 4, ['tttt', 'TTt.', 't...']);
  },
  gendarme(g) {
    horse(g, { body: 'B', shade: 'h', armored: true });
    g.ellipse(14, 17, 8, 2.5, 'M').rect(7, 17, 15, 1, 'm').rect(11, 14, 7, 4, 't').rect(11, 17, 7, 1, 'T');
    rider(g, { head: H.plume, body: 'plate', legs: 'M' });
    g.line(14, 13, 29, 3, 'w').dots('m', [29, 2], [28, 2]);
  },
  cavalry(g) {
    horse(g, { body: 'B', shade: 'h' });
    rider(g, { head: H.kepi, body: 'coat', legs: 'c' });
    g.line(21, 11, 25, 3, 'm').line(22, 11, 26, 3, 'M').set(26, 2, 'm').dots('y', [20, 11], [21, 12], [22, 12]);
  },
  war_elephant(g) {
    g.rect(5, 22, 4, 6, 'E').rect(17, 22, 4, 6, 'E').rect(9, 22, 4, 6, 'e').rect(20, 22, 3, 6, 'e');
    g.dots('c', [5, 28], [7, 28], [9, 28], [11, 28], [17, 28], [19, 28], [20, 28], [22, 28]);
    g.ellipse(14, 18, 9.5, 5.5, 'e').rect(5, 22, 18, 1, 'E');
    g.ellipse(23, 13, 4, 4.5, 'e').rect(20, 10, 3, 6, 'E').rect(21, 11, 1, 4, 'e').set(25, 12, 'k');
    g.thick(26, 16, 27, 26, 'e').line(26, 26, 28, 27, 'e').dots('x', [24, 18], [25, 19], [26, 20], [27, 20]);
    g.line(4, 15, 2, 20, 'E');
    g.rect(8, 7, 10, 5, 't').rect(8, 11, 10, 1, 'T').rect(8, 6, 10, 1, 'y').rect(7, 12, 12, 3, 'T').rect(7, 14, 12, 1, 'y');
    g.stamp(10, 1, ['..mmM..', '.mmMMMM', 'mMMMMMM', 'nMsssks', '.nsssS.']);
    g.line(19, 3, 19, 11, 'w').dots('m', [19, 1], [19, 2]).set(18, 7, 's');
  },

  // Belagerung und Geschütze
  catapult(g) {
    banner(g, 2, 4);
    g.rect(5, 21, 20, 3, 'w').rect(5, 23, 20, 1, 'W');
    wheel(g, 8, 25, 3);
    wheel(g, 21, 25, 3);
    g.thick(10, 21, 14, 12, 'W').thick(18, 21, 14, 12, 'W').rect(11, 12, 8, 2, 'w');
    g.thick(9, 20, 24, 7, 'w').ellipse(25.5, 5, 2.5, 1.5, 'W').ellipse(25.5, 4.5, 1.5, 0.5, 'M');
    g.line(13, 19, 15, 13, 'c');
  },
  trebuchet(g) {
    banner(g, 2, 12, 12);
    g.rect(6, 25, 20, 3, 'w').rect(6, 27, 20, 1, 'W');
    wheel(g, 9, 27, 1, 'W', 'n');
    wheel(g, 22, 27, 1, 'W', 'n');
    g.thick(9, 25, 15, 8, 'W').thick(20, 25, 15, 8, 'W').rect(11, 19, 10, 2, 'w');
    g.thick(5, 3, 26, 14, 'w').rect(22, 13, 6, 6, 'n').rect(22, 13, 6, 1, 'M').rect(23, 15, 4, 1, 'M');
    g.line(5, 3, 5, 10, 'c').ellipse(5, 11, 1.5, 1.5, 'M');
  },
  cannon(g) {
    banner(g, 2, 5, 18);
    g.rect(8, 19, 12, 4, 'w').rect(8, 22, 12, 1, 'W').thick(4, 25, 8, 22, 'w');
    g.thick(9, 18, 25, 10, 'n').line(10, 17, 25, 9, 'M').ellipse(9, 18, 2, 2, 'n').rect(13, 15, 2, 2, 'n');
    g.dots('k', [26, 10], [26, 11]);
    wheel(g, 15, 24, 4, 'W', 'n');
  },
  artillery(g) {
    g.thick(2, 27, 12, 21, 'G').thick(4, 28, 13, 23, 'G');
    g.rect(9, 17, 11, 8, 't').rect(9, 24, 11, 1, 'T').rect(9, 17, 1, 8, 'T').rect(11, 19, 3, 2, 'c');
    g.thick(16, 17, 28, 6, 'g').line(16, 19, 28, 8, 'G').thick(14, 16, 19, 12, 'g').rect(27, 5, 2, 2, 'G');
    wheel(g, 18, 24, 4, 'h', 'g');
  },

  // Schiffe
  galley(g) {
    g.line(15, 3, 15, 20, 'W');
    sail(g, 9, 4, 13, 11);
    g.rect(9, 8, 13, 1, 'T').rect(9, 11, 13, 1, 'T');
    hull(g, 2, 27, 20);
    g.dots('W', [2, 19], [1, 18], [1, 17], [27, 19], [28, 18], [29, 17]);
    for (let x = 6; x <= 24; x += 3) g.line(x, 27, x - 2, 30, 'W');
  },
  war_galley(g) {
    g.line(15, 2, 15, 19, 'W');
    sail(g, 8, 3, 15, 12);
    g.rect(8, 7, 15, 1, 'c').rect(8, 11, 15, 1, 'c');
    hull(g, 2, 26, 19);
    g.rect(21, 17, 6, 2, 'W').rect(22, 16, 4, 1, 'w').dots('M', [27, 24], [28, 24], [29, 24], [30, 25]);
    for (let x = 5; x <= 22; x += 3) g.ellipse(x, 20, 1, 0.6, 't').set(x, 20, 'M');
    for (let x = 6; x <= 23; x += 4) g.line(x, 27, x - 2, 30, 'W');
  },
  longship(g) {
    g.line(15, 3, 15, 20, 'W');
    sail(g, 9, 4, 13, 11);
    for (let x = 10; x < 22; x += 3) g.rect(x, 5, 1, 9, 'c');
    hull(g, 4, 26, 20);
    g.thick(25, 20, 27, 13, 'w').stamp(26, 9, ['yy..', 'yky.', '.yyy', '..y.']).thick(4, 20, 2, 14, 'w').set(1, 13, 'w');
    for (let x = 6; x <= 23; x += 3) g.ellipse(x, 20, 1, 0.6, 't').set(x, 20, 'y');
  },
  caravel(g) {
    g.line(11, 3, 11, 20, 'W').line(20, 1, 20, 20, 'W');
    lateen(g, 12, 4, 10);
    lateen(g, 21, 2, 12);
    g.dots('t', [11, 2], [12, 2], [19, 1], [18, 1]);
    hull(g, 3, 27, 19);
    g.rect(3, 15, 7, 4, 'w').rect(3, 15, 7, 1, 'W').rect(4, 16, 5, 1, 'W').dots('k', [5, 17], [7, 17]).line(27, 19, 29, 16, 'W');
  },
  frigate(g) {
    for (const x of [8, 15, 22]) g.line(x, 1, x, 19, 'W');
    for (const x of [8, 15, 22]) {
      sail(g, x - 4, 2, 9, 5);
      sail(g, x - 4, 8, 9, 7);
    }
    hull(g, 1, 29, 18);
    g.rect(2, 21, 27, 1, 'y');
    for (let x = 4; x <= 26; x += 3) g.set(x, 21, 'k');
    g.line(29, 18, 30, 15, 'W').line(30, 15, 30, 13, 'W');
  },
  east_indiaman(g) {
    for (const x of [8, 16, 23]) g.line(x, 2, x, 18, 'W');
    for (const x of [8, 16, 23]) {
      sail(g, x - 4, 3, 9, 5, 'c', 'C');
      sail(g, x - 4, 9, 9, 6, 'c', 'C');
    }
    g.dots('t', [8, 1], [9, 1], [10, 1], [16, 1], [17, 1], [18, 1], [23, 1], [24, 1], [25, 1]);
    hull(g, 2, 28, 16);
    g.rect(2, 13, 7, 4, 'w').rect(2, 13, 7, 1, 'y').dots('y', [3, 15], [5, 15], [7, 15]).rect(3, 19, 25, 3, 't').rect(3, 21, 25, 1, 'T');
  },
  ironclad(g) {
    g.rect(14, 7, 4, 9, 't').rect(14, 7, 4, 1, 'k').rect(17, 7, 1, 9, 'T').rect(14, 11, 4, 1, 'T');
    g.dots('M', [16, 5], [17, 4], [15, 4], [16, 3], [18, 2], [17, 2], [19, 1]);
    g.rect(8, 16, 15, 4, 'M').rect(8, 16, 15, 1, 'm').dots('k', [10, 18], [14, 18], [18, 18], [21, 18]);
    g.rect(2, 20, 26, 4, 'n').rect(3, 24, 24, 1, 'h').rect(2, 20, 26, 1, 't').line(28, 20, 29, 23, 'n').line(24, 15, 24, 9, 'W').rect(25, 9, 3, 2, 't');
  },
  destroyer(g) {
    g.rect(1, 20, 27, 3, 'M').rect(2, 23, 25, 1, 'n').line(28, 19, 30, 22, 'M').rect(1, 19, 28, 1, 'm').rect(1, 21, 27, 1, 'T');
    g.rect(10, 15, 10, 4, 'M').rect(13, 11, 5, 4, 'M').rect(13, 11, 5, 1, 'm').dots('k', [14, 12], [16, 12]).line(15, 4, 15, 10, 'n').line(13, 6, 17, 6, 'n');
    g.rect(19, 12, 3, 3, 't').rect(9, 12, 3, 3, 't').rect(9, 11, 3, 1, 'k').rect(19, 11, 3, 1, 'k');
    g.rect(22, 16, 3, 3, 'n').line(25, 16, 28, 15, 'n').rect(5, 16, 3, 3, 'n').line(2, 15, 4, 16, 'n');
  },
  transport(g) {
    g.rect(2, 16, 26, 7, 't').rect(2, 22, 26, 1, 'T').rect(3, 23, 24, 1, 'n').line(28, 16, 30, 20, 't').rect(2, 16, 26, 1, 'x');
    g.rect(3, 10, 8, 6, 'x').rect(3, 10, 8, 1, 'c').dots('k', [4, 12], [6, 12], [8, 12], [10, 12]).rect(6, 5, 3, 5, 'n').rect(6, 6, 3, 1, 't');
    g.rect(14, 12, 4, 4, 'C').rect(19, 12, 4, 4, 'C').rect(14, 12, 4, 1, 'c').rect(19, 12, 4, 1, 'c');
    g.line(16, 3, 16, 11, 'W').line(16, 3, 23, 10, 'W').line(23, 10, 23, 12, 'c');
  },
  carrier(g) {
    g.rect(1, 16, 30, 3, 'n').rect(1, 16, 30, 1, 'M').dots('x', [3, 17], [7, 17], [11, 17], [15, 17], [19, 17]);
    g.rect(3, 19, 26, 4, 'M').rect(3, 19, 26, 1, 't').rect(4, 23, 24, 1, 'n');
    g.rect(21, 8, 4, 8, 'M').rect(21, 8, 4, 1, 'm').dots('k', [22, 10], [24, 10]).rect(22, 4, 1, 4, 'n').rect(23, 5, 3, 1, 'n').rect(24, 11, 1, 3, 't');
    g.stamp(5, 11, ['...t..', '..ttt.', 'tttttt', '..ttt.', '...t..']);
  },

  // Flugzeuge (von oben, Blick nach rechts)
  fighter(g) {
    g.rect(5, 15, 20, 3, 't').rect(5, 17, 20, 1, 'T').rect(25, 15, 1, 3, 'n').line(26, 12, 26, 20, 'M');
    g.stamp(13, 4, ['tttt.', 'tttt.', 'ttttt', 'ttttt', 'ttttt', 'ttttt', 'ttttt', 'ttttt', 'ttttt', 'ttttt', 'ttttt']);
    g.stamp(13, 18, ['TTTTT', 'TTTTT', 'TTTTT', 'TTTTT', 'TTTTT', 'TTTTT', 'TTTTT', 'TTTT.', 'TTTT.']);
    g.rect(19, 15, 3, 2, 'c').rect(19, 15, 3, 1, 'x').rect(5, 11, 3, 10, 'T').rect(5, 11, 3, 5, 't').dots('n', [17, 9], [17, 23]);
  },
  bomber(g) {
    g.rect(2, 14, 26, 4, 't').rect(2, 17, 26, 1, 'T').rect(27, 14, 1, 4, 'c').rect(26, 15, 1, 2, 'x');
    g.rect(11, 1, 7, 13, 't').rect(11, 18, 7, 13, 'T').rect(17, 1, 1, 30, 'T');
    for (const y of [3, 8, 21, 26]) g.rect(18, y, 3, 3, 'n').rect(21, y + 1, 1, 1, 'M');
    g.rect(2, 10, 4, 12, 'T').rect(2, 10, 4, 6, 't').rect(21, 15, 3, 1, 'c');
  },
  tank(g) {
    g.rect(3, 22, 26, 6, 'n').rect(4, 28, 24, 1, 'h').rect(2, 23, 1, 4, 'n').rect(29, 23, 1, 4, 'n');
    for (let x = 5; x <= 26; x += 4) g.ellipse(x + 0.5, 25, 1.5, 1.5, 'M').set(x, 25, 'n');
    g.rect(3, 18, 26, 4, 't').rect(3, 21, 26, 1, 'T').rect(3, 18, 26, 1, 'g').rect(4, 19, 3, 2, 'G');
    g.rect(9, 12, 11, 6, 't').rect(9, 17, 11, 1, 'T').rect(11, 11, 7, 1, 'g').rect(20, 14, 10, 2, 'n').rect(30, 13, 1, 4, 'n');
    g.rect(12, 9, 3, 2, 'n').rect(16, 13, 2, 2, 'c');
  },
};

/** Fertige Raster je Einheitenschlüssel (`UNIT_TYPES[i].key`). */
export const PIXEL_SPRITES: Readonly<Record<string, PixelSprite>> = Object.fromEntries(
  Object.entries(SPRITES).map(([key, draw]) => {
    const g = new Grid();
    draw(g);
    return [key, g.finish()];
  }),
);

/** Helligkeitsfaktor für Licht und Schatten. */
const LIGHT = 0.3;
const DARK = 0.72;

/** Maskenwert (0–1) eines Spielerfarben-Punkts mit Licht/Schatten, oder undefined bei fester Farbe. */
export function teamValue(ch: string, sh: string): number | undefined {
  const v = TEAM_SHADE[ch];
  if (v === undefined) return undefined;
  return sh === '+' ? Math.min(1, v + (1 - v) * 0.9) : sh === '-' ? v * DARK : v;
}

/** Feste Palettenfarbe mit Licht/Schatten als [r, g, b]. */
export function shadedRgb(ch: string, sh: string): [number, number, number] {
  const hex = PIXEL_PALETTE[ch];
  const rgb: [number, number, number] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  if (sh === '+') return rgb.map((c) => Math.round(c + (255 - c) * LIGHT)) as [number, number, number];
  if (sh === '-') return rgb.map((c) => Math.round(c * DARK)) as [number, number, number];
  return rgb;
}

/** Endgültige Farbe eines Rasterpunkts mit eingefärbter Spielerfarbe (Vorschau/Galerie); null = durchsichtig. */
export function pixelColor(ch: string, team: number, sh = '.'): string | null {
  if (ch === '.') return null;
  const tv = teamValue(ch, sh);
  const rgb = tv === undefined ? shadedRgb(ch, sh) : [(team >> 16) & 255, (team >> 8) & 255, team & 255].map((c) => Math.round(c * tv));
  return `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Figur für einen Einheitenschlüssel; unbekannte fallen auf den Krieger zurück. */
export function pixelSprite(key: string): PixelSprite {
  return PIXEL_SPRITES[key] ?? PIXEL_SPRITES.warrior;
}
