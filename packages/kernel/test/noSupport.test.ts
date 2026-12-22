/**
 * No-support fixes (W-62c), checked on the exact solids: after the overhang chamfer or the teardrop,
 * no face points down more steeply than 45° from vertical except the ones that are meant to.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { getOC, measureArea, measureVolume, type Shape3D } from 'replicad';
import { commands, createProject, defaultFeature, DocumentStore, localUp, matrixToTransform, primitiveDefs, worldMatrix, type Feature, type NodeId, type PrimitiveNode } from '@charm-studio/document';
import { applyFeatures, lowestAlong, overhangEdges } from '../src/occt/advanced';
import { applyTransform, Evaluator } from '../src/occt/evaluator';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Steeper than 45° from vertical, pointing down. */
const STEEP = Math.SQRT1_2 + 1e-6;
const box = (w: number, d: number, h: number) => buildPrimitive('box', { width: w, depth: d, height: h });
const chamfer = (distanceMm: number): Feature => ({ id: 'f', suppressed: false, kind: 'chamfer', distanceMm, edges: 'overhang' });

function valid(s: Shape3D): boolean {
  const c = new (getOC().BRepCheck_Analyzer)(s.wrapped as never, true, false, false);
  const ok = c.IsValid();
  c.delete();
  return ok;
}

/** Each face: area, how far its normal points down (the lowest of 25 samples, along `up`) and its lowest and highest sample. */
function faces(s: Shape3D, up: V3 = [0, 0, 1]) {
  return s.faces.map((f) => {
    const downs: number[] = [], heights: number[] = [];
    for (const u of [0, 0.25, 0.5, 0.75, 1]) for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      const q = f.pointOnSurface(u, v), p = q.toTuple() as V3;
      q.delete();
      const n = f.normalAt(p), nv = n.toTuple() as V3;
      n.delete();
      downs.push(dot(nv, up) / Math.hypot(...nv));
      heights.push(dot(p, up));
    }
    const out = { area: measureArea(f), down: Math.min(...downs), low: Math.min(...heights), high: Math.max(...heights), planar: f.geomType === 'PLANE' };
    f.delete();
    return out;
  });
}
/** The faces steeper than 45° that point down, other than the plate (the lowest level). */
function overhangs(s: Shape3D, up: V3 = [0, 0, 1]) {
  const all = faces(s, up);
  const plate = Math.min(...all.filter((f) => f.planar && f.down < -1 + 1e-9).map((f) => f.low));
  return { plate: all.filter((f) => f.down < -STEEP && f.high - plate < 1e-6), rest: all.filter((f) => f.down < -STEEP && f.high - plate >= 1e-6) };
}
const freeAll = (xs: Array<{ delete(): void }>) => xs.forEach((x) => x.delete());
/** A T: a 10 × 10 × 20 stem under a 30 × 10 × 5 bar, so each arm sticks out 10 mm. */
function tShape(): Shape3D {
  const stem = box(10, 10, 20), bar = box(30, 10, 5).translate([0, 0, 20]) as Shape3D;
  const t = stem.fuse(bar) as Shape3D;
  freeAll([stem, bar]);
  return t;
}

