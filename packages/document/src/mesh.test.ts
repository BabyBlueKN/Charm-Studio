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

test('schema 21 preserves unpainted schema 20 meshes and validates paint references', () => {
  const p = createProject();
  const mesh = { ...makePrimitiveNode('box','Box','#abcdef'),kind:'mesh' as const,
    positions:packed(Float32Array.of(0,0,0,1,0,0,0,1,0)), indices:packed(Uint32Array.of(0,1,2)) };
  p.nodes[mesh.id] = mesh;
  p.rootIds.push(mesh.id);
  const old = JSON.parse(serializeProject(p));
  old.schemaVersion = old.project.schemaVersion = 20;
  expect(parseProject(JSON.stringify(old))).toEqual(p);
  const paint = {of:'0',colours:[{hex:'#abc123',filamentId:null as string | null}]};
  p.nodes[mesh.id] = {...mesh,paint};
  expect(parseProject(serializeProject(p))).toEqual(p);
  for (const ofIndex of ['','00','1','x']) {
    paint.of = ofIndex;
    expect(() => parseProject(serializeProject(p))).toThrow(/paint/);
  }
  paint.of = '0';
  paint.colours[0]!.filamentId = 'missing';
  expect(() => parseProject(serializeProject(p))).toThrow(/paint/);
});
