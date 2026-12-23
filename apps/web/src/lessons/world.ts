/** The facts the steps of a lesson look at, read from the app's state and, where a page keeps them to itself, from the page. */
import { viewOfModel, useModel } from '../split/model';
import { docStore, useApp } from '../state/app';
import { openedPage } from '../state/pages';
import { artworkLongest } from '../ui/simpleParts';
import { FIRST_WORDS } from '../ui/TextEditor';
import { DOT, type Target, type World } from './lessons';

export function readWorld(): World {
  const { nodes } = docStore.project, all = Object.values(nodes), { selection } = useApp.getState(), m = useModel.getState();
  const stamp = all.find((n) => n.kind === 'stamp'), typed = document.querySelector<HTMLTextAreaElement>('[data-testid="text-content"]')?.value.trim();
  return {
    page: openedPage(),
    shapePicked: !!document.querySelector('[data-testid^="studio-library-"][aria-checked="true"]'),
    typed: typed && typed !== FIRST_WORDS ? typed : null,
    hasCutter: all.some((n) => n.kind === 'cutter'),
    stampWords: all.flatMap((n) => (n.kind === 'stamp' && n.artwork.text ? [n.artwork.text.content] : []))[0] ?? null,
    chosen: selection.length === 1 ? nodes[selection[0]!]?.kind ?? null : null,
    size: stamp ? artworkLongest(stamp) : null,
    saved: !!document.querySelector('[data-testid="export-next-steps"]'),
    parts: m.now.parts.length,
    cutReady: !!m.plane && !!m.places?.length && !m.busy,
    apart: m.apart,
    dots: m.dots?.points ?? null,
  };
}
export const sameWorld = (a: World, b: World): boolean => (Object.keys(a) as (keyof World)[]).every((k) => a[k] === b[k]);

/* ------------------------------------------------------------------ where a control is */

export interface Box { left: number; top: number; right: number; bottom: number }
/** A control on the page. `box`: what can be seen of it, null when it is scrolled out of sight. */
export interface Found { target: Target; el: HTMLElement | null; box: Box | null }

const cross = (a: Box, b: Box): Box => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
export const wide = (b: Box): number => Math.max(0, b.right - b.left);
export const high = (b: Box): number => Math.max(0, b.bottom - b.top);

/** What is left of a control inside the boxes that scroll around it. */
function seen(el: HTMLElement): Box | null {
  const full = el.getBoundingClientRect();
  let box = cross(full, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflowY !== 'visible') box = cross(box, p.getBoundingClientRect());
  }
  return wide(box) >= Math.min(full.width, 16) && high(box) >= Math.min(full.height, 16) ? box : null;
}

/** Half the side of the square around a dot, px. */
const DOT_PX = 15;
function find(target: Target): Found | null {
  if (target === DOT) {
    const el = document.querySelector<HTMLElement>('[data-testid="parts-view"]'), at = useModel.getState().dots && viewOfModel.view?.dotsShown().dots.find((d) => d);
    if (!el || !at) return null;
    const r = el.getBoundingClientRect(), x = r.left + at[0], y = r.top + at[1];
    return { target, el, box: { left: x - DOT_PX, right: x + DOT_PX, top: y - DOT_PX, bottom: y + DOT_PX } };
  }
  // What lies behind an open page is inert: it cannot be used now.
  const el = [...document.querySelectorAll<HTMLElement>(target)].find((e) => !e.closest('[inert]') && wide(e.getBoundingClientRect()) > 0 && e.checkVisibility({ visibilityProperty: true }));
  return el ? { target, el, box: seen(el) } : null;
}
/** The first of the targets that is on the page. */
export function findTarget(targets: readonly Target[]): Found | null {
  for (const t of targets) {
    const f = find(t);
    if (f) return f;
  }
  return null;
}
