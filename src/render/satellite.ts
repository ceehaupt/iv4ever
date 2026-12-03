import { Geometry, Mesh, Shader, UniformGroup } from 'pixi.js';
import { neighborOf, tileDistance, tilesAround } from '../sim/hex';
import type { GameMap } from '../sim/map';
import { hash2 } from '../sim/rng';
import { Improvement } from '../sim/rules/improvements';
import { Feature, isWater, Relief, Terrain } from '../sim/rules/terrain';
import type { HeightField } from './heightfield';
import { CORNER_X, CORNER_Y, centerX, centerY, HEX, TILT } from './projection';

/**
 * Detailed "satellite" view: the tile surfaces are drawn by a shader of our own.
 * One fan of 6 triangles per tile; the corners carry the average of the three adjacent tiles,
 * so colors and materials (forest, rock, water …) blend smoothly across tile borders.
 * From that the fragment shader uses noise to create forests (low/medium: canopy pattern; high: single upright trees,
 * broadleaf below, conifers higher up, thinning out towards the tree line), coasts, rock relief with
 * shading, dunes and fields. Everything procedural – no texture files.
 * Noise runs in ground coordinates (tilt removed) so nothing looks squashed.
 */

/** Satellite base colors per terrain ID (more muted than the simple view). */
const SAT_TERRAIN: readonly number[] = [
  0x14304d, // ocean
  0x1f5a72, // coast
  0x56702f, // grassland
  0x87814a, // plains
  0xc9ab78, // desert
  0x7b7b66, // tundra
  0xe6ebee, // snow
  0x26586c, // lake
];

/** Floats per tile: color (3), material A (4), material B (4), settlement (1). */
const PROPS = 12;
/** Width of the cross-fade at the wrap seam (ground pixels). */
const SEAM = 96;

function rgb(c: number, out: Float32Array, o: number): void {
  out[o] = ((c >> 16) & 255) / 255;
  out[o + 1] = ((c >> 8) & 255) / 255;
  out[o + 2] = (c & 255) / 255;
}

/** Properties of a tile for the shader (color, material weights). */
function tileProps(map: GameMap, i: number, out: Float32Array, o: number, urban: Urban | null): void {
  const t = map.terrain[i];
  const f = map.feature[i];
  const rl = map.relief[i];
  const water = isWater(t);
  rgb(f === Feature.Floodplain ? 0x6b8436 : SAT_TERRAIN[t], out, o);
  // A: broadleaf forest, jungle, rock (mountains), hills
  out[o + 3] = f === Feature.Forest ? (t === Terrain.Tundra ? 0.85 : 1) : 0;
  out[o + 4] = f === Feature.Jungle ? 1 : 0;
  out[o + 5] = !water && rl === Relief.Mountain ? 1 : 0;
  out[o + 6] = !water && rl === Relief.Hill ? 1 : 0;
  // B: water, cold (snow/ice/tundra), sand, fields
  out[o + 7] = water ? 1 : 0;
  out[o + 8] = f === Feature.Ice || t === Terrain.Snow ? 1 : t === Terrain.Tundra ? 0.45 : 0;
  out[o + 9] = t === Terrain.Desert ? 1 : 0;
  out[o + 10] = map.improvement[i] === Improvement.Farm ? 1 : 0;
  out[o + 11] = urban ? urban.density[i] : 0;
}

/**
 * Settlement density per tile from the known cities. The shader turns it into old town (> 0.8), town, suburb
 * and scattered houses; across the corners the density fades outwards. The city grows with its size:
 * villages cover only the tile center, from size 3 it sprawls into neighboring tiles, from 9 into the second ring.
 */
export function urbanDensity(size: number, ring: number): number {
  if (ring === 0) return Math.min(1, 0.5 + size * 0.06);
  if (ring === 1) return Math.max(0, Math.min(0.75, (size - 2) * 0.08));
  return Math.max(0, Math.min(0.5, (size - 8) * 0.07));
}

/** Settlement density and era per tile (the era of the city building most densely there). */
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
in vec2 aShape;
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
out vec2 vShape;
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
  vShape = aShape;
}
`;

const fragment = (trees: boolean) => `#version 300 es
${trees ? '#define TREES' : ''}
precision highp float;
in vec2 vGround;
in vec3 vColor;
in vec4 vMatA;   // broadleaf forest, jungle, rock, hills
in vec4 vMatB;   // water, cold, sand, fields
in vec3 vInfo;   // own tile water, fog, terrain height (world pixels)
in vec4 vExtra;  // improvement (own tile), settlement (blended), tile random value, era of the settlement
in vec2 vLocal;  // position in the tile (center 0, corners length 1)
in vec2 vShape;  // light from the terrain shape (0–1), steepness (0 flat – 1 vertical)
uniform float uWorldWidth;
uniform float uQuality;  // 0 low · 1 medium · 2 high (render/quality.ts)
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
    if (k >= 3 && uQuality < 0.5) break; // low: 3 octaves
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
    if (k >= 3 && uQuality < 0.5) break;
    v += a * (1.0 - abs(noise(p) * 2.0 - 1.0));
    p = p * 2.1 + vec2(3.7, 11.3);
    a *= 0.5;
  }
  return v;
}
// Cell noise: x = distance to the nearest point, y = random value of the cell, z = distance to the cell border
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

#ifdef TREES
// --- Forest ------------------------------------------------------------------
// Single trees standing upright in the 2.5D view instead of a flat canopy pattern. Ground cells of TREE_CELL pixels,
// at most one tree per cell. A tree rises from its base point upwards on screen (in ground coordinates by
// height / TILT), so a pixel can belong to trees whose base lies up to three cells further down; the loop runs back
// to front and the front tree wins. Lowland: broadleaf, higher up conifers, below the tree line the forest thins out
// and the trees get smaller; on mountain flanks a sparse belt of conifers. Shadows on the ground only on high.

