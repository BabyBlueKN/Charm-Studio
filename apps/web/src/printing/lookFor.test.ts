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

describe('what grows tall on something thin', () => {
  /** A tower with a skirt 5 mm high beside it. On that stands a post, which carries a block from 10 mm until it joins the tower at 15. */
  const feather = (post: number, more: Partial<{ joins: number; top: number }> = {}): Made => ({ layers: 100, at: (z) => [
    rect(50, 50, z <= 5.01 ? 90 : 60, 70),
    ...(z > 5.01 && z <= 10.01 ? [rect(80, 60, 80 + post, 60 + post)] : z > 10.01 && z <= (more.top ?? 15) + 0.01 ? [rect(80 - 2, 60 - 2, 80 + 5, 60 + 5)] : []),
    ...(z > (more.joins ?? 15) + 0.01 && z <= 16 ? [rect(50, 50, 85, 70)] : []),
  ] }), stem = (m: Made) => look(m, [box('Wing', 40, 20, 20, [50, 50, 0])]).filter((f) => f.kind === 'stem');
  it('a block on a thin post is told, with how tall it gets by itself and where the post stands', () => {
    const [f] = stem(feather(1));
    expect(f).toMatchObject({ part: { name: 'Wing' }, piece: true, places: [{ layer: 25 }] });
    expect(f!.tall).toBeCloseTo(10, 0);
    expect(f!.much).toBeGreaterThan(6);
  });
  it('not on a broad foot, and not a thin pin that carries nothing', () => {
    expect(stem(feather(6))).toEqual([]);
    expect(stem({ layers: 100, at: (z) => [rect(50, 50, z <= 5.01 ? 90 : 60, 70), ...(z > 5.01 ? [rect(80, 60, 81.5, 61.5)] : [])] })).toEqual([]);
  });
  it('one that ends by itself is as tall as it is, not as the part', () => {
    expect(stem(feather(1, { top: 11, joins: 30 }))[0]!.tall).toBeCloseTo(6, 0);
  });
});

