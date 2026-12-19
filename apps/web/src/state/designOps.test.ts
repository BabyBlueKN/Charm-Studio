import { describe, expect, it } from 'vitest';
import { cookieShape, type CutLine } from '@charm-studio/contours';
import { designFromOutlines, validateDesign, type CookieDesign } from '@charm-studio/document';
import { defaultContourOptions, designArtwork, importSvgArtwork, intersection, offset, thicken, thinLines, totalArea, union, type Region } from '@charm-studio/contours';
import { readFileSync } from 'node:fs';
import { changeLineWidth, pushPieces, addPieces, arrangePieces, combinePieces, pieceUnits, piecesRegions, removeThinFromPieces, thickenThinPieces, thinPieceIds, convertToLines, cutLine, deletePieces, designBounds, duplicatePieces, fillPieceHoles, lineSpan, mirrorPieces, nearestLine, outlinePieces, piecesBounds, placePieces, resizeDesign, setPieceHeight, slicePieces, erasePieces, groupChoices, groupPieces, ungroupPieces } from './designOps';

const sq = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
/** Two pieces: a 10 mm ring at the origin and a 2 mm square at (20, 0); the outline is 30 × 10 mm. */
function design(): CookieDesign {
  return designFromOutlines(
    [{ outer: sq(0, 0, 10), holes: [sq(3, 3, 4).reverse()] }, { outer: sq(20, 0, 2), holes: [] }],
    { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: [[-1, -1], [29, -1], [29, 9], [-1, 9]], holes: [] }] },
  );
}
const ids = (d: CookieDesign) => d.entities.map((e) => e.id);
const geom = (d: CookieDesign, id: string) => JSON.stringify(d.entities.find((e) => e.id === id));

