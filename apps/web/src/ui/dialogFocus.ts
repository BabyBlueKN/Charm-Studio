/**
 * Callback ref for modal dialogs (accessibility): on open, focus moves into the dialog so keyboard
 * and screen-reader users land in it and Escape reaches it; on close, focus returns to where it
 * was. Module-level and stable, so React calls it only when the dialog mounts and unmounts.
 */
const previous: (Element | null)[] = [];

export function dialogFocus(el: HTMLElement | null): void {
  if (el) {
    previous.push(document.activeElement);
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true });
  } else {
    const back = previous.pop();
    if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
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