const float TREE_CELL = 5.0;
const float TILT = ${TILT.toFixed(4)};

// Tree cover at a point: x probability of a tree, y conifer share, z tree size.
// m = forest, jungle, rock (mountains), – ; e = cold, sand, height, steepness: the varyings, which are linear within a
// triangle. main() takes their gradient along the ground so every tree is decided at its own base point from the
// same plane – whole trees, no cut crowns and no flicker between neighboring pixels.
// n = edge noise (edgeNoise): like the coast, the forest edge is a line through the blended forest weight (0.5 lies on
// the tile border) shifted by noise – rounded and irregular instead of along the hexagon, with a narrow fringe where
// the trees get sparse (about a quarter tile).
vec3 treeField(vec4 m, vec4 e, float n) {
  float cold = e.x;
  float alt = e.z;
  float treeLine = mix(30.0, 16.0, cold);
  float cover = smoothstep(0.42, 0.58, max(m.x, m.y) + n);
  float belt = smoothstep(0.25, 0.75, m.z * 0.8 * (1.0 - e.y) * (1.0 - smoothstep(0.6, 0.9, cold)));
  float d = max(cover, belt);
  d *= 1.0 - smoothstep(treeLine - 10.0, treeLine, alt);
  d *= 1.0 - smoothstep(0.45, 0.7, e.w);
  d *= smoothstep(0.4, 1.6, alt); // none at the waterline (follows the smooth coast, not the water tile's hexagon)
  float conifer = max(smoothstep(7.0, 18.0, alt), smoothstep(0.25, 0.45, cold)) * (1.0 - m.y);
  float size = 1.0 - 0.45 * smoothstep(treeLine - 14.0, treeLine, alt);
  return vec3(d, conifer, size);
}

// Shift of the forest edge (typically ±0.15 of the forest weight ≈ ¼ tile, at most ±0.35), low frequency so the edge
// stays rounded.
float edgeNoise(vec2 q) {
  return ((noise(q * 0.04) + 0.5 * noise(q * 0.1 + 3.0)) / 1.5 - 0.5) * 0.7;
}

vec4 gTreeM, gTreeMx, gTreeMy;  // forest, jungle, rock at this pixel and their change per ground pixel in x / y
vec4 gTreeE, gTreeEx, gTreeEy;  // cold, sand, height, steepness – likewise
float gPixel;  // size of one screen pixel in world pixels (edge softening)
vec4 gToScreen;  // ground offset → upright world-screen offset (accounts for slopes: trees stand upright on screen)
float gScreenY;  // world-screen pixels per ground pixel in y (TILT on flat ground, more on slopes facing the viewer)

