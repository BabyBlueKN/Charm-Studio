/** Cuts of a grid moved by hand before anything is cut: how far each can go, how large the pieces beside it get, and whether the printer takes them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { spanIn, railRoomMm, planesOf, type GridCounts, type GridCuts, type GridPlane, type GridSpan, type Vec3 } from '@charm-studio/mesh';

/** A grid that is being set up. `cuts`: null until the places are chosen. `face`: which of them go through the face. `picked`: the one chosen by a click. */
export interface GridPlan { part: string; counts: GridCounts; fits: boolean; /** The largest piece the printer takes, mm. */ room: Vec3; cuts: GridCuts | null; span: GridSpan | null; face: readonly number[]; picked: number | null; moved: boolean }
export interface Ends { min: Vec3; max: Vec3 }

const at = ({ min, max }: Ends, k: number, share: number): number => min[k]! + share * (max[k]! - min[k]!);
const listOf = (cuts: GridCuts, { k, layer }: GridPlane): readonly number[] => (k === 2 ? cuts.up : cuts.layers[layer]![k === 0 ? 'x' : 'y']);
/** Where a layer begins and ends, as shares of the height. */
const heights = ({ up }: GridCuts, layer: number): [number, number] => [up[layer - 1] ?? 0, up[layer] ?? 1];

/** The same cuts with one moved to a share of the part, at least `leastMm` from the ones beside it and from the ends, on a small part a quarter of the way between them. */
export function moveCut(cuts: GridCuts, id: number, share: number, size: Vec3, leastMm: number): GridCuts {
  const plane = planesOf(cuts)[id]!, { k, layer, index } = plane, list = listOf(cuts, plane), least = Math.min(leastMm / (size[k] || 1), ((list[index + 1] ?? 1) - (list[index - 1] ?? 0)) / 4), low = (list[index - 1] ?? 0) + least, high = (list[index + 1] ?? 1) - least;
  const now = list.map((v, i) => (i === index ? Math.min(high, Math.max(low, share)) : v));
  return k === 2 ? { ...cuts, up: now } : { ...cuts, layers: cuts.layers.map((l, i) => (i === layer ? { ...l, [k === 0 ? 'x' : 'y']: now } : l)) };
}
/** Count only cut faces inside the span of this layer. */
function width(a: number, b: number, low: number, high: number, from: number, to: number): number {
  const body = Math.min(b, high) - Math.max(a, low);
  if (body <= 0) return 0;
  const sides = Number(a > low) + Number(b < high);
  return Math.min(high - low, body + railRoomMm(splitterDefaults.gridCut.places, from, to, sides));
}

/** How large the pieces are to both sides of a cut, mm across it: the part's own ends count, not those of its box. And where the middle of each is. */
export function besideCut({ cuts, span }: { cuts: GridCuts; span: GridSpan }, part: Ends, id: number): [{ mm: number; at: Vec3 }, { mm: number; at: Vec3 }] {
  const plane = planesOf(cuts)[id]!, { k, layer, index, share } = plane, list = listOf(cuts, plane), [from, to] = heights(cuts, layer), all = spanIn(span, k === 2 ? 0 : from, k === 2 ? 1 : to);
  const ends = k === 2 ? [part.min[2], part.max[2]] : [all[2 * k]!, all[2 * k + 1]!], here = at(part, k, share), low = Math.max(ends[0]!, index ? at(part, k, list[index - 1]!) : -Infinity), high = Math.min(ends[1]!, index + 1 < list.length ? at(part, k, list[index + 1]!) : Infinity);
  const middle: Vec3 = [(all[0] + all[1]) / 2, (all[2] + all[3]) / 2, k === 2 ? 0 : at(part, 2, (from + to) / 2)], side = (a: number, b: number): { mm: number; at: Vec3 } => ({ mm: k === 2 ? b - a : width(a, b, ends[0]!, ends[1]!, from, to), at: middle.map((v, q) => (q === k ? (a + b) / 2 : v)) as Vec3 });
  return [side(low, here), side(here, high)];
}
/** The largest piece of the grid each way, and whether the printer takes all of them, the plate either way round. */
export function largest({ cuts, span, room }: { cuts: GridCuts; span: GridSpan; room: Vec3 }, part: Ends): { size: Vec3; fits: boolean } {
  const size: Vec3 = [0, 0, 0];
  let fits = true;
  cuts.layers.forEach((l, i) => {
    const [low, high] = heights(cuts, i), ends = spanIn(span, low, high), tall = at(part, 2, high) - at(part, 2, low);
    const wide = ([0, 1] as const).map((k) => { const list = [ends[2 * k]!, ...l[k ? 'y' : 'x'].map((v) => at(part, k, v)), ends[2 * k + 1]!]; return Math.max(...list.slice(1).map((v, j) => width(list[j]!, v, list[0]!, list.at(-1)!, low, high))); }) as [number, number];
    [...wide, tall].forEach((v, k) => { size[k] = Math.max(size[k]!, v); });
    // A hair of rounding is no piece that is too large.
    const ok = (a: number, b: number): boolean => a <= b + 0.05;
    fits &&= ok(tall, room[2]) && ((ok(wide[0], room[0]) && ok(wide[1], room[1])) || (ok(wide[0], room[1]) && ok(wide[1], room[0])));
  });
  return { size, fits };
}
