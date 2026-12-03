import { t } from '../i18n';
import { escapeUi, gameIcon, type GameIcon } from './gameChrome';
import { closeTooltips } from './tooltip';

/** Small-screen utilities and collapsible chat share the same controls as the full HUD. */
export function installGameHud(): void {
  const buttons: [string, GameIcon, string, boolean?][] = [
    ['save', 'save', t('ui.save')], ['load', 'load', t('ui.load')], ['handbookbtn', 'book', t('ui.handbook'), true],
    ['settingsbtn', 'settings', t('ui.settings'), true], ['mainmenubtn', 'menu', t('ui.mainMenuShort')],
    ['doctrinesbtn', 'doctrines', t('ui.doctrinesAria'), true],
    ['eventlogbtn', 'history', t('eventLog.title'), true],
    ['onlineplayersbtn', 'players', t('ui.players')], ['hudmenutoggle', 'menu', t('ui.menu')],
  ];
  for (const [id, icon, label, compact] of buttons) {
    const button = document.getElementById(id)!;
    button.innerHTML = `${gameIcon(icon)}<span${compact ? ' class="hud-tool-label"' : ''}>${escapeUi(label)}</span>`;
    if (compact) { button.classList.add('icon-only'); button.setAttribute('aria-label', label); }
  }
  const trigger = document.getElementById('hudmenutoggle')!;
  const menu = document.getElementById('hudtools')!;
  menu.addEventListener('pointerenter', closeTooltips);
  menu.addEventListener('focusin', closeTooltips);
  const closeMenu = () => { document.body.classList.remove('hud-tools-open'); trigger.setAttribute('aria-expanded', 'false'); };
  trigger.addEventListener('click', () => {
    const open = document.body.classList.toggle('hud-tools-open');
    trigger.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector<HTMLElement>('button:not([hidden])')?.focus();
  });
  menu.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('button')) closeMenu(); });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); trigger.focus(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!menu.contains(e.target as Node) && !trigger.contains(e.target as Node)) closeMenu();
  });
  const chat = document.getElementById('chat')!;
  const toggle = document.getElementById('chat-toggle')!;
  const setCollapsed = (collapsed: boolean) => {
    chat.classList.toggle('chat-collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.querySelector('span')!.textContent = collapsed ? '+' : '−';
  };
  const compact = matchMedia('(max-width: 640px)');
  setCollapsed(compact.matches);
  compact.addEventListener('change', (event) => setCollapsed(event.matches));
  toggle.addEventListener('click', () => setCollapsed(!chat.classList.contains('chat-collapsed')));
  const turnPanel = document.getElementById('turnpanel')!;
  new ResizeObserver(() => {
    document.documentElement.style.setProperty('--hud-dock-bottom', `${Math.ceil(turnPanel.getBoundingClientRect().height) + 24}px`);
  }).observe(turnPanel);
}
