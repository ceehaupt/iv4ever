/**
 * Rendert 3D-Figuren (figures3d.ts) einmal vorab in Bilder – auf der Karte bleiben es Sprites.
 * Ein gemeinsamer, versteckter WebGL2-Kontext für alle Figuren (Kontexte sind begrenzt).
 * Blick wie die Karte: orthografisch von Süden, Neigung passend zu `TILT`; Licht von oben links.
 */
import { type FigureMesh, VERTEX_FLOATS } from './figures3d';
import { TILT } from './projection';

/** Bildausschnitt in Figureneinheiten (quadratisch) und Lage des Fußpunkts darin (von links oben). */
export const BAKE_BOX = 56;
export const BAKE_ANCHOR_X = 28;
export const BAKE_ANCHOR_Y = 42;

/** Die sechs Hex-Richtungen in Grad (im Uhrzeigersinn auf dem Bildschirm): O, SO, SW, W, NW, NO. */
export const FACING_DEGREES: readonly number[] = [0, 60, 120, 180, 240, 300];

const SIN_E = TILT;
const COS_E = Math.sqrt(1 - TILT * TILT);
const OUTLINE: readonly [number, number, number] = [0x14, 0x18, 0x20];

/** Was ein Durchgang zeichnet: fertige Farben, Grundbild ohne Spielerfarbe, nur Spielerfarben-Maske. */
const enum Mode {
  Full = 0,
  Base = 1,
  Team = 2,
}

export interface BakeOptions {
  /** Blickrichtung der Figur in Grad, im Uhrzeigersinn auf dem Bildschirm (0 = Osten, 60 = Südosten …). */
  facing: number;
  /** Bildpixel je Figureneinheit. */
  scale: number;
  /** Spielerfarbe 0xRRGGBB. */
  team: number;
  /** Überabtastung für weiche Kanten (1 = nur Kantenglättung der Grafikkarte). */
  supersample: number;
  /** Dunkle Kontur um die Figur. */
  outline: boolean;
  /** Radius des Bodenschattens in Figureneinheiten (0 = keiner). */
  shadow: number;
}

const VS = `#version 300 es
in vec3 aPos;
in vec3 aCol;
in float aTeam;
uniform float uYaw;
uniform vec2 uAnchor;
uniform float uScale;
uniform vec2 uView; // sin, cos der Neigung
out vec3 vWorld;
out vec3 vCol;
out float vTeam;
void main() {
  float c = cos(uYaw), s = sin(uYaw);
  vec3 p = vec3(aPos.x * c - aPos.z * s, aPos.y, aPos.x * s + aPos.z * c);
  vWorld = p; vCol = aCol; vTeam = aTeam;
  float sy = p.y * uView.y - p.z * uView.x;
  float depth = p.z * uView.y + p.y * uView.x;
  gl_Position = vec4(uAnchor.x + p.x * uScale, uAnchor.y + sy * uScale, -depth / 100.0, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vCol;
in float vTeam;
uniform vec3 uTeam;
uniform vec3 uLight;
uniform vec2 uView;
uniform int uMode;
out vec4 outColor;
void main() {
  if (vWorld.y < -0.01) discard; // unter der Wasserlinie / dem Boden
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  if (dot(n, vec3(0.0, uView.x, uView.y)) < 0.0) n = -n;
  float shade = 0.5 + 0.62 * max(dot(n, uLight), 0.0) + 0.08 * n.y;
  bool team = vTeam > 0.0;
  // Maske: Helligkeit der Spielerfarbe; Grundbild: Spielerfarben-Flächen neutral grau (deckend, damit an
  // den Kanten nichts durchscheint). Verdeckte Teile schreiben trotzdem Tiefe, daher kein discard.
  if (uMode == 2) {
    outColor = team ? vec4(vec3(min(shade * vTeam / 0.84, 1.0)), 1.0) : vec4(0.0);
    return;
  }
  vec3 base = team ? (uMode == 1 ? vec3(0.32) : uTeam * (vTeam / 0.84)) : vCol;
  outColor = vec4(min(base * shade, vec3(1.0)), 1.0);
}`;

interface Ctx {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  prog: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
  attrs: { pos: number; col: number; team: number };
}

let ctx: Ctx | null = null;
const buffers = new WeakMap<FigureMesh, WebGLVertexArrayObject>();

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'Shaderfehler');
  return sh;
}

