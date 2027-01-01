import { describe, expect, it } from 'vitest';
import type { Risk } from '@charm-studio/bambu3mf';
import { allWords, answersOf, CHECKS, inOrder, lightOfAll, lineOf, type Asked, type CheckId } from './checkRules';
import type { HeldPart } from './HoldCheck';
import type { LookKind, LookRow } from './looks';
import type { ShakyPart } from './standWords';

type Leg = { atMm: number; aloneMm: number; slim: number; of?: number };
const part = (key: string, { area = 200, brim = 0, fine = true, leg = null as Leg | null } = {}): HeldPart => ({
  key, part: key, name: `Part ${key}`, feet: true, hold: { areaMm2: area, heightMm: 30, places: 1, lever: 1, need: fine ? 'ok' : 'foot', has: { brimMm: brim, foot: false }, fine },
  stand: { count: leg ? 1 : 0, mm2: leg ? 2 : 0, leg, beside: 0, lever: 1, passes: 0 },
});
const shaky = (p: HeldPart, why: Risk['why'], failed = false): ShakyPart => ({ key: p.key, part: p.part, name: p.name, risk: { why, heightMm: 30, footMm2: 5, ...(failed && { failed: true as const }) } });
const seen = (kind: LookKind, grade: 1 | 2 | 3) => ({ key: '0', plate: {} as never, row: { key: kind, kind, grade, line: `It says ${kind}`, help: [], places: [] } satisfies LookRow });
const ask = (more: Partial<Asked> = {}): Asked => ({ parts: [part('a'), part('b')], risky: [], moved: [], tiny: [], support: 'none', laid: () => false, clash: false, layers: null, ...more });
const lights = (a: Asked): Partial<Record<CheckId, string>> => Object.fromEntries(answersOf(a).flatMap((q) => (q.light === 'good' ? [] : [[q.id, q.light]])));
const of = (a: Asked, id: CheckId) => answersOf(a).find((q) => q.id === id)!;
const LEG: Leg = { atMm: 12.4, aloneMm: 9.5, slim: 1.7 };

