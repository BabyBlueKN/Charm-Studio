/**
 * Crumbs of a cut whose skin shows (cleanup 35; owner, 2026-12-30: no repairs by hand after an automatic split). `cutCrumbs` says what is too
 * small to be a part. Left out, a crumb with skin of the figure on it leaves a dent with a bare face; joined to the part it lies on, nothing
 * is missing, and at worst a speck has the colour beside it.
 */
import { closedParts, readTagged, solidOf } from './cleanSplit';
import { cutCrumbs, type CutCrumbSizes } from './cutCrumbs';
import type { Local } from './cut';
import { withSolids, type Engine } from './engine';
import { edges, triangleArea } from './topology';

interface Part { mesh: Local & { shown?: Int32Array }; volumeMm3: number; chosen: boolean }
export interface CrumbsBackSizes {
  /** A crumb with less skin that shows than this, mm2, is not worth it. */
  seenMm2: number;
  /** It hangs on a part only where they have so much face in common, as a share of the skin of it that shows: a speck on a point would break off. */
  heldShare: number;
  /** Where the two joined are no closed solid, points nearer than this, mm, become one: where faces lie on each other rounding leaves films between them. */
  closeMm: number;
}

const areaOf = ({ positions, indices }: Local): number => { let mm2 = 0; for (let t = 0; t < indices.length / 3; t++) mm2 += triangleArea(positions, indices, t); return mm2; };

/**
 * `parts` with each of `crumbs` that shows (`seenMm2` of it) made one solid with the part it has the most face in common with, largest first.
 * What hangs on none stays left out. Null when nothing went back. The parts keep their order, and which triangle of the file each of theirs is.
 */
export function crumbsBack<P extends Part>(engine: Engine, parts: readonly P[], crumbs: readonly P[], seenMm2: (mesh: Local) => number, sizes: CrumbsBackSizes): P[] | null {
  const now = [...parts];
  let any = false;
  const list = crumbs.map((crumb) => ({ crumb, seen: seenMm2(crumb.mesh) })).filter(({ seen }) => seen >= sizes.seenMm2).sort((a, b) => b.crumb.volumeMm3 - a.crumb.volumeMm3);
  for (const { crumb, seen } of list) {
    const joined = now.map((part) => (near(part.mesh, crumb.mesh) ? together(engine, part, crumb, sizes.closeMm) : null)), best = joined.reduce((b, q, i) => (q && q.faceMm2 > (joined[b]?.faceMm2 ?? 0) ? i : b), -1), made = joined[best];
    if (!made || made.faceMm2 < sizes.heldShare * seen) continue;
    now[best] = made.part;
    any = true;
  }
  return any ? now : null;
}

/** Whether a point of a cut face of the one is a point of the other: what lies on it has such points, as both were cut by the same face. */
function near(a: Local, b: Local): boolean {
  const at = (m: Local, v: number): string => `${m.positions[3 * v]},${m.positions[3 * v + 1]},${m.positions[3 * v + 2]}`, cut = new Set<string>();
  b.source.forEach((s, t) => { if (s < 0) for (let k = 0; k < 3; k++) cut.add(at(b, b.indices[3 * t + k]!)); });
  return a.source.some((s, t) => s < 0 && [0, 1, 2].some((k) => cut.has(at(a, a.indices[3 * t + k]!))));
}

/** Both as one closed solid, and the face they had in common, mm2; null when they are none. */
function together<P extends Part>(engine: Engine, part: P, crumb: P, closeMm: number): { part: P; faceMm2: number } | null {
  return withSolids((own) => {
    // Every triangle by its number in the two of them, so that all that is known of it can be handed on.
    const n = part.mesh.source.length, numbered = (m: Local, from: number): Local => ({ ...m, source: Int32Array.from(m.source, (_, t) => from + t) });
    const tags: Parameters<typeof solidOf>[3] = [], solid = own(engine.Manifold.union([solidOf(engine, own, numbered(part.mesh, 0), tags), solidOf(engine, own, numbered(crumb.mesh, n), tags)]));
    const was = (of: 'source' | 'shown') => (t: number): number => (t < 0 ? -1 : t < n ? (part.mesh[of] ?? part.mesh.source)[t]! : (crumb.mesh[of] ?? crumb.mesh.source)[t - n]!);
    for (const from of [solid, null]) {
      const whole = from ?? own(solid.simplify(closeMm)), made = readTagged(whole, tags);
      // One more shell than the part had: it only lies against it, or left a hollow between them.
      if (!made.indices.length || edges(made.indices).shells > edges(part.mesh.indices).shells) return null;
      const mesh = { ...made, source: made.source.map(was('source')), ...((part.mesh.shown || crumb.mesh.shown) && { shown: made.source.map(was('shown')) }) };
      const [closed] = closedParts(part.mesh, [{ mesh }]) ?? [];
      if (closed) return { part: { ...part, mesh: closed.mesh, volumeMm3: whole.volume() }, faceMm2: (areaOf(part.mesh) + areaOf(crumb.mesh) - areaOf(closed.mesh)) / 2 };
    }
    return null;
  });
}

/**
 * The parts of a cut without the lumps that nobody asked for: what came loose beside the largest piece of its side with at most `skinShare` of its
 * surface skin of the figure, however large, is made one solid with the part it lies on, and so is a crumb (`crumbs`) that shows. One of 1038 mm3 lay
 * between a head of hair and a collar as a part of its own. So is one of up to `leftMm3`, whatever skin it has. What hangs on no part stays as it is. Null when there is no such thing.
 */
export function lumpsBack<P extends Part>(engine: Engine, parts: readonly P[], seenMm2: (mesh: Local) => number, sizes: CrumbsBackSizes & { skinShare: number; leftMm3: number }, crumbs: CutCrumbSizes): P[] | null {
  const small = cutCrumbs(parts, crumbs), largest = (chosen: boolean): number => parts.reduce((b, p, i) => (p.chosen === chosen && !(p.volumeMm3 <= (parts[b]?.volumeMm3 ?? 0)) ? i : b), -1), keep = [largest(true), largest(false)];
  const skinOf = ({ positions, indices, source }: Local): number => source.reduce((sum, s, t) => sum + (s >= 0 ? triangleArea(positions, indices, t) : 0), 0);
  const lumps = parts.filter((p, i) => !keep.includes(i) && (small[i] || (!p.chosen && p.volumeMm3 <= sizes.leftMm3) || skinOf(p.mesh) <= sizes.skinShare * areaOf(p.mesh))).sort((a, b) => b.volumeMm3 - a.volumeMm3);
  let now = [...parts], any = false;
  for (const lump of lumps) {
    // Another one may have become a part of it by now.
    if (!now.includes(lump)) continue;
    const back = crumbsBack(engine, now.filter((p) => p !== lump), [lump], (mesh) => (small[parts.indexOf(lump)] ? seenMm2(mesh) : Math.max(seenMm2(mesh), sizes.seenMm2)), sizes);
    if (back) { now = back; any = true; }
  }
  return any ? now : null;
}
