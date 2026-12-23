/** A drawing as a cookie (W-63, slices 2 and 6): its edge, and what the stamp presses inside it. */
import type { Region } from '@charm-studio/contours';
import { drawnShapes, pointInPolygon, profileExtent, sampleSegment, sketchProfile, solveSketch, type DrawnShape, type Loop, type SketchData, type SolveResult, type Vec2 } from '@charm-studio/sketch';
import type { DrawnInside, OutlineNote } from '@charm-studio/kernel/browser';
import type { PlainNote } from '../ui/plainIssues';
import { CLASH, describeSketch, plainProblem, shapeNames, type SketchState } from './words';

export interface CookieOutline {
  /** The outer edge, one piece. */
  outline: Region[];
  /** Its longest side as drawn, mm. */
  longestMm: number;
  /** What is drawn inside it. */
  inside: DrawnInside;
  /** Lines lie outside the edge: they do not become part of the cookie. */
  beside: boolean;
}

/** The edge of a drawing and what is inside it, or in plain words why it is not a cookie yet. `r`: the drawing, solved. */
export function cookieOutline(s: SketchData, r: Pick<SolveResult, 'status' | 'sketch'> & Partial<Pick<SolveResult, 'message'>> = solveSketch(s), shapes = drawnShapes(r.sketch)): CookieOutline | { problem: string } {
  if (r.status !== 'ok') return { problem: r.status === 'conflict' ? CLASH : (r.message ?? 'This drawing cannot be read.') };
  if (!s.entities.length) return { problem: 'Draw the edge of your cookie first.' };
  // Lines that branch cannot be a shape, but inside the edge they can be pressed: each one for itself.
  const branching = new Set(shapes.flatMap((d) => (d.branching ? d.outline : [])));
  const p = sketchProfile({ ...r.sketch, entities: r.sketch.entities.filter((e) => !branching.has(e.id)) });
  if (p.issues.length && !(p.chains.length && !p.regions.length)) return { problem: plainProblem(p.issues[0]!) };
  const branches = branching.size ? plainProblem('more than two') : null;
  if (!p.regions.length) return { problem: branches ?? 'The shape is not closed yet.' };
  // A shape inside the hole of another one is inside the cookie too.
  const size = (g: (typeof p.regions)[number]) => Math.abs(g.outer.area);
  const within = (a: (typeof p.regions)[number], b: (typeof p.regions)[number]) => size(a) < size(b) && a.outer.polygon.every((q) => pointInPolygon(q, b.outer.polygon));
  const outer = p.regions.filter((g) => !p.regions.some((o) => o !== g && within(g, o)));
  if (outer.length > 1) return { problem: branches ?? `There are ${outer.length} separate shapes. A cookie is one piece: draw them as one shape, or delete the others.` };
  const edge = outer[0]!.outer;
  const e = profileExtent({ regions: [{ outer: edge, holes: [] }], chains: [], issues: [] })!;
  const longestMm = Math.max(e.max[0] - e.min[0], e.max[1] - e.min[1]);
  // Curves as fine as on the ready shapes at any size the cookie is made in.
  const ring = (l: Loop): Vec2[] => l.segments.flatMap((g) => sampleSegment(g, longestMm / 8000));
  const line = (l: Loop): Vec2[] => { const last = l.segments.at(-1)!; return last.kind === 'circle' ? ring(l) : [...ring(l), last.to]; };
  const inEdge = (l: Vec2[]) => l.some((q) => pointInPolygon(q, edge.polygon));
  const branchLines = [...branching].flatMap((id) => sketchProfile({ ...r.sketch, constraints: [], entities: r.sketch.entities.filter((x) => x.id === id) }).chains).map(line);
  if (branchLines.some((l) => !l.every((q) => pointInPolygon(q, edge.polygon)))) return { problem: branches! };
  const lines = p.chains.map(line), inner = lines.filter(inEdge);
  return {
    outline: [{ outer: ring(edge), holes: [] }], longestMm, beside: inner.length < lines.length,
    inside: { rings: p.regions.flatMap((g) => [...(g === outer[0] ? [] : [g.outer]), ...g.holes]).map(ring), lines: [...inner, ...branchLines] },
  };
}

export const EDGE = 'The edge';
export interface CookieShapes {
  /** The edge first, then what is inside it, then what is beside it. */
  rows: Array<{ shape: DrawnShape; name: string; note: string | null; look: boolean }>;
  /** As `drawnShapes`, but lines inside the edge belong to it: they are moved with it. */
  shapes: DrawnShape[];
}