describe('the one check before saving', () => {
  it('asks the same eight questions each time, and says which only the layers answer', () => {
    expect(answersOf(ask()).map((q) => q.id)).toEqual(CHECKS);
    expect(lights(ask())).toEqual({ cool: 'later' });
    expect(allWords(answersOf(ask()))).toBe('7 of 8 checks good so far');
    const sliced = answersOf(ask({ layers: { seen: [], whole: true } }));
    expect([allWords(sliced), lightOfAll(sliced)]).toEqual(['All 8 checks good', 'good']);
  });
  it('names a part whose hem hangs out over nothing, though no piece of it starts in the air', () => {
    // As measured of a real figure that came out with loops below, and that all eight had called good.
    const hangs = (key: string, mm2: number, leg: Leg | null = null): HeldPart => { const p = part(key, { leg }); return { ...p, stand: { ...p.stand!, hangs: { mm2, atMm: 10.3 } } }; }, shirt = hangs('a', 75.6);
    const all = ask({ parts: [shirt, part('b')] }), { light, says, rows } = of(all, 'air');
    expect([light, says, lightOfAll(answersOf(all))]).toEqual(['look', '1 part hangs over nothing', 'look']);
    expect(rows).toMatchObject([{ parts: ['a'], line: 'The underside of Part a hangs over nothing, 10 mm up. It comes out in loops there.', fix: 'lay' }]);
    // Laid as well as it goes: our support where it reaches, else a cut.
    const ways = { ours: (k: string) => k === 'a' }, laid = ask({ parts: [shirt, hangs('b', 20)], laid: () => true, ways, support: 'own' });
    expect(of(laid, 'air').rows.map((r) => [r.parts, r.fix, r.also])).toEqual([[['a'], 'ours', 'cut'], [['b'], 'cut', undefined]]);
    expect(of(laid, 'air').rows[0]!.line).toContain('where our support does not reach');
    // A few lines are no hem; one named for a piece in the air is not named twice; and Bambu Studio's support goes below all of it.
    expect(of(ask({ parts: [hangs('a', 7)] }), 'air').light).toBe('good');
    // A ledge that stands out too far is said at any size, with its own height.
    const ledge = { ...shirt, stand: { ...shirt.stand!, hangs: { mm2: 0, atMm: 10.3, ledgeMm: 21 } } };
    expect(of(ask({ parts: [ledge] }), 'air')).toMatchObject({ light: 'look', rows: [{ line: 'The underside of Part a hangs over nothing, 21 mm up. It comes out in loops there.' }] });
    expect(of(ask({ parts: [hangs('a', 75, LEG)] }), 'air').rows).toHaveLength(1);
    expect(of(ask({ parts: [shirt], support: 'studio' }), 'air').light).toBe('good');
  });
  it('is red only for a tip as small as those that fell, and for what the print head would hit', () => {
    const p = part('a');
    for (const [risk, light] of [[shaky(p, 'tip', true), 'stop'], [shaky(p, 'tip'), 'look'], [shaky(p, 'neck'), 'look'], [shaky(p, 'top'), 'look']] as const) expect(of(ask({ risky: [risk] }), 'stands').light, risk.risk.why).toBe(light);
    expect(lights(ask({ clash: true }))).toEqual({ room: 'stop', cool: 'later' });
    expect(lights(ask({ parts: [part('a', { fine: false, area: 5, leg: LEG }), p], tiny: ['Part b'], layers: { seen: [seen('air', 3), seen('hot', 1), seen('ring', 3)], whole: true } }))).toEqual({ held: 'look', air: 'look', thin: 'look', first: 'look', brim: 'look', cool: 'look' });
  });
  it('names a part that may fall over once, not among those that may come off too', () => {
    const a = part('a', { fine: false }), b = part('b', { fine: false }), all = ask({ parts: [a, b], risky: [shaky(a, 'top')], moved: ['b'] });
    expect([of(all, 'stands').says, of(all, 'held').says]).toEqual(['1 part may fall over', '1 part may come off']);
    expect(of(all, 'held').rows).toEqual([]);
    expect([ask({ parts: [part('a'), b], risky: [shaky(b, 'tip')] }), ask({ parts: [b], risky: [shaky(b, 'tip')] }), ask()].map((q) => of(q, 'held').says)).toEqual(['The others hold', 'Not before it stands', 'All do']);
  });
  it('says each finding in one line that can be read by itself', () => {
    const line = (id: CheckId, light: 'stop' | 'look' | 'good', says: string) => lineOf({ id, light, says, rows: [] });
    expect(line('stands', 'stop', '6 parts may fall over')).toBe('6 parts may fall over');
    expect(line('held', 'look', '1 part may come off')).toBe('1 part may come off the plate');
    expect(line('air', 'look', '1 part does')).toBe('Starts in the air: 1 part does');
    expect(line('held', 'look', 'Seen in the layers')).toBe('Holds on the plate: seen in the layers');
    expect(line('brim', 'good', 'No brim needed')).toBe('Brim');
  });
  it('counts what a joined foot would hold where its button is: under what may come off', () => {
    const a = part('a', { fine: false }), q = shaky(a, 'top'), tall: ShakyPart = { ...q, risk: { ...q.risk, footHelps: true } }, all = ask({ parts: [a, part('b')], risky: [tall] });
    expect([of(all, 'stands').light, of(all, 'held').light, of(all, 'held').says]).toEqual(['good', 'look', '1 part may come off']);
    expect(of({ ...all, risky: [{ ...tall, risk: { ...tall.risk, failed: true } }] }, 'held').light).toBe('stop');
  });
  it('names what may come off or is tall for its foot itself where nothing beside it does, with one button for all', () => {
    const tall = (p: HeldPart): ShakyPart => { const q = shaky(p, 'top'); return { ...q, risk: { ...q.risk, footHelps: true } }; }, [a, b, c] = [part('a', { fine: false }), part('b', { fine: false }), part('c', { fine: false })];
    const all = ask({ parts: [a, b, c], risky: [tall(a), tall(b)], alone: true });
    expect(of(all, 'stands').rows).toMatchObject([{ line: 'Part a and Part b are tall for their feet and may fall over.', parts: ['a', 'b'], fix: 'foot' }]);
    expect(of(all, 'held').rows).toMatchObject([{ line: 'Part c may come off the plate while printing.', parts: ['c'], fix: 'foot' }]);
    expect(answersOf(ask({ parts: [a, b, c], risky: [tall(a), tall(b)] })).flatMap((q) => q.rows)).toEqual([]);
  });
  it('offers another side first for what begins in the air, then our own support or a cut, and never the slicer’s support', () => {
    const parts = [part('a', { leg: LEG }), part('b')], air = (more: Partial<Asked>) => { const { light, says, rows } = of(ask({ parts, ...more }), 'air'); return [light, says, ...rows.map((r) => [r.line, r.fix, r.parts])]; };
    expect(air({})).toEqual(['look', '1 part does', ['A piece of Part a begins in the air, 12 mm up. It grows 10 mm by itself.', 'lay', ['a']]]);
    expect(air({ parts: [part('a', { leg: { ...LEG, aloneMm: 1.4 } })] })).toEqual(['look', '1 part does', ['A piece of Part a begins in the air, 12 mm up.', 'lay', ['a']]]);
    expect(air({ parts: [part('a', { leg: { ...LEG, of: 6 } })] })).toEqual(['look', '1 part does', ['6 pieces of Part a begin in the air, 12 mm up. One grows 10 mm by itself.', 'lay', ['a']]]);
    // Where neither can be done.
    expect(air({ laid: () => true })).toEqual(['look', '1 part does', ['A piece of Part a begins in the air, 12 mm up. It grows 10 mm by itself.', undefined, ['a']]]);
    const ways = (ours: boolean) => ({ laid: () => true, ways: { ours: () => ours } });
    expect(of(ask({ parts, ...ways(true) }), 'air').rows).toMatchObject([{ fix: 'ours', also: 'cut', parts: ['a'] }]);
    expect(of(ask({ parts, ...ways(false) }), 'air').rows).toMatchObject([{ fix: 'cut', parts: ['a'] }]);
    // Parts of several files: our support, but no cut.
    const here = (ours: boolean) => of(ask({ parts, laid: () => true, ways: { ours: () => ours, cut: false } }), 'air').rows.map((r) => [r.fix, r.also]);
    expect([here(true), here(false)]).toEqual([[['ours', undefined]], [[undefined, undefined]]]);
    // One line for each, as what helps one does not help the other.
    expect(of(ask({ parts: [parts[0]!, part('c', { leg: LEG })], laid: () => true, ways: { ours: (key) => key === 'c' } }), 'air').rows.map((r) => [r.parts, r.fix])).toEqual([[['a'], 'cut'], [['c'], 'ours']]);
    expect(air({ support: 'own', laid: () => true })).toEqual(['look', '1 part does', ['A piece of Part a begins in the air, 12 mm up, where our support does not reach. It grows 10 mm by itself.', undefined, ['a']]]);
    // Chosen by a person: it is said, and never called good.
    expect(air({ support: 'studio' })).toEqual(['look', '1 part begins on support', ['Only Bambu Studio’s support holds Part a.', 'lay', ['a']]]);
    expect(air({ support: 'studio', ...ways(false) })).toEqual(['look', '1 part begins on support', ['Only Bambu Studio’s support holds Part a.', 'cut', ['a']]]);
    expect(air({ support: 'studio', parts: [part('b')] })).toEqual(['good', 'Nothing does']);
    expect(air({ support: 'studio', parts: [part('a', { leg: { ...LEG, slim: 6 } })] })).toEqual(['look', '1 part begins on support', ['Part a: a thin piece stands on support alone for up to 10 mm. It may be knocked over.', 'lay', ['a']]]);
  });
  it('asks for a brim only under a small foot that has none', () => {
    const first = (p: HeldPart) => of(ask({ parts: [p] }), 'first');
    expect(first(part('a', { area: 5 })).rows).toMatchObject([{ line: 'Part a stands on very little and has no brim.', fix: 'brim' }]);
    expect(first(part('a', { area: 5, brim: 3 })).light).toBe('good');
    expect(first(part('a', { area: 19 })).light).toBe('good');
    expect(of(ask({ parts: [part('a', { area: 5, brim: 3 })] }), 'brim').says).toBe('1 brim touches');
  });
  it('takes what the layers show to the question it belongs to, but no blemish and no waste', () => {
    expect(lights(ask({ layers: { seen: [seen('skin', 1), seen('waste', 1), seen('unsupported', 1), seen('other', 2)], whole: true } }))).toEqual({});
    expect(of(ask({ layers: { seen: [seen('bare', 3)], whole: false } }), 'first')).toMatchObject({ light: 'look', says: 'Seen in the layers', rows: [{ line: 'It says bare.' }] });
    // What the drawn first layer and our support tell.
    for (const [kind, id] of [['joined', 'first'], ['stuck-foot', 'first'], ['loose', 'brim'], ['low-support', 'air'], ['fused', 'air']] as const) expect(lights(ask({ layers: { seen: [seen(kind, 2)], whole: true } })), kind).toEqual({ [id]: 'look' });
    expect(of(ask({ layers: { seen: [], whole: false } }), 'cool').light).toBe('later');
  });
  it('puts the worst first', () => {
    const p = part('a', { area: 5 }), all = inOrder(answersOf(ask({ parts: [p, part('b')], risky: [shaky(p, 'tip', true)] })));
    expect(all.slice(0, 3).map((q) => q.id)).toEqual(['stands', 'first', 'cool']);
    expect([allWords(all), lightOfAll(all)]).toEqual(['2 of 8 checks need a look', 'stop']);
  });
});
