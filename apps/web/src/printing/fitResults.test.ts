import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fitsFile, joinFits, newerFits, readFits, testedGap } from '../state/joinLists';
import { takeFits, fitFor, fitList, fitOf, FITS_KEY, keepFit, useFits } from './fitResults';

const box = new Map<string, string>(), A1 = { printerId: 'N2S', nozzleMm: 0.4, productId: 'GFA10' };
beforeEach(() => {
  // Each tap is later than the one before, also on a fast computer.
  let t = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => (t += 1000));
  box.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) });
  useFits.setState({ all: new Map() });
});
const all = () => useFits.getState().all;

describe('which test is offered for a connector', () => {
  const now = { printerId: 'N2S', nozzleMm: 0.4, productIds: ['GFA10'] };
  it('ranks filaments by the row used for this peg', () => {
    const b = { ...A1, productId: 'GFA05' }, both = { ...now, productIds: [A1.productId, b.productId] };
    keepFit(A1, { peg: 0.10 });
    keepFit(b, { peg: 0.20 });
    keepFit(A1, { peg: 0.10, lying: { peg: 0.25 } });
    const saved = readFits(fitsFile(all().values()))!;
    expect(fitFor(saved, both, 'peg').fit?.gaps.peg).toBe(0.20);
    expect(fitFor(saved, both, 'peg', true).fit?.gaps.lying?.peg).toBe(0.25);
    expect(fitOf(saved, b)?.times).toBeUndefined();
  });
  it('keeps missing rows removed when an early combined test meets an older copy', () => {
    const read = (gaps: object, at: number) => readFits({ format: 'charm-studio-fit-tests', version: 2, tests: [{ ...A1, gaps, at }], removed: [] })!;
    const old = read({ peg: 0.1, lying: { peg: 0.2 } }, 1);
    for (const gaps of [{ lying: { peg: 0.25 } }, { peg: 0.25 }]) {
      const newer = read(gaps, 2);
      expect(fitOf(newer, A1)?.times).toEqual({ standing: 2, lying: 2 });
      expect(joinFits(old.values(), newer.values())).toEqual(newer);
      expect(joinFits(newer.values(), old.values())).toEqual(newer);
    }
  });
  it('reads standing-only version 1, saves both rows and validates lying-only results', () => {
    const file = { format: 'charm-studio-fit-tests', version: 1, tests: [{ ...A1, gaps: { pin: 0.12 }, at: 1 }], removed: [] };
    const old = fitOf(readFits(file)!, A1)!.gaps;
    keepFit(A1, { ...old, lying: { pin: 0.24, peg: 0.25 } });
    const saved = JSON.parse(box.get(FITS_KEY)!);
    expect(saved.version).toBe(1);
    expect(saved.tests[0].gaps).toEqual(old);
    saved.tests.push({ ...A1, printerId: 'other', gaps: { peg: 0.2 }, at: 2 });
    box.set(FITS_KEY, JSON.stringify(saved));
    useFits.setState({ all: new Map() });
    const loaded = takeFits(new Map()), gaps = fitOf(loaded, A1)!.gaps;
    expect(testedGap(gaps, 'pin', false)).toBe(0.12);
    expect(gaps.lying?.pin).toBe(0.24);
    expect(fitFor(loaded, now, 'peg').fit).toBeNull();
    expect(fitFor(loaded, now, 'peg', true).fit?.gaps.lying?.peg).toBe(0.25);
    saved.version = 2;
    saved.tests[0].gaps.lying = { pin: -1 };
    expect(readFits(saved)).toBeNull();
    keepFit(A1, { lying: { peg: 0.2 } });
    expect(fitOf(all(), A1)?.gaps).toEqual({ lying: { peg: 0.2 } });
    keepFit(A1, {});
    expect(fitOf(all(), A1)).toBeNull();
  });
  it('moves early combined results off the old key as soon as the page opens', async () => {
    const gaps = { pin: 0.1, lying: { pin: 0.2 } };
    box.set(FITS_KEY, JSON.stringify({ format: 'charm-studio-fit-tests', version: 2, tests: [{ ...A1, gaps, at: 1 }], removed: [] }));
    vi.resetModules();
    const fresh = await import('./fitResults');
    expect(fitOf(fresh.useFits.getState().all, A1)?.gaps).toEqual(gaps);
    expect(JSON.parse(box.get(FITS_KEY)!)).toMatchObject({ version: 1, tests: [{ gaps: { pin: 0.1 } }] });
    vi.resetModules();
    const again = await import('./fitResults');
    expect(fitOf(again.useFits.getState().all, A1)?.gaps).toEqual(gaps);
  });
  it('keeps the two changes and removals on their own clocks across sync', () => {
    keepFit(A1, { peg: 0.1 });
    const base = new Map(box);
    keepFit(A1, { peg: 0.1, lying: { peg: 0.2 } });
    const side = all();
    box.clear();
    base.forEach((v, k) => box.set(k, v));
    keepFit(A1, { peg: 0.3 });
    const up = all();
    const merged = joinFits(up.values(), side.values());
    expect(fitOf(merged, A1)?.gaps).toEqual({ peg: 0.3, lying: { peg: 0.2 } });
    expect(joinFits(side.values(), up.values())).toEqual(merged);
    expect(newerFits(merged, up)).toHaveLength(1);
    expect(newerFits(merged, side)).toHaveLength(1);
    takeFits(readFits(fitsFile(merged.values()))!);
    keepFit(A1, { peg: 0.3 });
    const removed = readFits(fitsFile(all().values()))!;
    expect(fitOf(joinFits(removed.values(), side.values()), A1)?.gaps).toEqual({ peg: 0.3 });
    expect(newerFits(removed, merged)).toHaveLength(1);
  });
  it('rejects a lying taper', () => {
    expect(readFits({ format: 'charm-studio-fit-tests', version: 2, tests: [{ ...A1, at: 1, gaps: { lying: { taper: 0.2 } } }], removed: [] })).toBeNull();
  });
  it('a round pin on its side goes by the pin tested standing up, never by the half-round one', () => {
    keepFit(A1, { pin: 0.1, lying: { pin: 0.2 } });
    expect(testedGap(fitFor(all(), now, 'pin', true).fit!.gaps, 'pin', true)).toBe(0.1);
    keepFit(A1, { lying: { pin: 0.2 } });
    expect(fitFor(all(), now, 'pin', true)).toEqual({ fit: null, other: null });
  });
  it('only the one of the same printer, nozzle and filament; of another there is only a word', () => {
    keepFit(A1, { peg: 0.18 });
    expect(fitFor(all(), now, 'peg').fit?.gaps.peg).toBe(0.18);
    for (const other of [{ ...now, printerId: 'N6' }, { ...now, nozzleMm: 0.2 }, { ...now, productIds: ['GFA00'] }, { ...now, printerId: null }]) {
      const r = fitFor(all(), other, 'peg');
      expect([r.fit, r.other?.productId]).toEqual([null, 'GFA10']);
    }
    // Nothing was tapped for a taper.
    expect(fitFor(all(), now, 'taper')).toEqual({ fit: null, other: null });
  });
  it('while the filament is not known, none; the newest of this printer and nozzle is named', () => {
    keepFit(A1, { peg: 0.18 });
    keepFit({ ...A1, productId: 'GFA05' }, { peg: 0.25 });
    keepFit({ ...A1, nozzleMm: 0.2 }, { peg: 0.1 });
    const r = fitFor(all(), { ...now, productIds: null }, 'peg');
    expect([r.fit, r.other?.gaps.peg]).toEqual([null, 0.25]);
    expect(fitFor(all(), { ...now, productIds: ['GFA00', 'GFA10'] }, 'peg').fit?.gaps.peg).toBe(0.18);
  });
});

describe('keeping a test', () => {
  it('changes it, removes it when nothing is left, and is there again after a reload', () => {
    expect(keepFit(A1, { peg: 0.18, pin: 0.2 })).toBe(true);
    keepFit(A1, { pin: 0.2 });
    expect(fitOf(all(), A1)?.gaps).toEqual({ pin: 0.2 });
    expect(JSON.parse(box.get(FITS_KEY)!)).toMatchObject({ format: 'charm-studio-fit-tests', tests: [{ gaps: { pin: 0.2 } }] });
    keepFit(A1, {});
    expect([fitOf(all(), A1), fitList(all())]).toEqual([null, []]);
    // That it was removed is kept, for the other device.
    expect(JSON.parse(box.get(FITS_KEY)!).removed).toHaveLength(1);
  });
  it('says so when the browser keeps nothing, and still has it until then', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(keepFit(A1, { peg: 0.18 })).toBe(false);
    expect(fitOf(all(), A1)?.gaps.peg).toBe(0.18);
  });
});
