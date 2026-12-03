/**
 * Pre-renders 3D figures (figures3d.ts) into images once – on the map they remain sprites.
 * One shared, hidden WebGL2 context for all figures (contexts are limited).
 * View like the map: orthographic from the south, tilt matching `TILT`; light from the top left.
 */
import { type FigureMesh, VERTEX_FLOATS } from './figures3d';
import { TILT } from './projection';
import { FIGURE_MATERIAL_GLSL } from './figureMaterials';

/** Frame in figure units (square) and position of the foot point in it (from the top left). */
export const BAKE_BOX = 56;
export const BAKE_ANCHOR_X = 28;
export const BAKE_ANCHOR_Y = 42;

/** The six hex directions in degrees (clockwise on screen): E, SE, SW, W, NW, NE. */
export const FACING_DEGREES: readonly number[] = [0, 60, 120, 180, 240, 300];

const SIN_E = TILT;
const COS_E = Math.sqrt(1 - TILT * TILT);
const OUTLINE: readonly [number, number, number] = [0x14, 0x18, 0x20];

/** What a pass draws: final colors, base image without player color, only the player color mask. */
const enum Mode {
  Full = 0,
  Base = 1,
  Team = 2,
  Shadow = 3,
}

export interface BakeOptions {
  /** The figure's facing in degrees, clockwise on screen (0 = east, 60 = southeast …). */
  facing: number;
  /** Image pixels per figure unit. */
  scale: number;
  /** Player color 0xRRGGBB. */
  team: number;
  /** Supersampling for soft edges (1 = only the graphics card's anti-aliasing). */
  supersample: number;
  /** Dark outline around the figure. */
  outline: boolean;
  /** Radius of the ground shadow in figure units (0 = none). */
  shadow: number;
}

