import { t } from '../i18n';
import { buildItemName } from '../i18n/rules';
import { BitmapText, Container, Graphics, GraphicsContext } from 'pixi.js';
import type { CityView } from '../protocol';
import { neighborOf } from '../sim/hex';
import { type GameMap, tileYields } from '../sim/map';
import { hash2 } from '../sim/rng';
import { shade } from './color';
import { inkColor, playerColor } from './palette';
import { CORNER_X, CORNER_Y, centerX, centerY, groundLine, liftOf, tileOutline } from './projection';

/** Corners per edge direction (E, NE, NW, W, SW, SE). */
const EDGE_CORNERS: readonly (readonly [number, number])[] = [[5, 0], [4, 5], [3, 4], [2, 3], [1, 2], [0, 1]];
const BORDER_INSET = 0.9;

/** Read the shared HUD palette once per label rebuild, outside the render loop. */
function cityPlateTheme() {
  const css = getComputedStyle(document.body);
  const token = (name: string) => css.getPropertyValue(`--ui-${name}`).trim();
  const color = (name: string) => Number.parseInt(token(name).slice(1), 16);
  return {
    base: document.body.classList.contains('high-contrast') ? 0x000000 : color('base'),
    edge: color('edge'),
    line: color('line'),
    heading: color('heading'),
    text: color('text'),
    muted: color('muted'),
    gold: color('gold'),
    danger: color('danger'),
    radius: Number.parseFloat(token('radius-control')),
    opacity: Number(token('map-plate-opacity')),
    displayFont: token('font-display').split(',').map((family) => family.trim().replaceAll("'", '')),
    textScale: document.body.classList.contains('large-text') ? 1.2 : 1,
  };
}

type CityPlateTheme = ReturnType<typeof cityPlateTheme>;

function plate(w: number, h: number, theme: CityPlateTheme, edge = theme.edge): Graphics {
  const g = new Graphics();
  g.roundRect(-w / 2, -h / 2 + 2, w, h, theme.radius).fill({ color: 0x000000, alpha: 0.24 });
  g.roundRect(-w / 2, -h / 2, w, h, theme.radius)
    .fill({ color: theme.base, alpha: theme.opacity }).stroke({ width: 1, color: edge });
  g.moveTo(-w / 2 + theme.radius, -h / 2 + 1).lineTo(w / 2 - theme.radius, -h / 2 + 1)
    .stroke({ width: 1, color: theme.text, alpha: 0.12 });
  return g;
}

function tileCenter(map: GameMap, i: number): { x: number; y: number } {
  const c = i % map.width;
  const r = (i / map.width) | 0;
  return { x: centerX(c, r), y: centerY(r) - liftOf(map, i) };
}

/** Center in the ground plane (without height) – starting point for lines that follow the terrain. */
function tileGround(map: GameMap, i: number): { x: number; y: number } {
  const c = i % map.width;
  const r = (i / map.width) | 0;
  return { x: centerX(c, r), y: centerY(r) };
}

/**
 * Borders, city buildings, name plates and the tile display of the city view.
 * Borders and buildings live in shared GraphicsContexts (one geometry, three instances when wrapping).
 */
export class CityLayer {
  /** Below the units: borders and houses. */
  readonly ground = new Container();
  /** Above the units: name plates. */
  readonly labels = new Container();
  /** On top: yields and worked tiles of the opened city. */
  readonly work = new Container();

  private readonly borderCtx = new GraphicsContext();
  private readonly houseCtx = new GraphicsContext();
  private readonly workCtx = new GraphicsContext();
  private map: GameMap | null = null;
  private labelCopies: Container[] = [];
  /** Production plates per city (all wrap copies), to hide them while the city is open. */
  private prodLabels: { id: number; box: Container }[] = [];
  private focusId = -1;
  /** Detailed view: cities are shown by the aerial image as a settlement area – no house symbols. */
  detailed = false;

  constructor() {
    for (const c of [this.ground, this.labels, this.work]) {
      c.eventMode = 'none';
      c.interactiveChildren = false;
    }
  }

  setMap(map: GameMap, offsets: number[]): void {
    this.map = map;
    this.prodLabels = [];
    for (const c of [this.ground, this.labels, this.work]) c.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.borderCtx.clear();
    this.houseCtx.clear();
    this.workCtx.clear();
    this.labelCopies = offsets.map((off) => {
      const b = new Graphics(this.borderCtx);
      const h = new Graphics(this.houseCtx);
      const w = new Graphics(this.workCtx);
      b.x = h.x = w.x = off;
      this.ground.addChild(b, h);
      this.work.addChild(w);
      const l = new Container();
      l.x = off;
      this.labels.addChild(l);
      return l;
    });
  }

