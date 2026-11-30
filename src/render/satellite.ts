import { Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import { neighborOf, tileDistance, tilesAround } from '../sim/hex';
import type { GameMap } from '../sim/map';
import { hash2 } from '../sim/rng';
import { Improvement } from '../sim/rules/improvements';
import { Feature, isWater, Relief, Terrain } from '../sim/rules/terrain';
import { CORNER_X, CORNER_Y, centerX, centerY, HEX, liftOf, TILT } from './projection';

/**
 * Detailansicht „Satellit“: Die Feldoberflächen werden von einem eigenen Shader gezeichnet.
 * Je Feld ein Fächer aus 6 Dreiecken; die Ecken tragen den Mittelwert der drei angrenzenden Felder,
 * dadurch verlaufen Farben und Materialien (Wald, Fels, Wasser …) weich über die Feldgrenzen.
 * Der Fragment-Shader macht daraus mit Rauschen unregelmäßige Waldränder, Küsten, Felsrelief mit
 * Schattierung, Dünen und Ackerflächen. Alles prozedural – keine Texturdateien.
 * Rauschen läuft in Bodenkoordinaten (Kippung herausgerechnet), damit nichts gestaucht wirkt.
 */

/** Satelliten-Grundfarben je Terrain-ID (gedeckter als die einfache Ansicht). */
const SAT_TERRAIN: readonly number[] = [
  0x14304d, // Ozean
  0x1f5a72, // Küste
  0x56702f, // Grasland
  0x87814a, // Ebene
  0xc9ab78, // Wüste
  0x7b7b66, // Tundra
  0xe6ebee, // Schnee
  0x26586c, // See
];
const SAT_EARTH = 0x4f4031;

/** Floats je Feld: Farbe (3), Material A (4), Material B (4), Siedlung (1). */
const PROPS = 12;
/** Breite der Überblendung an der Umrundungsnaht (Bodenpixel). */
const SEAM = 96;

function rgb(c: number, out: Float32Array, o: number): void {
  out[o] = ((c >> 16) & 255) / 255;
  out[o + 1] = ((c >> 8) & 255) / 255;
  out[o + 2] = (c & 255) / 255;
}

/** Eigenschaften eines Feldes für den Shader (Farbe, Materialgewichte). */
function tileProps(map: GameMap, i: number, out: Float32Array, o: number, urban: Urban | null): void {
  const t = map.terrain[i];
  const f = map.feature[i];
  const rl = map.relief[i];
  const water = isWater(t);
  rgb(f === Feature.Floodplain ? 0x6b8436 : SAT_TERRAIN[t], out, o);
  // A: Laubwald, Dschungel, Fels (Gebirge), Hügel
  out[o + 3] = f === Feature.Forest ? (t === Terrain.Tundra ? 0.85 : 1) : 0;
  out[o + 4] = f === Feature.Jungle ? 1 : 0;
  out[o + 5] = !water && rl === Relief.Mountain ? 1 : 0;
  out[o + 6] = !water && rl === Relief.Hill ? 1 : 0;
  // B: Wasser, Kälte (Schnee/Eis/Tundra), Sand, Acker
  out[o + 7] = water ? 1 : 0;
  out[o + 8] = f === Feature.Ice || t === Terrain.Snow ? 1 : t === Terrain.Tundra ? 0.45 : 0;
  out[o + 9] = t === Terrain.Desert ? 1 : 0;
  out[o + 10] = map.improvement[i] === Improvement.Farm ? 1 : 0;
  out[o + 11] = urban ? urban.density[i] : 0;
}

/**
 * Siedlungsdichte je Feld aus den bekannten Städten. Der Shader macht daraus Altstadt (> 0,8), Stadt, Vorort
 * und vereinzelte Häuser; über die Ecken verläuft die Dichte weich nach außen. Mit der Größe wächst die Stadt:
 * Dörfer bedecken nur die Feldmitte, ab Größe 3 wuchert sie in die Nachbarfelder, ab 9 in den zweiten Ring.
 */
export function urbanDensity(size: number, ring: number): number {
  if (ring === 0) return Math.min(1, 0.5 + size * 0.06);
  if (ring === 1) return Math.max(0, Math.min(0.75, (size - 2) * 0.08));
  return Math.max(0, Math.min(0.5, (size - 8) * 0.07));
}

/** Siedlungsdichte und Zeitalter je Feld (das Zeitalter der Stadt, die dort am dichtesten baut). */
export interface Urban {
  density: Float32Array;
  era: Float32Array;
}

export function urbanWeights(map: GameMap, cities: readonly { tile: number; size: number; era: number }[]): Urban {
  const density = new Float32Array(map.width * map.height);
  const era = new Float32Array(map.width * map.height);
  for (const c of cities) {
    for (const t of tilesAround(map, c.tile, 2)) {
      if (isWater(map.terrain[t])) continue;
      const w = urbanDensity(c.size, tileDistance(map, c.tile, t));
      if (w > density[t]) {
        density[t] = w;
        era[t] = c.era;
      }
    }
  }
  return { density, era };
}

const VERT = `#version 300 es
in vec2 aPosition;
in vec2 aGround;
in vec3 aColor;
in vec4 aMatA;
in vec4 aMatB;
in vec3 aInfo;
in vec4 aExtra;
in vec2 aLocal;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
out vec2 vGround;
out vec3 vColor;
out vec4 vMatA;
out vec4 vMatB;
out vec3 vInfo;
out vec4 vExtra;
out vec2 vLocal;
void main() {
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  vGround = aGround;
  vColor = aColor;
  vMatA = aMatA;
  vMatB = aMatB;
  vInfo = aInfo;
  vExtra = aExtra;
  vLocal = aLocal;
}
`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vGround;
in vec3 vColor;
in vec4 vMatA;   // Laubwald, Dschungel, Fels, Hügel
in vec4 vMatB;   // Wasser, Kälte, Sand, Acker
in vec3 vInfo;   // eigenes Feld Wasser, Wandschattierung (0 = Oberseite), Nebel
in vec4 vExtra;  // Verbesserung (eigenes Feld), Siedlung (verlaufend), Feld-Zufallswert, Zeitalter der Siedlung
in vec2 vLocal;  // Lage im Feld (Mitte 0, Ecken Länge 1)
uniform float uWorldWidth;
out vec4 finalColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2v(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int k = 0; k < 5; k++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}
float ridged(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int k = 0; k < 5; k++) {
    v += a * (1.0 - abs(noise(p) * 2.0 - 1.0));
    p = p * 2.1 + vec2(3.7, 11.3);
    a *= 0.5;
  }
  return v;
}
// Zellrauschen: x = Abstand zum nächsten Punkt, y = Zufallswert der Zelle, z = Abstand zur Zellgrenze
vec3 cells(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash2v(i + g);
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; id = hash(i + g + 7.0); }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec3(d1, id, d2 - d1);
}
mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Höhenfeld für die Schattierung (Pixel-Einheiten)
float height(vec2 p) {
  float h = fbm(p * 0.09) * 1.2;
  if (vMatA.z > 0.01) h += vMatA.z * ridged(p * 0.045) * 26.0;
  if (vMatA.w > 0.01) h += vMatA.w * (smoothstep(0.3, 0.8, fbm(p * 0.028)) * 18.0 + fbm(p * 0.09) * 3.0);
  if (vMatB.z > 0.01) h += vMatB.z * (sin(p.x * 0.22 + p.y * 0.07 + fbm(p * 0.02) * 9.0) * 0.5 + 0.5) * 1.6;
  return h;
}

