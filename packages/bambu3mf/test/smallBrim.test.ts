/** A brim by itself for parts with a small foot: how small, how wide, on which side, and what of it is in the file. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { holdDefaults as H, smallBrimDefaults as R } from '@charm-studio/defaults';
import { buildFigureProject, holdOf, type FigureInput, type FigurePart } from '../src';
import { nothingHangs, smallBrim, smallFoot, sureOf } from '../src/smallBrim';

type M = { positions: number[]; indices: number[]; hidden?: Uint8Array };
const block = (w: number, d: number, h: number, x = 0): M => ({ positions: [x, 0, 0, x + w, 0, 0, x + w, d, 0, x, d, 0, x, 0, h, x + w, 0, h, x + w, d, h, x, d, h], indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
/** A ring, its wall inside from triangle `4 n` on: 2 bottom, 2 top, 2 outside and 2 inside for each step. */
function ring(outer: number, inner: number, h: number, n = 48): M & { inside: Uint8Array; outside: Uint8Array } {
  const positions: number[] = [], indices: number[] = [], inside: number[] = [], outside: number[] = [];
  for (let k = 0; k < n; k++) { const a = (2 * Math.PI * k) / n; for (const [r, z] of [[outer, 0], [inner, 0], [outer, h], [inner, h]] as const) positions.push(r * Math.cos(a), r * Math.sin(a), z); }
  for (let k = 0; k < n; k++) {
    const a = 4 * k, b = 4 * ((k + 1) % n), quad = (p: number, q: number, r: number, s: number, i: number, o: number): void => { indices.push(p, q, r, p, r, s); inside.push(i, i); outside.push(o, o); };
    quad(a, a + 1, b + 1, b, 0, 0); quad(a + 2, b + 2, b + 3, a + 3, 0, 0); quad(a, b, b + 2, a + 2, 0, 1); quad(a + 1, a + 3, b + 3, b + 1, 1, 0);
  }
  return { positions, indices, inside: Uint8Array.from(inside), outside: Uint8Array.from(outside) };
}
const of = (m: M, hidden?: Uint8Array) => smallBrim(m, hidden, holdOf([m], { brimMm: 0, foot: false }, H), R, H), small = (m: M): boolean => smallFoot(holdOf([m], { brimMm: 0, foot: false }, H), R);

describe('how small a foot is too small', () => {
  it('weighs the foot against the height, not the area alone', () => {
    // The same foot of 11 by 11 mm: enough for a flat button, not for a block.
    expect([small(block(11, 11, 2)), small(block(11, 11, 14))]).toEqual([false, true]);
    // Flat, but hardly any foot: it slides.
    expect([small(block(5, 5, 1)), small(block(9, 9, 3))]).toEqual([true, true]);
    expect([small(block(12, 12, 12)), small(block(14, 14, 14)), small(block(40, 40, 24))]).toEqual([true, false, false]);
    // About 104 mm² under 20 mm, leaning, came off a real plate: 3.0 times as high as wide under its weight.
    expect(smallFoot({ areaMm2: 104, heightMm: 20, lever: 3 }, R)).toBe(true);
  });
  it('asks more where the weight is not over the foot', () => {
    const upright = block(14, 14, 14), arm = { positions: [...upright.positions, ...block(20, 14, 14).positions.map((v, i) => (i % 3 === 0 ? v + 14 : i % 3 === 2 && v === 0 ? 8 : v))], indices: [...upright.indices, ...upright.indices.map((i) => i + 8)] };
    expect([small(upright), small(arm)]).toEqual([false, true]);
    expect(sureOf(100, 10, 20, R)).toBeLessThan(sureOf(100, 20, 20, R));
  });
  it('makes the brim no wider than needed, and never wider than the most', () => {
    expect(of(block(11, 11, 2))).toBeNull();
    const widths = [block(7, 7, 2), block(8, 8, 10), block(8, 8, 16), block(4, 4, 40)].map((m) => of(m)!.mm);
    expect(widths[0]).toBe(R.leastMm);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(widths.at(-1)).toBe(R.mostMm);
    expect(widths[1]).toBeLessThan(R.mostMm);
  });
  it('stays in the hole of a ring whose outside shows and whose inside does not, where that is enough', () => {
    const r = ring(6, 5, 2);
    expect(of(r)!.side).toBe('outside');
    expect(of(r, r.inside)).toMatchObject({ side: 'inside' });
    // All of it hidden, or the outside: there is no reason to leave the outside.
    expect(of(r, r.outside)!.side).toBe('outside');
    expect(of(r, new Uint8Array(r.inside.length).fill(1))!.side).toBe('outside');
    // A hole too small to help.
    const tall = ring(2, 1, 12);
    expect(of(tall, tall.inside)!.side).toBe('outside');
  });
});

