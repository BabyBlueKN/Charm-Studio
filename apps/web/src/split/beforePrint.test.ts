import { describe, expect, it } from 'vitest';
import { lengthsFor } from '../state/units';
import { checkSummary, groupedFaults, checkStage, ESTIMATE, faultWords, lookedFor, verdictWords } from './beforePrint';

const NAMES: Record<string, string> = { '0.1': 'Head', '0.2': 'Mouth', '0.3': 'Left arm' }, name = (key: string): string => NAMES[key]!;
const mm = lengthsFor('mm').len, inch = lengthsFor('in').len;

describe('check before printing, in words', () => {
  it('says what is wrong with which part, and what to try', () => {
    const thin = faultWords({ kind: 'thin', part: '0.1', mm: 0.253 }, name, mm, 0.4);
    expect(thin).toMatchObject({ tag: 'Too thin to print', tone: 'warn', title: 'Head' });
    expect(thin.what).toBe('The wall here is about 0.25 mm thick. A 0.4 mm nozzle may leave it out.');
    const both = faultWords({ kind: 'overlap', part: '0.2', other: '0.1', mm: 1.04 }, name, mm, 0.4);
    expect(both).toMatchObject({ tag: 'In each other', tone: 'error', title: 'Mouth and Head' });
    expect(both.what).toBe('They run into each other by about 1 mm, so they do not fit together.');
    const stuck = faultWords({ kind: 'stuck', part: '0.2', other: '0.1', mm: 3 }, name, mm, 0.4);
    expect(stuck).toMatchObject({ tag: 'Does not go in', tone: 'error', title: 'Mouth into Head' });
    expect(stuck.what).toBe('Mouth cannot be pushed straight into Head: the shape of Head is in the way.');
    for (const w of [thin, both, stuck]) expect(w.fix).toMatch(/^Try: /);
  });
  it('says so when only the pegs keep a part out', () => {
    expect(faultWords({ kind: 'stuck', part: '0.2', other: '0.1', pegs: true, mm: 0 }, name, mm, 0.4).what).toBe('Mouth cannot be pushed into Head: its pegs or pins do not all point the same way.');
  });
  it('names a third part that is in the way', () => {
    expect(faultWords({ kind: 'stuck', part: '0.2', other: '0.1', blocker: '0.3', mm: 3 }, name, mm, 0.4).what).toBe('Mouth cannot be pushed straight into Head: Left arm is in the way.');
    // Its joint is fine, and something further off shuts it in.
    expect(faultWords({ kind: 'stuck', part: '0.2', other: '0.1', away: true, mm: 3 }, name, mm, 0.4).what).toBe('Mouth cannot get to its place: another piece of Head is in the way on every side.');
    expect(faultWords({ kind: 'stuck', part: '0.2', other: '0.1', blocker: '0.3', away: true, mm: 3 }, name, mm, 0.4).what).toBe('Mouth cannot get to its place: Left arm is in the way on every side.');
  });
  it('says of a flake or a flat edge what happens and what to do, as something to look at', () => {
    expect(faultWords({ kind: 'thin', flake: true, part: '0.1', mm: 0.04 }, name, mm, 0.4)).toEqual({ tag: 'Thin edge', tone: 'warn', title: 'Head', what: 'The edge here is thinner than 0.1 mm. It may come out a little open, or as a loose fin.', fix: 'Look at it in your printing program. A fin comes off with a fingernail.' });
  });
  it('never says 0 mm for a wall that is next to nothing, and gives inches to who wants them, but not for the nozzle', () => {
    expect(faultWords({ kind: 'thin', joint: true, part: '0.1', mm: 0.81 }, name, mm, 0.4)).toMatchObject({ tag: 'Thin wall at a joint', what: 'Only about 0.81 mm is left behind the joint here. It may break.' });
    expect(faultWords({ kind: 'thin', part: '0.1', mm: 0.004 }, name, mm, 0.4).what).toBe('The wall here is thinner than 0.05 mm. A 0.4 mm nozzle may leave it out.');
    expect(faultWords({ kind: 'thin', part: '0.1', mm: 0.254 }, name, inch, 0.4).what).toBe('The wall here is about 0.01 in thick. A 0.4 mm nozzle may leave it out.');
  });
  it('says where a pocket for a magnet is too near a wall, or has a wide roof', () => {
    const magnet = { diameterMm: 12, thickMm: 3 }, wall = faultWords({ kind: 'pocket-wall', part: '0.1', other: '0.3', magnet, mm: 0.62 }, name, mm, 0.4), roof = faultWords({ kind: 'pocket-roof', part: '0.1', other: '0.3', magnet, mm: 12.2 }, name, mm, 0.4);
    expect(wall).toMatchObject({ tone: 'warn', title: 'Head', what: 'Only about 0.62 mm of material is left at the pocket for the 12 × 3 mm magnet toward Left arm. It may break through.' });
    expect(roof.what).toContain('has a level roof 12.2 mm wide');
    for (const w of [wall, roof]) expect(w.fix).toMatch(/^Try: a smaller magnet/);
    expect(verdictWords([{ kind: 'pocket-wall' }, { kind: 'pocket-roof' }], 3)).toEqual({ tone: 'warn', text: '2 places to look at' });
    expect(lookedFor(0.4, true)).toMatch(/pushed into place, and pockets for magnets/);
  });
  it('gives a verdict by the worst finding, and never calls a figure ready', () => {
    expect(verdictWords([], 12)).toEqual({ tone: 'ok', text: 'Nothing found in 12 parts' });
    expect(verdictWords([{ kind: 'thin' }], 12)).toEqual({ tone: 'warn', text: '1 place to look at' });
    expect(verdictWords([{ kind: 'thin' }, { kind: 'stuck' }], 12)).toEqual({ tone: 'fail', text: '2 places to look at' });
    for (const t of [verdictWords([], 3).text, lookedFor(0.4), ESTIMATE]) expect(t).not.toMatch(/ready|perfect|will print|no problem/i);
    expect(lookedFor(0.4)).toMatch(/thinner than a 0\.4 mm nozzle.*run into each other.*pushed into place/);
    expect(ESTIMATE).toMatch(/estimates from the shape, not a test print/);
  });
  it('keeps cut warnings separate and starts at the worst place on each part', () => {
    const faults = [
      { kind: 'ragged', part: '0.1', mm: 0.4 }, { kind: 'leftover', part: '0.1', mm: 0.2 },
      { kind: 'ragged', part: '0.1', mm: 0.6 }, { kind: 'leftover', part: '0.1', mm: 0 },
    ] as const;
    expect(groupedFaults(faults)).toEqual([[3, 1], [2, 0]]);
    expect(verdictWords(faults, 1)).toEqual({ tone: 'warn', text: '4 places to look at' });
    expect(faultWords(faults[0], name, mm, 0.4)).toMatchObject({ tag: 'Ragged seam', title: 'Head', fix: expect.stringContaining('smoother') });
    expect(faultWords(faults[1], name, mm, 0.4)).toMatchObject({ tag: 'Piece left behind', title: 'Head', fix: expect.stringContaining('move the line') });
    expect(checkStage({ what: 'ragged', done: 0, of: 1 })).toContain('cut edges');
  });
  it('says when a seam was too long to look at closely', () => {
    const f = { kind: 'long-seam', part: '0.1', mm: 30_000 } as const;
    expect(faultWords(f, name, mm, 0.4)).toMatchObject({ tag: 'Seam not checked closely', title: 'Head', what: expect.stringContaining('may have been missed') });
    expect(verdictWords([f], 2).tone).toBe('warn');
    expect(checkSummary([f])).toBe('1 place needs a look');
    expect(groupedFaults([f, { kind: 'ragged', part: '0.1', mm: 1 }])).toEqual([[1], [0]]);
  });
  it('mentions leftover colors only when checked', () => {
    expect(lookedFor(0.4)).not.toContain('another color');
    expect(lookedFor(0.4, false, true)).toContain('another color');
  });
  it('gives a plane adjustment for flat cuts and a smoother line for drawn cuts', () => {
    const f = { kind: 'ragged', part: '0.1', mm: 0.5 } as const;
    expect(faultWords({ ...f, flat: true }, name, mm, 0.4).fix).toMatch(/move the plane.*draw a line along the edge/i);
    expect(faultWords(f, name, mm, 0.4).fix).toContain('smoother');
  });
  it('says how far it is', () => {
    expect(checkStage({ what: 'thin', done: 0.426, of: 1 })).toBe('Looking for thin walls… 42 %');
    expect(checkStage({ what: 'overlap', done: 1, of: 9 })).toMatch(/run into each other…$/);
    expect(checkStage({ what: 'stuck', done: 0.2, of: 1 })).toMatch(/put the parts together…$/);
  });
});

it('keeps place ids, groups by kind and part, and excludes flakes from the short count', () => {
  const faults = [
    { part: 'a', kind: 'thin', mm: 0.3 }, { part: 'b', kind: 'thin', mm: 0.1 },
    { part: 'a', kind: 'overlap', mm: 1 }, { part: 'a', kind: 'thin', mm: 0.2 },
    { part: 'a', kind: 'thin', mm: 0.01, flake: true }, { part: 'a', kind: 'stuck', mm: 0 },
    { part: 'a', kind: 'overlap', mm: 2 },
  ] as const;
  expect(groupedFaults(faults)).toEqual([[5], [6, 2], [1], [3, 0, 4]]);
  expect(checkSummary(faults)).toBe('6 places need a look');
  expect(checkSummary([faults[4]])).toBe('No fit problems found');
  expect(checkSummary([faults[0], faults[4]])).toBe('1 place needs a look');
});
