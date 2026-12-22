/** Brim and seam per part (Orca research items 1 and 3, owner 2026-12-20). */
import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, DocumentStore, parseProject, serializeProject } from './index';

describe('brim and seam', () => {
  it('sets, keeps through save and reopen, clears, and undoes in one step', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    commands.setPrintExtras(s, a, { brim: 'ears', seam: 'back', ironing: 'top' });
    expect(s.project.nodes[a]).toMatchObject({ brim: 'ears', seam: 'back', ironing: 'top' });
    expect(parseProject(serializeProject(s.project)).nodes[a]).toMatchObject({ brim: 'ears', seam: 'back', ironing: 'top' });
    commands.setPrintExtras(s, a, { brim: null });
    expect(s.project.nodes[a]!.brim).toBeUndefined();
    expect(s.project.nodes[a]!.seam).toBe('back');
    s.undo();
    expect(s.project.nodes[a]!.brim).toBe('ears');
  });

  it('opens an older project with no choice, so the slicer decides as before', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const raw = JSON.parse(serializeProject(s.project));
    raw.schemaVersion = 21;
    const p = parseProject(JSON.stringify(raw));
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(p.nodes[a]!.ironing).toBeUndefined();
    expect(p.nodes[a]!.brim).toBeUndefined();
    expect(p.nodes[a]!.seam).toBeUndefined();
  });

  it('refuses a brim on a handle, in the command and in a saved file', () => {
    const s = new DocumentStore(createProject());
    commands.addHandles(s, [{ revision: 'V7.1', at: [0, 0] }]);
    const h = Object.values(s.project.nodes).find((n) => n.kind === 'handle')!.id;
    expect(() => commands.setPrintExtras(s, h, { brim: 'ears' })).toThrow(/no brim/);
    commands.setPrintExtras(s, h, { seam: 'back' });
    expect(s.project.nodes[h]!.seam).toBe('back');
    const raw = JSON.parse(serializeProject(s.project));
    const key = Object.keys(raw.project?.nodes ?? raw.nodes).find((k) => (raw.project?.nodes ?? raw.nodes)[k].kind === 'handle')!;
    (raw.project?.nodes ?? raw.nodes)[key].brim = 'ears';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/brim/);
  });
});

it('migrates schema 23 without changing parts and checks fit reports and steps', () => {
  const store = new DocumentStore(createProject());
  commands.addPrimitive(store, 'box');
  const old = JSON.parse(serializeProject(store.project));
  old.schemaVersion = old.project.schemaVersion = 23;
  expect(parseProject(JSON.stringify(old))).toEqual(store.project);
  const plate = new DocumentStore(createProject());
  commands.addFitTest(plate);
  const raw = JSON.parse(serializeProject(plate.project));
  const result = { printer: 'A1', filament: 'PLA Tough+', colour: 'Red', date: '2026-12-20', step: 0.05 };
  raw.project.fitResults = [result];
  const saved = parseProject(JSON.stringify(raw));
  expect(saved.fitResults).toEqual([result]);
  expect(saved.nodes).toEqual(plate.project.nodes);
  for (const bad of [{ step: 0.02 }, { date: '2026-02-30' }, { colour: '' }, { printer: 1 }, { filament: null }]) {
    raw.project.fitResults = [{ ...result, ...bad }];
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/fit result/);
  }
  raw.project.fitResults = [];
  raw.project.nodes[raw.project.rootIds[1]].fitStep = 2;
  expect(() => parseProject(JSON.stringify(raw))).toThrow(/fit ring/);
});
