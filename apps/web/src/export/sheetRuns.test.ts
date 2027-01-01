import { describe, expect, it, vi } from 'vitest';
import type { FigureInput, FigureResult } from '@charm-studio/bambu3mf';
import { costOf, hasFile, layRuns, runsFor, shareItems, type RunPlan, type RunsAsk } from './sheetRuns';

type Part = FigureInput['parts'][number];
const block = (name: string, [w, d, h]: [number, number, number], filament: number, more: Partial<Part> = {}): Part => ({
  name, filament, from: name[0]!, positions: [0, 0, 0, w, 0, 0, w, d, 0, 0, d, 0, 0, 0, h, w, 0, h, w, d, h, 0, d, h],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7], ...more,
});
const PARTS = [block('a1', [40, 40, 20], 1), block('a2', [5, 5, 5], 2), block('b1', [40, 40, 20], 2), block('b2', [40, 40, 20], 3)];
const OTHER = { printerId: 'N2S' }, FINE = { printerId: 'N6', nozzleMm: 0.2 };
/** A plate for each filament; so many seconds for each cm3, and as many again as `extra` says for a way. */
const maker = (per: Record<string, number> = {}, extra: Partial<Record<string, number>> = {}) => vi.fn((r: RunPlan): FigureResult => {
  const parts = r.items.map((i) => PARTS[i]!), colours = [...new Set(parts.map((p) => p.filament))], cm3 = (p: Part): number => (p.positions[6]! * p.positions[7]! * p.positions[14]!) / 1000;
  return { ok: true, summary: {}, places: parts.map((p) => ({ plate: colours.indexOf(p.filament), by: [0, 0, 0] })), estimate: colours.map((c) => ({ seconds: parts.filter((p) => p.filament === c).reduce((n, p) => n + cm3(p) * (per[r.at?.printerId ?? 'N6'] ?? 100), extra[r.arrange] ?? 0), grams: 1, each: [1], support: false, waste: { seconds: 0, grams: 0 }, causes: [], binGrams: 0, changes: 0 })), needs: [] } as unknown as FigureResult;
});
const items = (runs: readonly RunPlan[]): [string | null, number[]][] => runs.map((r) => [r.at && `${r.at.printerId} ${r.at.nozzleMm ?? ''}`.trim(), r.items]);

