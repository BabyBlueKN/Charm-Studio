/** A drawing as the edge of a cookie (W-63, slice 2). */
import type { Region } from '@charm-studio/contours';
import { profileExtent, sampleSegment, sketchProfile, solveSketch, type SketchData } from '@charm-studio/sketch';
import type { OutlineNote } from '@charm-studio/kernel/browser';
import type { PlainNote } from '../ui/plainIssues';
import { CLASH, plainProblem } from './words';

export interface CookieOutline {
  /** The outer edge, one piece. */
  outline: Region[];
  /** Its longest side as drawn, mm. */
  longestMm: number;
  /** Something else was drawn that does not become part of the cutter: shapes inside, loose lines. */
  extra: boolean;
}

/** The outer edge of a drawing, or in plain words why it is not a cookie yet. */
export function cookieOutline(s: SketchData): CookieOutline | { problem: string } {
  const r = solveSketch(s);
  if (r.status !== 'ok') return { problem: r.status === 'conflict' ? CLASH : (r.message ?? 'This drawing cannot be read.') };
  const p = sketchProfile(r.sketch);
  if (!s.entities.length) return { problem: 'Draw the edge of your cookie first.' };
  if (p.issues.length && !(p.chains.length && !p.regions.length)) return { problem: plainProblem(p.issues[0]!) };
  if (!p.regions.length) return { problem: 'The shape is not closed yet.' };
  // A shape inside the hole of another one is inside the cookie too.
  const size = (g: (typeof p.regions)[number]) => Math.abs(g.outer.area);
  const within = (a: (typeof p.regions)[number], b: (typeof p.regions)[number]) => size(a) < size(b) && a.outer.polygon.every(([x, y]) => inside(x, y, b.outer.polygon));
  const outer = p.regions.filter((g) => !p.regions.some((o) => o !== g && within(g, o)));
  if (outer.length > 1) return { problem: `There are ${outer.length} separate shapes. A cookie is one piece: draw them as one shape, or delete the others.` };
  const edge = outer[0]!.outer;
  const e = profileExtent({ regions: [{ outer: edge, holes: [] }], chains: [], issues: [] })!;
  const longestMm = Math.max(e.max[0] - e.min[0], e.max[1] - e.min[1]);
  // Curves as fine as on the ready shapes at any size the cookie is made in.
  const ring = edge.segments.flatMap((g) => sampleSegment(g, longestMm / 8000));
  return { outline: [{ outer: ring, holes: [] }], longestMm, extra: p.regions.length > 1 || outer[0]!.holes.length > 0 || p.chains.length > 0 };
}

function inside(x: number, y: number, ring: readonly (readonly [number, number])[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i]!, [bx, by] = ring[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
}

/** What the sizes of a drawn cookie show, in plain words. `len` writes a length in the units of the project. */
export function outlineNotes(notes: readonly OutlineNote[], extra: boolean, len: (mm: number) => string): PlainNote[] {
  const out: PlainNote[] = notes.map(({ code, mm }) => {
    switch (code) {
      case 'narrow': return { tone: 'stop', text: `This shape is too narrow for a cookie. Some part of it has to be more than ${len(mm)} wide. Choose a larger size, or draw it wider.` };
      case 'bulge': return { tone: 'look', text: `The shape is too narrow for the hole of the handle, so the cookie gets about ${len(mm)} wider there. Choose a larger size, or draw it wider.` };
      case 'neck': return { tone: 'look', text: 'Part of this shape is so thin that it was made wider to hold together. Draw it a few millimetres wider to keep your own line.' };
      case 'tip': return { tone: 'look', text: `A very sharp point comes out rounder and at least ${len(mm)} shorter. Draw it wider if you want to keep it.` };
      case 'thin': return { tone: 'look', text: `Part of this cookie is only about ${len(Math.round(mm))} wide. Dough that narrow may tear.` };
    }
  });
  if (extra) out.push({ tone: 'look', text: 'Only the outer edge is used. What you drew inside or beside it is left out.' });
  return out;
}
