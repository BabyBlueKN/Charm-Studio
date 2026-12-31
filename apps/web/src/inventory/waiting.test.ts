import 'fake-indexeddb/auto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FilamentsPage } from './FilamentsPage';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { usePrinting } from '../printing/printing';
import { gramsLeft } from './filaments';
import type { Use, UsedSpool } from './needs';
import { addRows, setRolls, setRow, useStock } from './stock';
import { rowOf } from './known';
import { useApp } from '../state/app';
import { useOwned } from '../printing/ownedFilaments';
import { plannedByRow, dropJob, jobId, jobsNow, levelFor, noteJob, noteSaved, plannedFor, plannedOf, printed, savedNow, takeJobs, useWaiting } from './waiting';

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
    expect([...plannedFor(useWaiting.getState().jobs, bambuCatalog, { subject: 'design a' }).values()]).toEqual([20]);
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
  it('a figure for two printers waits once for each, and both count', async () => {
    const N2S = { id: 'N2S', name: 'Bambu Lab A1' }, N6 = { id: 'N6', name: 'Bambu Lab X2D' }, saveFor = (printer: { id: string; name: string }, grams: number) => noteJob({ subject: 'model a', printer, name: 'Bunny', about: true, uses: [{ of: of(one), grams }] });
    // One saved before the printers were told apart.
    await save('model a', [use(one, 7)]);
    const old = useWaiting.getState().jobs[0]!;
    await saveFor(N2S, 30);
    await saveFor(N6, 50);
    const waits = () => Object.fromEntries(useWaiting.getState().jobs.map((j) => [j.item.name, j.item.uses[0]!.grams])), planned = (but: Parameters<typeof plannedFor>[2] = null) => [...plannedFor(useWaiting.getState().jobs, bambuCatalog, but).values()];
    expect(waits()).toEqual({ Bunny: 7, 'Bunny, A1': 30, 'Bunny, X2D': 50 });
    expect(planned()).toEqual([87]);
    await saveFor(N2S, 35);
    expect(waits()).toEqual({ Bunny: 7, 'Bunny, A1': 35, 'Bunny, X2D': 50 });
    // Looking at the A1, only its own file is replaced by saving.
    expect(planned({ subject: 'model a', printers: ['N2S'] })).toEqual([57]);
    // Shared over both, all of it on one of them, and before a printer is chosen.
    expect(planned({ subject: 'model a', printers: ['N2S', 'N6'] })).toEqual([7]);
    expect(planned({ subject: 'model a', printers: ['N6'] })).toEqual([42]);
    expect(planned({ subject: 'model a', printers: [] })).toEqual([92]);
    expect([old.key, jobsNow().get('model a')?.item]).toEqual(['model a', old.item]);
    expect(await printed(jobId('model a', 'N6'))).toMatchObject({ grams: 50 });
    expect(await printed('model a')).toMatchObject({ grams: 7 });
    expect(waits()).toEqual({ 'Bunny, A1': 35 });
  });
  it('keeps how each file stands on its plate under the name that is asked about', async () => {
    const N6 = { id: 'N6', name: 'Bambu Lab X2D' }, facts = { printer: 'Bambu Lab X2D', lever: 2.2, heightMm: 30, brim: true, warned: false }, uses = [{ of: of(one), grams: 5 }];
    await noteJob({ subject: 'model a', printer: N6, name: 'Bunny', about: true, uses, facts });
    await noteJob({ subject: 'model a', printer: { id: 'N6 0.2 mm nozzle', name: 'Bambu Lab X2D, 0.2 mm nozzle' }, name: 'Bunny', about: true, uses, facts: { ...facts, lever: 1.1 } });
    const kept = new Map((JSON.parse(localStorage.getItem('charm-studio:print-facts')!) as { prints: [string, typeof facts][] }).prints);
    expect(useWaiting.getState().jobs.map((j) => kept.get(j.key)?.lever).sort()).toEqual([1.1, 2.2]);
    expect(kept.get(jobId('model a', 'N6'))).toEqual(facts);
  });
  it('the tiny parts wait beside the rest for the same printer, and a file of all parts takes the place of both', async () => {
    const N6 = { id: 'N6', name: 'Bambu Lab X2D' }, tiny = { id: 'N6 0.2 mm nozzle', name: 'Bambu Lab X2D, 0.2 mm nozzle' }, saveFor = (printer: { id: string; name: string }, grams: number) => noteJob({ subject: 'model a', printer, name: 'Bunny', about: true, uses: [{ of: of(one), grams }] });
    const waits = () => Object.fromEntries(useWaiting.getState().jobs.map((j) => [j.item.name, j.item.uses[0]!.grams])), planned = (printers: string[]) => [...plannedFor(useWaiting.getState().jobs, bambuCatalog, { subject: 'model a', printers }).values()];
    for (const _ of [1, 2]) { await saveFor(N6, 50); await saveFor(tiny, 3); }
    expect(waits()).toEqual({ 'Bunny, X2D': 50, 'Bunny, X2D, 0.2 mm nozzle': 3 });
    expect([planned(['N6']), planned(['N2S'])]).toEqual([[], [53]]);
    await saveFor(N6, 54);
    expect(waits()).toEqual({ 'Bunny, X2D': 54 });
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
  it('files for one printer that are noted late: the first one still waits, and does not take the newer tiny parts away', async () => {
    const saveFor = (id: string, grams: number, at: number) => noteJob({ subject: 'model a', printer: { id, name: id }, name: 'Bunny', about: true, uses: [{ of: of(one), grams }] }, undefined, at), waits = () => Object.fromEntries(useWaiting.getState().jobs.map((j) => [j.key, j.item.uses[0]!.grams]));
    const [first, second, third] = [savedNow(), savedNow(), savedNow()];
    expect([await saveFor('N6 0.2', 3, second), await saveFor('N6', 50, first)]).toEqual([true, true]);
    expect(waits()).toEqual({ 'model a N6': 50, 'model a N6 0.2': 3 });
    // All of it saved again, and a file of tiny parts from before that comes in late.
    expect([await saveFor('N6', 54, third), await saveFor('N6 0.2', 4, second)]).toEqual([true, false]);
    expect(waits()).toEqual({ 'model a N6': 54 });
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
    vi.useFakeTimers({ now, toFake: ['Date'] });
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
  it('one that was saved before and is noted late changes nothing, also after the newer one was printed', async () => {
    const job = (grams: number) => ({ subject: 'design a', name: 'Bunny', about: true, uses: [{ of: of(one), grams }] }), first = savedNow(), second = savedNow();
    expect(await noteJob(job(20), undefined, second)).toBe(true);
    expect(await noteJob(job(10), undefined, first)).toBe(false);
    // Nor as one of its sides.
    expect(await noteJob(job(10), 'stamps', first)).toBe(false);
    expect(useWaiting.getState().jobs.map((j) => [j.key, j.item.uses[0]!.grams])).toEqual([['design a', 20]]);
    await printed('design a');
    expect(await noteJob(job(10), undefined, first)).toBe(false);
    expect(useWaiting.getState().jobs).toEqual([]);
    expect(await noteJob(job(30))).toBe(true);
  });
  it('that cannot be noted is said, with a way to try again that keeps its time', async () => {
    const broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('no', 'QuotaExceededError'); });
    await noteSaved({ subject: 'design a', name: 'Bunny', about: true, uses: [use(one, 10)] });
    broken.mockRestore();
    const said = useApp.getState().toasts.at(-1)!;
    expect(said.text).toMatch(/Your file for Bunny is saved, but it is not noted as waiting/);
    expect(useWaiting.getState().jobs).toEqual([]);
    said.action!.run();
    await vi.waitFor(() => expect(useWaiting.getState().jobs.map((j) => j.key)).toEqual(['design a']));
  });
  it('taking off and waiting no more are one: when it cannot be stored, neither happened', async () => {
    await save('design a', [use(one, 100)]);
    const broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('no', 'QuotaExceededError'); });
    expect((await printed('design a'))!.why).toMatch(/Nothing was changed/);
    expect((await dropJob('design a'))!.why).toMatch(/Nothing was changed/);
    broken.mockRestore();
    expect([left(one), useWaiting.getState().jobs.length]).toEqual([[1, 1000], 1]);
  });
  it('printed in two windows at once is taken off once', async () => {
    await save('design a', [use(one, 100)]);
    const both = await Promise.all([printed('design a'), printed('design a')]);
    expect([both.filter(Boolean).length, left(one)]).toEqual([1, [1, 900]]);
  });
});

