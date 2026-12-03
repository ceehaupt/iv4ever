# IV4ever design system for AI agents

Use this guide when adding or changing menus, online lobbies, in-game controls, dialogs, and UI styles.
New elements should look and behave like part of the existing game. The TypeScript and CSS linked below are the
implementation reference; update this guide when changing a shared pattern.

## Design direction

IV4ever uses translucent navy glass, warm brass actions, restrained depth, serif display headings, and compact
system-font controls. The map or animated Earth remains the main visual surface. Panels organize the player's
decisions around it.

- Reuse shared materials, borders, radii, and shadows. Add depth through the existing bevels and edge highlights.
- Use brass for primary actions, selected states, and navigation cues. Keep supporting text quieter.
- Give each screen a clear heading, a scrollable content area, and a stable place for its actions.
- Player-facing copy exists in English and German (`t()` keys, see [`I18N.md`](I18N.md)); write English with sentence-case
  labels and specific actions such as “Replace map”, and add the German translation in the same change.
  Layouts must fit the longer German labels.
- Favicons and sharing images reuse the wordmark's Georgia serif, normal weight, brass `4`, and navy base. Run
  `npm run brand-assets` to regenerate the PNG/ICO assets from `public/favicon.svg` and the shared language strings.
  Sharing metadata comes from `scripts/page-metadata.mjs`; configure its public origin through `VITE_SITE_URL` before building.
- Preserve the animated Earth on the main menu. Normal launches, including invite and seat links, start there.
- Write the visible brand as **IV4ever**. The wordmark renders `IV` at `.73em` to preserve the original lowercase
  height, with the `4` in brass. Reuse `.game-wordmark`, `.brand-initials`, and `.brand-number`.
  Internal storage keys, save markers, package names, and URLs retain their existing `iv4ever` spelling.

## Find the right implementation

Paths in this table are relative to the repository root.

| Source | Responsibility |
| --- | --- |
| [`src/ui/gameTheme.css`](../src/ui/gameTheme.css) | Shared tokens, glass materials, window chrome, button states, accessibility fallbacks, and wordmark |
| [`src/ui/inGame.css`](../src/ui/inGame.css) | HUD layout, game windows, city and unit panels, minimap, chat, feedback, and responsive rules |
| [`src/style.css`](../src/style.css) | Imports both shared stylesheets; also contains global resets, legacy rules, title-screen styles, and editor styles |
| [`src/ui/gameChrome.ts`](../src/ui/gameChrome.ts) | SVG icons, headers, close buttons, HTML escaping, Tab containment, and live-content replacement |
| [`src/ui/actionModal.ts`](../src/ui/actionModal.ts), [`actionModal.css`](../src/ui/actionModal.css) | Shared asynchronous confirmations and copy-link fallback |
| [`src/ui/gameHud.ts`](../src/ui/gameHud.ts) | Compact utility menu, collapsible chat, and measured mobile dock spacing |
| [`src/ui/eventNotifications.ts`](../src/ui/eventNotifications.ts), [`eventNoticeState.ts`](../src/ui/eventNoticeState.ts) | Queued diplomatic dispatches and at most two live combat reports |
| [`src/ui/eventLog.ts`](../src/ui/eventLog.ts) | Searchable, saved event history by turn, available from the HUD menu |
| [`src/ui/saveEntry.ts`](../src/ui/saveEntry.ts), [`saveEntry.css`](../src/ui/saveEntry.css) | Shared local-save load cards, delete controls, and file actions in the main menu and in-game list |
| [`src/ui/civilizationPicker.ts`](../src/ui/civilizationPicker.ts), [`civilizationPicker.css`](../src/ui/civilizationPicker.css) | The same civilization, leader, trait, and banner presentation for local and online setup |
| [`src/ui/newGame.css`](../src/ui/newGame.css), [`online.css`](../src/ui/online.css), [`settings.css`](../src/ui/settings.css), [`handbook.css`](../src/ui/handbook.css) | Screen-specific layout and controls |
| [`src/editor/editor.css`](../src/editor/editor.css), [`main.ts`](../src/editor/main.ts), [`editor.html`](../editor.html) | Map editor workspace, tabbed inspector, action bar, and mobile tool drawer |
| [`index.html`](../index.html) | Persistent roots and IDs used by the game and Storybook |
| [`src/main.ts`](../src/main.ts) | Screen lifecycle, game shortcuts, auto-end-turn blocking, camera focus, and game/backend integration |
| [`src/render/palette.ts`](../src/render/palette.ts) | Player colors and contrasting ink for badges and numbers |

