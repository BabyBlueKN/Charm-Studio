import { describe, expect, it } from 'vitest';
import { readLayers } from '@charm-studio/bambu3mf/layers';
import { lookFor, type Fault, type LookPart } from './lookFor';
import { HIGH, madeCode, WIDE, type Body, type Made } from './madeCode';

const look = (m: Made, parts: LookPart[] = []): Fault[] => all(m, parts).faults, all = (m: Made, parts: LookPart[] = []) => lookFor(readLayers(new TextEncoder().encode(madeCode(m))), parts), kinds = (f: readonly Fault[]) => f.map((q) => q.kind);
const rect = (x0: number, y0: number, x1: number, y1: number, more: Partial<Body> = {}): Body => ({ x0, y0, x1, y1, ...more });
/** A box as the page has it, its lower front left corner at `at`. */
function box(name: string, x: number, y: number, z: number, at: [number, number, number], hiddenBelow?: boolean): LookPart {
  const v = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x : 0, i & 2 ? y : 0, i & 4 ? z : 0]), f = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { id: name, name, positions: Float32Array.from(v), indices: Uint32Array.from(f), by: at, ...(hiddenBelow !== undefined && { hidden: Uint8Array.from({ length: 12 }, (_, t) => (hiddenBelow && t < 2 ? 1 : 0)) }) };
}
/** Two posts 20 mm high, `gap` apart, with a deck on them. */
const bridge = (gap: number, deck: Partial<Body> = {}): Made => ({ layers: 60, at: (z) => (z <= 10.01 ? [rect(50, 50, 60, 64), rect(60 + gap, 50, 70 + gap, 64)] : [rect(50, 50, 70 + gap, 64, deck)]) });