// Siedlung im Luftbild. d = Dichte (verlaufend, mit Rauschen):
//   < 0,3 Umland · bis 0,6 Vorort (einzelne Häuser mit Gärten) · darüber geschlossene Bebauung, ganz innen das Zentrum.
// Das Aussehen folgt dem Zeitalter des Besitzers (rules/eras.ts):
//   0 Antike · 1 Mittelalter · 2 Aufklärung · 3 Industrialisierung · 4 Moderne · 5 Robotikzeitalter.

// Antike: unregelmäßige Lehm- und Steinhäuser mit Flachdach und Innenhof, festgetretene Wege, Forum im Zentrum
vec3 ancientCity(vec3 col, vec2 p, float d) {
  vec3 v = cells(p * 0.2);
  float built = step(v.y, smoothstep(0.3, 0.6, d) * 1.05);
  float alley = 1.0 - smoothstep(0.04, 0.09, v.z);
  vec3 roof = v.y < 0.4 ? vec3(0.80, 0.72, 0.56) : v.y < 0.75 ? vec3(0.72, 0.62, 0.46) : vec3(0.86, 0.83, 0.76);
  roof *= 0.85 + 0.25 * hash(floor(p * 0.6));
  roof = mix(roof, roof * 0.55, (1.0 - smoothstep(0.08, 0.16, v.x)) * step(0.5, fract(v.y * 91.0)));
  vec3 ground = mix(col, vec3(0.66, 0.58, 0.44), 0.55);
  vec3 c = mix(ground, roof, built * (1.0 - alley));
  return mix(c, vec3(0.84, 0.82, 0.76) * (0.9 + 0.1 * hash(floor(p * 0.8))), smoothstep(0.93, 0.97, d));
}