vec3 forestLayer(vec3 col, vec2 p, float cold) {
  // Nothing within reach of a tree: skip the loop
  float reach = 4.0 * TREE_CELL * 1.3;
  float dMax = max(max(gTreeM.x, gTreeM.y), gTreeM.z * 0.8)
    + (max(max(abs(gTreeMx.x), abs(gTreeMx.y)), abs(gTreeMx.z)) + max(max(abs(gTreeMy.x), abs(gTreeMy.y)), abs(gTreeMy.z))) * reach;
  if (dMax < 0.07) return col;
  vec3 here = treeField(gTreeM, gTreeE, edgeNoise(p));
  float jungle = vMatA.y;
  float S = TREE_CELL; // fixed grid: a per-pixel cell size would smear the trees
  vec2 ci = floor(p / S);
  bool high = uQuality > 1.5;
  vec3 L = normalize(vec3(-0.55, -0.6, 0.6));
  // Forest floor: dark under dense forest
  col = mix(col, vec3(0.10, 0.13, 0.07), smoothstep(0.2, 0.9, here.x) * 0.75);
  float shadow = 0.0;
  vec3 treeC = vec3(0.0); // trees composited back to front, premultiplied
  float treeA = 0.0;
  // Trees are painted back to front, each with an edge softened over one screen pixel (gPixel): when zoomed out
  // they merge into a canopy instead of flickering as sub-pixel stripes.
  for (int dy = -1; dy <= 3; dy++) {
    if (dy < 0 && !high) continue; // only shadows reach upwards from the row below
    for (int dx = -1; dx <= 1; dx++) {
      vec2 c = ci + vec2(float(dx), float(dy));
      vec2 base = (c + 0.1 + 0.8 * hash2v(c)) * S;
      vec2 off = base - p;
      vec4 m = gTreeM + gTreeMx * off.x + gTreeMy * off.y;
      // Edge noise only near the forest edge (it costs two noise lookups per tree)
      float cov = max(m.x, m.y);
      float n = abs(cov - 0.5) < 0.45 ? edgeNoise(base) : 0.0;
      vec3 f = treeField(m, gTreeE + gTreeEx * off.x + gTreeEy * off.y, n);
      float id = hash(c + 31.7);
      float clump = 0.78 + 0.4 * hash(floor(c / 4.0) + 71.3);
      if (id > f.x * clump) continue;
      float size = clamp(f.z, 0.45, 1.0) * (0.8 + 0.35 * fract(id * 13.7));
      bool con = fract(id * 7.31) < f.y;
      // Jungle: mostly palms (share by the jungle weight at the tree's base, so the edge to broadleaf forest blends)
      float jun = m.y / max(m.x + m.y, 0.001);
      bool palm = !con && fract(id * 2.71) < smoothstep(0.2, 0.8, jun) * 0.95;
      // Height capped where the slope faces away (the search reaches only three cells upwards)
      float H = min(S * size * (con ? 1.75 : 1.45 + 0.3 * jungle), 2.6 * S * gScreenY);
      vec2 dp = p - base;
      vec2 d = vec2(dot(gToScreen.xy, dp), dot(gToScreen.zw, dp)); // world-screen: y down, base at 0
      float h = fract(id * 5.31);
      if (high) {
        vec2 sd = (-off - vec2(0.45, 0.32) * H) / (vec2(0.5, 0.36) * H);
        shadow = max(shadow, 1.0 - smoothstep(0.7, 1.0, dot(sd, sd)));
      }
      if (palm) {
        // Palm: slim trunk curving to one side, ringed; on top a crown of drooping fronds
        // Crown top ≈ 1.17 · Ht above the base: stay within the three cells the search reaches upwards.
        float Ht = min(H * 1.1, 2.2 * S * gScreenY);
        float lean = (fract(id * 9.13) - 0.5) * 0.5;
        float t = -d.y / Ht;
        if (t > 0.0 && t < 0.84) {
          float tw = 0.045 * Ht * (1.15 - 0.45 * t);
          float tx = d.x - lean * Ht * t * t;
          float ta = clamp(2.0 * tw / gPixel, 0.0, 1.0) * clamp((tw - abs(tx)) / gPixel + 0.5, 0.0, 1.0);
          if (ta > 0.0) {
            vec3 bark = vec3(0.33, 0.25, 0.15) * (0.82 + 0.18 * step(0.5, fract(t * 15.0)));
            bark *= 0.8 + 0.35 * clamp(-tx / max(tw, 0.01), -1.0, 1.0) * 0.5;
            treeC = mix(treeC, bark, ta);
            treeA = mix(treeA, 1.0, ta);
          }
        }
        float R = 0.62 * Ht;
        vec2 e = (d - vec2(lean * Ht * 0.7, -0.84 * Ht)) / R;
        // Fronds hang down towards their tips (parabola) and spread mostly sideways (squashed vertically)
        vec2 q = vec2(e.x, (e.y - 0.55 * e.x * e.x) * 1.9);
        float r = length(q);
        if (r > 1.05) continue;
        float lobe = pow(abs(cos(3.5 * (atan(q.y, q.x) - id * 20.0))), 2.0);
        float reachR = 0.3 + 0.7 * lobe;
        float a = clamp((reachR - r) * R / gPixel + 0.5, 0.0, 1.0);
        if (a <= 0.0) continue;
        vec3 tc = mix(vec3(0.10, 0.30, 0.09), vec3(0.24, 0.47, 0.14), h);
        tc *= 0.62 + 0.55 * clamp(0.6 - q.y, 0.0, 1.0);   // lit from above, darker underneath
        tc *= 1.0 - 0.25 * smoothstep(0.92, 1.0, lobe);   // darker midrib
        tc *= 0.85 + 0.25 * (1.0 - r);                    // light centre, darker tips
        treeC = mix(treeC, tc, a);
        treeA = mix(treeA, 1.0, a);
      } else if (con) {
        float t = -d.y / H;
        if (t < 0.0 || t > 1.0) continue;
        float tier = fract((1.0 - t) * 3.0);
        float w = 0.36 * H * (1.0 - t) * (0.68 + 0.32 * tier);
        float a = clamp((w - abs(d.x)) / gPixel + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.06, t);
        if (a <= 0.0) continue;
        vec3 tc = mix(vec3(0.07, 0.17, 0.11), vec3(0.13, 0.25, 0.15), h);
        tc = mix(tc, tc * vec3(0.9, 1.0, 1.12), smoothstep(0.3, 0.7, cold));
        float lam = 0.55 - 0.35 * clamp(d.x / max(w, 0.01), -1.0, 1.0) + 0.25 * t;
        tc *= (0.55 + 0.7 * lam) * (1.0 - 0.22 * smoothstep(0.6, 1.0, tier));
        treeC = mix(treeC, tc, a);
        treeA = mix(treeA, 1.0, a);
      } else {
        // Trunk: covers at most its width of the pixel (no sub-pixel stripes)
        float tw = 0.07 * H;
        if (d.y < 0.0 && d.y > -0.4 * H) {
          float ta = clamp(2.0 * tw / gPixel, 0.0, 1.0) * clamp((tw - abs(d.x)) / gPixel + 0.5, 0.0, 1.0);
          treeC = mix(treeC, vec3(0.22, 0.16, 0.10), ta);
          treeA = mix(treeA, 1.0, ta);
        }
        float R = 0.42 * H;
        vec2 e = (d + vec2(0.0, 0.58 * H)) / R;
        float r2 = dot(e, e);
        if (r2 > 1.3) continue;
        float rim = 0.95 + 0.09 * sin(atan(e.y, e.x) * 5.0 + id * 40.0);
        float a = clamp((rim - sqrt(r2)) * R / gPixel + 0.5, 0.0, 1.0);
        if (a <= 0.0) continue;
        vec3 tc = jungle > 0.5
          ? mix(vec3(0.09, 0.28, 0.09), vec3(0.19, 0.42, 0.12), h)
          : mix(vec3(0.16, 0.29, 0.09), vec3(0.29, 0.38, 0.12), h);
        if (fract(id * 3.17) > 0.88 && jungle < 0.5) tc = vec3(0.34, 0.37, 0.13); // a few lighter crowns
        vec3 n = vec3(e, sqrt(max(0.0, 1.0 - r2)));
        tc *= 0.45 + 0.85 * max(dot(n, L), 0.0);
        if (uQuality > 0.5) tc *= 0.88 + 0.24 * hash(floor(p * 1.3) + id * 50.0); // leafy texture when zoomed in
        treeC = mix(treeC, tc, a);
        treeA = mix(treeA, 1.0, a);
      }
    }
  }
  // The shadows fall on the ground between the trees
  col *= 1.0 - 0.45 * shadow * smoothstep(0.05, 0.3, here.x);
  return col * (1.0 - treeA) + treeC;
}

