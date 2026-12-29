/** The part of a view that nothing else lies on, so that what floats over the view keeps clear of its bars and of the properties. */
import { useLayoutEffect, useState, type RefObject } from 'react';

export interface Box { left: number; top: number; right: number; bottom: number }
/** `over`: the buttons that float in that part, the view cube and the assistant. */
export interface Room extends Box { over: Box[] }

const measure = (view: HTMLElement): Room => {
  const v = view.getBoundingClientRect(), box = (el: Element | null | undefined) => { const r = el?.getBoundingClientRect(); return r?.width ? r : null; };
  const tools = box(view.querySelector('.art-tools')), bar = box(view.querySelector('.art-bar, .picture-bar')), below = box(document.querySelector('.props-window'));
  // On a phone they are below the view, not over it.
  const props = below && below.top < v.bottom - 1 ? below : null;
  return {
    left: Math.round(tools ? tools.right - v.left + 6 : 4),
    top: Math.round(bar ? bar.bottom - v.top + 6 : 4),
    right: Math.round(Math.max(0, Math.min(v.width, props ? props.left - v.left : Infinity)) - 4),
    bottom: Math.round(v.height),
    over: [view.querySelector('.view-cube-corner'), document.querySelector('.chat-bubble')].map(box).filter((b) => !!b)
      .map((b) => ({ left: Math.round(b.left - v.left), top: Math.round(b.top - v.top), right: Math.round(b.right - v.left), bottom: Math.round(b.bottom - v.top) })),
  };
};

/** Where something of this size goes when it wants to be at `x`, `y`: beside or below the floating buttons. Nothing when it has no place. */
export function placeIn(room: Room, x: number, y: number, width: number, height: number): { left: number; top: number } | null {
  if (room.right - room.left < width) return null;
  let left = Math.min(Math.max(room.left, x), room.right - width), top = Math.max(room.top, Math.min(y, room.bottom - height));
  for (const b of room.over) {
    if (left >= b.right || left + width <= b.left || top >= b.bottom || top + height <= b.top) continue;
    if (b.left - 6 - width >= room.left) left = b.left - 6 - width;
    else top = b.bottom + 6;
  }
  const clear = room.over.every((b) => left >= b.right || left + width <= b.left || top >= b.bottom || top + height <= b.top);
  return clear && top + height <= room.bottom ? { left, top } : null;
}

/** `el` is anything inside the view (a `.art-view` or `.viewport`). Nothing until it has been measured, which is before the browser paints. */
export function useViewRoom(el: RefObject<HTMLElement | null>): Room | null {
  const [room, setRoom] = useState<Room | null>(null);
  // Also after every render: the bars and the properties change with what is chosen.
  useLayoutEffect(() => {
    const view = el.current?.closest<HTMLElement>('.art-view, .viewport');
    if (!view) return;
    const place = () => { const next = measure(view); setRoom((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)); };
    place();
    const seen = new ResizeObserver(place);
    [view, ...view.querySelectorAll('.art-bar, .art-tools, .picture-bar'), ...document.querySelectorAll('.props-window, .chat-area')].forEach((x) => seen.observe(x));
    return () => seen.disconnect();
  });
  return room;
}
