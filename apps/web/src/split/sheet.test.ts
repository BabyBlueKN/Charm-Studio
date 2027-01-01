import { describe, expect, it } from 'vitest';
import { innermost, type PartPictures, type PictureAsk } from '@charm-studio/render';
import { piecesOf } from './pieces';
import { pocketLook, spread, wrapped } from './sheet';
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
    expect(text).toContain('1 Body 40.0 × 25.0 × 7.3 mm How many: 1 Red');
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
    expect(holdWords({ kind: 'plug', on: 'b', count: 1 }, 'a', 'b', name)).toBe('The raised side on B goes into the hole in A.');
    expect(holdWords({ kind: 'pins', on: 'b', count: 2, widthMm: 6, lengthMm: 5 }, 'a', 'b', name)).toBe('The two round pins on B, 6 mm wide and 5 mm long, go into the holes in A.');
    expect(holdWords({ kind: 'pins', on: 'a', count: 1, widthMm: 4, lengthMm: 5 }, 'a', 'b', name)).toMatch(/goes into the hole in B\. One pin can turn/);
    const pin = { shape: 'round', widthMm: 3, lengthMm: 12, sized: true, drill: true } as const;
    expect(holdWords({ kind: 'pegs', pegs: [{ ...pin, pivot: true, into: 'b', blockedBy: 'a' }] }, 'a', 'b', name)).toContain('A blocks the turn.');
    expect(holdWords({ kind: 'pegs', pegs: [pin, pin] }, 'a', 'b', name)).toBe('Two round pins, 3 mm wide and 12 mm long, each of two halves laid flat on flat.');
    expect(holdWords({ kind: 'pegs', pegs: [{ ...pin, turns: true }] }, 'a', 'b', name)).toMatch(/^One round pin, .* of two halves laid flat on flat\. One alone can turn/);
    expect(holdWords({ kind: 'pegs', pegs: [{ ...pin, turns: true, pivot: true, into: 'b' }] }, 'a', 'b', name)).toBe('One round pin that the part turns on, 3 mm wide and 12 mm long, of two halves laid flat on flat. Glue it into B only.');
    expect(glueWords([[{ kind: 'pegs', pegs: [{ ...pin, turns: true, pivot: true, into: 'b' }] }]])).toBe('Where a part turns on its pin: only the pin, into that part. None on the faces, or the part cannot turn.');
    expect(holdWords({ kind: 'bars', on: 'a', count: 2 }, 'a', 'b', name)).toBe('The two raised rectangles on A go into the slots in B.');
    expect(holdWords({ kind: 'recess', on: 'a' }, 'a', 'b', name)).toBe('The end of A gets narrower and sits in a hollow in B.');
    expect(glueWords([[{ kind: 'flat' }]])).toContain('Hold the parts together');
    expect(glueWords([[{ kind: 'seat', on: 'a', count: 1 }]])).toBe('In the hollow.');
  });
});

