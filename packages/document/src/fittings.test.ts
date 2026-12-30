/** Seats for bearings, screw posts, knobs and hinges as numbers (W-86): every size fits, what cannot be made is said in words, and a design keeps them. */
import { describe, expect, it } from 'vitest';
import { BEARING_SIZES, fittingDefaults as F, HINGE_PINS, SHAFTS } from '@charm-studio/defaults';
import { bore, chosen, commands, createProject, DocumentStore, firstChoice, hingeMeasures, hingeOf, holeProfile, knobArcs, knobFor, knobOf, knobRim, mechName, mechSize, mouthMm, parseProject, pinHoleMm, pinOf, postOf, postSizes, serializeProject, validateHole, validateMechanical, type FittingPart, type HardwareHole } from './index';

const wrong = (p: FittingPart, patch: object): string | null => validateMechanical({ ...p, ...patch });

describe('seats for bearings', () => {
  it('fit every bearing: room round it, a ledge for its outer ring only, and a way for the shaft', () => {
    for (const size of BEARING_SIZES) for (const fit of ['close', 'normal'] as const) {
      const b = F.bearings[size], h = chosen(firstChoice('bearing'), { size, fit });
      expect(h.topMm).toBeCloseTo(b.outer + F.print.seatRoomMm[fit], 6);
      expect(h.topDeepMm).toBe(b.high);
      expect(h.depthMm).toBeNull();
      // The ledge is there, and ends well before the ring that turns with the shaft.
      expect(h.holeMm).toBeLessThan(b.outer - 1);
      expect(h.holeMm).toBeGreaterThan((b.inner + b.outer) / 2);
      expect(validateHole({ ...h, own: false, point: [0, 0, 0], normal: [0, 0, 1], turnDeg: 0 })).toBeNull();
    }
    // NSK and JIS: the opening behind these is at most so wide.
    for (const [size, most] of [['6000', 23.5], ['6001', 25.5], ['6002', 29.5]] as const) expect(chosen(firstChoice('bearing'), { size }).holeMm).toBeLessThanOrEqual(most);
  });
  it('open a little at the mouth, and rest on a flat ledge', () => {
    const h = chosen(firstChoice('bearing'), {}), p = holeProfile(h, 1, 20);
    expect(h.size).toBe('608');
    expect(p).toEqual([[0, 1], [11.525, 1], [11.525, 0], [11.125, -0.4], [11.125, -7], [9.25, -7], [9.25, -20], [0, -20]]);
    expect(mouthMm(h)).toBeCloseTo(11.525, 6);
  });
});

describe('screw posts', () => {
  it('are valid in every size, with the wall of the design guides', () => {
    for (const hold of ['insert', 'tapped', 'through'] as const) for (const size of postSizes(hold)) {
      const p = postOf(hold, size);
      expect(validateMechanical(p), `${hold} ${size}`).toBeNull();
      expect(p.highMm).toBeGreaterThanOrEqual(p.hole.depthMm ?? 0);
    }
    expect(postOf('insert', 'M3')).toMatchObject({ wideMm: 9.2, highMm: 10, ribs: 4 });
    expect(mechName(postOf())).toBe('Screw post M3 × 10');
    expect(mechName(postOf('through', 'M4', { highMm: 25 }))).toBe('Spacer M4 × 25');
  });
  it('say what cannot be made', () => {
    expect(wrong(postOf(), { highMm: 5 })).toMatch(/at least/);
    expect(wrong(postOf(), { wideMm: 5 })).toMatch(/wall is too thin/);
    expect(wrong(postOf(), { ribs: 7 })).toBeTruthy();
    expect(wrong(postOf(), { hole: bore('nut', 'M3') })).toBeTruthy();
    expect(wrong(postOf(), { hole: null })).toBeTruthy();
  });
});