describe('what starts in the air', () => {
  it('a block that begins half way up, with nothing below it', () => {
    const f = look({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 ? [rect(80, 50, 90, 60, { id: 11 })] : [])] }, [box('Post', 20, 20, 10, [50, 50, 0]), box('Hand', 10, 10, 5, [80, 50, 5])]);
    expect(kinds(f)).toEqual(['air']);
    expect(f[0]).toMatchObject({ part: { name: 'Hand' }, places: [{ layer: 25, at: [expect.closeTo(85, 0), expect.closeTo(55, 0), expect.closeTo(5.2)] }] });
    // Only the layer it begins with: the next one lies on it.
    expect(f[0]!.places).toHaveLength(1);
  });
  it('not where support is right below it, the gap that the slicer leaves included', () => {
    const at = (gap: number) => (z: number) => [rect(50, 50, 70, 70), z > 5 ? rect(80, 50, 90, 60, { id: 11 }) : z <= 5 - gap + 1e-6 ? rect(79, 49, 91, 61, { kind: 'support' as const, id: 11 }) : null].filter((b) => b !== null);
    expect(look({ layers: 50, at: at(0.2) })).toEqual([]);
    expect(kinds(look({ layers: 50, at: at(1.4) }))).toEqual(['air']);
  });
  it('nor where support of our own is, which is a part to the slicer', () => {
    const own = (gap: number): Made => ({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 ? [rect(80, 50, 90, 60, { id: 11 })] : z <= 5 - gap + 1e-6 ? [rect(79, 49, 91, 61, { id: 11 })] : [])] });
    expect(all(own(0.2))).toEqual({ faults: [], sinks: true });
    expect(all({ layers: 50, at: () => [rect(50, 50, 70, 70)] }).sinks).toBe(false);
    expect(kinds(look(own(0.8)))).toEqual(['air']);
  });
  it('a loose thread and something that begins just over the plate are not worth a word', () => {
    expect(look({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 && z < 5.3 ? [rect(80, 50, 82, 51, { open: true })] : [])] })).toEqual([]);
    expect(look({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 0.3 ? [rect(80, 50, 90, 60)] : [])] })).toEqual([]);
  });
  /** A cup 16 mm wide that stands on a post: its rim begins as specks that grow until they meet it. `under`: what is below the specks. */
  const rim = (under: 'nothing' | 'pillar' | 'support', first = 1, wide = 16, begins = 2.2, grows = 0.3): Made => ({ layers: 40, at: (z) => {
    const out = Math.max(0, z - begins) * grows * 5, speck = z > begins + 1e-6 && begins + 1.2 > z ? [rect(50, 50, 50 + first + out, 50 + first + out)] : [], low = begins - 0.2 + 1e-6;
    return [rect(50 + wide - 6, 50, 50 + wide, 56), ...speck, ...(z > begins + 1.2 - 1e-6 ? [rect(50, 50, 50 + wide, 56)] : []), ...(under !== 'nothing' && z < low ? [rect(49, 49, 54, 54, under === 'support' ? { kind: 'support' as const } : { id: 11 })] : [])];
  } });
  it('a speck that grows until it meets the part, too small for its lines to be told', () => {
    const f = look(rim('nothing'), [box('Eye', 16, 6, 8, [50, 50, 0])]).filter((q) => q.kind === 'air');
    expect(f).toMatchObject([{ piece: true, small: true, part: { name: 'Eye' }, places: [{ layer: 11 }] }]);
    expect(look(rim('nothing', 1, 40)).find((q) => q.kind === 'air')).toMatchObject({ piece: true });
    expect(look(rim('nothing', 1, 40)).find((q) => q.kind === 'air')!.small).toBeUndefined();
  });
  it('and one that begins as a speck on support alone, ours or the slicer’s, but not one that begins wide', () => {
    for (const under of ['pillar', 'support'] as const) {
      expect(look(rim(under)).find((q) => q.kind === 'perch'), under).toMatchObject({ piece: true, small: true });
      expect(kinds(look(rim(under, 3))), under).not.toContain('perch');
      expect(kinds(look(rim(under))), under).not.toContain('air');
    }
  });
  it('not a speck that ends again, nor a slope or a hole that closes', () => {
    expect(kinds(look({ layers: 40, at: (z) => [rect(50, 50, 70, 70), ...(z > 4 && z < 4.3 ? [rect(75, 50, 76.2, 51.2)] : [])] }))).toEqual([]);
    expect(kinds(look({ layers: 60, at: (_, k) => [rect(50, 50, 60 + 0.3 * k, 60)] }))).toEqual([]);
    expect(kinds(look({ layers: 40, at: (_, k) => { const r = Math.max(0, 5 - 0.2 * k); return r > 0.1 ? [rect(50, 50, 60 - r, 60), rect(60 + r, 50, 70, 60)] : [rect(50, 50, 70, 60)]; } }))).toEqual([]);
  });
  it('two far apart on one part are two places of one fault, the larger first', () => {
    const f = look({ layers: 60, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 ? [rect(75, 50, 79, 54)] : []), ...(z > 5 ? [rect(90, 50, 100, 60)] : [])] });
    expect(kinds(f)).toEqual(['air']);
    expect(f[0]!.places.map((p) => Math.round(p.at[0]))).toEqual([95, 77]);
  });
  it('a wide shelf, but not a small ledge or a slope', () => {
    const shelf = (out: number): Made => ({ layers: 60, at: (z) => [rect(50, 50, z > 8 ? 70 + out : 70, 70)] });
    expect(kinds(look(shelf(12)))).toEqual(['air']);
    expect(look(shelf(1.2))).toEqual([]);
    expect(look({ layers: 60, at: (_, k) => [rect(50, 50, 70 + 0.3 * k, 70)] })).toEqual([]);
  });
});
describe('bridges', () => {
  it('one that is held at both ends is none of our business, up to 25 mm', () => {
    expect(look(bridge(14))).toEqual([]);
    expect(look(bridge(23))).toEqual([]);
  });
  it('a longer one sags', () => {
    const f = look(bridge(40));
    expect(kinds(f)).toEqual(['sags']);
    expect(f[0]!.much).toBeGreaterThan(38);
    expect(f[0]!.places[0]).toMatchObject({ layer: 50, at: [expect.closeTo(80, 0), expect.closeTo(57, 0), expect.closeTo(10.2)] });
  });
  it('lines that run along the gap hang, unless walls over the gap hold their ends', () => {
    expect(kinds(look(bridge(20, { along: 'y', open: true })))).toEqual(['air']);
    expect(look(bridge(20, { along: 'y' }))).toEqual([]);
  });
});
describe('support on what shows', () => {
  const at = (z: number): Body[] => [rect(50, 50, 60, 70), ...(z > 5 ? [rect(60 - WIDE, 50, 80, 70)] : z <= 4.8 + 1e-6 ? [rect(61, 50, 80, 70, { kind: 'support' })] : [])], made: Made = { layers: 50, at };
  it('is said where the skin is known to show, and not on the face of a cut', () => {
    const shows = look(made, [box('Belly', 30, 20, 10, [50, 50, 0], false)]);
    expect(kinds(shows)).toEqual(['skin']);
    expect(shows[0]!.much).toBeGreaterThan(200);
    expect(shows[0]!.places[0]!.at[0]).toBeCloseTo(70, -1);
    // The same with its underside a cut face, there where the support is.
    const cut = box('Belly', 30, 20, 10, [50, 50, 0], true);
    for (let i = 2; i < cut.positions.length; i += 3) if (!cut.positions[i]) cut.positions[i] = 5;
    // Its lowest point is where it stands.
    cut.positions = Float32Array.from([...cut.positions, 0, 0, 0]);
    expect(look(made, [cut])).toEqual([]);
  });
  it('is not said when nobody knows which skin shows, nor for a touch', () => {
    expect(look(made, [box('Belly', 30, 20, 10, [50, 50, 0])])).toEqual([]);
    expect(look({ layers: 50, at: (z) => [rect(50, 50, 80, 70), ...(z < 4 ? [rect(81, 50, 84, 54, { kind: 'support' })] : [])] }, [box('Belly', 30, 20, 10, [50, 50, 0], false)])).toEqual([]);
  });
});
describe('layers that cannot cool', () => {
  const tip = (speed: number): Made => ({ layers: 60, speed, at: (z) => [z < 6 ? rect(50, 50, 70, 70) : rect(59, 59, 61, 61)] });
  it('a thin tip that is done in a moment, not one that takes its time', () => {
    const f = look(tip(20));
    expect(kinds(f)).toEqual(['hot']);
    expect(f[0]!.places[0]).toMatchObject({ layer: 59, at: [expect.closeTo(60, 0), expect.closeTo(60, 0), expect.closeTo(12)] });
    expect(look(tip(3))).toEqual([]);
  });
  it('not a short one, nor where the filament needs no time', () => {
    expect(look({ ...tip(20), layers: 40 })).toEqual([]);
    expect(look({ ...tip(20), coolS: 0 })).toEqual([]);
  });
  it('something else on the plate gives it time', () => {
    expect(look({ layers: 60, speed: 20, at: (z) => [z < 6 ? rect(50, 50, 70, 70) : rect(59, 59, 61, 61), rect(90, 50, 105, 65, { id: 11 })] })).toEqual([]);
  });
});
describe('parts that may come off', () => {
  const tower = (w: number, more: (z: number) => Body[] = () => []): [Made, LookPart[]] => [{ layers: 300, at: (z) => [rect(50, 50, 50 + w, 50 + w), ...more(z)] }, [box('Tower', w, w, 60, [50, 50, 0])]];
  it('a thin tall one falls, a wide one stands', () => {
    const f = look(...tower(3));
    expect(f.find((q) => q.kind === 'falls')).toMatchObject({ part: { name: 'Tower' } });
    expect(kinds(look(...tower(25)))).toEqual([]);
  });
  it('support that carries it from low down is trusted', () => {
    const [m, parts] = tower(3, (z) => (z < 1 ? [rect(52, 50, 60, 53, { kind: 'support' })] : []));
    // Its first layers are wider and lie on the support.
    expect(kinds(look({ ...m, at: (z) => [...m.at(z, 0), ...(z > 1.3 && z < 2 ? [rect(53, 50, 60, 53)] : [])] }, parts))).not.toContain('falls');
  });
  it('support that carries it only from half way up is not', () => {
    const [m, parts] = tower(3, (z) => (z < 30 ? [rect(53, 50, 56, 53, { kind: 'support' })] : z > 30.3 ? [rect(52, 50, 54, 53)] : []));
    expect(kinds(look(m, parts))).toContain('falls');
  });
  it('one that hardly touches the plate, and one that touches it enough', () => {
    const on = (w: number): Made => ({ layers: 60, at: (z) => [z <= HIGH + 0.01 ? rect(60 - w / 2, 60 - w / 2, 60 + w / 2, 60 + w / 2) : z < 1.5 ? rect(60 - w / 2 - z * 4, 60 - w / 2 - z * 4, 60 + w / 2 + z * 4, 60 + w / 2 + z * 4) : rect(50, 50, 70, 70)] });
    expect(kinds(look(on(2)))).toContain('bare');
    expect(kinds(look(on(8)))).not.toContain('bare');
  });
});
it('says nothing about an empty plate or a tower beside it', () => {
  expect(look({ layers: 3, at: () => [rect(50, 50, 60, 60)] })).toEqual([]);
});
