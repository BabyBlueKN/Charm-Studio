/**
 * What can be dragged with the mouse, dragged with a finger too: hold it a moment and it comes along, move at once and the list scrolls.
 * It tells the page of the same events as the mouse does (dragstart, dragover, drop), so nothing else has to know of fingers.
 */
import { useEffect, type RefObject } from 'react';
import { workspaceDefaults } from '@charm-studio/defaults';

const { tapPx, fingerDrag: { holdMs, edgePx, stepPx } } = workspaceDefaults;
interface Held { from: HTMLElement; data: DataTransfer; tag: HTMLElement; over: Element | null; at: { x: number; y: number }; frame: number }

const tell = (what: string, on: Element, { data, at }: Held): boolean => on.dispatchEvent(new DragEvent(what, { bubbles: true, cancelable: true, composed: true, dataTransfer: data, clientX: at.x, clientY: at.y }));
/** The list that holds this and can scroll. */
function listOf(from: Element | null): HTMLElement | null {
  for (let e = from; e instanceof HTMLElement; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return null;
}

export function fingerDrag(host: HTMLElement): () => void {
  let wait = 0, first: { id: number; x: number; y: number; from: HTMLElement; /** When, ms. */ when: number } | null = null, held: Held | null = null;
  const forget = (): void => { clearTimeout(wait); first = null; };
  const over = (h: Held): void => {
    const on = document.elementFromPoint(h.at.x, h.at.y);
    if (on !== h.over && h.over) tell('dragleave', h.over, h);
    h.over = on;
    if (on) tell('dragover', on, h);
  };
  /** Once a picture: near the upper or lower edge the list comes along. */
  const follow = (): void => {
    const h = held;
    if (!h) return;
    const list = listOf(h.over ?? h.from), box = list?.getBoundingClientRect(), was = list?.scrollTop;
    if (list && box) list.scrollTop += h.at.y < box.top + edgePx ? -stepPx : h.at.y > box.bottom - edgePx ? stepPx : 0;
    if (list && list.scrollTop !== was) over(h);
    h.frame = requestAnimationFrame(follow);
  };
  const place = (h: Held): void => { h.tag.style.transform = `translate(${h.at.x}px, ${h.at.y}px) translate(-50%, -170%)`; };
  const lift = (): void => {
    if (!first) return;
    const { from, x, y } = first, tag = document.createElement('div'), h: Held = { from, data: new DataTransfer(), tag, over: null, at: { x, y }, frame: 0 };
    if (!tell('dragstart', from, h) || !h.data.types.length) return forget();
    tag.className = 'finger-drag';
    tag.setAttribute('aria-hidden', 'true');
    tag.textContent = from.title || from.querySelector('button')?.textContent || '';
    document.body.appendChild(tag);
    from.classList.add('lifted');
    navigator.vibrate?.(12);
    held = h;
    place(h);
    follow();
  };
  const end = (drop: boolean): void => {
    forget();
    const h = held;
    if (!h) return;
    held = null;
    cancelAnimationFrame(h.frame);
    h.tag.remove();
    h.from.classList.remove('lifted');
    if (h.over) tell(drop ? 'drop' : 'dragleave', h.over, h);
    tell('dragend', h.from, h);
  };
  const down = (e: TouchEvent): void => {
    // A second finger: nothing is moved.
    if (e.touches.length > 1) return end(false);
    const from = (e.target as Element).closest<HTMLElement>('[draggable="true"]'), t = e.touches[0]!;
    // What is typed in, ticked or slid has its own use for a finger that rests.
    if (!from || (e.target as Element).closest('input, select, textarea')) return;
    first = { id: t.identifier, x: t.clientX, y: t.clientY, from, when: e.timeStamp };
    wait = window.setTimeout(lift, holdMs);
  };
  const move = (e: TouchEvent): void => {
    const t = [...e.touches].find((q) => q.identifier === first?.id);
    if (!t || !first) return;
    // A busy page hears of the time late: what counts is how long the finger rested.
    if (!held && e.timeStamp - first.when >= holdMs) { clearTimeout(wait); lift(); }
    if (!first) return;
    if (!held) return void (Math.hypot(t.clientX - first.x, t.clientY - first.y) > tapPx && forget());
    // The page stays where it is while something is carried over it.
    if (e.cancelable) e.preventDefault();
    held.at = { x: t.clientX, y: t.clientY };
    place(held);
    over(held);
  };
  const up = (e: TouchEvent): void => {
    // It was carried, not tapped.
    if (held && e.cancelable) e.preventDefault();
    end(true);
  };
  const cancel = (): void => end(false);
  // Some phones have a drag of their own for a long press, and a menu: one of both is enough.
  const own = (e: DragEvent): void => { if (e.isTrusted && first) { e.preventDefault(); e.stopPropagation(); } };
  const menu = (e: Event): void => { if (first) e.preventDefault(); };
  const heard = [['touchstart', down], ['touchmove', move], ['touchend', up], ['touchcancel', cancel], ['dragstart', own], ['contextmenu', menu]] as [string, EventListener][];
  for (const [what, f] of heard) host.addEventListener(what, f, { passive: false, capture: what === 'dragstart' });
  return () => {
    end(false);
    for (const [what, f] of heard) host.removeEventListener(what, f, { capture: what === 'dragstart' });
  };
}
export const useFingerDrag = (host: RefObject<HTMLElement | null>): void => { useEffect(() => (host.current ? fingerDrag(host.current) : undefined), [host]); };