Put layout specific to a new component in its own stylesheet or the relevant existing screen stylesheet.
Shared appearance belongs in the shared stylesheets. Avoid another copy of a menu's header, button skin, or glass gradient.

## Use the tokens

Read the current values in `gameTheme.css`; reference variables rather than copying their literals into new components.

| Tokens | Use |
| --- | --- |
| `--ui-base`, `--ui-surface` | Base navy colors and solid supporting surfaces |
| `--ui-text`, `--ui-muted`, `--ui-heading`, `--ui-gold` | Body text, supporting text, display headings, and brass accents |
| `--ui-danger`, `--ui-danger-edge` | Destructive control text/icons and the emphasized destructive hover border |
| `--ui-line`, `--ui-edge` | Section dividers and control outlines |
| `--ui-font-display` | Georgia with serif fallbacks; use for display headings, not ordinary control labels |
| `--ui-dialog-material` | Main glass window background |
| `--ui-panel-material` | Smaller raised panels and HUD surfaces |
| `--ui-sidebar-material` | Navigation rails and recessed side sections |
| `--ui-header-material`, `--ui-footer-material` | Window header and action areas |
| `--ui-overlay` | Dimmed backdrop outside a window |
| `--ui-glass-filter` | Shared backdrop blur and saturation |
| `--ui-field-material` | Recessed input and select backgrounds |
| `--ui-button-material`, `--ui-button-hover` | Secondary controls and their hover state |
| `--ui-primary-material`, `--ui-primary-hover` | Brass primary actions |
| `--ui-selected-material` | Selected navigation and choice backgrounds |
| `--ui-radius-control`, `--ui-radius-panel` | Control and window corners; currently 6px and 10px |
| `--ui-shadow-dialog`, `--ui-shadow-panel` | Window and panel depth |
| `--ui-shadow-button`, `--ui-shadow-field` | Raised controls and inset fields |
| `--ui-header-padding` | Shared window header spacing |

The shared window heading is currently 32px, reduced to 28px below 700px. Close buttons are 38px square with an
18px SVG centered inside. HUD and compact confirmation headings have their own smaller scales. Match the neighboring
component instead of introducing a new type scale. Reuse the existing 8–28px spacing rhythm; there is no general
`--space-*` token family.

Glass must remain readable over bright terrain and the Earth. Keep fields and research cards sufficiently solid.
Do not add blur to every nested card: put the shared backdrop filter on the containing glass surface.

City name and production plates are drawn in Pixi. They read the shared navy, text, brass, border, and control-radius
tokens when labels rebuild. Player colors stay on the population badges with contrasting ink. Map plates use
`--ui-map-plate-opacity` and become opaque in high contrast or with reduced transparency.
Own city name plates show the rounds until growth at the right edge, with a dash for stagnation and an exclamation
mark for a food deficit.

## Visualize buttons consistently

For new standalone buttons, use the explicit `.ui-button` skin from `gameTheme.css`. It supplies the navy raised
material, border, bevel, typography, focus ring, and interaction states without requiring a registered screen ID.
Window chrome still needs the root registration described below. Keep existing specialized navigation and choice
components when extending those components; do not turn every interactive row into a brass primary action.

