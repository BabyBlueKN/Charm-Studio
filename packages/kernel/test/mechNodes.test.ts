/** Mechanical parts in a design (W-86): built, turned, bored, saved as a file; and their size known without asking the thread. */
import { beforeAll, describe, expect, it } from 'vitest';
import { boltOf, chosen, commands, createProject, DocumentStore, firstChoice, gearOf, nutOf, type MechanicalPart, type NodeId, type Transform } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);
const at = (rotation: [number, number, number] = [0, 0, 0], position: [number, number, number] = [0, 0, 0]): Transform => ({ position, rotation, mirror: [false, false, false] });
const design = (part: MechanicalPart, t = at()): { store: DocumentStore; id: NodeId } => { const store = new DocumentStore(createProject()); return { store, id: commands.addMechanical(store, { part, transform: t }) }; };
let generation = 0;
const evaluate = async (ev: Evaluator, s: DocumentStore) => ev.evaluate({ generation: ++generation, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] } as unknown as Parameters<Evaluator['evaluate']>[0]);
const box = (p: Float32Array): number[] => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; p.forEach((v, i) => { b[i % 3] = Math.min(b[i % 3]!, v); b[3 + (i % 3)] = Math.max(b[3 + (i % 3)]!, v); }); return b; };

describe('mechanical parts in a design', () => {
  it('a bolt turned any way says its true size, and the file has the same one', async () => {
    const { store } = design(boltOf('M8', 'hex', { lengthMm: 10, lying: false }), at([35, 20, 10], [5, -3, 12])), ev = new Evaluator(), r = (await evaluate(ev, store)).results[0]!;
    expect(r.error).toBeUndefined();
    // Lines along every turn would paint the thread black: only the flat faces have theirs.
    expect(r.mesh!.edges.length / 6).toBeLessThan(400);
    const [file] = await ev.exportMeshes({ nodes: store.project.nodes, rootIds: store.project.rootIds } as never), is = box(file!.positions), says = [...r.bounds!.min, ...r.bounds!.max];
    is.forEach((v, k) => { expect(v * (k < 3 ? -1 : 1), `${k}`).toBeLessThan(says[k]! * (k < 3 ? -1 : 1) + 2e-3); expect(Math.abs(v - says[k]!), `${k}`).toBeLessThan(0.03); });
  }, 60_000);
  it('a part with a threaded hole through it reaches no further than before, and can be saved', async () => {
    const store = new DocumentStore(createProject()), id = commands.addPrimitive(store, 'box', { params: { width: 20, depth: 20, height: 8 }, transform: at() }), ev = new Evaluator();
    commands.addFeature(store, id, { kind: 'hardware', ...chosen(firstChoice('threaded'), {}), own: false, point: [0, 0, 8], normal: [0, 0, 1], turnDeg: 0 });
    const r = (await evaluate(ev, store)).results[0]!;
    expect(r.error).toBeUndefined();
    [...r.bounds!.min, ...r.bounds!.max].forEach((v, k) => expect(v, `${k}`).toBeCloseTo([-10, -10, 0, 10, 10, 8][k]!, 5));
    const [file] = await ev.exportMeshes({ nodes: store.project.nodes, rootIds: store.project.rootIds } as never);
    box(file!.positions).forEach((v, k) => expect(v).toBeCloseTo([-10, -10, 0, 10, 10, 8][k]!, 4));
  }, 60_000);
  it('a hole goes into a mechanical part too, and other numbers make another part', async () => {
    const { store, id } = design(nutOf('M8', 'hex')), ev = new Evaluator(), first = (await evaluate(ev, store)).results[0]!;
    commands.updateMechanical(store, id, nutOf('M10', 'square'));
    const next = (await evaluate(ev, store)).results[0]!;
    expect(next.geomKey).not.toBe(first.geomKey);
    expect(next.bounds!.max[0] - next.bounds!.min[0]).toBeCloseTo(16, 5);
    commands.addFeature(store, id, { kind: 'hardware', ...chosen(firstChoice('through', 'M2'), {}), own: false, point: [7, 7, 5], normal: [0, 0, 1], turnDeg: 0 });
    const bored = (await evaluate(ev, store)).results[0]!;
    expect(bored.error).toBeUndefined();
    expect(bored.volume!).toBeLessThan(next.volume! - 10);
  }, 60_000);
  it('a gear says its true size when it is turned, and its lines do not cross its teeth', async () => {
    const { store } = design(gearOf('wheel', { slant: 'slanted' }), at([90, 0, 10], [1, 2, 30])), ev = new Evaluator(), r = (await evaluate(ev, store)).results[0]!;
    expect(r.error).toBeUndefined();
    const is = box(r.mesh!.positions), z = r.mesh!.edges;
    expect(is[5]! - is[2]!).toBeCloseTo(8, 5);
    expect(r.bounds!.max[2] - r.bounds!.min[2]).toBeCloseTo(40 / Math.cos(Math.PI / 9) + 4, 1);
    // Every line lies in one of the two ends.
    for (let i = 2; i < z.length; i += 3) expect(Math.min(Math.abs(z[i]!), Math.abs(z[i]! - 8))).toBeLessThan(1e-4);
  }, 60_000);
});
