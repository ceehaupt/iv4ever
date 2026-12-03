import { t } from '../i18n';
import { closeTooltips } from './tooltip';
import './actionModal.css';

export interface Confirmation {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
}

let dismiss: (() => void) | null = null;

export const actionModalOpen = (): boolean => dismiss !== null;

/** Cancel a pending decision when the game or active player changes. */
export function cancelActionModal(): void { dismiss?.(); }

export function confirmAction(options: Confirmation): Promise<boolean> {
  return openModal(options);
}

/** Clipboard permissions are not always available; let the player copy the link in the UI. */
export async function showCopyLink(link: string): Promise<void> {
  await openModal({ title: t('modal.copyLink'), message: t('modal.copyLinkText'), confirmLabel: t('settingsUi.done') }, link);
}

function openModal(options: Confirmation, link?: string): Promise<boolean> {
  // A second request must never inherit approval for a different action.
  if (dismiss) return Promise.resolve(false);
  closeTooltips();
  const previous = document.activeElement as HTMLElement | null;
  const scope = previous?.closest('[id]')?.id;
  const attributes = previous ? [...previous.attributes].filter((attr) => attr.name.startsWith('data-')) : [];
  const selector = previous?.id ? `#${CSS.escape(previous.id)}` : scope && attributes.length
    ? `#${CSS.escape(scope)} ${previous!.tagName}${attributes.map((attr) => `[${attr.name}="${CSS.escape(attr.value)}"]`).join('')}` : null;
  const modal = document.createElement('dialog');
  modal.id = 'actionmodal';
  modal.className = 'action-modal ui-screen';
  modal.setAttribute('role', link === undefined ? 'alertdialog' : 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-labelledby', 'actionmodal-title');
  modal.setAttribute('aria-describedby', 'actionmodal-message');
  modal.innerHTML = `<div class="action-dialog ui-dialog${options.danger ? ' is-danger' : ''}">
    <header class="ui-header"><div class="ui-heading"><svg aria-hidden="true" viewBox="0 0 32 32" fill="none"><path d="m16 3 12 7v12l-12 7-12-7V10L16 3Z" stroke="currentColor" stroke-width="1.3"/><path d="M16 10v8m0 4h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><h2 id="actionmodal-title"></h2></div><button type="button" class="ui-close" data-modal-cancel aria-label="${t('modal.closeConfirm')}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg></button></header>
    <div class="action-modal-body"><p id="actionmodal-message"></p></div>
    <footer class="ui-footer"><button type="button" data-modal-cancel></button><button type="button" class="primary" data-modal-confirm></button></footer></div>`;
  modal.querySelector('#actionmodal-title')!.textContent = options.title;
  modal.querySelector('#actionmodal-message')!.textContent = options.message;
  const cancel = modal.querySelector<HTMLButtonElement>('.ui-footer [data-modal-cancel]')!;
  const accept = modal.querySelector<HTMLButtonElement>('[data-modal-confirm]')!;
  cancel.textContent = options.cancelLabel ?? t('common.cancel');
  accept.textContent = options.confirmLabel;
  let input: HTMLInputElement | undefined;
  if (link !== undefined) {
    cancel.hidden = true;
    modal.querySelector('.ui-close')!.setAttribute('aria-label', t('modal.closeLink'));
    const label = document.createElement('label');
    label.textContent = t('modal.link');
    input = document.createElement('input');
    input.value = link;
    input.readOnly = true;
    input.addEventListener('focus', () => input!.select());
    label.append(input);
    modal.querySelector('.action-modal-body')!.append(label);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (accepted: boolean) => {
      if (settled) return;
      settled = true;
      dismiss = null;
      modal.close();
      modal.remove();
      const target = previous?.isConnected ? previous : selector ? document.querySelector<HTMLElement>(selector) : null;
      if (target?.getClientRects().length) target.focus({ preventScroll: true });
      resolve(accepted);
    };
    dismiss = () => finish(false);
    modal.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    modal.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-modal-cancel]')) finish(false);
      else if ((e.target as HTMLElement).closest('[data-modal-confirm]')) finish(true);
    });
    // Keep game shortcuts and keyboard focus inside the modal, including at the Tab boundaries.
    modal.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Tab') return;
      const items = [...modal.querySelectorAll<HTMLElement>('button:not(:disabled), input')].filter((el) => el.getClientRects().length);
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    });
    document.body.append(modal);
    modal.showModal();
    (input ?? cancel).focus();
  });
}
