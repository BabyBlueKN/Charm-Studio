import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { usePrinting } from '../printing/printing';
import { gramsLeft } from './filaments';
import type { Use, UsedSpool } from './needs';
import { addRows, setRow, useStock } from './stock';
import { rowOf } from './known';
import { dropJob, jobsNow, levelFor, noteJob, plannedFor, plannedOf, printed, takeJobs, useWaiting } from './waiting';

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

beforeEach(async () => {
  for (const j of useWaiting.getState().jobs) await dropJob(j.key);
  usePrinting.setState({ catalog: bambuCatalog, vendors: 'ready' } as never);
  for (const r of useStock.getState().rows) await setRow(r.key, { ...r.item, rolls: 1, left: null }, r.item);
  if (!useStock.getState().rows.length) await addRows([rowOf(product, one), rowOf(product, two)]);
});

describe('saved prints that wait', () => {
  it('count each design once, and take off only when printed', async () => {
    await save('design a', [use(one, 84)]);
    await save('design a', [use(one, 90), use(two, 0.01)]);
    await save('design b', [use(one, 20)]);
    expect(useWaiting.getState().jobs.map((j) => [j.key, j.item.uses.map((u) => u.grams)])).toEqual(expect.arrayContaining([['design a', [90]], ['design b', [20]]]));
    expect(left(one)).toEqual([1, 1000]);
    // What is in view does not count against itself.
    expect([...plannedFor(useWaiting.getState().jobs, bambuCatalog).values()]).toEqual([110]);
    expect([...plannedFor(useWaiting.getState().jobs, bambuCatalog, 'design a').values()]).toEqual([20]);
    expect(await printed('design a')).toMatchObject({ grams: 90, missing: [] });
    expect([left(one), useWaiting.getState().jobs.map((j) => j.key)]).toEqual([[1, 910], ['design b']]);
    // Tapped twice, or on two devices one after the other: once.
    expect(await printed('design a')).toBeNull();
  });
  it('a share of it, and all of it back, also after a change by hand', async () => {
    await save('design a', [use(one, 80), use(two, 40)]);
    const half = (await printed('design a', 0.5))!;
    expect([left(one), left(two)]).toEqual([[1, 960], [1, 980]]);
    const r = useStock.getState().rows.find((q) => q.item.colour === two.name)!;
    await setRow(r.key, { ...r.item, left: 500 }, r.item);
    await half.undo();
    expect([left(one), left(two)]).toEqual([[1, 1000], [1, 520]]);
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
  });
  it('takes one filament that is used twice off in one sum', async () => {
    await save('design a', [use(one, 0.4), use(one, 0.4)]);
    const r = (await printed('design a'))!;
    expect([r.grams, left(one), r.left.map((l) => l.grams)]).toEqual([1, [1, 999], [999]]);
    await r.undo();
    expect(left(one)).toEqual([1, 1000]);
  });
  it('a whole file takes the place of its two sides, and the other way round', async () => {
    await save('design a', [use(one, 30)], 'stamps');
    await save('design a', [use(two, 20)], 'cutters');
    expect(useWaiting.getState().jobs.map((j) => j.item.name).sort()).toEqual(['Bunny, cutters', 'Bunny, stamps']);
    await save('design a', [use(one, 50)]);
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
    await save('design a', [use(one, 30)], 'stamps');
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a stamps']);
  });
  it('says what is not on the list, and takes nothing off for it', async () => {
    const other = { ...of(one), productId: null, name: 'PLA Elsewhere' };
    await save('design a', [{ of: other, grams: 12 }]);
    expect(levelFor(other, 12, 12, bambuCatalog, plannedOf([], bambuCatalog, null))).toBeNull();
    expect(await printed('design a')).toMatchObject({ grams: 0, missing: [{ of: { name: 'PLA Elsewhere' }, grams: 12 }] });
    expect(left(one)).toEqual([1, 1000]);
  });
  it('are the same on both devices: printed on one, gone on the other', async () => {
    const now = Date.now() + 60_000;
    vi.useFakeTimers({ now });
    await save('design a', [use(one, 84)]);
    const phone = new Map(jobsNow());
    vi.setSystemTime(now + 100);
    await printed('design a');
    await takeJobs(phone);
    expect(useWaiting.getState().jobs).toEqual([]);
    // Saved again on the phone later: it waits again.
    await takeJobs(new Map([['design a', { ...phone.get('design a')!, at: now + 200 }]]));
    expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']);
    vi.useRealTimers();
  });
  it('printed in two windows at once is taken off once', async () => {
    await save('design a', [use(one, 100)]);
    const both = await Promise.all([printed('design a'), printed('design a')]);
    expect([both.filter(Boolean).length, left(one)]).toEqual([1, [1, 900]]);
  });
});
