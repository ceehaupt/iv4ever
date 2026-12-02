import dayUrl from '../assets/title/earth-day.jpg';
import nightUrl from '../assets/title/earth-night.jpg';

/**
 * Startbildschirm-Kulisse: die Erde im All, aus dem Orbit gesehen.
 * Eigener kleiner WebGL2-Shader (unabhängig vom Pixi-Renderer): Kugel per Strahl-Schnitt im
 * Fragment-Shader, Oberfläche aus NASA-Aufnahmen (gemeinfrei, Quellen in src/assets/title/QUELLEN.md),
 * Wolken, Sterne und Atmosphäre prozedural, Nachtseite mit den Lichtern der Städte.
 * Rein dekorativ – nicht Teil der Simulation, daher sind Math.random und Winkelfunktionen hier erlaubt.
 */

/** Höchstens so viele Bilder je Sekunde – die Drehung ist langsam, mehr braucht es nicht. */
const FPS = 30;
/** Zeichenauflösung relativ zu CSS-Pixeln (Shader ist pro Pixel aufwendig; das Bild ist weich). */
const MAX_SCALE = 1;
/** Drehung der Erde in Bogenmaß je Sekunde (eine Umdrehung ≈ 21 Minuten). */
const SPIN = 0.005;
/** Drehung der Wolkendecke – eigenständig, damit die Wolken über die langsamere Erde ziehen. */
const CLOUD_SPIN = 0.015;

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uPlanet;   // Mittelpunkt (Pixel, y nach unten) und Radius in Pixeln
uniform vec3 uSun;      // Richtung zur Sonne (Ansichtsraum: x rechts, y oben, z zum Betrachter)
uniform sampler2D uDay;   // Tagseite (Farbe)
uniform sampler2D uNight; // Lichter der Städte (Graustufen)
out vec4 outColor;

const float PI = 3.14159265;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float fbm3(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 3; k++) { s += a * noise(p); p = p * 2.07 + vec3(1.7, 9.2, 3.1); a *= 0.5; }
  return s / 0.875;
}
float fbm5(vec3 p) {
  float s = 0.0, a = 0.5;
  for (int k = 0; k < 5; k++) { s += a * noise(p); p = p * 2.03 + vec3(5.3, 1.1, 7.7); a *= 0.5; }
  return s / 0.96875;
}

vec3 stars(vec2 frag) {
  vec2 cell = floor(frag / 3.0);
  float h = hash(vec3(cell, 3.7));
  if (h < 0.992) return vec3(0.0);
  vec2 c = (cell + 0.5 + (vec2(hash(vec3(cell, 1.3)), hash(vec3(cell, 8.1))) - 0.5) * 1.6) * 3.0;
  float d = length(frag - c);
  float b = (h - 0.992) / 0.008;
  float tw = 0.75 + 0.25 * sin(uTime * (0.8 + b * 2.0) + h * 400.0);
  vec3 tint = mix(vec3(1.0, 0.85, 0.7), vec3(0.7, 0.8, 1.0), hash(vec3(cell, 5.5)));
  return tint * b * b * tw * max(0.0, 1.0 - d / 1.6);
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 d = (frag - uPlanet.xy) / uPlanet.z;
  d.y = -d.y;
  float r = length(d);

  // Hintergrund: tiefes All, ein Hauch Nebel, Sterne
  vec3 bg = vec3(0.006, 0.008, 0.02) + vec3(0.02, 0.012, 0.04) * fbm3(vec3(frag / uRes.y * 2.5, 0.5));
  bg += stars(frag);
  // Atmosphäre außerhalb der Kugel: Leuchtsaum, auf der Tagseite heller
  vec2 dn = d / max(r, 1e-4);
  float litRim = clamp(dot(dn, normalize(uSun.xy)) * 0.6 + 0.5, 0.08, 1.0);
  float glow = exp(-max(r - 1.0, 0.0) * 22.0) * litRim;
  bg += vec3(0.25, 0.5, 1.0) * glow * 0.85;

  if (r >= 1.0 + 2.0 / uPlanet.z) { outColor = vec4(bg, 1.0); return; }

  vec3 n = vec3(d, sqrt(max(0.0, 1.0 - r * r)));
  // Ansicht → Erde: leicht gekippte Achse, Blick von oberhalb des Äquators, Drehung um die Achse
  vec3 p = n;
  const float roll = 0.18, pitch = 0.62;
  p.xy = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * p.xy;
  p = vec3(p.x, p.y * cos(pitch) - p.z * sin(pitch), p.y * sin(pitch) + p.z * cos(pitch));
  vec3 q = p;
  float a = uTime * ${SPIN.toFixed(4)};
  p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz;
  float ca = uTime * ${CLOUD_SPIN.toFixed(4)};
  q.xz = mat2(cos(ca), sin(ca), -sin(ca), cos(ca)) * q.xz;

  float lat = asin(clamp(p.y, -1.0, 1.0));
  float lon = atan(p.x, p.z);
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  vec3 surf = texture(uDay, uv).rgb;
  float nightLights = texture(uNight, uv).r;
  // Wasser erkennt man an der Farbe (blau überwiegt) – für Spiegelung und Lichter
  float water = smoothstep(0.03, 0.12, surf.b - max(surf.r, surf.g));
  vec3 col = pow(surf, vec3(0.85)) * 1.05;

  // Licht: Tag, Dämmerung, Nacht
  float ndl = dot(n, uSun);
  float day = smoothstep(-0.1, 0.3, ndl);
  vec3 lit = col * (0.04 + 1.15 * max(ndl, 0.0) * day);
  vec3 h = normalize(uSun + vec3(0.0, 0.0, 1.0));
  lit += vec3(1.0, 0.92, 0.8) * pow(max(dot(n, h), 0.0), 60.0) * 0.55 * water * day;

  // Wolken, langsam treibend und verwirbelt
  vec3 cp = q * 3.2 + vec3(uTime * 0.002, 0.0, uTime * 0.001);
  float cw = fbm3(cp * 1.7);
  float cloud = smoothstep(0.48, 0.78, fbm5(cp + cw * 1.6) + (noise(cp * 9.0) - 0.5) * 0.12);
  cloud *= 0.75 + 0.25 * smoothstep(0.1, 0.5, abs(q.y));
  lit = mix(lit, vec3(0.95, 0.97, 1.0) * (0.03 + 1.05 * max(ndl, 0.0)), cloud * 0.8);

  // Nachtseite: Lichter der Städte, unter Wolken gedämpft
  float lights = pow(nightLights, 1.4) * (1.0 - day) * (1.0 - cloud * 0.75) * (1.0 - water);
  lit += vec3(1.0, 0.76, 0.45) * lights * 1.5;

  // Atmosphäre auf der Scheibe: blauer Dunst zum Rand hin
  float fres = pow(1.0 - n.z, 2.5);
  lit = mix(lit, vec3(0.3, 0.55, 1.0) * (0.15 + 0.85 * day), fres * 0.65 * (0.3 + 0.7 * day));
  lit += vec3(0.02, 0.04, 0.09) * day;

  float aa = clamp((1.0 - r) * uPlanet.z, 0.0, 1.0);
  outColor = vec4(mix(bg, lit, aa), 1.0);
}`;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Bild nicht geladen: ${url}`));
    img.src = url;
  });
}

