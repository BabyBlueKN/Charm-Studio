/** Kernel regression tests for the Phase 1 independent reviews (Codex, 2026-12-09, rounds 1 and 2). */
import { beforeAll, describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type BoundsProvider } from '@charm-studio/document';
import { readBinaryStl } from '@charm-studio/io';
import { Evaluator } from '../src/occt/evaluator';
import type { EvalResponse } from '../src/types';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

let gen = 1000;
const evaluate = (ev: Evaluator, s: DocumentStore): Promise<EvalResponse> =>
  ev.evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
const provider = (r: EvalResponse): BoundsProvider => {
  const m = new Map(r.results.map((x) => [x.id, x.bounds] as const));
  return (id) => m.get(id) ?? undefined;
};
const req = (s: DocumentStore) => ({ nodes: s.project.nodes, rootIds: s.project.rootIds });

describe('exports reject empty or imprecise geometry (major)', () => {
  it('an intersection of disjoint boxes cannot be exported as an empty STL or STEP', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 } });
    const b = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [40, 0, 0] });
    const g = commands.group(s, [a, b], provider(await evaluate(ev, s)), 'intersect');
    const r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === g)!.error).toMatch(/empty|zero volume|no solid/i);
    await expect(ev.exportMeshes(req(s))).rejects.toThrow(/Cannot export "Group/);
    await expect(ev.exportStl(req(s))).rejects.toThrow(/Cannot export/);
    await expect(ev.exportStep(req(s))).rejects.toThrow(/Cannot export/);
  });

  it('refuses a mesh export far from the origin instead of losing float32 precision', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    commands.addPrimitive(s, 'box', { params: { width: 1.02, depth: 3, height: 2 }, offset: [1_000_000, 0, 0] });
    await expect(ev.exportMeshes(req(s))).rejects.toThrow(/from the origin/);
  });

  it('a 1.02 mm wide box near the origin keeps its width in the STL within ±0.01 mm', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    commands.addPrimitive(s, 'box', { params: { width: 1.02, depth: 3, height: 2 }, offset: [60_000, -250, 0] });
    const { bytes, triangles } = await ev.exportStl(req(s));
    const stl = readBinaryStl(bytes);
    expect(stl.count).toBe(triangles);
    let minX = Infinity, maxX = -Infinity;
    for (let i = 0; i < stl.triangles.length; i += 3) {
      minX = Math.min(minX, stl.triangles[i]!);
      maxX = Math.max(maxX, stl.triangles[i]!);
    }
    expect(Math.abs(maxX - minX - 1.02)).toBeLessThan(0.01);
  });
});

describe('exact face resolution for workplanes and placement (major: display triangles were used)', () => {
  it('snaps a hit on a coarse cylinder facet to the exact cylindrical surface', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const c = commands.addPrimitive(s, 'cylinder', { params: { width: 30, depth: 30, height: 12 }, offset: [7, -3, 0] });
    commands.setTransform(s, c, { rotation: [0, 0, 20] });
    await evaluate(ev, s);
    // A point 0.08 mm inside the true surface, as a coarse display facet would report.
    const ang = 0.7;
    const r = 15 - 0.08;
    const hit = await ev.resolveFace({ ...req(s), id: c, point: [7 + r * Math.cos(ang), -3 + r * Math.sin(ang), 6], normal: [Math.cos(ang), Math.sin(ang), 0] });
    expect(hit).not.toBeNull();
    const d = Math.hypot(hit!.point[0] - 7, hit!.point[1] + 3);
    expect(d).toBeCloseTo(15, 6);
    expect(hit!.normal[0]).toBeCloseTo(Math.cos(ang), 6);
    expect(hit!.normal[1]).toBeCloseTo(Math.sin(ang), 6);
    expect(hit!.point[2]).toBeCloseTo(6, 6);
  });

  it('returns the exact top face of a mirrored, rotated box', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 10, height: 7.5 } });
    commands.setTransform(s, b, { rotation: [0, 0, 33], mirror: [false, true, false], position: [4, 4, 2] });
    await evaluate(ev, s);
    const hit = await ev.resolveFace({ ...req(s), id: b, point: [4.3, 4.1, 9.5 - 0.01], normal: [0, 0, 1] });
    expect(hit).not.toBeNull();
    expect(hit!.point[2]).toBeCloseTo(9.5, 9);
    expect(hit!.normal).toEqual([0, 0, 1]);
  });

  it('rejects a point over a tube bore: it is on the top plane but outside the trimmed top face (round 2)', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const t = commands.addPrimitive(s, 'tube', { params: { diameter: 30, wall: 2.4, height: 12 } });
    await evaluate(ev, s);
    // On the ring: accepted.
    const onRing = await ev.resolveFace({ ...req(s), id: t, point: [13.8, 0, 12.05], normal: [0, 0, 1] });
    expect(onRing?.point[2]).toBeCloseTo(12, 9);
    // Over the opening, just above the top plane: no exact face there.
    const overBore = await ev.resolveFace({ ...req(s), id: t, point: [5, 0, 12.05], normal: [0, 0, 1] });
    expect(overBore).toBeNull();
  });
});