#endif
#ifndef TREES
// Low and medium: the forest as a flat canopy pattern (cheap) – single trees cost about 2–4 ms per frame more
// (measured on high, see forestLayer).
vec3 forestCanopy(vec3 col, vec2 p, float cold) {
  float forest = vMatA.x;
  float jungle = vMatA.y;
  float trees = max(forest, jungle);
  if (trees <= 0.01) return col;
  float edge = smoothstep(0.38, 0.62, trees + (fbm(p * 0.06) - 0.5) * 0.7);
  vec3 cr = cells(p * (jungle > forest ? 0.42 : 0.5));
  float crown = 1.0 - smoothstep(0.0, 0.65, cr.x);
  vec3 dark = jungle > forest ? vec3(0.08, 0.20, 0.07) : vec3(0.09, 0.15, 0.07);
  vec3 lite = jungle > forest ? vec3(0.20, 0.40, 0.13) : vec3(0.21, 0.32, 0.13);
  if (cold > 0.3) { dark = vec3(0.08, 0.13, 0.10); lite = vec3(0.17, 0.25, 0.18); }
  vec3 canopy = mix(dark, lite * (0.85 + 0.3 * cr.y), crown);
  canopy *= 0.8 + 0.4 * fbm(p * 0.025 + 5.0);
  float clearing = smoothstep(0.68, 0.74, fbm(p * 0.04 + 13.0));
  return mix(col, canopy, edge * (1.0 - clearing * 0.85));
}

#endif
// Fine relief for shading (pixel units); the large shape (mountains, hills) is in the geometry
float height(vec2 p) {
  float h = fbm(p * 0.09) * 1.2;
  if (vMatA.z > 0.01) h += vMatA.z * ridged(p * 0.09) * 5.0;
  if (vMatB.z > 0.01) h += vMatB.z * (sin(p.x * 0.22 + p.y * 0.07 + fbm(p * 0.02) * 9.0) * 0.5 + 0.5) * 1.6;
  return h;
}

// Settlement in the aerial image. d = density (blended, with noise):
//   < 0.3 countryside · up to 0.6 suburb (single houses with gardens) · above that dense buildings, the center innermost.
// The look follows the owner's era (rules/eras.ts):
//   0 Antiquity · 1 Middle Ages · 2 Enlightenment · 3 Industrial Age · 4 Modern Age · 5 Robotics Age.

// Antiquity: irregular clay and stone houses with flat roofs and courtyards, trodden paths, forum in the center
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

// Middle Ages: tightly packed houses with red and brown tiled roofs, crooked alleys, market square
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

// From the Enlightenment on: planned grid towns; material and special buildings per era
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
  if (era < 2.5) {        // Enlightenment: slate and brick, light gravel paths
    roof = hl < 0.55 ? vec3(0.40, 0.43, 0.48) : hl < 0.85 ? vec3(0.56, 0.34, 0.26) : vec3(0.50, 0.47, 0.44);
    streetCol = vec3(0.62, 0.60, 0.55);
  } else if (era < 3.5) { // Industrial Age: brick, tar paper, sooty streets
    roof = hl < 0.5 ? vec3(0.46, 0.28, 0.22) : hl < 0.85 ? vec3(0.36, 0.34, 0.33) : vec3(0.28, 0.27, 0.27);
    streetCol = vec3(0.42, 0.40, 0.38);
  } else if (era < 4.5) { // Modern Age: concrete and gravel, wide asphalt roads
    roof = hl < 0.4 ? vec3(0.72, 0.72, 0.70) : hl < 0.75 ? vec3(0.55, 0.56, 0.58) : vec3(0.80, 0.78, 0.73);
    streetCol = vec3(0.30, 0.30, 0.31);
    sw = 0.14;
  } else {                // Robotics Age: white roofs, solar fields, roof gardens, light paths
    roof = hl < 0.4 ? vec3(0.88, 0.90, 0.90) : hl < 0.7 ? vec3(0.13, 0.19, 0.33) : vec3(0.30, 0.50, 0.26);
    streetCol = vec3(0.74, 0.76, 0.77);
    sw = 0.12;
  }
  roof *= (0.88 + 0.24 * hash(cell * 1.7 + lot)) * shadow;
  if (era > 4.5 && hl >= 0.4 && hl < 0.7) roof *= 0.8 + 0.3 * step(0.12, fract(lf.x * 8.0)) * step(0.12, fract(lf.y * 5.0));
  vec3 c = mix(garden, roof, built * house);

  // Special buildings in densely built blocks
  if (fill > 0.5) {
    if (era < 2.5) {
      // Perimeter block with a green courtyard
      float court = step(0.3, f.x) * step(f.x, 0.7) * step(0.3, f.y) * step(f.y, 0.7);
      c = mix(c, col * vec3(0.8, 0.98, 0.75), court * step(0.4, hb));
    } else if (era < 3.5) {
      // Factory hall with a sawtooth roof
      if (hb > 0.72) {
        c = mix(vec3(0.36, 0.35, 0.34), vec3(0.54, 0.53, 0.51), step(0.5, fract(f.y * 7.0)));
        if (f.x > 0.86 || f.y > 0.9) c *= 0.6;
      }
    } else if (era < 4.5) {
      vec2 b = f - 0.5;
      if (hb > 0.72) {
        // High-rise with a long shadow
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
        // Domed building
        c = mix(c, vec3(0.93, 0.96, 0.98) * (1.12 - r * 1.1), 1.0 - smoothstep(0.32, 0.36, r));
      } else if (hb < 0.2) {
        vec3 tr = cells(p * 0.4);
        c = mix(col * vec3(0.85, 1.1, 0.8), vec3(0.18, 0.36, 0.15), 1.0 - smoothstep(0.2, 0.45, tr.x));
      }
    }
  }

  // Streets; industry with tracks, robotics age with guide lines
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
    // Mine: open pit with terraces, spoil heaps around it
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
    // Pasture: lighter grass, fences, animals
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
    // Hunting camp: clearing with tents
    float m = 1.0 - smoothstep(0.22, 0.34, rad + (fine - 0.5) * 0.08);
    vec3 ground = vec3(0.42, 0.40, 0.26) * (0.85 + 0.3 * fine);
    vec2 t1 = L - rot(th * 6.283) * vec2(0.09, 0.03);
    vec2 t2 = L + rot(th * 6.283) * vec2(0.08, 0.05);
    float tent = max(1.0 - smoothstep(0.03, 0.045, length(t1)), 1.0 - smoothstep(0.03, 0.045, length(t2)));
    ground = mix(ground, vec3(0.80, 0.74, 0.60), tent);
    return mix(col, ground, m);
  }
  if (id < 5.5) {
    // Plantation: rows of trees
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
    // Lumber mill: clear-cut in strips, log piles in the middle
    float m = 1.0 - smoothstep(0.6, 0.75, rad);
    float band = step(0.5, fract(rl.x * 2.8 + noise(p * 0.08) * 0.3));
    vec3 cut = vec3(0.44, 0.40, 0.26) * (0.85 + 0.3 * fine);
    col = mix(col, cut, m * band);
    float pile = (1.0 - smoothstep(0.08, 0.1, abs(rl.x))) * (1.0 - smoothstep(0.12, 0.14, abs(rl.y)));
    return mix(col, vec3(0.55, 0.38, 0.22) * (0.8 + 0.4 * step(0.5, fract(rl.y * 30.0))), pile);
  }
  // Quarry: light blocks with shadow edges
  float m = 1.0 - smoothstep(0.42, 0.55, rad + (noise(p * 0.2) - 0.5) * 0.2);
  vec2 g = rl * vec2(6.0, 4.0);
  vec2 fg = fract(g);
  vec3 stone = vec3(0.72, 0.70, 0.64) * (0.8 + 0.3 * hash(floor(g)));
  if (fg.x > 0.85 || fg.y > 0.85) stone *= 0.6;
  return mix(col, stone, m);
}