| Intent | Classes | Appearance and use |
| --- | --- | --- |
| Primary action | `ui-button primary` | Brass gradient, dark text, brighter top edge. Use for the main action in a decision group, such as starting a game or confirming a dialog. |
| Secondary action | `ui-button` | Navy gradient, light text, subtle raised edge. Use for ordinary actions and each load card in a list of equivalent save games. |
| Quiet action | `ui-button quiet` | Transparent background and border at rest, muted text, no raised shadow. Use for supporting actions with low emphasis. Hover reveals a restrained surface and outline. |
| Destructive row action | `ui-button danger` | Navy secondary surface with warm text/icon; hover emphasizes the warm border. Use for delete/remove actions beside content. Keep destructive styling distinct from selection styling. |
| Icon-only action | Add `ui-button-icon` | Center an 18px SVG in a square control. Default size is 40px; set local `--ui-button-size: 44px` for touch-friendly row controls. Provide a specific accessible name. |

Use the system font for button labels, sentence case, and explicit verbs. Labels stay readable at rest; do not make
players hover to discover the action. SVG icons use `currentColor` and the shared stroke geometry from `gameIcon`.
An icon plus text uses the same centered alignment and gap as other controls. A data-rich load card is left-aligned
through its component layout, with its record title and metadata inside the main button.

```ts
import { gameIcon } from './gameChrome';

const actions = `
  <button type="button" class="ui-button">${gameIcon('load')}<span>Load game</span></button>
  <button type="button" class="ui-button ui-button-icon danger"
          aria-label="Delete Quicksave" title="Delete save game">${gameIcon('trash')}</button>`;
```

For local saves, use `saveButton(...)` instead of reconstructing the row. Its shared `saveEntry.css` keeps load
padding, portrait/emblem placement, metadata, and the 44px delete target identical in the main menu and in-game list.
The load card takes the available width; delete is an independent square button centered beside it. Never stretch
the trash icon's button to the full height of a multi-line record, or nest it inside the load button. Clicking delete
must not also activate load. Long names and map details wrap within the card instead of pushing delete offscreen.

Represent all states deliberately:

- **Rest:** readable text, visible boundary, and restrained depth. Secondary and destructive actions retain the navy material.
- **Hover:** use `--ui-button-hover` and a clearer edge. A destructive action uses `--ui-danger-edge`; it does not become a brass selection.
- **Focus:** keep a visible brass outline outside the control. Reserve space around buttons and inside scrolling lists so the ring is not clipped.
- **Pressed:** use the inset shadow to show that the control was pressed; keep its dimensions and label stable.
- **Disabled:** use native `disabled`, reduced opacity, and no raised shadow. Hover must not look actionable.
- **Pending:** keep the action label and width stable; disable repeated submission and expose status when needed. Do not rely on a color change alone.

Match the heights of equivalent text actions, align icons in both axes, and keep metadata out of the action label's
typographic hierarchy. Save-list delete buttons are 44px squares; window close buttons retain the separate 38px
`.ui-close` pattern. These are different roles, not interchangeable sizes. On phones, allow labels to wrap or action
groups to stack before shrinking targets or clipping words.

Destructive actions use the shared confirmation modal. The row action carries the warm destructive accent; the
confirmation uses a specifically named primary button such as “Delete save game”, with Cancel/Keep focused first.
Do not add another red-filled button skin or use the close icon as a delete action.

For file import, keep a real labeled file input. The `.save-file` control uses the same secondary skin with an
opacity-zero input covering it, plus a visible focus-within ring. Do not expose the browser's native file button
inside a second styled button or remove the input from keyboard navigation.

## Choose the correct component structure

| Class | Purpose |
| --- | --- |
| `.ui-screen` | A screen participating in the shared theme and accessibility fallbacks |
| `.overlay` | Full-viewport positioning and backdrop layout |
| `.ui-dialog` | The bounded glass window |
| `.ui-header`, `.ui-heading`, `.ui-close` | Shared header, icon/title group, and close control |
| `.ui-footer`, `.ui-footer-actions` | Stable action area and its button group |
| `.ui-sidebar` | Recessed sidebar material |
| `.ui-surface` | Raised menu surface; currently scoped to title and online roots |
| `.game-window` | In-game window layout, content styling, and shortcut-routing hook |
| `.window-content` | Scrollable game-window body |
| `.hud-surface` | Floating HUD material and control styling |
| `.ui-button`, `.ui-button-icon`, `.danger` | Explicit shared button skin, square icon sizing, and destructive row accent |
| `.primary` | The main action in an action group |
| `.quiet` | A low-emphasis action in screens that implement it |

