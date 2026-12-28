/** Faults an independent review found in the record, the evidence and the learners, and random changes on several devices that meet now and then. */
import { describe, expect, it } from 'vitest';
import { COLOUR, joinShared, learn, learnColour, learnFactor, LearningRecord, noShared, readEvidence, readShared, recordLimits, sharedFile, type Change, type Decision, type Shared, type Store, type Value } from '../src';

const memory = (text: string | null = null): Store & { text: string | null; full: boolean } => ({ text, full: false, read() { return this.text; }, write(t) { if (this.full) throw Error('full'); this.text = t; } });
const one = (over: Partial<Decision> = {}): Decision => ({ about: 'line-width', of: 'p-1', when: 1000, app: '1.0.0', situation: { kind: 'photo' }, usual: 1, proposed: 1, kept: 1.4, ...over });
/** As it comes out of a file. */
const again = (s: Shared): Shared => { const r = readShared(JSON.parse(JSON.stringify(sharedFile(s)))); expect(r, 'can be read again').toEqual(JSON.parse(JSON.stringify(s))); return r!; };
/** One device meets the folder: it takes what is there, and the folder joins what the device answers. */
function meet(there: Shared, r: LearningRecord): Shared {
  if (!r.take(there)) return there;
  const answer = r.answer(there);
  if (!answer) return there;
  // What is written can be read, by the folder and by the next device.
  return again(joinShared(there, again(answer))!);
}
const words = (r: { decisions: readonly Decision[] } | LearningRecord): string[] => (r instanceof LearningRecord ? r.decisions() : r.decisions).map((d) => `${d.about} ${d.of} ${d.kept}`).sort();

describe('what is removed', () => {
  it('stays gone on a device that was away, after "Forget all" and more removals than any list could hold', () => {
    let now = 5000;
    const phone = new LearningRecord(memory(), () => now), pc = new LearningRecord(memory(), () => now);
    phone.keep(one({ of: 'old' }));
    let folder = meet(meet(noShared, phone), pc);
    pc.forget();
    folder = meet(folder, pc);
    for (let round = 0; round < 6; round++) {
      now += 1000;
      const all = Array.from({ length: 200 }, (_, i) => one({ of: `r-${round}-${i}`, when: now }));
      pc.keep(...all);
      for (const d of all) { now++; pc.forget(d.about, d.of); }
      folder = meet(folder, pc);
    }
    folder = meet(folder, phone);
    folder = meet(folder, pc);
    expect([words(phone), words(pc), words(folder)]).toEqual([[], [], []]);
  });
  it('is only what was seen: an entry of the other device that nobody here saw yet stays, also an earlier one', () => {
    for (const forget of [(r: LearningRecord) => r.forget('line-width'), (r: LearningRecord) => r.forget(), (r: LearningRecord) => r.forget('line-width', 'p-1')]) {
      const phone = new LearningRecord(memory(), () => 9000), pc = new LearningRecord(memory(), () => 9000);
      phone.keep(one());
      let folder = meet(meet(noShared, phone), pc);
      phone.keep(one({ of: 'unseen', when: 2000 }));
      forget(pc);
      for (const r of [pc, phone, pc]) folder = meet(folder, r);
      expect([words(phone), words(pc)]).toEqual([['line-width unseen 1.4'], ['line-width unseen 1.4']]);
    }
  });
  it('goes on working with a time in it that cannot be right', () => {
    const s = memory(JSON.stringify({ version: 2, on: true, decisions: [one({ of: 'far', when: 1e30 })], shared: true, forgotten: { '': 1e30 }, me: 'd-1', seen: { 'd-1': 1e30 } })), r = new LearningRecord(s);
    expect(r.decisions()).toEqual([]);
    r.keep(one());
    r.keep(one({ kept: 2 }));
    expect(r.decisions().map((d) => d.kept)).toEqual([2]);
    expect(Number.isSafeInteger(r.decisions()[0]!.when)).toBe(true);
    const other = new LearningRecord(memory());
    meet(meet(noShared, r), other);
    expect(words(other)).toEqual(['line-width p-1 2']);
    for (const wrong of [1e30, 1.5, Number.MAX_SAFE_INTEGER]) expect(readShared({ ...sharedFile(noShared), seen: { 'd-1': wrong }, forgotten: { '': wrong } }), String(wrong)).toBeNull();
  });
  it('nothing is sent while this device could not note that it shares', () => {
    const s = memory(), r = new LearningRecord(s, () => 5000);
    r.keep(one());
    s.full = true;
    expect(r.take(noShared)).toBe(false);
    s.full = false;
    r.forget();
    expect(words(r)).toEqual([]);
  });
});