// Top side at a ground point (all patterns, shading, water)
vec3 surface(vec2 p) {
  float large = fbm(p * 0.012);
  float mid = fbm(p * 0.05);
  float fine = noise(p * 0.7);
  vec3 base = vInfo.x > 0.5 ? vec3(0.52, 0.48, 0.41) : vColor;
  vec3 col = base * (0.82 + 0.28 * large + 0.12 * (mid - 0.5)) * (0.94 + 0.12 * fine);
  col = mix(col, col * vec3(0.86, 0.92, 0.78), smoothstep(0.55, 0.75, mid) * 0.5);

  float sand = vMatB.z;
  if (sand > 0.01) {
    float dune = sin(p.x * 0.22 + p.y * 0.07 + fbm(p * 0.02) * 9.0) * 0.5 + 0.5;
    col = mix(col, col * (0.9 + 0.18 * dune), sand);
  }

  // Hills: dry knolls, greener hollows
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

#ifndef TREES
  // Low/medium: canopy pattern at the old place (rock on steep slopes covers it)
  col = forestCanopy(col, p, cold);
#endif

  // Rock: in the mountains and on all steep slopes; snow above the snow line (lower in cold regions)
  float rock = vMatA.z;
  float slope = vShape.y;
  float alt = vInfo.z;
  if (vInfo.x < 0.5) {
    float r = ridged(p * 0.09);
    vec3 stone = mix(vec3(0.33, 0.30, 0.27), vec3(0.56, 0.52, 0.47), r * 0.8 + fine * 0.2);
    float m = max(smoothstep(0.35, 0.65, rock + (mid - 0.5) * 0.5) * smoothstep(0.05, 0.25, slope + 0.1),
      smoothstep(0.45, 0.7, slope + (fine - 0.5) * 0.15));
    col = mix(col, stone, m);
    float snowLine = mix(40.0, 24.0, cold);
    float snow = smoothstep(snowLine, snowLine + 5.0, alt + (r - 0.5) * 8.0 + (mid - 0.5) * 6.0);
    col = mix(col, vec3(0.93, 0.95, 0.97) * (0.95 + 0.05 * fine), snow * (1.0 - smoothstep(0.75, 0.9, slope)));
  }

#ifdef TREES
  // High: single trees after rock and snow – they stand on the ground (and thin out on steep slopes, see treeField)
  col = forestLayer(col, p, cold);
#endif

  // Improvement and settlement lie on the terrain, before shading
  if (vInfo.x < 0.5) {
    col = improvement(col, p, vLocal, floor(vExtra.x + 0.5), vExtra.z, mid, fine);
    // No houses on steep slopes or in the mountains
    float buildable = (1.0 - smoothstep(0.3, 0.55, vShape.y)) * (1.0 - smoothstep(0.3, 0.7, vMatA.z));
    if (vExtra.y * buildable > 0.01) col = urbanArea(col, p, vExtra.y * buildable, mid, floor(vExtra.w + 0.5));
  }

  // Coast: water where the raw height (with some noise) is below 0 – the line runs smoothly through the tiles.
  float wl = alt + (mid - 0.5) * 1.2 + (fine - 0.5) * 0.3;
  float sea = 1.0 - smoothstep(-0.2, 0.2, wl);
  // Beach on flat shores; steep shores (hills, mountains) stay rock or cliff
  float beach = (1.0 - smoothstep(0.6, 1.8, wl)) * (1.0 - smoothstep(0.25, 0.45, slope)) * (1.0 - cold) * step(-0.5, wl);
  vec3 beachSand = mix(vec3(0.58, 0.53, 0.40), vec3(0.78, 0.72, 0.56), smoothstep(0.0, 0.8, wl)) * (0.92 + 0.12 * fine);
  col = mix(col, beachSand, beach);

  // Shading: light from the terrain shape plus fine relief, light from the top left
  // (low: only the terrain shape – the fine relief costs three noise evaluations per pixel)
  float detail = 0.0;
  if (uQuality > 0.5) {
    float e = 1.5;
    float h0 = height(p);
    vec3 n = normalize(vec3(h0 - height(p + vec2(e, 0.0)), h0 - height(p + vec2(0.0, e)), e * 1.2));
    detail = dot(n, normalize(vec3(-0.6, -0.7, 0.75))) - 0.63;
  }
  float light = clamp(vShape.x + detail, 0.0, 1.0);
  col *= 0.45 + 0.75 * light;
  // High: warm sunlight, cool blue shadows (like an aerial photo in the afternoon)
  if (uQuality > 1.5) col *= mix(vec3(0.86, 0.92, 1.08), vec3(1.05, 1.0, 0.92), smoothstep(0.2, 0.8, light));

  // Water: turquoise shallows at the shore, darker and deeper further out, surf at the line, ice in cold regions
  if (sea > 0.0) {
    float depth = max(0.0, -wl);
    vec3 shallow = vec3(0.16, 0.44, 0.47);
    vec3 deep = vec3(0.07, 0.18, 0.29) * (0.85 + 0.25 * large);
    vec3 w = mix(shallow, deep, smoothstep(0.4, 7.0, depth + (mid - 0.5) * 1.5));
    w *= 0.95 + 0.1 * noise(p * vec2(0.25, 0.9) + vec2(mid * 4.0));
    float foam = (1.0 - smoothstep(0.0, 0.6, depth)) * (0.4 + 0.6 * noise(p * 0.8));
    w = mix(w, vec3(0.78, 0.84, 0.86), foam * 0.5);
    if (uQuality > 1.5) {
      // High: small waves from the noise gradient, the sun glints on them (stronger on open water than at the shore)
      // (soft, broad waves – fine ones looked like scattered stars)
      vec2 wp = p * vec2(0.08, 0.22);
      float w0 = noise(wp) + 0.5 * noise(wp * 2.1 + 5.0);
      float wx = noise(wp + vec2(0.25, 0.0)) + 0.5 * noise((wp + vec2(0.25, 0.0)) * 2.1 + 5.0);
      float wy = noise(wp + vec2(0.0, 0.25)) + 0.5 * noise((wp + vec2(0.0, 0.25)) * 2.1 + 5.0);
      vec3 wn = normalize(vec3(w0 - wx, w0 - wy, 0.35));
      vec3 hv = normalize(normalize(vec3(-0.6, -0.7, 0.75)) + vec3(0.0, 0.45, 0.9));
      float glint = pow(max(dot(wn, hv), 0.0), 14.0) * smoothstep(0.3, 2.5, depth) * smoothstep(0.3, 0.7, large);
      w += vec3(1.0, 0.96, 0.86) * glint * 0.16;
      // Deep water slightly darker in its own large patterns (currents)
      w *= 0.94 + 0.12 * smoothstep(0.35, 0.7, fbm(p * 0.006 + 3.0));
    }
    if (cold > 0.6) w = mix(w, vec3(0.86, 0.91, 0.95) * (0.9 + 0.1 * fine), smoothstep(0.6, 0.8, cold + (mid - 0.5) * 0.4));
    col = mix(col, w, sea);
  }
  return col;
}