### Register new roots

**The shared CSS is not a class-only component library.** Many rules in `gameTheme.css` are scoped to explicit IDs
inside `:is(...)` selectors. Adding `.ui-screen` and `.ui-dialog` alone does not give a new root the full window skin.

When adding a root such as `#expeditions`, add it to every applicable shared selector group: backdrop, dialog, header,
heading, close button, footer, fields, buttons, selected states, and mobile overrides. Add it to the sidebar or surface
groups only if using those patterns. Inspect the computed styles afterward. Existing roots such as `#techpanel` and
`#onlinepanel` show the complete registration.

`src/style.css` imports the shared CSS before its legacy rules. Component CSS may also load through TypeScript imports.
An old ID selector or a later rule can override a new class selector. Scope layout rules to the component root and
check specificity and import order before adding overrides. Keep `!important` limited to established necessities
such as `[hidden]` and canvas sizing. Do not copy a large ID selector list into a new component stylesheet.

## Add a game window

Add a persistent root in `index.html` when following the current panel architecture:

```html
<div id="expeditions" class="overlay ui-screen game-window" hidden
     role="dialog" aria-modal="true" aria-label="Expeditions"></div>
```

Register that ID in `gameTheme.css`, then render the common structure with the existing helpers:

```ts
import {
  bindWindowFocus, escapeUi, gameHeader, replaceWindowContents,
} from './gameChrome';

const root = document.getElementById('expeditions')!;
bindWindowFocus(root); // Install once, not on every render.

function renderExpeditions(message: string): void {
  replaceWindowContents(root, `
    <div class="panel expeditions-box ui-dialog">
      ${gameHeader('Expeditions', 'Plan your next voyage.', 'compass')}
      <div class="window-content"><p>${escapeUi(message)}</p></div>
      <footer class="ui-footer">
        <span>Choose an expedition to inspect its orders.</span>
        <div class="ui-footer-actions">
          <button type="button" class="primary" data-close>Back to world</button>
        </div>
      </footer>
    </div>`);
}
```

This is the rendering pattern, not a complete controller. Finish the lifecycle:

1. Capture the invoking element before showing the window. Reveal the root, render, and focus an appropriate control.
2. Wire `[data-close]` and Escape to the same close function. Blur focus if it remains inside the closing window,
   hide it, and restore the invoking control when it is still available.
3. Keep keyboard events inside the window. `bindWindowFocus` handles Tab navigation only; it does not implement Escape,
   modal background inertness, shortcut policy, or open/close state. Integrate configured shortcuts with `src/main.ts`
   and prevent game commands from running through an open window.
4. Include the new window in the auto-end-turn blocking logic in `src/main.ts`. A decision window must postpone automatic turns.
5. Keep header and footer outside the scrollable body. Use the existing `.game-window` layout, including `min-height: 0`
   on flex/grid children, rather than scrolling the entire window.

See [`TechPanel`](../src/ui/techPanel.ts), [`DiploPanel`](../src/ui/diploPanel.ts), and
[`DoctrinePanel`](../src/ui/doctrinePanel.ts) for working controllers. The `.panel` class carries legacy fixed positioning;
the `.game-window .ui-dialog` rule supplies the relative positioning needed inside an overlay.

`replaceWindowContents` preserves scroll in `.window-content`, `.city-content`, and `.tech-scroll`, and restores a
matching focused control by ID or `data-*` attributes. It does not preserve every form value, arbitrary scroll container,
or open `<details>` automatically. Store drafts in controller state before replacing HTML. Use
[`OnlinePanel.render`](../src/ui/onlinePanel.ts) as the example for preserving chat drafts, advanced sections, and custom scrollers.

## Use confirmations and icons

Use the shared asynchronous confirmation instead of `window.confirm`, `window.alert`, or `window.prompt`:

```ts
import { confirmAction } from './actionModal';

async function removeExpedition(): Promise<void> {
  const confirmed = await confirmAction({
    title: 'Remove this expedition?',
    message: 'Its planned orders will be discarded.',
    confirmLabel: 'Remove expedition',
    cancelLabel: 'Keep expedition',
    danger: true,
  });
  if (!confirmed) return;
  // Dispatch the action through the existing handler/backend here.
}
```