function context(): Ctx {
  if (ctx && !ctx.gl.isContextLost()) return ctx;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: false, alpha: true, depth: true });
  if (!gl) throw new Error('WebGL2 nicht verfügbar');
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'Linkfehler');
  const loc = Object.fromEntries(
    ['uYaw', 'uAnchor', 'uScale', 'uView', 'uTeam', 'uLight', 'uMode'].map((n) => [n, gl.getUniformLocation(prog, n)]),
  );
  ctx = {
    gl,
    canvas,
    prog,
    loc,
    attrs: {
      pos: gl.getAttribLocation(prog, 'aPos'),
      col: gl.getAttribLocation(prog, 'aCol'),
      team: gl.getAttribLocation(prog, 'aTeam'),
    },
  };
  return ctx;
}

function vao(c: Ctx, mesh: FigureMesh): WebGLVertexArrayObject {
  let v = buffers.get(mesh);
  if (v && c.gl.isVertexArray(v)) return v;
  const { gl, attrs } = c;
  v = gl.createVertexArray()!;
  gl.bindVertexArray(v);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
  const stride = VERTEX_FLOATS * 4;
  gl.enableVertexAttribArray(attrs.pos);
  gl.vertexAttribPointer(attrs.pos, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(attrs.col);
  gl.vertexAttribPointer(attrs.col, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(attrs.team);
  gl.vertexAttribPointer(attrs.team, 1, gl.FLOAT, false, stride, 24);
  gl.bindVertexArray(null);
  buffers.set(mesh, v);
  return v;
}

/** Zeichenfläche vorbereiten (w × h Pixel, alles leer). */
function begin(c: Ctx, w: number, h: number, team: number): void {
  const { gl } = c;
  c.canvas.width = w;
  c.canvas.height = h;
  gl.viewport(0, 0, w, h);
  // Scissor der letzten Zelle würde sonst auch das Leeren beschränken.
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.SCISSOR_TEST);
  gl.depthFunc(gl.LESS);
  gl.useProgram(c.prog);
  gl.uniform2f(c.loc.uAnchor, -1 + (2 * BAKE_ANCHOR_X) / BAKE_BOX, 1 - (2 * BAKE_ANCHOR_Y) / BAKE_BOX);
  gl.uniform1f(c.loc.uScale, 2 / BAKE_BOX);
  gl.uniform2f(c.loc.uView, SIN_E, COS_E);
  gl.uniform3f(c.loc.uTeam, ((team >> 16) & 255) / 255, ((team >> 8) & 255) / 255, (team & 255) / 255);
  const l = [-0.62, 0.9, 0.45];
  const ll = Math.sqrt(l[0] * l[0] + l[1] * l[1] + l[2] * l[2]);
  gl.uniform3f(c.loc.uLight, l[0] / ll, l[1] / ll, l[2] / ll);
}

/** Eine Zelle zeichnen; x/y von links unten (WebGL). */
function cell(c: Ctx, mesh: FigureMesh, x: number, y: number, size: number, facing: number, mode: Mode): void {
  const { gl } = c;
  gl.viewport(x, y, size, size);
  gl.scissor(x, y, size, size);
  gl.uniform1f(c.loc.uYaw, (facing * Math.PI) / 180);
  gl.uniform1i(c.loc.uMode, mode);
  gl.bindVertexArray(vao(c, mesh));
  gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
  gl.bindVertexArray(null);
}

/** Zurücklesen in ein 2D-Canvas (WebGL liefert die unterste Zeile zuerst). */
function readBack(c: Ctx): HTMLCanvasElement {
  const { gl } = c;
  const w = c.canvas.width;
  const h = c.canvas.height;
  const px = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const octx = out.getContext('2d')!;
  const img = octx.createImageData(w, h);
  const row = w * 4;
  for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  octx.putImageData(img, 0, 0);
  return out;
}

/**
 * Dunkle Kontur um die Figur: durchsichtige Pixel im Abstand ≤ r (Raute) neben deckenden werden Kontur.
 * Arbeitet auf einem Ausschnitt; `solid` kommt aus `alphaOf` (ggf. Vereinigung mehrerer Ebenen).
 */
function outline(img: ImageData, x0: number, y0: number, size: number, r: number, alphaOf: (x: number, y: number) => number): void {
  const w = img.width;
  const d = img.data;
  const solid = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < size && y < size && alphaOf(x0 + x, y0 + y) > 110;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = ((y0 + y) * w + x0 + x) * 4;
      if (d[i + 3] > 110 || solid(x, y)) continue;
      let hit = false;
      for (let dy = -r; dy <= r && !hit; dy++) {
        const k = r - Math.abs(dy);
        for (let dx = -k; dx <= k; dx++) {
          if (solid(x + dx, y + dy)) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) continue;
      // Unter halbdurchsichtige Kantenpixel legen, nicht überschreiben.
      const a = d[i + 3] / 255;
      d[i] = Math.round(d[i] * a + OUTLINE[0] * (1 - a));
      d[i + 1] = Math.round(d[i + 1] * a + OUTLINE[1] * (1 - a));
      d[i + 2] = Math.round(d[i + 2] * a + OUTLINE[2] * (1 - a));
      d[i + 3] = 255;
    }
  }
}