describe('results from a file', () => {
  const line = (about: string, situation: object, usual: unknown, turnedOut: unknown, from = 'slice') => JSON.stringify({ about, situation, usual, turnedOut, from, source: 'made up' });
  const read = (...rows: string[]) => readEvidence(rows.join('\n'), 1, '1.0.0');
  const SLICE = { case: 'fig-a', printer: 'x2d', colours: 'one', estimate: 1 };
  it('never move the start values of a picture, or anything else that is no named kind', () => {
    const e = read(...[1, 2, 3].flatMap((n) => [line('picture-line-smooth', { case: `p-${n}` }, 0, 100, 'print'), line('picture-line-width', { case: `p-${n}` }, 1, 3, 'hand-made'), line('model-colour', { case: `m-${n}`, r: 1, g: 2, b: 3 }, 's-a', 's-b', 'print'), line('new-kind', { case: `n-${n}` }, 1, 2)]));
    expect(e.facts).toEqual([]);
    expect(e.refused).toHaveLength(12);
    expect(learn(e.facts, { about: 'picture-line-smooth', min: 0, max: 100, step: 5 }, {}, 0)).toMatchObject({ value: 0, learned: false });
  });
  it('need the model or print they are from', () => {
    const { case: _, ...rest } = SLICE, e = read(line('print-grams', rest, 10, 20), line('print-grams', rest, 11, 21), line('print-grams', rest, 12, 24));
    expect(e.facts).toEqual([]);
    expect(e.refused.map((r) => r.why)).toEqual(['no-case', 'no-case', 'no-case']);
    // And one that comes another way still counts for nothing.
    const facts = [10, 11, 12].map((g, i): Decision => ({ ...one({ about: 'print-grams', of: `e-${i}`, usual: g, proposed: g, kept: 2 * g, from: 'slice' }), situation: rest as Record<string, Value> }));
    expect(learnFactor(facts, 'print-grams', rest as Record<string, Value>)).toMatchObject({ factor: 1, learned: false });
  });
  it.each([
    ['minutes below nothing', line('print-minutes', SLICE, -1, 5)], ['a weight as a word', line('print-grams', SLICE, 'much', 'more')], ['a printer that is a number', line('print-grams', { ...SLICE, printer: 5 }, 1, 2)], ['colours nobody knows', line('print-grams', { ...SLICE, colours: 3 }, 1, 2)],
    ['no version of the estimate', line('print-grams', { case: 'a', printer: 'x2d', colours: 'one' }, 1, 2)], ['a thousand times as much', line('print-grams', SLICE, 1, 1000)], ['a print by hand', line('print-grams', SLICE, 1, 2, 'hand-made')],
    ['another answer', line('held-on-plate', { case: 'a' }, 'held', 'smooth', 'print')], ['a foot below nothing', line('held-on-plate', { case: 'a', grip: -2 }, 'held', 'came-loose', 'print')], ['held in a sliced file', line('held-on-plate', { case: 'a' }, 'held', 'held')],
    ['a part with itself', line('parts-together', { case: 'a', a: 'head', b: 'head' }, 'apart', 'apart', 'hand-made')], ['a cut without its parts', line('parts-together', { case: 'a' }, 'apart', 'apart', 'hand-made')], ['a surface nobody knows', line('print-surface', { case: 'a' }, 'smooth', 'odd', 'print')],
  ])('each field is checked: %s', (_, row) => { expect(read(row).facts).toEqual([]); });
  it('of the named kinds are taken, without fields that kind does not have', () => {
    const e = read(line('print-grams', { ...SLICE, plate: 3, size: '15cm', other: 'x' }, 10, 12), line('held-on-plate', { case: 'a', printer: 'a1', brim: false, gripLeast: 1, gripMost: 5 }, 'held', 'came-loose', 'print'), line('print-surface', { case: 'a', side: 'back' }, 'smooth', 'over-support', 'print'), line('connector-fit', { case: 'a' }, 'fits', 'too-tight', 'print'), line('parts-together', { case: 'a', a: 'sleeves', b: 'body' }, 'apart', 'one-piece', 'hand-made'));
    expect(e.refused).toEqual([]);
    expect(e.facts.map((d) => d.situation)).toEqual([{ ...SLICE, plate: 3, size: '15cm' }, { brim: 'no', case: 'a', gripLeast: 1, gripMost: 5, printer: 'a1' }, { case: 'a', side: 'back' }, { case: 'a' }, { a: 'body', b: 'sleeves', case: 'a' }]);
  });
});