const VS = `#version 300 es
in vec3 aPos;
in vec3 aCol;
in float aTeam;
in vec3 aNormal;
in float aMetal;
uniform highp int uMode;
uniform vec3 uLight;
uniform vec3 uLightRight;
uniform vec3 uLightUp;
uniform float uYaw;
uniform vec2 uAnchor;
uniform float uScale;
uniform vec2 uView; // sin, cos of the tilt
out vec3 vWorld;
out vec3 vCol;
out float vTeam;
out vec3 vNormal;
out float vMetal;
out vec3 vLocal;
out vec3 vShadow;
void main() {
  float c = cos(uYaw), s = sin(uYaw);
  vec3 p = vec3(aPos.x * c - aPos.z * s, aPos.y, aPos.x * s + aPos.z * c);
  vWorld = p; vCol = aCol; vTeam = aTeam;
  vNormal = vec3(aNormal.x * c - aNormal.z * s, aNormal.y, aNormal.x * s + aNormal.z * c);
  vMetal = aMetal;
  vLocal = aPos;
  vec3 relative = p - vec3(0.0, 18.0, 0.0);
  vec3 lightPos = vec3(dot(relative, uLightRight) / 31.0, dot(relative, uLightUp) / 31.0, -dot(relative, uLight) / 60.0);
  vShadow = lightPos * 0.5 + 0.5;
  float sy = p.y * uView.y - p.z * uView.x;
  float depth = p.z * uView.y + p.y * uView.x;
  gl_Position = vec4(uAnchor.x + p.x * uScale, uAnchor.y + sy * uScale, -depth / 100.0, 1.0);
  if (uMode == 3) gl_Position = vec4(lightPos, 1.0);
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vCol;
in float vTeam;
in vec3 vNormal;
in float vMetal;
in vec3 vLocal;
in vec3 vShadow;
uniform sampler2D uShadow;
uniform bool uClassic;
uniform vec3 uTeam;
uniform vec3 uLight;
uniform vec2 uView;
uniform highp int uMode;
out vec4 outColor;
${FIGURE_MATERIAL_GLSL}
float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float shadowAt(vec3 n) {
  float bias = 0.0012 + 0.0015 * (1.0 - max(dot(n, uLight), 0.0));
  float light = 0.0;
  for (int y = -1; y <= 1; y += 2) for (int x = -1; x <= 1; x += 2) {
    float depth = texture(uShadow, vShadow.xy + vec2(float(x), float(y)) * (0.65 / 512.0)).r;
    light += step(vShadow.z - bias, depth);
  }
  return light * 0.25;
}
void main() {
  if (vWorld.y < -0.01) discard; // below the waterline / the ground
  if (uMode == 3) { outColor = vec4(1.0); return; }
  if (uClassic) {
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, vec3(0.0, uView.x, uView.y)) < 0.0) n = -n;
    float shade = 0.5 + 0.62 * max(dot(n, uLight), 0.0) + 0.08 * n.y;
    if (uMode == 2) { outColor = vTeam > 0.0 ? vec4(vec3(min(shade * vTeam / 0.84, 1.0)), 1.0) : vec4(0.0); return; }
    vec3 base = vTeam > 0.0 ? (uMode == 1 ? vec3(0.32) : uTeam * (vTeam / 0.84)) : vCol;
    outColor = vec4(min(base * shade, vec3(1.0)), 1.0);
    return;
  }
  vec3 n = figureSurfaceNormal(vLocal,normalize(vNormal),floor(vMetal+0.5),2.0);
  float material = floor(vMetal + 0.5);
  bool metallic = material == 4.0 || material == 5.0 || material == 7.0;
  float rough = figureRoughness(material);
  float visibility = shadowAt(n);
  float nl = max(dot(n, uLight), 0.0);
  float ambient = 0.31 + 0.14 * (n.y * 0.5 + 0.5);
  float direct = 0.66 * nl * visibility;
  float grain = hash(floor(vLocal * 13.0));
  float textureShade = 0.975 + 0.05 * grain;
  if (material == 0.0) {
    float weave = sin(vLocal.y * 52.0) * sin((vLocal.x + vLocal.z) * 47.0);
    textureShade *= 0.97 + 0.03 * weave;
  }
  if (material == 3.0) textureShade *= 0.92 + 0.08 * sin(vLocal.x * 2.0 + sin(vLocal.y * 0.7) + vLocal.z * 16.0);
  if (material == 7.0) {
    vec2 weave = vec2(vLocal.z * 4.8 + mod(floor(vLocal.y * 5.6), 2.0) * 0.5, vLocal.y * 5.6);
    float ring = abs(length((fract(weave) - 0.5) * vec2(1.0, 1.35)) - 0.34);
    float fade = 1.0 - smoothstep(0.25, 1.0, max(fwidth(weave.x), fwidth(weave.y)));
    textureShade *= mix(0.8, 0.48 + 0.52 * (1.0 - smoothstep(0.045, 0.14, ring)), fade);
  }
  float shade = (ambient + direct) * textureShade;
  vec3 viewDir = vec3(0.0, uView.x, uView.y);
  vec3 halfVector = normalize(uLight + viewDir);
  float nh = max(dot(n, halfVector), 0.0), nv = max(dot(n, viewDir), 0.05);
  float alpha = rough * rough, alpha2 = alpha * alpha;
  float denom = nh * nh * (alpha2 - 1.0) + 1.0;
  float distribution = alpha2 / (3.14159 * denom * denom);
  float fresnel = (metallic ? 0.52 : 0.035) + (metallic ? 0.48 : 0.965) * pow(1.0 - max(dot(viewDir, halfVector), 0.0), 5.0);
  float shine = min(0.65, distribution * fresnel * nl / (4.0 * nv + 0.2)) * visibility;
  bool team = vTeam > 0.0;
  // Mask: brightness of the player color; base image: player color faces neutral gray (opaque, so nothing
  // shows through at the edges). Hidden parts still write depth, hence no discard.
  if (uMode == 2) {
    outColor = team ? vec4(vec3(min(shade * vTeam / 0.84, 1.0)), 1.0) : vec4(0.0);
    return;
  }
  vec3 base = team ? (uMode == 1 ? vec3(0.32) : uTeam * (vTeam / 0.84)) : vCol;
  vec3 lightColor = vec3(0.87, 0.93, 1.0) * ambient + vec3(1.0, 0.96, 0.88) * direct;
  if (team) lightColor = mix(lightColor, vec3(1.0), 0.36);
  vec3 color = base * lightColor * textureShade * figurePatina(vLocal,material,2.0) + (metallic ? base * 0.65 + 0.35 : vec3(1.0)) * shine;
  if (material == 1.0) color += base * vec3(0.07, 0.025, 0.015) * (1.0 - visibility);
  outColor = vec4(min(color, vec3(1.0)), 1.0);
}`;

