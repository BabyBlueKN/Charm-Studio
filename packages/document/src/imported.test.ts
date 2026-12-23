/** Exact solids opened from STEP files (schema 26, W-26b). Reading and shaping them is tested in the kernel. */
import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, defaultFeature, DocumentStore, fromBase64, migrations, parseProject, serializeProject, toBase64, type ImportedNode, type ImportedPart } from './index';

const part = (name: string, x = 0): ImportedPart => ({ name, shape: 'QUJD', position: [x, 0, 0], source: { fileName: 'hinge.step', unit: 'inches' } });
const open = () => {
  const s = new DocumentStore(createProject());
  return { s, ids: commands.addImported(s, [part('Lid'), part('Pin', 20), part('Pin', 40)]) };
};
const names = (s: DocumentStore) => s.project.rootIds.map((id) => s.project.nodes[id]!.name);

describe('opened exact solids', () => {
  it('come in as one undo step, with names of their own', () => {
    const { s } = open();
    expect(names(s)).toEqual(['Lid', 'Pin', 'Pin 2']);
    s.undo();
    expect(s.project).toMatchObject({ nodes: {}, rootIds: [] });
    expect(s.canUndo()).toBe(false);
    s.redo();
    expect(names(s)).toEqual(['Lid', 'Pin', 'Pin 2']);
  });

  it('are resized by one factor for all sides, in one step', () => {
    const { s, ids: [id] } = open();
    const scale = () => (s.project.nodes[id!] as ImportedNode).scale;
    commands.resize(s, id!, [2, 2, 2]);
    commands.resize(s, id!, [0.25, 0.25, 0.25]);
    expect(scale()).toBe(0.5);
    s.undo();
    expect(scale()).toBe(2);
    expect(() => commands.resize(s, id!, [1, 1, 2])).toThrow(/keeps its proportions/);
    expect(() => commands.resize(s, id!, [1e9, 1e9, 1e9])).toThrow(/too far/);
    expect(() => commands.resize(s, id!, [NaN, NaN, NaN])).toThrow();
    commands.setLocked(s, [id!], true);
    expect(() => commands.resize(s, id!, [2, 2, 2])).toThrow(/locked/);
    expect(scale()).toBe(2);
  });

  it('can be copied, joined and cut in two like our own', () => {
    const { s, ids } = open();
    const [copy] = commands.duplicate(s, [ids[0]!]);
    expect(s.project.nodes[copy!]).toMatchObject({ kind: 'imported', shape: 'QUJD' });
    commands.group(s, [ids[0]!, ids[1]!]);
    commands.cutStraight(s, ids[2]!, 2, 5, { min: [30, -10, 0], max: [50, 10, 10] });
    expect(parseProject(serializeProject(s.project)).nodes).toEqual(s.project.nodes);
  });

  it('are kept in the project file, and a damaged one is refused', () => {
    const { s, ids: [id] } = open();
    expect(parseProject(serializeProject(s.project))).toEqual(s.project);
    const bad = (change: Record<string, unknown>) => () => {
      const raw = JSON.parse(serializeProject(s.project));
      Object.assign(raw.project.nodes[id!], change);
      return parseProject(JSON.stringify(raw));
    };
    for (const change of [{ shape: '' }, { shape: 'not base 64!' }, { shape: 7 }, { shape: 'QUJDR' }, { scale: 0 }, { scale: '1' }, { source: null }, { source: { fileName: 'a', unit: 3 } }]) expect(bad(change)).toThrow(/Invalid project file/);
    expect(bad({ source: { fileName: 'a.stp', unit: null } })().nodes[id!]).toBeDefined();
  });

  it('a schema 25 project opens unchanged', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(26);
    expect(migrations[25]).toBeTypeOf('function');
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box', { params: { width: 31, depth: 12.5, height: 7 } });
    commands.addFeature(s, box, { ...defaultFeature('fillet'), radiusMm: 0.75, edges: 'top' } as never);
    const raw = JSON.parse(serializeProject(s.project));
    raw.schemaVersion = raw.project.schemaVersion = 25;
    expect(parseProject(JSON.stringify(raw))).toEqual(s.project);
  });

  it('bytes survive the text form', () => {
    const bytes = Uint8Array.from({ length: 30001 }, (_, i) => (i * 7) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});