describe('overhang chamfer', () => {
  it('leaves a box resting on the plate as it is: nothing sticks out, so nothing changes', () => {
    const b = box(20, 14, 9);
    expect(overhangEdges(b)).toHaveLength(0);
    const out = applyFeatures(b, [chamfer(1.5)]);
    expect(measureVolume(out)).toBeCloseTo(20 * 14 * 9, 9);
    expect(faces(out)).toHaveLength(6);
    out.delete();
  });

  it('a T of two boxes: a 45° gusset under each arm and a 45° cut on its outer edge; volume added and taken away exactly', () => {
    const t = tShape();
    const before = overhangs(t);
    expect(before.rest.map((f) => f.area)).toEqual([100, 100].map((a) => expect.closeTo(a, 6)));
    // Under each arm: the inside corner with the stem and the outer edge. The side edges meet the
    // inside corner at a corner, where OCCT cannot chamfer both, so they are left as they are.
    const found = overhangEdges(t);
    expect(found.filter((f) => f.concave)).toHaveLength(2);
    expect(found.filter((f) => !f.concave)).toHaveLength(2);
    for (const f of found) {
      const a = f.edge.startPoint, z = f.edge.endPoint, [p, q] = [a.toTuple(), z.toTuple()];
      freeAll([a, z]);
      // All run along Y at the arms' level: the inside corners at x = ±5, the outer edges at x = ±15.
      expect([Math.abs(p[1] - q[1]), p[2], q[2], Math.abs(p[0])]).toEqual([10, 20, 20, f.concave ? 5 : 15].map((v) => expect.closeTo(v, 9)));
      f.edge.delete();
    }
    const d = 2;
    const out = applyFeatures(t, [chamfer(d)]);
    expect(valid(out)).toBe(true);
    // Each gusset adds d²/2 × 10 and each outer cut takes the same away.
    expect(measureVolume(out)).toBeCloseTo(10 * 10 * 20 + 30 * 10 * 5, 6);
    const after = overhangs(out);
    // The plate keeps the stem's foot; under each arm a (10 - 2d) × 10 flat stays between the two slopes, at the arm's level.
    expect(after.plate.map((f) => f.area)).toEqual([expect.closeTo(100, 6)]);
    expect(after.rest.map((f) => f.area)).toEqual([60, 60].map((a) => expect.closeTo(a, 6)));
    for (const f of after.rest) expect([f.low, f.high]).toEqual([expect.closeTo(20, 6), expect.closeTo(20, 6)]);
    // Every new face is 45° or flatter: steeper ones are only the level undersides counted above.
    expect(faces(out).filter((f) => f.down < -STEEP && f.down > -1 + 1e-6)).toEqual([]);
    const bb = out.boundingBox, [min, max] = bb.bounds;
    bb.delete();
    expect([min[0], max[0], min[2], max[2]]).toEqual([-15, 15, 0, 25].map((v) => expect.closeTo(v, 6)));
    // Smaller and larger chamfers stay exact: gusset in, cut out.
    for (const k of [0.5, 4]) {
      const again = tShape();
      const o2 = applyFeatures(again, [chamfer(k)]);
      expect(valid(o2), String(k)).toBe(true);
      expect(measureVolume(o2)).toBeCloseTo(3500, 6);
      expect(overhangs(o2).rest.map((f) => f.area)).toEqual([(10 - 2 * k) * 10, (10 - 2 * k) * 10].map((a) => expect.closeTo(a, 6)));
      o2.delete();
    }
    out.delete();
  });

  it('adds material in inside corners: the ceiling of a closed hollow gets four 45° gussets', () => {
    const outer = box(30, 30, 30);
    const inner = box(10, 10, 10).translate([0, 0, 10]) as Shape3D;
    const hollow = outer.cut(inner) as Shape3D;
    freeAll([outer, inner]);
    const found = overhangEdges(hollow);
    // The ceiling's four edges, all inside corners.
    expect(found.map((f) => f.concave)).toEqual([true, true, true, true]);
    freeAll(found.map((f) => f.edge));
    const d = 1.5;
    const out = applyFeatures(hollow, [chamfer(d)]);
    expect(valid(out)).toBe(true);
    // The hollow is a 10 mm box whose top edges are filled: four d²/2 prisms, less d³/3 at each mitred corner.
    const gussets = 4 * (d * d / 2) * 10 - 4 * (d ** 3 / 3);
    expect(measureVolume(out)).toBeCloseTo(27000 - 1000 + gussets, 4);
    expect(measureVolume(out)).toBeGreaterThan(26000);
    const after = overhangs(out);
    expect(after.rest.map((f) => f.area)).toEqual([expect.closeTo((10 - 2 * d) ** 2, 6)]);
    out.delete();
  });

  it('follows the way the part is turned: a box tilted 30° on one edge loses its three steep lower edges', () => {
    for (const [turn, side] of [[30, -1], [-30, 1]] as const) {
      const s = new DocumentStore(createProject());
      const id = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20, height: 10 } });
      commands.setTransform(s, id, { rotation: [0, turn, 0] });
      const up = localUp(s.project.nodes, id);
      const b = box(30, 20, 10);
      const found = overhangEdges(b, up), edges = found.map((f) => f.edge);
      // The edge across the low side rests on the plate; the one across the high side and both long ones are chamfered.
      expect(found.map((f) => f.concave)).toEqual([false, false, false]);
      const across = edges.filter((e) => {
        const a = e.startPoint, z = e.endPoint, [p, q] = [a.toTuple(), z.toTuple()];
        freeAll([a, z]);
        return Math.abs(p[1] - q[1]) > 1;
      });
      expect(across).toHaveLength(1);
      const mid = across[0]!.startPoint, m = mid.toTuple();
      mid.delete();
      expect([m[0], m[2]]).toEqual([expect.closeTo(15 * side, 9), expect.closeTo(0, 9)]);
      freeAll(edges);
      const d = 1.25;
      const out = applyFeatures(b, [chamfer(d)], up);
      expect(valid(out)).toBe(true);
      // Cut away: three d²/2 prisms (20, 30 and 30 mm long), less d³/3 at the two mitred corners.
      expect(measureVolume(out)).toBeCloseTo(6000 - (d * d / 2) * (20 + 30 + 30) + 2 * (d ** 3 / 3), 6);
      // The tilted bottom is still steep (it is the part's underside): (30 - d) × (20 - 2d) of it is left.
      const steep = faces(out, up).filter((f) => f.down < -STEEP);
      expect(steep.map((f) => f.area)).toEqual([expect.closeTo((30 - d) * (20 - 2 * d), 6)]);
      out.delete();
    }
  });

  it('refuses a chamfer too big for the edges, naming the feature, and a fillet on overhang edges', () => {
    const hollow = () => {
      const outer = box(30, 30, 30), inner = box(10, 10, 10).translate([0, 0, 10]) as Shape3D;
      const h = outer.cut(inner) as Shape3D;
      freeAll([outer, inner]);
      return h;
    };
    expect(() => applyFeatures(hollow(), [chamfer(11)])).toThrow(/Feature 1: Chamfer of 11 mm does not fit the edges under the parts that stick out/);
    expect(() => applyFeatures(hollow(), [{ id: 'f', suppressed: false, kind: 'fillet', radiusMm: 1, edges: 'overhang' }])).toThrow(/Feature 1: Rounded edges/);
  });

  it('in the evaluator: turning the part changes the result, moving it does not', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20, height: 10 } });
    let gen = 0;
    const run = async () => (await ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] })).results.find((r) => r.id === id)!;
    commands.addFeature(s, id, { ...defaultFeature('chamfer'), distanceMm: 1.25, edges: 'overhang' } as never);
    const flat = await run();
    expect(flat.error).toBeUndefined();
    expect(flat.volume).toBeCloseTo(6000, 6);
    commands.setTransform(s, id, { rotation: [0, 30, 0] });
    const tilted = await run();
    expect(tilted.geomKey).not.toBe(flat.geomKey);
    const d = 1.25;
    expect(tilted.volume).toBeCloseTo(6000 - (d * d / 2) * 80 + 2 * (d ** 3 / 3), 6);
    commands.setTransform(s, id, { position: [40, -12, 3] });
    expect((await run()).geomKey).toBe(tilted.geomKey);
    // Mirrored the other way round: the same amount, on the other side.
    commands.setTransform(s, id, { mirror: [true, false, false] });
    const mirrored = await run();
    expect(mirrored.geomKey).not.toBe(tilted.geomKey);
    expect(mirrored.volume).toBeCloseTo(tilted.volume!, 6);
    ev.reset();
  });
});