// Mittelalter: dicht gedrängte Häuser mit roten und braunen Ziegeldächern, krumme Gassen, Marktplatz
vec3 medievalCity(vec3 col, vec2 p, float d) {
  vec3 v = cells(p * 0.17);
  float built = step(v.y, smoothstep(0.3, 0.6, d) * 1.05);
  float alley = 1.0 - smoothstep(0.025, 0.06, v.z);
  vec3 roof = mix(vec3(0.58, 0.33, 0.24), vec3(0.48, 0.38, 0.30), step(0.6, v.y)) * (0.78 + 0.35 * hash(floor(p * 0.45)));
  roof = mix(roof, roof * 0.5, (1.0 - smoothstep(0.0, 0.16, v.x)) * step(0.75, v.y));
  vec3 c = mix(col * vec3(0.95, 1.1, 0.88), roof, built);
  c = mix(c, vec3(0.55, 0.52, 0.47), alley * smoothstep(0.35, 0.5, d));
  return mix(c, vec3(0.62, 0.60, 0.56), smoothstep(0.93, 0.97, d));
}

// Ab der Aufklärung: geplante Raster-Städte; Material und Sonderbauten je Zeitalter
vec3 gridCity(vec3 col, vec2 p, float d, float era) {
  bool big = era > 3.5;
  vec2 q = rot(0.35) * p / (big ? 12.0 : 8.5) + vec2(fbm(p * 0.01), fbm(p * 0.01 + 7.0)) * (big ? 0.4 : 1.2);
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float hb = hash(cell + 3.1);
  vec2 lot = floor(f * 2.0);
  vec2 lf = fract(f * 2.0);
  float hl = hash(cell * 2.0 + lot + 11.0);
  float fill = smoothstep(0.5, 0.65, d);
  float lo = mix(0.13, 0.03, fill);
  float house = step(lo, lf.x) * step(lf.x, 1.0 - lo) * step(lo, lf.y) * step(lf.y, 1.0 - lo);
  float shadow = (lf.x > 1.0 - lo - 0.16 || lf.y > 1.0 - lo - 0.16) ? 0.68 : 1.0;
  float built = step(hl, smoothstep(0.28, 0.55, d) * 1.1);
  vec3 garden = col * vec3(0.95, 1.1, 0.88) * (0.9 + 0.2 * hash(cell + lot * 3.0));

  vec3 roof;
  vec3 streetCol;
  float sw = 0.1;
  if (era < 2.5) {        // Aufklärung: Schiefer und Ziegel, helle Kieswege
    roof = hl < 0.55 ? vec3(0.40, 0.43, 0.48) : hl < 0.85 ? vec3(0.56, 0.34, 0.26) : vec3(0.50, 0.47, 0.44);
    streetCol = vec3(0.62, 0.60, 0.55);
  } else if (era < 3.5) { // Industrialisierung: Backstein, Teerpappe, rußige Straßen
    roof = hl < 0.5 ? vec3(0.46, 0.28, 0.22) : hl < 0.85 ? vec3(0.36, 0.34, 0.33) : vec3(0.28, 0.27, 0.27);
    streetCol = vec3(0.42, 0.40, 0.38);
  } else if (era < 4.5) { // Moderne: Beton und Kies, breite Asphaltstraßen
    roof = hl < 0.4 ? vec3(0.72, 0.72, 0.70) : hl < 0.75 ? vec3(0.55, 0.56, 0.58) : vec3(0.80, 0.78, 0.73);
    streetCol = vec3(0.30, 0.30, 0.31);
    sw = 0.14;
  } else {                // Robotikzeitalter: weiße Dächer, Solarfelder, Dachgärten, helle Wege
    roof = hl < 0.4 ? vec3(0.88, 0.90, 0.90) : hl < 0.7 ? vec3(0.13, 0.19, 0.33) : vec3(0.30, 0.50, 0.26);
    streetCol = vec3(0.74, 0.76, 0.77);
    sw = 0.12;
  }
  roof *= (0.88 + 0.24 * hash(cell * 1.7 + lot)) * shadow;
  if (era > 4.5 && hl >= 0.4 && hl < 0.7) roof *= 0.8 + 0.3 * step(0.12, fract(lf.x * 8.0)) * step(0.12, fract(lf.y * 5.0));
  vec3 c = mix(garden, roof, built * house);

  // Sonderbauten in dicht bebauten Blocks
  if (fill > 0.5) {
    if (era < 2.5) {
      // Blockrand mit begrüntem Innenhof
      float court = step(0.3, f.x) * step(f.x, 0.7) * step(0.3, f.y) * step(f.y, 0.7);
      c = mix(c, col * vec3(0.8, 0.98, 0.75), court * step(0.4, hb));
    } else if (era < 3.5) {
      // Fabrikhalle mit Sheddach
      if (hb > 0.72) {
        c = mix(vec3(0.36, 0.35, 0.34), vec3(0.54, 0.53, 0.51), step(0.5, fract(f.y * 7.0)));
        if (f.x > 0.86 || f.y > 0.9) c *= 0.6;
      }
    } else if (era < 4.5) {
      vec2 b = f - 0.5;
      if (hb > 0.72) {
        // Hochhaus mit langem Schatten
        float tower = step(abs(b.x), 0.2) * step(abs(b.y), 0.2);
        float sh = step(abs(b.x - 0.2), 0.2) * step(abs(b.y - 0.24), 0.2) * (1.0 - tower);
        c = mix(c, c * 0.45, sh);
        c = mix(c, vec3(0.60, 0.65, 0.72) * (0.9 + 0.15 * step(0.5, fract(b.x * 10.0))), tower);
      } else if (hb < 0.1) {
        vec3 tr = cells(p * 0.4);
        c = mix(col * vec3(0.85, 1.1, 0.8), vec3(0.15, 0.30, 0.12), 1.0 - smoothstep(0.2, 0.45, tr.x));
      }
    } else {
      float r = length(f - 0.5);
      if (hb > 0.75) {
        // Kuppelbau
        c = mix(c, vec3(0.93, 0.96, 0.98) * (1.12 - r * 1.1), 1.0 - smoothstep(0.32, 0.36, r));
      } else if (hb < 0.2) {
        vec3 tr = cells(p * 0.4);
        c = mix(col * vec3(0.85, 1.1, 0.8), vec3(0.18, 0.36, 0.15), 1.0 - smoothstep(0.2, 0.45, tr.x));
      }
    }
  }

  // Straßen; Industrie mit Gleisen, Robotikzeitalter mit Leitlinien
  float street = (f.x < sw || f.y < sw || (mod(cell.x, 4.0) == 0.0 && f.x < sw * 2.0)) ? 1.0 : 0.0;
  vec3 sc = streetCol;
  if (era > 2.5 && era < 3.5 && mod(cell.y, 5.0) == 0.0 && f.y < sw) sc = vec3(0.22, 0.20, 0.19) * (0.8 + 0.4 * step(0.5, fract(q.x * 6.0)));
  if (era > 4.5 && abs(f.x - sw * 0.5) < 0.012) sc = vec3(0.35, 0.82, 0.88);
  c = mix(c, sc, street * smoothstep(0.4, 0.55, d));
  if (era > 2.5 && era < 3.5) c *= 0.92;
  return c;
}

