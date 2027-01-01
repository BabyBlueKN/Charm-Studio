import { expect, it, vi } from 'vitest';
import { linear } from '../../../../packages/render/src/skinRoom';
import { BufferGeometry, BufferAttribute, TorusGeometry } from 'three';
import { writeGlb } from '@charm-studio/io';
import { hashString } from '@charm-studio/core';
import { createProject, triangles, type MeshNode } from '@charm-studio/document';
import { addMeshNodes } from './meshNodes';
import { paintAs } from './meshPaint';
import { importedDisplay } from '../../../../packages/kernel/src/occt/importedDisplay';
import { browserHere, openWindow } from './windows.testing';

function start(label: string) {
  const t = performance.now(), cpu = process.cpuUsage();
  return () => {
    const c = process.cpuUsage(cpu);
    console.log(label, (performance.now() - t).toFixed(2), (c.user + c.system) / 1000);
  };
}

it('welds repeated points but keeps every face when welding would collapse one', () => {
  const positions = Float32Array.of(0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0);
  const shapes = [Uint32Array.of(3, 1, 2), Uint32Array.of(0, 1, 3)].map((indices, i) => ({ positions, indices, name: 'Part ' + i }));
  const made = addMeshNodes(createProject(), shapes, shapes, 'Pair', 2, new Map());
  expect(made.map(m => m.node.name)).toEqual(['Part 0', 'Part 1']);
  expect(triangles(made[0]!.node)).toEqual({ positions: Float32Array.of(-2, -2, 0, 2, -2, 0, -2, 2, 0), indices: Uint32Array.of(0, 1, 2) });
  expect(triangles(made[1]!.node).indices).toEqual(shapes[1]!.indices);
});

it('keeps filament ties in slot order and splits shared display vertices by paint', async () => {
  const project = createProject();
  const shape = { name: 'Panel', positions: Float32Array.of(0, 0, 0, 2, 0, 0, 0, 2, 0, 2, 2, 0), indices: Uint32Array.of(0, 1, 2, 2, 1, 3) };
  const paint = await paintAs(project, [{ of: Uint8Array.of(15, 0) }], [shape], {
    hexes: [...Array<string>(15).fill('#ff0000'), '#0000ff'], slots: [],
  }, []);
  const { node } = addMeshNodes(project, [shape], [shape], 'Panel', 1, paint!)[0]!;
  expect(node.paint!.of).toBe('10');
  const palette = node.paint!.colours.map(c => c.hex);
  expect(palette).toEqual(['#ff0000', '#0000ff']);
  const { mesh } = importedDisplay(node, undefined, palette);
  expect([...mesh.indices]).toEqual([0, 2, 4, 3, 1, 5]);
  expect([...mesh.indices].map(v => [...mesh.colours!.subarray(v * 3, v * 3 + 3)])).toEqual([
    [0, 0, 255], [0, 0, 255], [0, 0, 255], [255, 0, 0], [255, 0, 0], [255, 0, 0],
  ]);
  expect(triangles(node).indices).toEqual(shape.indices);
});

// Run alone with EDIT_FAST=1 and --reporter=verbose. Worker calls use the window
// harness so process CPU includes the jobs. No GPU, browser startup or file load.
it.runIf(process.env['EDIT_FAST'])('brings 740000 colored triangles into Edit and back', async () => {
  const g = new TorusGeometry(25, 8, 500, 740);
  const indices = Uint32Array.from(g.index!.array), rgb = new Uint8Array(indices.length);
  for (let i = 0; i < rgb.length; i += 3) rgb[i + (i < rgb.length / 2 ? 0 : 2)] = 255;
  const file = new File([writeGlb([{ positions: Float32Array.from(g.attributes.position!.array), indices, rgb }]).slice()], 'Ring.glb');
  for (let i = 0; i < 3; i++) {
    browserHere();
    const w = await openWindow();
    w.bar.goToTab('splitter');
    await w.model.openModelFile(file);
    await w.model.quiet();
    await w.model.keptId();
    for (const [jobs, job] of [[w.inside.jobs.model, 'bodies'], [w.inside.jobs.shared, 'nodes']] as const) {
      const run = jobs[job]!;
      jobs[job] = async (...args) => {
        const done = start(job);
        const result = await run(...args);
        done();
        return result;
      };
    }
    const paint = await import('./meshPaint'), mesh = await import('./meshNodes');
    const match = paint.matchPaint, add = mesh.addMeshNodes;
    vi.spyOn(paint, 'matchPaint').mockImplementation(async (...args) => {
      const done = start('paint'), result = await match(...args);
      done();
      return result;
    });
    vi.spyOn(mesh, 'addMeshNodes').mockImplementation((...args) => {
      const done = start('add'), result = add(...args);
      done();
      return result;
    });
    const fileJob = vi.spyOn(w.inside.jobs.shared, 'file');
    const total = start('total'), edit = start('edit');
    w.bar.goToTab('editor');
    await w.shared.arrived();
    edit();
    const p = w.app.docStore.project, n = p.nodes[p.rootIds[0]!] as MeshNode;
    // Mirror evaluator cache keys, display preparation and the synchronous
    // viewport bounds and message copies before background picking starts.
    const copy = start('send');
    const sent = structuredClone(n);
    copy();
    const key = start('keys');
    const stamp = [hashString(sent.positions), hashString(sent.indices), hashString(sent.paint!.of)];
    key();
    const display = start('display');
    const { mesh: shown } = importedDisplay(sent, undefined, sent.paint!.colours.map(c => c.hex));
    display();
    const view = start('view');
    const data = structuredClone(shown), geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    structuredClone({ positions: data.positions, indices: data.indices });
    view();
    total();
    const state = w.model.useModel.getState(), store = w.app.docStore;
    expect(store.canUndo()).toBe(false);
    const back = start('back');
    w.bar.goToTab('splitter');
    await w.shared.arrived();
    back();
    const colors = start('split colors');
    const skin = w.model.useModel.getState().now.parts[0]!.shape;
    const converted = linear(skin.colours!);
    colors();
    // Baseline at 3f8cbe478. Include every byte, including vertex and paint order.
    expect(n.name).toBe('Ring');
    expect(n.paint!.colours.map(c => c.hex)).toEqual(['#ff0000', '#0000ff']);
    expect(stamp).toEqual(['17di0g5urom', 'e8hpw0iexe', '25t960z6qc1']);
    expect([shown.positions, shown.indices, shown.normals, shown.colours!, converted].map(a =>
      hashString(w.doc.toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength))))).toEqual([
      'uti4wd6g26', 'qk4ztz0zg0', '14n084nhee7', 'bywtvfizwx', '202ip9xwtxx',
    ]);
    expect(fileJob).not.toHaveBeenCalled();
    expect(w.model.useModel.getState().now).toBe(state.now);
    expect(w.model.useModel.getState().past).toBe(state.past);
    expect(w.model.useModel.getState().future).toBe(state.future);
    expect(n.paint!.of.length).toBe(740000);
    w.bar.goToTab('editor');
    await w.shared.arrived();
    expect(store.project.nodes[n.id]).toBe(n);
    store.transact('Rename', d => { d.nodes[n.id]!.name = 'New ring'; });
    store.undo();
    expect(store.project.nodes[n.id]).toEqual(n);
    expect(store.canUndo()).toBe(false);
    vi.restoreAllMocks();
  }
}, 240000);