/** Eine Figur in eine Richtung rendern (Galerie, Handbuch); Ergebnis: eigenes Canvas (BAKE_BOX · scale Pixel). */
export function bakeFigure(mesh: FigureMesh, o: BakeOptions): HTMLCanvasElement {
  const c = context();
  const ss = Math.max(1, Math.round(o.supersample));
  const size = Math.max(8, Math.round(BAKE_BOX * o.scale));
  const big = size * ss;
  begin(c, big, big, o.team);
  cell(c, mesh, 0, 0, big, o.facing, Mode.Full);
  let src = readBack(c);

  // Verkleinern in Halbierungsschritten (weicher als ein einziger Schritt).
  let cur = big;
  while (cur > size) {
    const next = Math.max(size, Math.floor(cur / 2));
    const step = document.createElement('canvas');
    step.width = step.height = next;
    const sctx = step.getContext('2d')!;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(src, 0, 0, next, next);
    src = step;
    cur = next;
  }
  if (o.outline) {
    const sctx = src.getContext('2d')!;
    const img = sctx.getImageData(0, 0, size, size);
    const copy = new Uint8ClampedArray(img.data);
    outline(img, 0, 0, size, 1, (x, y) => copy[(y * size + x) * 4 + 3]);
    sctx.putImageData(img, 0, 0);
  }

  const out = document.createElement('canvas');
  out.width = out.height = size;
  const octx = out.getContext('2d')!;
  if (o.shadow > 0) {
    octx.fillStyle = 'rgba(0,0,0,0.28)';
    octx.beginPath();
    const r = o.shadow * o.scale;
    octx.ellipse(BAKE_ANCHOR_X * o.scale, BAKE_ANCHOR_Y * o.scale, r, r * SIN_E, 0, 0, Math.PI * 2);
    octx.fill();
  }
  octx.drawImage(src, 0, 0);
  return out;
}

/**
 * Blatt für die Karte: 6 Spalten (FACING_DEGREES) × 2 Zeilen – oben das Grundbild (mit Kontur), unten die
 * Spielerfarben-Maske (Grauwerte, wird per Tint eingefärbt). Zellen sind `cellSize(scale)` Pixel groß.
 */
export function bakeSheet(mesh: FigureMesh, scale: number, outlinePx: number): HTMLCanvasElement {
  const c = context();
  const size = cellSize(scale);
  begin(c, size * 6, size * 2, 0xffffff);
  FACING_DEGREES.forEach((deg, i) => {
    // WebGL zählt y von unten: Zeile 0 (oben) = Grundbild.
    cell(c, mesh, i * size, size, size, deg, Mode.Base);
    cell(c, mesh, i * size, 0, size, deg, Mode.Team);
  });
  const out = readBack(c);
  if (outlinePx > 0) {
    const octx = out.getContext('2d')!;
    const img = octx.getImageData(0, 0, out.width, out.height);
    const copy = new Uint8ClampedArray(img.data);
    const w = out.width;
    for (let i = 0; i < 6; i++) {
      outline(img, i * size, 0, size, outlinePx, (x, y) => Math.max(copy[(y * w + x) * 4 + 3], copy[((y + size) * w + x) * 4 + 3]));
    }
    octx.putImageData(img, 0, 0);
  }
  return out;
}

export function cellSize(scale: number): number {
  return Math.max(8, Math.round(BAKE_BOX * scale));
}
