import { describe, expect, it } from 'vitest';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, createProject, CURRENT_SCHEMA_VERSION, DocumentStore, migrations, parseProject, serializeProject, type FilamentSlot } from './index';

const pla: Omit<FilamentSlot, 'id'> = {
  vendor: 'Bambu Lab',
  name: 'Bambu PLA Basic',
  type: 'PLA',
  productId: 'GFA00',
  colourName: 'Jade White',
  colourCode: '10100',
  hex: '#FFFFFF',
  custom: null,
  extruder: 'auto',
};

describe('printer, filaments and plates (schema 5)', () => {
  it('new projects start on the default printer with one plate and no filaments', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(5);
    const p = createProject();
    expect(p.printing.printer).toEqual({
      modelId: printingDefaults.printer.modelId,
      modelName: 'Bambu Lab A1',
      bedType: 'Textured PEI Plate',
      nozzles: [{ diameterMm: 0.2, material: 'stainless_steel', flow: 'Standard' }],
    });
    expect(p.printing.plates).toHaveLength(1);
    expect(p.printing.filaments).toEqual([]);
  });

  it('migrates schema 4: no printer, no filaments, one plate', () => {
    const raw = JSON.parse(serializeProject(createProject())) as { project: Record<string, unknown> };
    const v4 = structuredClone(raw.project);
    v4.schemaVersion = 4;
    delete v4.printing;
    const m = migrations[4]!(v4);
    expect(m.schemaVersion).toBe(5);
    const pr = m.printing as { printer: unknown; filaments: unknown[]; plates: { name: string }[] };
    expect(pr.printer).toBeNull();
    expect(pr.filaments).toEqual([]);
    expect(pr.plates.map((p) => p.name)).toEqual(['Plate 1']);
    expect(parseProject(JSON.stringify({ ...raw, schemaVersion: 4, project: v4 })).printing.printer).toBeNull();
  });

  it('adds, edits, assigns and removes filaments in single undo steps, and round-trips', () => {
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box');
    const f1 = commands.addFilament(s, pla);
    const f2 = commands.addFilament(s, { ...pla, colourName: 'Black', colourCode: '10101', hex: '#000000' });
    commands.assignFilament(s, [box], f2);
    expect(s.project.nodes[box]!.filamentId).toBe(f2);
    commands.updateFilament(s, f2, { extruder: 1 });
    expect(s.project.printing.filaments[1]!.extruder).toBe(1);
    const back = parseProject(serializeProject(s.project));
    expect(back.printing).toEqual(s.project.printing);
    expect(back.nodes[box]!.filamentId).toBe(f2);
    commands.removeFilament(s, f2);
    expect(s.project.nodes[box]!.filamentId).toBeNull();
    expect(s.project.printing.filaments.map((f) => f.id)).toEqual([f1]);
    s.undo();
    expect(s.project.nodes[box]!.filamentId).toBe(f2);
  });

  it('refuses invalid filaments and printers without changing anything', () => {
    const s = new DocumentStore(createProject());
    const before = s.project;
    expect(() => commands.addFilament(s, { ...pla, hex: 'red' })).toThrow(/#RRGGBB/);
    expect(() => commands.addFilament(s, { ...pla, productId: null })).toThrow(/custom filament/);
    expect(() =>
      commands.addFilament(s, { ...pla, productId: null, custom: { densityGcm3: 1.2, nozzleTempC: { min: 230, max: 200 }, bedTempC: 60, maxVolumetricSpeedMm3S: 10 } }),
    ).toThrow(/lowest first/);
    expect(() => commands.assignFilament(s, [], 'nope')).toThrow(/not found/);
    expect(() => commands.setPrinter(s, { modelId: 'N2S', modelName: 'A1', bedType: 'x', nozzles: [{ diameterMm: -1, material: 'brass', flow: 'Standard' }] })).toThrow(/diameter/);
    expect(s.project).toBe(before);
  });

  it('adds, renames and replaces plates; moves come in the same undo step', () => {
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box');
    const p2 = commands.addPlate(s);
    commands.renamePlate(s, p2, '  Cutters ');
    expect(s.project.printing.plates.map((p) => p.name)).toEqual(['Plate 1', 'Cutters']);
    const t = s.project.nodes[box]!.transform;
    commands.setPlates(s, s.project.printing.plates, [{ id: box, transform: { ...t, position: [300, 0, 0] } }], 'Arrange');
    expect(s.project.nodes[box]!.transform.position).toEqual([300, 0, 0]);
    s.undo();
    expect(s.project.nodes[box]!.transform.position).toEqual(t.position);
    expect(s.project.printing.plates).toHaveLength(2);
    expect(() => commands.setPlates(s, [], [], 'x')).toThrow(/at least one plate/);
    commands.setLocked(s, [box], true);
    expect(() => commands.setPlates(s, s.project.printing.plates, [{ id: box, transform: t }], 'Arrange')).toThrow(/locked/);
  });

  it('refuses hostile printing data in a project file', () => {
    const s = new DocumentStore(createProject());
    const box = commands.addPrimitive(s, 'box');
    const raw = JSON.parse(serializeProject(s.project)) as { project: { printing: { plates: unknown[]; filaments: unknown[] }; nodes: Record<string, { filamentId?: string }> } };
    const bad1 = structuredClone(raw);
    bad1.project.printing.plates = [];
    expect(() => parseProject(JSON.stringify(bad1))).toThrow(/plate/);
    const bad2 = structuredClone(raw);
    bad2.project.nodes[box]!.filamentId = 'ghost';
    expect(() => parseProject(JSON.stringify(bad2))).toThrow(/missing filament/);
    const bad3 = structuredClone(raw);
    bad3.project.printing.filaments = [{ ...pla, id: 'a', hex: '#12' }];
    expect(() => parseProject(JSON.stringify(bad3))).toThrow(/#RRGGBB/);
  });
});

describe('print optimisation strategy (schema 6)', () => {
  it('defaults to Intelligent Cookie Cutter and migrates schema 5 projects to it', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(6);
    expect(createProject().printing.optimisation).toEqual({ strategy: 'intelligent', custom: null });
    const raw = JSON.parse(serializeProject(createProject())) as { project: Record<string, unknown> };
    const v5 = structuredClone(raw.project);
    v5.schemaVersion = 5;
    delete (v5.printing as Record<string, unknown>).optimisation;
    const m = migrations[5]!(v5);
    expect(m.schemaVersion).toBe(6);
    expect((m.printing as { optimisation: unknown }).optimisation).toEqual({ strategy: 'intelligent', custom: null });
    expect(parseProject(JSON.stringify({ ...raw, schemaVersion: 5, project: v5 })).printing.optimisation.strategy).toBe('intelligent');
  });

  it('sets a custom strategy in one undo step, round-trips, and refuses invalid values', () => {
    const s = new DocumentStore(createProject());
    commands.setOptimisation(s, { strategy: 'custom', custom: { structuralLayerMm: 0.12, precisionLayerMm: 0.05 } });
    expect(s.project.printing.optimisation).toEqual({ strategy: 'custom', custom: { structuralLayerMm: 0.12, precisionLayerMm: 0.05 } });
    expect(parseProject(serializeProject(s.project)).printing.optimisation.custom).toEqual({ structuralLayerMm: 0.12, precisionLayerMm: 0.05 });
    s.undo();
    expect(s.project.printing.optimisation.strategy).toBe('intelligent');
    expect(() => commands.setOptimisation(s, { strategy: 'custom', custom: null })).toThrow(/needs layer heights/);
    expect(() => commands.setOptimisation(s, { strategy: 'fastest' as never, custom: null })).toThrow(/unknown strategy/);
    expect(() => commands.setOptimisation(s, { strategy: 'custom', custom: { structuralLayerMm: -1, precisionLayerMm: 0.05 } })).toThrow(/layer height/);
    const raw = JSON.parse(serializeProject(s.project)) as { project: { printing: { optimisation: unknown } } };
    raw.project.printing.optimisation = { strategy: 'intelligent', custom: { structuralLayerMm: 'x', precisionLayerMm: 1 } };
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/layer height/);
  });
});

