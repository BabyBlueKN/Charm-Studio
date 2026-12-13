import { beforeAll, describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type BoundsProvider } from '@charm-studio/document';
import type { Aabb } from '@charm-studio/core';
import { Evaluator } from '../src/occt/evaluator';
import type { EvalResponse } from '../src/types';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

let gen = 0;
async function evaluate(ev: Evaluator, store: DocumentStore, known: string[] = []): Promise<EvalResponse> {
  const p = store.project;
  return ev.evaluate({ generation: ++gen, nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: known });
}

function boundsProvider(res: EvalResponse): BoundsProvider {
  const m = new Map(res.results.map((r) => [r.id, r.bounds] as const));
  return (id) => m.get(id) ?? undefined;
}

const expectBounds = (b: Aabb | null, min: number[], max: number[], digits = 6) => {
  expect(b).not.toBeNull();
  for (let a = 0; a < 3; a++) {
    expect(b!.min[a]).toBeCloseTo(min[a]!, digits);
    expect(b!.max[a]).toBeCloseTo(max[a]!, digits);
  }
};

describe('Evaluator', () => {
  it('box minus through-cylinder hole has the analytic volume', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20, height: 10 } });
    const cyl = commands.addPrimitive(s, 'cylinder', { params: { width: 8, depth: 8, height: 14 }, offset: [5, 0, -2] });
    commands.setRole(s, [cyl], 'hole');
    const r0 = await evaluate(ev, s);
    const g = commands.group(s, [box, cyl], boundsProvider(r0));
    const r = await evaluate(ev, s);
    const gr = r.results.find((x) => x.id === g)!;
    expect(gr.error).toBeUndefined();
    expect(gr.volume!).toBeCloseTo(30 * 20 * 10 - Math.PI * 16 * 10, 6);
    expectBounds(gr.bounds, [-15, -10, 0], [15, 10, 10]);
    expect(gr.mesh?.indices.length).toBeGreaterThan(0);
  });

  it('union and intersect of overlapping boxes', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 20 } });
    const b = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 20 }, offset: [10, 0, 0] });
    const g = commands.group(s, [a, b], boundsProvider(await evaluate(ev, s)));
    let r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === g)!.volume!).toBeCloseTo(30 * 20 * 20, 6);
    commands.setGroupOp(s, g, 'intersect');
    r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === g)!.volume!).toBeCloseTo(10 * 20 * 20, 6);
  });

  it('box intersect sphere matches analytic spherical cap volume', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    // Sphere r=10 centred at z=10; box covers z in [0, 5] (a cap of height 5).
    const sp = commands.addPrimitive(s, 'sphere');
    const bx = commands.addPrimitive(s, 'box', { params: { width: 40, depth: 40, height: 5 } });
    const g = commands.group(s, [sp, bx], undefined, 'intersect');
    const r = await evaluate(ev, s);
    const h = 5, R = 10;
    expect(r.results.find((x) => x.id === g)!.volume!).toBeCloseTo((Math.PI * h * h * (3 * R - h)) / 3, 5);
  });

  it('rotation and mirror give exact world bounds', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const w = commands.addPrimitive(s, 'box', { params: { width: 40, depth: 10, height: 6 } });
    commands.setTransform(s, w, { rotation: [0, 0, 90], position: [3, 4, 0] });
    let r = await evaluate(ev, s);
    expectBounds(r.results[0]!.bounds, [3 - 5, 4 - 20, 0], [3 + 5, 4 + 20, 6]);
    commands.setTransform(s, w, { rotation: [90, 0, 0], position: [0, 0, 0] });
    r = await evaluate(ev, s);
    // Rotating +90° about X maps local +Z to -Y.
    expectBounds(r.results[0]!.bounds, [-20, -6, -5], [20, 0, 5]);
    // A 45° rotation of a cylinder about Z must not change its exact XY extent.
    const c = commands.addPrimitive(s, 'cylinder', { params: { width: 10, depth: 10, height: 4 } });
    commands.setTransform(s, c, { rotation: [0, 0, 45] });
    r = await evaluate(ev, s);
    expectBounds(r.results.find((x) => x.id === c)!.bounds, [-5, -5, 0], [5, 5, 4], 5);
  });

  it('transform-only edits reuse cached geometry', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'torus');
    const r1 = await evaluate(ev, s);
    expect(r1.timings.built).toBe(1);
    commands.setTransform(s, id, { position: [10, 0, 0], rotation: [30, 0, 0] });
    const r2 = await evaluate(ev, s, [r1.results[0]!.meshKey!]);
    expect(r2.timings.built).toBe(0);
    expect(r2.results[0]!.mesh).toBeUndefined();
    expect(r2.results[0]!.meshKey).toBe(r1.results[0]!.meshKey);
  });

  it('reports invalid groups without throwing', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const h = commands.addPrimitive(s, 'box');
    commands.setRole(s, [h], 'hole');
    const g = commands.group(s, [h]);
    const r = await evaluate(ev, s);
    expect(r.results.find((x) => x.id === g)!.error).toMatch(/no solid/);
  });

  it('cancels superseded evaluations', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    for (let i = 0; i < 5; i++) commands.addPrimitive(s, 'sphere', { offset: [i * 25, 0, 0] });
    const p = s.project;
    const first = ev.evaluate({ generation: 1000, nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
    const second = ev.evaluate({ generation: 1001, nodes: p.nodes, rootIds: p.rootIds, quality: 'quality', knownMeshKeys: [] });
    const [a, b] = await Promise.all([first, second]);
    expect(a.cancelled).toBe(true);
    expect(b.cancelled).toBeUndefined();
    expect(b.results.length).toBe(5);
  });

  it('exports world-space meshes and STEP', async () => {
    const ev = new Evaluator();
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [100, 0, 0] });
    const hole = commands.addPrimitive(s, 'box');
    commands.setRole(s, [hole], 'hole');
    const meshes = await ev.exportMeshes({ nodes: s.project.nodes, rootIds: s.project.rootIds });
    expect(meshes.length).toBe(1); // top-level holes are not exported
    const xs = [...meshes[0]!.positions].filter((_, i) => i % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(95, 5);
    expect(Math.max(...xs)).toBeCloseTo(105, 5);
    const step = await ev.exportStep({ nodes: s.project.nodes, rootIds: s.project.rootIds, only: [id] });
    const text = new TextDecoder().decode(step);
    expect(text.startsWith('ISO-10303-21')).toBe(true);
    expect(text).toContain('Box');
  });
});
