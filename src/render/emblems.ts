/**
 * Wappen der Völker – eigener Entwurf: Schild in der Volksfarbe mit Goldrand und einem Sinnbild,
 * mit Canvas-Pfaden gezeichnet (keine Bilddateien). Motive frei gewählt und geschichtlich angelehnt;
 * bewusst keine religiösen Zeichen und keine Embleme aus anderen Spielen.
 */

/** Sinnbild je Volk (gleiche Reihenfolge wie PERSONAS). */
export const EMBLEM_MOTIFS = [
  'eagle', // Römer
  'owl', // Griechen
  'pyramid', // Ägypter
  'lion', // Perser
  'sun', // Azteken
  'elephant', // Inder
  'tulip', // Osmanen
  'mountain', // Inka
  'blossom', // Japaner
  'horse', // Mongolen
  'pagoda', // Chinesen
  'ship', // Nordmänner
  'rooster', // Franzosen
  'boar', // Deutsche
  'rose', // Engländer
  'castle', // Spanier
  'armillary', // Portugiesen
] as const;
export type EmblemMotif = (typeof EMBLEM_MOTIFS)[number];

type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

const OUTLINE = '#141820';

/** Motiv im Quadrat −50…50 zeichnen; `fg` Füllung, `line` Kontur. */
function drawMotif(g: Ctx, motif: EmblemMotif, fg: string, line: string): void {
  g.fillStyle = fg;
  g.strokeStyle = line;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const poly = (pts: readonly Pt[], close = true) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) g.lineTo(p[0], p[1]);
    if (close) g.closePath();
  };
  const shape = (draw: () => void) => {
    g.beginPath();
    draw();
    g.stroke();
    g.fill();
  };
  const circle = (x: number, y: number, r: number) => shape(() => g.arc(x, y, r, 0, Math.PI * 2));
  const ellipse = (x: number, y: number, rx: number, ry: number, rot = 0) => shape(() => g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2));
  const fillPoly = (pts: readonly Pt[]) => {
    poly(pts);
    g.stroke();
    g.fill();
  };
  /** Dicker Strich mit Kontur (Stiele, Rüssel). */
  const stroke = (pts: readonly Pt[], w: number) => {
    poly(pts, false);
    g.lineWidth = w + 4;
    g.strokeStyle = line;
    g.stroke();
    g.lineWidth = w;
    g.strokeStyle = fg;
    g.stroke();
    g.lineWidth = 4;
    g.strokeStyle = line;
  };
  const dot = (x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = line;
    g.fill();
    g.fillStyle = fg;
  };
  /** Stern/Zackenkranz mit n Spitzen. */
  const star = (n: number, ro: number, ri: number, cx = 0, cy = 0, rot = -Math.PI / 2): Pt[] =>
    Array.from({ length: n * 2 }, (_, k) => {
      const r = k % 2 ? ri : ro;
      const a = rot + (k * Math.PI) / n;
      return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as Pt;
    });

  switch (motif) {
    case 'eagle':
      // Ausgebreitete Schwingen mit Federzacken, Kopf nach rechts
      fillPoly([[-6, -6], [-24, -30], [-30, -18], [-38, -22], [-40, -8], [-46, -8], [-40, 6], [-20, 6], [-8, 10]]);
      fillPoly([[6, -6], [24, -30], [30, -18], [38, -22], [40, -8], [46, -8], [40, 6], [20, 6], [8, 10]]);
      fillPoly([[-8, 18], [-14, 38], [-4, 32], [0, 40], [4, 32], [14, 38], [8, 18]]);
      ellipse(0, 6, 11, 18);
      circle(3, -18, 8);
      fillPoly([[9, -21], [18, -17], [10, -13]]);
      dot(5, -20, 1.8);
      break;
    case 'owl':
      fillPoly([[-20, -26], [-14, -38], [-6, -28], [6, -28], [14, -38], [20, -26]]);
      ellipse(0, 4, 24, 34);
      for (const x of [-10, 10]) {
        circle(x, -14, 9);
        dot(x, -14, 3.5);
      }
      fillPoly([[-4, -4], [4, -4], [0, 4]]);
      g.beginPath();
      for (const [x, y] of [[-8, 14], [0, 18], [8, 14], [-8, 24], [0, 28], [8, 24]] as Pt[]) {
        g.moveTo(x - 4, y - 2);
        g.lineTo(x, y + 2);
        g.lineTo(x + 4, y - 2);
      }
      g.stroke();
      break;
    case 'pyramid':
      circle(24, -24, 11);
      fillPoly([[-42, 36], [0, -30], [42, 36]]);
      g.beginPath();
      for (const y of [-8, 14]) {
        const half = ((y + 30) / 66) * 42;
        g.moveTo(-half, y);
        g.lineTo(half, y);
      }
      g.moveTo(0, -30);
      g.lineTo(10, 36);
      g.stroke();
      break;
    case 'lion':
      // Löwenkopf von vorn: Mähne als Zackenkranz
      fillPoly(star(14, 40, 30));
      for (const x of [-16, 16]) circle(x, -18, 6);
      circle(0, 2, 22);
      dot(-8, -4, 2.5);
      dot(8, -4, 2.5);
      fillPoly([[-6, 6], [6, 6], [0, 12]]);
      g.beginPath();
      g.moveTo(0, 12);
      g.lineTo(0, 16);
      g.moveTo(-8, 18);
      g.quadraticCurveTo(0, 22, 8, 18);
      g.stroke();
      break;
    case 'sun':
      fillPoly(star(12, 44, 28));
      circle(0, 0, 22);
      g.beginPath();
      g.arc(0, 0, 14, 0, Math.PI * 2);
      g.stroke();
      dot(0, 0, 4);
      break;
    case 'elephant':
      for (const x of [-20, -8, 10, 22]) fillPoly([[x - 5, 14], [x + 5, 14], [x + 5, 36], [x - 5, 36]]);
      ellipse(0, 4, 32, 20);
      stroke([[30, -2], [40, 10], [40, 24], [34, 30]], 7);
      circle(26, -10, 15);
      ellipse(14, -6, 9, 14, -0.2);
      dot(30, -14, 2.2);
      stroke([[36, 0], [44, 4]], 3);
      break;
    case 'tulip':
      stroke([[0, 38], [0, 0]], 5);
      fillPoly([[0, 34], [-24, 14], [-28, 0], [-8, 20]]);
      fillPoly([[0, 30], [22, 12], [26, -2], [6, 20]]);
      fillPoly([[-18, -34], [-6, -22], [0, -40], [6, -22], [18, -34], [18, -8], [10, 2], [-10, 2], [-18, -8]]);
      break;
    case 'mountain':
      circle(26, -26, 10);
      fillPoly([[-46, 36], [-14, -24], [4, 6], [18, -14], [46, 36]]);
      g.beginPath();
      g.moveTo(-24, -6);
      g.lineTo(-18, -2);
      g.lineTo(-12, -8);
      g.lineTo(-6, -4);
      g.moveTo(12, -4);
      g.lineTo(18, 0);
      g.lineTo(24, -4);
      g.stroke();
      break;
    case 'blossom':
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        g.save();
        g.translate(Math.cos(a) * 20, Math.sin(a) * 20);
        g.rotate(a + Math.PI / 2);
        shape(() => {
          g.moveTo(0, 16);
          g.bezierCurveTo(-18, 6, -14, -16, -4, -18);
          g.lineTo(0, -12);
          g.lineTo(4, -18);
          g.bezierCurveTo(14, -16, 18, 6, 0, 16);
        });
        g.restore();
      }
      circle(0, 0, 9);
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5 + Math.PI / 5;
        dot(Math.cos(a) * 5, Math.sin(a) * 5, 1.6);
      }
      break;
    case 'horse':
      // Pferdekopf mit Mähne, Blick nach rechts
      fillPoly([[-22, 40], [-26, 10], [-18, -14], [-6, -30], [2, -42], [6, -30], [16, -26], [34, -6], [38, 4], [30, 10], [18, 4], [8, 6], [0, 22], [8, 40]]);
      g.beginPath();
      g.moveTo(-18, -12);
      for (let k = 0; k < 5; k++) g.lineTo(-30 + (k % 2) * 6, -4 + k * 9);
      g.stroke();
      dot(12, -16, 2.6);
      dot(32, 2, 1.8);
      break;
    case 'pagoda':
      fillPoly([[-2, -44], [2, -44], [2, -32], [-2, -32]]);
      for (const [y, w] of [[-30, 16], [-12, 24], [8, 32]] as Pt[]) {
        fillPoly([[-w * 0.6, y + 14], [w * 0.6, y + 14], [w * 0.6, y + 6], [-w * 0.6, y + 6]]);
        fillPoly([[-w - 6, y + 2], [-w, y + 6], [w, y + 6], [w + 6, y + 2], [w * 0.5, y - 2], [0, y - 4], [-w * 0.5, y - 2]]);
      }
      fillPoly([[-22, 22], [22, 22], [22, 38], [-22, 38]]);
      fillPoly([[-6, 26], [6, 26], [6, 38], [-6, 38]]);
      break;
    case 'ship':
      fillPoly([[-4, -40], [4, -40], [4, 16], [-4, 16]]);
      fillPoly([[-30, -32], [30, -32], [28, 6], [-28, 6]]);
      g.beginPath();
      for (const x of [-16, -2, 12]) {
        g.moveTo(x, -32);
        g.lineTo(x + 1, 6);
      }
      g.stroke();
      shape(() => {
        g.moveTo(-46, 10);
        g.quadraticCurveTo(-40, 32, 0, 32);
        g.quadraticCurveTo(40, 32, 44, 10);
        g.lineTo(46, -6);
        g.quadraticCurveTo(52, -14, 44, -16);
        g.quadraticCurveTo(40, -6, 34, 14);
        g.lineTo(-34, 14);
        g.lineTo(-44, -2);
        g.closePath();
      });
      for (let x = -24; x <= 24; x += 12) circle(x, 22, 4);
      break;
    case 'rooster':
      // Hahn als geschlossene Silhouette: Kamm und Kehllappen zuerst, dann Körper mit großem Sichelschweif
      for (const [x, y, r] of [[9, -37, 4], [14, -41, 4.5], [19, -38, 4]] as const) circle(x, y, r);
      ellipse(22, -19, 3, 5);
      shape(() => {
        g.moveTo(16, -10);
        g.quadraticCurveTo(28, 4, 18, 18);
        g.quadraticCurveTo(8, 28, -8, 24);
        g.quadraticCurveTo(-18, 20, -22, 10);
        g.bezierCurveTo(-36, 4, -46, -14, -40, -38);
        g.bezierCurveTo(-32, -22, -26, -14, -20, -10);
        g.bezierCurveTo(-26, -26, -22, -40, -10, -44);
        g.bezierCurveTo(-14, -30, -10, -18, -4, -12);
        g.quadraticCurveTo(2, -12, 4, -20);
        g.quadraticCurveTo(4, -32, 12, -35);
        g.quadraticCurveTo(19, -37, 22, -30);
        g.lineTo(33, -27);
        g.lineTo(22, -23);
        g.quadraticCurveTo(18, -18, 16, -10);
        g.closePath();
      });
      dot(16, -29, 2.2);
      g.beginPath();
      g.moveTo(-6, 2);
      g.quadraticCurveTo(6, -4, 14, 6);
      g.quadraticCurveTo(6, 16, -6, 10);
      g.moveTo(-26, 2);
      g.quadraticCurveTo(-34, -10, -34, -26);
      g.stroke();
      stroke([[0, 24], [0, 37], [-6, 40]], 3);
      stroke([[9, 24], [11, 37], [17, 40]], 3);
      break;
    case 'boar':
      // Keiler im Profil, Blick nach rechts: tief getragener Kopf, hoher Borstenkamm am Widerrist, Hauer
      stroke([[-38, 2], [-44, -2], [-43, -8]], 3);
      fillPoly([
        [44, 10], [30, 0], [22, -8], [18, -21], [12, -14], [8, -25], [3, -18], [-2, -25], [-7, -18], [-12, -23],
        [-17, -16], [-22, -20], [-27, -12], [-32, -14], [-35, -5], [-39, 4], [-37, 18], [-36, 34], [-29, 34],
        [-27, 22], [-22, 22], [-21, 34], [-14, 34], [-13, 22], [2, 24], [4, 34], [11, 34], [12, 24], [16, 24],
        [17, 34], [24, 34], [24, 20], [30, 18], [36, 19], [44, 17],
      ]);
      fillPoly([[33, 17], [38, 4], [39, 16]]);
      dot(25, -1, 2.4);
      dot(43, 13, 1.6);
      g.beginPath();
      g.moveTo(-27, 22);
      g.quadraticCurveTo(-30, 10, -26, 2);
      g.moveTo(12, 24);
      g.quadraticCurveTo(14, 12, 18, 6);
      g.moveTo(16, -6);
      g.lineTo(20, -2);
      g.stroke();
      break;
    case 'rose':
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * 2 * Math.PI) / 5;
        circle(Math.cos(a) * 24, Math.sin(a) * 24, 17);
      }
      circle(0, 0, 20);
      circle(0, 0, 11);
      for (let k = 0; k < 6; k++) dot(Math.cos((k * Math.PI) / 3) * 5.5, Math.sin((k * Math.PI) / 3) * 5.5, 1.6);
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + Math.PI / 5 + (k * 2 * Math.PI) / 5;
        fillPoly([[Math.cos(a) * 34, Math.sin(a) * 34], [Math.cos(a - 0.15) * 44, Math.sin(a - 0.15) * 44], [Math.cos(a + 0.15) * 44, Math.sin(a + 0.15) * 44]]);
      }
      break;
    case 'castle': {
      const crenel = (x0: number, x1: number, y: number) => {
        const pts: Pt[] = [[x0, y + 8]];
        const n = 3;
        const w = (x1 - x0) / (2 * n - 1);
        for (let k = 0; k < 2 * n - 1; k++) {
          const x = x0 + k * w;
          const top = k % 2 ? y + 6 : y;
          pts.push([x, top], [x + w, top]);
        }
        pts.push([x1, y + 8]);
        return pts;
      };
      fillPoly([...crenel(-40, -18, -20), [-18, 38], [-40, 38]]);
      fillPoly([...crenel(18, 40, -20), [40, 38], [18, 38]]);
      fillPoly([...crenel(-16, 16, -40), [16, 38], [-16, 38]]);
      shape(() => {
        g.moveTo(-8, 38);
        g.lineTo(-8, 22);
        g.arc(0, 22, 8, Math.PI, 0);
        g.lineTo(8, 38);
        g.closePath();
      });
      g.fillStyle = line;
      for (const [x, y] of [[-29, -2], [29, -2], [0, -16]] as Pt[]) g.fillRect(x - 2.5, y, 5, 10);
      g.fillStyle = fg;
      break;
    }
    case 'armillary':
      stroke([[0, 30], [0, 42]], 5);
      fillPoly([[-16, 42], [16, 42], [12, 36], [-12, 36]]);
      g.lineWidth = 9;
      g.strokeStyle = line;
      g.beginPath();
      g.arc(0, -4, 34, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 5;
      g.strokeStyle = fg;
      g.stroke();
      for (const [rx, ry, rot] of [[34, 12, 0.35], [12, 34, 0], [34, 10, -0.35]] as const) {
        g.lineWidth = 8;
        g.strokeStyle = line;
        g.beginPath();
        g.ellipse(0, -4, rx, ry, rot, 0, Math.PI * 2);
        g.stroke();
        g.lineWidth = 4;
        g.strokeStyle = fg;
        g.stroke();
      }
      g.lineWidth = 4;
      g.strokeStyle = line;
      circle(0, -4, 7);
      break;
  }
}