describe('make room (moves folded into the change that caused them)', () => {
  it('one undo restores both the size change and the neighbour move; redo reapplies both', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const b = commands.addPrimitive(s, 'box', { offset: [30, 0, 0] });
    const posB = s.project.nodes[b]!.transform.position;
    commands.setParams(s, a, { width: 70 });
    const label = s.undoLabel();
    const t = s.project.nodes[b]!.transform;
    commands.makeRoom(s, [{ id: b, transform: { ...t, position: [t.position[0] + 25, t.position[1], t.position[2]] } }]);
    expect(s.undoLabel()).toBe(label);
    expect(s.project.nodes[b]!.transform.position[0]).toBeCloseTo(posB[0] + 25, 9);
    s.undo();
    expect(s.project.nodes[b]!.transform.position).toEqual(posB);
    expect((s.project.nodes[a] as unknown as { params: { width: number } }).params.width).not.toBe(70);
    s.redo();
    expect(s.project.nodes[b]!.transform.position[0]).toBeCloseTo(posB[0] + 25, 9);
    expect((s.project.nodes[a] as unknown as { params: { width: number } }).params.width).toBe(70);
  });

  // Regression (review 2026-12-11): a placement computed for an add that was followed by a rename
  // before evaluation settled was folded into the rename, so undoing the rename moved the part back.
  it('stepsSince tells whether another step came after the baseline; ownStep keeps the moves apart', () => {
    const s = new DocumentStore(createProject());
    const base = s.historyMark();
    const b = commands.addPrimitive(s, 'box', { offset: [500, 0, 0] });
    expect(s.stepsSince(base)).toBe(1);
    commands.setProjectName(s, 'Renamed');
    expect(s.stepsSince(base)).toBe(2);
    const t = s.project.nodes[b]!.transform;
    commands.makeRoom(s, [{ id: b, transform: { ...t, position: [0, 0, 0] } }], undefined, { label: 'Place on the plate' });
    expect(s.undoLabel()).toBe('Place on the plate');
    s.undo(); // the placement only
    expect(s.project.nodes[b]!.transform.position[0]).toBe(500);
    expect(s.project.name).toBe('Renamed');
    s.undo(); // the rename only: the part stays where it was added
    expect(s.project.name).not.toBe('Renamed');
    expect(s.project.nodes[b]).toBeDefined();
  });

  it('refuses to move a locked part', () => {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box');
    commands.setLocked(s, [b], true);
    expect(() => commands.makeRoom(s, [{ id: b, transform: s.project.nodes[b]!.transform }])).toThrow(/locked/);
  });
});