void main() {
  vec2 p = vGround;
  float fog = vInfo.y;

#ifdef TREES
  // Inputs of the tree field and their gradient along the ground (derivatives here, in uniform control flow)
  gTreeM = vMatA;
  gTreeE = vec4(vMatB.y, vMatB.z, vInfo.z, vShape.y);
  vec2 gx = dFdx(vGround);
  vec2 gy = dFdy(vGround);
  float det = gx.x * gy.y - gx.y * gy.x;
  gTreeMx = gTreeMy = gTreeEx = gTreeEy = vec4(0.0);
  // World-screen x equals ground x, so gx.x = world pixels per screen pixel (1 / zoom)
  float k = abs(gx.x);
  gPixel = max(k, 0.05);
  gToScreen = vec4(1.0, 0.0, 0.0, TILT);
  gScreenY = TILT;
  vec4 mx = dFdx(gTreeM);
  vec4 my = dFdy(gTreeM);
  vec4 ex = dFdx(gTreeE);
  vec4 ey = dFdy(gTreeE);
  if (abs(det) > 1e-9) {
    // Inverse of the Jacobian [gx gy]; dFdy runs upwards on screen, hence the sign of the second row
    gToScreen = vec4(gy.y, -gy.x, gx.y, -gx.x) * (k / det);
    gScreenY = gToScreen.w;
    gTreeMx = (mx * gy.y - my * gx.y) / det;
    gTreeMy = (my * gx.x - mx * gy.x) / det;
    gTreeEx = (ex * gy.y - ey * gx.y) / det;
    gTreeEy = (ey * gx.x - ex * gy.x) / det;
  }
#endif

  // Wrap: make patterns periodic – shortly before the seam cross-fade into the continuation from the map start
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

/**
 * Two variants of the shader: with single trees (high) and without (low/medium: canopy pattern). The tree code is
 * left out of the cheap variant entirely – even unused, it would occupy GPU registers and slow down weak computers.
 */
const shaders: (Shader | null)[] = [null, null];
const uniforms = new UniformGroup({ uWorldWidth: { value: 0, type: 'f32' }, uQuality: { value: 2, type: 'f32' } });
let withTrees = true;
/** Live surface meshes, so a quality change can swap their shader. */
const meshes = new Set<Mesh<Geometry, Shader>>();

/** Shader quality (see quality.ts): 0 low, 1 medium, 2 high. */
export function setSurfaceQuality(level: number): void {
  uniforms.uniforms.uQuality = level;
  uniforms.update();
  withTrees = level >= 2;
  const sh = shader();
  for (const m of meshes) {
    if (m.destroyed) meshes.delete(m);
    else m.shader = sh;
  }
}

function shader(): Shader {
  const v = withTrees ? 1 : 0;
  shaders[v] ??= Shader.from({
    gl: { vertex: VERT, fragment: fragment(withTrees), name: withTrees ? 'satellite-terrain-trees' : 'satellite-terrain' },
    resources: { satUniforms: uniforms },
  });
  return shaders[v];
}

/** World width for the seam when wrapping (0 = map without wrap). */
export function setSurfaceWorldWidth(width: number): void {
  uniforms.uniforms.uWorldWidth = width;
  uniforms.update();
}

/**
 * Run `fn` with a different shader quality and world width (offscreen previews), then restore the previous values.
 * `fn` must render synchronously: the game's meshes share these settings.
 */
export function withSurfaceSettings<T>(level: number, worldWidth: number, fn: () => T): T {
  const prevQuality = uniforms.uniforms.uQuality as number;
  const prevWidth = uniforms.uniforms.uWorldWidth as number;
  setSurfaceQuality(level);
  setSurfaceWorldWidth(worldWidth);
  try {
    return fn();
  } finally {
    setSurfaceQuality(prevQuality);
    setSurfaceWorldWidth(prevWidth);
  }
}

/** Empty geometry (one degenerate triangle) for rows without known tiles. */
function emptyGeometry(): Geometry {
  return makeGeometry(new Float32Array(6), new Float32Array(6), new Float32Array(9), new Float32Array(12), new Float32Array(12),
    new Float32Array(9), new Float32Array(12), new Float32Array(6), new Float32Array(6), new Uint32Array([0, 1, 2]));
}

function makeGeometry(
  pos: Float32Array, ground: Float32Array, color: Float32Array, a: Float32Array, b: Float32Array, info: Float32Array,
  extra: Float32Array, local: Float32Array, shape: Float32Array, idx: Uint32Array,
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
      aShape: { buffer: shape, format: 'float32x2' },
    },
    indexBuffer: idx,
  });
}

