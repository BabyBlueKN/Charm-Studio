/** Holes for hardware in a design: the numbers a size stands for, what is refused, and saving. */
import { describe, expect, it } from 'vitest';
import { HARDWARE_SIZES, INSERT_SIZES, mechanicalDefaults as D } from '@charm-studio/defaults';
import { chosen, commands, createProject, CURRENT_SCHEMA_VERSION, defaultFeature, DocumentStore, firstChoice, holeProfile, HOLE_SIZES, HOLE_TYPES, migrations, nutShape, parseProject, serializeProject, sinkDeep, smaller, validateHole, type HardwareHole } from './index';

const at = { own: false, point: [0, 0, 20] as [number, number, number], normal: [0, 0, 1] as [number, number, number], turnDeg: 0 };
const hole = (more: Partial<HardwareHole> = {}): HardwareHole => ({ ...chosen(firstChoice('insert'), {}), ...at, ...more });

describe('the numbers of a hole', () => {
  it('every kind in every size is a sound hole, and grows with the size', () => {
    for (const type of HOLE_TYPES) {
      let was = 0;
      for (const size of HOLE_SIZES[type]) for (const fit of ['close', 'normal'] as const) for (const nut of ['hex', 'square'] as const) for (const nutFrom of ['face', 'side'] as const) {
        const c = chosen(firstChoice(type, size), { fit, nut, nutFrom });
        expect(validateHole({ ...c, ...at }), `${type} ${size}`).toBeNull();
        const profile = holeProfile(c, 1, 50);
        for (let i = 1; i < profile.length; i++) expect(profile[i]![1]).toBeLessThanOrEqual(profile[i - 1]![1]);
        if (fit === 'close') continue;
        if (type !== 'bearing') expect(c.holeMm).toBeGreaterThanOrEqual(was);
        was = c.holeMm;
      }
    }
  });
  it('a screw fits through, its head goes in, and one that cuts its own thread finds plastic', () => {
    for (const size of HARDWARE_SIZES) {
      const wide = Number(size.slice(1)), n = (type: (typeof HOLE_TYPES)[number]) => chosen(firstChoice(type, size), {});
      expect(D.through[size].close).toBeGreaterThan(wide);
      expect(D.through[size].normal).toBeGreaterThan(D.through[size].close);
      expect(n('counterbored').topMm).toBeGreaterThan(D.heads[size].socket.wide);
      expect(n('counterbored').topDeepMm).toBeGreaterThan(D.heads[size].socket.high);
      expect(sinkDeep(n('countersunk'))).toBeCloseTo((n('countersunk').topMm - n('countersunk').holeMm) / 2, 6); // 90 degrees
      expect(n('nut').topMm).toBeGreaterThan(D.nuts[size].hex.flats);
    }
    for (const size of INSERT_SIZES) {
      const wide = Number(size.slice(1)), n = (type: (typeof HOLE_TYPES)[number]) => chosen(firstChoice(type, size), {});
      expect(n('tapped').holeMm).toBeLessThan(wide);
      expect(n('tapped').holeMm).toBeGreaterThan(wide - 1.0825 * D.pitch[size]);
      expect(n('insert').holeMm).toBeLessThan(D.inserts[size].outer); // the insert melts its way in
      expect(n('insert').depthMm! - n('insert').insertMm).toBeCloseTo(2 * D.pitch[size], 6);
    }
  });
  it('another size keeps the kind of insert, and typed numbers go when a size is chosen', () => {
    const long = firstChoice('insert', 'M3'), short = { ...long, insertMm: D.inserts.M3.lengths[1]! };
    expect(chosen(long, { size: 'M5' }).insertMm).toBe(D.inserts.M5.lengths[0]);
    expect(chosen(short, { size: 'M5' }).insertMm).toBe(D.inserts.M5.lengths[1]);
    expect(chosen({ ...long, holeMm: 9 } as HardwareHole, { size: 'M3' }).holeMm).toBe(D.inserts.M3.hole);
    expect([smaller('M3'), smaller('M2'), smaller('M8', 'threaded'), smaller('M6', 'threaded')]).toEqual(['M2.5', null, 'M6', null]);
    // Each kind only in the sizes it comes in; a kind without M3 begins with its own.
    for (const type of HOLE_TYPES) { expect(HOLE_SIZES[type]).toContain(firstChoice(type).size); for (const size of HOLE_SIZES[type]) expect(validateHole(hole(chosen(firstChoice(type, size), {}))), `${type} ${size}`).toBeNull(); }
    expect(validateHole(hole({ ...chosen(firstChoice('threaded'), {}), roomMm: 0.6 }))).toMatch(/nothing left to hold/);
    expect(validateHole(hole({ ...chosen(firstChoice('insert'), {}), size: 'M8' }))).toBe('A hole is invalid.');
  });
  it('the slot of a nut from the side is as wide as the nut and lies under the face', () => {
    const h = chosen(firstChoice('nut'), { nutFrom: 'side' }), { ring, top, bottom } = nutShape(h, 0, 30)!;
    expect(Math.max(...ring.map((p) => p[1])) - Math.min(...ring.map((p) => p[1]))).toBeCloseTo(h.topMm, 6);
    expect(Math.max(...ring.map((p) => p[0]))).toBe(30);
    expect([top, bottom]).toEqual([-h.atMm, -h.atMm - h.topDeepMm]);
  });
  it('says in words what cannot be made', () => {
    expect(validateHole(hole({ holeMm: 0.1 }))).toMatch(/mm wide/);
    expect(validateHole(hole({ depthMm: 0.6, leadMm: 0.8 }))).toMatch(/deeper than/);
    expect(validateHole(hole({ taperDeg: D.limits.taperDeg[1], holeMm: 1, depthMm: 40 }))).toMatch(/too narrow/);
    expect(validateHole(hole({ ...chosen(firstChoice('counterbored'), {}), topMm: 2 }))).toMatch(/wider than the hole/);
    for (const bad of [null, {}, hole({ normal: [0, 0, 2] }), hole({ point: [NaN, 0, 0] }), hole({ size: 'M7' as never })]) expect(validateHole(bad)).toBe('A hole is invalid.');
  });
});

