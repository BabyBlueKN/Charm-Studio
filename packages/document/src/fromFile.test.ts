/** Print settings of an opened file in the project (schema 27, W-26d). */
import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, DocumentStore, hasFileCode, migrations, parseProject, serializeProject, type FilePrintSettings, type Project } from './index';

const file = (): FilePrintSettings => ({ name: 'boat.3mf', use: true, machine: null, process: null, settings: { wall_loops: '4' }, filaments: { f1: { nozzle_temperature: ['225'], filament_start_gcode: ['M1'] } }, code: { machine_start_gcode: 'G28' } });
function made(): Project {
  const s = new DocumentStore(createProject('Box'));
  const id = commands.addPrimitive(s, 'box');
  const p = structuredClone(s.project);
  p.printing.fromFile = file();
  p.nodes[id]!.filePrint = { object: 'o1', part: 0, tallMm: 20, aboveMm: 0, settings: { brim_type: 'no_brim' }, ranges: [{ minZ: 1, maxZ: 2, settings: { layer_height: '0.1' } }] };
  return p;
}

describe('schema 27', () => {
  it('changes nothing but the number in an older project', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(27);
    expect(migrations[26]!({ a: 1, schemaVersion: 26 })).toEqual({ a: 1, schemaVersion: 27 });
    // Schema 28 only adds fields that may be missing (W-26e).
    expect(migrations[27]!({ a: 1, schemaVersion: 27 })).toEqual({ a: 1, schemaVersion: 28 });
    const now = createProject('Old'), raw = JSON.parse(serializeProject(now)) as { schemaVersion: number; project: Record<string, unknown> };
    raw.schemaVersion = 26;
    raw.project.schemaVersion = 26;
    expect(parseProject(JSON.stringify(raw))).toEqual(now);
    expect(serializeProject(now)).not.toMatch(/fromFile|filePrint/);
  });
  it('is saved and opened again', () => {
    const p = made();
    expect(parseProject(serializeProject(p))).toEqual(p);
  });
  it('refuses what is not made by the app', () => {
    const bad = (change: (p: Project) => void) => { const p = made(); change(p); return () => parseProject(serializeProject(p)); };
    const node = (p: Project) => p.nodes[p.rootIds[0]!]!;
    expect(bad((p) => { p.printing.fromFile!.settings = { 'a b': '1' }; })).toThrow(/Settings from a file/);
    expect(bad((p) => { p.printing.fromFile!.settings = { wall_loops: 'x'.repeat(300) }; })).toThrow(/Settings from a file/);
    expect(bad((p) => { p.printing.fromFile!.settings = { wall_loops: 4 as unknown as string }; })).toThrow(/Settings from a file/);
    expect(bad((p) => { p.printing.fromFile!.code = { x: 'x'.repeat(200_001) }; })).toThrow(/Settings from a file/);
    expect(bad((p) => { node(p).filePrint!.ranges![0]!.maxZ = 0; })).toThrow(/Settings from a file/);
    expect(bad((p) => { node(p).filePrint!.part = -1; })).toThrow(/Settings from a file/);
  });
});

it('stops using them when another strategy is chosen, in one step that can be undone', () => {
  const s = new DocumentStore(made());
  commands.setOptimisation(s, { strategy: 'balanced', custom: null });
  expect(s.project.printing.fromFile!.use).toBe(false);
  s.undo();
  expect(s.project.printing.fromFile!.use).toBe(true);
});

it('leaves out all code and keeps the rest', () => {
  const s = new DocumentStore(made());
  commands.dropFileCode(s);
  expect(hasFileCode(s.project.printing.fromFile!)).toBe(false);
  expect(s.project.printing.fromFile!.filaments).toEqual({ f1: { nozzle_temperature: ['225'] } });
});

describe('schema 31: the materials of an opened file', () => {
  const versionOf = (p: Project): number => { const f = JSON.parse(serializeProject(p)) as { schemaVersion: number; project: { schemaVersion: number } }; expect(f.project.schemaVersion).toBe(f.schemaVersion); return f.schemaVersion; };
  const withTypes = (): Project => { const p = made(); p.printing.fromFile!.types = { f1: 'PLA', f2: 'PETG' }; p.nodes[p.rootIds[0]!]!.filePrint!.types = ['PLA', 'PETG', '0']; return p; };
  it('makes nothing up for an older design, which is written as the version it was', () => {
    expect(migrations[30]!({ a: 1, schemaVersion: 30 })).toEqual({ a: 1, schemaVersion: 31 });
    const p = made(), text = serializeProject(p);
    expect(versionOf(p)).toBe(28);
    for (const from of [28, 29, 30]) {
      const raw = JSON.parse(text) as { schemaVersion: number; project: { schemaVersion: number } };
      raw.schemaVersion = raw.project.schemaVersion = from;
      const back = parseProject(JSON.stringify(raw));
      expect(back).toEqual(p);
      expect(back.printing.fromFile!.types).toBeUndefined();
      expect(serializeProject(back)).toBe(text);
    }
  });
  it('is written as 31 with either of the two, and keeps both', () => {
    const p = withTypes(), a = withTypes(), b = withTypes();
    delete a.printing.fromFile!.types;
    delete b.nodes[b.rootIds[0]!]!.filePrint!.types;
    for (const q of [p, a, b]) { expect(versionOf(q)).toBe(31); expect(parseProject(serializeProject(q))).toEqual(q); }
  });
  it('refuses what the app does not write', () => {
    for (const types of ['PLA', [1], ['x'.repeat(41)], Array(65).fill('PLA')]) { const p = withTypes(); p.nodes[p.rootIds[0]!]!.filePrint!.types = types as string[]; expect(() => parseProject(serializeProject(p))).toThrow(/Settings from a file/); }
    for (const types of ['PLA', { f1: 1 }, { f1: 'x'.repeat(41) }]) { const p = withTypes(); p.printing.fromFile!.types = types as Record<string, string>; expect(() => parseProject(serializeProject(p))).toThrow(/Settings from a file/); }
  });
});
