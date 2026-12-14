import { describe, expect, it } from 'vitest';
import { addRectangle, emptySketch, addPoint, addEntity } from '@charm-studio/sketch';
import { commands, createProject, CURRENT_SCHEMA_VERSION, defaultFeature, DocumentStore, migrations, parseProject, serializeProject, workplaneTransform } from './index';

const T = () => workplaneTransform(null);
const rect = () => addRectangle(emptySketch(), 0, 0, 20, 10);

describe('advanced modelling in the document (schema 7)', () => {
  it('migrates schema 6 unchanged apart from the version', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(7);
    const raw = JSON.parse(serializeProject(createProject())) as { project: Record<string, unknown> };
    const v6 = { ...structuredClone(raw.project), schemaVersion: 6 };
    const m = migrations[6]!(v6);
    expect(m).toEqual({ ...v6, schemaVersion: 7 });
    expect(parseProject(JSON.stringify({ ...raw, schemaVersion: 6, project: v6 })).schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('adds sketch, loft and sweep objects and round-trips them through the file', () => {
    const s = new DocumentStore(createProject());
    const k = commands.addSketchNode(s, { sketch: rect(), operation: { kind: 'extrude', depthMm: 4, draftDeg: 2, symmetric: false }, transform: T() });
    const c = addPoint(emptySketch(), 0, 0);
    const circ = addEntity(c.sketch, { kind: 'circle', c: c.id, r: 5 }).sketch;
    const l = commands.addLoft(s, { sections: [{ zMm: 0, sketch: rect() }, { zMm: 10, sketch: circ }], ruled: false, transform: T() });
    let path = emptySketch();
    const a = addPoint(path, 0, 0); path = a.sketch;
    const b = addPoint(path, 0, 30); path = b.sketch;
    path = addEntity(path, { kind: 'line', a: a.id, b: b.id }).sketch;
    const w = commands.addSweep(s, { profile: circ, path, transform: T() });
    const back = parseProject(serializeProject(s.project));
    expect(back.nodes[k]).toEqual(s.project.nodes[k]);
    expect(back.nodes[l]).toEqual(s.project.nodes[l]);
    expect(back.nodes[w]).toEqual(s.project.nodes[w]);
    commands.updateSketchNode(s, k, { operation: { kind: 'revolve', angleDeg: 180 } });
    expect(s.project.nodes[k]!.kind === 'sketch' && s.project.nodes[k]!.operation.kind).toBe('revolve');
    s.undo();
    expect(s.project.nodes[k]!.kind === 'sketch' && s.project.nodes[k]!.operation.kind).toBe('extrude');
  });

  it('refuses invalid sketches, operations and loft orders with a reason', () => {
    const s = new DocumentStore(createProject());
    expect(() => commands.addSketchNode(s, { sketch: rect(), operation: { kind: 'extrude', depthMm: 0, draftDeg: 0, symmetric: false }, transform: T() })).toThrow(/depth/);
    expect(() => commands.addSketchNode(s, { sketch: rect(), operation: { kind: 'extrude', depthMm: 5, draftDeg: 50, symmetric: false }, transform: T() })).toThrow(/Draft/);
    expect(() => commands.addSketchNode(s, { sketch: { points: [], entities: [{ id: 'l1', kind: 'line', a: 'x', b: 'y' }], constraints: [] }, transform: T() })).toThrow(/missing point/);
    expect(() => commands.addLoft(s, { sections: [{ zMm: 5, sketch: rect() }, { zMm: 5, sketch: rect() }], transform: T() })).toThrow(/upwards/);
    expect(s.project.rootIds).toHaveLength(0);
  });

  it('edits the feature history: add, change, suppress, reorder, delete — each one undo step', () => {
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box');
    const f1 = commands.addFeature(s, box, defaultFeature('fillet'));
    const f2 = commands.addFeature(s, box, { ...defaultFeature('linearPattern'), count: 4 } as never);
    const ids = () => s.project.nodes[box]!.features!.map((f) => f.id);
    expect(ids()).toEqual([f1, f2]);
    commands.updateFeature(s, box, f1, { radiusMm: 2.5 } as never);
    expect(s.project.nodes[box]!.features![0]).toMatchObject({ kind: 'fillet', radiusMm: 2.5 });
    expect(() => commands.updateFeature(s, box, f1, { radiusMm: -1 } as never)).toThrow(/radius/);
    commands.updateFeature(s, box, f2, { suppressed: true });
    commands.moveFeature(s, box, f2, -1);
    expect(ids()).toEqual([f2, f1]);
    const back = parseProject(serializeProject(s.project));
    expect(back.nodes[box]!.features).toEqual(s.project.nodes[box]!.features);
    s.undo();
    expect(ids()).toEqual([f1, f2]);
    commands.removeFeature(s, box, f1);
    commands.removeFeature(s, box, f2);
    expect(s.project.nodes[box]!.features).toBeUndefined();
    s.undo();
    s.undo();
    expect(ids()).toEqual([f1, f2]);
  });

  it('rejects malformed feature lists in files', () => {
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box');
    commands.addFeature(s, box, defaultFeature('shell'));
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[box].features[0].thicknessMm = 'thick';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Shell thickness/);
    raw.project.nodes[box].features = [{ id: 'a', kind: 'twist', suppressed: false }];
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Unknown feature/);
  });
});
