/**
 * The deep flat back of an inlay, an eye or a mouth (owner, 2026-12-27, after a print: one of two eyes of 8 x 7 mm failed. They were 1 to
 * 1.5 mm thick behind their edge, stood tilted on a pillar, and their lower edge began in the air). It goes down from its outline to one
 * plane square to its way out, its sides closing by a few degrees; what is narrow, a lash, goes down as wide as it is, and what lies open
 * under a lash is filled. So each layer lies on the one before, and the seen edge is far from the plate.
 *
 * Everything here is in the frame of the part: out is up. NOT TESTED in print: a set made so by hand is being printed.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import type { Own } from './cut';
import type { Engine } from './engine';

export interface DeepSizes {
  /** It is so thick in all: this share of the size of its face (the root of its area), between the least and the most, mm. By its own real size, not by that of the figure. */
  thickShare: number; leastMm: number; mostMm: number;
  /** Shares of that thickness, tried from the first to the last until the body has room; the back lies at least `faceMm` under the lowest skin. */
  tries: readonly number[]; faceMm: number;
  /** Its sides close by this, in steps of `stepMm`; what is narrower than `narrowMm` stays as wide as it is. */
  closeDeg: number; stepMm: number; narrowMm: number;
  /** Room beside its walls, only behind the seen edge, and under its back; the lowest `spreadHighMm` of the socket are `spreadMm` wider, for a first layer that is pressed wide. */
  gapMm: number; endGapMm: number; spreadMm: number; spreadHighMm: number;
  /** Material that stays behind the socket and round its deeper half, mm. */
  wallMm: number;
  /** It lies in the surface when its edge goes round this share of what is seen of it: a flower that stands on a foot does not. */
  edgeShare: number;
}

/** Slabs overlap by this, mm, so that no two faces only touch. */
const OVER_MM = 0.01;
/** What stays as wide as it is still goes in by this at each step, for the same reason. */
const CREEP_MM = 0.003;
/** Smaller than this it is no place where a layer begins, mm2: the nozzle lays a dot of 0.1. */
const DOT_MM2 = 0.02;
type Keep = (section: CrossSection) => CrossSection;
export interface Slab { from: number; to: number; at: CrossSection }

/** How thick it is to be in all, mm. */
export const deepThick = (faceMm2: number, s: Pick<DeepSizes, 'thickShare' | 'leastMm' | 'mostMm'>): number => Math.min(s.mostMm, Math.max(s.leastMm, s.thickShare * Math.sqrt(faceMm2)));

/** One step down: the sides close by `by`, what is narrow stays. */
function lower(at: CrossSection, by: number, narrowMm: number, keep: Keep): CrossSection {
  const closed = keep(at.offset(-by, 'Round', 2, 16)), broad = keep(keep(at.offset(-narrowMm / 2, 'Round', 2, 16)).offset(narrowMm / 2 + 0.05, 'Round', 2, 16)), thin = keep(keep(at.offset(-CREEP_MM, 'Round', 2, 16)).subtract(broad));
  return keep(keep(closed.add(thin)).simplify(0.002));
}
/** From `top` down to `floor`: below `closes` the sides close. `more`: what comes in at a height, seen from above. */
export function goDown(top: number, floor: number, closes: number, begin: CrossSection | null, s: DeepSizes, keep: Keep, more?: (h: number) => CrossSection): Slab[] {
  const count = Math.max(1, Math.ceil((top - floor) / s.stepMm - 1e-6)), high = (top - floor) / count, by = Math.tan((s.closeDeg * Math.PI) / 180) * high, slabs: Slab[] = [];
  let at = begin;
  for (let i = count - 1; i >= 0; i--) {
    const from = floor + i * high, to = from + high;
    if (at && slabs.length && to <= closes + 1e-6) at = lower(at, by, s.narrowMm, keep);
    if (more) { const here = more(to); at = at ? keep(keep(at.add(here)).simplify(0.002)) : here; }
    if (at && !at.isEmpty()) slabs.push({ from, to, at });
  }
  return slabs;
}
/** Those slabs as one solid, wider by `wider`. */
export function stacked(engine: Engine, slabs: readonly Slab[], wider: number, own: Own, keep: Keep): Manifold {
  return own(engine.Manifold.union(slabs.map(({ from, to, at }, i) => own(own((wider ? keep(at.offset(wider, 'Round', 2, 16)) : at).extrude(to - from + (i ? OVER_MM : 0))).translate([0, 0, from])))));
}
/**
 * What lies open under a part, down to its flat back: where nothing is under something of it. Each slab is as wide as the part is a little
 * above it, so that nothing of it comes through the seen face. Null when that is nothing.
 */
export function openUnder(engine: Engine, part: Manifold, floor: number, s: DeepSizes, own: Own, keep: Keep): Manifold | null {
  const top = part.boundingBox().max[2], fine = { ...s, stepMm: s.stepMm / 2 }, slabs = goDown(top, floor, top, null, fine, keep, (h) => keep(keep(part.slice(h + 2 * OVER_MM)).offset(-0.02, 'Round', 2, 16)));
  if (!slabs.length) return null;
  const all = stacked(engine, slabs, 0, own, keep), open = own(all.subtract(part));
  return open.volume() > 0.01 ? all : null;
}
/** How much of its layers hangs out past the one below by more than the layer is high (45 degrees), mm2: its walls go in by tiny steps, which are no overhang to a printer. */
export function hangsOut(part: Manifold, keep: Keep, layerMm = 0.2): number {
  const { min, max } = part.boundingBox();
  let before = keep(part.slice(min[2] + layerMm / 2)), all = 0;
  for (let z = min[2] + 1.5 * layerMm; z < max[2]; z += layerMm) {
    const now = keep(part.slice(z));
    all += keep(now.subtract(keep(before.offset(layerMm, 'Round', 2, 16)))).area();
    before = now;
  }
  return all;
}
/** Places where a layer begins with nothing under it, for a part that stands on its back: each needs support, however small it is. */
export function startsInAir(part: Manifold, keep: Keep, layerMm = 0.08): { atMm: number; mm2: number }[] {
  const { min, max } = part.boundingBox(), found: { atMm: number; mm2: number }[] = [];
  let before = keep(part.slice(min[2] + layerMm / 2));
  for (let z = min[2] + 1.5 * layerMm; z < max[2]; z += layerMm) {
    const now = keep(part.slice(z));
    for (const piece of now.decompose().map(keep)) if (piece.area() > DOT_MM2 && keep(piece.intersect(before)).area() < 1e-4) found.push({ atMm: z - min[2], mm2: piece.area() });
    before = now;
  }
  return found;
}