/** The shapes of a cookie by what they become. Null while the drawing has no edge. */
export function cookieShapes(s: SketchData, shapes: DrawnShape[]): CookieShapes | null {
  const closed = shapes.filter((d) => d.state === 'closed');
  const edge = closed.find((d) => closed.every((o) => o === d || pointInPolygon(o.polygon[0]!, d.polygon)));
  if (!edge) return null;
  const P = new Map(s.points.map((p) => [p.id, [p.x, p.y] as Vec2])), E = new Map(s.entities.map((e) => [e.id, e]));
  const isIn = (d: DrawnShape, polygon: Vec2[]) => d.outline.some((id) => { const e = E.get(id); return !!e && e.kind !== 'circle' && [e.a, e.b].some((p) => pointInPolygon(P.get(p)!, polygon)); });
  const open = shapes.filter((d) => d.state !== 'closed'), lines = open.filter((d) => (d.state === 'open' || d.branching) && isIn(d, edge.polygon)), others = open.filter((d) => !lines.includes(d));
  const whole = { ...edge, ids: new Set([...edge.ids, ...lines.flatMap((d) => d.outline)]) };
  const pressed: DrawnShape[] = closed.flatMap((d) => d.holes.map((h) => ({ ...h, state: 'closed' as const, holes: [], branching: false })));
  const inner = [...pressed, ...closed.filter((d) => d !== edge)], names = shapeNames(inner);
  const row = (shape: DrawnShape, name: string, note: string | null, look = false) => ({ shape, name, note, look });
  return {
    rows: [
      row(whole, EDGE, null),
      ...inner.map((d, i) => row(d, names[i]!, i < pressed.length ? 'pressed' : 'not pressed')),
      ...lines.map((d, i) => row({ ...d, state: 'open' }, lines.length > 1 ? `Line ${i + 1}` : 'Line', 'pressed')),
      ...others.map((d) => row(d, d.state === 'open' ? 'Beside the cookie' : shapeNames([d])[0]!, null, true)),
    ],
    shapes: shapes.map((d) => (d === edge ? whole : d)),
  };
}

/** One line about the drawing of a cookie. */
export function describeCookie(s: SketchData, r: SolveResult, o: CookieOutline | { problem: string }): SketchState {
  if ('problem' in o) return describeSketch(s, r);
  if (o.beside) return { text: 'The edge is closed. A line beside it is left out.', tone: 'warn', open: false };
  return { text: o.inside.rings.length + o.inside.lines.length ? 'The edge is closed. The stamp presses what is inside.' : 'The shape is closed.', tone: 'ok', open: false };
}

/** Notes about what the stamp presses: nothing for a cutter alone. */
const OF_STAMP: ReadonlySet<OutlineNote['code']> = new Set(['edge', 'thickened', 'fine', 'crowded']);

/** What the sizes of a drawn cookie show, in plain words. `len` writes a length in the units of the project. */
export function outlineNotes(notes: readonly OutlineNote[], beside: boolean, len: (mm: number) => string, stamp = true): PlainNote[] {
  const out: PlainNote[] = notes.filter((n) => stamp || !OF_STAMP.has(n.code)).map(({ code, mm }) => {
    switch (code) {
      case 'narrow': return { tone: 'stop', text: `This shape is too narrow for a cookie. Some part of it has to be more than ${len(mm)} wide. Choose a larger size, or draw it wider.` };
      case 'bulge': return { tone: 'look', text: `The shape is too narrow for the hole of the handle, so the cookie gets about ${len(mm)} wider there. Choose a larger size, or draw it wider.` };
      case 'neck': return { tone: 'look', text: 'Part of this shape is so thin that it was made wider to hold together. Draw it a few millimetres wider to keep your own line.' };
      case 'tip': return { tone: 'look', text: `A very sharp point comes out rounder and at least ${len(mm)} shorter. Draw it wider if you want to keep it.` };
      case 'thin': return { tone: 'look', text: `Part of this cookie is only about ${len(Math.round(mm))} wide. Dough that narrow may tear.` };
      case 'edge': return { tone: 'look', text: `The stamp presses nothing nearer than ${len(mm)} to the edge, so part of what you drew inside is left out. Move it further in to keep all of it.` };
      case 'thickened': return { tone: 'fixed', text: 'Some of what you drew inside was too thin to print. We made it thicker.' };
      case 'fine': return { tone: 'look', text: 'Some of what you drew inside is still too thin to print well. Choose a larger size, or draw it wider.' };
      case 'crowded': return { tone: 'look', text: 'Some lines are very close together and may join when you press the dough. A larger cookie gives them more room.' };
    }
  });
  if (beside) out.push({ tone: 'look', text: 'What you drew beside the cookie is left out.' });
  return out;
}
