/**
 * Thickness and smoothness for every line of a whole picture at once, against the pieces from before
 * this was made quicker (24 December 2026; stored anew that day, when the middle of a line was found more exactly), and the work that it takes. Seconds say little on a busy
 * computer; the points and edges that the clipper goes through do not depend on it.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, expect, it } from 'vitest';
import { designFromOutlines, type CookieDesign } from '@charm-studio/document';
import { breakLines, difference, offset, totalArea, type Region, type Ring } from '@charm-studio/contours';
import { work } from '../../../../packages/contours/src/sweep';
import { applyLineMarks, asRegions, changeMarks, lineFacts, pieceShape, startWidth, type LineFacts, type LineMark } from './designOps';
import { takeApart } from './lineGroups';

const read = (at: string) => JSON.parse(readFileSync(new URL(at, import.meta.url), 'utf8'));
const pieces = read('./pieces-2026-12-24.json') as { cookie: string[][]; 'wider 0.2': string[][][]; 'smooth 0.5': string[][][] };
const drawing = (read('../../../../packages/contours/test/outlines-2026-12-24.json') as Record<string, string[][]>).jumpsuit!;
/** Whole ten-thousandths of a millimetre, every point as the step from the one before it. */
const ring = (s: string): Ring => { let x = 0, y = 0; return s.split(' ').map((p) => { const [a, b] = p.split(','); return [(x += parseInt(a!, 36)) / 1e4, (y += parseInt(b!, 36)) / 1e4]; }); };
const region = (g: string[]): Region => ({ outer: ring(g[0]!), holes: g.slice(1).map(ring) });

let design: CookieDesign, marks: Record<string, LineMark>, facts: LineFacts;
const opening = { points: 0, edges: 0 };
const counted = (f: () => void) => { Object.assign(work, { runs: 0, points: 0, steps: 0, edges: 0 }); f(); return { points: work.points, edges: work.edges }; };
beforeAll(() => {
  design = designFromOutlines(drawing.map(region), { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: pieces.cookie.map(region) });
  const lines = new Map(design.entities.flatMap((e) => { const l = breakLines(asRegions(e)[0]!); return l.length > 1 ? [[e.id, l] as const] : []; }));
  takeApart(design, design.entities.map((e) => e.id), lines);
  marks = Object.fromEntries(design.entities.map((e) => [e.id, { was: pieceShape(e), byMm: 0, smooth: 0, inside: 'drawn', ringMm: 0 }]));
  Object.assign(opening, counted(() => { facts = lineFacts(design, marks); }));
}, 120000);

it.each([
  ['wider 0.2', () => ({ widthMm: startWidth(facts)! + 0.2 })],
  ['smooth 0.5', () => ({ smooth: 0.5 })],
] as const)('all lines of the picture, %s: the same pieces to 0.001 mm', (name, change) => {
  const d = structuredClone(design), took = counted(() => applyLineMarks(d, changeMarks(marks, facts, change()))), then = pieces[name];
  expect(d.entities).toHaveLength(then.length);
  d.entities.forEach((e, i) => {
    const now = asRegions(e), was = then[i]!.map(region);
    expect(totalArea(difference(now, offset(was, 0.001))), `piece ${i} stands out`).toBeLessThan(1e-6);
    expect(totalArea(difference(was, offset(now, 0.001))), `piece ${i} stays back`).toBeLessThan(1e-6);
  });
  // A tenth above what it took on that day; far less would mean that something goes past the counter.
  const [points, edges] = name === 'wider 0.2' ? [2_935_000, 82_580_000] : [3_857_000, 82_150_000];
  expect(took.points / points).toBeLessThan(1);
  expect(took.edges / edges).toBeLessThan(1);
  expect(took.points / points).toBeGreaterThan(0.3);
}, 120000);

it('opening the sliders for all of them takes no more work', () => {
  expect(opening.points).toBeLessThan(1_217_000);
  expect(opening.edges).toBeLessThan(30_350_000);
});