describe('a rough underside', () => {
  /** A tower that gets wider by `out` on each side with every layer, from 4 to 6 mm up. */
  const wider = (out: number, from = 4): Made => ({ layers: 50, at: (z) => { const w = out * Math.max(0, Math.min(10, Math.round((z - from) / 0.2))); return [rect(50 - w, 50 - w, 70 + w, 70 + w)]; } }), rough = (m: Made) => look(m, [box('Chin', 20, 20, 10, [50, 50, 0])]).filter((f) => f.kind === 'rough');
  it('is told where the skin hangs out over the layer below, also where a line beside it holds it', () => {
    const [f] = rough(wider(0.6));
    expect(f).toMatchObject({ part: { name: 'Chin' } });
    expect(f!.much).toBeGreaterThan(20);
    expect(f!.places[0]!.at[2]).toBeCloseTo(4.2, 0);
  });
  it('is told of a small ledge that stands out further than two lines hold, but not of a shorter one', () => {
    // A ledge 1 mm wide, 10 mm up: less than the area that is told, so nothing was said of it.
    const ledge = (out: number, from = 10.1): Made => ({ layers: 80, at: (z) => [rect(50, 50, 70, 70), ...(z > from && z < from + 3 ? [rect(70, 59.5, 70 + out, 60.5)] : [])] });
    const body = (out: number, from?: number) => rough(ledge(out, from));
    expect(body(1.6)).toMatchObject([{ part: { name: 'Chin' }, places: [{}] }]);
    expect(body(1.6)[0]!.places[0]!.at[2]).toBeCloseTo(10.2, 1);
    expect(body(0.8)).toEqual([]);
  });
  it('is not told for a line of 1 mm that is all there is of it on a part, but a small ledge is, and both where there is more', () => {
    // Bits 0.9 mm wide that stand out 1.2 mm, each 10 mm above the last: 0.5 to 0.9 mm2 each.
    const bits = (n: number, wide = 0.6): Made => ({ layers: 80, at: (z) => [rect(50, 50, 70, 70), ...Array.from({ length: n }, (_, i) => i).filter(() => z > 10.1 && z < 10.3).map((i) => rect(70, 52 + 5 * i, 71.2, 52 + 5 * i + wide))] }), much = (n: number): number => rough(bits(n)).reduce((m, f) => m + f.much, 0);
    expect(rough(bits(1))).toEqual([]);
    expect(rough(bits(3))).toMatchObject([{ part: { name: 'Chin' } }]);
    expect(much(3)).toBeGreaterThan(1);
  });
  it('not where a lying round hole closes over a narrow gap, but where a wide one does', () => {
    // A block 20 mm deep with a hole through it, 2 mm of it below.
    const holed = (wide: number): Made => ({ layers: Math.ceil((wide + 6) / 0.2), at: (z) => { const up = z - 0.1 - 2 - wide / 2, half = Math.abs(up) < wide / 2 ? Math.sqrt((wide / 2) ** 2 - up ** 2) : 0; return half ? [rect(50, 50, 70 - half, 70), rect(70 + half, 50, 90, 70)] : [rect(50, 50, 90, 70)]; } });
    for (const wide of [3, 5, 8]) expect(rough(holed(wide)), `${wide} mm wide`).toEqual([]);
    for (const wide of [14, 20]) expect(rough(holed(wide)), `${wide} mm wide`).toMatchObject([{ part: { name: 'Chin' } }]);
  });
  it('is told in a narrow fold that one side closes little by little, as a chin over a chest does', () => {
    const fold = (from: number): Made => ({ layers: 60, at: (z) => { const gap = 3.6 - 0.6 * Math.max(0, Math.round((z - from) / 0.2)); return gap > 0.1 ? [rect(50, 50, 60, 70), rect(60 + gap, 50, 80, 70)] : [rect(50, 50, 80, 70)]; } });
    expect(rough(fold(6))).toMatchObject([{ part: { name: 'Chin' } }]);
    expect(rough(fold(6))[0]!.much).toBeGreaterThan(8);
  });
  it('is told beside support of our own, which is no other side of a hole though the file has both as one', () => {
    // The part reaches out 1.8 mm with each of two layers, up to a block of support that stands 3.6 mm beside it.
    const beside: Made = { layers: 60, at: (z) => { const out = 1.8 * Math.max(0, Math.min(2, Math.round((z - 6) / 0.2))); return [rect(50, 50, 60 + out, 70), ...(out < 3.5 || z < 8 ? [rect(63.6, 50, 70, 70)] : [])]; } }, chin = box('Chin', 13.6, 20, 12, [50, 50, 0]), support = box('', 6.4, 20, 8, [63.6, 50, 0]);
    const told = (own: boolean) => look(beside, [{ ...chin, ...(own && { own: { positions: support.positions, indices: support.indices, by: support.by } }) }]).filter((f) => f.kind === 'rough');
    expect(told(false)).toEqual([]);
    expect(told(true)).toMatchObject([{ part: { name: 'Chin' } }]);
    expect(told(true)[0]!.much).toBeGreaterThan(8);
  });
  it('not at 45 degrees, nor right above the plate', () => {
    expect(rough(wider(0.2))).toEqual([]);
    expect(rough({ layers: 50, at: (z) => [z < 0.9 ? rect(52, 52, 68, 68) : rect(50, 50, 70, 70)] })).toEqual([]);
  });
});

