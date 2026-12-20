import { expect, test } from 'vitest';
import { createProject, makePrimitiveNode, packed, parseProject, serializeProject, triangles } from './index';

test('schema 18 retains its dimensions and schema 19 validates triangle indices', () => {
  const p = createProject();
  const box = makePrimitiveNode('box', 'Box', '#abcdef');
  box.params.width = 17;
  p.nodes[box.id] = box;
  p.rootIds.push(box.id);
  const old = JSON.parse(serializeProject(p));
  old.schemaVersion = old.project.schemaVersion = 18;
  expect(parseProject(JSON.stringify(old))).toEqual(p);
  const mesh = { ...box, kind: 'mesh' as const, positions: packed(new Float32Array([0,0,0,1,0,0,0,1,0])), indices: packed(new Uint32Array([0,1,2])) };
  p.nodes[box.id] = mesh;
  expect(parseProject(serializeProject(p))).toEqual(p);
  expect(triangles(mesh).indices[2]).toBe(2);
  mesh.indices = packed(new Uint32Array([0,1,3]));
  expect(() => parseProject(serializeProject(p))).toThrow(/mesh/);
});
