/** The solid plastic round threads on the finished shape (W-86): where the hole is after its part got another size, at each hole of a pattern, and under a lighter filling set by hand. */
import { beforeAll, describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, solidParts } from '@charm-studio/bambu3mf';
import { mat4 } from '@charm-studio/core';
import { chosen, commands, createProject, DocumentStore, firstChoice, makePrimitiveNode, packed, solidZones, transformToMatrix, type Feature, type HoleType, type MeshNode, type NodeId, type Transform } from '@charm-studio/document';
import { Evaluator } from '../packages/kernel/src/occt/evaluator';
import { setupOCCT } from '../packages/kernel/test/helpers';

beforeAll(setupOCCT);
type Vec = [number, number, number];
const stands = (position: Vec = [0, 0, 0], rotation: Vec = [0, 0, 0], mirror: Transform['mirror'] = [false, false, false]): Transform => ({ position, rotation, mirror });
/** A block 40 x 40 x 20 with a hole. */
function block(type: HoleType, size: string, { point = [0, 0, 20], normal = [0, 0, 1], transform = stands(), width = 40, depthMm }: { point?: Vec; normal?: Vec; transform?: Transform; width?: number; depthMm?: number } = {}) {
  const store = new DocumentStore(createProject()), id = commands.addPrimitive(store, 'box', { params: { width, depth: 40, height: 20 }, transform });
  commands.addFeature(store, id, { kind: 'hardware', ...chosen(firstChoice(type, size as never), {}), own: depthMm !== undefined, ...(depthMm !== undefined && { depthMm }), point, normal, turnDeg: 0 } as never);
  return { store, id };
}
/** The rings of a part as they go into its file: how far they reach up and down along an axis of the design. */
async function rings(store: DocumentStore, id: NodeId, along = 2) {
  const m = (await new Evaluator().exportMeshes({ nodes: store.project.nodes, rootIds: store.project.rootIds })).find((q) => q.id === id)!, solid = solidZones(store.project, id, () => m);
  return { m, solid, reach: solidParts(m, solid, { full: 15, walls: 2 }).map((r) => { const v = Array.from(r.mesh.positions).filter((_, i) => i % 3 === along); return [Math.min(...v), Math.max(...v)] as const; }) };
}

