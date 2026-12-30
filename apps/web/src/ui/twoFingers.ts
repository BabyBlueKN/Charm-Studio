/** Two fingers on a flat picture: it stays under them, so they move it and, going apart or together, zoom it. */
export type Dot = readonly [x: number, y: number];
/** What is in the middle of the view (mm, y up) and how many pixels a millimetre has. */
export interface FlatView { cx: number; cy: number; s: number }

const middle = (a: Dot, b: Dot): Dot => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const apart = (a: Dot, b: Dot): number => Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]));

/** The view after the fingers went from `from` to `to`. Both in pixels from the middle of the view, y down. */
export function twoFingers(view: FlatView, from: readonly [Dot, Dot], to: readonly [Dot, Dot], [least, most]: readonly [number, number]): FlatView {
  const was = middle(...from), now = middle(...to), s = Math.min(most, Math.max(least, (view.s * apart(...to)) / apart(...from)));
  return { s, cx: view.cx + was[0] / view.s - now[0] / s, cy: view.cy - was[1] / view.s + now[1] / s };
}
