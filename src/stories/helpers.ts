import indexHtml from 'virtual:index-html';
import { GameRenderer } from '../render/renderer';
import type { GameMap } from '../sim/map';

const indexDoc = new DOMParser().parseFromString(indexHtml, 'text/html');

/** Markup der Elemente mit diesen IDs aus index.html – Stories bleiben so mit dem Spiel im Gleichklang. */
export function fromIndex(...ids: string[]): string {
  return ids
    .map((id) => {
      const el = indexDoc.getElementById(id);
      if (!el) throw new Error(`#${id} fehlt in index.html`);
      return el.outerHTML;
    })
    .join('\n');
}

/**
 * Bühne für eine Story: legt das Markup (z. B. `<aside id="citypanel">`) sofort ins Dokument,
 * denn die Panels holen sich ihr Element im Konstruktor per ID.
 */
export function stage(ctx: { canvasElement: HTMLElement }, html: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  ctx.canvasElement.replaceChildren(wrap);
  return wrap;
}

/** Laufender Renderer der vorigen Story – beim Wechsel abbauen (WebGL-Kontexte sind begrenzt). */
let current: GameRenderer | null = null;

/**
 * Pixi-Bühne: der echte Spielrenderer auf voller Fläche, mit aufgedeckter Karte.
 * `setup` bekommt den Renderer, sobald er bereit ist (Städte, Einheiten, Kamera setzen).
 */
export function pixiStage(
  ctx: { canvasElement: HTMLElement },
  map: GameMap,
  setup: (r: GameRenderer) => void,
  opts: { detailed?: boolean } = {},
): HTMLElement {
  current?.destroy();
  current = null;
  const host = stage(ctx, '<div id="game"></div>').firstElementChild as HTMLElement;
  const r = new GameRenderer(host, { onHover() {}, onClick() {}, onRightClick() {}, onFrame() {} });
  current = r;
  void r.init().then(() => {
    if (current !== r) return r.destroy(); // inzwischen andere Story gewählt
    r.setDetailed(!!opts.detailed);
    r.setMap(map);
    r.setFog(new Uint8Array(map.width * map.height).fill(2));
    setup(r);
  });
  return host.parentElement!;
}
