/**
 * Callback ref for modal dialogs (accessibility): on open, focus moves into the dialog so keyboard
 * and screen-reader users land in it and Escape reaches it; on close, focus returns to where it
 * was. Module-level and stable, so React calls it only when the dialog mounts and unmounts.
 */
import { focusAgain, justGone } from './keepFocus';

const previous: { back: Element | null; background: HTMLElement[] }[] = [];
/** Where the focus last went back to: React's strict mode closes and opens a dialog once more, with the focus still in it. */
let given: Element | null = null;

export function dialogFocus(el: HTMLElement | null): void {
  if (el) {
    // A true modal also blocks focus from browser navigation and assistive technology.
    // Pages deliberately keep the bars available. Preserve any pre-existing inert state.
    const backdrop = el.closest('.modal-backdrop');
    const background = el.getAttribute('aria-modal') === 'true' && backdrop?.parentElement
      ? [...backdrop.parentElement.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x !== backdrop && !x.inert)
      : [];
    previous.push({ back: document.activeElement === el ? given : justGone() ?? document.activeElement, background });
    for (const item of background) item.inert = true;
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
  } else {
    const entry = previous.pop();
    if (!entry) return;
    const { back, background } = entry;
    given = back;
    for (const item of background) item.inert = false;
    if (!(back instanceof HTMLElement) || back === document.body) return;
    if (back.isConnected) back.focus({ preventScroll: true });
    else focusAgain(back);
  }
}

/** For a modal dialog's onKeyDown: Tab and Shift+Tab go round inside `el` instead of leaving it. */
export function trapTab(e: React.KeyboardEvent, el: HTMLElement): void {
  if (e.key !== 'Tab') return;
  const stops = [...el.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href], [tabindex]')].filter((x) => x.tabIndex >= 0 && !x.matches(':disabled') && x.getClientRects().length > 0);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return;
  const at = document.activeElement;
  if (e.shiftKey ? at === first || at === el : at === last) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  }
}
