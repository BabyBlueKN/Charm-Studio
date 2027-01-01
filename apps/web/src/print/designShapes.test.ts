import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { chosen, commands, createProject, firstChoice, type MeshNode } from '@charm-studio/document';
import { partsOfShapes } from '../export/sheetParts';
import { docStore } from '../state/app';
import { changeOwn, designSubject } from '../printing/ownPrint';
import { colorsOf, designParts, shapesOfDesign } from './designShapes';

/** A pyramid of four triangles where the engine would give the shape. */
const SKIN = { positions: Float32Array.from([0, 0, 0, 30, 0, 0, 0, 30, 0, 0, 0, 40]), indices: Uint32Array.from([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]) };
const asked: string[][] = [];
vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} exportMeshes(_: unknown, ids: string[]) { asked.push(ids); return Promise.resolve(ids.map((id) => ({ id, name: '', color: '', positions: SKIN.positions.slice(), indices: SKIN.indices.slice() }))); } } }));
beforeEach(() => { docStore.load(createProject()); asked.length = 0; });
const change = (id: string, to: object) => docStore.transact('Change', (d) => { d.nodes[id] = { ...d.nodes[id]!, ...to } as never; });

it('takes the shapes that print, with their names and colors, and says what stays out', async () => {
  const [a, b, hole, hidden] = Array.from({ length: 4 }, () => commands.addPrimitive(docStore, 'box')) as [string, string, string, string];
  change(a, { name: 'Lid', color: '#112233' });
  change(b, { name: 'Pot', color: '#445566' });
  change(hole, { role: 'hole' });
  change(hidden, { visible: false });
  changeOwn(designSubject(docStore.project), a, 'follow_layers', '1');
  const { shapes, left, nodes, own } = await shapesOfDesign(docStore.project), parts = partsOfShapes(shapes, 1, true);
  expect(asked).toEqual([[a, b]]);
  expect([nodes, own.parts[nodes[0]!]]).toEqual([[a, b], { follow_layers: '1' }]);
  expect(left).toEqual(['1 hidden part left out.']);
  // They touch, and stay two parts all the same: they are two in the design.
  expect(parts.map((p) => [p.name, p.hexes, p.flat])).toEqual([['Lid', ['#112233'], false], ['Pot', ['#445566'], false]]);
});
it('prefers the filament of a part to its color, and keeps what is painted on a model', () => {
  const id = commands.addPrimitive(docStore, 'box');
  docStore.transact('Filaments', (d) => { d.printing = { ...d.printing, filaments: [{ id: 'f1', hex: '#ff0000' }] } as never; });
  change(id, { color: '#000000', filamentId: 'f1' });
  expect([...colorsOf(docStore.project.nodes[id]!, docStore.project, 1)]).toEqual([255, 0, 0]);
  const painted = { ...docStore.project.nodes[id]!, kind: 'mesh', paint: { of: '010', colours: [{ hex: '#00ff00', filamentId: null }, { hex: '#000000', filamentId: 'f1' }] } } as unknown as MeshNode;
  expect([...colorsOf(painted, docStore.project, 3)]).toEqual([0, 255, 0, 255, 0, 0, 0, 255, 0]);
  // Painted for other triangles than there are now: its own color, not a wrong one.
  expect([...colorsOf(painted, docStore.project, 2)]).toEqual([255, 0, 0, 255, 0, 0]);
});
it('brings along what a part keeps in the design itself, its filament, and says that support waits to be asked for', async () => {
  const [a, b] = [commands.addPrimitive(docStore, 'box'), commands.addPrimitive(docStore, 'box')] as [string, string];
  docStore.transact('Filaments', (d) => { d.printing = { ...d.printing, filaments: [{ id: 'f1', hex: '#ff0000', productId: 'GFA00', colourName: 'Red' }, { id: 'f2', hex: '#00ff00', productId: null, colourName: 'Own' }] } as never; });
  change(a, { name: 'Lid', filamentId: 'f1', brim: 'full', ironing: 'top', support: 'tree' });
  change(b, { name: 'Pot' });
  changeOwn(designSubject(docStore.project), null, 'wall_loops', '4');
  const { own, spools, left } = await shapesOfDesign(docStore.project);
  expect(own).toEqual({ all: { wall_loops: '4' }, parts: { [a]: { brim_type: 'outer_only', ironing_type: 'top' } } });
  expect(spools).toEqual({ '#FF0000': { productId: 'GFA00', colour: 'Red' } });
  expect(left).toEqual(['Support was on for Lid. Here it is off until you turn it on.']);
});
it('hands over where a part is solid round a metal insert, where it stands in the design', async () => {
  const [a] = [commands.addPrimitive(docStore, 'box'), commands.addPrimitive(docStore, 'box')], hole = chosen(firstChoice('insert'), {});
  change(a!, { transform: { position: [5, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] }, features: [{ kind: 'hardware', id: 'f', ...hole, point: [1, 2, 0], normal: [0, 0, 1], turnDeg: 0 }] });
  const { solid } = await shapesOfDesign(docStore.project);
  expect(solid).toHaveLength(1);
  expect(solid[0]!.holeMm).toBeCloseTo(hole.holeMm, 6);
  expect(solid[0]!.wideMm).toBeGreaterThan(hole.holeMm);
  expect(solid[0]!.at[0]).toBeCloseTo(6, 6);
});
it('names what was chosen for its whole file and is one choice for all parts here', async () => {
  const a = commands.addPrimitive(docStore, 'box');
  change(a, { seam: 'back' });
  changeOwn(designSubject(docStore.project), null, 'initial_layer_print_height', '0.24');
  changeOwn(designSubject(docStore.project), null, 'wall_loops', '4');
  const { left, own } = await shapesOfDesign(docStore.project);
  expect(left).toEqual(['Not brought along, as here it is one choice for all parts: first layer.']);
  // Where the layers start goes along with each part.
  expect(JSON.stringify(own)).toContain('"seam_position":"back"');
});
it('leaves cookie parts to their own page', async () => {
  const id = commands.addPrimitive(docStore, 'box');
  change(id, { kind: 'stamp' });
  expect(designParts(docStore.project).nodes).toEqual([]);
  await expect(shapesOfDesign(docStore.project)).rejects.toThrow('1 cookie part left out. Open the design to print it with the tested settings.');
});
