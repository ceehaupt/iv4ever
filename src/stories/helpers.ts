import indexHtml from 'virtual:index-html';
import { translateDom } from '../i18n/dom';
import { GameRenderer } from '../render/renderer';
import type { GameMap } from '../sim/map';

const indexDoc = new DOMParser().parseFromString(indexHtml, 'text/html');

/** Markup of the elements with these IDs from index.html – keeps stories in sync with the game. */
export function fromIndex(...ids: string[]): string {
  return ids
    .map((id) => {
      const el = indexDoc.getElementById(id);
      if (!el) throw new Error(`#${id} missing in index.html`);
      return el.outerHTML;
    })
    .join('\n');
}

/**
 * Stage for a story: puts the markup (e.g. `<aside id="citypanel">`) into the document immediately,
 * because the panels fetch their element by ID in the constructor.
 */
export function stage(ctx: { canvasElement: HTMLElement }, html: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = html;
  translateDom(wrap);
  ctx.canvasElement.replaceChildren(wrap);
  return wrap;
}

/** Running renderer of the previous story – tear down on switch (WebGL contexts are limited). */
let current: GameRenderer | null = null;

/**
 * Pixi stage: the real game renderer at full size, with the map revealed.
 * `setup` receives the renderer as soon as it is ready (set cities, units, camera).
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
    if (current !== r) return r.destroy(); // another story was selected in the meantime
    r.setDetailed(!!opts.detailed);
    r.setMap(map);
    r.setFog(new Uint8Array(map.width * map.height).fill(2));
    setup(r);
  });
  return host.parentElement!;
}
