import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { usePrinting } from '../printing/printing';
import { gramsLeft } from './filaments';
import type { Use, UsedSpool } from './needs';
import { addRows, setRow, useStock } from './stock';
import { rowOf } from './known';
import { dropJob, jobId, jobsNow, levelFor, noteJob, plannedFor, plannedOf, printed, takeJobs, useWaiting } from './waiting';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear() });
  vi.stubGlobal('Worker', class { postMessage(): void { /* nothing runs */ } addEventListener(): void { /* nothing runs */ } terminate(): void { /* nothing runs */ } });
});
const product = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, [one, two] = product.colours as [typeof product.colours[0], typeof product.colours[0]];
const of = (c: typeof one): UsedSpool => ({ productId: product.id, vendor: product.vendor, name: product.name, colourName: c.name, hex: c.hex[0]! });
const use = (c: typeof one, grams: number): Use => ({ of: of(c), grams });
const left = (c: typeof one) => { const r = useStock.getState().rows.find((q) => q.item.colour === c.name)!; return [r.item.rolls, gramsLeft(r.item)]; };
const save = (subject: string, uses: Use[], side?: 'stamps' | 'cutters') => noteJob({ subject, name: 'Bunny', about: true, uses }, side);

beforeEach(() => {
  for (const j of useWaiting.getState().jobs) dropJob(j.key);
  usePrinting.setState({ catalog: bambuCatalog, vendors: 'ready' } as never);
  for (const r of useStock.getState().rows) setRow(r.key, { ...r.item, rolls: 1, left: null });
  if (!useStock.getState().rows.length) addRows([rowOf(product, one), rowOf(product, two)]);
});

