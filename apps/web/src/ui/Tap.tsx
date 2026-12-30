/**
 * "Click" for a mouse, "Tap" for a finger or a pen: one text, and the word goes by what was used last. Before anything was used it goes by what
 * the device has. What needs a key, the right button or a double click is left out for a finger, or stays as it is where it is all that is said.
 */
import { cloneElement, Fragment, isValidElement, useSyncExternalStore, type ReactElement, type ReactNode } from 'react';

const WORDS: Record<string, string> = { click: 'tap', clicks: 'taps', clicked: 'tapped', clicking: 'tapping' };
/** Not in "Right-click", "right click", "Shift + click" or "Shift and click". */
const CLICK = /(?<!-|\+ ?|\b[Rr]ight |\b(?:Shift|Ctrl|Alt)\b[^.]{0,20})\b[Cc]lick(?:s|ed|ing)?\b/g;
/** What only a mouse and a keyboard do: left out for a finger, unless nothing else would be said. */
const HANDS = /\b[Rr]ight[- ]click|\bdouble-click|\b(?:Hold|with) (?:Shift|Ctrl|Alt)\b|\bShift-click/i;
export function tapText(text: string): string {
  const all = text.split(/(?<=[.!?]) /), left = HANDS.test(text) ? all.filter((t) => !HANDS.test(t)) : all;
  return (left.some((t) => t.trim()) ? left.join(' ') : text)
    .replace(CLICK, (w) => { const t = WORDS[w.toLowerCase()]!; return w[0] === 'C' ? t[0]!.toUpperCase() + t.slice(1) : t; })
    .replace(/\bunder the pointer\b/g, 'under your finger').replace(/\bwith the wheel\b/g, 'with two fingers');
}

/** The same for what is on the page: also in elements of the page inside it. A component of ours asks for itself. */
export function tapNode(node: ReactNode): ReactNode {
  if (typeof node === 'string') return tapText(node);
  if (Array.isArray(node)) return node.map(tapNode) as ReactNode[];
  if (!isValidElement(node)) return node;
  const it = node as ReactElement<{ children?: ReactNode }>;
  if ((typeof it.type !== 'string' && it.type !== Fragment) || it.props.children === undefined) return node;
  const inside = it.props.children;
  return Array.isArray(inside) ? cloneElement(it, undefined, ...(inside as ReactNode[]).map(tapNode)) : cloneElement(it, undefined, tapNode(inside));
}

let finger = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches, pressed = finger;
const asking = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { pressed = e.pointerType === 'touch' || e.pointerType === 'pen'; }, true);
  // Not while it is pressed: a text of another length must not move the button away from under the finger. A key says nothing (`detail` 0).
  window.addEventListener('click', (e) => {
    if (!e.detail || pressed === finger) return;
    finger = pressed;
    asking.forEach((f) => f());
  }, true);
}
const ask = (f: () => void): (() => void) => { asking.add(f); return () => { asking.delete(f); }; };
export const useFinger = (): boolean => useSyncExternalStore(ask, () => finger, () => false);

/** For names and labels: gives the text with the right word. */
export function useTap(): (text: string) => string {
  return useFinger() ? tapText : (text) => text;
}
/** Around a text about what is done at the computer, read on a phone: it stays as it is, also inside a `Tap`. */
export const AtComputer = ({ children }: { children: ReactNode }): ReactNode => children;
/** Around a text on the page. */
export function Tap({ children }: { children: ReactNode }) {
  const said = <>{children}</>;
  return useFinger() ? tapNode(said) : said;
}