  update(cities: CityView[], tileOwner: Int16Array, camps: readonly number[] = [], villages: readonly number[] = []): void {
    const map = this.map;
    if (!map) return;
    this.drawBorders(map, tileOwner);
    this.houseCtx.clear();
    for (const c of cities) {
      // Fortifications in both views (the aerial image draws no walls); back half behind the houses.
      if (c.walls) this.drawWalls(map, c, true);
      if (!this.detailed) this.drawHouses(map, c);
      if (c.walls) this.drawWalls(map, c, false);
    }
    for (const t of camps) this.drawCamp(map, t);
    for (const t of villages) this.drawVillage(map, t);
    this.prodLabels = [];
    const theme = cityPlateTheme();
    for (const copy of this.labelCopies) {
      copy.removeChildren().forEach((ch) => ch.destroy({ children: true }));
      for (const c of cities) {
        copy.addChild(this.banner(map, c, theme));
        const prod = this.production(map, c, theme);
        if (prod) {
          prod.visible = c.id !== this.focusId;
          copy.addChild(prod);
          this.prodLabels.push({ id: c.id, box: prod });
        }
      }
    }
  }

  /** Show yields and worked tiles of an own city (null = hide). */
  setFocus(city: CityView | null): void {
    // While the city is open the city window shows the production – hide this city's map plate.
    this.focusId = city?.id ?? -1;
    for (const p of this.prodLabels) p.box.visible = p.id !== this.focusId;
    const g = this.workCtx;
    g.clear();
    const map = this.map;
    if (!map || !city?.own) return;
    const worked = new Set(city.own.worked);
    const locked = new Set(city.own.locked);
    for (const t of [city.tile, ...city.own.workable]) {
      const p = tileCenter(map, t);
      const g0 = tileGround(map, t);
      const poly = tileOutline(g0.x, g0.y);
      // The city tile is always worked and gets no frame.
      if (locked.has(t)) g.poly(poly).stroke({ width: 3, color: 0xffd54a });
      else if (worked.has(t)) g.poly(poly).stroke({ width: 2.5, color: 0xffffff, alpha: 0.95 });
      else if (t !== city.tile) g.poly(poly).fill({ color: 0x000000, alpha: 0.28 });
      this.pips(g, map, t, p.x, p.y, t === city.tile || worked.has(t));
    }
  }

  private pips(g: GraphicsContext, map: GameMap, t: number, x: number, y: number, active: boolean): void {
    const yv = tileYields(map, t);
    const rows: [number, number][] = [
      [yv.food, 0x7bd35a],
      [yv.prod, 0xe0913f],
      [yv.trade, 0xf2c230],
    ].filter(([n]) => n > 0) as [number, number][];
    if (!rows.length) return;
    const alpha = active ? 1 : 0.6;
    const h = rows.length * 6 + 4;
    const w = Math.max(...rows.map(([n]) => Math.min(n, 6))) * 6 + 4;
    g.roundRect(x - w / 2, y - h / 2, w, h, 3).fill({ color: 0x0b1220, alpha: 0.6 * alpha });
    rows.forEach(([n, color], k) => {
      const count = Math.min(n, 6);
      const ry = y - h / 2 + 5 + k * 6;
      for (let i = 0; i < count; i++) {
        g.circle(x - ((count - 1) * 6) / 2 + i * 6, ry, 2.3).fill({ color, alpha });
      }
    });
  }

  private drawBorders(map: GameMap, owner: Int16Array): void {
    const g = this.borderCtx;
    g.clear();
    for (let i = 0; i < owner.length; i++) {
      const o = owner[i];
      if (o < 0) continue;
      const color = playerColor(o);
      const p = tileGround(map, i);
      // Detailed view: only a hint of territory color so the aerial image doesn't look tinted.
      g.poly(tileOutline(p.x, p.y)).fill({ color, alpha: this.detailed ? 0.06 : 0.13 });
      for (let d = 0; d < 6; d++) {
        const n = neighborOf(map, i, d);
        if (n >= 0 && owner[n] === o) continue;
        const [a, b] = EDGE_CORNERS[d];
        const l = groundLine(p.x + CORNER_X[a] * BORDER_INSET, p.y + CORNER_Y[a] * BORDER_INSET,
          p.x + CORNER_X[b] * BORDER_INSET, p.y + CORNER_Y[b] * BORDER_INSET);
        g.moveTo(l[0], l[1]);
        for (let k = 2; k < l.length; k += 2) g.lineTo(l[k], l[k + 1]);
        g.stroke({ width: 3, color, alpha: 0.9, cap: 'round', join: 'round' });
      }
    }
  }