describe('a filament for a colour', () => {
  it('goes by what is known of that colour, not by how well another one went', () => {
    let n = 0;
    const chose = (model: string, [r, g, b]: number[], usual: string, kept: string): Decision => one({ about: COLOUR, of: `m-${++n}`, when: n, situation: { case: model, r: r!, g: g!, b: b! }, usual, proposed: usual, kept });
    const red = [200, 20, 20], blue = [20, 40, 200], all = [...['a', 'b', 'c'].map((m) => chose(m, red, 's-rule', 's-red')), chose('d', blue, 's-blue-1', 's-blue-1'), chose('e', blue, 's-blue-2', 's-blue-2')];
    expect(learnColour(all, [200, 20, 20]).filament).toBe('s-red');
    expect(learnColour(all, [20, 40, 200]).filament).toBeNull();
  });
});

/** The same numbers for the same seed. */
const dice = (seed: number) => { let s = seed; return (n: number): number => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n; }; };

describe('random changes on devices that meet now and then', () => {
  /**
   * What is right is worked out beside it: every entry has a value of its own, and it is dead from the moment one device that had it forgot it or
   * decided the same thing again. `same`: both may decide the same thing, then one of the two stays.
   */
  function play(seed: number, same: boolean, crowded = 0): void {
    const roll = dice(seed), clocks = [0, 0, 0].map(() => roll(100_000)), stores = clocks.map(() => memory()), devices = stores.map((s, i) => new LearningRecord(s, () => ++clocks[i]!));
    const made = new Map<number, string>(), dead = new Set<number>(), keys = new Map<string, number>();
    // Devices that were here once, long ago, and have nothing left.
    let folder: Shared = { decisions: [], seen: Object.fromEntries(Array.from({ length: crowded }, (_, i) => [`x-${i}`, i])) }, next = 0;
    const had = (i: number) => devices[i]!.decisions();
    // Back again on one device; removed on another one that still had the earlier copy, it may be either.
    const revived = new Set<number>(), either = new Set<number>(), goes = (v: number) => { dead.add(v); if (revived.has(v)) either.add(v); };
    const undo: { i: number; value: number; done: Change }[] = [];
    for (let step = 0; step < 120; step++) {
      const i = roll(3), r = devices[i]!, what = roll(100);
      if (what < 45) {
        const about = `kind-${roll(3)}`, of = same ? `k-${roll(6)}` : `d${i}-${roll(6)}`, value = ++next, before = had(i).filter((d) => d.about === about && d.of === of);
        // Clocks are wrong now and then.
        if (roll(8) === 0) clocks[i] = roll(100_000);
        const done = r.keepFor([one({ about, of, when: ++clocks[i]!, kept: value })]);
        if (done) { undo.push({ i, value, done }); made.set(value, `${about}|${of}`); keys.set(`${about}|${of}`, (keys.get(`${about}|${of}`) ?? 0) + 1); before.forEach((d) => goes(Number(d.kept))); }
      } else if (what < 62) {
        const all = had(i), d = all[roll(all.length || 1)], scope = roll(10), gone = !d ? [] : scope < 7 ? [d] : scope < 9 ? all.filter((o) => o.about === d.about) : all;
        if (d && (scope < 7 ? r.forget(d.about, d.of) : scope < 9 ? r.forget(d.about) : r.forget())) gone.forEach((o) => goes(Number(o.kept)));
      } else if (what < 66) r.setOn(!r.on);
      else if (what < 70) stores[i]!.full = !stores[i]!.full;
      else if (what < 74) r.take(folder); // The answer never arrives.
      else if (what < 80 && undo.length) {
        const { i: at, value, done } = undo.splice(roll(undo.length), 1)[0]!, r2 = devices[at]!, there = had(at).some((d) => d.kept === value && r2.isMine(d));
        // Exactly that one goes, and what it took the place of lives again.
        expect(r2.takeBack(done) && there, `seed ${seed}: undo`).toBe(there && !stores[at]!.full);
        if (there && !stores[at]!.full) { goes(value); done.before.forEach((d) => { dead.delete(Number(d.kept)); revived.add(Number(d.kept)); }); }
      }
      else folder = meet(folder, r);
    }
    stores.forEach((s) => { s.full = false; });
    devices.forEach((r) => r.setOn(true));
    for (let round = 0; round < 2; round++) for (const r of devices) folder = meet(folder, r);
    stores.forEach((s, i) => expect(words(new LearningRecord(memory(s.text))), `seed ${seed}: stored`).toEqual(words(devices[i]!)));
    const end = words(folder);
    for (const r of devices) expect(words(r), `seed ${seed}: all the same`).toEqual(end);
    const left = folder.decisions.map((d) => Number(d.kept));
    expect(left.filter((v) => dead.has(v) && !either.has(v)), `seed ${seed}: brought back`).toEqual([]);
    expect(new Set(folder.decisions.map((d) => `${d.about}|${d.of}`)).size, `seed ${seed}: doubled`).toBe(left.length);
    if (!same) expect(left.filter((v) => !either.has(v)).sort((a, b) => a - b), `seed ${seed}: lost`).toEqual([...made.keys()].filter((v) => !dead.has(v) && !either.has(v)));
    const settled = meet(folder, devices[0]!);
    expect(JSON.stringify(settled), `seed ${seed}: settled`).toBe(JSON.stringify(folder));
  }
  it('nothing is lost, doubled or brought back, 1000 orders', () => { for (let s = 1; s <= 1000; s++) play(s, false); });
  it('the same in a folder that knows nearly as many devices as it can, 300 orders', () => { for (let s = 1; s <= 300; s++) play(s, s % 2 === 0, recordLimits.devices - s % 3); });
  it('the same when both decide the same things: one of two stays, and what is dead stays dead, 1000 orders', () => { for (let s = 1; s <= 1000; s++) play(s, true); });
  it('two answers about one print end as one of them, whole', () => {
    const answer = (when: number, came: string, ...more: [string, string][]) => [one({ about: 'held-on-plate', of: 'p-1', when, situation: { case: 'p-1' }, usual: 'held', proposed: 'held', kept: came, from: 'print' }), ...more.map(([about, kept]) => one({ about, of: 'p-1', when, situation: { case: 'p-1' }, usual: 'smooth', proposed: 'smooth', kept, from: 'print' }))];
    for (const [first, second] of [[1, 2], [2, 1], [5, 5]] as const) {
      const phone = new LearningRecord(memory(), () => 9), pc = new LearningRecord(memory(), () => 9);
      phone.keep(...answer(first, 'held', ['print-surface', 'smooth']));
      pc.keep(...answer(second, 'came-loose'));
      let folder = noShared;
      for (const r of [phone, pc, phone, pc]) folder = meet(folder, r);
      expect(words(phone)).toEqual(words(pc));
      expect([['held-on-plate p-1 came-loose'], ['held-on-plate p-1 held', 'print-surface p-1 smooth']]).toContainEqual(words(pc));
    }
  });
  it('a full record stays within its limits, and settles', () => {
    const devices = [0, 1].map((i) => new LearningRecord(memory(), () => 50_000 + i));
    devices.forEach((r, i) => r.keep(...Array.from({ length: recordLimits.perKind }, (_, k) => one({ of: `d${i}-${k}`, when: 2 * k + i }))));
    let folder = noShared;
    for (let n = 0; n < 2; n++) for (const r of devices) folder = meet(folder, r);
    expect(folder.decisions).toHaveLength(recordLimits.perKind);
    expect(words(devices[0]!)).toEqual(words(folder));
    expect(Math.min(...folder.decisions.map((d) => d.when))).toBe(recordLimits.perKind);
  });
});

