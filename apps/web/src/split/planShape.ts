/** What the plan of Split it for me shows: each planned part in its own colour, with the edge of the one being changed. Plain functions, so they can be timed without the worker. */
import { neighboursOf, unpackChoice, type TriMesh } from '@charm-studio/mesh';

type Mesh = TriMesh & { source: Int32Array };
export interface PlanShown { positions: Float32Array; indices: Uint32Array; tint: Float32Array; edge: Float32Array; objects?: string[]; steps?: number }

/** Colours that tell the planned parts apart, the rest stays grey. */
export const PLAN_TINTS: [number, number, number][] = [[230, 75, 60], [60, 140, 230], [250, 190, 40], [90, 190, 110], [170, 100, 210], [240, 130, 190], [60, 200, 200], [150, 110, 70], [120, 120, 240], [200, 220, 80]];

/** The triangle beside each side of each triangle, per part: worked out once, as every click of an edit shows the plan again. */
const nearOf = new WeakMap<Mesh, Int32Array>();
export function near(mesh: Mesh): Int32Array {
  let n = nearOf.get(mesh);
  if (!n) nearOf.set(mesh, (n = Int32Array.from(neighboursOf(mesh.indices, mesh.positions.length / 3))));
  return n;
}
/** The choices of a part as triangles, by their text: only the part being changed differs from one click to the next. Those of all parts of a plan and of the last few changes are kept. */
const masksOf = new WeakMap<Mesh, Map<string, Uint8Array>>();
export function maskOf(mesh: Mesh, object: string): Uint8Array {
  let known = masksOf.get(mesh);
  if (!known) masksOf.set(mesh, (known = new Map()));
  let on = known.get(object);
  if (!on) {
    if (known.size >= 64) known.delete(known.keys().next().value!);
    known.set(object, (on = unpackChoice(mesh, object)));
  }
  return on;
}

const BODY_TINT = [70, 84, 120];
/**
 * The planned parts as triangles of their own, each with its tint. `only`: the part being changed; the others are faint, and only its
 * edge is drawn. A triangle in two parts of the plan goes with the one that is cut first; blank ones are not in the plan. `whole`: all
 * of that one part is seen, also what lies in a part that is cut before it. `lit` can also be several parts that were chosen, -1 the body.
 */
export function planShape(mesh: Mesh, objects: readonly string[], tints: readonly [number, number, number][] = PLAN_TINTS, lit?: number | readonly number[], whole = false): PlanShown {
  const x = mesh.indices, p = mesh.positions, beside = near(mesh), count = x.length / 3, owner = new Int32Array(count).fill(-1), tint: number[][] = [];
  const masks: (Uint8Array | null)[] = [], several = typeof lit === 'object' ? lit : null, only = typeof lit === 'object' ? undefined : lit, faint = (i: number): boolean => (several ? !several.includes(i < objects.length ? i : -1) : only !== undefined && only !== i);
  let shade = 0, shown = 0;
  objects.forEach((object, i) => {
    masks.push(null);
    if (!object) return tint.push([]);
    const on = maskOf(mesh, object), linear = tints[shade++ % tints.length]!.map((v) => (v / 255) ** 2.2);
    tint.push(!faint(i) ? linear : linear.map((v) => 0.4 * v + 0.35));
    masks[i] = on;
    for (let t = 0; t < count; t++) if (on[t] && owner[t]! < 0) { owner[t] = i; shown++; }
  });
  // The body, chosen with others or alone.
  if (several?.includes(-1)) {
    const rest = Uint8Array.from(owner, (o) => (o < 0 ? 1 : 0)), i = masks.push(rest) - 1;
    tint.push(BODY_TINT.map((v) => (v / 255) ** 2.2));
    rest.forEach((v, t) => { if (v) { owner[t] = i; shown++; } });
  }
  if (whole && only !== undefined) masks[only]?.forEach((v, t) => { if (v) { if (owner[t]! < 0) shown++; owner[t] = only; } });
  const positions = new Float32Array(9 * shown), colour = new Float32Array(9 * shown), edge: number[] = [], mine = only === undefined ? null : masks[only];
  let at = 0;
  for (let t = 0; t < count; t++) {
    const i = owner[t]!;
    if (i < 0) continue;
    const c = tint[i]!;
    for (let k = 0; k < 3; k++, at += 3) {
      const v = 3 * x[3 * t + k]!;
      positions[at] = p[v]!; positions[at + 1] = p[v + 1]!; positions[at + 2] = p[v + 2]!;
      colour[at] = c[0]!; colour[at + 1] = c[1]!; colour[at + 2] = c[2]!;
    }
  }
  // The edge of each part shown (or of the one being changed): sides whose neighbour is not in that part.
  for (let t = 0; t < count; t++) {
    const i = owner[t]!;
    if (i < 0 || faint(i)) continue;
    const on = mine ?? masks[i]!;
    for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!;
      if (o >= 0 && on[o]) continue;
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) edge.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
    }
  }
  return { positions, indices: Uint32Array.from({ length: 3 * shown }, (_, i) => i), tint: colour, edge: Float32Array.from(edge) };
}
