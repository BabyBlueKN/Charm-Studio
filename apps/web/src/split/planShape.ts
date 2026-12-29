/** What the plan of Split it for me shows: each planned part in its own colour, with the edge of the one being changed. Plain functions, so they can be timed without the worker. */
import { splitterDefaults } from '@charm-studio/defaults';
import { evenSeam, fromEdge, neighboursOf, unpackChoice, type TriMesh } from '@charm-studio/mesh';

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

/** Skin this near to a drawn line is divided on it, mm: the line moves less than that (`splitterDefaults.evenSeam`). */
const LINE_MM = 3;
/** The triangles beside a drawn line, divided on it: which of the model is shown by others (`gone`), and those, with the part each is in and the triangle it lies on. */
interface Lined { gone: Uint8Array; positions: Float32Array; indices: Uint32Array; from: number[]; owner: number[]; /** The part that triangle was in. */ was: number[]; edge: { at: number[]; a: number; b: number }[] }
/**
 * A part that ends at a line drawn by hand is shown ending at the even line that the cut lays there (`evenSeam`), and not at the teeth of the triangles
 * (owner, 2026-12-28). Only what is shown changes: the choice, and so the cut, is as it was. `lined`: the places of such parts in the list. One whose
 * line cannot be laid is shown as it is.
 */
function onLines(mesh: Mesh, beside: Int32Array, owner: Int32Array, lined: readonly number[]): Lined {
  const { positions: p, indices: x, source } = mesh, gone = new Uint8Array(owner.length), positions: number[] = [], indices: number[] = [], from: number[] = [], own: number[] = [], was: number[] = [], edge: Lined['edge'] = [];
  for (const i of lined) {
    const on = Uint8Array.from(owner, (o) => (o === i ? 1 : 0)), out = fromEdge(mesh, beside, on, LINE_MM), into = fromEdge(mesh, beside, on, LINE_MM, true), ts: number[] = [], place = new Map<number, number>(), at: number[] = [], patch: number[] = [];
    for (let t = 0; t < on.length; t++) if (!gone[t] && (out[t]! < Infinity || into[t]! < Infinity)) ts.push(t);
    for (const t of ts) for (let k = 0; k < 3; k++) { const v = x[3 * t + k]!; let q = place.get(v); if (q === undefined) { place.set(v, (q = place.size)); at.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!); } patch.push(q); }
    const small = { positions: Float32Array.from(at), indices: Uint32Array.from(patch), source: Int32Array.from(ts, (t) => (source[t] === -1 ? -1 : 0)) };
    const made = ts.length ? evenSeam(small, Uint8Array.from(ts, (t) => on[t]!), { ...splitterDefaults.evenSeam, speckMm2: 0 }) : null;
    if (!made) continue;
    // What goes over to the other side there is in the part that lies nearest on that side.
    const side = Int32Array.from(ts, (t) => (on[t] ? -2 : owner[t]!)), near = neighboursOf(small.indices, at.length / 3), todo = [...ts.keys()].filter((q) => side[q] !== -2);
    for (let q = 0; q < todo.length; q++) for (let k = 0; k < 3; k++) { const o = near[3 * todo[q]! + k]!; if (o >= 0 && side[o] === -2) { side[o] = side[todo[q]!]!; todo.push(o); } }
    const m = made.mesh, first = positions.length / 3, base = own.length, next = neighboursOf(m.indices, m.positions.length / 3), its = Array.from(made.on, (v, c) => (v ? i : side[m.source[c]!]!));
    for (const v of m.positions) positions.push(v);
    for (const v of m.indices) indices.push(first + v);
    its.forEach((o, c) => {
      own.push(o);
      from.push(ts[m.source[c]!]!);
      was.push(owner[ts[m.source[c]!]!]!);
      for (let k = 0; k < 3; k++) { const b = next[3 * c + k]!; if (b >= 0 && its[b] !== o) edge.push({ at: [indices[3 * (base + c) + k]!, indices[3 * (base + c) + ((k + 1) % 3)]!], a: base + c, b: base + b }); }
    });
    for (const t of ts) gone[t] = 1;
  }
  return { gone, positions: Float32Array.from(positions), indices: Uint32Array.from(indices), from, owner: own, was, edge };
}
/** The last ones worked out, per model: pointing at one part after another shows the same plan. */
const linesOf = new WeakMap<Mesh, { key: string; lines: Lined }>();
function linesIn(mesh: Mesh, objects: readonly string[], beside: Int32Array, owner: Int32Array, lined: readonly number[]): Lined {
  const key = `${lined.join()} ${objects.join(' ')}`, was = linesOf.get(mesh);
  if (was?.key === key) return was.lines;
  const lines = onLines(mesh, beside, owner, lined);
  linesOf.set(mesh, { key, lines });
  return lines;
}