The helper uses a styled HTML `<dialog>`, focuses Cancel first, contains keyboard focus, treats Escape and the close
button as cancellation, and restores the previous control. Backdrop clicks do not approve an action. A concurrent
confirmation request returns `false`; it must not inherit another action's approval.

Use `showCopyLink(link)` when clipboard access fails. Use `cancelActionModal()` when changing game, turn, or active player
would invalidate a pending decision. Account for `actionModalOpen()` in automatic-turn logic. These hooks already exist
in `src/main.ts`; preserve them when changing game lifecycle code.

Use `gameIcon(name)`, `gameClose(label)`, and `gameHeader(...)` from `gameChrome.ts`. Icons use a shared SVG viewBox,
stroke, and `currentColor`. Extend the typed icon collection when a new symbol is needed. Keep accessible names on icon-only
buttons; decorative SVGs are hidden from assistive technology. Close buttons use centered SVGs, never a font “×” whose
baseline changes its apparent position.

## Extend the HUD without covering the map

The desktop HUD has an empire/economy bar across the top, a unit dock at the bottom, an intelligence rail on the left,
and a strategy rail with turn controls and minimap on the right. City management sits beside worked map tiles.

- Add floating game controls to the relevant rail or existing panel instead of assigning another independent fixed position.
- Keep `.hud-surface` on floating panels. Preserve `body.in-game`, which `TitleScreen.show()` and `hide()` manage.
- At 1120px the utility controls move into a compact menu; at 900px the rails narrow; at 640px the HUD switches to its phone layout.
  Other screens have their own breakpoints. Reuse the relevant stylesheet rather than assuming one global breakpoint.
- `gameHud.ts` measures the turn panel with `ResizeObserver` and sets `--hud-dock-bottom`. Mobile unit and city panels use
  that value so long research labels and idle-city actions do not overlap the dock. Extend the measurement if changing that stack.
- `renderer.focusPoint` in `src/main.ts` centers mobile camera targets in the remaining visible map area. Recheck it when
  adding an obstruction or changing HUD placement.
- Preserve collapsed chat and utility-menu access on phones. New controls must remain reachable without a keyboard.
- Hotseat handoff hides the map and uses an opaque backdrop for privacy. Transparent glass alone must never expose another player's map.

## Reuse game data and accessible states

The map editor uses the same materials, buttons, fields, and confirmations. Keep file actions and Undo/Play in its
toolbar, and painting, scenario details, and map generation in the inspector tabs. The inspector scrolls independently
above its validation footer and becomes a collapsible bottom drawer at 700px. Its measured toolbar and drawer sizes
also define the remaining map area for camera centering. Preserve active tools, scenario fields, and focus when
switching tabs or selecting a brush; selecting a tool should not recreate the controls.

- Reuse `civilizationPicker(...)` for civilization profiles. It returns list, heading, unit information, leaders,
  biography, and color markup. Keep local and online presentation consistent; register new picker containers in the
  shared picker CSS if needed.
- Use `unitPortraitUrl(...)`, `emblemUrl(...)`, and the existing leader portrait/credit helpers. Preserve source and
  image-license attribution when moving biography content.
- Use `slotColor`/`playerColor` and `inkOn`/`inkColor` from `render/palette.ts` for player colors and overlaid symbols
  or numbers. Do not hard-code white ink: every player color must retain at least 4.5:1 contrast for that content.
- Keep tooltip terms through `tipTerm` and the existing tooltip installation/cleanup functions. A term nested in a
  button must not create another keyboard tab stop. Close obsolete tooltips before replacing their anchors.
- Shared selected styling recognizes `aria-selected="true"`, `aria-current="page"`, and `aria-checked="true"`.
  Set the appropriate semantic role and state. A toggle using `aria-pressed` needs its own selected styling, as doctrine cards do.
- Use real buttons, labels, and disabled states. Keep an explanation visible for unavailable choices and never convey
  availability, selection, or errors through color alone.