describe('a hole in a design', () => {
  it('is a step of the part: one undo, saved and opened the same; a design without one is written as before', () => {
    const s = new DocumentStore(createProject('Holes')), id = commands.addPrimitive(s, 'box'), without = JSON.parse(serializeProject(s.project)).schemaVersion as number;
    expect(without).toBeLessThan(CURRENT_SCHEMA_VERSION);
    const f = commands.addFeature(s, id, { kind: 'hardware', ...hole() });
    expect(s.project.nodes[id]!.features).toHaveLength(1);
    commands.updateFeature(s, id, f, { ...chosen(firstChoice('insert', 'M4'), {}) });
    expect(s.project.nodes[id]!.features![0]).toMatchObject({ kind: 'hardware', size: 'M4', holeMm: D.inserts.M4.hole });
    expect(() => commands.updateFeature(s, id, f, { holeMm: 500 })).toThrow(/mm wide/);
    const text = serializeProject(s.project);
    expect(JSON.parse(text).schemaVersion).toBe(32);
    expect(parseProject(text).nodes[id]!.features).toEqual(s.project.nodes[id]!.features);
    // An app that knows only the holes of before cannot read these two.
    for (const late of [chosen(firstChoice('threaded'), {}), chosen(firstChoice('through', 'M10'), {})]) {
      commands.updateFeature(s, id, f, late);
      expect(JSON.parse(serializeProject(s.project)).schemaVersion).toBe(33);
      s.undo();
    }
    s.undo(); s.undo();
    expect(s.project.nodes[id]!.features ?? []).toEqual([]);
  });
  it('a design of the version before opens as it was, and a damaged hole is refused', () => {
    const s = new DocumentStore(createProject('Old')), id = commands.addPrimitive(s, 'box');
    commands.addFeature(s, id, defaultFeature('fillet'));
    const old = JSON.parse(serializeProject(s.project)) as { schemaVersion: number; project: Parameters<(typeof migrations)[number]>[0] };
    expect(migrations[31]!(structuredClone(old.project))).toEqual({ ...old.project, schemaVersion: 32 });
    expect(parseProject(JSON.stringify({ ...old, schemaVersion: 31 })).nodes[id]!.features).toEqual(s.project.nodes[id]!.features);
    commands.addFeature(s, id, { kind: 'hardware', ...hole() });
    const bad = JSON.parse(serializeProject(s.project)); bad.project.nodes[id].features[1].normal = [0, 0, 0];
    expect(() => parseProject(JSON.stringify(bad))).toThrow();
  });
});
