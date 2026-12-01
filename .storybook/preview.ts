import type { Preview } from '@storybook/html-vite';
import '../src/style.css';

const preview: Preview = {
  parameters: {
    // Die Panels sind wie im Spiel fest positioniert – volle Fläche, Spielhintergrund.
    layout: 'fullscreen',
    backgrounds: { disable: true },
    controls: { expanded: true },
  },
};

export default preview;