/** Heller Hintergrund? Dann wird das Motiv dunkel gezeichnet. */
function isLight(color: number): boolean {
  const r = (color >> 16) & 255;
  const gg = (color >> 8) & 255;
  const b = color & 255;
  return 0.299 * r + 0.587 * gg + 0.114 * b > 170;
}

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const mix = (c: number, t: number, k: number) => {
  const ch = (s: number) => Math.round(((c >> s) & 255) * (1 - k) + t * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
};

/** Wappenschild mit Motiv auf eine Zeichenfläche (Mittelpunkt x, y; Höhe s). */
export function drawEmblem(g: Ctx, motif: EmblemMotif, color: number, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s / 120, s / 120);
  const shield = () => {
    g.beginPath();
    g.moveTo(-50, -54);
    g.lineTo(50, -54);
    g.lineTo(50, -6);
    g.bezierCurveTo(50, 28, 26, 46, 0, 58);
    g.bezierCurveTo(-26, 46, -50, 28, -50, -6);
    g.closePath();
  };
  // Grund mit Licht von oben links
  const grad = g.createLinearGradient(-50, -54, 40, 58);
  grad.addColorStop(0, mix(color, 255, 0.28));
  grad.addColorStop(0.55, css(color));
  grad.addColorStop(1, mix(color, 0, 0.35));
  shield();
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = OUTLINE;
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = '#e9c04c';
  g.stroke();
  // Motiv etwas kleiner und leicht nach oben (der Schild läuft unten spitz zu)
  g.save();
  g.translate(0, -2);
  g.scale(0.82, 0.82);
  const light = isLight(color);
  drawMotif(g, motif, light ? '#1d2330' : '#fbfbf7', light ? 'rgba(255,255,255,0.55)' : OUTLINE);
  g.restore();
  g.restore();
}

const cache = new Map<string, string>();

/** Wappen eines Volks (Index in PERSONAS) als Daten-URL, z. B. für Auswahlkarten und Handbuch. */
export function emblemUrl(people: number, color: number, size = 96): string {
  const key = `${people}|${color}|${size}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return '';
  drawEmblem(g, EMBLEM_MOTIFS[people % EMBLEM_MOTIFS.length], color, size / 2, size / 2, size * 0.92);
  const url = canvas.toDataURL();
  cache.set(key, url);
  return url;
}