describe('the parts of a list over files and printers', () => {
  it('needs one file for one printer', () => {
    expect(items(runsFor(PARTS, {}, 'colour', null))).toEqual([[null, [0, 1, 2, 3]]]);
    expect(items(runsFor(PARTS, {}, 'small', null))).toEqual([[null, [0, 1, 2, 3]]]);
  });
  it('gives small parts a file of their own for a finer nozzle, also when all are small, but not one that is held', () => {
    expect(items(runsFor(PARTS, { fine: FINE }, 'small', null))).toEqual([[null, [0, 2, 3]], ['N6 0.2', [1]]]);
    expect(items(runsFor(PARTS, { fine: FINE }, 'colour', null))).toEqual([[null, [0, 1, 2, 3]]]);
    expect(items(runsFor([PARTS[1]!, PARTS[1]!], { fine: FINE }, 'small', null))).toEqual([['N6 0.2', [0, 1]]]);
    // All small, and no finer nozzle: nothing to set apart.
    expect(items(runsFor([PARTS[1]!, PARTS[1]!], { other: OTHER }, 'small', null))).toEqual([[null, [0, 1]]]);
    expect(items(runsFor(PARTS, { fine: FINE, kept: { 0: 0, 1: 0, 2: 0, 3: 0 } }, 'small', null))).toEqual([[null, [0, 1, 2, 3]]]);
    expect(items(runsFor(PARTS, { other: OTHER }, 'small', null))).toEqual([[null, [0, 2, 3]], ['N2S', [1]]]);
  });
  it('leaves what stays in its own file, whatever way is taken, and the rest finds its place', () => {
    // On the second printer, and in the file for the finer nozzle: three files.
    expect(items(runsFor(PARTS, { other: OTHER, fine: FINE, kept: { 1: 2, 2: 1 } }, 'colour', [0, 0, 0, 1]))).toEqual([[null, [0]], ['N2S', [2, 3]], ['N6 0.2', [1]]]);
    // The small one stays with the large ones: nothing goes to the finer nozzle.
    expect(items(runsFor(PARTS, { fine: FINE, kept: { 1: 0 } }, 'small', null))).toEqual([[null, [0, 1, 2, 3]]]);
    expect(runsFor(PARTS, { fine: FINE }, 'small', null).map((r) => [r.file, r.arrange])).toEqual([[0, 'plates'], [2, 'plates']]);
    expect([hasFile(0, {}), hasFile(1, {}), hasFile(1, { other: OTHER }), hasFile(2, { other: OTHER }), hasFile(2, { fine: FINE })]).toEqual([true, false, true, false, true]);
  });
  it('shares the parts so that two printers are done at about the same time', () => {
    const r = layRuns(PARTS, { arrange: 'plates', other: OTHER }, 'N6', maker());
    expect(r.runs).toHaveLength(2);
    expect(r.runs.flatMap((q) => q.items).sort()).toEqual([0, 1, 2, 3]);
    const seconds = r.runs.map((q) => ('problem' in q.cost ? NaN : q.cost.seconds));
    // Three large blocks: two on one, one on the other. They print at the same time, so the longer one counts.
    expect(Math.max(...seconds)).toBeCloseTo(2 * 3200, -2);
    expect('problem' in r.cost ? null : r.cost).toMatchObject({ seconds: Math.max(...seconds), grams: 3 });
  });
  it('makes each file once, and only what has to be known before is laid out apart from that', () => {
    const before = vi.fn(maker()), whole = vi.fn(maker());
    layRuns(PARTS, { arrange: 'plates' }, 'N6', before, new Map(), whole);
    expect([before.mock.calls.length, whole.mock.calls.length]).toEqual([0, 1]);
    // Which printer gets which part is found out first.
    const r = layRuns(PARTS, { arrange: 'plates', other: OTHER }, 'N6', before, new Map(), whole);
    expect([before.mock.calls.length, whole.mock.calls.length, r.runs.length]).toEqual([2, 3, 2]);
  });
  it('keeps what is held on its printer, and sends a part where somebody wants it', () => {
    const build = maker({ N6: 1000, N2S: 10 }), at = (more: Pick<RunsAsk, 'sent' | 'kept'> = {}): number[] => shareItems(PARTS, { other: OTHER, ...more }, build);
    expect(at()).toEqual([1, 1, 1, 1]);
    expect(at({ kept: { 3: 0 } })).toEqual([1, 1, 1, 0]);
    expect(at({ sent: { 0: 0 } })).toEqual([0, 1, 1, 1]);
    // Where it stays counts more than where it was sent.
    expect(at({ sent: { 0: 0 }, kept: { 0: 1 } })).toEqual([1, 1, 1, 1]);
    // Everything has its printer: nothing has to be laid out to find that out.
    build.mockClear();
    expect(at({ kept: { 0: 0, 1: 2, 2: 1, 3: 0 } })).toEqual([0, 0, 1, 0]);
    expect(build).not.toHaveBeenCalled();
  });
  it('goes by how many filaments each printer holds', () => {
    const parts = [1, 2, 3, 4, 5, 6].map((f) => block(`p${f}`, [10, 10, 10], f)), build = (r: RunPlan): FigureResult => ({ ok: true, places: r.items.map((_, plate) => ({ plate, by: [0, 0, 0] })), estimate: r.items.map(() => ({ seconds: r.at ? 1000 : 100, grams: 1, binGrams: 0, changes: 0 })) }) as unknown as FigureResult;
    const on = (slots?: readonly [number, number]): number => shareItems(parts, { other: OTHER, ...(slots && { slots }) }, build).filter((k) => k === 0).length;
    // The first one is ten times as fast: with room for eight it takes all six colours, else only the four it holds.
    expect([on(), on([8, 4])]).toEqual([4, 6]);
  });
  it('shares also when a part fits only one of the two printers, and says so when it fits neither', () => {
    const fits = (no: Record<string, readonly string[]>) => { const make = maker(); return vi.fn((r: RunPlan): FigureResult => { const out = r.items.map((i) => PARTS[i]!.name).find((n) => no[r.at?.printerId ?? 'N6']?.includes(n)); return out ? { ok: false, issues: [{ severity: 'error', message: `${out} is larger than the plate.` }] } : make(r); }); };
    const at = (no: Record<string, readonly string[]>, sent?: RunsAsk['sent']): number[] => shareItems(PARTS, { other: OTHER, ...(sent && { sent }) }, fits(no));
    expect(at({ N2S: ['b1'] })[2]).toBe(0);
    expect(at({ N6: ['b1'] })[2]).toBe(1);
    // Where somebody sent it there, the first printer is not even asked.
    expect(at({ N6: ['b1'] }, { 2: 1 })[2]).toBe(1);
    expect(at({ N6: ['a1'], N2S: ['b1'] }).slice(0, 3)).toEqual([1, expect.any(Number), 0]);
    expect(new Set(at({ N2S: ['b1'] }))).toEqual(new Set([0, 1]));
    expect(() => at({ N6: ['b1'], N2S: ['b1'] })).toThrow('b1 is larger than the plate.');
    expect(() => at({ N6: ['b1'] }, { 2: 0 })).toThrow('b1 is larger than the plate.');
    const r = layRuns(PARTS, { arrange: 'plates', other: OTHER }, 'N6', fits({ N6: ['b1'] }));
    expect(r.runs.find((q) => q.items.includes(2))!.at).toEqual(OTHER);
    expect('problem' in r.cost).toBe(false);
  });
  it('takes the way with the least hours for "fastest", and does not lay out a way twice', () => {
    const build = maker({}, { plates: 500, colour: 300, height: 100, figure: 400 }), keep = new Map<string, unknown>();
    expect(costOf(PARTS, { arrange: 'colour' }, 'N6', build, keep).way).toBe('colour');
    expect(costOf(PARTS, { arrange: 'fast' }, 'N6', build, keep).way).toBe('height');
    expect(build).toHaveBeenCalledTimes(4);
    expect(layRuns(PARTS, { arrange: 'fast' }, 'N6', build, keep).way).toBe('height');
    expect(build).toHaveBeenCalledTimes(5);
    // Less than a minute is no reason to leave the usual way.
    expect(costOf(PARTS, { arrange: 'fast' }, 'N6', maker({}, { plates: 20 })).way).toBe('plates');
  });
  it('says why it cannot be done', () => {
    const no = vi.fn((): FigureResult => ({ ok: false, issues: [{ severity: 'error', message: 'wall does not fit.' }] }));
    expect(costOf(PARTS, { arrange: 'plates' }, 'N6', no).cost).toEqual({ problem: 'wall does not fit.' });
    expect(() => layRuns(PARTS, { arrange: 'plates', other: OTHER }, 'N6', no)).toThrow('wall does not fit.');
  });
});
