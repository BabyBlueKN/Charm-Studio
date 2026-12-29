import { describe, expect, it, vi } from 'vitest';
import { splitPaintDefaults } from '@charm-studio/defaults';
import type { PartMarks } from '../export/partMarks';

const kept = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); } });
/** The page, opened anew. */
const opened = async () => { vi.resetModules(); return import('./splitMarks'); };
const of = { triangles: 200_000, form: 4_000_000_000, lies: 7 }, painted = (...m: [number, string][]): PartMarks => ({ marks: new Map(m), of });

describe('painted support after a reload', () => {
  it('is there again, with the part it belongs to', async () => {
    const page = await opened(), head = painted([3, '8'], [4, '8'], [5, '8'], [199_999, '8'], [9, '40003']);
    page.setMarks('model a', 'head', head);
    page.setMarks('model a', 'hat', painted([0, '4']));
    const again = await opened(), back = again.marksOf('model a');
    expect(Object.keys(back)).toEqual(['head', 'hat']);
    expect(back.head!.of).toEqual(of);
    expect([...back.head!.marks].sort((a, b) => a[0] - b[0])).toEqual([...head.marks].sort((a, b) => a[0] - b[0]));
    // Cleared is cleared.
    again.setMarks('model a', 'head', null);
    again.setMarks('model a', 'hat', null);
    expect((await opened()).marksOf('model a')).toEqual({});
  });
  it('opens a model from before as it was, and leaves out what is damaged', async () => {
    kept.clear();
    expect((await opened()).marksOf('model old')).toEqual({});
    const { readAll } = await opened(), good = ['hat', { of: [12, 1, 2], marks: { 8: '0.2' } }];
    for (const bad of ['', '{', 'null', '5', '[5,[1]]', '[["model a",7]]']) expect(readAll(bad)).toEqual({});
    for (const p of [{ of: [12, 1], marks: { 8: '0' } }, { of: [12, 1, 2], marks: { 8: '6.9' } }, { of: [12, 1, 2], marks: { F: '0' } }, { of: [12, 1, 2], marks: { 8: '-1' } }, { of: [12, 1, 2], marks: {} }, null]) expect(Object.keys(readAll(JSON.stringify([['model a', [['head', p], good]]]))['model a']!)).toEqual(['hat']);
  });
  it('takes little room for a figure that is painted all over, and lets the oldest go', async () => {
    const { writeAll } = await opened(), red = (n: number, by: number): PartMarks => ({ of, marks: new Map(Array.from({ length: n }, (_, t) => [by * t, '8'] as const)) }), all = red(200_000, 1), torn = red(100_000, 2);
    expect(writeAll({ a: { p: all } }).length).toBeLessThan(100);
    const many = writeAll(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`model ${i}`, { p: torn }])));
    expect(many.length).toBeLessThanOrEqual(splitPaintDefaults.keepChars + 2);
    const names = (JSON.parse(many) as [string][]).map(([n]) => n);
    expect(names.at(-1)).toBe('model 11');
    expect(names).not.toContain('model 0');
  });
  it('goes along when a model gets its name or goes on as a copy, and stays until the page is closed when storage is full', async () => {
    kept.clear();
    const page = await opened(), hat = painted([1, '8']);
    page.setMarks('model null', 'hat', hat);
    page.carryMarks('model null', 'model a', true);
    expect([page.marksOf('model null'), page.marksOf('model a').hat]).toEqual([{}, hat]);
    page.carryMarks('model a', 'model b', false);
    expect([page.marksOf('model a').hat, page.marksOf('model b').hat]).toEqual([hat, hat]);
    page.dropMarks('model b');
    expect(Object.keys((await opened()).marksOf('model b'))).toEqual([]);
    full = true;
    page.setMarks('model c', 'hat', hat);
    full = false;
    expect(page.marksOf('model c').hat).toBe(hat);
  });
});
