import type { Preview } from '@storybook/html-vite';
import '../src/style.css';

const preview: Preview = {
  parameters: {
    // The panels are fixed-positioned as in the game – full area, game background.
    layout: 'fullscreen',
    backgrounds: { disable: true },
    controls: { expanded: true },
  },
};

export default preview;