  /** A few houses – more as the city grows. */
  private drawHouses(map: GameMap, c: CityView): void {
    const g = this.houseCtx;
    const p = tileCenter(map, c.tile);
    const count = Math.min(3 + c.size, 9);
    const spots: [number, number][] = [
      [0, -2], [-11, 1], [11, 1], [-5, 7], [6, 8], [-15, -5], [15, -5], [0, -10], [-2, 12],
    ];
    const houses = spots.slice(0, count).sort((a, b) => a[1] - b[1]);
    houses.forEach(([dx, dy], k) => {
      const x = p.x + dx;
      const y = p.y + dy * 0.8;
      const wall = shade(0xd9cbb0, 0.9 + hash2(c.tile, k, 3) * 0.2);
      const roof = k === 0 && c.capital ? 0xd4a72c : shade(0xa4432f, 0.85 + hash2(k, c.tile, 4) * 0.3);
      g.rect(x - 5, y - 6, 10, 7).fill(wall);
      g.rect(x + 1, y - 6, 4, 7).fill(shade(wall, 0.8));
      g.poly([x - 6.5, y - 6, x, y - 12, x + 6.5, y - 6]).fill(roof);
    });
  }

  /**
   * Ring around the city: palisade = wooden stakes with a gate gap, castle = stone wall with towers.
   * `back` draws the half behind the city center (before the houses), otherwise the front half.
   */
  private drawWalls(map: GameMap, c: CityView, back: boolean): void {
    const g = this.houseCtx;
    const p = tileCenter(map, c.tile);
    const cx = p.x;
    const cy = p.y + 2;
    const rx = 22;
    const ry = 13.5;
    const gate = Math.PI / 2; // front (towards the viewer)
    const inHalf = (a: number) => (Math.sin(a) < 0) === back;
    if (c.walls >= 2) {
      const N = 32;
      const h = 6;
      const at = (k: number) => (k / N) * Math.PI * 2;
      for (let k = 0; k < N; k++) {
        const a0 = at(k);
        const a1 = at(k + 1);
        const am = (a0 + a1) / 2;
        if (!inHalf(am)) continue;
        if (Math.abs(Math.atan2(Math.sin(am - gate), Math.cos(am - gate))) < 0.2) continue;
        const x0 = cx + rx * Math.cos(a0), y0 = cy + ry * Math.sin(a0);
        const x1 = cx + rx * Math.cos(a1), y1 = cy + ry * Math.sin(a1);
        // Lit from the upper left: front faces lighter, inner (back) faces darker.
        const tone = shade(0xa8a294, back ? 0.72 : 0.95 + 0.1 * Math.cos(am));
        g.poly([x0, y0, x1, y1, x1, y1 - h, x0, y0 - h]).fill(tone);
        if (k % 2 === 0) g.poly([x0, y0 - h, x1, y1 - h, x1, y1 - h - 2, x0, y0 - h - 2]).fill(shade(tone, 1.08));
      }
      for (const a of [gate - 0.32, gate + 0.32, gate + Math.PI * 0.75, gate - Math.PI * 0.75, gate + Math.PI]) {
        if (!inHalf(a)) continue;
        const x = cx + rx * Math.cos(a);
        const y = cy + ry * Math.sin(a);
        g.rect(x - 3.5, y - 11, 7, 11).fill(0xb5ae9e);
        g.rect(x + 0.5, y - 11, 3, 11).fill(0x8f897b);
        for (const dx of [-3.5, -0.5, 2.5]) g.rect(x + dx, y - 13, 1.6, 2).fill(0xb5ae9e);
      }
      return;
    }
    const N = 40;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      if (!inHalf(a)) continue;
      if (Math.abs(Math.atan2(Math.sin(a - gate), Math.cos(a - gate))) < 0.22) continue;
      const x = cx + rx * Math.cos(a);
      const y = cy + ry * Math.sin(a);
      const wood = shade(0x8a5a2e, (back ? 0.75 : 1) * (0.88 + hash2(c.tile, k, 7) * 0.24));
      const top = y - 7 - hash2(k, c.tile, 8) * 1.5;
      g.rect(x - 1.4, top, 2.8, y - top).fill(wood);
      g.poly([x - 1.4, top, x, top - 2.2, x + 1.4, top]).fill(shade(wood, 1.15));
    }
  }

  /** Raider camp: tents around a fire with a black flag. */
  private drawCamp(map: GameMap, tile: number): void {
    const g = this.houseCtx;
    const p = tileCenter(map, tile);
    for (const [dx, dy] of [[-10, 2], [9, 3], [0, -5]] as const) {
      const x = p.x + dx;
      const y = p.y + dy;
      g.poly([x - 7, y + 4, x, y - 7, x + 7, y + 4]).fill(0x8a6a44);
      g.poly([x, y - 7, x + 7, y + 4, x, y + 4]).fill(0x6b5234);
    }
    g.circle(p.x, p.y + 6, 2.5).fill(0xf08a2a);
    g.rect(p.x + 14, p.y - 18, 1.6, 18).fill(0x2b2116);
    g.poly([p.x + 15.6, p.y - 18, p.x + 26, p.y - 15, p.x + 15.6, p.y - 12]).fill(0x111114);
  }

  /** Tribal village: round thatched huts behind a low fence, with a wisp of smoke. */
  private drawVillage(map: GameMap, tile: number): void {
    const g = this.houseCtx;
    const p = tileCenter(map, tile);
    // Back to front so the nearer huts overlap the farther ones.
    for (const [dx, dy, r] of [[-7, -4, 5.5], [8, -3, 5], [0, 4, 6.5]] as const) {
      const x = p.x + dx;
      const y = p.y + dy;
      const light = 0.9 + hash2(tile, dx + 20, 11) * 0.2;
      g.rect(x - r, y - r * 0.5, r * 2, r * 0.9).fill(shade(0xb98a55, light)); // clay wall
      g.poly([x - r - 1.5, y - r * 0.45, x, y - r * 1.9, x + r + 1.5, y - r * 0.45]).fill(shade(0xd9b45a, light)); // thatch
      g.poly([x, y - r * 1.9, x + r + 1.5, y - r * 0.45, x, y - r * 0.45]).fill(shade(0xb8923e, light));
      g.rect(x - 1.2, y - r * 0.05, 2.4, r * 0.45).fill(0x4a3220); // door
    }
    // Low fence in front
    for (let k = -3; k <= 3; k++) g.rect(p.x + k * 4 - 0.7, p.y + 9, 1.4, 4).fill(0x7a5530);
    g.rect(p.x - 13, p.y + 10, 26, 1.2).fill(0x7a5530);
    // Smoke from the hearth
    g.circle(p.x + 9, p.y - 14, 2.2).fill({ color: 0xdedede, alpha: 0.55 });
    g.circle(p.x + 11, p.y - 18, 2.8).fill({ color: 0xdedede, alpha: 0.4 });
  }

  private banner(map: GameMap, c: CityView, theme: CityPlateTheme): Container {
    const p = tileCenter(map, c.tile);
    const box = new Container();
    const color = playerColor(c.owner);
    const name = new BitmapText({
      text: c.capital ? `★ ${c.name}` : c.name,
      style: { fontFamily: theme.displayFont, fontSize: 13 * theme.textScale, fill: theme.heading, fontWeight: 'bold' },
    });
    // Size number light on dark player colors, dark on light ones (contrast, accessibility)
    const size = new BitmapText({
      text: String(c.size),
      style: { fontFamily: 'system-ui', fontSize: 11 * theme.textScale, fill: 0xffffff, fontWeight: 'bold' },
    });
    size.tint = inkColor(color);
    const own = c.own;
    const starving = (own?.report.surplus ?? 0) < 0;
    const growth = own ? new BitmapText({
      text: String(own.turnsToGrow ?? (starving ? '!' : '–')),
      style: {
        fontFamily: 'system-ui', fontSize: 11 * theme.textScale, fontWeight: 'bold',
        fill: starving ? theme.danger : own.turnsToGrow === null ? theme.muted : theme.gold,
      },
    }) : null;
    // Own city connected to the capital (trade network): chain link after the name.
    const linked = !c.capital && !!c.own?.connected;
    const badgeWidth = Math.max(16, size.width + 8);
    const badgeHeight = Math.max(15, size.height + 2);
    const h = Math.ceil(Math.max(name.height, badgeHeight, growth?.height ?? 0) + 6);
    const nameOffset = badgeWidth + 9;
    const growthWidth = growth ? Math.ceil(growth.width) + 12 : 0;
    const w = Math.ceil(name.width + nameOffset + (linked ? 22 : 8) + growthWidth);
    const bg = plate(w, h, theme, c.capital ? theme.gold : theme.edge);
    bg.roundRect(-w / 2 + 3, -badgeHeight / 2, badgeWidth, badgeHeight, 4).fill(color);
    if (linked) {
      const lx = w / 2 - growthWidth - 11;
      bg.roundRect(lx - 5.5, -2.5, 6.5, 5, 2.5).stroke({ width: 1.4, color: theme.gold });
      bg.roundRect(lx - 1, -2.5, 6.5, 5, 2.5).stroke({ width: 1.4, color: theme.gold });
    }
    size.anchor.set(0.5);
    size.position.set(-w / 2 + 3 + badgeWidth / 2, 0);
    name.anchor.set(0, 0.5);
    name.position.set(-w / 2 + nameOffset, 0);
    box.addChild(bg, size, name);
    if (growth) {
      const divider = w / 2 - growthWidth;
      bg.moveTo(divider, -5).lineTo(divider, 5).stroke({ width: 1, color: theme.edge });
      growth.anchor.set(1, 0.5);
      growth.position.set(w / 2 - 6, 0);
      box.addChild(growth);
    }
    // Above the unit badge so both stay readable.
    box.position.set(p.x, p.y - 34 - h / 2);
    return box;
  }

  /** Own cities: current item with a progress bar below the city (not while the city is open). */
  private production(map: GameMap, c: CityView, theme: CityPlateTheme): Container | null {
    const o = c.own;
    if (!o) return null;
    const p = tileCenter(map, c.tile);
    const box = new Container();
    const item = o.producing;
    // Conversions never finish: no turn count.
    const finite = !!item && item.item.kind !== 'process';
    // No build order: a small gold hint instead of a full production plate.
    const idle = !item;
    const label = new BitmapText({
      text: item ? buildItemName(item.item) : t('map.nothingToBuild'),
      style: { fontFamily: 'system-ui', fontSize: (idle ? 9 : 11) * theme.textScale, fill: item ? theme.text : theme.gold, fontWeight: 'bold' },
    });
    const turns = finite ? new BitmapText({
      text: String(o.turnsToBuild ?? '–'),
      style: { fontFamily: 'system-ui', fontSize: 11 * theme.textScale, fill: theme.muted },
    }) : null;
    const rowHeight = Math.ceil(Math.max(label.height, turns?.height ?? 0) + (idle ? 3 : 7));
    const h = rowHeight + (finite ? 6 : 0);
    const w = idle
      ? Math.ceil(label.width + 10)
      : Math.max(60, Math.ceil(label.width + (turns ? turns.width + 12 : 0) + 14));
    const bg = plate(w, h, theme, item ? theme.edge : theme.gold);
    const rowY = (rowHeight - h) / 2;
    if (turns) {
      const divider = w / 2 - turns.width - 13;
      bg.moveTo(divider, rowY - 5).lineTo(divider, rowY + 5).stroke({ width: 1, color: theme.edge });
      turns.anchor.set(1, 0.5);
      turns.position.set(w / 2 - 7, rowY);
    }
    if (finite) {
      const frac = Math.max(0, Math.min(1, o.prodStored / Math.max(1, item.cost)));
      const trackWidth = w - 14;
      bg.roundRect(-trackWidth / 2, h / 2 - 7, trackWidth, 3, 1.5).fill(theme.line);
      if (frac > 0) bg.roundRect(-trackWidth / 2, h / 2 - 7, trackWidth * frac, 3, 1.5).fill(theme.gold);
    }
    label.anchor.set(turns ? 0 : 0.5, 0.5);
    label.position.set(turns ? -w / 2 + 7 : 0, rowY);
    box.addChild(bg, label);
    if (turns) box.addChild(turns);
    box.position.set(p.x, p.y + 12 + h / 2);
    return box;
  }

  destroy(): void {
    this.borderCtx.destroy();
    this.houseCtx.destroy();
    this.workCtx.destroy();
  }
}