const BODY_TINT = [70, 84, 120];
/**
 * The planned parts as triangles of their own, each with its tint. `only`: the part being changed; the others are faint, and only its
 * edge is drawn. A triangle in two parts of the plan goes with the one that is cut first; blank ones are not in the plan. `whole`: all
 * of that one part is seen, also what lies in a part that is cut before it. `lit` can also be several parts that were chosen, -1 the body.
 * `lined`: the parts that end at a line drawn by hand (`onLines`).
 */
export function planShape(mesh: Mesh, objects: readonly string[], tints: readonly [number, number, number][] = PLAN_TINTS, lit?: number | readonly number[], whole = false, lined: readonly number[] = []): PlanShown {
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
  const drawn = lined.filter((i) => objects[i]), lines = drawn.length ? linesIn(mesh, objects, beside, owner, drawn) : null, body = several?.includes(-1) ? objects.length : -1;
  // The body, chosen with others or alone.
  if (several?.includes(-1)) {
    const rest = Uint8Array.from(owner, (o) => (o < 0 ? 1 : 0)), i = masks.push(rest) - 1;
    tint.push(BODY_TINT.map((v) => (v / 255) ** 2.2));
    rest.forEach((v, t) => { if (v) { owner[t] = i; shown++; } });
  }
  if (whole && only !== undefined) masks[only]?.forEach((v, t) => { if (v) { if (owner[t]! < 0) shown++; owner[t] = only; } });
  // Beside a drawn line each of the smaller triangles is in the part it was given there; the whole of the one pointed at goes before that.
  const now = lines && lines.owner.map((o, c) => { const t = lines.from[c]!; return whole && only !== undefined && masks[only]?.[t] && lines.was[c] !== only ? only : o < 0 ? body : o; });
  if (lines && now) { shown += now.reduce((s, o) => s + (o >= 0 ? 1 : 0), 0); owner.forEach((o, t) => { if (o >= 0 && lines.gone[t]) shown--; }); }
  const positions = new Float32Array(9 * shown), colour = new Float32Array(9 * shown), edge: number[] = [], mine = only === undefined ? null : masks[only];
  let at = 0;
  const put = (i: number, p: Float32Array, x: Uint32Array, t: number): void => {
    const c = tint[i]!;
    for (let k = 0; k < 3; k++, at += 3) {
      const v = 3 * x[3 * t + k]!;
      positions[at] = p[v]!; positions[at + 1] = p[v + 1]!; positions[at + 2] = p[v + 2]!;
      colour[at] = c[0]!; colour[at + 1] = c[1]!; colour[at + 2] = c[2]!;
    }
  };
  for (let t = 0; t < count; t++) if (owner[t]! >= 0 && !lines?.gone[t]) put(owner[t]!, p, x, t);
  now?.forEach((i, c) => { if (i >= 0) put(i, lines!.positions, lines!.indices, c); });
  // The edge of each part shown (or of the one being changed): sides whose neighbour is not in that part.
  for (let t = 0; t < count; t++) {
    const i = owner[t]!;
    if (i < 0 || faint(i) || lines?.gone[t]) continue;
    const on = mine ?? masks[i]!;
    for (let k = 0; k < 3; k++) {
      const o = beside[3 * t + k]!;
      if (o >= 0 && on[o]) continue;
      for (const v of [x[3 * t + k]!, x[3 * t + ((k + 1) % 3)]!]) edge.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!);
    }
  }
  if (lines && now) for (const { at: ends, a, b } of lines.edge) {
    const i = now[a]!;
    if (i < 0 || faint(i) || now[b] === i) continue;
    for (const v of ends) edge.push(lines.positions[3 * v]!, lines.positions[3 * v + 1]!, lines.positions[3 * v + 2]!);
  }
  return { positions, indices: Uint32Array.from({ length: 3 * shown }, (_, i) => i), tint: colour, edge: Float32Array.from(edge) };
}