describe('cancellation of superseded evaluations (major)', () => {
  it('stops an in-flight evaluation as soon as a newer generation is requested', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    for (let i = 0; i < 12; i++) commands.addPrimitive(s, 'torus', { params: { majorRadius: 10 + i * 0.37, minorRadius: 2.5 }, offset: [i * 30, 0, 0] });
    const g = ++gen;
    const running = ev.evaluate({ generation: g, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
    ev.supersede(g + 1);
    const res = await running;
    expect(res.cancelled).toBe(true);
  });

  it('stops inside a large group build, between booleans, and caches nothing for it (round 2)', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const ids = [];
    for (let i = 0; i < 8; i++) ids.push(commands.addPrimitive(s, 'cylinder', { params: { width: 6 + i * 0.13, depth: 6 + i * 0.13, height: 9 }, offset: [i * 4, 0, 0] }));
    const g0 = await evaluate(ev, s);
    const grp = commands.group(s, ids, provider(g0));
    const g = ++gen;
    let steps = 0;
    ev.onCheckpoint = () => {
      steps++;
      if (steps === 3) ev.supersede(g + 1); // after geometry work inside the group has started
    };
    const res = await ev.evaluate({ generation: g, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
    ev.onCheckpoint = undefined;
    expect(res.cancelled).toBe(true);
    expect(steps).toBe(3); // nothing ran after the checkpoint that saw the newer generation
    // The partly built group was not cached as a result or an error: a fresh run builds it fully.
    const again = await evaluate(ev, s);
    const gr = again.results.find((x) => x.id === grp)!;
    expect(gr.error).toBeUndefined();
    expect(gr.volume!).toBeGreaterThan(0);
    expect(again.timings.built).toBeGreaterThan(0);
  });

});

describe('local bounds are reported for placement (supports exact place-on-face)', () => {
  it('reports the shape bounds in the node frame, independent of its transform', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const p = commands.addPrimitive(s, 'polygon', { params: { sides: 5, diameter: 20, height: 6 } });
    commands.setTransform(s, p, { rotation: [30, 0, 0], position: [10, 0, 0] });
    const r = (await evaluate(ev, s)).results.find((x) => x.id === p)!;
    expect(r.localBounds!.min[2]).toBeCloseTo(0, 6);
    expect(r.localBounds!.max[2]).toBeCloseTo(6, 6);
    expect(r.localBounds!.max[0]).toBeCloseTo(10, 6);
  });

  it('measures the face for snapping: exact middle, axes and size, flat or round (W-17)', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 10, height: 7.5 } });
    commands.setTransform(s, b, { rotation: [0, 0, 33], position: [4, 4, 2] });
    const c = commands.addPrimitive(s, 'cylinder', { params: { width: 30, depth: 30, height: 12 }, offset: [57.3, -3.2, 0] });
    await evaluate(ev, s);
    const rad = (33 * Math.PI) / 180;
    const top = (await ev.resolveFace({ ...req(s), id: b, point: [4.3, 4.1, 9.5], normal: [0, 0, 1], describe: true }))!.face!;
    expect(top.planar).toBe(true);
    [4, 4, 9.5].forEach((v, a) => expect(top.origin[a]).toBeCloseTo(v, 6));
    expect(top.axes.x[0]).toBeCloseTo(Math.cos(rad), 9);
    expect(top.axes.x[1]).toBeCloseTo(Math.sin(rad), 9);
    expect(top.half[0]).toBeCloseTo(10, 6);
    expect(top.half[1]).toBeCloseTo(5, 6);
    // The side along the box's width: y is up, the middle is halfway up.
    const n: [number, number, number] = [Math.sin(rad), -Math.cos(rad), 0];
    const side = (await ev.resolveFace({ ...req(s), id: b, point: [4 + n[0] * 5, 4 + n[1] * 5, 4], normal: n, describe: true }))!.face!;
    [4 + n[0] * 5, 4 + n[1] * 5, 5.75].forEach((v, a) => expect(side.origin[a]).toBeCloseTo(v, 6));
    [0, 0, 1].forEach((v, a) => expect(side.axes.y[a]).toBeCloseTo(v, 9));
    expect(side.half[0]).toBeCloseTo(10, 6);
    expect(side.half[1]).toBeCloseTo(3.75, 6);
    // A round face: its exact middle, which the display polygon only comes near.
    const round = (await ev.resolveFace({ ...req(s), id: c, point: [60, 0, 12], normal: [0, 0, 1], describe: true }))!.face!;
    [57.3, -3.2, 12].forEach((v, a) => expect(round.origin[a]).toBeCloseTo(v, 6));
    expect(round.half[0]).toBeCloseTo(15, 6);
    const wall = (await ev.resolveFace({ ...req(s), id: c, point: [72.3, -3.2, 6], normal: [1, 0, 0], describe: true }))!.face!;
    expect(wall.planar).toBe(false);
    expect((await ev.resolveFace({ ...req(s), id: b, point: [4.3, 4.1, 9.5], normal: [0, 0, 1] }))!.face).toBeUndefined();
  });
});