/**
 * Template of a tile: hexagon of 6 triangles (center, corner k, corner k+1), each subdivided N times.
 * Points with position (world pixels relative to the center, in the ground plane) and weights (center, corner k, corner k+1);
 * shared points of neighboring triangles are merged.
 */
const SUBDIV = 3;
interface TemplatePoint {
  x: number;
  y: number;
  k: number;
  a: number;
  b: number;
}
const TEMPLATE = (() => {
  const points: TemplatePoint[] = [];
  const index = new Map<string, number>();
  const tris: { i: number[]; y: number }[] = [];
  const pointAt = (k: number, i: number, j: number): number => {
    const a = i / SUBDIV;
    const b = j / SUBDIV;
    const k1 = (k + 1) % 6;
    const x = a * CORNER_X[k] + b * CORNER_X[k1];
    const y = a * CORNER_Y[k] + b * CORNER_Y[k1];
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    let id = index.get(key);
    if (id === undefined) {
      id = points.length;
      // On a spoke (b = 0) or at the center only center and corner k count – regardless of the triangle.
      points.push(b === 0 ? { x, y, k, a, b: 0 } : a === 0 ? { x, y, k: k1, a: b, b: 0 } : { x, y, k, a, b });
      index.set(key, id);
    }
    return id;
  };
  for (let k = 0; k < 6; k++) {
    for (let i = 0; i < SUBDIV; i++) {
      for (let j = 0; j < SUBDIV - i; j++) {
        const p0 = pointAt(k, i, j);
        const p1 = pointAt(k, i + 1, j);
        const p2 = pointAt(k, i, j + 1);
        tris.push({ i: [p0, p1, p2], y: 0 });
        if (j < SUBDIV - i - 1) tris.push({ i: [p1, pointAt(k, i + 1, j + 1), p2], y: 0 });
      }
    }
  }
  for (const t of tris) t.y = (points[t.i[0]].y + points[t.i[1]].y + points[t.i[2]].y) / 3;
  return { points, tris };
})();

/** Height, light and steepness per template point and tile – depend only on the map, hence cached. */
const sampleCache = new WeakMap<HeightField, { generation: number; tiles: Map<number, Float32Array> }>();

function tileSamples(field: HeightField, i: number, cx: number, cy0: number): Float32Array {
  let cache = sampleCache.get(field);
  // Heights changed (newly explored tiles, climate change) → resample everything.
  if (!cache || cache.generation !== field.generation) sampleCache.set(field, (cache = { generation: field.generation, tiles: new Map() }));
  const perField = cache.tiles;
  let s = perField.get(i);
  if (!s) {
    const n = TEMPLATE.points.length;
    s = new Float32Array(n * 3);
    for (let q = 0; q < n; q++) {
      const pt = TEMPLATE.points[q];
      const gx = cx + pt.x;
      const gy = (cy0 + pt.y) / TILT;
      // The raw height is stored (below 0 = seabed); the surface lies at max(raw height, 0).
      const h = field.raw(gx, gy);
      const { light, slope } = field.shape(gx, gy, Math.max(0, h));
      s[q * 3] = h;
      s[q * 3 + 1] = light;
      s[q * 3 + 2] = slope;
    }
    perField.set(i, s);
  }
  return s;
}

