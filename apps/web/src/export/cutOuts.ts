/** Helper shapes of a slicer's file that cut holes ("negative parts"): cut out of the parts of their object when a file comes into the list of parts to print. */
import { cutOut, type Engine } from '@charm-studio/mesh';
import type { MarkKind, Marks } from '../state/marks';
import { isHelper, type Shape } from '../state/read3mf';

const cuts = (s: Shape): boolean => s.from?.kind === 'negative_part' && s.indices.length > 0;
export const cutsIn = (shapes: readonly Shape[]): boolean => shapes.some(cuts);

/** The walls of a hole get the color that most of the part has. */
function mostOf(rgb: Uint8Array): readonly [number, number, number] {
  const many = new Map<number, number>();
  for (let t = 0; t < rgb.length; t += 3) { const c = (rgb[t]! << 16) | (rgb[t + 1]! << 8) | rgb[t + 2]!; many.set(c, (many.get(c) ?? 0) + 1); }
  const [c] = [...many].reduce((a, b) => (b[1] > a[1] ? b : a));
  return [c >> 16, (c >> 8) & 255, c & 255];
}
/** The part as it is after the cut. What was painted stays on the triangles that are left of it; what was painted finer than one triangle goes where that one was cut. */
function cutShape(s: Shape, { positions, indices, source }: { positions: Float32Array; indices: Uint32Array; source: Int32Array }): Shape {
  const out: Shape = { ...s, positions, indices };
  if (s.rgb) { const wall = mostOf(s.rgb); out.rgb = Uint8Array.from({ length: indices.length }, (_, i) => { const t = source[Math.floor(i / 3)]!; return t < 0 ? wall[i % 3]! : s.rgb![3 * t + (i % 3)]!; }); }
  if (s.from) {
    const { slots, marks, ...from } = s.from, was = new Map<number, number>();
    for (const t of source) was.set(t, (was.get(t) ?? 0) + 1);
    let lost = false as boolean; // set in a callback, which the compiler does not see
    const moved: NonNullable<typeof marks> = {};
    for (const [kind, of] of Object.entries(marks ?? {}) as [MarkKind, Marks][]) {
      const now: Marks = new Map();
      source.forEach((t, i) => {
        const m = of.get(t);
        if (m === undefined) return;
        if (m.length > 1 && was.get(t)! > 1) lost = true;
        else now.set(i, m);
      });
      moved[kind] = now;
    }
    out.from = { ...from, ...(slots && { slots: Uint8Array.from(source, (t) => (t < 0 ? 0 : slots[t]!)) }), ...(marks && { marks: moved }), ...(lost && { marksLost: true as const }) };
  }
  return out;
}
/** Report each open helper once, even when several parts share it. */
export function withCuts(engine: Engine, shapes: readonly Shape[]): { shapes: Shape[]; open: string[] } {
  const by = new Map<number, Shape[]>(), open = new Set<Shape>();
  for (const s of shapes) if (cuts(s)) by.set(s.from!.item, [...(by.get(s.from!.item) ?? []), s]);
  const result = shapes.map((s) => {
    const tools = s.from && !isHelper(s) && s.from.printable !== false && s.indices.length ? by.get(s.from.item) : undefined;
    if (!tools) return s;
    const r = cutOut(engine, s, tools);
    for (const i of r.skipped) open.add(tools[i]!);
    if ('mesh' in r) return cutShape(s, r.mesh);
    if (r.not === 'open') open.add(s);
    return s;
  });
  return { shapes: result, open: [...open].map((s) => s.name) };
}
