import { bladeCheckDefaults, cutterDefaults } from '@charm-studio/defaults';
import { defaultCutterSettings, defaultStampSettings } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { bladeIssues, debossStamp, difference, measureBlade, normalize, rect, silhouetteCutter, soundOutlines, stampBacking, totalArea, type Region, type StampParams, type Vec2 } from '../src';

const settings = defaultCutterSettings(), { clearanceMm, cuttingEdgeMm, baseWallMm, lipExtensionMm } = settings;
/** A block with a slit 12 mm deep; `mm` is left between the two sides of the bore. */
const slit = (mm: number, turn = 0): Region[] => {
  const w = mm + 2 * clearanceMm + 0.01, c = Math.cos(turn), s = Math.sin(turn);
  return difference([rect(-20, -20, 20, 20)], [rect(-w / 2, 8, w / 2, 21)]).map((g) => ({ outer: g.outer.map(([x, y]): Vec2 => [x * c - y * s, x * s + y * c]), holes: [] }));
};
// The older profile leaves the slits in place so the independent check can measure them.
const old = { ...settings, standard: 'R23.3-P1' as const };
const measure = (stamp: Region[], p = settings) => measureBlade(silhouetteCutter(stamp, p).solids, p);

describe('the finished cutter is measured', () => {
  it.each([[0.005, 0], [0.0212, 0], [0.039, 0], [0.0212, 0.4], [0.0212, 1.1]])('a wall of %f mm (turned %f) is found, with its place and its length', (mm, turn) => {
    if (mm >= 0.02) expect(measure(slit(mm, turn)).blade).toEqual([]);
    const { blade } = measure(slit(mm, turn), old);
    expect(blade).toHaveLength(1);
    expect(blade[0]!.leastMm).toBeCloseTo(mm, 2);
    expect(blade[0]!.lengthMm).toBeGreaterThan(11);
    // In the middle of the slit, which runs from 8 to 20 mm.
    const [x, y] = blade[0]!.at, up = -x * Math.sin(turn) + y * Math.cos(turn), aside = x * Math.cos(turn) + y * Math.sin(turn);
    expect(Math.abs(aside)).toBeLessThan(0.02);
    expect(up).toBeGreaterThan(7);
    expect(up).toBeLessThan(21);
  });
  it.each([
    ['at the cutting edge', 2 * cuttingEdgeMm], ['at the foot of the walls', 2 * baseWallMm], ['at the lip', 2 * (baseWallMm + lipExtensionMm)],
  ])('a slot of 0.02 mm %s is found', (_, walls) => {
    expect(measure(slit(walls + 0.0212)).slots).toEqual([]);
    const { blade, slots } = measure(slit(walls + 0.0212), old);
    expect(blade).toEqual([]);
    expect(slots).toHaveLength(1);
    expect(slots[0]!.leastMm).toBeLessThan(0.05);
  });
  it('says nothing of a plain cookie, of a notch, and of a slit with room for its walls', () => {
    const heart = normalize([rect(-14, -14, 14, 14), { outer: Array.from({ length: 90 }, (_, i): Vec2 => [14 + 14 * Math.cos(i * Math.PI / 45), 14 * Math.sin(i * Math.PI / 45)]), holes: [] }, { outer: Array.from({ length: 90 }, (_, i): Vec2 => [14 * Math.cos(i * Math.PI / 45), 14 + 14 * Math.sin(i * Math.PI / 45)]), holes: [] }]);
    for (const stamp of [[rect(-20, -20, 20, 20)], heart, slit(cuttingEdgeMm + 0.05), slit(2 * cuttingEdgeMm + cutterDefaults.minBladeGapMm + 0.05), slit(14)]) expect(measure(stamp)).toEqual({ blade: [], slots: [] });
  });
  it('leaves the pointed end of an inside corner alone, also between two round sides, and closes a gap that is a hair wide in the middle', () => {
    /** Two round lobes on a block, `mm` apart where they are nearest; their centres lie at the height of the block's edge or above it. */
    const lobes = (mm: number, up: number) => normalize([rect(-20, -20, 20, 0), ...[-1, 1].map((s): Region => ({ outer: Array.from({ length: 180 }, (_, i): Vec2 => [s * (8 + clearanceMm + mm / 2) + 8 * Math.cos((i * Math.PI) / 90), up + 8 * Math.sin((i * Math.PI) / 90)]), holes: [] }))]);
    expect(measure(lobes(-0.6, 9)).blade).toEqual([]);
    expect(measure(lobes(0.03, 9)).blade).toEqual([]);
  });
  it('a valley over a slot that was closed at the foot of the walls is no slot', () => {
    const { slots } = measure(slit(2 * baseWallMm + 0.3));
    expect(slots).toEqual([]);
  });
  it('allows no more than the set tolerance', () => {
    expect(measure(slit(cuttingEdgeMm - bladeCheckDefaults.toleranceMm - 0.01), old).blade).toHaveLength(1);
    expect(measure(slit(cuttingEdgeMm - bladeCheckDefaults.toleranceMm + 0.01), old).blade).toEqual([]);
  });
  it('stops a set of the current standard, and warns about one that is older', () => {
    const found = measure(slit(0.0212), old);
    expect(bladeIssues(found, cuttingEdgeMm, true)).toMatchObject([{ severity: 'error', code: 'cutter-blade-thin', at: [found.blade[0]!.at] }]);
    expect(bladeIssues(found, cuttingEdgeMm, true)[0]!.message).toContain('only about 0.02 mm thick');
    expect(bladeIssues(found, cuttingEdgeMm, false)[0]!.severity).toBe('warning');
  });
});

