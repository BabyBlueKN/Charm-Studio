import { describe, expect, it } from 'vitest';
import { innermost } from '@charm-studio/render';
import { piecesOf } from './pieces';
import { spread, wrapped } from './sheet';
import { filamentsFor, type FilamentNote } from './sheetFilaments';
import type { Hold } from './assembly';
import { escaped, glueWords, holdWords, sheetHtml, type SheetContent } from './sheetHtml';

const EVIL = '<img src=x onerror="alert(1)"> & \'Bo\'', shot = { src: 'data:image/jpeg;base64,AA==', width: 8, height: 6, about: `Picture of ${EVIL}` };
const part = (key: string, number: number, name: string, more: Partial<SheetContent['parts'][number]> = {}) => ({ key, number, name, size: [40.04, 25, 7.26] as [number, number, number], pieces: 1, pictures: [{ src: shot.src, about: name }], filaments: null, ...more });
const peg = { shape: 'hex' as const, widthMm: 8, lengthMm: 14.42 };
const content: SheetContent = {
  title: `Dragon ${EVIL}`, tallMm: 120, whole: shot, apart: [shot],
  parts: [part('a', 1, 'Body', { filaments: [{ name: `Red ${EVIL}`, hex: '#ff0000' }, { name: 'Odd', hex: 'red;background:url(//x)' }] }), part('b', 2, EVIL, { pieces: 2 }), part('c', 3, 'Mouth')],
  pegs: [{ ...peg, count: 2, steps: [1], src: shot.src }], pegFilament: null, painted: true, first: { key: 'a', picture: shot },
  steps: [
    { joins: [{ part: 'b', onto: 'a', along: [], base: ['a'], holds: [{ kind: 'pegs', pegs: [peg, peg] }], out: [1, 0, 0], at: [0, 0, 0], also: [], sure: true }], picture: shot },
    { joins: [{ part: 'c', onto: 'a', along: [], base: ['a', 'b'], holds: [{ kind: 'none' }], out: [1, 0, 0], at: null, also: [], sure: false }], picture: shot },
  ],
};

