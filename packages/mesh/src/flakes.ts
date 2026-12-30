/**
 * Flakes that a cut through a groove left on a part, taken off again (cleanup 14): thinner than a printer makes a line of, so they would be
 * left out or come out as a loose fin. Found as the check before printing finds them (`checkParts`), and only there is anything taken:
 * what is thinner than `thinMm`, with `marginMm` more on every side. The rest of the part stays as it is, to the last corner of its triangles.
 */
import type { Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import { prepare, read, type Local } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import { checkParts, type PartsCheckSizes, type PartsFinding } from './partsCheck';
import { TriTree } from './tree';
import { MeshError, type Vec3 } from './types';

/** `nearMm`: how far round a flake that was found thin places are taken as well, so that no edge as thin stays. `mostMm3`: never more than this from one part. */
export interface FlakeSizes { thinMm: number; marginMm: number; nearMm: number; mostMm3: number }

/** What comes loose below this is a crumb and goes too, mm3. */
const CRUMB_MM3 = 0.05;
const flakesOf = (mesh: Local, check: PartsCheckSizes): PartsFinding[] => {
  const work = checkParts([{ mesh, ways: [] }], [], check);
  let r = work.next();
  while (!r.done) r = work.next();
  return r.value.filter((f) => f.flake);
};

/** Outward direction for inspecting a patch of skin or a loose flake. */
export function skinNormal(q: [Vec3, Vec3, Vec3]): Vec3 | null {
  const u = q[1].map((v, i) => v - q[0][i]!), w = q[2].map((v, i) => v - q[0][i]!), n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], long = Math.hypot(...n);
  if (!(long > 1e-7)) return null;
  return n.map((v) => v / long) as Vec3;
}

/** The part without its flakes; the same object when it has none, or when taking them off would not leave a sound part with fewer. */
export function withoutFlakes(engine: Engine, mesh: Local, check: PartsCheckSizes, { thinMm, marginMm, nearMm, mostMm3 }: FlakeSizes): Local {
  const found = flakesOf(mesh, check);
  if (!found.length) return mesh;
  try {
    const made = withSolids((own): Local | null => {
      const { positions: p, indices: x } = mesh, whole = new TriTree(p, x), places = found.map((f) => new TriTree(f.face.positions, f.face.indices)), tools: Manifold[] = [];
      for (let t = 0; t < mesh.source.length; t++) {
        const q = [0, 1, 2].map((k) => [0, 1, 2].map((i) => p[3 * x[3 * t + k]! + i]!)) as [Vec3, Vec3, Vec3], mid = [0, 1, 2].map((i) => (q[0][i]! + q[1][i]! + q[2][i]!) / 3) as Vec3;
        if (!places.some((place) => place.nearest(mid[0], mid[1], mid[2], nearMm) < nearMm)) continue;
        const out = skinNormal(q);
        if (!out) continue;
        let deep = Infinity;
        whole.ray(mid.map((v, i) => v - 1e-4 * out[i]!) as Vec3, out.map((v) => -v) as Vec3, (o, far) => { if (o !== t && far < deep) deep = far; }, 2 * thinMm);
        if (deep > thinMm) continue;
        const wide = q.map((v) => { const e = v.map((c, i) => c - mid[i]!), l = Math.hypot(...e) || 1; return v.map((c, i) => c + (marginMm * e[i]!) / l); });
        tools.push(own(engine.Manifold.hull([marginMm, -deep - marginMm].flatMap((h) => wide.map((v) => v.map((c, i) => c + h * out[i]!) as Vec3)))));
      }
      if (!tools.length) return null;
      const { bodies, originalId } = prepare(engine, mesh, own);
      if (bodies.length !== 1) return null;
      const before = bodies[0]!.solid(), pieces = own(before.subtract(own(engine.Manifold.union(tools)))).decompose().map(own).sort((a, b) => b.volume() - a.volume()), [main, ...crumbs] = pieces;
      if (!main || crumbs.some((c) => c.volume() > CRUMB_MM3) || before.volume() - main.volume() > mostMm3) return null;
      const less = read(main, originalId);
      return { ...less, source: less.source.map((s) => (s < 0 ? -1 : mesh.source[s]!)) };
    });
    return made && checkMesh(engine, made).ready && flakesOf(made, check).length < found.length ? made : mesh;
  } catch (e) {
    if (!(e instanceof MeshError) || isFatal(e)) throw e;
    return mesh;
  }
}
