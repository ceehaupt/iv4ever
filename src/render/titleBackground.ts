/**
 * Hintergrund des Hauptmenüs, wenn die 3D-Erde abgeschaltet ist: feines Hexraster wie auf dem Spielbrett,
 * darüber Höhenlinien einer Fantasielandschaft wie auf einer Vermessungskarte.
 * Einmal als Bild gezeichnet (Daten-URL für CSS), danach keine laufende Grafiklast.
 * Rein dekorativ – nicht Teil der Simulation, daher sind Math.random und Winkelfunktionen hier erlaubt.
 */

/** Wertrauschen mit Oktaven, Startwert zufällig – jede Sitzung eine andere Landschaft. */
function makeNoise(): (x: number, y: number) => number {
  const perm = new Uint8Array(512);
  const val = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    perm[i] = i;
    val[i] = Math.random();
  }
  for (let i = 255; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const fade = (t: number) => t * t * (3 - 2 * t);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const value = (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = fade(x - xi);
    const fy = fade(y - yi);
    const g = (i: number, j: number) => val[perm[(perm[(xi + i) & 255] + yi + j) & 255]];
    return lerp(lerp(g(0, 0), g(1, 0), fx), lerp(g(0, 1), g(1, 1), fx), fy);
  };
  return (x, y) => {
    let s = 0;
    let a = 0.5;
    let f = 1;
    for (let k = 0; k < 4; k++) {
      s += a * value(x * f, y * f);
      a *= 0.5;
      f *= 2.03;
    }
    return s / 0.9375;
  };
}

type Pt = readonly [number, number];

/**
 * Zeichnet den Hintergrund in Gerätepixeln; scale = Gerätepixel je CSS-Pixel,
 * damit Waben und Linien auf jedem Bildschirm gleich groß wirken.
 */
export function hexTopoUrl(width: number, height: number, scale: number): string {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const g = c.getContext('2d');
  if (!g) return '';
  const bg = g.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0a1222');
  bg.addColorStop(1, '#070c18');
  g.fillStyle = bg;
  g.fillRect(0, 0, width, height);

  // Wabenraster, Spitze oben wie auf der Spielkarte
  const R = 22 * scale;
  const w = Math.sqrt(3) * R;
  const rowH = 1.5 * R;
  g.strokeStyle = 'rgba(120, 160, 220, 0.07)';
  g.lineWidth = scale;
  g.beginPath();
  for (let row = -1; row * rowH < height + R; row++) {
    for (let col = -1; col * w < width + w; col++) {
      const cx = col * w + (row & 1 ? w / 2 : 0);
      const cy = row * rowH;
      for (let k = 0; k <= 6; k++) {
        const a = Math.PI / 6 + k * Math.PI / 3;
        const x = cx + R * Math.cos(a);
        const y = cy + R * Math.sin(a);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
    }
  }
  g.stroke();

  // Höhenlinien per Marching Squares über einem Rauschfeld; jede vierte kräftiger (Zähllinie)
  const noise = makeNoise();
  const feature = 260 * scale; // Größe der „Hügel“ in Gerätepixeln
  const step = 5 * scale;
  const nx = Math.ceil(width / step) + 1;
  const ny = Math.ceil(height / step) + 1;
  const f = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = noise((i * step) / feature, (j * step) / feature);
  const LEVELS = 16;
  for (let L = 1; L < LEVELS; L++) {
    const t = L / LEVELS;
    const major = L % 4 === 0;
    g.strokeStyle = major ? 'rgba(110, 200, 190, 0.30)' : 'rgba(110, 170, 200, 0.13)';
    g.lineWidth = (major ? 1.4 : 1) * scale;
    g.beginPath();
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = f[j * nx + i];
        const b = f[j * nx + i + 1];
        const d = f[(j + 1) * nx + i];
        const e = f[(j + 1) * nx + i + 1];
        const idx = (a > t ? 1 : 0) | (b > t ? 2 : 0) | (e > t ? 4 : 0) | (d > t ? 8 : 0);
        if (idx === 0 || idx === 15) continue;
        const x = i * step;
        const y = j * step;
        const k = (p: number, q: number) => (t - p) / (q - p);
        const top: Pt = [x + step * k(a, b), y];
        const right: Pt = [x + step, y + step * k(b, e)];
        const bottom: Pt = [x + step * k(d, e), y + step];
        const left: Pt = [x, y + step * k(a, d)];
        const seg = SEGMENTS[idx](top, right, bottom, left);
        for (let s = 0; s < seg.length; s += 2) {
          g.moveTo(seg[s][0], seg[s][1]);
          g.lineTo(seg[s + 1][0], seg[s + 1][1]);
        }
      }
    }
    g.stroke();
  }

  // Ein paar Höhenpunkte wie auf einer Karte – nicht hinter dem Menü in der Mitte
  g.fillStyle = 'rgba(255, 213, 74, 0.55)';
  g.font = `${11 * scale}px system-ui, sans-serif`;
  const spots = Math.round((width * height) / (130000 * scale * scale));
  for (let n = 0; n < spots; n++) {
    const x = (0.04 + Math.random() * 0.92) * width;
    const y = (0.06 + Math.random() * 0.88) * height;
    if (Math.abs(x - width / 2) < 260 * scale && Math.abs(y - height / 2) < 260 * scale) continue;
    g.beginPath();
    g.arc(x, y, 2 * scale, 0, Math.PI * 2);
    g.fill();
    g.fillText(String(Math.round(200 + noise(x / feature, y / feature) * 2600)), x + 6 * scale, y + 4 * scale);
  }

  // Ränder abdunkeln, damit das Menü in der Mitte den Blick hält
  const v = g.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.7);
  v.addColorStop(0, 'rgba(2, 4, 10, 0)');
  v.addColorStop(1, 'rgba(2, 4, 10, 0.7)');
  g.fillStyle = v;
  g.fillRect(0, 0, width, height);
  return c.toDataURL('image/png');
}

/** Linienstücke je Marching-Squares-Fall (Ecken: 1 oben links, 2 oben rechts, 4 unten rechts, 8 unten links). */
const SEGMENTS: readonly ((t: Pt, r: Pt, b: Pt, l: Pt) => Pt[])[] = [
  () => [],
  (t, _r, _b, l) => [l, t],
  (t, r) => [t, r],
  (_t, r, _b, l) => [l, r],
  (_t, r, b) => [r, b],
  (t, r, b, l) => [l, t, r, b],
  (t, _r, b) => [t, b],
  (_t, _r, b, l) => [l, b],
  (_t, _r, b, l) => [l, b],
  (t, _r, b) => [t, b],
  (t, r, b, l) => [l, b, t, r],
  (_t, r, b) => [r, b],
  (_t, r, _b, l) => [l, r],
  (t, r) => [t, r],
  (t, _r, _b, l) => [l, t],
  () => [],
];
