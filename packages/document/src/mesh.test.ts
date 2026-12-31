import { expect, test } from 'vitest';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, parseProject, serializeProject, triangles, type FilamentSlot } from './index';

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

test('a colour whose filament is only the nearest one says so, until one is chosen by hand', () => {
  const s = new DocumentStore(createProject()), spool: Omit<FilamentSlot, 'id'> = { custom: null, productId: 'GFA01', name: 'Bambu PLA Matte', vendor: 'Bambu Lab', type: 'PLA', colourName: 'Sky Blue', colourCode: null, hex: '#56b7e6', extruder: 1 };
  const mesh = { ...makePrimitiveNode('box', 'Figure', '#50a0e0'), kind: 'mesh' as const, paint: { of: '01', colours: [{ hex: '#50a0e0', filamentId: null, near: '#56b7e6' }, { hex: '#000000', filamentId: null, near: '#111111' }] },
    positions: packed(Float32Array.of(0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9)), indices: packed(Uint32Array.of(0, 2, 1, 0, 1, 3)) };
  s.transact('open', (d) => { d.nodes[mesh.id] = mesh; d.rootIds.push(mesh.id); });
  const colours = () => (s.project.nodes[mesh.id] as typeof mesh).paint.colours;
  expect((parseProject(serializeProject(s.project)).nodes[mesh.id] as typeof mesh).paint.colours).toEqual(colours());
  const id = commands.printWith(s, [mesh.id], spool, 0);
  expect(colours()).toEqual([{ hex: '#50a0e0', filamentId: id }, { hex: '#000000', filamentId: null, near: '#111111' }]);
  // Also the same filament again, by hand, is a choice.
  commands.printWith(s, [mesh.id], spool);
  expect(colours()).toEqual([{ hex: '#50a0e0', filamentId: id }, { hex: '#000000', filamentId: id }]);
  const bad = structuredClone(s.project) as { nodes: Record<string, unknown> };
  (bad.nodes[mesh.id] as typeof mesh).paint.colours[1] = { hex: '#000000', filamentId: null, near: 'blue' };
  expect(() => parseProject(serializeProject(bad as never))).toThrow(/paint/);
});

test('an opened mesh gets another size: each one step back, exact, its triangles and colours as they were', () => {
  const s = new DocumentStore(createProject());
  const mesh = { ...makePrimitiveNode('box', 'Figure', '#abcdef'), kind: 'mesh' as const, paint: { of: '01', colours: [{ hex: '#abc123', filamentId: null }, { hex: '#000000', filamentId: null }] },
    positions: packed(Float32Array.of(-781.1665, 0, 0, 781.1665, 0, 0, 0, 1642.377, 0, 0, 0, 1905.796)), indices: packed(Uint32Array.of(0, 2, 1, 0, 1, 3)) };
  s.transact('open', (d) => { d.nodes[mesh.id] = mesh; d.rootIds.push(mesh.id); });
  const now = () => s.project.nodes[mesh.id] as typeof mesh, sides = () => { const { positions: q } = triangles(now()); return [0, 1, 2].map((d) => { const v = [...q].filter((_, i) => i % 3 === d); return Math.max(...v) - Math.min(...v); }); };
  const f = 150 / 1905.796;
  commands.resize(s, mesh.id, [f, f, f]);
  expect(sides()[2]).toBeCloseTo(150, 4);
  expect(sides()[0]! / sides()[2]!).toBeCloseTo(1562.333 / 1905.796, 6);
  // Many sizes later it is still exact.
  for (let i = 0; i < 50; i++) for (const to of [173.37, 150]) { const g = to / sides()[2]!; commands.resize(s, mesh.id, [g, g, g]); }
  expect(sides()[2]).toBeCloseTo(150, 3);
  commands.resize(s, mesh.id, [1, 1, 2]);
  expect(sides()[2]).toBeCloseTo(300, 3);
  expect(now().paint).toEqual(mesh.paint);
  expect(now().indices).toBe(mesh.indices);
  const kept = sides();
  expect(parseProject(serializeProject(s.project)).nodes[mesh.id]).toEqual(now());
  s.undo();
  expect(sides()[2]).toBeCloseTo(150, 3);
  s.redo();
  expect(sides()).toEqual(kept);
  const before = s.project;
  for (const bad of [[1e6, 1, 1], [1e-9, 1e-9, 1e-9], [0, 1, 1], [NaN, 1, 1]]) expect(() => commands.resize(s, mesh.id, bad as never)).toThrow();
  expect(s.project).toBe(before);
  commands.setLocked(s, [mesh.id], true);
  expect(() => commands.resize(s, mesh.id, [2, 2, 2])).toThrow();
});