describe('what is written can be read again', () => {
  /** A folder that knows this many devices; those from `live` on have an entry. */
  const crowd = (live: number): Shared => {
    const names = Array.from({ length: recordLimits.devices }, (_, i) => `x-${i}`);
    return { seen: Object.fromEntries(names.map((by, i) => [by, 1_000_000 + i])), decisions: names.slice(0, live).map((by, i) => ({ ...one({ about: `line-${i % 2 ? 'width' : 'smooth'}`, of: `c-${i}`, when: 10 + i }), by, n: 1_000_000 + i })) };
  };
  it('an old device that meets 200 others keeps the number of its own entries, and what it removes stays gone', () => {
    const old = new LearningRecord(memory(), () => 50);
    old.keep(one({ of: 'mine' }));
    let folder = meet(noShared, old);
    folder = meet(again(joinShared(folder, crowd(5))!), old);
    folder = meet(folder, old);
    expect(words(folder)).toContain('line-width mine 1.4');
    expect(words(old)).toEqual(words(folder));
    old.forget('line-width', 'mine');
    old.keep(one({ of: 'next' }));
    for (let i = 0; i < 2; i++) folder = meet(folder, old);
    expect(words(folder).filter((w) => !w.includes(' c-'))).toEqual(['line-width next 1.4']);
  });
  it('entries of more devices than may be known are refused before anything is changed', () => {
    const s = memory(), r = new LearningRecord(s, () => 50), folder = crowd(recordLimits.devices);
    r.keep(one({ of: 'mine' }));
    const text = s.text;
    expect([r.fits(folder), r.take(folder), s.text === text]).toEqual([false, false, true]);
    expect(joinShared(folder, { decisions: [{ ...one({ of: 'y', when: 9999 }), by: 'y-1', n: 1 }], seen: { 'y-1': 1 } })).toBeNull();
    expect(words(r)).toEqual(['line-width mine 1.4']);
  });
  it.each([['picture-line-smooth', 130], ['picture-line-smooth', -5], ['picture-line-width', 40], ['picture-line-width', 0.4]])('%s at %d, which its control cannot have, is read as it is, never kept anew and never proposed', (about, kept) => {
    const ok = about === 'picture-line-smooth' ? 0 : 1, d = one({ about, usual: ok, proposed: ok, kept });
    expect(readShared(JSON.parse(JSON.stringify(sharedFile({ seen: { 'd-1': 5 }, decisions: [{ ...d, by: 'd-1', n: 5 }] }))))).toEqual({ seen: { 'd-1': 5 }, decisions: [{ ...d, by: 'd-1', n: 5 }] });
    expect(new LearningRecord(memory()).keep(d)).toBe(false);
    const old = Array.from({ length: 9 }, (_, i) => ({ ...d, of: `p-${i}` })), r = new LearningRecord(memory(JSON.stringify({ version: 1, on: true, decisions: old })));
    expect(r.decisions()).toHaveLength(9);
    expect(learn(r.decisions(), { about, min: 0, max: 200, step: 0.1 }, {}, ok)).toMatchObject({ value: ok, learned: false, from: 0 });
  });
});