describe('the solid ring', () => {
  it.each([['insert', 'M3', 35], ['insert', 'M5', 30], ['tapped', 'M3', 35], ['threaded', 'M8', 35], ['threaded', 'M8', 21.5], ['insert', 'M3', 26.7], ['insert', 'M3', 12], ['threaded', 'M8', 12]] as const)('stays at the hole when the part gets another height: %s %s, 20 to %f mm', async (type, size, tall) => {
    const { store, id } = block(type, size);
    const [was] = (await rings(store, id)).reach;
    commands.setParams(store, id, { height: tall });
    const { reach } = await rings(store, id);
    expect(reach).toHaveLength(1);
    expect(reach[0]![1]).toBeCloseTo(tall, 1);
    // Down to just under the hole as before; round a thread that goes through, down to the plate.
    expect(reach[0]![0]).toBeCloseTo(type === 'threaded' ? 0 : was![0] + tall - 20, 1);
  }, 60_000);
  it.each([['insert', 'M3', 5], ['insert', 'M5', 4], ['tapped', 'M3', 3]] as const)('stays at the hole when the part gets thinner than it is deep: %s %s, 20 to %f mm', async (type, size, tall) => {
    const { store, id } = block(type, size);
    commands.setParams(store, id, { height: tall });
    const { reach } = await rings(store, id);
    expect(reach).toHaveLength(1);
    // From the face down through all of the part.
    expect(reach[0]![1]).toBeCloseTo(tall, 1);
    expect(reach[0]![0]).toBeLessThan(0.05);
  }, 60_000);
  it.each([['turned and moved', stands([30, -10, 5], [90, 0, 0]), 1, -30], ['mirrored', stands([0, 0, 0], [0, 0, 0], [true, false, false]), 2, 35]] as const)('stays there in a part that is %s', async (_, transform, along, mouth) => {
    const { store, id } = block('insert', 'M3', { transform: structuredClone(transform) as Transform });
    commands.setParams(store, id, { height: 35 });
    const { reach } = await rings(store, id, along);
    expect(reach).toHaveLength(1);
    // Turned a quarter about x, up is to the front.
    const face = along === 1 ? -10 - 35 : mouth;
    expect(Math.min(...reach[0]!.map((v) => Math.abs(v - face)))).toBeLessThan(0.05);
  }, 60_000);
  it('stays at a hole in a side when the part gets wider', async () => {
    const { store, id } = block('insert', 'M4', { point: [20, 0, 10], normal: [1, 0, 0] });
    commands.setParams(store, id, { width: 70 });
    const { reach } = await rings(store, id, 0);
    expect(reach.map(([, hi]) => Math.round(hi))).toEqual([35]);
  }, 60_000);
  it('stays at the hole under a part that is joined on top of it', async () => {
    const { store, id } = block('insert', 'M3'), lid = commands.addPrimitive(store, 'box', { params: { width: 40, depth: 40, height: 6 }, transform: stands([0, 0, 20]) }), group = commands.group(store, [id, lid]);
    const { reach } = await rings(store, group);
    expect(reach).toHaveLength(1);
    // From just under the hole to a little into what lies on it.
    expect(reach[0]![0]).toBeCloseTo(20 - 6.7 - 1.2, 1);
    expect(reach[0]![1]).toBeLessThan(23);
  }, 60_000);
  it.each([['in a row', { kind: 'linearPattern', count: 3, spacingMm: 14, axis: 'x' }, 14, [0, 0, 20], [[0, 0], [14, 0], [28, 0]]], ['round a middle', { kind: 'circularPattern', count: 4, angleDeg: 360, centreX: 0, centreY: -20 }, 14, [0, 15, 20], [[0, 15], [-35, -20], [0, -55], [35, -20]]]] as const)('is round each hole that a pattern repeats %s, also in a taller part', async (_, pattern, width, point, where) => {
    const { store, id } = block('insert', 'M3', { width, point: [...point] });
    commands.addFeature(store, id, pattern as unknown as Feature);
    commands.setParams(store, id, { height: 35 });
    const { solid, reach } = await rings(store, id);
    expect(reach.map(([, hi]) => Math.round(hi))).toEqual(where.map(() => 35));
    solid.forEach((z, i) => where[i]!.forEach((v, k) => expect(z.at[k]).toBeCloseTo(v, 6)));
  }, 60_000);
  it('is at the hole of a part that was made taller before it was joined with an opened model that stands turned', async () => {
    const { store, id } = block('insert', 'M3', { transform: stands([50, 0, 0]) });
    commands.setParams(store, id, { height: 35 });
    const { m } = await rings(store, id), turned = stands([10, 5, 0], [0, 0, 90]), back = mat4.invertRigid(transformToMatrix(turned)), at = Float32Array.from(m.positions);
    for (let i = 0; i < at.length; i += 3) at.set(mat4.transformPoint(back, [at[i]!, at[i + 1]!, at[i + 2]!]), i);
    // The model itself plays no part in where the hole is.
    const model = { ...makePrimitiveNode('box', 'Model', '#808080'), kind: 'mesh', transform: turned, positions: packed(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])), indices: packed(new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])) } as unknown as MeshNode;
    store.transact('Model', (d) => { d.nodes[model.id] = model; d.rootIds.push(model.id); });
    commands.joinModel(store, model.id, [id], { positions: packed(at), indices: packed(Uint32Array.from(m.indices)) });
    const [z, ...more] = solidZones(store.project, model.id);
    expect(more).toEqual([]);
    [50, 0, 35].forEach((v, k) => expect(z!.at[k]).toBeCloseTo(v, 3));
    [0, 0, 1].forEach((v, k) => expect(z!.n[k]).toBeCloseTo(v, 6));
  }, 60_000);
  it('has only the holes a pattern repeats: one put on after it stays one', async () => {
    const { store, id } = block('insert', 'M3', { width: 14 });
    commands.addFeature(store, id, { kind: 'linearPattern', count: 2, spacingMm: 14, axis: 'x' } as never);
    commands.addFeature(store, id, { kind: 'hardware', ...chosen(firstChoice('insert', 'M3'), {}), own: false, point: [14, 14, 20], normal: [0, 0, 1], turnDeg: 0 } as never);
    expect((await rings(store, id)).reach).toHaveLength(3);
  }, 60_000);
  it('is in a full part when a lighter place by hand lies over the hole, after that place, and not when nothing is lighter', async () => {
    const { store, id } = block('insert', 'M4'), { m, solid } = await rings(store, id), PLA = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
    const made = (own: Record<string, string>) => { const r = buildFigureProject({ title: 't', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(PLA, PLA.colours[0]!)], parts: [{ name: 'A', filament: 1, positions: Float64Array.from(m.positions), indices: m.indices, solid, own }] }); return r.ok ? r.summary.solid ?? 0 : r.issues; };
    expect(made({ sparse_infill_density: '100%', fill_range: '2-20:20%' })).toBe(1);
    expect(made({ sparse_infill_density: '100%' })).toBe(0);
    expect(made({ sparse_infill_density: '100%', fill_range: '2-20:100%' })).toBe(0);
  }, 60_000);
});