describe('magnets on the assembly sheet', () => {
  const magnet = { diameterMm: 5, thickMm: 2 }, held: Hold = { kind: 'magnets', magnet, count: 2, turns: false }, shotOf = (part: string) => ({ part, seen: [true, false], picture: shot });
  const sheetMagnets: NonNullable<SheetContent['magnets']> = { buy: [{ magnet, count: 4, roomMm: 0.1, src: shot.src }], joints: [{ between: ['b', 'a'], faces: [shotOf('b'), { ...shotOf('a'), seen: [false] }] }], glued: [{ between: ['b', 'c'], text: `${EVIL} is glued` }], dry: [] };
  const sheet = (more: Partial<SheetContent> = {}): string => sheetHtml({ ...content, pegs: [], magnets: sheetMagnets, steps: [{ joins: [{ ...content.steps[0]!.joins[0]!, holds: [held] }], picture: shot }], ...more });
  const words = (html: string): string => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  it('tells what to buy, the danger, which way round they go, and that they are glued in, once', () => {
    const html = sheet(), text = words(html);
    expect(text).toContain('Round magnets, 5 × 2 mm 5 mm across, 2 mm thick How many: 4 To buy: they are not printed.');
    expect(text).toContain('3 parts and 4 magnets to buy');
    expect(html.match(/data-warning/g)).toHaveLength(1);
    expect(text).toMatch(/dangerous if swallowed\..*can kill/);
    expect(text).toMatch(/US Consumer Product Safety Commission.*https:\/\/www\.cpsc\.gov/);
    expect(text).toContain('always on the same side.');
    expect(text).toContain('one mark seen, one hidden');
    expect(text).toMatch(/Body \(1\)\s*: mark hidden/);
    // Names are only words here too, and nothing is loaded.
    expect(html).not.toContain(EVIL);
    expect([...html.matchAll(/(?:src|href)="([^"]*)"/g)].every((m) => m[1]!.startsWith('data:'))).toBe(true);
  });
  it('puts no glue on the faces, so that the parts come apart, and only one end of a peg', () => {
    const text = words(sheet());
    expect(text).toContain('Two magnets in each part, 5 × 2 mm.');
    expect(text).toContain('None on the faces: the magnets hold');
    expect(text).toContain('and the parts come apart again');
    expect(glueWords([[held, { kind: 'pegs', pegs: [peg] }]])).toContain('Glue the peg into one part only.');
    expect(holdWords({ ...held, count: 1, turns: true }, 'a', 'b', (k) => k)).toBe('One magnet in each part, 5 × 2 mm. The parts can turn on each other: turn the part until its edges meet.');
  });
  it('says to put glue on after a dry try only where there is glue at all', () => {
    expect(words(sheet())).toContain('When it closes all the way, it is right: no glue goes on the faces.');
    const mixed = words(sheet({ steps: [{ joins: [{ ...content.steps[0]!.joins[0]!, holds: [held] }], picture: shot }, { joins: [{ ...content.steps[0]!.joins[0]!, part: 'c' }], picture: shot }] }));
    expect(mixed).toContain('put on a little glue, and press it in again. No glue goes on faces that magnets hold: each step says where.');
    expect(words(sheetHtml(content))).toContain('put on a little glue, and press it in again. Is it too tight?');
  });
  it('does not promise that parts come apart where glue holds them elsewhere', () => {
    const text = words(sheet({ magnets: { ...sheetMagnets, glued: [{ between: ['a', 'b'], text: 'They will not come apart.' }] } }));
    expect(text).toContain('None on the faces: the magnets hold. The magnets are glued into their pockets before.');
    expect(text).not.toContain('come apart again');
  });
  it('tells the glue of a peg from that of magnets when both close in one step', () => {
    const pegs: Hold = { kind: 'pegs', pegs: [peg] };
    expect(glueWords([[held], [pegs]])).toBe('None where the magnets are. At the other places: in the holes for the pegs, and on the faces that touch.');
    expect(glueWords([[held, pegs], [pegs]])).toContain('and the peg beside a magnet into one part only. At the other places: in the holes for the pegs');
  });
  it('puts no glue between parts that only touch, when magnets hold them by way of others', () => {
    const j = content.steps[0]!.joins[0]!, dry: [string, string][] = [['c', 'b']], magnets = { ...sheetMagnets, glued: [], dry };
    // The shell (c) goes on the body (a) with a peg, and touches the head (b) that magnets hold there.
    const steps = [{ joins: [{ ...j, holds: [held] }], picture: shot }, { joins: [{ ...j, part: 'c', onto: 'a', base: ['a', 'b'], holds: [{ kind: 'pegs' as const, pegs: [peg] }] }], picture: shot }], text = words(sheet({ magnets, steps }));
    expect(text).toMatch(/In the holes for the pegs, and on the faces that touch. Press it in dry first. Put none between Mouth \(3\) and .* \(2\)\s*, which only touch: with glue there they would not come apart again./);
    // The other way round: the shell goes on the head first, and only the magnets of the step after hold it there.
    const early = words(sheet({ magnets, steps: [{ joins: [{ ...j, part: 'c', onto: 'b', base: ['b'], holds: [{ kind: 'flat' }] }], picture: shot }, { joins: [{ ...j, along: ['c'], holds: [held] }], picture: shot }] }));
    expect(early).toContain('Held by: Nothing yet: the magnets of a later step hold it. Glue: None.');
    expect(early).toContain('Every part has something that shows its place.');
  });
  it('says nothing of magnets when there are none', () => {
    expect(words(sheetHtml(content))).not.toMatch(/magnet/i);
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
  it('looks into the pocket of a magnet from a little to the side, but straighter where the edge of a seat would hide it', () => {
    // A stand-in for the drawn pictures: the edge covers six tenths of the magnet as soon as the look leans more than `free` degrees.
    const into = [0, 1, 0] as const, lean = (way: readonly number[]): number => (Math.acos(Math.min(1, -way[1]!)) * 180) / Math.PI;
    const look = (free: number) => ({ look: ({ way, only }: PictureAsk) => ({ ids: Uint16Array.from({ length: 100 }, (_, i) => (only || lean(way) <= free || i < 40 ? 2 : 1)) }) }) as unknown as Pick<PartPictures, 'look'>;
    const from = (free: number): number => lean(pocketLook(look(free), { show: [{ id: 'part' }, { id: 'magnet' }], width: 10, height: 10 }, [...into], ['magnet']));
    const [flat, seat, deep] = [from(90), from(15), from(1)] as const;
    expect(flat).toBeGreaterThan(20);
    expect(flat).toBeLessThan(25);
    expect(seat).toBeGreaterThan(5);
    expect(seat).toBeLessThanOrEqual(15);
    expect(deep).toBeCloseTo(0, 5);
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

it('names by part what was printed only to hold it, to be broken off first', () => {
  const words = (c: SheetContent): string => sheetHtml(c).replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, '');
  expect(words({ ...content, own: [{ key: 'a', what: 'two small props' }] })).toMatch(/Break off by hand what was printed to hold a part up: [^.]*: two small props\. Then cut or sand/);
  expect(words(content)).not.toContain('Break off by hand');
});