it('keeps an empty purchase but drops it from automatic matching', async () => {
  const r = useStock.getState().rows.find((q) => q.item.colour === one.name)!;
  const owned = () => useOwned.getState().list.some((o) => o.productId === product.id && o.colour === one.name);
  expect(owned()).toBe(true);
  await setRow(r.key, { ...r.item, left: 0 }, r.item);
  expect(left(one)).toEqual([1, 0]);
  expect(owned()).toBe(false);
  await setRolls({ productId: product.id, colour: one.name }, 1);
  expect(left(one)).toEqual([1, r.item.grams]);
  expect(owned()).toBe(true);
});

it('shares planned grams across purchases in deduction order', async () => {
  await save('reservation', [use(one, 80)]);
  const { rows, refs } = useStock.getState(), r = rows.find((q) => q.item.colour === one.name)!;
  const purchases = [160, 150].map((left, i) => ({ ...r, key: String(i), item: { ...r.item, left } }));
  const byRow = plannedByRow(purchases, new Map(purchases.map((p) => [p.key, refs.get(r.key)!])), plannedFor(useWaiting.getState().jobs, bambuCatalog));
  expect(purchases.map((p) => byRow.get(p.key) ?? 0)).toEqual([0, 80]);
});

it('shows only the weight the rolls can hold in the list total', async () => {
  const row = useStock.getState().rows.find((r) => r.item.colour === one.name)!;
  await setRow(row.key, { ...row.item, left: 1900 }, row.item);
  const initial = useStock.getInitialState(), saved = { ...initial };
  // Server rendering reads the initial snapshot.
  try {
    Object.assign(initial, useStock.getState(), { ready: true });
    const html = renderToStaticMarkup(createElement(FilamentsPage));
    expect(html.match(/data-testid="stock-sum".*?<\/span>/)?.[0]).toContain('2 kg left');
  } finally {
    Object.assign(initial, saved);
  }
});

it('takes a print from the roll capacity and can undo it without losing the entry', async () => {
  const row = useStock.getState().rows.find((r) => r.item.colour === one.name)!;
  await setRow(row.key, { ...row.item, grams: 250, left: 900 }, row.item);
  await save('plate', [use(one, 200)]);
  const result = (await printed('plate'))!;
  expect(result).toMatchObject({ grams: 200, left: [{ grams: 50 }] });
  expect(left(one)).toEqual([1, 50]);
  await result.undo();
  expect(left(one)).toEqual([1, 900]);
});