vec3 urbanArea(vec3 col, vec2 p, float u, float mid, float era) {
  float d = u + (mid - 0.5) * 0.4;
  if (d < 0.28) return col;
  vec3 c = era < 0.5 ? ancientCity(col, p, d) : era < 1.5 ? medievalCity(col, p, d) : gridCity(col, p, d, era);
  return mix(col, c, smoothstep(0.28, 0.36, d));
}

vec3 improvement(vec3 col, vec2 p, vec2 L, float id, float th, float mid, float fine) {
  float rad = length(L);
  vec2 rl = rot(th * 6.283) * L;
  if (id < 1.5) return col;
  if (id < 2.5) {
    // Mine: Tagebau-Grube mit Terrassen, Abraumhalden ringsum
    float rr = rad / 0.5;
    float m = 1.0 - smoothstep(0.85, 1.0, rr + (noise(p * 0.2) - 0.5) * 0.25);
    float terr = fract(rr * 4.0 + noise(p * 0.3) * 0.4);
    vec3 pit = mix(vec3(0.42, 0.37, 0.30), vec3(0.64, 0.58, 0.47), smoothstep(0.0, 0.25, terr));
    pit *= 0.65 + 0.35 * rr;
    float lit = dot(normalize(L + 1e-4), normalize(vec2(0.6, 0.7)));
    pit *= 1.0 + 0.18 * lit * (1.0 - rr);
    col = mix(col, pit, m);
    vec3 heap = cells(p * 0.35);
    float hm = (1.0 - smoothstep(0.15, 0.35, heap.x)) * step(0.6, heap.y) * smoothstep(0.5, 0.6, rad) * (1.0 - smoothstep(0.8, 0.9, rad));
    return mix(col, vec3(0.55, 0.52, 0.47) * (0.8 + 0.4 * (1.0 - heap.x)), hm);
  }
  if (id < 3.5) {
    // Weide: helleres Gras, Zäune, Tiere
    float m = 1.0 - smoothstep(0.62, 0.8, rad + (mid - 0.5) * 0.2);
    vec3 grass = col * vec3(1.12, 1.15, 0.92);
    vec2 g = rl * 3.2;
    vec2 fg = abs(fract(g) - 0.5);
    float fence = step(0.47, max(fg.x, fg.y));
    grass = mix(grass, vec3(0.36, 0.30, 0.22), fence * 0.8);
    vec3 an = cells(p * 0.55);
    float animal = (1.0 - smoothstep(0.08, 0.14, an.x)) * step(0.9, an.y);
    grass = mix(grass, vec3(0.92, 0.90, 0.85), animal);
    return mix(col, grass, m);
  }
  if (id < 4.5) {
    // Jagdlager: Lichtung mit Zelten
    float m = 1.0 - smoothstep(0.22, 0.34, rad + (fine - 0.5) * 0.08);
    vec3 ground = vec3(0.42, 0.40, 0.26) * (0.85 + 0.3 * fine);
    vec2 t1 = L - rot(th * 6.283) * vec2(0.09, 0.03);
    vec2 t2 = L + rot(th * 6.283) * vec2(0.08, 0.05);
    float tent = max(1.0 - smoothstep(0.03, 0.045, length(t1)), 1.0 - smoothstep(0.03, 0.045, length(t2)));
    ground = mix(ground, vec3(0.80, 0.74, 0.60), tent);
    return mix(col, ground, m);
  }
  if (id < 5.5) {
    // Plantage: Baumreihen
    float m = 1.0 - smoothstep(0.6, 0.78, rad + (mid - 0.5) * 0.2);
    vec2 g = rl * 7.5;
    vec2 fg = fract(g) - 0.5;
    float tree = 1.0 - smoothstep(0.22, 0.3, length(fg));
    float shadow = 1.0 - smoothstep(0.22, 0.32, length(fg - vec2(0.08, 0.1)));
    vec3 soil = vec3(0.45, 0.42, 0.27);
    vec3 c = mix(soil, soil * 0.6, shadow * (1.0 - tree));
    c = mix(c, vec3(0.16, 0.33, 0.12) * (0.85 + 0.3 * hash(floor(g))), tree);
    return mix(col, c, m);
  }
  if (id < 6.5) {
    // Sägewerk: Kahlschlag in Streifen, Holzstapel in der Mitte
    float m = 1.0 - smoothstep(0.6, 0.75, rad);
    float band = step(0.5, fract(rl.x * 2.8 + noise(p * 0.08) * 0.3));
    vec3 cut = vec3(0.44, 0.40, 0.26) * (0.85 + 0.3 * fine);
    col = mix(col, cut, m * band);
    float pile = (1.0 - smoothstep(0.08, 0.1, abs(rl.x))) * (1.0 - smoothstep(0.12, 0.14, abs(rl.y)));
    return mix(col, vec3(0.55, 0.38, 0.22) * (0.8 + 0.4 * step(0.5, fract(rl.y * 30.0))), pile);
  }
  // Steinbruch: helle Blöcke mit Schattenkanten
  float m = 1.0 - smoothstep(0.42, 0.55, rad + (noise(p * 0.2) - 0.5) * 0.2);
  vec2 g = rl * vec2(6.0, 4.0);
  vec2 fg = fract(g);
  vec3 stone = vec3(0.72, 0.70, 0.64) * (0.8 + 0.3 * hash(floor(g)));
  if (fg.x > 0.85 || fg.y > 0.85) stone *= 0.6;
  return mix(col, stone, m);
}