describe('support of the slicer, which takes the place of the brim', () => {
  /** A tip down: `tipZ` is where the point starts. */
  const top = (tipZ: number, x = 0): M => ({ positions: [x, 0, tipZ, x + 3, 3, tipZ + 12, x - 3, 3, tipZ + 12, x, -3, tipZ + 12], indices: [0, 2, 1, 0, 3, 2, 0, 1, 3, 1, 2, 3] });
  const both = (a: M, b: M): M => ({ positions: [...a.positions, ...b.positions], indices: [...a.indices, ...b.indices.map((i) => i + a.positions.length / 3)] });
  it('is needed where skin hangs, or a tip starts in the air', () => {
    expect([nothingHangs(block(4, 4, 8), R.hangDeg), nothingHangs(top(0), R.hangDeg)]).toEqual([true, true]);
    const shelf = block(20, 4, 2); shelf.positions = shelf.positions.map((v, i) => (i % 3 === 2 ? v + 8 : v));
    expect(nothingHangs(both(block(4, 4, 8), shelf), R.hangDeg)).toBe(false);
    expect(nothingHangs(both(block(4, 4, 8), top(5, 12)), R.hangDeg)).toBe(false);
  });
  it('does not take a dent in the top for a tip', () => {
    const b = block(4, 4, 8), dent: M = { positions: [...b.positions, 2, 2, 6], indices: [...b.indices.slice(0, 6), ...b.indices.slice(12), 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 4, 8] };
    expect(nothingHangs(dent, R.hangDeg)).toBe(true);
  });
});

