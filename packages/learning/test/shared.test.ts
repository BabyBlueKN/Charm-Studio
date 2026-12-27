import { describe, expect, it } from 'vitest';
import { joinShared, LearningRecord, newerShared, noShared, readShared, sharedFile, type Decision, type Shared, type Store } from '../src';

const memory = (text: string | null = null): Store & { text: string | null } => ({ text, read() { return this.text; }, write(t) { this.text = t; } });
const one = (over: Partial<Decision> = {}): Decision => ({ about: 'line-width', of: 'p-1', when: 1000, app: '1.0.0', situation: { kind: 'photo' }, usual: 1, proposed: 1, kept: 1.4, ...over });
const with_ = (decisions: Decision[], forgotten: Record<string, number> = {}): Shared => ({ decisions, forgotten });
/** What two devices do when they meet at the folder. */
const meet = (there: Shared, ...devices: LearningRecord[]): Shared => devices.reduce((at, r) => { r.take(at); return joinShared(at, newerShared(r.mine!, at)); }, there);

describe('the record of two devices', () => {
  it('takes the entries of both, the newest of each thing, in whatever order they come', () => {
    const a = with_([one(), one({ of: 'p-2', when: 5 })]), b = with_([one({ when: 2000, kept: 2 }), one({ about: 'print-minutes', from: 'print' })]);
    const all = joinShared(a, b);
    expect(all.decisions.map((d) => [d.about, d.of, d.kept])).toEqual([['line-width', 'p-2', 1.4], ['print-minutes', 'p-1', 1.4], ['line-width', 'p-1', 2]]);
    expect(joinShared(b, a, b)).toEqual(all);
    // At the same time the same one wins on both devices.
    const x = with_([one({ kept: 3 })]), y = with_([one({ kept: 4 })]);
    expect(joinShared(x, y)).toEqual(joinShared(y, x));
  });

  it('forgetting reaches the other device, for one entry, a kind and all of it', () => {
    let now = 5000;
    const phone = new LearningRecord(memory(), () => now), pc = new LearningRecord(memory(), () => now);
    phone.keep(one(), one({ of: 'p-2' }), one({ about: 'line-smooth' }));
    let folder = meet(noShared, phone, pc);
    expect(pc.decisions()).toHaveLength(3);
    pc.forget('line-width', 'p-2');
    folder = meet(folder, pc, phone);
    expect(phone.decisions().map((d) => `${d.about} ${d.of}`)).toEqual(['line-smooth p-1', 'line-width p-1']);
    phone.forget('line-width');
    folder = meet(folder, phone, pc);
    expect(pc.decisions().map((d) => d.about)).toEqual(['line-smooth']);
    pc.forget();
    folder = meet(folder, pc, phone);
    expect([phone.decisions(), folder.decisions, folder.forgotten]).toEqual([[], [], { '': 5000 }]);
    // Decided again it is there again, also with a clock that runs behind.
    now = 10;
    phone.keep(one({ when: 10, kept: 1.7 }));
    folder = meet(folder, phone, pc);
    expect(pc.decisions().map((d) => d.kept)).toEqual([1.7]);
  });

  it('switched off, a device gives and takes no entries, but what is forgotten goes both ways', () => {
    const phone = new LearningRecord(memory(), () => 9000), pc = new LearningRecord(memory(), () => 9000);
    phone.keep(one());
    let folder = meet(noShared, phone, pc);
    pc.setOn(false);
    phone.keep(one({ of: 'p-2' }));
    folder = meet(folder, phone, pc);
    expect([pc.on, pc.decisions().length, folder.decisions.length]).toEqual([false, 1, 2]);
    pc.forget('line-width');
    folder = meet(folder, pc, phone);
    expect([folder.decisions, phone.decisions(), phone.on]).toEqual([[], [], true]);
  });

  it('settles: once both have met, nothing is sent any more', () => {
    const phone = new LearningRecord(memory()), pc = new LearningRecord(memory());
    phone.keep(...Array.from({ length: 200 }, (_, i) => one({ of: `a-${i}`, when: i })));
    pc.keep(...Array.from({ length: 200 }, (_, i) => one({ of: `b-${i}`, when: i })));
    const folder = meet(noShared, phone, pc, phone, pc);
    expect(folder.decisions).toHaveLength(200);
    for (const r of [phone, pc]) expect(joinShared(folder, r.mine!)).toEqual(folder);
  });

  it('is read from the file whole or not at all', () => {
    const good = with_([one({ from: 'slice' })], { 'line-smooth': 3 });
    expect(readShared(JSON.parse(JSON.stringify(sharedFile(good))))).toEqual(good);
    for (const bad of [null, [], {}, { ...sharedFile(good), version: 2 }, { ...sharedFile(good), decisions: [one(), 5] }, { ...sharedFile(good), forgotten: { 'No Code': 1 } }, sharedFile(with_([{ ...one(), from: 'guess' as never }]))]) expect(readShared(bad)).toBeNull();
  });

  it('a record without sources that never met another device is stored as before', () => {
    const s = memory(), r = new LearningRecord(s);
    r.keep(one());
    expect(JSON.parse(s.text!)).toEqual({ version: 1, on: true, decisions: [one()] });
    r.keep(one({ of: 'e-1', from: 'print' }));
    expect(JSON.parse(s.text!)).toMatchObject({ version: 2 });
    expect(new LearningRecord(s).decisions().map((d) => d.from)).toEqual(['print', undefined]);
  });
});
