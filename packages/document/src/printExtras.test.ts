/** Brim and seam per part (Orca research items 1 and 3, owner 2026-12-20). */
import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject } from './index';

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
    expect(p.schemaVersion).toBe(23);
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