describe('design piece operations', () => {
  it('moves, resizes and rotates the selection about its centre, leaving other pieces alone', () => {
    const d = design();
    const [a, b] = ids(d) as [string, string];
    const other = geom(d, b);
    placePieces(d, [a], { cx: -5, cy: 2.5 });
    expect(piecesBounds(d, [a])).toEqual({ min: [-10, -2.5], max: [0, 7.5] });
    placePieces(d, [a], { width: 12.34 });
    const r = piecesBounds(d, [a])!;
    expect(r.max[0] - r.min[0]).toBeCloseTo(12.34, 9);
    expect(r.max[1] - r.min[1]).toBeCloseTo(12.34, 9); // proportional
    expect((r.min[0] + r.max[0]) / 2).toBeCloseTo(-5, 9);
    placePieces(d, [a], { rotateDeg: 90 });
    const q = piecesBounds(d, [a])!;
    expect(q.max[0] - q.min[0]).toBeCloseTo(12.34, 9);
    expect(geom(d, b)).toBe(other);
    expect(validateDesign(d)).toEqual([]);
  });

  it('refuses a zero size', () => {
    const d = design();
    expect(() => placePieces(d, [ids(d)[0]!], { width: 0 })).toThrow(/greater than zero/);
  });

  it('duplicates with fresh IDs and an offset, and deletes pieces and unused treatments', () => {
    const d = design();
    const [a] = ids(d) as [string];
    const made = duplicatePieces(d, [a], 5, 0);
    expect(made).toHaveLength(1);
    expect(validateDesign(d)).toEqual([]); // every ID unique
    expect(piecesBounds(d, made)).toEqual({ min: [5, 0], max: [15, 10] });
    setPieceHeight(d, made, 2.5);
    expect(d.treatments).toHaveLength(2);
    deletePieces(d, made);
    expect(d.entities).toHaveLength(2);
    expect(d.treatments).toHaveLength(1);
  });

  it('fills holes of the chosen region pieces only', () => {
    const d = design();
    expect(fillPieceHoles(d, ids(d))).toBe(1);
    expect(d.entities.every((e) => e.kind === 'stroke' || e.holes.length === 0)).toBe(true);
  });

  it('adds a shape scaled and centred, at the requested height, as its own piece', () => {
    const d = design();
    const made = addPieces(d, cookieShape('heart', 20, 18), { name: 'heart', origin: 'shape', heightMm: 3, centre: [7, -3], longestMm: 4 });
    const b = piecesBounds(d, made)!;
    expect(Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1])).toBeCloseTo(4, 9);
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(7, 9);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(-3, 9);
    expect(d.treatments).toHaveLength(1); // same height reuses the treatment
    addPieces(d, cookieShape('circle', 2, 2), { name: 'dot', origin: 'shape', heightMm: 2, centre: [0, 0] });
    expect(d.treatments).toHaveLength(2);
    expect(validateDesign(d)).toEqual([]);
  });

  it('resizes the whole design (pieces and outline) to an exact longest side', () => {
    const d = design();
    resizeDesign(d, 60);
    const b = designBounds(d)!;
    expect(b.max[0] - b.min[0]).toBeCloseTo(60, 9);
    expect(b.max[1] - b.min[1]).toBeCloseTo(20, 9);
    expect(piecesBounds(d, [ids(d)[0]!])!.max[0] - piecesBounds(d, [ids(d)[0]!])!.min[0]).toBeCloseTo(20, 9);
  });

  it('turns a drawn line into a line piece and cuts out only the part between two picked points', () => {
    // A 30 mm long, 1 mm wide drawn line with round ends, and a 2 mm square that must not change.
    // (A square-ended bar is left as a shape: round line ends would change it by 0.14 mm.)
    const bar: [number, number][] = [];
    for (let k = 0; k <= 16; k++) { const a = -Math.PI / 2 + (Math.PI * k) / 16; bar.push([15 + 0.5 * Math.cos(a), 0.5 * Math.sin(a)]); }
    for (let k = 0; k <= 16; k++) { const a = Math.PI / 2 + (Math.PI * k) / 16; bar.push([-15 + 0.5 * Math.cos(a), 0.5 * Math.sin(a)]); }
    const d = designFromOutlines(
      [{ outer: bar, holes: [] }, { outer: sq(20, 5, 2), holes: [] }],
      { heightMm: 3, draftDeg: 5, crownMm: 0.5 },
    );
    const [barId, other] = ids(d) as [string, string];
    const keep = geom(d, other);
    const lines = convertToLines(d, [barId]);
    expect(lines.length).toBeGreaterThan(0);
    const line = d.entities.find((e) => e.kind === 'stroke')!;
    if (line.kind !== 'stroke') throw new Error('expected a line');
    expect(line.widthMm).toBeCloseTo(1, 1);
    expect(d.entities.some((e) => e.id === barId)).toBe(false);
    // Pick two points off the line and between its nodes: the nearest positions on it are used.
    const near = nearestLine(d, [-5, 0.3])!;
    expect(near.id).toBe(line.id);
    expect(near.distance).toBeCloseTo(0.3, 6);
    const span = lineSpan(d, line.id, [-5, 0.3], [5, -0.2]);
    expect(span[0]![0]).toBeCloseTo(-5, 6);
    expect(span.at(-1)![0]).toBeCloseTo(5, 6);
    const rest = cutLine(d, line.id, [-5, 0.3], [5, -0.2]);
    expect(rest).toHaveLength(2);
    const xs = rest.map((id) => {
      const e = d.entities.find((x) => x.id === id)!;
      if (e.kind !== 'stroke') throw new Error('expected a line');
      expect(e.widthMm).toBe(line.widthMm);
      expect(e.treatmentId).toBe(line.treatmentId);
      return e.path.points.map((q) => q.at[0]).sort((a, b) => a - b);
    });
    // One piece ends at x = -5 and the other starts at x = 5 (within 0.01 mm).
    expect(xs.some((x) => Math.abs(x.at(-1)! + 5) < 0.01)).toBe(true);
    expect(xs.some((x) => Math.abs(x[0]! - 5) < 0.01)).toBe(true);
    expect(geom(d, other)).toBe(keep);
    expect(validateDesign(d)).toEqual([]);
  });

  it('mirrors the selection in place, keeping outline direction, area and other pieces', () => {
    const d = design();
    const [a, b] = ids(d) as [string, string];
    // Make the ring lopsided so a mirror is visible: move its hole to the right.
    const ring = d.entities[0]!;
    if (ring.kind === 'stroke') throw new Error('expected a shape');
    for (const s of ring.holes[0]!.segments) s.start = [s.start[0] + 2, s.start[1]];
    const other = geom(d, b), area = totalArea(designArtwork(d).detail), box = piecesBounds(d, [a]);
    expect(mirrorPieces(d, [a], 'horizontal')).toBe(true);
    expect(piecesBounds(d, [a])).toEqual(box); // in place
    const xs = ring.holes[0]!.segments.map((s) => s.start[0]);
    expect(Math.min(...xs)).toBeCloseTo(1, 9); // hole now left of centre (was 5..9, mirrored about 5)
    expect(geom(d, b)).toBe(other);
    expect(totalArea(designArtwork(d).detail)).toBeCloseTo(area, 6);
    expect(validateDesign(d)).toEqual([]);
    mirrorPieces(d, [a], 'horizontal');
    expect(Math.min(...ring.holes[0]!.segments.map((s) => s.start[0]))).toBeCloseTo(5, 9); // twice = back
    expect(mirrorPieces(d, [], 'vertical')).toBe(false);
  });

  it('turns a solid piece into an outline of an exact width, keeping its outer size', () => {
    const d = design();
    const [ring, sqId] = ids(d) as [string, string];
    // The 2 mm square cannot hold a 1.2 mm wall on both sides: skipped. The 10 mm ring gets one.
    fillPieceHoles(d, [ring]);
    const before = piecesBounds(d, [ring]);
    const r = outlinePieces(d, [ring, sqId], 1.2);
    expect(r.skipped).toBe(1);
    expect(r.made).toHaveLength(1);
    const e = d.entities.find((x) => x.id === r.made[0])!;
    if (e.kind === 'stroke') throw new Error('expected a shape');
    expect(e.holes).toHaveLength(1);
    expect(piecesBounds(d, r.made)).toEqual(before);
    const hole = e.holes[0]!.segments.map((s) => s.start);
    expect(Math.min(...hole.map((q) => q[0]))).toBeCloseTo(1.2, 3); // inset by the wall (corners stay square)
    expect(Math.max(...hole.map((q) => q[0]))).toBeCloseTo(8.8, 3);
    expect(totalArea(designArtwork(d).detail) - 4).toBeCloseTo(100 - 7.6 * 7.6, 2); // + the untouched square
    expect(d.entities.some((x) => x.id === sqId)).toBe(true);
    expect(validateDesign(d)).toEqual([]);
    expect(() => outlinePieces(d, r.made, 0.2)).toThrow('at least');
  });

  it('merges, subtracts and intersects shape pieces exactly, the first chosen piece being the target', () => {
    const mk = () => {
      const d = design();
      const [ring, sq] = ids(d) as [string, string];
      // Fill the ring (10 mm square) and move the 2 mm square onto its right edge: half inside.
      fillPieceHoles(d, [ring]);
      placePieces(d, [sq], { cx: 10, cy: 5 });
      return { d, ring, sq };
    };
    const area = (d: CookieDesign) => totalArea(designArtwork(d).detail);
    let { d, ring, sq } = mk();
    const u = combinePieces(d, [ring, sq], 'union');
    expect(d.entities.map((e) => e.id)).toEqual(u);
    expect(area(d)).toBeCloseTo(100 + 2, 6);
    expect(piecesBounds(d, u)).toEqual({ min: [0, 0], max: [11, 10] });
    ({ d, ring, sq } = mk());
    combinePieces(d, [ring, sq], 'subtract');
    expect(area(d)).toBeCloseTo(100 - 2, 6);
    expect(d.entities).toHaveLength(1);
    ({ d, ring, sq } = mk());
    const t = d.entities.find((e) => e.id === ring)!.treatmentId;
    const x = combinePieces(d, [sq, ring], 'intersect'); // the square is the target this time
    expect(area(d)).toBeCloseTo(2, 6);
    expect(d.entities.find((e) => e.id === x[0])!.treatmentId).not.toBe(undefined);
    expect(d.treatments.some((tr) => tr.id === t)).toBe(d.entities.some((e) => e.treatmentId === t));
    expect(validateDesign(d)).toEqual([]);
    ({ d, ring, sq } = mk());
    expect(() => combinePieces(d, [ring], 'union')).toThrow('at least two');
    placePieces(d, [sq], { cx: 30, cy: 5 });
    expect(() => combinePieces(d, [ring, sq], 'intersect')).toThrow('do not overlap');
  });

  it('brings thin pieces up to the minimum width without closing gaps, or leaves the thin parts out', () => {
    // A 6 mm square with a 0.3 mm tail, a 0.3 mm wide line, and a square 0.4 mm beside the tail's tip.
    const mk = () => {
      const d = designFromOutlines([
        { outer: [[0, 0], [6, 0], [6, 2.85], [9, 2.85], [9, 3.15], [6, 3.15], [6, 6], [0, 6]], holes: [] },
        { outer: sq(9.4, 1, 4), holes: [] },
      ], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
      d.entities.push({ id: 'ln', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 0.3, cap: 'round', path: { id: 'p', closed: false, points: [{ id: 'a', at: [0, -3] }, { id: 'b', at: [8, -3] }] } });
      return d;
    };
    let d = mk();
    const [body, block] = ids(d) as [string, string];
    expect(thinPieceIds(d).sort()).toEqual([body, 'ln'].sort());
    const blockBefore = geom(d, block);
    const r = thickenThinPieces(d);
    const line = d.entities.find((e) => e.id === 'ln')!;
    expect(line.kind === 'stroke' && line.widthMm).toBe(0.5);
    expect(geom(d, block)).toBe(blockBefore); // neighbours untouched
    expect(r.changed).toContain(body);
    // The tail widens, but the 0.6 mm gap to the block wins at its tip: the last 0.2 mm stays narrow,
    // which is an end a print rounds off, not a thin line.
    const tail = piecesRegions(d, [body]);
    expect(totalArea(tail)).toBeGreaterThan(36 + 0.9 + 0.3);
    expect(r.stillThin).toEqual([]);
    expect(validateDesign(d)).toEqual([]);
    d = mk();
    const body2 = ids(d)[0]!;
    const cut = removeThinFromPieces(d);
    expect(cut.removedMm2).toBeCloseTo(0.9, 1);
    expect(totalArea(piecesRegions(d, [body2]))).toBeCloseTo(36, 1);
    expect(thinPieceIds(d)).toEqual(['ln']); // lines are only thickened
  });

  it('reports a thin tail that has no room to grow', () => {
    const d = designFromOutlines([
      { outer: [[0, 0], [6, 0], [6, 2.85], [9, 2.85], [9, 3.15], [6, 3.15], [6, 6], [0, 6]], holes: [] },
      { outer: [[6.8, 3.7], [10, 3.7], [10, 6], [6.8, 6]], holes: [] },
      { outer: [[6.8, 0], [10, 0], [10, 2.3], [6.8, 2.3]], holes: [] },
    ], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    const body = ids(d)[0]!;
    expect(thinPieceIds(d)).toEqual([body]);
    expect(thickenThinPieces(d).stillThin).toEqual([body]);
  });

  it('a thick piece with sharp corners is not thin', () => {
    const d = designFromOutlines([{ outer: [[0, 0], [6, 0], [3, 5.196]], holes: [] }], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    expect(thinPieceIds(d)).toEqual([]);
  });

  it('cuts either side of a closed line', () => {
    const ring = (): CookieDesign => {
      const d = design();
      d.entities.push({ id: 'loop', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 0.8, cap: 'round',
        path: { id: 'lp', closed: true, points: [[0, 20], [10, 20], [10, 30], [0, 30]].map(([x, y], k) => ({ id: `lq${k}`, at: [x!, y!] as [number, number] })) } });
      return d;
    };
    const len = (d: CookieDesign, id: string) => {
      const e = d.entities.find((x) => x.id === id)!;
      if (e.kind !== 'stroke') throw new Error('expected a line');
      return e.path.points.slice(1).reduce((s, q, k) => s + Math.hypot(q.at[0] - e.path.points[k]!.at[0], q.at[1] - e.path.points[k]!.at[1]), 0);
    };
    const f = ring();
    const [a] = cutLine(f, 'loop', [5, 20], [10, 25], 'forward');
    const b = ring();
    const [c] = cutLine(b, 'loop', [5, 20], [10, 25], 'backward');
    // The square loop is 40 mm; the picked part is 10 mm one way and 30 mm the other.
    expect([len(f, a!), len(b, c!)].sort((x, y) => x - y).map((v) => Math.round(v * 100) / 100)).toEqual([10, 30]);
  });
});

describe('lining pieces up (W-10)', () => {
  /** Four squares of 2, 4, 2 and 2 mm. */
  const four = () => designFromOutlines([[0, 0, 2], [5, 3, 4], [20, 1, 2], [12, 9, 2]].map(([x, y, s]) => ({ outer: sq(x!, y!, s!), holes: [] })), { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: sq(-5, -5, 40), holes: [] }] });
  const box = (d: CookieDesign, i: number) => piecesBounds(d, [ids(d)[i]!])!;

  it('lines up sides and middles within the selection, leaving the other axis and other pieces alone', () => {
    const d = four(), all = ids(d), last = geom(d, all[3]!);
    expect(arrangePieces(d, all.slice(0, 3), { kind: 'align', axis: 0, mode: 'min' })).toBe(true);
    expect([0, 1, 2].map((i) => box(d, i).min)).toEqual([[0, 0], [0, 3], [0, 1]]);
    arrangePieces(d, all.slice(0, 3), { kind: 'align', axis: 1, mode: 'max' });
    expect([0, 1, 2].map((i) => box(d, i).max[1])).toEqual([7, 7, 7]);
    arrangePieces(d, all.slice(0, 3), { kind: 'align', axis: 0, mode: 'center' });
    expect([0, 1, 2].map((i) => (box(d, i).min[0] + box(d, i).max[0]) / 2)).toEqual([2, 2, 2]);
    expect(geom(d, all[3]!)).toBe(last);
    expect(validateDesign(d)).toEqual([]);
    // In place already: nothing to undo.
    expect(arrangePieces(d, all.slice(0, 3), { kind: 'align', axis: 0, mode: 'center' })).toBe(false);
  });

  it('makes the gaps equal between the two at the ends', () => {
    const d = four();
    arrangePieces(d, ids(d), { kind: 'space', axis: 0 });
    const b = [0, 1, 3, 2].map((i) => box(d, i));
    expect(b[0]!.min[0]).toBe(0);
    expect(b[3]!.max[0]).toBe(22);
    for (let i = 1; i < 4; i++) expect(b[i]!.min[0] - b[i - 1]!.max[0]).toBeCloseTo(4, 9);
  });

  it('never moves a locked piece: the others line up with it', () => {
    const d = four(), all = ids(d);
    d.entities[1]!.locked = true;
    const held = geom(d, all[1]!);
    arrangePieces(d, all, { kind: 'align', axis: 0, mode: 'max' });
    expect([0, 1, 2, 3].map((i) => box(d, i).max[0])).toEqual([9, 9, 9, 9]);
    expect(geom(d, all[1]!)).toBe(held);
    const e = four();
    e.entities[1]!.locked = true;
    const before = JSON.stringify(e);
    expect(() => arrangePieces(e, ids(e), { kind: 'space', axis: 0 })).toThrow(/locked piece in the middle/);
    e.entities.forEach((x) => { x.locked = true; });
    expect(() => arrangePieces(e, ids(e), { kind: 'align', axis: 0, mode: 'min' })).toThrow(/locked/);
    e.entities.forEach((x, i) => { if (i === 1) x.locked = true; else delete x.locked; });
    expect(JSON.stringify(e)).toBe(before);
  });

  it('moves a group, such as a word, as one piece and needs enough pieces', () => {
    const d = four(), all = ids(d);
    d.entities[0]!.groupId = d.entities[1]!.groupId = 'word';
    expect(pieceUnits(d, all).map((u) => u.ids.length)).toEqual([2, 1, 1]);
    arrangePieces(d, all.slice(0, 3), { kind: 'align', axis: 0, mode: 'max' });
    expect([0, 1, 2].map((i) => box(d, i).min[0])).toEqual([13, 18, 20]);
    expect(() => arrangePieces(d, all.slice(0, 2), { kind: 'align', axis: 0, mode: 'max' })).toThrow(/two or more/);
    expect(() => arrangePieces(d, all.slice(0, 3), { kind: 'space', axis: 0 })).toThrow(/three or more/);
  });
});

