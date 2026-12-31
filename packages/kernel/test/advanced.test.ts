/** Phase 8: sketch solids, lofts, sweeps and the feature history — exact volumes against analytic values. */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureArea, measureVolume, type Shape3D } from 'replicad';
import { addEntity, addPoint, addRectangle, emptySketch, type SketchData } from '@charm-studio/sketch';
import type { Feature, LoftNode, SketchNode, SweepNode } from '@charm-studio/document';
import { applyFeatures, buildLoft, buildSketchSolid, buildSweep } from '../src/occt/advanced';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

const T = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], mirror: [false, false, false] as [boolean, boolean, boolean] };
const base = { id: 'n', name: 'n', parentId: null, transform: T, visible: true, locked: false, role: 'solid' as const, color: '#888' };
const sketchNode = (sketch: SketchData, operation: SketchNode['operation']): SketchNode => ({ ...base, kind: 'sketch', sketch, operation });

function valid(s: Shape3D): boolean {
  const oc = getOC();
  const c = new oc.BRepCheck_Analyzer(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
}
function bounds(s: Shape3D) {
  const bb = s.boundingBox;
  const b = bb.bounds;
  bb.delete();
  return b;
}
function circle(cx: number, cy: number, r: number, s = emptySketch()): SketchData {
  const c = addPoint(s, cx, cy);
  return addEntity(c.sketch, { kind: 'circle', c: c.id, r }).sketch;
}
const rectSketch = (x0: number, y0: number, x1: number, y1: number) => addRectangle(emptySketch(), x0, y0, x1, y1);
type NewF = Feature extends infer F ? (F extends Feature ? Omit<F, 'id' | 'suppressed'> & { suppressed?: boolean } : never) : never;
const feat = (f: NewF): Feature => ({ id: Math.random().toString(36).slice(2), suppressed: false, ...f }) as Feature;
const box = (w = 20, d = 20, h = 20) => buildPrimitive('box', { width: w, depth: d, height: h });
const rad = (d: number) => (d * Math.PI) / 180;

describe('sketch solids', () => {
  it('extrudes a rectangle with a round hole: exact volume (true cylinder, not a polygon)', () => {
    const s = circle(20, 12.5, 5, rectSketch(0, 0, 40, 25));
    const solid = buildSketchSolid(sketchNode(s, { kind: 'extrude', depthMm: 7.5, draftDeg: 0, symmetric: false }));
    expect(valid(solid)).toBe(true);
    expect(measureVolume(solid)).toBeCloseTo((40 * 25 - Math.PI * 25) * 7.5, 6);
    expect(bounds(solid)[1][2]).toBeCloseTo(7.5, 9);
    solid.delete();
  });

  it('symmetric extrusion is centered on the sketch plane', () => {
    const solid = buildSketchSolid(sketchNode(rectSketch(0, 0, 10, 10), { kind: 'extrude', depthMm: 6, draftDeg: 0, symmetric: true }));
    const b = bounds(solid);
    expect(b[0][2]).toBeCloseTo(-3, 9);
    expect(b[1][2]).toBeCloseTo(3, 9);
    solid.delete();
  });

  it('draft narrows the solid towards the top: frustum volume and top width', () => {
    const a = 20, h = 10, dg = 5;
    const solid = buildSketchSolid(sketchNode(rectSketch(-a / 2, -a / 2, a / 2, a / 2), { kind: 'extrude', depthMm: h, draftDeg: dg, symmetric: false }));
    expect(valid(solid)).toBe(true);
    const top = a - 2 * h * Math.tan(rad(dg));
    // Square frustum: V = h/3 (A1 + A2 + sqrt(A1 A2)).
    const v = (h / 3) * (a * a + top * top + a * top);
    expect(measureVolume(solid)).toBeCloseTo(v, 5);
    const b = bounds(solid);
    expect(b[1][0] - b[0][0]).toBeCloseTo(a, 6); // the base keeps its drawn size
    solid.delete();
    // A drafted circle is an exact cone frustum.
    const c = buildSketchSolid(sketchNode(circle(0, 0, 10), { kind: 'extrude', depthMm: h, draftDeg: dg, symmetric: false }));
    const r2 = 10 - h * Math.tan(rad(dg));
    expect(measureVolume(c)).toBeCloseTo((Math.PI * h / 3) * (100 + r2 * r2 + 10 * r2), 5);
    c.delete();
    // A rectangle with a round hole: the hole widens upwards as the outline narrows.
    const holed = buildSketchSolid(sketchNode(circle(0, 0, 4, rectSketch(-10, -10, 10, 10)), { kind: 'extrude', depthMm: h, draftDeg: dg, symmetric: false }));
    const rh = 4 + h * Math.tan(rad(dg));
    expect(measureVolume(holed)).toBeCloseTo(v - (Math.PI * h / 3) * (16 + rh * rh + 4 * rh), 4);
    holed.delete();
  });

  it('revolves a profile about Z: a full turn of a rectangle is a tube (Pappus)', () => {
    const solid = buildSketchSolid(sketchNode(rectSketch(8, 0, 10, 30), { kind: 'revolve', angleDeg: 360 }));
    expect(valid(solid)).toBe(true);
    expect(measureVolume(solid)).toBeCloseTo(Math.PI * (100 - 64) * 30, 5);
    const half = buildSketchSolid(sketchNode(rectSketch(8, 0, 10, 30), { kind: 'revolve', angleDeg: 90 }));
    expect(measureVolume(half)).toBeCloseTo((Math.PI * (100 - 64) * 30) / 4, 5);
    solid.delete();
    half.delete();
  });

  it('refuses open sketches and sketches that cross the revolve axis, with a reason', () => {
    let s = emptySketch();
    const a = addPoint(s, 0, 0); s = a.sketch;
    const b = addPoint(s, 10, 0); s = b.sketch;
    s = addEntity(s, { kind: 'line', a: a.id, b: b.id }).sketch;
    expect(() => buildSketchSolid(sketchNode(s, { kind: 'extrude', depthMm: 5, draftDeg: 0, symmetric: false }))).toThrow(/no closed shape/);
    expect(() => buildSketchSolid(sketchNode(rectSketch(-5, 0, 5, 10), { kind: 'revolve', angleDeg: 360 }))).toThrow(/one side of the axis/);
  });
});

describe('loft and sweep', () => {
  it('a ruled loft between two circles is a cone frustum', () => {
    const n: LoftNode = { ...base, kind: 'loft', ruled: true, sections: [{ zMm: 0, sketch: circle(0, 0, 10) }, { zMm: 15, sketch: circle(0, 0, 5) }] };
    const s = buildLoft(n);
    expect(valid(s)).toBe(true);
    expect(measureVolume(s)).toBeCloseTo((Math.PI * 15 / 3) * (100 + 25 + 50), 4);
    s.delete();
  });

  it('a loft from a square to a smaller square is a square frustum', () => {
    const n: LoftNode = { ...base, kind: 'loft', ruled: true, sections: [{ zMm: 0, sketch: rectSketch(-10, -10, 10, 10) }, { zMm: 12, sketch: rectSketch(-4, -4, 4, 4) }] };
    const s = buildLoft(n);
    expect(measureVolume(s)).toBeCloseTo((12 / 3) * (400 + 64 + 160), 5);
    s.delete();
  });

  it('sweeps a circle along a straight path and along a quarter arc (Pappus)', () => {
    let path = emptySketch();
    const a = addPoint(path, 0, 0); path = a.sketch;
    const b = addPoint(path, 0, 40); path = b.sketch;
    path = addEntity(path, { kind: 'line', a: a.id, b: b.id }).sketch;
    const straight: SweepNode = { ...base, kind: 'sweep', profile: circle(0, 0, 3), path };
    const s1 = buildSweep(straight);
    expect(valid(s1)).toBe(true);
    expect(measureVolume(s1)).toBeCloseTo(Math.PI * 9 * 40, 4);
    s1.delete();
    // Quarter arc of radius 20 around (20, 0), from (0,0) to (20,20).
    let arc = emptySketch();
    const c = addPoint(arc, 20, 0); arc = c.sketch;
    const p0 = addPoint(arc, 20, 20); arc = p0.sketch;
    const p1 = addPoint(arc, 0, 0); arc = p1.sketch;
    arc = addEntity(arc, { kind: 'arc', c: c.id, a: p0.id, b: p1.id }).sketch;
    const curved: SweepNode = { ...base, kind: 'sweep', profile: circle(0, 0, 3), path: arc };
    const s2 = buildSweep(curved);
    expect(valid(s2)).toBe(true);
    expect(measureVolume(s2)).toBeCloseTo(Math.PI * 9 * (Math.PI * 20) / 2, 3);
    s2.delete();
  });
});

describe('feature history', () => {
  it('fillets vertical edges: removes exactly 4·(r² − πr²/4)·h', () => {
    const r = 2;
    const s = applyFeatures(box(), [feat({ kind: 'fillet', radiusMm: r, edges: 'vertical' })]);
    expect(valid(s)).toBe(true);
    expect(measureVolume(s)).toBeCloseTo(8000 - 4 * (r * r - (Math.PI * r * r) / 4) * 20, 6);
    s.delete();
  });

  it('chamfers only the top edges: removes 4 prisms of d²/2 less the mitered corner overlap', () => {
    const d = 1;
    const s = applyFeatures(box(), [feat({ kind: 'chamfer', distanceMm: d, edges: 'top' })]);
    expect(valid(s)).toBe(true);
    // Four edge prisms of d²/2 × 20 mm; at each mitred corner two prisms share d³/3.
    expect(measureVolume(s)).toBeCloseTo(8000 - 4 * (d * d / 2) * 20 + 4 * (d ** 3 / 3), 6);
    // Only the top edges: the bottom face is untouched (a full 20 × 20 square).
    const bottom = s.faces.find((f) => { const b = f.boundingBox.bounds; return Math.abs(b[1][2]) < 1e-9; })!;
    expect(measureArea(bottom)).toBeCloseTo(400, 9);
    const b = bounds(s);
    expect(b[1][2]).toBeCloseTo(20, 9);
    s.delete();
  });

  it('shells a box open at the top with walls of exactly t', () => {
    const t = 2;
    const s = applyFeatures(box(), [feat({ kind: 'shell', thicknessMm: t, open: 'top' })]);
    expect(valid(s)).toBe(true);
    expect(measureVolume(s)).toBeCloseTo(8000 - (20 - 2 * t) * (20 - 2 * t) * (20 - t), 5);
    const b = bounds(s);
    expect(b[1][0] - b[0][0]).toBeCloseTo(20, 6); // outer size kept
    s.delete();
    const closed = applyFeatures(box(), [feat({ kind: 'shell', thicknessMm: t, open: 'none' })]);
    expect(measureVolume(closed)).toBeCloseTo(8000 - 16 ** 3, 5);
    closed.delete();
  });

  it('linear and circular patterns copy and fuse', () => {
    const lin = applyFeatures(box(10, 10, 5), [feat({ kind: 'linearPattern', count: 4, spacingMm: 15, axis: 'x' })]);
    expect(measureVolume(lin)).toBeCloseTo(4 * 500, 6);
    const b = bounds(lin);
    expect(b[1][0] - b[0][0]).toBeCloseTo(10 + 45, 9);
    lin.delete();
    // Overlapping copies fuse into one solid: 2 boxes overlapping by half.
    const ov = applyFeatures(box(10, 10, 5), [feat({ kind: 'linearPattern', count: 2, spacingMm: 5, axis: 'x' })]);
    expect(measureVolume(ov)).toBeCloseTo(750, 6);
    ov.delete();
    const cyl = buildPrimitive('cylinder', { width: 4, depth: 4, height: 3 });
    const moved = cyl.translate([20, 0, 0]) as Shape3D;
    const circ = applyFeatures(moved, [feat({ kind: 'circularPattern', count: 6, angleDeg: 360, centreX: 0, centreY: 0 })]);
    expect(measureVolume(circ)).toBeCloseTo(6 * Math.PI * 4 * 3, 5);
    circ.delete();
  });

  it('applies features in order and skips suppressed ones', () => {
    const f1 = feat({ kind: 'fillet', radiusMm: 2, edges: 'vertical' });
    const f2 = feat({ kind: 'linearPattern', count: 2, spacingMm: 30, axis: 'x' });
    const a = applyFeatures(box(), [f1, f2]);
    expect(measureVolume(a)).toBeCloseTo(2 * (8000 - 4 * (4 - Math.PI) * 20), 5);
    a.delete();
    const b = applyFeatures(box(), [{ ...f1, suppressed: true }, f2]);
    expect(measureVolume(b)).toBeCloseTo(16000, 6);
    b.delete();
  });

  it('reports a fillet that does not fit, naming the feature', () => {
    expect(() => applyFeatures(box(4, 4, 4), [feat({ kind: 'fillet', radiusMm: 5, edges: 'all' })])).toThrow(/Feature 1: Fillet of 5 mm does not fit/);
  });
});

describe('evaluator: sketches, features and measurement', () => {
  it('evaluates a sketch object with features; suppressing a feature restores the volume', async () => {
    const { Evaluator } = await import('../src/occt/evaluator');
    const { commands, createProject, defaultFeature, DocumentStore, workplaneTransform } = await import('@charm-studio/document');
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const id = commands.addSketchNode(s, { sketch: rectSketch(0, 0, 30, 20), operation: { kind: 'extrude', depthMm: 10, draftDeg: 0, symmetric: false }, transform: workplaneTransform(null) });
    let gen = 1;
    const run = async () => (await ev.evaluate({ generation: gen++, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] })).results.find((r) => r.id === id)!;
    const r0 = await run();
    expect(r0.error).toBeUndefined();
    expect(r0.volume).toBeCloseTo(6000, 6);
    const f = commands.addFeature(s, id, { ...defaultFeature('fillet'), radiusMm: 3, edges: 'vertical' } as never);
    const r1 = await run();
    expect(r1.geomKey).not.toBe(r0.geomKey);
    expect(r1.volume).toBeCloseTo(6000 - 4 * (9 - (Math.PI * 9) / 4) * 10, 6);
    commands.updateFeature(s, id, f, { suppressed: true });
    const r2 = await run();
    expect(r2.geomKey).toBe(r0.geomKey);
    expect(r2.volume).toBeCloseTo(6000, 6);
    commands.updateFeature(s, id, f, { suppressed: false, radiusMm: 50 } as never);
    const r3 = await run();
    expect(r3.error).toMatch(/Feature 1: Fillet of 50 mm does not fit/);
    // Measurement: properties of a placed object and the gap to a second one.
    commands.updateFeature(s, id, f, { suppressed: true });
    const b = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [50, 10, 0] });
    const pr = await ev.properties({ nodes: s.project.nodes, rootIds: s.project.rootIds, ids: [id, b] });
    expect(pr.objects[0]!.volume).toBeCloseTo(6000, 6);
    expect(pr.objects[0]!.area).toBeCloseTo(2 * (600 + 300 + 200), 6);
    const box0 = s.project.nodes[id]!.transform.position;
    expect(pr.objects[0]!.centreOfMass[0]).toBeCloseTo(box0[0] + 15, 6);
    // Box b spans x 45..55; the sketch solid spans x 0..30 (plus its placement).
    const bx = s.project.nodes[b]!.transform.position[0] - 5;
    expect(pr.distance!.mm).toBeCloseTo(bx - (box0[0] + 30), 6);
    ev.reset();
  });
});