describe('what starts in the air', () => {
  it('a block that begins half way up, with nothing below it', () => {
    const f = look({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 ? [rect(80, 50, 90, 60, { id: 11 })] : [])] }, [box('Post', 20, 20, 10, [50, 50, 0]), box('Hand', 10, 10, 5, [80, 50, 5])]);
    expect(kinds(f)).toEqual(['air']);
    expect(f[0]).toMatchObject({ part: { name: 'Hand' }, places: [{ layer: 25, at: [expect.closeTo(85, 0), expect.closeTo(55, 0), expect.closeTo(5.2)] }] });
    // Only the layer it begins with: the next one lies on it.
    expect(f[0]!.places).toHaveLength(1);
  });
  it('is named by the label of its lines, not by its place', () => {
    const made: Made = { layers: 50, at: (z) => [rect(50, 50, 70, 70, { id: 1001 }), ...(z > 5 ? [rect(80, 50, 90, 60, { id: 1002 })] : [])] }, sliced = readLayers(new TextEncoder().encode(madeCode(made)));
    const part = (parts: LookPart[], names: [number, string[]][]) => lookFor(sliced, parts, new Map(names)).faults.map((f) => f.part);
    const eyes = box('Eyes', 10, 10, 5, [80, 50, 5]), chest = box('Chest', 10, 10, 5, [130, 130, 5]), post = box('Post', 20, 20, 10, [50, 50, 0]);
    expect(part([post, eyes, chest], [[1001, ['Post']], [1002, ['Chest']]])).toEqual([{ id: 'Chest', name: 'Chest' }]);
    expect(part([post, eyes], [[1001, ['Post']], [1002, ['Chest']]])).toEqual([{ id: '', name: 'Chest' }]);
    expect(part([post, eyes], [[1001, ['Post']]])).toEqual([null]);
    const eye = (id: string, x: number): LookPart => ({ ...box('Eye', 10, 10, 5, [x, 50, 5]), id });
    expect(part([post, eye('left', 120), eye('right', 80)], [[1001, ['Post']], [1002, ['Eye']]])).toEqual([{ id: 'right', name: 'Eye' }]);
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
  it('a loose thread is not worth a word', () => {
    expect(look({ layers: 50, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 && z < 5.3 ? [rect(80, 50, 82, 51, { open: true })] : [])] })).toEqual([]);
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
  it('a thick line elsewhere in the layer hides nothing', () => {
    // 1.5 mm wide, 0.6 mm above what is below it: its own lines are 0.2 mm thick, those of the post 0.4 mm in that layer.
    const made = (high: number): Made => ({ layers: 40, at: (z) => [rect(50, 50, 60, 60, Math.abs(z - 4) < 0.01 ? { high } : {}), ...(z < 3.3 ? [rect(70, 50, 78, 58)] : z > 3.9 ? [rect(73, 53, 74.5, 54.5)] : [])] });
    for (const high of [0.2, 0.4]) expect(look(made(high)), String(high)).toMatchObject([{ kind: 'air', piece: true, places: [{ layer: 19 }] }]);
  });
  it('one that begins low over the plate, with empty layers under it, but not what lies on the plate', () => {
    const made = (first: number): Made => ({ layers: 40, at: (_, k) => [rect(50, 50, 60, 60), ...(k >= first ? [rect(75, 50, 76.2, 51.2)] : [])] });
    for (const first of [2, 3, 4]) expect(look(made(first)), String(first)).toMatchObject([{ kind: 'air', piece: true, places: [{ layer: first - 1 }] }]);
    expect(look(made(1))).toEqual([]);
  });
  it('one that begins over the brim lies on it', () => {
    const made = (brim: boolean): Made => ({ layers: 40, at: (_, k) => [rect(50, 50, 60, 60), ...(brim && k === 1 ? [rect(60, 48, 70, 62, { kind: 'brim' as const })] : []), ...(k > 1 ? [rect(63, 53, 65, 55)] : [])] });
    expect(look(made(true))).toEqual([]);
    expect(kinds(look(made(false)))).toEqual(['air']);
  });
  it('a speck that is part of a large one again at once is a blemish, on a small one it is not', () => {
    const made = (wide: number, joins: number): Made => ({ layers: 40, at: (z) => [rect(50, 50, 50 + wide, 60), ...(z > 4.1 && z < joins ? [rect(46, 53, 47.2, 54.2)] : z >= joins ? [rect(46, 53, 50, 54.2)] : [])] }), pieces = (m: Made) => look(m).filter((q) => q.piece).length;
    expect([pieces(made(12, 4.5)), pieces(made(40, 4.5)), pieces(made(40, 5.1))]).toEqual([1, 0, 1]);
  });
  it('not what begins 0.2 mm above the plate and is one with a large part right after, but what stands alone for longer', () => {
    const made = (joins: number): Made => ({ layers: 40, at: (z) => [rect(50, 50, 90, 60), ...(z > 0.3 && z < joins ? [rect(45, 53, 47, 55)] : z >= joins ? [rect(45, 53, 50, 55)] : [])] }), pieces = (m: Made) => look(m).filter((q) => q.kind === 'air' && q.piece).length;
    expect([pieces(made(1.1)), pieces(made(2.1))]).toEqual([0, 1]);
  });
  it('the size of the part itself counts, not with the support of ours that is one with it in the file', () => {
    const f = look({ layers: 50, at: (z) => [...(z < 5 ? [rect(50, 50, 80, 80)] : []), ...(z > 5 ? [rect(90, 60, 96, 66)] : [])] }, [box('Flower', 6, 6, 5, [90, 60, 5])]);
    expect(f.find((q) => q.piece)).toMatchObject({ small: true, part: { name: 'Flower' } });
  });
  it('its height counts, not its layers: those of support alone lie between', () => {
    // Every second layer is only support, as where the slicer gives support a height of its own.
    const made = (joins: number): Made => ({ layers: 60, at: (z, k) => [...(k % 2 ? [rect(90, 50, 96, 56, { kind: 'support' as const })] : [rect(50, 50, 90, 60, { high: 0.4 }), ...(z > 6.1 && z < joins ? [rect(46, 53, 47.2, 54.2, { high: 0.4 })] : z >= joins ? [rect(46, 53, 50, 54.2, { high: 0.4 })] : [])])] });
    expect(look(made(7.5)).filter((q) => q.piece)).toHaveLength(1);
  });
  it('nor a bridge that thin walls hold at both ends; one held at one end only is a piece in the air', () => {
    const made = (walls: number): Made => ({ layers: 40, at: (z) => [rect(50, 50, 50.9, 56), ...(walls > 1 ? [rect(65, 50, 65.9, 56)] : []), ...(z > 6 ? [rect(50, 50, 65.9, 56)] : [])] });
    expect(look(made(2)).filter((q) => q.kind === 'air')).toEqual([]);
    expect(look(made(1)).find((q) => q.kind === 'air')).toMatchObject({ piece: true });
  });
  it('a speck on support and lines that hang from the same part stay two things', () => {
    // The speck joins the block higher up; a shelf of the block hangs out on the other side.
    const f = look({ layers: 60, at: (z) => [rect(50, 50, z > 9 ? 82 : 70, 70), ...(z < 2.1 ? [rect(39, 59, 43, 63, { kind: 'support' })] : z > 2.3 && z < 4 ? [rect(40, 60, 41, 61)] : z >= 4 && z < 9 ? [rect(40, 60, 50, 61)] : [])] });
    expect(f.find((q) => q.kind === 'perch')).toMatchObject({ piece: true });
    const shelf = f.filter((q) => q.kind === 'air' && q.places.some((p) => p.at[0] > 70));
    expect(shelf).toHaveLength(1);
    expect(shelf[0]!.piece).toBeUndefined();
  });
  it('two far apart on one part are two places of one fault, the larger first', () => {
    const f = look({ layers: 60, at: (z) => [rect(50, 50, 70, 70), ...(z > 5 ? [rect(75, 50, 79, 54)] : []), ...(z > 5 ? [rect(90, 50, 100, 60)] : [])] });
    expect(kinds(f)).toEqual(['air']);
    expect(f[0]!.places.map((p) => Math.round(p.at[0]))).toEqual([95, 77]);
  });
  it('a wide shelf, but not a small ledge or a slope', () => {
    const shelf = (out: number): Made => ({ layers: 60, at: (z) => [rect(50, 50, z > 8 ? 70 + out : 70, 70)] });
    expect(kinds(look(shelf(12)))).toEqual(['air']);
    // It holds on to the line beside it, but its edge hangs: rough, not in the air.
    expect(kinds(look(shelf(1.2)))).toEqual(['rough']);
    expect(look(shelf(0.3))).toEqual([]);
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
  /** The thin tower, 4 mm wide, with something of ours 18 mm wide and 0.6 mm high round or beside it that is one with its object. */
  const onOurs = (holds: boolean, at: [number, number] = [43, 43]): Fault[] => {
    const [m, [part]] = tower(4, (z) => (z < 0.61 ? [rect(at[0], at[1], at[0] + 18, at[1] + 18)] : [])), { positions, indices } = box('Foot', 18, 18, 0.6, [0, 0, 0]);
    return look(m, [{ ...part!, own: { positions, indices, by: [at[0], at[1], 0], ...(holds && { holds: indices.length }) } }]);
  };
  it('a joined foot holds it, and support of ours that only stands by it does not', () => {
    expect(kinds(onOurs(true))).not.toContain('falls');
    expect(kinds(onOurs(true))).not.toContain('wobbles');
    expect(kinds(onOurs(false, [54.5, 43]))).toContain('falls');
  });
  it('says what the part itself stands on, not with its brim', () => {
    const [m, parts] = tower(4, (z) => (z <= HIGH + 0.01 ? [rect(47, 47, 57, 57, { kind: 'brim' })] : [])), f = look(m, parts).find((q) => q.kind === 'wobbles' || q.kind === 'falls');
    expect(f!.much).toBeGreaterThan(13);
    expect(f!.much).toBeLessThan(19);
  });
  it('support that carries it from low down is trusted', () => {
    const [m, parts] = tower(3, (z) => (z <= 1.01 ? [rect(52, 50, 60, 53, { kind: 'support' })] : []));
    // Its first layers are wider and lie on the support.
    expect(kinds(look({ ...m, at: (z) => [...m.at(z, 0), ...(z > 1.3 && z < 2 ? [rect(53, 50, 60, 53)] : [])] }, parts))).not.toContain('falls');
  });
  it('support that carries it only from half way up is not', () => {
    const [m, parts] = tower(3, (z) => (z < 30 ? [rect(53, 50, 56, 53, { kind: 'support' })] : z > 30.3 ? [rect(52, 50, 54, 53)] : []));
    expect(kinds(look(m, parts))).toContain('falls');
  });
  /** The thin tower with a fin beside it and four tines 0.6 mm wide across the gap. Those in `cut` end in the gap. */
  const onFin = (cut: readonly number[], holds = true): Fault[] => {
    const tops = [10, 20, 30, 40], [m, [part]] = tower(3, (z) => [...(z < 45 ? [rect(53.7, 51, 62, 52)] : []), ...tops.flatMap((t, i) => (z > t - 0.41 && z < t + 0.01 ? [rect(cut.includes(i) ? 53.6 : 52.4, 51.2, 54.6, 51.8)] : []))]);
    return look(m, [{ ...part!, tines: { layerMm: 0.2, wideMm: 0.6, holds, list: tops.map((topMm) => ({ from: [3.7, 1.5], at: [3, 1.5], topMm, layers: 2 })) } }]);
  };
  it('on fins whose tines are all printed it stands, unless the fins do not hold it by the sums', () => {
    expect(kinds(onFin([]))).not.toContain('falls');
    expect(kinds(onFin([]))).not.toContain('tine');
    expect(kinds(onFin([], false))).toContain('falls');
  });
  it('a tine that ends in the gap is told with its place, and with half of them gone the fins count for nothing', () => {
    const one = onFin([1]);
    expect(one.find((f) => f.kind === 'tine')).toMatchObject({ part: { name: 'Tower' }, much: 1, of: 4, places: [{ at: [expect.closeTo(53.35), expect.closeTo(51.5), expect.closeTo(20, 0)] }] });
    expect(one.find((f) => f.kind === 'tine')!.bad).toBeUndefined();
    expect(kinds(one)).not.toContain('falls');
    const two = onFin([1, 2]);
    expect(two.find((f) => f.kind === 'tine')).toMatchObject({ much: 2, of: 4, bad: true });
    expect(kinds(two)).toContain('falls');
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