interface Ctx {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  prog: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
  attrs: { pos: number; col: number; team: number; normal: number; metal: number };
  shadow: WebGLFramebuffer;
  shadowTexture: WebGLTexture;
}

let ctx: Ctx | null = null;
const buffers = new WeakMap<FigureMesh, { vao: WebGLVertexArrayObject; buffer: WebGLBuffer }>();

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
  if (!gl) throw new Error('WebGL2 not available');
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'Linkfehler');
  const loc = Object.fromEntries(
    ['uYaw', 'uAnchor', 'uScale', 'uView', 'uTeam', 'uLight', 'uMode', 'uLightRight', 'uLightUp', 'uShadow', 'uClassic'].map((n) => [n, gl.getUniformLocation(prog, n)]),
  );
  const shadow = gl.createFramebuffer()!;
  const shadowTexture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, shadowTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 512, 512, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTexture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Figure shadow framebuffer unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  ctx = {
    gl,
    canvas,
    prog,
    loc,
    shadow,
    shadowTexture,
    attrs: {
      pos: gl.getAttribLocation(prog, 'aPos'),
      col: gl.getAttribLocation(prog, 'aCol'),
      team: gl.getAttribLocation(prog, 'aTeam'),
      normal: gl.getAttribLocation(prog, 'aNormal'),
      metal: gl.getAttribLocation(prog, 'aMetal'),
    },
  };
  return ctx;
}

function vao(c: Ctx, mesh: FigureMesh): WebGLVertexArrayObject {
  let v = buffers.get(mesh);
  if (v && c.gl.isVertexArray(v.vao)) return v.vao;
  const { gl, attrs } = c;
  const array = gl.createVertexArray()!;
  gl.bindVertexArray(array);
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
  gl.enableVertexAttribArray(attrs.normal);
  gl.vertexAttribPointer(attrs.normal, 3, gl.FLOAT, false, stride, 28);
  gl.enableVertexAttribArray(attrs.metal);
  gl.vertexAttribPointer(attrs.metal, 1, gl.FLOAT, false, stride, 40);
  gl.bindVertexArray(null);
  buffers.set(mesh, { vao: array, buffer: buf! });
  return array;
}

/** The GPU mesh is only needed during a bake; the finished sprite sheets own the long-lived resources. */
function releaseMesh(c: Ctx, mesh: FigureMesh): void {
  const v = buffers.get(mesh);
  if (!v) return;
  c.gl.deleteVertexArray(v.vao);
  c.gl.deleteBuffer(v.buffer);
  buffers.delete(mesh);
}

/** Prepare the canvas (w × h pixels, all empty). */
function begin(c: Ctx, w: number, h: number, team: number): void {
  const { gl } = c;
  c.canvas.width = w;
  c.canvas.height = h;
  gl.viewport(0, 0, w, h);
  // Otherwise the last cell's scissor would also limit the clear.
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
  const side = Math.hypot(l[0], l[2]);
  const right = [l[2] / side, 0, -l[0] / side];
  gl.uniform3f(c.loc.uLightRight, right[0], right[1], right[2]);
  gl.uniform3f(c.loc.uLightUp, l[1] / ll * right[2], (l[2] * right[0] - l[0] * right[2]) / ll, -l[1] / ll * right[0]);
  gl.uniform1i(c.loc.uShadow, 0);
}

/** Draw one cell; x/y from the bottom left (WebGL). */
function cell(c: Ctx, mesh: FigureMesh, x: number, y: number, size: number, facing: number, mode: Mode): void {
  const { gl } = c;
  gl.uniform1f(c.loc.uYaw, (facing * Math.PI) / 180);
  gl.uniform1i(c.loc.uClassic, mesh.classic ? 1 : 0);
  gl.bindVertexArray(vao(c, mesh));
  if (!mesh.classic && (mode === Mode.Base || mode === Mode.Full)) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.shadow);
    gl.viewport(0, 0, 512, 512);
    gl.scissor(0, 0, 512, 512);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(c.loc.uMode, Mode.Shadow);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, c.shadowTexture);
  gl.viewport(x, y, size, size);
  gl.scissor(x, y, size, size);
  gl.uniform1i(c.loc.uMode, mode);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.vertices);
  gl.bindVertexArray(null);
}

