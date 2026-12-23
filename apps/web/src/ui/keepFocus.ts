/**
 * Keeps the place of someone who works with the keyboard or a screen reader. A control that is
 * pressed often goes away with the panel it was in (Make, Edit, Done, Save), and the browser then
 * puts the focus on nothing. It goes to the same control where that is shown again, otherwise to
 * the open page, the next step of the cookie, or the view. People who use a mouse notice nothing.
 */
interface Place { el: HTMLElement; id: string | undefined; name: string; /** It was switched off while it had the focus, as Save is while it saves. */ off?: boolean }

/** How long the same control may take to come back before the focus goes elsewhere. */
const WAIT_MS = 400;
let last: Place | null = null;
let byKeys = false;
let waiting = false;

const nameOf = (el: HTMLElement) => el.getAttribute('aria-label') ?? el.textContent ?? '';
const usable = (el: HTMLElement) => el.checkVisibility({ visibilityProperty: true }) && !el.matches(':disabled') && !el.closest('[inert]');
/** Gone from the page, or back after it was switched off. */
const lost = (p: Place) => !p.el.isConnected || (!!p.off && usable(p.el));
const nowhere = () => !document.activeElement || document.activeElement === document.body;
const first = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter(usable);

function remember(el: HTMLElement): void {
  last = { el, id: el.dataset['testid'], name: nameOf(el) };
}

/** The same control, made again. One of several with the same mark counts only when its name fits too. */
function again({ id, name }: Place): HTMLElement | undefined {
  if (!id) return undefined;
  const found = first(`[data-testid="${CSS.escape(id)}"]`);
  return found.length === 1 ? found[0] : found.find((el) => nameOf(el) === name);
}

const elsewhere = () => first('[role="dialog"][tabindex]').at(-1)
  ?? first('.flowbar.simple [aria-current="step"]')[0]
  ?? first(':is(.art-canvas, .viewport-canvas, [role="application"])[tabindex]')[0]
  ?? first('[role="tab"][aria-selected="true"]')[0]
  ?? first('main button, section button')[0];

function look(until: number): void {
  if (!last || !nowhere() || !lost(last)) {
    waiting = false;
    return;
  }
  const to = (last.el.isConnected ? last.el : again(last)) ?? (performance.now() >= until ? elsewhere() : undefined);
  if (!to && performance.now() < until) {
    requestAnimationFrame(() => look(until));
    return;
  }
  waiting = false;
  if (to) to.focus({ preventScroll: true });
  else last = null;
}

function check(): void {
  if (waiting || !byKeys || !last) return;
  if (last.el.isConnected && last.el.matches(':disabled')) last.off = true;
  if (!nowhere() || !lost(last)) return;
  waiting = true;
  // Two frames: code that moves the focus on purpose goes first.
  requestAnimationFrame(() => requestAnimationFrame(() => look(performance.now() + WAIT_MS)));
}

/** What had the focus, when it went away in the same moment as a dialog opened from it. */
export const justGone = (): HTMLElement | null => (byKeys && nowhere() && last && !last.el.isConnected ? last.el : null);

/** A dialog closed and what opened it is gone: look for it as if it had the focus until now. */
export function focusAgain(el: HTMLElement): void {
  remember(el);
  check();
}

/** Start watching; returns what stops it. */
export function keepFocus(): () => void {
  const key = () => { byKeys = true; };
  const pointer = () => { byKeys = false; };
  const focus = (e: FocusEvent) => { if (e.target instanceof HTMLElement) remember(e.target); };
  window.addEventListener('keydown', key, true);
  window.addEventListener('pointerdown', pointer, true);
  document.addEventListener('focusin', focus);
  const seen = new MutationObserver(check);
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  return () => {
    window.removeEventListener('keydown', key, true);
    window.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('focusin', focus);
    seen.disconnect();
  };
}
