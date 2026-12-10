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
