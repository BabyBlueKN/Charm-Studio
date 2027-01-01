/** The worker's side of "Give each area its own color": the areas between the grooves of a part, each in a filament of its own, as if put on by hand. */
import { areasWith, grooveAreas, packCoats, tintAreas, type GrooveAreas, type TriMesh } from '@charm-studio/mesh';
import { splitterDefaults } from '@charm-studio/defaults';
import type { FilamentCoat, HandPaint } from './handPaint';

type Mesh = TriMesh & { source: Int32Array };
/** `count`: how many areas, null for what is usual; `evenMm`: how far a border may move to become smooth; `pool`: the filaments, the body's first. */
export interface GrooveAsk { count: number | null; evenMm: number; pool: Omit<FilamentCoat, 'on'>[] }
export interface GroovePaint { hand: HandPaint; count: number; most: number }

/** The areas are looked for once: with more or fewer of them only their borders are worked out again. */
const known = new WeakMap<Mesh, GrooveAreas>();
export function groovePaint(mesh: Mesh, { count, evenMm, pool }: GrooveAsk): GroovePaint | null {
  const D = splitterDefaults.grooveColours;
  let found = known.get(mesh);
  if (!found) known.set(mesh, (found = grooveAreas(mesh, mesh.source, D.sizes)));
  const most = found.cuts.length + 1;
  if (most < 2 || !pool.length) return null;
  const n = Math.max(2, Math.min(most, Math.round(count ?? Math.min(D.usualMost, found.usual + 1))));
  // Smoothed, two tiny ones beside each other can become one. The filaments by all areas there are, so that more or fewer of them do not change the others.
  const tints = tintAreas(found.of, found.near, pool.length), of = areasWith(mesh, found, n, D.sizes, evenMm);
  return { hand: packCoats<FilamentCoat>(Uint8Array.from(of, (a) => (a < 0 ? 0 : tints.get(a)! + 1)), pool), count: new Set(of).size - (of.includes(-1) ? 1 : 0), most };
}