/** Read back into a 2D canvas (WebGL returns the bottom row first). */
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
 * Dark outline around the figure: transparent pixels within distance ≤ r (diamond) of opaque ones become outline.
 * Works on a region; `solid` comes from `alphaOf` (possibly the union of several layers).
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
      // Put it under semi-transparent edge pixels, do not overwrite them.
      const a = d[i + 3] / 255;
      d[i] = Math.round(d[i] * a + OUTLINE[0] * (1 - a));
      d[i + 1] = Math.round(d[i + 1] * a + OUTLINE[1] * (1 - a));
      d[i + 2] = Math.round(d[i + 2] * a + OUTLINE[2] * (1 - a));
      d[i + 3] = 255;
    }
  }
}

/** Render a figure in one direction (gallery, handbook); result: its own canvas (BAKE_BOX · scale pixels). */
export function bakeFigure(mesh: FigureMesh, o: BakeOptions): HTMLCanvasElement {
  const c = context();
  const ss = Math.max(1, Math.round(o.supersample));
  const size = Math.max(8, Math.round(BAKE_BOX * o.scale));
  const big = size * ss;
  begin(c, big, big, o.team);
  cell(c, mesh, 0, 0, big, o.facing, Mode.Full);
  let src = readBack(c);
  releaseMesh(c, mesh);

  // Downscale in halving steps (smoother than a single step).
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
    const r = o.shadow * o.scale;
    octx.save();
    octx.translate(BAKE_ANCHOR_X * o.scale + r * 0.1, BAKE_ANCHOR_Y * o.scale + r * 0.06);
    octx.scale(1, SIN_E * 0.65);
    const falloff = octx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
    falloff.addColorStop(0, 'rgba(0,0,0,0.38)');
    falloff.addColorStop(0.35, 'rgba(0,0,0,0.24)');
    falloff.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = falloff;
    octx.fillRect(-r, -r, r * 2, r * 2);
    octx.restore();
  }
  octx.drawImage(src, 0, 0);
  return out;
}

/**
 * Sheet for the map: 6 columns (FACING_DEGREES) × 2 rows – the base image (with outline) on top, below it the
 * player color mask (gray values, colored via tint). Cells are `cellSize(scale)` pixels in size.
 */
export function bakeSheet(mesh: FigureMesh, scale: number, outlinePx: number): HTMLCanvasElement {
  return bakeFrames([mesh], scale, outlinePx);
}

/** Frames are rows within each layer: all base frames, then all team masks. One GPU readback per sequence. */
export function bakeFrames(meshes: readonly FigureMesh[], scale: number, outlinePx = 0): HTMLCanvasElement {
  const c = context();
  const size = cellSize(scale);
  const frames = meshes.length;
  // Pack short frame strips across the sheet, keeping detailed animation textures within 4096 px.
  const across = Math.min(frames, 4, Math.max(1, Math.floor(4096 / (size * 6))));
  const rows = Math.ceil(frames / across);
  begin(c, size * 6 * across, size * 2 * rows, 0xffffff);
  meshes.forEach((mesh, frame) => FACING_DEGREES.forEach((deg, i) => {
    const column = i + frame % across * 6, row = Math.floor(frame / across);
    cell(c, mesh, column * size, (2 * rows - 1 - row) * size, size, deg, Mode.Base);
    cell(c, mesh, column * size, (rows - 1 - row) * size, size, deg, Mode.Team);
  }));
  const out = readBack(c);
  for (const mesh of meshes) releaseMesh(c, mesh);
  if (outlinePx > 0) {
    const octx = out.getContext('2d')!;
    const img = octx.getImageData(0, 0, out.width, out.height);
    const copy = new Uint8ClampedArray(img.data);
    const w = out.width;
    for (let frame = 0; frame < frames; frame++) for (let i = 0; i < 6; i++) {
      outline(img, (i + frame % across * 6) * size, Math.floor(frame / across) * size, size, outlinePx, (x, y) =>
        Math.max(copy[(y * w + x) * 4 + 3], copy[((y + rows * size) * w + x) * 4 + 3]));
    }
    octx.putImageData(img, 0, 0);
  }
  return out;
}

export function cellSize(scale: number): number {
  return Math.max(8, Math.round(BAKE_BOX * scale));
}