/**
 * Geometry of the tile surfaces of a map row as a continuous landscape (heights from the heightfield).
 * state: 0 unknown, 1 explored, 2 visible. Triangles are sorted back to front (painter's algorithm
 * within the row) so ridges hide their back side.
 */
export function buildSurfaceRow(
  map: GameMap, r: number, fogState: (i: number) => number, urban: Urban | null, field: HeightField,
): Geometry {
  const visible: number[] = [];
  for (let c = 0; c < map.width; c++) if (fogState(r * map.width + c) > 0) visible.push(c);
  if (!visible.length) return emptyGeometry();

  const np = TEMPLATE.points.length;
  const n = visible.length * np;
  const pos = new Float32Array(n * 2);
  const ground = new Float32Array(n * 2);
  const color = new Float32Array(n * 3);
  const a = new Float32Array(n * 4);
  const b = new Float32Array(n * 4);
  const info = new Float32Array(n * 3);
  const extra = new Float32Array(n * 4);
  const local = new Float32Array(n * 2);
  const shape = new Float32Array(n * 2);
  const tris: { i0: number; i1: number; i2: number; y: number }[] = [];
  const own = new Float32Array(PROPS);
  const tmp = new Float32Array(PROPS);
  const corners = Array.from({ length: 6 }, () => new Float32Array(PROPS));
  const mix = new Float32Array(PROPS);
  let v = 0;

  for (const c of visible) {
    const i = r * map.width + c;
    const fog = fogState(i) === 1 ? 1 : 0;
    const cx = centerX(c, r);
    const cy0 = centerY(r);
    const water = isWater(map.terrain[i]) ? 1 : 0;
    const imp = map.improvement[i];
    const th = hash2(c, r, map.seed ^ 0x3c1);
    const era = urban ? urban.era[i] : 0;
    tileProps(map, i, own, 0, urban);
    // Corners = average of the three adjacent tiles (unknown neighbors don't count)
    for (let k = 0; k < 6; k++) {
      const corner = corners[k];
      corner.set(own);
      let count = 1;
      let colorCount = 1;
      for (const d of [5 - k, (6 - k) % 6]) {
        const nb = neighborOf(map, i, d);
        if (nb < 0 || fogState(nb) === 0) continue;
        tileProps(map, nb, tmp, 0, urban);
        // Color only from tiles of the same kind (land/water) – the shader draws the coast itself from the height.
        const sameKind = isWater(map.terrain[nb]) === (water === 1);
        for (let q = 0; q < PROPS; q++) {
          if (q < 3 && !sameKind) continue;
          corner[q] += tmp[q];
        }
        if (sameKind) colorCount++;
        count++;
      }
      for (let q = 0; q < PROPS; q++) corner[q] /= q < 3 ? colorCount : count;
      // Slight random color deviation per corner – breaks up repetition.
      const jitter = 0.96 + hash2(c * 6 + k, r, map.seed ^ 0x5a7) * 0.08;
      for (let q = 0; q < 3; q++) corner[q] *= jitter;
    }
    const samples = tileSamples(field, i, cx, cy0);
    const base = v;
    for (let q = 0; q < np; q++) {
      const pt = TEMPLATE.points[q];
      const k1 = (pt.k + 1) % 6;
      const wc = 1 - pt.a - pt.b;
      for (let m = 0; m < PROPS; m++) mix[m] = wc * own[m] + pt.a * corners[pt.k][m] + pt.b * corners[k1][m];
      const h = samples[q * 3];
      pos[v * 2] = cx + pt.x;
      pos[v * 2 + 1] = cy0 + pt.y - Math.max(0, h);
      ground[v * 2] = cx + pt.x;
      ground[v * 2 + 1] = (cy0 + pt.y) / TILT;
      color.set(mix.subarray(0, 3), v * 3);
      a.set(mix.subarray(3, 7), v * 4);
      b.set(mix.subarray(7, 11), v * 4);
      info[v * 3] = water;
      info[v * 3 + 1] = fog;
      info[v * 3 + 2] = h;
      extra[v * 4] = imp;
      extra[v * 4 + 1] = mix[11];
      extra[v * 4 + 2] = th;
      extra[v * 4 + 3] = era;
      local[v * 2] = pt.x / HEX;
      local[v * 2 + 1] = pt.y / TILT / HEX;
      shape[v * 2] = samples[q * 3 + 1];
      shape[v * 2 + 1] = samples[q * 3 + 2];
      v++;
    }
    for (const t of TEMPLATE.tris) tris.push({ i0: base + t.i[0], i1: base + t.i[1], i2: base + t.i[2], y: t.y });
  }
  // Back (smaller y) first; within the same depth stable by tile.
  tris.sort((p, q) => p.y - q.y);
  const idx = new Uint32Array(tris.length * 3);
  tris.forEach((t, k) => {
    idx[k * 3] = t.i0;
    idx[k * 3 + 1] = t.i1;
    idx[k * 3 + 2] = t.i2;
  });
  return makeGeometry(pos, ground, color, a, b, info, extra, local, shape, idx);
}

export function createSurfaceMesh(): Mesh<Geometry, Shader> {
  const m = new Mesh({ geometry: emptyGeometry(), shader: shader() });
  meshes.add(m);
  return m;
}
