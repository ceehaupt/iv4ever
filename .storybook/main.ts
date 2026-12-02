import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/html-vite';
import type { Plugin } from 'vite';

/**
 * The game's markup for the stories (`virtual:index-html`). An `index.html?raw` import doesn't work:
 * the Storybook dev server answers /index.html with its own page.
 */
function indexHtmlModule(): Plugin {
  const id = 'virtual:index-html';
  const file = fileURLToPath(new URL('../index.html', import.meta.url));
  return {
    name: 'iv4ever-index-html',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(resolved) {
      if (resolved !== `\0${id}`) return null;
      this.addWatchFile(file);
      return `export default ${JSON.stringify(readFileSync(file, 'utf8'))};`;
    },
  };
}

// Storybook for trying out UI building blocks: DOM panels from src/ui and Pixi layers from src/render.
const config: StorybookConfig = {
  stories: ['../src/stories/**/*.stories.ts'],
  framework: { name: '@storybook/html-vite', options: {} },
  core: { disableTelemetry: true },
  // Leader portraits (public/leaders) reachable under /leaders/… as in the game
  staticDirs: ['../public'],
  viteFinal(config) {
    // vite.config.ts builds two pages (game, editor) – Storybook brings its own entry points.
    if (config.build?.rollupOptions) delete config.build.rollupOptions.input;
    config.plugins = [...(config.plugins ?? []), indexHtmlModule()];
    return config;
  },
};

export default config;
