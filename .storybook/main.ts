import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/html-vite';
import type { Plugin } from 'vite';

/**
 * Markup des Spiels für die Stories (`virtual:index-html`). Ein `index.html?raw`-Import geht nicht:
 * Der Storybook-Dev-Server beantwortet /index.html mit seiner eigenen Seite.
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

// Storybook zum Ausprobieren von UI-Bausteinen: DOM-Panels aus src/ui und Pixi-Ebenen aus src/render.
const config: StorybookConfig = {
  stories: ['../src/stories/**/*.stories.ts'],
  framework: { name: '@storybook/html-vite', options: {} },
  core: { disableTelemetry: true },
  // Herrscherbilder (public/leaders) wie im Spiel unter /leaders/… erreichbar
  staticDirs: ['../public'],
  viteFinal(config) {
    // vite.config.ts baut zwei Seiten (Spiel, Editor) – Storybook bringt eigene Einstiege mit.
    if (config.build?.rollupOptions) delete config.build.rollupOptions.input;
    config.plugins = [...(config.plugins ?? []), indexHtmlModule()];
    return config;
  },
};

export default config;