describe('the assembly sheet as a page', () => {
  const html = sheetHtml(content), text = html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  it('never lets a name become a part of the page', () => {
    expect(escaped(EVIL)).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &#39;Bo&#39;');
    expect(html).not.toContain(EVIL);
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('background:url');
    // As often as it is shown, and nothing was escaped twice.
    expect(html.split(escaped(EVIL)).length).toBeGreaterThan(6);
    expect(html).not.toContain('&amp;lt;');
  });
  it('is one file without scripts that loads nothing', () => {
    expect(html).not.toMatch(/<script|<link|@import|javascript:/i);
    expect([...html.matchAll(/(?:src|href)="([^"]*)"/g)].every((m) => m[1]!.startsWith('data:'))).toBe(true);
    expect(html).toContain("default-src 'none'");
  });
  it('lists every part with its size, how many, and its filaments, and the loose pegs', () => {
    expect(html.match(/data-part=/g)).toHaveLength(3);
    expect(text).toContain('1 Body 40 × 25 × 7.3 mm How many: 1 Red');
    expect(text).toContain('How many: 1, in two loose pieces');
    expect(text).toContain('Loose six-sided pegs 8 mm wide, 14.4 mm long How many: 2 For step 2');
    expect(text).toContain('3 parts and 2 loose pegs');
  });
  it('has a step for each part, with what holds it and where the glue goes', () => {
    expect(html.match(/data-step=/g)).toHaveLength(3);
    expect(text).toContain('Held by: Two loose six-sided pegs, 8 mm wide and 14.4 mm long.');
    expect(text).toContain('A loose peg goes half into one part and half into the other.');
    expect(text).toContain('The app could not tell exactly where it touches');
    expect(text).toMatch(/Parts to line up by eye.*Mouth \(3\) on Body \(1\)/);
    expect(text).toContain('has not been tested in print yet');
  });
  it('says so when parts go together by themselves first, and go on with what is on them', () => {
    const [q, j] = [{ holds: [], out: [1, 0, 0] as [number, number, number], at: null, also: [], sure: true }, content.first];
    const t = sheetHtml({ ...content, first: { ...j, key: 'a' }, steps: [{ joins: [{ ...q, part: 'c', onto: 'b', along: [], base: ['b'] }], picture: shot }, { joins: [{ ...q, part: 'b', onto: 'a', along: ['c'], base: ['a'] }], picture: shot }] }).replace(/<[^>]+>/g, '');
    expect(t).toContain('Set aside what you have for now. Put Mouth (3) on');
    expect(t).toMatch(/, with Mouth \(3\) already on it, on Body \(1\)/);
    // Pegs of both go into the same part: it is named once, and there are two arrows.
    const two = sheetHtml({ ...content, steps: [{ joins: [{ ...q, holds: [{ kind: 'pegs', pegs: [peg] }], at: [0, 0, 0], part: 'b', onto: 'a', along: ['c'], base: ['a'], also: [{ part: 'c', onto: 'a', holds: [{ kind: 'pegs', pegs: [peg] }], at: [0, 0, 1] }] }], picture: shot }] }).replace(/<[^>]+>/g, '');
    expect(two).toContain('already on it, on Body (1), as the arrows show.');
  });
  it('tells once what holds two parts alike, and each by itself when it differs', () => {
    const both = (b: Hold, c: Hold) => sheetHtml({ ...content, steps: [{ joins: [['b', b], ['c', c]].map(([part, h]) => ({ part: part as string, onto: 'a', along: [], base: ['a'], holds: [h as Hold], out: [1, 0, 0], at: [0, 0, 0], also: [], sure: true })), picture: shot }] }).replace(/<[^>]+>/g, '');
    expect(both({ kind: 'seat', on: 'b', count: 1 }, { kind: 'seat', on: 'c', count: 1 })).toContain('Held by: The back of each gets narrower. It goes into the hollow of the same shape in Body (1).');
    expect(both({ kind: 'pegs', pegs: [peg] }, { kind: 'pegs', pegs: [peg] })).toContain('Held by: For each, one loose six-sided peg');
    expect(both({ kind: 'pegs', pegs: [peg] }, { kind: 'pegs', pegs: [{ ...peg, widthMm: 5 }] })).toMatch(/Mouth \(3\): one loose six-sided peg, 5 mm wide/);
  });
  it('tells on which of the two parts a connector is', () => {
    const name = (k: string) => k.toUpperCase();
    expect(holdWords({ kind: 'plug', on: 'b', count: 1 }, 'a', 'b', name)).toBe('The plug on B goes into the hole in A.');
    expect(holdWords({ kind: 'bars', on: 'a', count: 2 }, 'a', 'b', name)).toBe('The two raised rectangles on A go into the slots in B.');
    expect(holdWords({ kind: 'recess', on: 'a' }, 'a', 'b', name)).toBe('The end of A gets narrower and sits in a hollow in B.');
    expect(glueWords([{ kind: 'flat' }])).toContain('Hold the parts together');
    expect(glueWords([{ kind: 'seat', on: 'a', count: 1 }])).toBe('In the hollow.');
  });
});

describe('what the sheet is made of', () => {
  it('keeps labels in order, apart, and on the picture', () => {
    expect(spread([50, 52, 300], 40, 0, 400)).toEqual([50, 90, 300]);
    const low = spread([390, 395, 399], 40, 0, 400);
    expect(low).toEqual([300, 340, 380]);
    expect(spread([], 40, 0, 400)).toEqual([]);
  });
  it('breaks a long name in two lines and cuts the rest', () => {
    const m = (s: string) => s.length;
    expect(wrapped('Left arm', 10, m)).toEqual(['Left arm']);
    expect(wrapped('Left upper arm', 10, m)).toEqual(['Left upper', 'arm']);
    for (const name of ['Left upper arm with a very long name', 'Donaudampfschifffahrt', 'a Donaudampfschifffahrt']) {
      const lines = wrapped(name, 10, m);
      expect(lines.length).toBeLessThanOrEqual(2);
      expect(Math.max(...lines.map(m))).toBeLessThanOrEqual(10);
      expect(lines.at(-1)).toMatch(/…$/);
    }
  });
  it('finds a point well inside what is seen of a part, and none for one that is hidden', () => {
    const width = 40, height = 20, ids = new Uint16Array(width * height);
    for (let y = 4; y < 15; y++) for (let x = 5; x < 16; x++) ids[y * width + x] = 1;
    for (let y = 0; y < 20; y++) ids[y * width + 30] = 3;
    const at = innermost({ ids, width, height });
    expect(at.get(1)).toMatchObject({ x: 10, y: 9, room: 6, area: 121 });
    expect(at.get(3)).toMatchObject({ x: 30, room: 1 });
    expect(at.has(2)).toBe(false);
  });
  it('counts loose pieces, not the room inside one, nor a crumb', () => {
    const cube = (x: number, s: number, inside = false) => ({ p: [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [x + (i & 1 ? s : 0), i & 2 ? s : 0, i & 4 ? s : 0]), t: [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5].map((_, i, a) => (inside ? a[i - (i % 3) + 2 - (i % 3)]! : a[i]!)) });
    const mesh = (...c: ReturnType<typeof cube>[]) => ({ positions: Float32Array.from(c.flatMap((q) => q.p)), indices: Uint32Array.from(c.flatMap((q, i) => q.t.map((v) => v + 8 * i))) });
    expect(piecesOf(mesh(cube(0, 5)))).toBe(1);
    expect(piecesOf(mesh(cube(0, 5), cube(9, 5)))).toBe(2);
    expect(piecesOf(mesh(cube(0, 5), cube(1, 2, true), cube(9, 0.2)))).toBe(1);
  });
  it('tells the filaments of each part, the most first, only for the parts they were chosen for', () => {
    const now = { parts: [{ key: 'a', volumeMm3: 9 }, { key: 'b', volumeMm3: 2 }] }, spool = (colour: string, hex: string) => ({ product: 'PLA', colour, code: '1', hex }) as unknown as FilamentNote['spools'][number];
    const note: FilamentNote = { of: now, painted: true, spools: [spool('Red', '#ff0000'), spool('Blue', '#0000ff')], to: [1, 2, 2], inks: [{ hex: '#f00', share: 1, parts: { a: 0.4, b: 0.997 } }, { hex: '#00f', share: 1, parts: { a: 0.3, b: 0.003 } }, { hex: '#00e', share: 1, parts: { a: 0.3, b: 0 } }] };
    const got = filamentsFor(now, note)!;
    expect(got.of['a']!.map((f) => f.name)).toEqual(['PLA Blue (1)', 'PLA Red (1)']);
    expect(got.of['b']!.map((f) => f.name)).toEqual(['PLA Red (1)']);
    expect(got).toMatchObject({ painted: true, pegs: { hex: '#0000ff' } });
    expect(filamentsFor(now, { ...note, painted: false })!.of['a']).toHaveLength(1);
    expect(filamentsFor({ parts: now.parts }, note)).toBeNull();
    expect(filamentsFor(now, null)).toBeNull();
  });
});