describe('a filament as a part\'s colour (W-23a)', () => {
  const matte = (colourName: string, hex: string): Omit<FilamentSlot, 'id'> => ({ ...pla, name: 'Bambu PLA Matte', productId: 'GFA01', colourName, colourCode: null, hex });
  it('trying colours leaves no slots behind, parts that use a slot keep it, and one undo takes it back', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box'), b = commands.addPrimitive(s, 'box'), c = commands.addPrimitive(s, 'box');
    const slots = () => s.project.printing.filaments.map((f) => f.colourName);
    const of = (id: string) => s.project.printing.filaments.find((f) => f.id === s.project.nodes[id]!.filamentId)?.colourName ?? null;
    commands.printWith(s, [a], matte('Plum', '#950051'));
    commands.printWith(s, [a], matte('Charcoal', '#000000')); // b and c still use Plum, the first slot
    expect(slots()).toEqual(['Plum', 'Charcoal']);
    commands.printWith(s, [a], matte('Sky Blue', '#56B7E6'));
    expect(slots()).toEqual(['Plum', 'Sky Blue']);
    commands.printWith(s, [b], matte('Sky Blue', '#56B7E6'));
    expect([slots(), of(a), of(b), of(c)]).toEqual([['Plum', 'Sky Blue'], 'Sky Blue', 'Sky Blue', null]);
    commands.printWith(s, [a, b, c], matte('Lemon', '#F7D959'));
    expect(slots()).toEqual(['Lemon']);
    s.undo();
    expect([slots(), of(c)]).toEqual([['Plum', 'Sky Blue'], null]);
    expect(serializeProject(parseProject(serializeProject(s.project)))).toBe(serializeProject(s.project));
    commands.clearFilaments(s);
    expect([slots(), of(a)]).toEqual([[], null]);
    s.undo();
    expect(of(a)).toBe('Sky Blue');
  });

  it('a slot that was given a nozzle, and one no part uses, stay', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const first = commands.printWith(s, [a], matte('Plum', '#950051'));
    commands.updateFilament(s, first, { extruder: 0 });
    commands.addFilament(s, pla);
    commands.printWith(s, [a], matte('Lemon', '#F7D959'));
    expect(s.project.printing.filaments.map((f) => f.colourName)).toEqual(['Plum', 'Jade White', 'Lemon']);
  });

  it('a custom filament keeps its settings, locked parts keep their filament, and the same choice is no step', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    commands.addFilament(s, { ...pla, vendor: 'Mine', name: 'My PLA', productId: null, colourName: 'Red', colourCode: null, hex: '#ff0000', custom: { nozzleTempC: { min: 200, max: 215 }, bedTempC: 55, maxVolumetricSpeedMm3S: 9, densityGcm3: 1.24 } as never });
    commands.printWith(s, [a], matte('Plum', '#950051'));
    expect(s.project.printing.filaments.map((f) => f.name)).toEqual(['My PLA', 'Bambu PLA Matte']);
    const steps = s.historyMark();
    commands.printWith(s, [a], matte('Plum', '#950051'));
    expect(s.stepsSince(steps)).toBe(0);
    commands.setLocked(s, [a], true);
    expect(() => commands.printWith(s, [a], matte('Lemon', '#F7D959'))).toThrow(/locked/);
    expect(() => commands.clearFilaments(s)).toThrow(/locked/);
  });
});