describe('cutting, erasing and grouping by hand', () => {
  const bar = () => designFromOutlines([{ outer: [[0, 0], [20, 0], [20, 2], [0, 2]], holes: [] }, { outer: sq(0, 10, 4), holes: [] }], { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: [{ outer: sq(-2, -2, 24), holes: [] }] });

  /** The bar as a drawn line of the same width. */
  const asLine = (d: CookieDesign): string => {
    const { id, treatmentId } = d.entities[0]!;
    d.entities[0] = { id, treatmentId, kind: 'stroke', widthMm: 2, cap: 'round', path: { id: 'p1', closed: false, points: [{ id: 'q1', at: [0, 1] }, { id: 'q2', at: [20, 1] }] } };
    return id;
  };

  it('cuts a traced line that is too long; the end can be deleted and the cookie keeps its size', () => {
    const d = bar();
    const [, b] = ids(d) as [string, string];
    const other = geom(d, b), outline = JSON.stringify(d.outline);
    const r = slicePieces(d, [[15, -1], [15, 3]]);
    expect(r).toMatchObject({ changed: 1, whole: 0, loops: [], locked: 0 });
    expect(r.made).toHaveLength(2);
    expect(validateDesign(d)).toEqual([]);
    expect(totalArea(piecesRegions(d, r.made))).toBeCloseTo(40, 6);
    const end = r.made.find((id) => piecesBounds(d, [id])!.max[0] === 20)!;
    expect(piecesBounds(d, [end])).toEqual({ min: [15, 0], max: [20, 2] });
    deletePieces(d, [end]);
    expect(piecesBounds(d, r.made)).toEqual({ min: [0, 0], max: [15, 2] });
    expect(geom(d, b)).toBe(other);
    expect(JSON.stringify(d.outline)).toBe(outline);
  });

  it('parts of a grouped piece leave the group; hidden and locked pieces are not cut', () => {
    const d = bar();
    const [a, b] = ids(d) as [string, string];
    groupPieces(d, [a, b]);
    expect(d.entities[0]!.groupId).toBe(d.entities[1]!.groupId);
    slicePieces(d, [[15, -1], [15, 3]]);
    expect(d.entities.every((e) => !e.groupId)).toBe(true);
    d.entities.find((e) => e.id === b)!.locked = true;
    expect(slicePieces(d, [[-1, 12], [5, 12]])).toMatchObject({ changed: 0, locked: 1 });
    d.entities.find((e) => e.id === b)!.excluded = true;
    expect(slicePieces(d, [[-1, 12], [5, 12]])).toEqual({ made: [], changed: 0, whole: 0, loops: [], locked: 0 });
  });

  it('cuts a drawn line into lines', () => {
    const d = bar();
    const line = asLine(d);
    const w = d.entities.find((e) => e.id === line)!;
    const r = slicePieces(d, [[10, -1], [10, 3]], [line]);
    expect(r.made).toHaveLength(2);
    expect(r.made.every((id) => d.entities.find((e) => e.id === id)!.kind === 'stroke')).toBe(true);
    expect(w.kind).toBe('stroke');
  });

  it('erases the middle of a line and a side of a loop, and drops crumbs', () => {
    const d = bar();
    const r = erasePieces(d, [[10, -1], [10, 3]], 2);
    expect(r.made).toHaveLength(2);
    expect(totalArea(piecesRegions(d, r.made))).toBeCloseTo(36, 3);
    // Only 0.01 mm is left beyond the eraser: far too small to print, so it goes too.
    const e = bar();
    const end = erasePieces(e, [[18.99, -1], [18.99, 3]], 2);
    expect(end.made).toHaveLength(1);
    expect(piecesBounds(e, end.made)!.max[0]).toBeCloseTo(17.99, 3);
    const loop = design();
    const l = erasePieces(loop, [[-1, 5], [3, 5]], 2);
    expect(l).toMatchObject({ changed: 1 });
    expect(l.made).toHaveLength(1);
    expect((loop.entities.find((x) => x.id === l.made[0]) as { holes: unknown[] }).holes).toHaveLength(0);
    // Rubbed out completely.
    const gone = bar();
    expect(erasePieces(gone, [[0, 12], [4, 12]], 10, [ids(gone)[1]!])).toMatchObject({ made: [], changed: 1 });
    expect(gone.entities).toHaveLength(1);
  });

  it('two cuts through a loop free the part between; only that loop remembers the first cut', () => {
    const d = design();
    const [ring, square] = ids(d) as [string, string];
    const first: CutLine = [[-1, 2], [23, 2 - 1e-9]];
    const one: CutLine = [[-1, 4], [4, 4]];
    expect(slicePieces(d, one)).toMatchObject({ changed: 0, loops: [ring] });
    // A stroke that misses, or stops inside, is no second cut.
    expect(slicePieces(d, [[-1, 30], [4, 30]], undefined, { [ring]: [one] })).toMatchObject({ changed: 0, whole: 0, loops: [] });
    expect(slicePieces(d, [[-1, 6], [1, 6]], undefined, { [ring]: [one] })).toMatchObject({ changed: 0, whole: 1, loops: [] });
    const r = slicePieces(d, [[-1, 6], [4, 6]], undefined, { [ring]: [one], other: [first] });
    expect(r.made).toHaveLength(2);
    expect(d.entities.some((e) => e.id === square)).toBe(true);
    expect(r.made.map((id) => Math.round(totalArea(piecesRegions(d, [id])))).sort((x, y) => x - y)).toEqual([6, 78]);
  });

  it('a locked piece left alone in its group never stops a cut somewhere else', () => {
    const d = bar();
    const [a, b] = ids(d) as [string, string];
    groupPieces(d, [a, b]);
    const was = (d.entities[1]!.locked = true, geom(d, b));
    slicePieces(d, [[15, -1], [15, 3]]);
    erasePieces(d, [[5, -1], [5, 3]], 1);
    expect(geom(d, b)).toBe(was);
    expect(groupChoices(d, ids(d))).toEqual({ group: false, ungroup: false, merge: false });
  });

  it('keeps names short and different however often a piece is cut, and leaves no slivers', () => {
    const d = bar();
    d.entities[0]!.name = 'Leg 4';
    for (let x = 19.5; x > 0.5; x -= 0.5) slicePieces(d, [[x, -1], [x, 3]]);
    const names = d.entities.map((e) => e.name);
    expect(names.length).toBeGreaterThan(35);
    expect(new Set(names).size).toBe(names.length);
    expect(Math.max(...names.map((n) => n?.length ?? 0))).toBeLessThan(9);
    const r = bar();
    r.entities[0]!.name = 'Route 66';
    slicePieces(r, [[5, -1], [5, 3]]);
    slicePieces(r, [[10, -1], [10, 3]]);
    expect(r.entities.map((e) => e.name).filter((n) => n?.startsWith('Route')).sort()).toEqual(['Route 66 1', 'Route 66 2', 'Route 66 3']);
    const s = bar();
    expect(slicePieces(s, [[-1, 1.99], [21, 1.99]])).toMatchObject({ changed: 0, loops: [] });
  });

  it('a copied group is a new group, and ungrouping takes the whole group apart', () => {
    const d = bar();
    groupPieces(d, ids(d));
    const made = duplicatePieces(d, ids(d), 5, 5);
    const g = made.map((id) => d.entities.find((e) => e.id === id)!.groupId);
    expect(g[0]).toBeTruthy();
    expect(g[1]).toBe(g[0]);
    expect(g[0]).not.toBe(d.entities[0]!.groupId);
    ungroupPieces(d, [made[0]!]);
    expect(made.map((id) => d.entities.find((e) => e.id === id)!.groupId)).toEqual([undefined, undefined]);
    expect(d.entities[0]!.groupId).toBeTruthy();
    expect(() => groupPieces(d, [made[0]!])).toThrow('at least two');
  });

  it('merges a line with a shape', () => {
    const d = bar();
    const b = ids(d)[1]!;
    const line = asLine(d);
    placePieces(d, [b], { cx: 5, cy: 2 });
    const made = combinePieces(d, [b, line], 'union');
    expect(made).toHaveLength(1);
    expect(d.entities).toHaveLength(1);
  });
});

