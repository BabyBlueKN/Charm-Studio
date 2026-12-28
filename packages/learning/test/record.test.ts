import { describe, expect, it } from 'vitest';
import { cleanDecision, LearningRecord, RECORD_VERSION, recordLimits, type Decision, type Store } from '../src';

const memory = (text: string | null = null): Store & { text: string | null } => ({ text, read() { return this.text; }, write(t) { this.text = t; } });
const one = (over: Partial<Decision> = {}): Decision => ({ about: 'line-width', of: 'p-1', when: 1000, app: '1.0.0', situation: { kind: 'photo', sizeMm: 65 }, usual: 1, proposed: 1, kept: 1.4, ...over });

describe('the record of decisions', () => {
  it('keeps a decision and gives it back from the same store', () => {
    const s = memory();
    expect(new LearningRecord(s).keep(one())).toBe(true);
    expect(new LearningRecord(s).decisions()).toEqual([one()]);
    expect(JSON.parse(s.text!)).toMatchObject({ version: 1, on: true });
  });

  it('replaces the earlier entry of the same thing, and only that one', () => {
    const r = new LearningRecord(memory());
    r.keep(one(), one({ about: 'line-smooth', kept: 40 }), one({ of: 'p-2', when: 1100 }));
    r.keep(one({ when: 2000, kept: 1.8 }));
    expect(r.decisions('line-width').map((d) => [d.of, d.kept])).toEqual([['p-2', 1.4], ['p-1', 1.8]]);
    expect(r.decisions('line-smooth')).toHaveLength(1);
    // Also when the clock was put back in between.
    r.keep(one({ when: 5, kept: 2.2 }));
    expect(r.decisions('line-width').filter((d) => d.of === 'p-1').map((d) => d.kept)).toEqual([2.2]);
  });

  it('leaves the oldest out first when one kind has too many, and keeps the other kinds', () => {
    const r = new LearningRecord(memory());
    r.keep(one({ about: 'other', when: 0 }));
    r.keep(...Array.from({ length: recordLimits.perKind + 5 }, (_, i) => one({ of: `p-${i}`, when: 10 + i })));
    const mine = r.decisions('line-width');
    expect(mine).toHaveLength(recordLimits.perKind);
    expect([mine[0]!.of, mine.at(-1)!.of]).toEqual(['p-5', `p-${recordLimits.perKind + 4}`]);
    expect(r.decisions('other')).toHaveLength(1);
  });

  it('stays within its limits in number and in size over all kinds', () => {
    const s = memory(), r = new LearningRecord(s);
    r.keep(...Array.from({ length: 2000 }, (_, i) => one({ about: `kind-${i % 20}`, of: `p-${i}`, when: i })));
    expect(r.decisions()).toHaveLength(recordLimits.entries);
    expect(r.decisions()[0]!.when).toBe(1000);
    const word = 'x'.repeat(40), long = Object.fromEntries(Array.from({ length: recordLimits.facts }, (_, i) => [`fact${i}`, word]));
    r.keep(...Array.from({ length: 1000 }, (_, i) => one({ about: `big-${i % 10}`, of: `q-${i}`, when: 5000 + i, situation: long })));
    expect(s.text!.length).toBeLessThan(recordLimits.characters + 100);
    expect(r.decisions().at(-1)!.of).toBe('q-999');
    expect(r.decisions().length).toBeGreaterThan(500);
  });

  it('leaves broken entries out and keeps the good ones', () => {
    const broken = [null, 5, [], {}, one({ kept: NaN }), one({ when: -1 }), { ...one(), situation: null }, { ...one(), kept: 'as-drawn' }, one({ about: 'No Good' })];
    const s = memory(JSON.stringify({ version: 1, on: true, decisions: [...broken, one()] }));
    expect(new LearningRecord(s).decisions()).toEqual([one()]);
  });

  it.each([['nothing', null], ['no JSON', '{{'], ['a list', '[]'], ['no decisions', '{"version":1}'], ['a text', '"x"'], ['no version', '{"decisions":[]}']])('starts empty from %s', (_, text) => {
    const r = new LearningRecord(memory(text));
    expect([r.on, r.decisions()]).toEqual([true, []]);
    expect(r.keep(one())).toBe(true);
    expect(r.decisions()).toHaveLength(1);
  });

  it('has no place for names, file names and texts', () => {
    for (const text of ['Emma', 'goat.png', 'for anna', 'C:/pictures', 'x'.repeat(41), 'é', '']) {
      expect(cleanDecision(one({ of: text })), text).toBeNull();
      expect(cleanDecision(one({ situation: { kind: text } })), text).toBeNull();
      expect(cleanDecision(one({ usual: text, proposed: text, kept: text })), text).toBeNull();
    }
    expect(cleanDecision({ ...one(), fileName: 'goat.png' })).toEqual(one());
    expect(cleanDecision(one({ situation: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`f${i}`, i])) }))).toBeNull();
  });

  it('keeps nothing new while it is off, and what there was stays', () => {
    const s = memory(), r = new LearningRecord(s);
    r.keep(one());
    r.setOn(false);
    expect([r.on, r.keep(one({ of: 'p-2' })), r.decisions().length]).toEqual([false, false, 1]);
    r.forget();
    expect([new LearningRecord(s).on, r.decisions().length]).toEqual([false, 0]);
    r.setOn(true);
    expect([r.on, s.text]).toEqual([true, null]);
  });

  it('forgets one kind or all', () => {
    const r = new LearningRecord(memory());
    r.keep(one(), one({ about: 'line-smooth', kept: 40 }));
    r.forget('line-width');
    expect(r.decisions().map((d) => d.about)).toEqual(['line-smooth']);
    r.forget();
    expect(r.decisions()).toEqual([]);
  });

  it('leaves the record of a newer app alone, except to forget all of it', () => {
    const text = JSON.stringify({ version: RECORD_VERSION + 1, on: true, decisions: [one()], more: 1 }), s = memory(text), r = new LearningRecord(s);
    expect([r.on, r.decisions().length, r.keep(one()), r.setOn(false), r.forget('line-width'), s.text]).toEqual([false, 0, false, false, false, text]);
    r.forget();
    expect(r.on).toBe(true);
  });

  it('adds to what another window kept meanwhile', () => {
    const s = memory(), a = new LearningRecord(s), b = new LearningRecord(s);
    a.keep(one());
    b.keep(one({ of: 'p-2' }));
    a.keep(one({ of: 'p-3' }));
    expect(b.decisions().map((d) => d.of)).toEqual(['p-1', 'p-2', 'p-3']);
  });

  it('goes on without a store that works', () => {
    const r = new LearningRecord({ read() { throw Error('no'); }, write() { throw Error('full'); } });
    expect([r.on, r.decisions(), r.keep(one()), r.setOn(false), r.forget()]).toEqual([true, [], false, false, false]);
  });
});