const params: StampParams = { ...defaultStampSettings(), recess: null, backingShape: null };
const ring = (x0: number, y0: number, x1: number, y1: number) => [...rect(x0, y0, x1, y1).outer].reverse();
it('the holes of a letter go down to the plate and not through it', () => {
  const eight: Region[] = [{ outer: rect(-20, -20, 20, 20).outer, holes: [ring(-5, 5, 5, 13), ring(-5, -13, 5, -5)] }];
  const { solids, backing, detailTop } = debossStamp(eight, eight, params);
  expect(backing).toHaveLength(1);
  expect(backing[0]!.holes).toEqual([]);
  // The raised letter keeps both, and the underside of the plate is whole.
  expect(detailTop[0]!.holes).toHaveLength(2);
  expect(solids[0]!.faces.filter((f) => f.outer.every((p) => p[2] === 0)).map((f) => f.holes.length)).toEqual([0]);
  // Sets from before the current standards stay as they were.
  expect(stampBacking(eight, eight, { ...params, openPlate: true })[0]!.holes).toHaveLength(2);
});

describe('small artwork beside a deeper piece', () => {
  const stamp = (gap: number, size: number, cache?: Parameters<typeof debossStamp>[3]) => debossStamp([rect(-5, -5, 5, 5), rect(5 + gap, 0, 5 + gap + size, size)], [rect(-12, -12, 12, 12)], { ...params, mirror: true, detailHeights: [3, 2] }, cache);
  it('is told when nothing is left of it, with the place on the stamp', () => {
    const { issues, detailTop } = stamp(0.05, 0.18);
    expect(detailTop).toHaveLength(1);
    const said = issues.filter((i) => i.code === 'detail-lost');
    expect(said).toMatchObject([{ severity: 'warning' }]);
    expect(said[0]!.message).toContain('(5.1, 0.1) mm');
    expect(said[0]!.at![0]![0]).toBeCloseTo(-5.14, 2);
  });
  it('is told again when nothing changed since', () => {
    const cache = { pieces: new Map() };
    expect(stamp(0.05, 0.18, cache).issues.filter((i) => i.code === 'detail-lost')).toHaveLength(1);
    expect(stamp(0.05, 0.18, cache).issues.filter((i) => i.code === 'detail-lost')).toHaveLength(1);
  });
  it('is not mentioned when it stays', () => expect(stamp(1, 1).issues.some((i) => i.code === 'detail-lost')).toBe(false));
});

describe('outlines that run over themselves', () => {
  const square = rect(-5, -5, 5, 5).outer, plate = [rect(-12, -12, 12, 12)];
  const twice: Region[] = [{ outer: [...square, ...square], holes: [] }];
  const across = (r: Region[]) => { const xs = r.flatMap((g) => g.outer.map((p) => p[0])); return Math.max(...xs) - Math.min(...xs); };
  it('drawn twice, it is as large as drawn once', () => {
    const { detailTop, issues } = debossStamp(twice, plate, params);
    expect(across(detailTop)).toBeCloseTo(10, 4);
    expect(totalArea(detailTop)).toBeCloseTo(100, 3);
    expect(issues.some((i) => i.code === 'outline-crosses')).toBe(false);
    expect(stampBacking(twice, twice, params)).toEqual(stampBacking([rect(-5, -5, 5, 5)], [rect(-5, -5, 5, 5)], params));
  });
  it('crossed, it is made clean and told with its place', () => {
    const bow: Region[] = [{ outer: [[-8, -4], [8, 6], [8, -6], [-8, 4]].reverse() as Vec2[], holes: [] }];
    const { detailTop, issues } = debossStamp(bow, plate, { ...params, mirror: false });
    expect(soundOutlines(detailTop).crossed).toEqual([]);
    expect(issues.filter((i) => i.code === 'outline-crosses')).toMatchObject([{ severity: 'warning' }]);
    expect(Math.abs(soundOutlines(bow).crossed[0]![0] + 1.6)).toBeLessThan(0.01);
  });
  it('each piece keeps its own depth, and sound artwork stays the same object', () => {
    const art = [...twice, rect(7, -1, 9, 1)];
    expect(soundOutlines(art).of).toEqual([0, 1]);
    expect(debossStamp([rect(7, -1, 9, 1), ...twice], plate, { ...params, detailHeights: [2, 3] }).sizeMm.height).toBe(params.backingMm + 3);
    const good = [rect(0, 0, 4, 4)];
    expect(soundOutlines(good).regions).toBe(good);
  });
});
