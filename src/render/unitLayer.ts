import { BitmapText, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { track } from '../diag/diag';
import type { UnitView } from '../protocol';
import { Orders } from '../sim/game';
import type { GameMap } from '../sim/map';
import { UNIT_TYPES } from '../sim/rules/units';
import { DEFAULT_FACING, facingBetween } from './facing';
import { FIGURE_ANCHOR_X, FIGURE_ANCHOR_Y, FigureAtlas, type FigureTextures } from './figureAtlas';
import { ICON_CELL, type UnitAtlas } from './icons';
import { inkOn, playerColor } from './palette';
import { centerX, centerY, liftOf, TILT, worldSize } from './projection';
import { DEFAULT_FIGURE_STYLE, type FigureStyle } from './unitFigureStyle';
import type { UnitStyle } from './unitAppearance';
import { unitFigure } from './unitFigures';
import { LiveUnitFigures, type LiveFigure } from './liveUnitFigures';
import { travelFraction, WALK_CYCLE_DISTANCE, type FigureAction } from './figureMotion';
export type { UnitStyle } from './unitAppearance';

/** Diameter of a unit badge in world pixels. */
export const TOKEN_SIZE = 30;
/** The badge floats slightly above the tile center (billboard). */
export const TOKEN_RAISE = 13;
/** Duration of an animation step (setting "Animations": fast/normal/off). */
let STEP_MS = 2400;
export function setAnimationSpeed(speed: 'fast' | 'normal' | 'off'): void {
  STEP_MS = speed === 'fast' ? 220 : speed === 'off' ? 0 : 2400;
}

export function tokenPos(map: GameMap, tile: number): { x: number; y: number } {
  const c = tile % map.width;
  const r = (tile / map.width) | 0;
  return { x: centerX(c, r), y: centerY(r) - liftOf(map, tile) - TOKEN_RAISE };
}

interface Animation {
  action: 'move' | 'attack';
  unit: UnitView;
  points: { x: number; y: number }[];
  distances: number[];
  stride: number;
  /** Facing per path segment. */
  facings: number[];
  start: number;
  delay: number;
  started: boolean;
  tokens: Container[];
}

/** Sprites of a low-poly figure whose image is swapped when it turns during the animation. */
interface FigureSprites {
  base: Sprite;
  team: Sprite;
  textures: FigureTextures;
  facing: number;
}
const figureSprites = new WeakMap<Container, FigureSprites>();
const liveFigures = new WeakMap<Container, { figure: LiveFigure; facing: number }>();
interface SelectionDecoration { id:number; underlay:Container; ring?:Graphics; source?:Sprite; halos:Sprite[] }
const selections=new WeakMap<Container,SelectionDecoration>();

/**
 * Units as classic sprites, live detailed meshes, or badges. Stacked units show the
 * most important unit plus a count. Movements are animated along the path.
 */
export class UnitLayer {
  readonly root = new Container();
  /** Above the city names: the selected unit, so a name plate never hides it. */
  readonly top = new Container();
  private copies: Container[] = [];
  private topCopies: Container[] = [];
  /** Normal and top copies – both share the wrap offsets. */
  private get layers(): Container[] {
    return [...this.copies, ...this.topCopies];
  }
  private animations: Animation[] = [];
  private readonly pendingAttacks = new Map<number, { from: number; target: number }>();
  private idleLive: { figure: LiveFigure; facing: number; action: FigureAction }[] = [];
  private readonly liveModels = new LiveUnitFigures();
  private lastIdleTick = -Infinity;
  private viewLeft = -Infinity;
  private viewTop = -Infinity;
  private viewRight = Infinity;
  private viewBottom = Infinity;
  private map: GameMap | null = null;
  private units: UnitView[] = [];
  private human = 0;
  private selected = -1;
  private zoom = 1;
  private readonly silhouettes=new Map<Texture,Texture>();

  private silhouette(texture:Texture):Texture {
    let result=this.silhouettes.get(texture);
    if(!result) {
      result=track('Selected figure silhouette',()=>{
        const canvas=document.createElement('canvas'),frame=texture.frame;
        canvas.width=frame.width;canvas.height=frame.height;
        const context=canvas.getContext('2d')!;
        context.drawImage(texture.source.resource as CanvasImageSource,frame.x,frame.y,frame.width,frame.height,0,0,frame.width,frame.height);
        context.globalCompositeOperation='source-in';context.fillStyle='#ffffff';context.fillRect(0,0,frame.width,frame.height);
        return Texture.from(canvas);
      });
      this.silhouettes.set(texture,result);
    }
    return result;
  }
  private style: UnitStyle = 'badge';
  private get stepMs(): number {
    return this.style === 'detailed' || STEP_MS === 0 ? STEP_MS : STEP_MS < 300 ? 60 : 140;
  }
  /** Low-poly figures, only created when switching to this style. */
  private figures: FigureAtlas | null = null;
  private cultures: ReadonlyMap<number, FigureStyle> = new Map();

  setCultures(cultures: ReadonlyMap<number, FigureStyle>): void {
    this.cultures = cultures;
  }
  setQuality(quality: number): void { this.liveModels.setQuality(quality); }
  setZoom(zoom:number):void {
    if(zoom===this.zoom) return;
    this.zoom=zoom;
    for(const copy of this.layers) for(const token of copy.children) this.decorateSelection(token as Container);
  }
  /** Conservative figure/HUD bounds in world pixels, including all wrap copies. */
  cull(left: number, top: number, right: number, bottom: number): void {
    this.viewLeft = left; this.viewTop = top; this.viewRight = right; this.viewBottom = bottom;
    for (const copy of this.layers) for (const token of copy.children) {
      token.visible = token.x + copy.x + 42 >= left && token.x + copy.x - 42 <= right
        && token.y + 24 >= top && token.y - 72 <= bottom;
    }
  }
  /** Facing per unit (from the last movement). */
  private readonly facing = new Map<number, number>();
  /** Close zoom: figures from the sharp sheets (FigureAtlas.sharp). */
  private sharpFigures = false;
  /** Image pixels per figure unit of the sharp sheets (set by the renderer before the figures are created). */
  sharpScale = 4;
  /** A sharp sheet became ready and the units were redrawn – the renderer marks the frame dirty. */
  onRedraw: () => void = () => {};

  constructor(private readonly atlas: UnitAtlas) {
    for (const layer of [this.root, this.top]) {
      layer.eventMode = 'none';
      layer.interactiveChildren = false;
    }
  }

  setMap(map: GameMap, offsets: number[]): void {
    this.map = map;
    this.units = [];
    this.selected = -1;
    this.facing.clear();
    this.cultures = new Map();
    this.animations = [];
    this.pendingAttacks.clear();
    this.idleLive = [];
    this.root.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.top.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.liveModels.destroy();
    for(const texture of this.silhouettes.values()) texture.destroy(true);
    this.silhouettes.clear();
    this.copies = offsets.map((off) => {
      const c = new Container();
      c.x = off;
      this.root.addChild(c);
      return c;
    });
    this.topCopies = offsets.map((off) => {
      const c = new Container();
      c.x = off;
      this.top.addChild(c);
      return c;
    });
  }

  /**
   * New unit list; moves = paths to animate. Returns the animation duration in ms.
   * sequential: own units move one after another (automatic moves at the turn change), foreign ones simultaneously.
   */
  setUnits(units: UnitView[], human: number, moves: { unit: number; steps: number[] }[], now: number, sequential = false): number {
    this.units = units;
    this.human = human;
    this.finishAnimations();
    const stepMs = this.stepMs;
    let longest = 0;
    let queued = 0; // start delay for the next own move
    if (this.map) {
      for (const m of moves) {
        const u = units.find((x) => x.id === m.unit);
        if (!u || m.steps.length < 2) continue;
        const facings = m.steps.slice(1).map((t, i) => facingBetween(this.map!, m.steps[i], t));
        this.facing.set(u.id, facings[facings.length - 1]);
        if (STEP_MS === 0) continue;
        const points = m.steps.map((t) => tokenPos(this.map!, t));
        if (this.map.wrapX) {
          const width = worldSize(this.map).width;
          for (let i = 1; i < points.length; i++) points[i].x -= Math.round((points[i].x - points[i - 1].x) / width) * width;
        }
        const distances = [0];
        for (let i = 1; i < points.length; i++) distances.push(distances[i - 1]
          + Math.hypot(points[i].x - points[i - 1].x, (points[i].y - points[i - 1].y) / TILT));
        const stride = this.style === 'detailed' && unitFigure(UNIT_TYPES[u.type].key,
          this.cultures.get(u.owner) ?? DEFAULT_FIGURE_STYLE).shadow === 6 ? WALK_CYCLE_DISTANCE * 1.55 : 30;
        const tokens = this.copies.map((copy) => {
          const t = this.makeToken(u, 1, facings[0], 'move');
          t.position.set(points[0].x, points[0].y);
          copy.addChild(t);
          return t;
        });
        const duration = (m.steps.length - 1) * stepMs;
        const delay = sequential && u.owner === human ? queued : 0;
        if (sequential && u.owner === human) queued += duration + Math.min(stepMs, 120);
        this.animations.push({ action: 'move', unit: u, points, distances, stride, facings, start: now + delay, delay, started: false, tokens });
        longest = Math.max(longest, delay + duration);
      }
      for (const [id, combat] of this.pendingAttacks) {
        const unit = units.find((u) => u.id === id);
        if (this.style !== 'detailed' || !unit || STEP_MS === 0 || this.animations.some((a) => a.unit.id === id)) continue;
        const facing = facingBetween(this.map, combat.from, combat.target);
        const point = tokenPos(this.map, unit.tile);
        const tokens = this.copies.map((copy) => {
          const token = this.makeToken(unit, 1, facing, 'attack');
          token.position.set(point.x, point.y);
          copy.addChild(token);
          return token;
        });
        this.animations.push({ action: 'attack', unit, points: [point, point], distances: [0, 0], stride: 1,
          facings: [facing], start: now, delay: 0, started: false, tokens });
        longest = Math.max(longest, Math.min(stepMs, 800) * 1.25);
      }
    }
    this.pendingAttacks.clear();
    this.rebuild();
    // The clock starts on the first rendered tick, after cold baking and HUD updates have finished.
    return longest;
  }

  /** Switch appearance immediately and release the previous style's render resources. */
  setStyle(style: UnitStyle): void {
    if (style === this.style) return;
    this.finishAnimations();
    this.figures?.destroy();
    this.figures = null;
    this.style = style;
    if (style === 'lowpoly') {
      this.figures ??= new FigureAtlas(this.sharpScale, () => {
        if (this.style === 'badge') return;
        this.rebuild();
        this.onRedraw();
      }, style);
    }
    this.rebuild();
  }

  /** Close zoom on/off: sharp figures (rendered on demand for the types on the map). */
  setSharp(on: boolean): void {
    if (on === this.sharpFigures) return;
    this.sharpFigures = on;
    if (this.style === 'lowpoly') this.rebuild();
  }

  private figureTextures(unit: UnitView): FigureTextures {
    const style = this.cultures.get(unit.owner) ?? DEFAULT_FIGURE_STYLE;
    return this.sharpFigures ? this.figures!.sharp(unit.type, style) : this.figures!.get(unit.type, style);
  }

  setSelected(unitId: number): void {
    if (unitId === this.selected) return;
    this.selected = unitId;
    for(const a of this.animations) for(const token of a.tokens) this.decorateSelection(token);
    this.rebuild();
  }

  get animating(): boolean {
    return this.animations.length > 0;
  }

  /** Idle breathing is visual only: it must never block turn progression or auto-end-turn. */
  get needsTick(): boolean { return this.animating || this.idleLive.length > 0; }

  noteCombat(from: number, target: number, attacker?: number): void {
    if (attacker !== undefined) {
      this.pendingAttacks.set(attacker, { from, target });
      return;
    }
    const stack = this.units.filter((u) => u.tile === from);
    if (stack.length) this.pendingAttacks.set(this.representative(stack).id, { from, target });
  }

  private tickIdle(now: number): boolean {
    if (STEP_MS === 0) {
      const hadIdle = this.idleLive.length > 0;
      if (hadIdle) this.rebuild();
      return hadIdle;
    }
    if (now - this.lastIdleTick < 1000 / 30) return false;
    this.lastIdleTick = now;
    const phase = now / (STEP_MS < 300 ? 2080 : 3040);
    let changed = false;
    for (const live of this.idleLive) if (live.figure.mesh.parent?.visible) {
      live.figure.pose(live.action, live.action === 'work' ? now / (STEP_MS < 300 ? 1400 : 2400) : phase, live.facing);
      changed = true;
    }
    return changed;
  }

  /** Advance animations; true while something is still running. */
  tick(now: number): boolean {
    if (!this.animations.length) return this.tickIdle(now);
    if (STEP_MS === 0) {
      this.finishAnimations();
      this.rebuild();
      return true;
    }
    let done = false;
    const stepMs = this.stepMs;
    for (let i = 0; i < this.animations.length; i++) {
      const a = this.animations[i];
      if (!a.started) { a.start = now + a.delay; a.started = true; }
      const duration = a.action === 'attack' ? Math.min(stepMs, 800) * 1.25 : (a.points.length - 1) * stepMs;
      const elapsed = Math.max(0, now - a.start);
      const t = (a.points.length - 1) * (a.action === 'move' && this.style === 'detailed'
        ? travelFraction(elapsed / duration) : elapsed / duration);
      // Retire each arrival independently: longer and queued moves must not keep it walking in place.
      if (t >= a.points.length - 1) {
        for (const token of a.tokens) token.destroy({ children: true });
        this.animations.splice(i--, 1);
        done = true;
        continue;
      }
      const k = Math.min(a.points.length - 1, Math.floor(t));
      const f = k >= a.points.length - 1 ? 0 : t - k;
      const p0 = a.points[k];
      const p1 = a.points[Math.min(k + 1, a.points.length - 1)];
      const facing = a.facings[Math.min(k, a.facings.length - 1)];
      for (const tok of a.tokens) {
        tok.position.set(p0.x + (p1.x - p0.x) * f, p0.y + (p1.y - p0.y) * f);
        const live = liveFigures.get(tok);
        if (live) {
          const phase = a.action === 'attack' ? t : (a.distances[k] + (a.distances[k + 1] - a.distances[k]) * f) / a.stride;
          const weight = a.action === 'move' ? Math.max(0, Math.min(1, elapsed / Math.min(180, stepMs * 0.15),
            (duration - elapsed) / Math.min(220, stepMs * 0.18))) : 1;
          const previous = a.facings[Math.max(0, Math.min(k - 1, a.facings.length - 1))];
          const turn = ((facing - previous + 9) % 6) - 3;
          const heading = k > 0 && k < a.points.length - 1 ? previous + turn * Math.min(1, f * stepMs / 120) : facing;
          live.figure.pose(a.action, phase, heading, weight);
        }
        const fig = figureSprites.get(tok);
        if (fig && this.figures) {
          const tex = fig.textures;
          fig.base.texture = tex.base[facing];
          fig.team.texture = tex.team[facing];
          fig.base.scale.set(tex.scale);
          fig.team.scale.set(tex.scale);
          const selection=selections.get(tok);
          if(selection?.halos.length) for(const halo of selection.halos) { halo.texture=this.silhouette(fig.base.texture);halo.scale.copyFrom(fig.base.scale); }
        }
      }
    }
    if (done) this.rebuild();
    this.tickIdle(now);
    return true;
  }

  private finishAnimations(): void {
    for (const a of this.animations) for (const t of a.tokens) t.destroy({ children: true });
    this.animations = [];
  }

  destroy(): void {
    this.finishAnimations();
    this.root.removeChildren().forEach((copy) => copy.destroy({ children: true }));
    this.top.removeChildren().forEach((copy) => copy.destroy({ children: true }));
    this.figures?.destroy();
    this.liveModels.destroy();
    for(const texture of this.silhouettes.values()) texture.destroy(true);
    this.silhouettes.clear();
  }

  private rebuild(): void {
    const map = this.map;
    if (!map) return;
    this.idleLive = [];
    for (const copy of this.layers) {
      for (const child of copy.removeChildren()) {
        if (!this.animations.some((a) => a.tokens.includes(child as Container))) child.destroy({ children: true });
      }
    }
    const animating = new Set(this.animations.map((a) => a.unit.id));
    const stacks = new Map<number, UnitView[]>();
    for (const u of this.units) {
      if (animating.has(u.id)) continue;
      const s = stacks.get(u.tile);
      if (s) s.push(u);
      else stacks.set(u.tile, [u]);
    }
    // Sort back → front so nearer badges lie on top.
    const tiles = [...stacks.keys()].sort((a, b) => a - b);
    this.copies.forEach((copy, k) => {
      const top = this.topCopies[k];
      for (const tile of tiles) {
        const stack = stacks.get(tile)!;
        const shown = this.representative(stack);
        const token = this.makeToken(shown, stack.length);
        const p = tokenPos(map, tile);
        token.position.set(p.x, p.y);
        (shown.id === this.selected ? top : copy).addChild(token);
      }
      for (const a of this.animations) (a.unit.id === this.selected ? top : copy).addChild(a.tokens[k]);
    });
    const active = new Set<string>();
    for (const copy of this.layers) for (const token of copy.children) {
      const figure = figureSprites.get(token as Container);
      if (figure) active.add(figure.textures.key);
    }
    this.figures?.retain(active);
    this.liveModels.retain();
    const activeSilhouettes=new Set<Texture>();
    for(const copy of this.layers) for(const token of copy.children) for(const halo of selections.get(token as Container)?.halos??[]) activeSilhouettes.add(halo.texture);
    for(const [source,texture] of this.silhouettes) if(!activeSilhouettes.has(texture)) { texture.destroy(true);this.silhouettes.delete(source); }
    this.cull(this.viewLeft, this.viewTop, this.viewRight, this.viewBottom);
  }

  /** Which unit is shown on top of the stack: selected > waiting for orders > strongest. */
  private representative(stack: UnitView[]): UnitView {
    const sel = stack.find((u) => u.id === this.selected);
    if (sel) return sel;
    const ready = stack.find((u) => u.owner === this.human && u.moves > 0 && u.orders === Orders.None);
    if (ready) return ready;
    return stack.reduce((a, b) => (UNIT_TYPES[b.type].strength > UNIT_TYPES[a.type].strength ? b : a));
  }

  /** Low-poly figure or badge with symbol; the extra indicators are the same for both. */
  private decorateSelection(token:Container):void {
    const decoration=selections.get(token);if(!decoration) return;
    const selected=decoration.id===this.selected;
    liveFigures.get(token)?.figure.setSelected(selected,decoration.underlay);
    if(selected && !decoration.ring) {
      decoration.ring=new Graphics();decoration.underlay.addChildAt(decoration.ring,0);
    }
    if(decoration.ring) {
      decoration.ring.visible=selected;
      decoration.ring.clear().ellipse(0,TOKEN_RAISE-3,TOKEN_SIZE/2+3,(TOKEN_SIZE/2+3)*TILT)
        .stroke({width:2/this.zoom,color:0xffd54a,alpha:0.95});
    }
    if(selected && decoration.source && !decoration.halos.length) {
      for(let i=0;i<8;i++) {
        const halo=new Sprite(this.silhouette(decoration.source.texture));halo.anchor.copyFrom(decoration.source.anchor);
        halo.scale.copyFrom(decoration.source.scale);halo.tint=0xe4f2ff;halo.alpha=0.8;
        decoration.underlay.addChild(halo);decoration.halos.push(halo);
      }
    }
    for(let i=0;i<decoration.halos.length;i++) {
      const halo=decoration.halos[i];halo.visible=selected;
      halo.position.set(decoration.source!.x+Math.cos(i*Math.PI/4)*0.8/this.zoom,
        decoration.source!.y+Math.sin(i*Math.PI/4)*0.8/this.zoom);
    }
  }

  private makeToken(u: UnitView, count: number, facing = this.facing.get(u.id) ?? DEFAULT_FACING, action?: 'move' | 'attack'): Container {
    const at = this.atlas;
    const c = new Container();
    const underlay=new Container();c.addChild(underlay);
    const selection:SelectionDecoration={id:u.id,underlay,halos:[]};selections.set(c,selection);
    const scale = TOKEN_SIZE / ICON_CELL;
    if (this.style !== 'badge') {
      // Feet just above the tile center; below them a spot in the player color.
      const feet = TOKEN_RAISE - 3;
      const ground = new Sprite(at.ground);
      ground.anchor.set(0.5);
      ground.scale.set(TOKEN_SIZE / ICON_CELL, (TOKEN_SIZE * 0.36) / ICON_CELL);
      ground.position.set(0, feet);
      ground.tint = playerColor(u.owner);
      ground.alpha = 0.55;
      const appearance = this.cultures.get(u.owner) ?? DEFAULT_FIGURE_STYLE;
      if (this.style === 'detailed') {
        const figure = this.liveModels.create(unitFigure(UNIT_TYPES[u.type].key, appearance), playerColor(u.owner), facing);
        figure.mesh.position.set(0, feet);
        const resting: FigureAction = u.orders === Orders.Work && u.job ? 'work' : 'idle';
        figure.pose(action ?? resting, 0, facing);
        underlay.addChild(ground);c.addChild(figure.mesh);
        const live = { figure, facing };
        liveFigures.set(c, live);
        if (!action && u.id === this.selected && STEP_MS > 0) this.idleLive.push({ ...live, action: resting });
      } else {
        const tex = this.figureTextures(u);
        const base = new Sprite(tex.base[facing]);
        const team = new Sprite(tex.team[facing]);
        for (const s of [base, team]) {
          s.anchor.set(FIGURE_ANCHOR_X, FIGURE_ANCHOR_Y);
          s.scale.set(tex.scale);
          s.position.set(0, feet);
        }
        team.tint = playerColor(u.owner);
        underlay.addChild(ground);c.addChild(base, team);selection.source=base;
        figureSprites.set(c, { base, team, textures: tex, facing });
      }
    } else {
      const disc = new Sprite(at.disc);
      disc.anchor.set(0.5);
      disc.scale.set(scale);
      disc.tint = playerColor(u.owner);
      // Symbol light on dark player colors, dark on light ones (contrast, accessibility)
      const icon = new Sprite((inkOn(playerColor(u.owner)) === 'dark' ? at.typesDark : at.types)[u.type]);
      icon.anchor.set(0.5);
      icon.scale.set(scale * 0.95);
      c.addChild(disc, icon);
      selection.source=disc;
    }

    if (u.orders === Orders.Fortify || u.orders === Orders.Sentry) {
      const sh = new Sprite(at.shield);
      sh.anchor.set(0.5);
      sh.scale.set(scale * 0.45);
      sh.position.set(-TOKEN_SIZE * 0.38, TOKEN_SIZE * 0.36);
      // Sentry: light blue shield (fortified, but watchful)
      if (u.orders === Orders.Sentry) sh.tint = 0x8ecbf0;
      c.addChild(sh);
    }
    if (u.owner === this.human) {
      // Movement indicator: green = full movement, yellow = partial, gray = none.
      const dot = new Sprite(at.dot);
      dot.anchor.set(0.5);
      dot.scale.set(scale * 0.26);
      dot.position.set(-TOKEN_SIZE * 0.4, -TOKEN_SIZE * 0.38);
      dot.tint = u.moves <= 0 ? 0x6b7280 : u.moves >= u.maxMoves ? 0x3ddc6a : 0xf2c230;
      c.addChild(dot);
    }
    if (u.hp < 100) {
      // Hit points as a small bar below the badge.
      const w = TOKEN_SIZE * 0.8;
      const bar = new Graphics();
      const color = u.hp > 60 ? 0x3ddc6a : u.hp > 30 ? 0xf2c230 : 0xef5b4b;
      bar.rect(-w / 2, TOKEN_SIZE * 0.52, w, 3.5).fill({ color: 0x0b0f18, alpha: 0.85 });
      bar.rect(-w / 2, TOKEN_SIZE * 0.52, (w * Math.max(0, u.hp)) / 100, 3.5).fill(color);
      c.addChild(bar);
    }
    if (u.awardChoices.length) {
      // Award available: small golden star.
      const star = new BitmapText({ text: '★', style: { fontFamily: 'Arial', fontSize: 12, fill: 0xffd54a } });
      star.anchor.set(0.5);
      star.position.set(TOKEN_SIZE * 0.42, TOKEN_SIZE * 0.34);
      c.addChild(star);
    }
    if (count > 1) {
      const bg = new Sprite(at.dot);
      bg.anchor.set(0.5);
      bg.scale.set(scale * 0.42);
      bg.tint = 0x10151f;
      bg.position.set(TOKEN_SIZE * 0.42, -TOKEN_SIZE * 0.36);
      const txt = new BitmapText({
        text: count > 9 ? '9+' : String(count),
        style: { fontFamily: 'Arial', fontSize: 10, fill: 0xffffff, fontWeight: 'bold' },
      });
      txt.anchor.set(0.5);
      txt.position.copyFrom(bg.position);
      c.addChild(bg, txt);
    }
    this.decorateSelection(c);
    return c;
  }
}