describe('thicker and thinner lines (W-09)', () => {
  const at = { heightMm: 3, draftDeg: 5, crownMm: 0.5 };
  const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const bar = (d: CookieDesign, id: string) => piecesBounds(d, [id])!;

  it('changes a line by the step, half on each side, and back again', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 10, 1), holes: [] }], at);
    const r = changeLineWidth(d, ids(d), 0.2);
    expect(r.blocked).toEqual([]);
    const b = bar(d, r.changed[0]!);
    expect(b.min[1]).toBeCloseTo(-0.1, 2);
    expect(b.max[1]).toBeCloseTo(1.1, 2);
    changeLineWidth(d, ids(d), -0.2);
    expect(totalArea(piecesRegions(d, ids(d)))).toBeCloseTo(10, 1);
    expect(validateDesign(d)).toEqual([]);
  });

  it('keeps the gap to other pieces, holes open and the cookie as it is', () => {
    const d = designFromOutlines([
      { outer: box(0, 0, 10, 1), holes: [] }, { outer: box(0, 1.7, 20, 1), holes: [] },
      { outer: box(0, 5, 4, 4), holes: [box(1.6, 6.6, 0.8, 0.8).reverse()] },
    ], { ...at, silhouette: [{ outer: box(0, -5, 20, 20), holes: [] }] });
    const other = ids(d)[1]!, before = geom(d, other);
    for (let k = 0; k < 6; k++) changeLineWidth(d, [ids(d)[0]!, ids(d)[2]!], 0.2);
    expect(geom(d, other)).toBe(before);
    expect(bar(d, ids(d)[0]!).max[1]).toBeLessThanOrEqual(1.1 + 0.005);
    expect(bar(d, ids(d)[0]!).min[0]).toBeGreaterThanOrEqual(-1e-3);
    const ring = d.entities[2]!;
    expect(ring.kind !== 'stroke' && ring.holes).toHaveLength(1);
    expect(d.entities).toHaveLength(3);
  });

  it('never goes below the thinnest line that prints, and says when nothing changed', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 10, 0.5), holes: [] }], at);
    expect(changeLineWidth(d, ids(d), -0.2)).toEqual({ changed: [], blocked: ids(d) });
    const t = designFromOutlines([{ outer: [[0, 0], [6, 0], [6, 2.7], [9, 2.7], [9, 3.3], [6, 3.3], [6, 6], [0, 6]], holes: [] }], at);
    expect(changeLineWidth(t, ids(t), -0.2).changed).toHaveLength(1); // one piece still: the tail stays on
    expect(thinPieceIds(t)).toEqual([]);
    expect(bar(t, ids(t)[0]!).min[0]).toBeCloseTo(0.1, 2);
    expect(bar(t, ids(t)[0]!).max[0]).toBeGreaterThan(8.89);
  });

  it('a drawn line changes its width, and not past another piece', () => {
    const d = designFromOutlines([{ outer: box(0, 2, 10, 2), holes: [] }], at);
    d.entities.push({ id: 'ln', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 1, cap: 'round', path: { id: 'p', closed: false, points: [{ id: 'a', at: [0, 0.7] }, { id: 'b', at: [8, 0.7] }] } });
    expect(changeLineWidth(d, ['ln'], 0.2).changed).toEqual(['ln']);
    expect(changeLineWidth(d, ['ln'], 0.2).changed).toEqual(['ln']); // exactly the smallest gap
    expect(changeLineWidth(d, ['ln'], 0.2).blocked).toEqual(['ln']);
    for (let k = 0; k < 9; k++) changeLineWidth(d, ['ln'], -0.2);
    const ln = d.entities.find((e) => e.id === 'ln')!;
    expect(ln.kind === 'stroke' && ln.widthMm).toBeCloseTo(0.5, 9);
  });

  it('the parts of a cut keep touching and never overlap', () => {
    for (const by of [0.2, -0.2]) {
      const d = designFromOutlines([{ outer: box(0, 0, 10, 2), holes: [] }], at);
      slicePieces(d, [[5.3, -1], [4.6, 3]]);
      const cut = d.entities.length;
      expect(cut).toBe(2);
      for (let k = 0; k < 3; k++) changeLineWidth(d, ids(d), by);
      expect(d.entities).toHaveLength(2);
      const [a, b] = ids(d).map((id) => piecesRegions(d, [id])) as [Region[], Region[]];
      expect(totalArea(intersection(a, b))).toBeLessThan(2e-3);
      const all = union(offset(a, 0.005), offset(b, 0.005));
      expect(all).toHaveLength(1);
      expect(totalArea(all)).toBeCloseTo((10 + 3 * by) * (2 + 3 * by), 0);
    }
  });

  const part = (d: CookieDesign, id: string) => piecesRegions(d, [id]);
  const touch = (d: CookieDesign, a: string, b: string) => totalArea(intersection(offset(part(d, a), 0.003), offset(part(d, b), 0.003))) > 1e-6;
  const ln = (d: CookieDesign, id: string, pts: [number, number][], widthMm = 1) =>
    d.entities.push({ id, kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm, cap: 'round', path: { id: `${id}p`, closed: false, points: pts.map((at2, i) => ({ id: `${id}${i}`, at: at2 })) } });
  const widthOf = (d: CookieDesign, id: string) => { const e = d.entities.find((x) => x.id === id)!; return e.kind === 'stroke' ? e.widthMm : 0; };

  it('leaves hidden and locked pieces alone', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 10, 1), holes: [] }, { outer: box(0, 1.7, 10, 1), holes: [] }, { outer: box(0, 8, 10, 1), holes: [] }], at);
    d.entities[0]!.excluded = true;
    d.entities[2]!.locked = true;
    const [hidden, shown, locked] = ids(d) as [string, string, string];
    const was = [geom(d, hidden), geom(d, locked)];
    const r = changeLineWidth(d, [hidden, shown, locked], 0.2);
    expect(r.changed).toEqual([shown]); // nothing hidden is in its way either
    expect(r.blocked.sort()).toEqual([hidden, locked].sort());
    expect([geom(d, hidden), geom(d, locked)]).toEqual(was);
  });

  it('keeps a piece whole where it hangs together by little', () => {
    const shapes: Region[][] = [0.2, 0.3, 0.45, 0.6].map((w) => union([{ outer: box(0, 0, 4, 4), holes: [] }, { outer: box(4.2, 0, 4, 4), holes: [] }], [{ outer: box(3.9, 2 - w / 2, 0.4, w), holes: [] }]));
    for (const q of [0.1, 0.15, 0.2]) shapes.push(union([{ outer: box(0, 0, 4, 4), holes: [] }], [{ outer: box(4 - q, 4 - q, 4, 4), holes: [] }]));
    for (const s of shapes) {
      const d = designFromOutlines(s, at);
      for (let k = 0; k < 4; k++) changeLineWidth(d, ids(d), -0.2);
      expect(d.entities).toHaveLength(1);
    }
  });

  it('a dot stops while the thinnest line still fits inside, and a point moves in with its sides', () => {
    const disc = (r: number): [number, number][] => Array.from({ length: 48 }, (_, i) => [r * Math.cos((i * Math.PI) / 24), r * Math.sin((i * Math.PI) / 24)]);
    for (const outer of [disc(0.5), disc(0.3), box(0, 0, 1, 1), box(0, 0, 0.7, 1)]) {
      const d = designFromOutlines([{ outer, holes: [] }], at);
      for (let k = 0; k < 5; k++) changeLineWidth(d, ids(d), -0.2);
      const b = bar(d, ids(d)[0]!);
      expect(Math.min(b.max[0] - b.min[0], b.max[1] - b.min[1])).toBeGreaterThan(0.49);
    }
    const t = designFromOutlines([{ outer: [[0, 0], [10, 0], [5, 8.66]], holes: [] }], at);
    for (let k = 0; k < 3; k++) changeLineWidth(t, ids(t), -0.2);
    expect(bar(t, ids(t)[0]!).max[1]).toBeCloseTo(8.66 - 0.6, 1);
    expect(totalArea(piecesRegions(t, ids(t)))).toBeCloseTo(43.3 * ((8.66 - 0.9) / 8.66) ** 2, 0);
  });

  it('a drawn line keeps the space beside its joint, and does not climb over a shape it lies against', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 10, 4), holes: [] }], at);
    ln(d, 'l', [[0, 2], [-1.15, 2], [-1.15, 9]]);
    for (let k = 0; k < 4; k++) changeLineWidth(d, [...ids(d)], 0.2);
    expect(totalArea(intersection([...part(d, ids(d)[0]!), ...part(d, 'l')], [{ outer: box(-0.65, 2.8, 0.65, 1), holes: [] }]))).toBeLessThan(0.11);
    const e = designFromOutlines([{ outer: box(0, 0, 10, 4), holes: [] }], at);
    ln(e, 'l', [[0, 4.5], [10, 4.5]]);
    setPieceHeight(e, ['l'], 2);
    for (let k = 0; k < 4; k++) changeLineWidth(e, [...ids(e)], 0.2);
    expect(totalArea(intersection(part(e, ids(e)[0]!), part(e, 'l')))).toBeLessThan(0.01);
  });

  it('drawn lines that meet something get thicker', () => {
    const d = designFromOutlines([{ outer: box(0, -6, 10, 4), holes: [] }], at);
    ln(d, 'a', [[0, 0], [10, 0]]);
    ln(d, 'b', [[5, 0], [5, 8]]);
    ln(d, 'c', [[8, -3], [8, 0]]);
    expect(changeLineWidth(d, ['a', 'b', 'c'], 0.2).blocked).toEqual([]);
    expect(['a', 'b', 'c'].map((id) => widthOf(d, id))).toEqual([1.2, 1.2, 1.2]);
  });

  it('a space beside a piece that touches elsewhere stays open', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 2, 10), holes: [] }, { outer: [[2, 0], [6, 0], [6, 10], [2.7, 10], [2.7, 2], [2, 2]], holes: [] }], at);
    const [a, b] = ids(d) as [string, string];
    for (let k = 0; k < 5; k++) changeLineWidth(d, [a], 0.2);
    const slot = [{ outer: box(2, 4, 0.7, 5), holes: [] }];
    expect(totalArea(intersection(part(d, a), slot)) / 5).toBeLessThan(0.11);
    expect(touch(d, a, b)).toBe(true);
  });

  it('a shape that stands on a line stays on it', () => {
    for (const both of [false, true]) {
      const d = designFromOutlines([{ outer: box(0, 1, 2, 8), holes: [] }], at);
      ln(d, 'l', [[-5, 0.5], [7, 0.5]]);
      const s = ids(d)[0]!;
      for (let k = 0; k < 2; k++) changeLineWidth(d, both ? [s, 'l'] : ['l'], -0.2);
      expect(touch(d, s, 'l')).toBe(true);
      expect(widthOf(d, 'l')).toBeCloseTo(both ? 0.6 : 1, 6);
    }
  });

  it('the seam of a cut stays where it was drawn', () => {
    const d = designFromOutlines([{ outer: box(0, 0, 20, 2), holes: [] }], at);
    slicePieces(d, [[10, -1], [10, 3]]);
    for (let k = 0; k < 5; k++) changeLineWidth(d, ids(d), 0.2);
    for (const id of ids(d)) {
      const b = bar(d, id);
      expect(Math.min(Math.abs(b.min[0] - 10), Math.abs(b.max[0] - 10))).toBeLessThan(0.2);
    }
  });

  it('the whole goat at 75 mm, five steps each way: no new holes, pieces, thin lines or rough edges', () => {
    const art = importSvgArtwork(readFileSync('fixtures/artwork/goat.svg', 'utf8'), defaultContourOptions());
    const k75 = 75 / Math.max(art.widthMm, art.heightMm), big = (r: [number, number][]) => r.map(([x, y]): [number, number] => [x * k75, y * k75]);
    const detail = thicken(art.detail.map((g) => ({ outer: big(g.outer), holes: g.holes.map(big) })), { minFeatureWidthMm: 0.5, minGapMm: 0.6, stepMm: 0.1 }).regions;
    const holes = (d: CookieDesign) => d.entities.map((e) => (e.kind === 'stroke' ? 0 : e.holes.length));
    const thin = (d: CookieDesign) => totalArea(thinLines(piecesRegions(d, ids(d)), 0.5));
    for (const by of [0.2, -0.2]) {
      const d = designFromOutlines(detail, at), had = holes(d), thinBefore = thin(d), points = JSON.stringify(d).length;
      for (let k = 0; k < 5; k++) {
        changeLineWidth(d, ids(d), by);
        expect(holes(d)).toEqual(had);
        expect(thin(d)).toBeLessThan(thinBefore + 0.02);
        expect(designArtwork(d).issues.filter((i) => i.severity === 'error')).toEqual([]);
      }
      expect(validateDesign(d)).toEqual([]);
      expect(JSON.stringify(d).length).toBeLessThan(points * 4.5);
    }
  }, 120_000);
});