describe('knobs', () => {
  it('are valid for every screw and shaft', () => {
    for (const shape of ['star', 'round'] as const) {
      for (const size of ['M3', 'M4', 'M5', 'M6'] as const) for (const hold of ['insert', 'nut'] as const) expect(validateMechanical(knobOf(shape, hold, size)), `${shape} ${hold} ${size}`).toBeNull();
      for (const shaftMm of SHAFTS) for (const flat of [true, false]) expect(validateMechanical(knobFor(knobOf(shape), { shaftMm, flat })), `${shape} ${shaftMm}`).toBeNull();
    }
    expect(wrong(knobOf(), { wideMm: 14 })).toMatch(/neck/i);
    expect(wrong(knobOf(), { shaft: { holeMm: 5, flatMm: 0, deepMm: 5 } })).toBeTruthy();
    expect(wrong(knobOf(), { hole: null })).toBeTruthy();
  });
  it('have a rim of arcs that run into each other without a corner', () => {
    for (const shape of ['star', 'round'] as const) for (const wideMm of [15, 30, 80]) {
      const p = { ...knobOf(shape), wideMm }, arcs = knobArcs(p), { lobe, at } = knobRim(p);
      expect(at + lobe).toBeCloseTo(wideMm / 2, 9);
      arcs.forEach((a, i) => { const b = arcs[(i + 1) % arcs.length]!; expect(Math.hypot(a.to[0] - b.from[0], a.to[1] - b.from[1])).toBeLessThan(1e-9); });
      // Middles of a lobe and of the gap beside it, and the place where they touch, lie on one line.
      const { gap, gapAt, many } = knobRim(p), q = [gapAt * Math.cos(Math.PI / many), gapAt * Math.sin(Math.PI / many)] as const;
      expect(Math.hypot(q[0] - at, q[1])).toBeCloseTo(lobe + gap, 9);
    }
  });
});

describe('hinges', () => {
  it('have knuckles of both halves side by side with room between them', () => {
    for (const knuckles of [3, 5, 7]) {
      const a = hingeMeasures(hingeOf({ knuckles })), b = hingeMeasures(hingeOf({ knuckles, half: 'inner' })), all = [...a.own, ...b.own].sort((p, q) => p[0] - q[0]);
      expect(all.length).toBe(knuckles);
      expect(all[0]![0]).toBeCloseTo(-20, 9);
      expect(all[knuckles - 1]![1]).toBeCloseTo(20, 9);
      for (let i = 1; i < all.length; i++) expect(all[i]![0] - all[i - 1]![1]).toBeCloseTo(F.print.kneeMm, 9);
    }
    for (const pin of HINGE_PINS) { const p = hingeOf({ pinMm: pinHoleMm(pin) }); expect(pinOf(p)).toBe(pin); }
    expect(validateMechanical(hingeOf())).toBeNull();
    expect(validateMechanical(hingeOf({ half: 'inner', knuckles: 5, longMm: 60, hole: null }))).toBeNull();
    expect(mechSize(hingeOf()).map((v) => Math.round(v * 1000) / 1000)).toEqual([23.7, 40, 7.4]);
  });
  it('say what cannot be made', () => {
    expect(wrong(hingeOf(), { knuckles: 4 })).toMatch(/odd/);
    expect(wrong(hingeOf(), { thickMm: 5 })).toMatch(/does not close/);
    expect(wrong(hingeOf(), { leafMm: 6 })).toMatch(/leaf must be/i);
    expect(wrong(hingeOf(), { leafMm: 9 })).toMatch(/too small for these screws/);
    expect(wrong(hingeOf(), { thickMm: 1.5 })).toMatch(/too thin/);
    expect(wrong(hingeOf(), { longMm: 11 })).toMatch(/at least 12 mm long/);
  });
});

describe('a design with them', () => {
  it('is written as schema 35, opens again the same, and one without them as before', () => {
    for (const part of [postOf(), knobOf('round', 'shaft'), hingeOf()]) {
      const store = new DocumentStore(createProject('x')), id = commands.addMechanical(store, { part, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [false, false, false] } });
      const text = serializeProject(store.project);
      expect(JSON.parse(text).schemaVersion).toBe(35);
      expect(parseProject(text).nodes[id]).toMatchObject({ kind: 'mechanical', part });
    }
  });
  it('refuses a broken one', () => {
    const h: HardwareHole = { ...chosen(firstChoice('bearing'), {}), own: false, point: [0, 0, 0], normal: [0, 0, 1], turnDeg: 0 };
    expect(validateHole({ ...h, topMm: 5 })).toMatch(/bearing must be wider/);
    expect(validateHole({ ...h, size: 'M3' })).toBeTruthy();
    expect(validateHole({ ...h, type: 'through' })).toBeTruthy();
  });
});
