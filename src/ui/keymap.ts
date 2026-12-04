// Key bindings: actions ⇄ keys, stored in the browser and changeable in the settings dialog.
// A key is e.g. "b", "Shift+R", "Enter", "ArrowUp" (KeyboardEvent.key, letters lowercase; Shift as a prefix).
import { t } from '../i18n';

export type KeyAction =
  | 'endTurn' | 'skip' | 'nextUnit' | 'disband' | 'fortify' | 'sentry' | 'moveMode' | 'found' | 'load' | 'route' | 'spread' | 'pillage' | 'upgrade' | 'explore' | 'automate' | 'center'
  | 'grid' | 'resources' | 'techs' | 'diplomacy' | 'doctrines' | 'newMap' | 'handbook'
  | 'panUp' | 'panDown' | 'panLeft' | 'panRight' | 'cursorMode';

type KeyGroup = 'general' | 'units' | 'map';

/** Action with its label and group in the current language (getters: the texts follow the language). */
function action(id: KeyAction, group: KeyGroup): { id: KeyAction; readonly label: string; readonly group: string } {
  return { id, get label() { return t(`keys.${id}`); }, get group() { return t(`keys.group.${group}`); } };
}

export const KEY_ACTIONS: { id: KeyAction; readonly label: string; readonly group: string }[] = [
  action('endTurn', 'general'),
  action('nextUnit', 'general'),
  action('center', 'general'),
  action('techs', 'general'),
  action('diplomacy', 'general'),
  action('doctrines', 'general'),
  action('handbook', 'general'),
  action('newMap', 'general'),
  action('skip', 'units'),
  action('fortify', 'units'),
  action('sentry', 'units'),
  action('moveMode', 'units'),
  action('explore', 'units'),
  action('automate', 'units'),
  action('found', 'units'),
  action('load', 'units'),
  action('route', 'units'),
  action('spread', 'units'),
  action('pillage', 'units'),
  action('upgrade', 'units'),
  action('disband', 'units'),
  action('grid', 'map'),
  action('resources', 'map'),
  action('panUp', 'map'),
  action('panDown', 'map'),
  action('panLeft', 'map'),
  action('panRight', 'map'),
  action('cursorMode', 'map'),
];

/** Default bindings. Several keys per action are possible. */
export const DEFAULT_KEYS: Record<KeyAction, string[]> = {
  endTurn: ['Enter'],
  skip: [' '],
  nextUnit: ['Tab', '.'],
  disband: ['Delete', 'Backspace'],
  fortify: ['f'],
  sentry: ['Shift+F'],
  moveMode: ['m'],
  found: ['b'],
  load: ['l'],
  route: ['r'],
  spread: ['v'],
  pillage: ['Shift+P'],
  upgrade: ['u'],
  explore: ['e'],
  automate: ['Shift+A'],
  center: ['h'],
  grid: ['g'],
  resources: ['Shift+R'],
  techs: ['t'],
  // Previously "D" – collided with the camera key D (WASD).
  diplomacy: ['k'],
  doctrines: ['p'],
  newMap: ['n'],
  handbook: ['F1', '?'],
  panUp: ['w', 'ArrowUp'],
  panDown: ['s', 'ArrowDown'],
  panLeft: ['a', 'ArrowLeft'],
  panRight: ['d', 'ArrowRight'],
  cursorMode: ['c'],
};

const STORAGE = 'iv4ever.keys';

/** Normalized name of a key press ("Shift+R", "b", "ArrowUp"). */
export function keyOf(e: Pick<KeyboardEvent, 'key' | 'shiftKey'>): string {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // Count Shift as its own key only for letters/digits; for '?' and the like it's already in the character.
  return e.shiftKey && /^[a-z0-9]$/.test(k) ? `Shift+${k.toUpperCase()}` : k;
}

/** Display form of a key for humans. */
export function keyLabel(k: string): string {
  const names: Record<string, string> = { ' ': t('keys.space'), Enter: '⏎', Tab: 'Tab', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Delete: t('keys.delete'), Backspace: '⌫', Escape: 'Esc' };
  return names[k] ?? (k.length === 1 ? k.toUpperCase() : k);
}

export class Keymap {
  private keys: Record<KeyAction, string[]>;
  private reverse = new Map<string, KeyAction>();

  constructor() {
    let stored: Partial<Record<KeyAction, string[]>> = {};
    try {
      stored = JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Partial<Record<KeyAction, string[]>>;
    } catch {
      // invalid or not available → default
    }
    this.keys = { ...DEFAULT_KEYS, ...stored };
    this.rebuild();
  }

  private rebuild(): void {
    this.reverse.clear();
    for (const a of KEY_ACTIONS) for (const k of this.keys[a.id]) this.reverse.set(k, a.id);
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE, JSON.stringify(this.keys));
    } catch {
      // for this session only
    }
  }

  /** Which action belongs to this key press? */
  action(e: Pick<KeyboardEvent, 'key' | 'shiftKey'>): KeyAction | undefined {
    return this.reverse.get(keyOf(e));
  }

  keysOf(a: KeyAction): string[] {
    return this.keys[a];
  }

  /** First key of an action for hints (e.g. in the tooltip). */
  label(a: KeyAction): string {
    return this.keys[a][0] !== undefined ? keyLabel(this.keys[a][0]) : '–';
  }

  /** Assign an action to a key; another action loses it. Returns the displaced action. */
  assign(a: KeyAction, key: string): KeyAction | undefined {
    const previous = this.reverse.get(key);
    if (previous && previous !== a) this.keys[previous] = this.keys[previous].filter((k) => k !== key);
    this.keys[a] = [key, ...this.keys[a].filter((k) => k !== key)].slice(0, 2);
    this.rebuild();
    this.persist();
    return previous && previous !== a ? previous : undefined;
  }

  reset(): void {
    this.keys = structuredClone(DEFAULT_KEYS);
    this.rebuild();
    this.persist();
  }
}
