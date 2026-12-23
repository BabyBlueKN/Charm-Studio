/** Painted places of a part, packed for the project file (W-26e): only the triangles that have a mark, deflated, as base64. */
import { deflateSync, inflateSync } from 'fflate';
import { fromBase64, toBase64, type PaintedMarks } from '@charm-studio/document';
import { PAINT_LIMITS, paintStates } from '@charm-studio/io';

/** By triangle. */
export type Marks = Map<number, string>;
export type MarkKind = Exclude<keyof PaintedMarks, 'mirrored'>;
/** How many things a triangle can be painted with: a filament, or yes and no. */
export const MOST_MARKS: Readonly<Record<MarkKind, number>> = { colour: 16, support: 2, seam: 2, fuzzy: 2 };

/** "3:4,0:8*12": after 3 triangles without a mark one with "4", then at once 12 with "8". */
export function packMarks(marks: Marks): string {
  const out: string[] = [];
  let next = 0, last = '', count = 0, gap = 0;
  const flush = () => { if (count) out.push(`${gap}:${last}${count > 1 ? `*${count}` : ''}`); };
  for (const [t, mark] of [...marks].sort((a, b) => a[0] - b[0])) {
    if (count && t === next && mark === last) count++;
    else { flush(); gap = t - next; last = mark; count = 1; }
    next = t + 1;
  }
  flush();
  return toBase64(deflateSync(new TextEncoder().encode(out.join(',')), { level: 9 }));
}

/** The marks again, each one checked: a project file is no more to be trusted than the file it came from. */
export function unpackMarks(kind: MarkKind, text: string, triangles: number): Marks {
  const wrong = () => new Error('The painted places in this project are damaged.');
  const packed = fromBase64(text);
  // Never more than this, whatever the text claims to hold.
  const room = Math.min(PAINT_LIMITS.all, packed.length * 1100 + 1000), bytes = inflateSync(packed, { out: new Uint8Array(room + 1) });
  if (bytes.length > room) throw wrong();
  const marks: Marks = new Map(), known = new Set<string>();
  let t = 0, written = 0;
  for (const item of new TextDecoder().decode(bytes).split(',')) {
    const m = /^(\d{1,8}):([0-9A-F]+)(?:\*(\d{1,8}))?$/.exec(item);
    if (!m) throw wrong();
    const mark = m[2]!, count = Number(m[3] ?? 1);
    t += Number(m[1]);
    if (t + count > triangles || (written += mark.length * count) > PAINT_LIMITS.all) throw wrong();
    if (!known.has(mark)) { if (!paintStates(mark, MOST_MARKS[kind])) throw wrong(); known.add(mark); }
    for (let i = 0; i < count; i++) marks.set(t++, mark);
  }
  return marks;
}

type Origin = { marks?: Partial<Record<MarkKind, Marks>>; mirrored?: true; marksLost?: true };
type Triangles = { positions: ArrayLike<number>; indices: Uint32Array };

/**
 * The marks after a repair. A mark holds for a triangle with the same three corners only, so one that was cut or
 * joined loses it. `fixed`: its triangles are turned to begin at the corner the mark begins at. `source`: the triangle
 * of the old shape each new one comes from. A repair that turns the shape inside out is told by its first marked triangle.
 */
export function marksAfterRepair(old: Triangles & { from?: Origin }, fixed: Triangles, source: ArrayLike<number>): Origin {
  const from = old.from!, marks: Partial<Record<MarkKind, Marks>> = {};
  const near = (a: number, b: number) => [0, 1, 2].every((d) => Math.abs(old.positions[3 * a + d]! - fixed.positions[3 * b + d]!) < 1e-4);
  /** Triangles that keep their marks: 1 in the same order, 2 in the other order. */
  const kept = new Uint8Array(fixed.indices.length / 3), taken = new Set<number>();
  const has = (t: number) => Object.values(from.marks!).some((m) => m.has(t));
  let same = 0, other = 0;
  for (let t = 0; t < kept.length; t++) {
    const was = source[t]!;
    if (!has(was) || taken.has(was)) continue;
    const a = old.indices.subarray(3 * was, 3 * was + 3), b = fixed.indices.slice(3 * t, 3 * t + 3);
    for (let r = 0; r < 3 && !kept[t]; r++) {
      const turned = [b[r]!, b[(r + 1) % 3]!, b[(r + 2) % 3]!];
      if (near(a[0]!, turned[0]!) && near(a[1]!, turned[1]!) && near(a[2]!, turned[2]!)) { kept[t] = 1; same++; }
      else if (near(a[2]!, turned[0]!) && near(a[1]!, turned[1]!) && near(a[0]!, turned[2]!)) { kept[t] = 2; other++; }
      if (kept[t]) { fixed.indices.set(turned, 3 * t); taken.add(was); }
    }
  }
  const way = other > same ? 2 : 1;
  let lost = false;
  for (const [kind, list] of Object.entries(from.marks!) as [MarkKind, Marks][]) {
    const out: Marks = new Map();
    for (let t = 0; t < kept.length; t++) { const m = kept[t] === way ? list.get(source[t]!) : undefined; if (m !== undefined) out.set(t, m); }
    if (out.size < list.size) lost = true;
    if (out.size) marks[kind] = out;
  }
  const mirrored = (way === 2) !== !!from.mirrored;
  return { marks, mirrored: mirrored || undefined, marksLost: lost || undefined } as Origin;
}
