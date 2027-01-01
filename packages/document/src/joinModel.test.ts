import { expect, test } from 'vitest';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, parseProject, serializeProject, type MeshNode } from './index';

const tri = (n: number) => ({ positions: packed(Float32Array.from({ length: 9 * n }, (_, i) => (i * 7) % 11)), indices: packed(Uint32Array.from({ length: 3 * n }, (_, i) => i)) });
function scene() {
  const p = createProject(), base = makePrimitiveNode('box', 'Figure', '#abcdef'), { params: _, ...rest } = base, model = { ...rest, kind: 'mesh' as const, ...tri(2), brim: undefined, texts: { some: 'text' } } as unknown as MeshNode, box = makePrimitiveNode('box', 'Hook', '#112233');
  delete (model as { brim?: unknown }).brim;
  model.transform.position = [5, 6, 7];
  for (const n of [model, box]) { p.nodes[n.id] = n; p.rootIds.push(n.id); }
  return { store: new DocumentStore(p), model, box };
}
test('the model takes on the other part in one step to undo, and what belonged to its old triangles goes', () => {
  const { store, model, box } = scene(), before = store.project, paint = { of: '011', colours: [{ hex: '#abcdef', filamentId: null }, { hex: '#112233', filamentId: null }] };
  commands.joinModel(store, model.id, [box.id], { ...tri(3), paint });
  const n = store.project.nodes[model.id] as MeshNode;
  expect(store.project.rootIds).toEqual([model.id]);
  expect(store.project.nodes[box.id]).toBeUndefined();
  expect(n).toMatchObject({ name: 'Figure', transform: { position: [5, 6, 7] }, paint });
  expect(n).not.toHaveProperty('texts');
  expect(parseProject(serializeProject(store.project))).toEqual(store.project);
  store.undo();
  expect(store.project).toEqual(before);
});
test('is refused for locked parts, for no model, and for colors that do not fit', () => {
  const { store, model, box } = scene(), before = store.project;
  expect(() => commands.joinModel(store, box.id, [model.id], tri(3))).toThrow('opened 3D model');
  expect(() => commands.joinModel(store, model.id, [], tri(3))).toThrow('another part');
  expect(() => commands.joinModel(store, model.id, [box.id], { ...tri(3), paint: { of: '0', colours: [{ hex: '#abcdef', filamentId: null }] } })).toThrow('colors');
  expect(store.project).toBe(before);
  commands.setLocked(store, [box.id], true);
  expect(() => commands.joinModel(store, model.id, [box.id], tri(3))).toThrow('locked');
});
test('when only the color of another part is left, the model gets it with its filament, and Undo brings its own back', () => {
  const { store, model, box } = scene(), before = store.project;
  commands.joinModel(store, model.id, [box.id], { ...tri(1), colour: { hex: '#112233', filamentId: 'blue' } });
  expect(store.project.nodes[model.id]).toMatchObject({ color: '#112233', filamentId: 'blue' });
  expect(store.project.nodes[model.id]).not.toHaveProperty('paint');
  store.undo();
  expect(store.project).toEqual(before);
  commands.joinModel(store, model.id, [box.id], { ...tri(1), colour: { hex: '#112233', filamentId: null } });
  expect(store.project.nodes[model.id]).toMatchObject({ color: '#112233' });
  expect(store.project.nodes[model.id]!.filamentId).toBeUndefined();
});
test('a model that gets room for another part keeps its name and place, and the other part stays; one step to undo', () => {
  const { store, model, box } = scene(), before = store.project, paint = { of: '011', colours: [{ hex: '#abcdef', filamentId: null }, { hex: '#112233', filamentId: null }] };
  commands.reshapeModel(store, model.id, { ...tri(3), paint }, 'Make room');
  expect(store.project.rootIds).toEqual([model.id, box.id]);
  expect(store.project.nodes[box.id]).toEqual(before.nodes[box.id]);
  expect(store.project.nodes[model.id]).toMatchObject({ name: 'Figure', transform: { position: [5, 6, 7] }, paint });
  expect(store.project.nodes[model.id]).not.toHaveProperty('texts');
  store.undo();
  expect(store.project).toEqual(before);
  expect(() => commands.reshapeModel(store, box.id, tri(3), 'Make room')).toThrow('opened 3D model');
  commands.setLocked(store, [model.id], true);
  expect(() => commands.reshapeModel(store, model.id, tri(3), 'Make room')).toThrow('locked');
});