export class TitleGlobe {
  private readonly gl: WebGL2RenderingContext | null;
  private prog: WebGLProgram | null = null;
  private readonly loc: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private running = false;
  private animate = true;
  private lastDraw = -1e9;
  private drawnSize = '';
  /** Zufällige Anfangsdrehung, damit nicht immer derselbe Erdteil vorne liegt. */
  private readonly timeOffset = Math.random() * (2 * Math.PI / SPIN);
  private time = 0;
  private lastFrame = 0;

  /** Lädt die Erdbilder; ohne WebGL2 bleibt der Hintergrund einfach dunkel. */
  static async create(canvas: HTMLCanvasElement): Promise<TitleGlobe> {
    const [day, night] = await Promise.all([loadImage(dayUrl), loadImage(nightUrl)]);
    return new TitleGlobe(canvas, day, night);
  }

  private constructor(private readonly canvas: HTMLCanvasElement, day: HTMLImageElement, night: HTMLImageElement) {
    this.gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!this.gl) return;
    const gl = this.gl;
    const prog = this.compile(gl);
    if (!prog) return;
    this.prog = prog;
    for (const name of ['uRes', 'uTime', 'uPlanet', 'uSun', 'uDay', 'uNight']) {
      this.loc[name] = gl.getUniformLocation(prog, name);
    }
    gl.useProgram(prog);
    this.texture(gl, 0, day);
    this.texture(gl, 1, night);
    gl.uniform1i(this.loc.uDay, 0);
    gl.uniform1i(this.loc.uNight, 1);
    const sun = [0.8, 0.3, 0.18];
    const len = Math.sqrt(sun[0] * sun[0] + sun[1] * sun[1] + sun[2] * sun[2]);
    gl.uniform3f(this.loc.uSun, sun[0] / len, sun[1] / len, sun[2] / len);
    gl.bindVertexArray(gl.createVertexArray());
  }

  /** Ohne Animation steht die Erde (ein Bild, nur bei Größenänderung neu). */
  setAnimate(on: boolean): void {
    this.animate = on;
    this.drawnSize = '';
  }

  start(): void {
    if (this.running || !this.prog) return;
    this.running = true;
    this.drawnSize = '';
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /**
   * GPU-Speicher sofort freigeben (Spiel beginnt oder Erde abgeschaltet). Die Zeichenfläche wird durch
   * eine frische ersetzt – ein verlorener Kontext ließe sich nicht neu anlegen, falls die Erde wiederkommt.
   */
  destroy(): void {
    this.stop();
    this.prog = null;
    this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.canvas.replaceWith(this.canvas.cloneNode(false));
  }

  private frame = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (this.animate) this.time += dt;
    const scale = Math.min(window.devicePixelRatio || 1, MAX_SCALE);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * scale));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * scale));
    const size = `${w}x${h}`;
    const resized = size !== this.drawnSize;
    if (!resized && (!this.animate || now - this.lastDraw < 1000 / FPS - 2)) return;
    this.lastDraw = now;
    this.drawnSize = size;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.draw(w, h);
  };

  private draw(w: number, h: number): void {
    const gl = this.gl!;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(this.loc.uRes, w, h);
    gl.uniform1f(this.loc.uTime, this.time + this.timeOffset);
    // Große Erde unten links angeschnitten: Horizont als Bogen, oben Platz für das All.
    const radius = Math.max(w * 0.62, h * 0.85);
    const top = h * 0.38;
    gl.uniform3f(this.loc.uPlanet, w * 0.32, top + radius, radius);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private texture(gl: WebGL2RenderingContext, unit: number, img: HTMLImageElement): void {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    // Keine Mipmaps: an der Datumsgrenze (Sprung der Längenkoordinate) gäbe es sonst eine Naht.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private compile(gl: WebGL2RenderingContext): WebGLProgram | null {
    const shader = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('Erd-Shader:', gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Erd-Shader:', gl.getProgramInfoLog(prog));
      return null;
    }
    return prog;
  }
}
