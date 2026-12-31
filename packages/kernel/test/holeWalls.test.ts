/** The plastic left round a hole for hardware, on the exact solid (W-86): beside its mouth, beside its length and under its end, and what a look in some directions would miss. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Shape3D } from 'replicad';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import { chosen, commands, createProject, DocumentStore, firstChoice, holeAsk, ringAsk, type HardwareHole, type HoleChoice } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { exactWalls } from '../src/occt/holeWalls';
import { joined } from '../src/occt/joining';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const box = (width: number, depth: number, height: number): Shape3D => buildPrimitive('box', { width, depth, height }), rod = (d: number, height: number): Shape3D => buildPrimitive('cylinder', { width: d, depth: d, height });
const hole = (c: Partial<HoleChoice> & { type: HoleChoice['type'] }, more: Partial<HardwareHole> = {}): HardwareHole => ({ ...chosen(firstChoice(c.type, c.size), c), own: false, point: [0, 0, 20], normal: [0, 0, 1], turnDeg: 0, ...more });
/** Least beside every ring, and under it, and frees the part. */
function walls(part: Shape3D, h: HardwareHole, ask = holeAsk(h)): [number | null, number | null] {
  try { const w = exactWalls(part, h, ask), all = w.besideMm.filter((v): v is number => v !== null); return [all.length ? Math.min(...all) : null, w.underMm]; } finally { part.delete(); }
}
const near = (v: number | null): unknown => (v === null ? null : expect.closeTo(v, 5));

describe('walls round a hole in an exact part', () => {
  it('the mouth of an insert counts: a post of 7.3 mm leaves 1.35, and one of 7.8 is enough', () => {
    const h = hole({ type: 'insert', size: 'M3' }), at = { holeMm: 4, leadMm: 0.3 };
    expect(D.inserts.M3.wall).toBe(1.6);
    expect(walls(rod(7.3, 20), { ...h, ...at })).toEqual([near(1.35), null]);
    expect(walls(rod(7.8, 20), { ...h, ...at })).toEqual([null, null]);
    // What it presses against further down is wider.
    expect(walls(rod(7.3, 20), { ...h, ...at }, ringAsk({ ...h, ...at }, 3))).toEqual([near(1.65), null]);
  });
  it('a groove a quarter of a millimeter high, between two depths and two directions that were looked at before, is found', () => {
    const h = hole({ type: 'insert', size: 'M3' }), part = box(30, 30, 20), slit = (buildPrimitive('box', { width: 10, depth: 0.1, height: 0.25 }).translate([h.holeMm / 2 + 0.4 + 5, 0, 16.9])) as Shape3D, cut = joined(part, slit, 'cut', false);
    part.delete(); slit.delete();
    expect(walls(cut, h)[0]).toBeCloseTo(0.4, 5);
  });
  it('beside an edge, out at the side, too deep, and through a thin plate', () => {
    const h = hole({ type: 'tapped', size: 'M4' }), r = h.holeMm / 2;
    expect(walls(box(30, 30, 20), { ...h, point: [15 - r - 0.7, 0, 20] })[0]).toBeCloseTo(0.7, 5);
    expect(walls(box(30, 30, 20), { ...h, point: [14.5, 0, 20] })[0]!).toBeLessThanOrEqual(0);
    expect(walls(box(30, 30, 20), { ...h, depthMm: 19.4 })).toEqual([null, near(0.6)]);
    expect(walls(box(30, 30, 20), { ...h, depthMm: 23 })).toEqual([null, near(-3)]);
    // Through everything there is nothing under it, and a plate thinner than the hole is wide is no fault.
    expect(walls(box(30, 30, 1), hole({ type: 'through', size: 'M4' }, { point: [0, 0, 1] }))).toEqual([null, null]);
    // A head needs something to rest on.
    const c = hole({ type: 'counterbored', size: 'M4' }, { point: [0, 0, 5] });
    expect(walls(box(30, 30, 5), c)).toEqual([null, near(5 - c.topDeepMm)]);
    expect(walls(box(30, 30, 3), { ...c, point: [0, 0, 3] })[1]).toBeCloseTo(3 - c.topDeepMm, 5);
  });
  it('on a round part the side that falls away is no wall until it is steep', () => {
    const lying = (d: number): Shape3D => rod(d, 60).translate([0, 0, -30]).rotate(90, [0, 0, 0], [1, 0, 0]) as Shape3D, h = (d: number): HardwareHole => hole({ type: 'insert', size: 'M3' }, { point: [0, 0, d / 2] });
    expect(walls(lying(20), h(20))).toEqual([null, null]);
    // Thinnest at its end, where the rod draws in again: 2.7 under its middle.
    const { holeMm, depthMm } = h(8);
    expect(walls(lying(8), h(8))[0]).toBeCloseTo(Math.sqrt(16 - (depthMm! - 4) ** 2) - holeMm / 2, 4);
  });
  it('the engine answers for a part in a design, without the hole and with the others', async () => {
    const s = new DocumentStore(createProject()), id = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 30, height: 20 }, transform: { position: [50, 0, 0], rotation: [0, 0, 30], mirror: [false, false, false] } });
    const first = hole({ type: 'insert', size: 'M3' }), r = first.holeMm / 2;
    commands.addFeature(s, id, { kind: 'hardware', ...first });
    const holeId = s.project.nodes[id]!.features![0]!.id;
    commands.addFeature(s, id, { kind: 'hardware', ...hole({ type: 'through', size: 'M3' }), point: [r + D.through.M3.normal / 2 + 0.9, 0, 20] });
    const ask = holeAsk(first), w = await new Evaluator().holeWalls({ nodes: s.project.nodes, id, holeId, asks: [ask] });
    expect(Math.min(...w![0]!.besideMm.map((v) => v ?? 9))).toBeCloseTo(0.9 - D.print.leadMm, 5);
    expect(await new Evaluator().holeWalls({ nodes: s.project.nodes, id, holeId: 'gone', asks: [ask] })).toBeNull();
  });
});