describe('saved prints that wait', () => {
  it('count each design once, and take off only when printed', () => {
    save('design a', [use(one, 84)]);
    save('design a', [use(one, 90), use(two, 0.01)]);
    save('design b', [use(one, 20)]);
    expect(useWaiting.getState().jobs.map((j) => [j.key, j.item.uses.map((u) => u.grams)])).toEqual(expect.arrayContaining([['design a', [90]], ['design b', [20]]]));
    expect(left(one)).toEqual([1, 1000]);
    // What is in view does not count against itself.
    expect([...plannedFor(useWaiting.getState().jobs, bambuCatalog).values()]).toEqual([110]);
    expect([...plannedFor(useWaiting.getState().jobs, bambuCatalog, { subject: 'design a' }).values()]).toEqual([20]);
    expect(printed('design a')).toMatchObject({ grams: 90, missing: [] });
    expect([left(one), useWaiting.getState().jobs.map((j) => j.key)]).toEqual([[1, 910], ['design b']]);
    // Tapped twice, or on two devices one after the other: once.
    expect(printed('design a')).toBeNull();
  });
  it('a share of it, and all of it back, also after a change by hand', () => {
    save('design a', [use(one, 80), use(two, 40)]);
    const half = printed('design a', 0.5)!;
    expect([left(one), left(two)]).toEqual([[1, 960], [1, 980]]);
    const r = useStock.getState().rows.find((q) => q.item.colour === two.name)!;
    setRow(r.key, { ...r.item, left: 500 });
    half.undo();
    expect([left(one), left(two)]).toEqual([[1, 1000], [1, 520]]);
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
  });
  it('a whole file takes the place of its two sides, and the other way round', () => {
    save('design a', [use(one, 30)], 'stamps');
    save('design a', [use(two, 20)], 'cutters');
    expect(useWaiting.getState().jobs.map((j) => j.item.name).sort()).toEqual(['Bunny, cutters', 'Bunny, stamps']);
    save('design a', [use(one, 50)]);
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
    save('design a', [use(one, 30)], 'stamps');
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a stamps']);
  });
  it('a figure for two printers waits once for each, and both count', () => {
    const N2S = { id: 'N2S', name: 'Bambu Lab A1' }, N6 = { id: 'N6', name: 'Bambu Lab X2D' }, saveFor = (printer: { id: string; name: string }, grams: number) => noteJob({ subject: 'model a', printer, name: 'Bunny', about: true, uses: [{ of: of(one), grams }] });
    // One saved before the printers were told apart.
    save('model a', [use(one, 7)]);
    const old = useWaiting.getState().jobs[0]!;
    saveFor(N2S, 30);
    saveFor(N6, 50);
    const waits = () => Object.fromEntries(useWaiting.getState().jobs.map((j) => [j.item.name, j.item.uses[0]!.grams])), planned = (but: Parameters<typeof plannedFor>[2] = null) => [...plannedFor(useWaiting.getState().jobs, bambuCatalog, but).values()];
    expect(waits()).toEqual({ Bunny: 7, 'Bunny, A1': 30, 'Bunny, X2D': 50 });
    expect(planned()).toEqual([87]);
    saveFor(N2S, 35);
    expect(waits()).toEqual({ Bunny: 7, 'Bunny, A1': 35, 'Bunny, X2D': 50 });
    // Looking at the A1, only its own file is replaced by saving.
    expect(planned({ subject: 'model a', printers: ['N2S'] })).toEqual([57]);
    // Shared over both, all of it on one of them, and before a printer is chosen.
    expect(planned({ subject: 'model a', printers: ['N2S', 'N6'] })).toEqual([7]);
    expect(planned({ subject: 'model a', printers: ['N6'] })).toEqual([42]);
    expect(planned({ subject: 'model a', printers: [] })).toEqual([92]);
    expect([old.key, jobsNow().get('model a')?.item]).toEqual(['model a', old.item]);
    expect(printed(jobId('model a', 'N6'))).toMatchObject({ grams: 50 });
    expect(printed('model a')).toMatchObject({ grams: 7 });
    expect(waits()).toEqual({ 'Bunny, A1': 35 });
  });
  it('keeps how each file stands on its plate under the name that is asked about', () => {
    const N6 = { id: 'N6', name: 'Bambu Lab X2D' }, facts = { printer: 'Bambu Lab X2D', lever: 2.2, heightMm: 30, brim: true, warned: false }, uses = [{ of: of(one), grams: 5 }];
    noteJob({ subject: 'model a', printer: N6, name: 'Bunny', about: true, uses, facts });
    noteJob({ subject: 'model a', printer: { id: 'N6 0.2 mm nozzle', name: 'Bambu Lab X2D, 0.2 mm nozzle' }, name: 'Bunny', about: true, uses, facts: { ...facts, lever: 1.1 } });
    const kept = new Map(JSON.parse(localStorage.getItem('charm-studio:print-facts')!) as [string, typeof facts][]);
    expect(useWaiting.getState().jobs.map((j) => kept.get(j.key)?.lever).sort()).toEqual([1.1, 2.2]);
    expect(kept.get(jobId('model a', 'N6'))).toEqual(facts);
  });
  it('the tiny parts wait beside the rest for the same printer, and a file of all parts takes the place of both', () => {
    const N6 = { id: 'N6', name: 'Bambu Lab X2D' }, tiny = { id: 'N6 0.2 mm nozzle', name: 'Bambu Lab X2D, 0.2 mm nozzle' }, saveFor = (printer: { id: string; name: string }, grams: number) => noteJob({ subject: 'model a', printer, name: 'Bunny', about: true, uses: [{ of: of(one), grams }] });
    const waits = () => Object.fromEntries(useWaiting.getState().jobs.map((j) => [j.item.name, j.item.uses[0]!.grams])), planned = (printers: string[]) => [...plannedFor(useWaiting.getState().jobs, bambuCatalog, { subject: 'model a', printers }).values()];
    for (const _ of [1, 2]) { saveFor(N6, 50); saveFor(tiny, 3); }
    expect(waits()).toEqual({ 'Bunny, X2D': 50, 'Bunny, X2D, 0.2 mm nozzle': 3 });
    expect([planned(['N6']), planned(['N2S'])]).toEqual([[], [53]]);
    saveFor(N6, 54);
    expect(waits()).toEqual({ 'Bunny, X2D': 54 });
  });
  it('says what is not on the list, and takes nothing off for it', () => {
    const other = { ...of(one), productId: null, name: 'PLA Elsewhere' };
    save('design a', [{ of: other, grams: 12 }]);
    expect(levelFor(other, 12, 12, bambuCatalog, plannedOf([], bambuCatalog, null))).toBeNull();
    expect(printed('design a')).toMatchObject({ grams: 0, missing: [{ of: { name: 'PLA Elsewhere' }, grams: 12 }] });
    expect(left(one)).toEqual([1, 1000]);
  });
  it('are the same on both devices: printed on one, gone on the other', () => {
    const now = Date.now() + 60_000;
    vi.useFakeTimers({ now });
    save('design a', [use(one, 84)]);
    const phone = new Map(jobsNow());
    vi.setSystemTime(now + 100);
    printed('design a');
    takeJobs(phone);
    expect(useWaiting.getState().jobs).toEqual([]);
    // Saved again on the phone later: it waits again.
    takeJobs(new Map([['design a', { ...phone.get('design a')!, at: now + 200 }]]));
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
    vi.useRealTimers();
  });
});