describe('teardrop hole', () => {
  /** A part with a round hole lying flat through it; the hole made a teardrop when asked. */
  function part(teardrop: boolean) {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20, height: 20 } });
    const h = commands.addPrimitive(s, 'cylinder', { params: { width: 8, depth: 8, height: 40 } });
    commands.setTransform(s, h, { rotation: [0, 90, 0], position: [-20, 0, 10] });
    commands.setRole(s, [h], 'hole');
    if (teardrop) commands.teardropHole(s, h);
    const placed = (id: NodeId) => {
      const n = s.project.nodes[id] as PrimitiveNode;
      return applyTransform(buildPrimitive(n.primitive, n.params), matrixToTransform(worldMatrix(s.project, id)));
    };
    return { s, b, h, placed };
  }

  it('a round hole lying flat has a crown that needs support; its teardrop has none, and keeps every point of the circle', () => {
    const round = part(false);
    const box0 = round.placed(round.b), cyl = round.placed(round.h);
    const before = box0.cut(cyl) as Shape3D;
    // The crown of the round hole points straight down.
    expect(overhangs(before).rest.length).toBeGreaterThan(0);
    expect(Math.min(...overhangs(before).rest.map((f) => f.down))).toBeCloseTo(-1, 6);
    const tear = part(true);
    const box1 = tear.placed(tear.b), drop = tear.placed(tear.h);
    const after = box1.cut(drop) as Shape3D;
    expect(valid(after)).toBe(true);
    expect(overhangs(after).rest).toEqual([]);
    // The point's sides are exactly 45°.
    expect(Math.min(...faces(after).filter((f) => f.down > -1 + 1e-6).map((f) => f.down))).toBeCloseTo(-Math.SQRT1_2, 9);
    // Same diameter, length, axis and middle: the round hole is all inside the teardrop, which adds only the point.
    const lost = cyl.cut(drop) as Shape3D;
    expect(measureVolume(lost)).toBeLessThan(1e-6);
    const r = 4, extra = (primitiveDefs.teardrop.volume({ diameter: 8, length: 40, tipAngle: 45 }) - Math.PI * r * r * 40) * (30 / 40);
    expect(measureVolume(before) - measureVolume(after)).toBeCloseTo(extra, 6);
    freeAll([box0, cyl, before, box1, drop, after, lost]);
  });

  it('in the evaluator: the part joined with its hole loses exactly the point above the circle', async () => {
    const ev = new Evaluator();
    const { s, b, h } = part(false);
    const g = commands.group(s, [b, h]);
    let gen = 0;
    const run = async () => (await ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'performance', knownMeshKeys: [] })).results.find((r) => r.id === g)!;
    const round = await run();
    expect(round.volume).toBeCloseTo(12000 - Math.PI * 16 * 30, 5);
    commands.teardropHole(s, h);
    const tear = await run();
    expect(tear.error).toBeUndefined();
    expect(tear.volume).toBeCloseTo(12000 - 16 * (0.75 * Math.PI + 1) * 30, 5);
    for (const k of [0, 1, 2] as const) {
      expect(tear.bounds!.min[k]).toBeCloseTo(round.bounds!.min[k], 6);
      expect(tear.bounds!.max[k]).toBeCloseTo(round.bounds!.max[k], 6);
    }
    s.undo();
    expect((await run()).volume).toBeCloseTo(round.volume!, 6);
    ev.reset();
  });
});

describe('overhang chamfer on parts with very many edges', () => {
  it('finds the lowest point of more than 100k edges without overflowing the stack', () => {
    const edges = 120_000;
    const samples: V3[][] = [];
    for (let i = 0; i < edges; i++) samples.push(Array.from({ length: 5 }, (_, k): V3 => [i, k, 3 + ((i * 7 + k) % 11)]));
    samples[77_777]![2] = [0, 0, -4.5];
    // Spreading all 600k points into Math.min is what threw RangeError before.
    expect(() => Math.min(...samples.flatMap((s) => s.map((q) => q[2])))).toThrow(RangeError);
    expect(lowestAlong(samples, [0, 0, 1])).toBe(-4.5);
    expect(lowestAlong(samples, [0, 0, -1])).toBe(-13);
    expect(lowestAlong([], [0, 0, 1])).toBe(Infinity);
  });
});