// Oberseite an einer Bodenstelle (alle Muster, Schattierung, Wasser)
vec3 surface(vec2 p) {
  float large = fbm(p * 0.012);
  float mid = fbm(p * 0.05);
  float fine = noise(p * 0.7);
  vec3 col = vColor * (0.82 + 0.28 * large + 0.12 * (mid - 0.5)) * (0.94 + 0.12 * fine);
  col = mix(col, col * vec3(0.86, 0.92, 0.78), smoothstep(0.55, 0.75, mid) * 0.5);

  float sand = vMatB.z;
  if (sand > 0.01) {
    float dune = sin(p.x * 0.22 + p.y * 0.07 + fbm(p * 0.02) * 9.0) * 0.5 + 0.5;
    col = mix(col, col * (0.9 + 0.18 * dune), sand);
  }

  // Hügel: trockene Kuppen, grünere Senken
  float hill = vMatA.w;
  if (hill > 0.01) {
    float hh = smoothstep(0.3, 0.8, fbm(p * 0.028));
    col = mix(col, col * mix(vec3(0.92, 1.02, 0.9), vec3(1.1, 1.04, 0.9), hh), hill);
  }

  float farm = vMatB.w;
  if (farm > 0.01) {
    vec2 q = p * 0.09 + vec2(fbm(p * 0.03) * 1.5);
    vec3 c = cells(q);
    vec3 crop = c.y < 0.3 ? vec3(0.62, 0.58, 0.30) : c.y < 0.55 ? vec3(0.38, 0.50, 0.20) : c.y < 0.8 ? vec3(0.50, 0.44, 0.28) : vec3(0.30, 0.42, 0.18);
    crop *= 0.9 + 0.2 * noise(p * vec2(1.4, 0.2) + c.y * 40.0);
    crop = mix(crop * 0.6, crop, smoothstep(0.02, 0.08, c.z));
    float m = smoothstep(0.35, 0.6, farm + (mid - 0.5) * 0.5);
    col = mix(col, crop, m);
  }

  float cold = vMatB.y;
  if (cold > 0.01) {
    float snow = smoothstep(0.35, 0.65, cold + (mid - 0.5) * 0.6);
    col = mix(col, vec3(0.90, 0.93, 0.96) * (0.92 + 0.08 * fine), snow);
  }

  float forest = vMatA.x;
  float jungle = vMatA.y;
  float trees = max(forest, jungle);
  if (trees > 0.01) {
    float edge = smoothstep(0.38, 0.62, trees + (fbm(p * 0.06) - 0.5) * 0.7);
    vec3 cr = cells(p * (jungle > forest ? 0.42 : 0.5));
    float crown = 1.0 - smoothstep(0.0, 0.65, cr.x);
    vec3 dark = jungle > forest ? vec3(0.08, 0.20, 0.07) : vec3(0.09, 0.15, 0.07);
    vec3 lite = jungle > forest ? vec3(0.20, 0.40, 0.13) : vec3(0.21, 0.32, 0.13);
    if (cold > 0.3) { dark = vec3(0.08, 0.13, 0.10); lite = vec3(0.17, 0.25, 0.18); }
    vec3 canopy = mix(dark, lite * (0.85 + 0.3 * cr.y), crown);
    canopy *= 0.8 + 0.4 * fbm(p * 0.025 + 5.0);
    float clearing = smoothstep(0.68, 0.74, fbm(p * 0.04 + 13.0));
    col = mix(col, canopy, edge * (1.0 - clearing * 0.85));
  }

  float rock = vMatA.z;
  if (rock > 0.01) {
    float r = ridged(p * 0.045);
    vec3 stone = mix(vec3(0.33, 0.30, 0.27), vec3(0.55, 0.51, 0.46), r * 0.8 + fine * 0.2);
    float m = smoothstep(0.3, 0.6, rock + (mid - 0.5) * 0.5);
    col = mix(col, stone, m);
    float snowLine = mix(1.02, 0.78, cold);
    col = mix(col, vec3(0.93, 0.95, 0.97), smoothstep(snowLine, snowLine + 0.08, r) * m);
  }

  // Verbesserung und Siedlung liegen auf dem Gelände, vor der Schattierung
  if (vInfo.x < 0.5) {
    col = improvement(col, p, vLocal, floor(vExtra.x + 0.5), vExtra.z, mid, fine);
    if (vExtra.y > 0.01) col = urbanArea(col, p, vExtra.y, mid, floor(vExtra.w + 0.5));
  }

  // Schattierung aus dem Höhenfeld, Licht von links oben
  float e = 1.5;
  float h0 = height(p);
  vec3 n = normalize(vec3(h0 - height(p + vec2(e, 0.0)), h0 - height(p + vec2(0.0, e)), e * 1.2));
  float light = clamp(dot(n, normalize(vec3(-0.6, -0.7, 0.75))), 0.0, 1.0);
  col *= 0.55 + 0.6 * light;

  float water = vMatB.x;
  if (vInfo.x > 0.5) {
    float shore = 1.0 - water;
    vec3 deep = vColor * (0.85 + 0.25 * large);
    vec3 shallow = vec3(0.16, 0.42, 0.45);
    float sh = smoothstep(0.05, 0.4, shore + (mid - 0.5) * 0.35);
    vec3 w = mix(deep, shallow, sh);
    float ripple = noise(p * vec2(0.25, 0.9) + vec2(mid * 4.0));
    w *= 0.95 + 0.1 * ripple;
    float foam = smoothstep(0.30, 0.36, shore + (fine - 0.5) * 0.08) * (1.0 - smoothstep(0.36, 0.44, shore));
    w = mix(w, vec3(0.75, 0.82, 0.84), foam * 0.45);
    if (cold > 0.6) w = mix(w, vec3(0.86, 0.91, 0.95) * (0.9 + 0.1 * fine), smoothstep(0.6, 0.8, cold + (mid - 0.5) * 0.4));
    col = w;
  } else if (water > 0.01) {
    float beach = smoothstep(0.22, 0.4, water + (mid - 0.5) * 0.25);
    col = mix(col, vec3(0.74, 0.68, 0.52) * (0.9 + 0.15 * fine), beach * (1.0 - trees * 0.7) * (1.0 - cold) * (1.0 - vExtra.y));
  }
  return col;
}

