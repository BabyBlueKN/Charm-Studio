/** Gears as numbers (W-86): the known sizes come out, small ones get stronger feet, pairs that do not go together say why, and a design keeps them. */
import { describe, expect, it } from 'vitest';
import { GEAR_MODULES, SHAFTS } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, gearFine, gearFor, gearMeasures, gearName, gearOf, gearOutline, gearPair, gearUndercut, gearWall, GEAR_HOLES, hubFor, holeFor, mechBox, outlinePoints, parseProject, serializeProject, shiftFor, validateGear, type GearHole, type GearPart, type MechanicalNode } from './index';

const at = { position: [0, 0, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], mirror: [false, false, false] as [boolean, boolean, boolean] };
const apart = (a: GearPart, b: GearPart): number => { const p = gearPair(a, b); if (typeof p === 'string') throw new Error(p); return p.apartMm; };

describe('the numbers of gears', () => {
  it('module 2 with 20 teeth has the sizes of every table, and stands 60 mm from one with 40', () => {
    const p = gearOf('wheel', { teeth: 20 }), g = gearMeasures(p);
    expect([g.pitch, g.tip, g.foot]).toEqual([20, 22, 17.5]);
    expect(g.base).toBeCloseTo(20 * Math.cos(Math.PI / 9), 12);
    expect(apart(p, gearFor(p, 'wheel', 40))).toBeCloseTo(60, 9);
    expect(apart(p, gearFor(p, 'ring', 48))).toBeCloseTo(28, 9);
    expect(apart(p, gearFor(p, 'rack', 12))).toBeCloseTo(20, 9);
    // Slanted ones keep the module square to the tooth, so they are a little wider.
    expect(apart(gearOf('wheel', { slant: 'slanted' }), gearFor(gearOf('wheel', { slant: 'slanted' }), 'wheel', 40))).toBeCloseTo(60 / Math.cos(Math.PI / 9), 9);
  });
  it('the teeth are as thick on their rolling circle as half a step, less the room', () => {
    const p = gearOf('wheel', { roomMm: 0 }), thick = (q: GearPart): number => { const pts = outlinePoints(gearOutline(q), 60), r = gearMeasures(q).pitch, a = pts.findIndex((v, i) => i > 0 && Math.hypot(...v) < r && Math.hypot(...pts[i - 1]!) >= r); const [u, v] = [pts[a - 1]!, pts[a]!], k = (Math.hypot(...u) - r) / (Math.hypot(...u) - Math.hypot(...v)); return 2 * r * Math.atan2(u[1] + k * (v[1] - u[1]), u[0] + k * (v[0] - u[0])); };
    expect(thick(p)).toBeCloseTo(Math.PI, 3);
    expect(thick({ ...p, roomMm: 0.05 })).toBeCloseTo(Math.PI - 0.1 / Math.cos(Math.PI / 9), 3);
  });
  it('teeth of a small gear stand out so far that their feet stay whole; without that it says so', () => {
    for (let z = 8; z <= 40; z++) expect(gearUndercut(gearOf('wheel', { teeth: z, hole: 'none' })), `${z}`).toBe(false);
    expect([10, 12, 14].map((teeth) => gearUndercut(gearOf('wheel', { teeth, shift: 0 })))).toEqual([true, true, true]);
    expect([shiftFor(8), shiftFor(17), shiftFor(60)]).toEqual([0.532, 0, 0]);
  });
  it('every usual gear can be made, and no line of its outline is longer than a tooth', () => {
    for (const moduleMm of GEAR_MODULES) for (const teeth of [8, 13, 17, 40]) for (const slant of ['straight', 'slanted', 'arrow'] as const) {
      const p = gearOf('wheel', { moduleMm, teeth, slant, hole: 'none', roomMm: Math.min(0.05, 0.1 * moduleMm) });
      expect(validateGear(p), `${moduleMm} ${teeth} ${slant}`).toBeNull();
      const pts = outlinePoints(gearOutline(p));
      for (const [i, q] of pts.entries()) if (i) expect(Math.hypot(q[0] - pts[i - 1]![0], q[1] - pts[i - 1]![1])).toBeLessThan(1.6 * moduleMm);
      expect(Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1])).toBeLessThan(1e-6);
    }
    for (const s of SHAFTS) for (const h of Object.keys(GEAR_HOLES) as GearHole[]) {
      const p = gearOf('wheel', { teeth: 30, ...holeFor(h, s) });
      expect(validateGear(h === 'none' ? p : { ...p, ...hubFor(p, true) }), `${s} ${h}`).toBeNull();
      if (h !== 'none') expect(gearWall(p)).toBeGreaterThan(5);
    }
    // A key only where the list has one.
    expect(holeFor('key', 5).hole).toBe('round');
    expect(holeFor('key', 8)).toMatchObject({ hole: 'key', holeMm: 8.2, keyMm: 2.2, keyDeepMm: 1 });
    expect(holeFor('flat', 5)).toMatchObject({ holeMm: 5.2, flatMm: 4.7 });
  });
  it('says in words what cannot be made, and which do not go together', () => {
    const p = gearOf('wheel');
    for (const [patch, words] of [[{ teeth: 7 }, /number of teeth/], [{ teeth: 20.5 }, /number of teeth/], [{ moduleMm: 20 }, /tooth size/], [{ holeMm: 34 }, /too wide/], [{ roomMm: 0.4 }, /room/], [{ teeth: 200, moduleMm: 5 }, /mm wide/], [{ hole: 'flat', flatMm: 2 }, /flat side/], [{ screwMm: 3 }, /collar/], [{ hubHighMm: 5, hubMm: 4 }, /collar/]] as [Partial<GearPart>, RegExp][]) expect(validateGear({ ...p, ...patch })).toMatch(words);
    expect(gearPair(p, gearOf('wheel', { moduleMm: 3 }))).toMatch(/tooth size/);
    expect(gearPair(gearOf('wheel', { slant: 'slanted' }), gearOf('wheel', { slant: 'slanted' }))).toMatch(/lean/);
    expect(gearPair(p, gearOf('ring', { teeth: 29 }))).toMatch(/10 teeth more/);
    expect(gearPair(gearOf('wheel', { teeth: 12 }), gearOf('ring'))).toMatch(/another number/);
    expect(gearPair(gearOf('ring'), gearOf('rack'))).toMatch(/wheel/);
  });
});
describe('a gear in a design', () => {
  it('is named by what it is, saved as schema 34 and opened the same; a damaged one is refused', () => {
    const s = new DocumentStore(createProject()), id = commands.addMechanical(s, { part: gearOf('wheel'), transform: at }), n = (): MechanicalNode => s.project.nodes[id] as MechanicalNode;
    expect(n().name).toBe('Gear, 20 teeth');
    commands.updateMechanical(s, id, gearFor(gearOf('wheel'), 'ring', 48));
    expect(n().name).toBe(gearName(n().part as GearPart));
    const text = serializeProject(s.project);
    expect(JSON.parse(text).schemaVersion).toBe(34);
    expect(parseProject(text).nodes[id]).toEqual(n());
    expect(() => parseProject(text.replace('"teeth":48', '"teeth":4').replace('"teeth": 48', '"teeth": 4'))).toThrow();
  });
  it('knows where its middle is: a bar lies beside its rolling line', () => {
    const { size, middle } = mechBox(gearOf('rack', { teeth: 5 }));
    expect(size).toEqual([expect.closeTo(10 * Math.PI, 6), expect.closeTo(2 + 2.5 + 5, 6), 8]);
    expect(middle).toEqual([expect.closeTo(Math.PI, 6), expect.closeTo((2 - 7.5) / 2, 6), 4]);
  });
  it('whether teeth are too fine follows the nozzle in the printer', () => {
    const wheel = (moduleMm: number): GearPart => ({ ...gearOf('wheel'), moduleMm });
    expect([0.2, 0.4, 0.6].map((nozzle) => gearFine(wheel(1), nozzle))).toEqual([false, true, true]);
    expect([0.4, 0.6].map((nozzle) => gearFine(wheel(2), nozzle))).toEqual([false, true]);
  });
});