describe('the Push tool (W-09)', () => {
  const push = (from: [number, number], to: [number, number], radius: number) => ({ from, to, radius });
  const area = (d: CookieDesign) => totalArea(piecesRegions(d, ids(d)));

  it('bends the piece under the pointer and leaves the others alone', () => {
    const d = design(), [a, b] = ids(d) as [string, string], other = geom(d, b);
    expect(pushPieces(d, push([0, 5], [-2, 5], 4))).toMatchObject({ changed: 1, made: [a], tooFar: false });
    expect(piecesBounds(d, [a])!.min[0]).toBeLessThan(-1.8);
    expect(d.entities.find((e) => e.id === a)).toMatchObject({ holes: [{}] });
    expect(geom(d, b)).toBe(other);
    expect(validateDesign(d)).toEqual([]);
    expect(pushPieces(d, push([50, 50], [52, 50], 4)).changed).toBe(0);
  });

  it('bends only the chosen pieces, never a hidden or a locked one', () => {
    const d = design(), [a, b] = ids(d) as [string, string];
    expect(pushPieces(d, push([10, 5], [22, 1], 5), [b]).made).toEqual([b]);
    d.entities.find((e) => e.id === a)!.locked = true;
    expect(pushPieces(d, push([0, 5], [-2, 5], 4))).toMatchObject({ changed: 0, locked: 1 });
    d.entities.find((e) => e.id === a)!.excluded = true;
    expect(pushPieces(d, push([0, 5], [-2, 5], 4))).toMatchObject({ changed: 0, locked: 0 });
  });

  it('a drawn line bends, keeps its width and gets few points', () => {
    const d = designFromOutlines([{ outer: sq(0, 0, 2), holes: [] }], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    d.entities.push({ id: 'l', kind: 'stroke', treatmentId: d.treatments[0]!.id, widthMm: 1, cap: 'round', path: { id: 'w', closed: false, points: [{ id: 'p0', at: [10, 0] }, { id: 'p1', at: [40, 0] }] } });
    pushPieces(d, push([25, 0], [25, 4], 5));
    const l = d.entities.find((e) => e.id === 'l')!;
    if (l.kind !== 'stroke') throw new Error('not a line');
    expect(l.widthMm).toBe(1);
    expect(l.path.points[0]!.at).toEqual([10, 0]);
    expect(Math.max(...l.path.points.map((q) => q.at[1]))).toBeGreaterThan(3.4);
    expect(l.path.points.length).toBeLessThan(40);
    expect(validateDesign(d)).toEqual([]);
  });

  it('a drag back to the start changes nothing; a closed line keeps its middle open; many pushes leave a line with few points', () => {
    const d = design(), was = JSON.stringify(d);
    expect(pushPieces(d, push([0, 5], [0, 5], 4))).toMatchObject({ changed: 0, still: true });
    expect(JSON.stringify(d)).toBe(was);
    const e = designFromOutlines([{ outer: sq(0, 0, 2), holes: [] }], { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    const round = Array.from({ length: 24 }, (_, i): { id: string; at: [number, number] } => ({ id: `q${i}`, at: [20 + 2 * Math.cos((i * Math.PI) / 12), 10 + 2 * Math.sin((i * Math.PI) / 12)] }));
    e.entities.push({ id: 'o', kind: 'stroke', treatmentId: e.treatments[0]!.id, widthMm: 1, cap: 'round', path: { id: 'w', closed: true, points: round } });
    expect(pushPieces(e, push([17, 10], [23, 10], 5))).toMatchObject({ changed: 0, tooFar: true });
    e.entities.push({ id: 'l', kind: 'stroke', treatmentId: e.treatments[0]!.id, widthMm: 1, cap: 'round', path: { id: 'v', closed: false, points: [{ id: 'a', at: [40, 0] }, { id: 'b', at: [70, 0] }] } });
    for (let k = 0; k < 100; k++) pushPieces(e, push([45 + (k % 5) * 5, 0], [45 + (k % 5) * 5, k % 2 ? 1 : -1], 5), ['l']);
    const l = e.entities.find((x) => x.id === 'l')!;
    expect(l.kind === 'stroke' && l.path.points.length).toBeLessThan(80);
    expect(validateDesign(e)).toEqual([]);
  });

  it('cut parts stay together, and fifty pushes in all directions keep every piece and hole of the goat', () => {
    const art = importSvgArtwork(readFileSync('fixtures/artwork/goat.svg', 'utf8'), defaultContourOptions());
    const d = designFromOutlines(art.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5 });
    const b = piecesBounds(d, ids(d))!, y = (b.min[1] + b.max[1]) / 2;
    slicePieces(d, [[b.min[0] - 1, y], [b.max[0] + 1, y + 3]]);
    const n = ids(d).length, holes = () => d.entities.map((e) => (e.kind === 'stroke' ? 0 : e.holes.length)), had = holes();
    const whole = () => union(piecesRegions(d, ids(d)), []);
    const before = whole();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 50; k++) {
      const from: [number, number] = [b.min[0] + rnd() * (b.max[0] - b.min[0]), b.min[1] + rnd() * (b.max[1] - b.min[1])], t = rnd() * 2 * Math.PI, far = 1 + rnd() * 5;
      expect(pushPieces(d, push(from, [from[0] + far * Math.cos(t), from[1] + far * Math.sin(t)], [2, 5, 12][k % 3]!)).tooFar).toBe(false);
    }
    expect(ids(d)).toHaveLength(n);
    expect(holes()).toEqual(had);
    expect(whole()).toHaveLength(before.length);
    expect(whole().map((g) => g.holes.length).reduce((s, x) => s + x, 0)).toBe(before.map((g) => g.holes.length).reduce((s, x) => s + x, 0));
    // Nothing covers anything else, so the parts of the cut still meet along their edges.
    expect(area(d)).toBeCloseTo(totalArea(whole()), 1);
    expect(validateDesign(d)).toEqual([]);
  }, 60_000);
});
