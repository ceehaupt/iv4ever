import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { common } from '../src/i18n/en/common.ts';
import { ui } from '../src/i18n/en/ui.ts';

// Render the same Georgia serif and normal weight as .game-wordmark; do not embed proprietary font files.
const favicon = await readFile(new URL('../public/favicon.svg', import.meta.url), 'utf8');
const root = new URL('../public/', import.meta.url);
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** An original hex-world illustration: coast, lowlands, mountains, and two cities. */
function mapIllustration() {
  const tiles = [];
  const size = 36, height = Math.sqrt(3) * size;
  for (let row = -1; row < 12; row++) for (let col = -1; col < 12; col++) {
    const x = 54 * col, y = height * (row + (col % 2 ? .5 : 0));
    const coastline = 2.4 + Math.sin(row * .7) * 1.4;
    const land = col > coastline && col < 10 + Math.cos(row * .6);
    const mountain = land && col > 6 && (row + col * 2) % 4 === 0;
    const forest = land && !mountain && (row + col) % 3 === 0;
    const color = !land ? (col > coastline - 1 ? '#2b596c' : '#173c55') : mountain ? '#687463' : forest ? '#365a47' : '#71835b';
    const points = Array.from({ length: 6 }, (_, i) => {
      const angle = Math.PI / 3 * i;
      return `${(x + size * Math.cos(angle)).toFixed(2)},${(y + size * Math.sin(angle)).toFixed(2)}`;
    }).join(' ');
    tiles.push(`<polygon points="${points}" fill="${color}" stroke="#101c2a" stroke-opacity=".36" stroke-width="2"/>`);
    if (mountain) tiles.push(`<path d="m${x - 19} ${y + 13} 19-33 19 33Z" fill="#34454b"/><path d="m${x} ${y - 20} 19 33H${x}Z" fill="#87938b"/><path d="m${x - 7} ${y - 8} 7-12 8 14-8-4Z" fill="#cbd2c6"/>`);
    if (forest) for (const [dx, dy] of [[-10, 4], [9, 8], [0, -6]]) tiles.push(`<path d="m${x + dx - 10} ${y + dy + 8} 10-25 10 25Z" fill="#173e34"/><path d="m${x + dx} ${y + dy - 17} 10 25H${x + dx}Z" fill="#275343"/>`);
  }
  for (const [x, y] of [[216, 249], [378, 405]]) {
    tiles.push(`<g transform="translate(${x} ${y})"><ellipse cy="16" rx="25" ry="10" fill="#101c2a" opacity=".45"/><path d="M-23 13V0h8v-9h9V1h9v-18h11V4h9v12Z" fill="#d5c6a4" stroke="#172635" stroke-width="2"/><path d="M3-17 9-25l5 8M-15-9l5-7 5 7" fill="#975e47"/><path d="M-21 7h8m7 1h8M8-9v5m0 8v5" stroke="#485b6c" stroke-width="3"/><path d="M18-7v-28h14l-4 5 4 5H18" fill="#e8c67b" stroke="#e8c67b" stroke-width="2"/></g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="650" height="760" viewBox="0 0 650 760">${tiles.join('')}</svg>`;
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const frames = [];
  for (const size of [16, 32, 48, 180]) {
    const png = Buffer.from(await page.evaluate(async ({ svg, size }) => {
      const image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (size === 180) { ctx.fillStyle = '#101c2a'; ctx.fillRect(0, 0, size, size); }
      ctx.drawImage(image, 0, 0, size, size);
      return canvas.toDataURL('image/png').split(',')[1];
    }, { svg: favicon, size }), 'base64');
    if (size === 180) await writeFile(new URL('apple-touch-icon.png', root), png);
    else frames.push({ size, png });
  }
  const directory = Buffer.alloc(6 + frames.length * 16);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = directory.length;
  frames.forEach(({ size, png }, i) => {
    const entry = 6 + i * 16;
    directory[entry] = directory[entry + 1] = size;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(png.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  await writeFile(new URL('favicon.ico', root), Buffer.concat([directory, ...frames.map(f => f.png)]));

  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;width:1200px;height:630px;overflow:hidden;background:#101c2a;color:#f2e8d0}
    .map{position:absolute;left:555px;top:-50px;transform:rotate(-9deg);opacity:.92}
    .shade{position:absolute;inset:0;background:linear-gradient(90deg,#101c2a 30%,#101c2ac9 48%,#101c2a00 78%),linear-gradient(0deg,#101c2a 0%,#101c2a00 38%)}
    main{position:absolute;left:80px;top:140px;width:620px}
    h1{margin:0;font:400 100px/1.1 Georgia,'Times New Roman',serif;letter-spacing:-3px;white-space:nowrap}
    .initials{font-size:.73em;letter-spacing:-.055em}.number{color:#e8c67b}
    p{margin:30px 0 0;font:400 31px/1.45 Georgia,'Times New Roman',serif;max-width:520px}
    small{display:block;margin-top:55px;font:400 19px/1.5 system-ui,sans-serif;color:#a7b7c5}
    .rule{height:2px;width:64px;background:#e8c67b;margin-bottom:32px}
  </style></head><body><div class="map">${mapIllustration()}</div><div class="shade"></div><main><div class="rule"></div><h1><span class="initials">IV</span><span class="number">4</span>ever</h1><p>${escape(ui['title.tagline'])}</p><small>${escape(common['meta.previewModes'])}</small></main></body></html>`);
  await page.screenshot({ path: fileURLToPath(new URL('social-preview.png', root)) });
  console.log('Generated favicon.ico (16/32/48px), apple-touch-icon.png (180px), social-preview.png (1200×630).');
} finally { await browser.close(); }
