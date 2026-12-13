import { describe, expect, it } from 'vitest';
import { CURRENT_SCHEMA_VERSION, commands, createProject, DocumentStore, parseProject, serializeProject, profileSize, type ProfileRegion } from './index';

const square = (h = 10): ProfileRegion[] => [{ outer: [[-h, -h], [h, -h], [h, h], [-h, h]], holes: [[[-2, -2], [-2, 2], [2, 2], [2, -2]]] }];

describe('outline (profile) nodes', () => {
  it('add, undo and redo in one step; the regions are copied, not shared with the caller', () => {
    const s = new DocumentStore(createProject());
    const regions = square();
    const id = commands.addProfile(s, { name: 'Logo', regions, height: 3, source: { kind: 'png', fileName: 'logo.png' } });
    regions[0]!.outer[0]![0] = 99;
    const n = s.project.nodes[id]!;
    expect(n.kind).toBe('profile');
    expect(n.kind === 'profile' && n.regions[0]!.outer[0]![0]).toBe(-10);
    s.undo();
    expect(s.project.nodes[id]).toBeUndefined();
    s.redo();
    expect(s.project.nodes[id]).toBeDefined();
  });

  it('rejects invalid outlines with a readable message and changes nothing', () => {
    const s = new DocumentStore(createProject());
    const before = s.revision;
    expect(() => commands.addProfile(s, { name: 'x', regions: [], height: 3 })).toThrow(/no regions/);
    expect(() => commands.addProfile(s, { name: 'x', regions: square(), height: 0 })).toThrow(/Height/);
    const cw: ProfileRegion[] = [{ outer: [[0, 0], [0, 5], [5, 5], [5, 0]], holes: [] }];
    expect(() => commands.addProfile(s, { name: 'x', regions: cw, height: 3 })).toThrow(/clockwise/);
    expect(s.revision).toBe(before);
  });

  it('resize scales the outline about its centre and the height, keeping non-default values exact', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addProfile(s, { name: 'Logo', regions: square(10), height: 3.3 });
    commands.resize(s, id, [1.5, 0.5, 2]);
    const n = s.project.nodes[id]!;
    if (n.kind !== 'profile') throw new Error('kind');
    expect(profileSize(n.regions, n.height)).toEqual([30, 10, 6.6]);
    // Height only: the regions array is untouched (no needless rebuild).
    const r0 = n.regions;
    commands.resize(s, id, [1, 1, 0.5]);
    const n2 = s.project.nodes[id]!;
    expect(n2.kind === 'profile' && n2.regions).toBe(r0);
    expect(n2.kind === 'profile' && n2.height).toBe(3.3);
  });

  it('locked outlines cannot be edited', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addProfile(s, { name: 'Logo', regions: square(), height: 3 });
    commands.setLocked(s, [id], true);
    expect(() => commands.setProfileHeight(s, id, 5)).toThrow(/locked/);
    expect(() => commands.resize(s, id, [2, 2, 2])).toThrow(/locked/);
  });

  it('round-trips through a project file exactly', () => {
    const s = new DocumentStore(createProject());
    const regions: ProfileRegion[] = [{ outer: [[0.123456789, 0], [7.1, 0.000001], [3, 4.987654321]], holes: [] }];
    commands.addProfile(s, { name: 'Tri', regions, height: 2.75 });
    const p = parseProject(serializeProject(s.project));
    expect(p).toEqual(s.project);
  });

  it('migrates a schema-1 file to the current schema unchanged', () => {
    const s = new DocumentStore(createProject());
    commands.addPrimitive(s, 'box', { params: { width: 12.5, depth: 3, height: 4 } });
    const v1 = JSON.parse(serializeProject(s.project));
    v1.schemaVersion = 1;
    v1.project.schemaVersion = 1;
    const p = parseProject(JSON.stringify(v1));
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect({ ...p, schemaVersion: 1 }).toEqual({ ...s.project, schemaVersion: 1, manufacturing: null });
  });

  it('rejects hostile outline data in a project file', () => {
    const s = new DocumentStore(createProject());
    commands.addProfile(s, { name: 'Logo', regions: square(), height: 3 });
    const file = JSON.parse(serializeProject(s.project));
    const node = Object.values(file.project.nodes)[0] as { regions: unknown; height: unknown; source: unknown };
    const bad = (mut: (n: typeof node) => void) => {
      const f = structuredClone(file);
      mut(Object.values(f.project.nodes)[0] as typeof node);
      return () => parseProject(JSON.stringify(f));
    };
    expect(bad((n) => (n.regions = [{ outer: [[0, 0], [1, 'x'], [1, 1]], holes: [] }]))).toThrow(/invalid/);
    expect(bad((n) => (n.regions = [{ outer: [[0, 0], [1e9, 0], [1, 1]], holes: [] }]))).toThrow(/too far/);
    expect(bad((n) => (n.height = -1))).toThrow(/Height/);
    expect(bad((n) => (n.source = { kind: 'exe', fileName: 'x' }))).toThrow(/source/);
    expect(bad((n) => (n.regions = 'nope'))).toThrow(/regions/);
  });
});