describe('in the file', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = [slotFor(basic, basic.colours[0]!)];
  const part = (name: string, m: M, more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, positions: m.positions, indices: m.indices, ...more });
  const make = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: 'Parts', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, ...more }); if (!r.ok) throw new Error(r.issues[0]!.message); return r; };
  const settings = (r: ReturnType<typeof make>): Map<string, string>[] => strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => new Map([...o.split('<part ')[0]!.matchAll(/key="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1]!, m[2]!])));
  const KEYS = ['brim_type', 'brim_width', 'brim_object_gap', 'elefant_foot_compensation'], brimOf = (s: Map<string, string> | undefined) => KEYS.map((k) => s?.get(k));
  const pin = block(4, 4, 8), body = block(40, 40, 24);

  it.each([['together', {}], ['one after another', { inTurn: true }], ['each on its plate', { alone: true }]] as const)('only the small part gets it, printed %s', (_, more) => {
    const r = make([part('Pin', pin), part('Body', body)], more), [a, b] = settings(r).sort((p, q) => p.get('name')! < q.get('name')! ? 1 : -1);
    expect(brimOf(a)).toEqual(['outer_only', String(of(pin)!.mm), '0', '0']);
    expect(brimOf(b)).toEqual([undefined, undefined, undefined, undefined]);
    expect(r.holds!.map((h) => h.has.small)).toEqual(['outside', undefined]);
  });
  it('is not there where it was switched off, for one part or for all', () => {
    const r = make([part('Pin', pin, { own: { brim_type: 'no_brim' } })]);
    expect(brimOf(settings(r)[0]).slice(0, 3)).toEqual(['no_brim', undefined, undefined]);
    expect(r.holds![0]!.has).toEqual({ brimMm: 0, foot: false });
    expect(settings(make([part('Pin', pin)], { own: { brim_type: 'no_brim' } }))[0]!.get('brim_width')).toBeUndefined();
    // Nothing of it hangs, so no support takes the place of the brim.
    expect(settings(make([part('Pin', pin)]))[0]!.get('enable_support')).toBe('0');
    expect(settings(make([part('Body', body)]))[0]!.get('enable_support')).not.toBe('0');
    // One that was chosen by hand stays as wide as it was chosen.
    expect(brimOf(settings(make([part('Pin', pin, { own: { brim_type: 'outer_only', brim_width: '9' } })]))[0])).toEqual(['outer_only', '9', '0', '0']);
  });
  it('stays inside when the parts of a color are one object, unless another needs it outside', () => {
    const r = ring(6, 5, 2), bodyRing = part('Ring', r, { hidden: r.inside }), type = (...parts: FigurePart[]) => { const all = settings(make(parts, { byColour: true })); expect(all).toHaveLength(1); return all[0]!.get('brim_type'); };
    expect(type(bodyRing, part('Body', body))).toBe('inner_only');
    expect(type(bodyRing, part('Pin', pin))).toBe('outer_only');
    // One without a brim by hand is an object by itself.
    expect(settings(make([part('Pin', pin, { own: { brim_type: 'no_brim' } }), part('Knob', block(5, 5, 8))], { byColour: true })).map((s) => s.get('brim_type')).sort()).toEqual(['no_brim', 'outer_only']);
  });
  it('is a ring inside holes where only those are hidden', () => {
    const r = ring(6, 5, 2), made = make([part('Ring', r, { hidden: r.inside })]);
    expect(brimOf(settings(made)[0])).toEqual(['inner_only', String(of(r, r.inside)!.mm), '0', '0']);
    expect(made.holds![0]!.has).toMatchObject({ small: 'inside' });
  });
  it('goes round the outside of a tall tube, though only its hole is hidden: one in the hole does not stop it tipping', () => {
    for (const [o, i, h] of [[15, 12, 80], [12, 10, 60], [18, 16, 90], [20, 18, 110]] as const) {
      const r = ring(o, i, h), look = holdOf([r], { brimMm: 0, foot: false }, H);
      expect(look.need).toBe('brim');
      expect(of(r, r.inside)?.side ?? 'outside').toBe('outside');
      const [made] = make([part('Tube', r, { hidden: r.inside })]).holds!;
      // It holds by a brim outside, or it is still warned of.
      expect(made!.has.small === 'outside' || !made!.fine).toBe(true);
    }
    const r = ring(15, 12, 80);
    expect(settings(make([part('Tube', r, { hidden: r.inside })]))[0]!.get('brim_type')).toBe('outer_only');
  });
  it('keeps the chosen centers when a turned ring shares an outside brim', () => {
    const r = ring(6, 5, 2), stay = (x: number) => ({ plate: 0, at: { x, y: 0, spin: 90 } });
    const made = make([part('A', block(7, 7, 2), { stay: stay(0) }), part('B', r, { hidden: r.inside, stay: stay(14) })], { byColour: true, layoutOnly: true });
    expect(made.clashes).toBeUndefined();
    const [a, b] = made.places!;
    expect(b!.mid![0] - a!.mid![0]).toBeCloseTo(14);
    expect(b!.mid![1]).toBeCloseTo(a!.mid![1]);
  });
  it('keeps room for the widest brim when one from a hole goes outside', () => {
    // The pin needs less than the ring, so the object has the width of the ring, all round.
    const r = ring(6, 5, 2), low = block(7, 7, 2), wide = of(r, r.inside)!.mm, one = [part('Ring', r, { hidden: r.inside }), part('Chip', low)], [s] = settings(make(one, { byColour: true }));
    expect(wide).toBeGreaterThan(of(low)!.mm);
    expect([s!.get('brim_type'), s!.get('brim_width')]).toEqual(['outer_only', String(wide)]);
    // A slab that just fits with its own brim of 2 mm, but not with that of the ring: the two go on plates of their own.
    const pair = (long: number, how: Partial<FigurePart>) => make([part('Ring', r, { hidden: r.inside }), part('Slab', block(long, 200, 2), how)], { byColour: true });
    // Automatic brims share the widest ring. Keep both size limits.
    const plates = (long: number): number => pair(long, { brimMm: 2 }).plates.length;
    expect([plates(240), plates(246)]).toEqual([1, 2]);
    // A hand choice must keep its width even beside an automatic inside ring.
    for (const long of [240, 246]) {
      const saved = settings(pair(long, { own: { brim_type: 'outer_only', brim_width: '2' } }));
      expect(saved.map((o) => [o.get('brim_type'), o.get('brim_width')])).toEqual(expect.arrayContaining([['inner_only', String(wide)], ['outer_only', '2']]));
    }
  });
  it('keeps the support of slopes that were given it by hand', () => {
    // Its walls lean out by 30 degrees from upright: 60 from flat.
    const w = 6, h = 6, out = h * Math.tan(Math.PI / 6), cup = block(w, w, h); cup.positions = cup.positions.map((v, i) => (i % 3 !== 2 && i >= 12 ? (v ? v + out : v - out) : v));
    const support = (own: FigurePart['own']) => settings(make([part('Cup', cup, { own })]))[0]!.get('enable_support');
    expect(support({})).toBe('0');
    expect(support({ support_threshold_angle: '50' })).toBe('0');
    expect(support({ support_threshold_angle: '70' })).not.toBe('0');
  });
  it('leaves a test piece as it was made', () => {
    expect(brimOf(settings(make([part('Sample', pin, { fanAnyway: true }), part('Pin', pin)]))[1])).toEqual([undefined, undefined, undefined, undefined]);
  });
});