void main() {
  vec2 p = vGround;
  float fog = vInfo.z;

  // Seitenwand: Erde mit Schichten, abgedunkelt
  if (vInfo.y > 0.0) {
    float strata = noise(vec2(p.x * 0.15, p.y * 0.9)) * 0.25 + noise(p * 0.6) * 0.1;
    vec3 c = vColor * (0.8 + strata) * vInfo.y;
    if (fog > 0.5) c = mix(c, vec3(0.337, 0.376, 0.431), 0.35) * 0.62;
    finalColor = vec4(c, 1.0);
    return;
  }

  // Umrundung: Muster periodisch machen – kurz vor der Naht in die Fortsetzung vom Kartenanfang überblenden
  vec3 col;
  float W = uWorldWidth;
  if (W > 0.0) {
    p.x = mod(p.x, W);
    col = surface(p);
    if (p.x > W - ${SEAM}.0) col = mix(col, surface(p - vec2(W, 0.0)), smoothstep(W - ${SEAM}.0, W, p.x));
  } else {
    col = surface(p);
  }

  if (fog > 0.5) col = mix(col, vec3(0.337, 0.376, 0.431), 0.35) * 0.62;
  finalColor = vec4(col, 1.0);
}
`;

let shared: Shader | null = null;
const uniforms = new UniformGroup({ uWorldWidth: { value: 0, type: 'f32' } });

function shader(): Shader {
  shared ??= Shader.from({ gl: { vertex: VERT, fragment: FRAG, name: 'satellite-terrain' }, resources: { satUniforms: uniforms } });
  return shared;
}

/** Weltbreite für die Naht beim Umrunden (0 = Karte ohne Umrundung). */
export function setSurfaceWorldWidth(width: number): void {
  uniforms.uniforms.uWorldWidth = width;
  uniforms.update();
}

/** Leere Geometrie (ein entartetes Dreieck) für Zeilen ohne bekannte Felder. */
function emptyGeometry(): Geometry {
  return makeGeometry(new Float32Array(6), new Float32Array(6), new Float32Array(9), new Float32Array(12), new Float32Array(12),
    new Float32Array(9), new Float32Array(12), new Float32Array(6), new Uint32Array([0, 1, 2]));
}

function makeGeometry(
  pos: Float32Array, ground: Float32Array, color: Float32Array, a: Float32Array, b: Float32Array, info: Float32Array,
  extra: Float32Array, local: Float32Array, idx: Uint32Array,
): Geometry {
  return new Geometry({
    attributes: {
      aPosition: { buffer: pos, format: 'float32x2' },
      aGround: { buffer: ground, format: 'float32x2' },
      aColor: { buffer: color, format: 'float32x3' },
      aMatA: { buffer: a, format: 'float32x4' },
      aMatB: { buffer: b, format: 'float32x4' },
      aInfo: { buffer: info, format: 'float32x3' },
      aExtra: { buffer: extra, format: 'float32x4' },
      aLocal: { buffer: local, format: 'float32x2' },
    },
    indexBuffer: idx,
  });
}

/** Geometrie der Feldoberflächen (und Seitenwände) einer Kartenzeile. state: 0 unbekannt, 1 erkundet, 2 sichtbar. */
export function buildSurfaceRow(map: GameMap, r: number, fogState: (i: number) => number, urban: Urban | null): Geometry {
  const visible: number[] = [];
  for (let c = 0; c < map.width; c++) if (fogState(r * map.width + c) > 0) visible.push(c);
  if (!visible.length) return emptyGeometry();

  const VERTS = 7 + 8; // Fächer + zwei Wände
  const n = visible.length * VERTS;
  const pos = new Float32Array(n * 2);
  const ground = new Float32Array(n * 2);
  const color = new Float32Array(n * 3);
  const a = new Float32Array(n * 4);
  const b = new Float32Array(n * 4);
  const info = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const local = new Float32Array(n * 2);
  const idx: number[] = [];
  const own = new Float32Array(PROPS);
  const tmp = new Float32Array(PROPS);
  const corner = new Float32Array(PROPS);
  let v = 0;

  // Verbesserung und Zufallswert des aktuellen Feldes, Lage im Feld (für put)
  let imp = 0;
  let th = 0;
  let era = 0;
  let lx = 0;
  let ly = 0;
  const put = (x: number, y: number, gx: number, gy: number, p: Float32Array, water: number, wall: number, fog: number): number => {
    extra[v * 4] = imp;
    extra[v * 4 + 1] = p[11];
    extra[v * 4 + 2] = th;
    extra[v * 4 + 3] = era;
    local[v * 2] = lx;
    local[v * 2 + 1] = ly;
    pos[v * 2] = x;
    pos[v * 2 + 1] = y;
    ground[v * 2] = gx;
    ground[v * 2 + 1] = gy;
    color.set(p.subarray(0, 3), v * 3);
    a.set(p.subarray(3, 7), v * 4);
    b.set(p.subarray(7, 11), v * 4);
    info[v * 3] = water;
    info[v * 3 + 1] = wall;
    info[v * 3 + 2] = fog;
    return v++;
  };

  for (const c of visible) {
    const i = r * map.width + c;
    const fog = fogState(i) === 1 ? 1 : 0;
    const lift = liftOf(map, i);
    const cx = centerX(c, r);
    const gy0 = centerY(r) / TILT;
    const cy = centerY(r) - lift;
    const water = isWater(map.terrain[i]) ? 1 : 0;
    tileProps(map, i, own, 0, urban);
    imp = map.improvement[i];
    th = hash2(c, r, map.seed ^ 0x3c1);
    era = urban ? urban.era[i] : 0;
    lx = 0;
    ly = 0;

    // Wände zuerst (liegen unter der Oberseite)
    if (lift > 0) {
      const earth = new Float32Array(PROPS);
      rgb(SAT_EARTH, earth, 0);
      for (let k = 0; k < 3; k++) earth[k] = earth[k] * 0.55 + own[k] * 0.45;
      for (const [k0, k1, shade] of [[0, 1, 0.6], [1, 2, 0.8]] as const) {
        const ax = cx + CORNER_X[k0];
        const ay = cy + CORNER_Y[k0];
        const bx = cx + CORNER_X[k1];
        const by = cy + CORNER_Y[k1];
        const w0 = put(ax, ay, ax, ay, earth, 0, shade, fog);
        const w1 = put(bx, by, bx, by, earth, 0, shade, fog);
        const w2 = put(bx, by + lift, bx, by + lift, earth, 0, shade, fog);
        const w3 = put(ax, ay + lift, ax, ay + lift, earth, 0, shade, fog);
        idx.push(w0, w1, w2, w0, w2, w3);
      }
    }

    // Oberseite: Mitte = eigenes Feld, Ecken = Mittel der drei angrenzenden Felder
    const center = put(cx, cy, cx, gy0, own, water, 0, fog);
    const ring: number[] = [];
    for (let k = 0; k < 6; k++) {
      corner.set(own);
      let count = 1;
      for (const d of [5 - k, (6 - k) % 6]) {
        const nb = neighborOf(map, i, d);
        if (nb < 0 || fogState(nb) === 0) continue;
        tileProps(map, nb, tmp, 0, urban);
        for (let q = 0; q < PROPS; q++) corner[q] += tmp[q];
        count++;
      }
      for (let q = 0; q < PROPS; q++) corner[q] /= count;
      // Leichte Zufallsabweichung der Farbe je Ecke – bricht die Wiederholung auf.
      const jitter = 0.96 + hash2(c * 6 + k, r, map.seed ^ 0x5a7) * 0.08;
      for (let q = 0; q < 3; q++) corner[q] *= jitter;
      lx = CORNER_X[k] / HEX;
      ly = CORNER_Y[k] / TILT / HEX;
      ring.push(put(cx + CORNER_X[k], cy + CORNER_Y[k], cx + CORNER_X[k], gy0 + CORNER_Y[k] / TILT, corner, water, 0, fog));
    }
    for (let k = 0; k < 6; k++) idx.push(center, ring[k], ring[(k + 1) % 6]);
  }
  return makeGeometry(pos.slice(0, v * 2), ground.slice(0, v * 2), color.slice(0, v * 3), a.slice(0, v * 4),
    b.slice(0, v * 4), info.slice(0, v * 3), extra.slice(0, v * 4), local.slice(0, v * 2), new Uint32Array(idx));
}

export function createSurfaceMesh(): Mesh<Geometry, Shader> {
  return new Mesh({ geometry: emptyGeometry(), shader: shader() });
}