- Escape dynamic text with `escapeUi`, or set `textContent`. Do not interpolate player names, chat, or other untrusted text directly into HTML.
- Keep game rules and authoritative actions in the existing simulation/backend path. Styling a control does not grant
  the UI access to hidden map state or remove the need for server validation.

## Preserve accessibility and visual preferences

Major event dispatches use the native `#eventmodal` dialog, with shared window chrome, credited leader portraits,
and civilization emblems. They wait while another full window, confirmation, event log, or hotseat handoff is open;
only one dispatch is presented at a time. Incoming offers are validated against the current view before responding.
Dismissed offers remain available in Diplomacy and expired offers leave the queue automatically.

The upper-right `#combatnotices` stack holds at most two reports. Another attack on the same unit updates its report;
a new unit replaces the oldest report. Reports expire after 12 seconds, restarting when the outcome changes and
pausing while hovered, focused, or covered by a full window. The single **Jump to location** action uses
`renderer.scrollToTile`: normal/fast animations glide, and off jumps immediately. Entry/update/exit animations use
the same normal/fast/off preference and honor reduced motion.

The HUD's event log uses the native `#eventlog` dialog. Its recipient-filtered history is retained in saves and
restored when rejoining online; network deltas append only new entries. Show recent entries first, with search
and an explicit action to reveal older entries. Search must preserve focus during updates; Escape closes the
window even from its search field. Older saves can only record events occurring after they are loaded.

The legacy upper-left **This turn** summary is optional in Settings → Game and defaults to off, including for
existing settings without that preference. Turning it off leaves the saved event log and event notifications active.
Event Log uses the history icon; Handbook uses the book icon. Compact HUD menu labels are real spans, hidden on
the desktop icon row and shown in the menu drawer; avoid generated label text that can escape its button.

The shared system supports `body.high-contrast`, `body.large-text`, reduced motion, reduced transparency, and opaque
fallbacks for browsers without backdrop filtering. Use the material and text tokens so these modes continue to work.
Add local fallbacks for any new surface that bypasses the shared rules. Do not reintroduce a translucent background
or local blur that overrides high contrast or reduced transparency.

Check long labels, enlarged text, keyboard focus rings, and all button states. Avoid continuous decorative animation.
Keep the animated Earth and existing motion preferences working, and use motion only where it communicates a state change.

## Validate before considering UI work complete

1. Compare with the actual main menu, an existing game window, and the neighboring HUD panels. Inspect computed styles
   for new roots so registration or specificity mistakes are visible.
2. Check desktop, tablet, and a 390×844 phone viewport. Headers, footers, and important actions must remain reachable;
   scroll content inside its intended region without horizontal page overflow or overlapping HUD controls.
3. Test open/close focus, Escape, Tab/Shift+Tab, native button activation, and configured shortcuts. After returning to
   the map, selecting the next unit must release focus from the previous HUD button so Space acts on the unit.
4. Verify high contrast, larger text, reduced motion, and reduced transparency. Check hotseat privacy when affected.
   Switch to German (Settings → Display → Language) and check that the longer labels still fit.
5. For live online UI, verify updates from another player preserve input drafts, focus, scroll, and disabled host-only controls.
6. Add or update a Storybook story when useful. Reuse `fromIndex(...)` and `stage(...)` from
   [`src/stories/helpers.ts`](../src/stories/helpers.ts). Include required root classes, game state, and rail wrappers when
   previewing a component; a standalone fragment may not inherit its real HUD layout.
7. Run checks appropriate to the change:

   ```sh
   npm run build
   npm run test:e2e -- --project=chromium
   npm test
   npm run storybook
   ```

   On Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`. Target browser tests to the affected
   flows during iteration. Useful references are [`e2e/hud.spec.ts`](../e2e/hud.spec.ts),
   [`e2e/confirmation.spec.ts`](../e2e/confirmation.spec.ts), [`e2e/game.spec.ts`](../e2e/game.spec.ts), and
   [`e2e/online.spec.ts`](../e2e/online.spec.ts). A documentation-only change does not require rerunning gameplay tests.
