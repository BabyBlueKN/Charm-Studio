import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { box } from '../src/purge';
import { stripArea, type PieceShape } from '../src/pieceShape';
import { buildFigureProject, meshVolume, pieceForm, purgePiece, type FigureInput, type FigurePart, type Mesh } from '../src';

const R = splitterDefaults.purge, S = R.shapes, LAYER = 0.2, SHAPES = ['pot', 'stand'] as const;
/** Boxes as one part, each in its filament. */
function part(boxes: readonly [readonly [number, number, number, number, number, number], number][]): Mesh & { filament: number; paint: number[] } {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (const [at, filament] of boxes) {
    const b = box(...at), n = positions.length / 3;
    positions.push(...Array.from(b.positions));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(12).fill(filament));
  }
  return { positions, indices, paint, filament: 1 };
}
/** Side by side, all as tall. */
const tall = (h: number, filaments: number) => part(Array.from({ length: filaments }, (_, f) => [[10 * f, 0, 0, 10 * f + 10, 20, h], f + 1] as const));
const heights = (m: Mesh): [number, number] => { const z = Array.from(m.positions).filter((_, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)]; };
/** Every edge is used once in each direction, and the faces look out. */
function closed({ indices: t, ...m }: Mesh): boolean {
  const edges = new Set<string>();
  for (let q = 0; q < t.length; q += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const e = `${t[q + a]} ${t[q + b]}`; if (edges.has(e)) return false; edges.add(e); }
  return [...edges].every((e) => edges.has(e.split(' ').reverse().join(' '))) && meshVolume({ ...m, indices: t }) > 0;
}

describe.each(SHAPES)('a purge piece that is a %s', (shape) => {
  it.each([[20, 2, 45], [60, 2, 45], [120, 3, 45], [150, 5, 45], [40, 2, 12], [45, 4, 25]])('%d mm high, %d filaments, %d mm³: enough of each on every layer, in closed bodies', (h, filaments, volumeMm3) => {
    const q = purgePiece(tall(h, filaments), LAYER, { ...R, volumeMm3, shape })!;
    expect(q.shape).toBe(shape);
    expect(q.topMm).toBeCloseTo(h, 6);
    for (const e of q.parts) expect(closed(e.mesh)).toBe(true);
    for (let z = LAYER / 2; z < h; z += LAYER) {
      const here = q.parts.filter((e) => { const [a, b] = heights(e.mesh); return z > a && z < b; });
      for (let f = 1; f <= filaments; f++) {
        const mm3 = here.filter((e) => e.filament === f && e.settings === R.full).reduce((n, e) => { const [a, b] = heights(e.mesh); return n + (meshVolume(e.mesh) / (b - a)) * LAYER; }, 0);
        expect(mm3).toBeGreaterThanOrEqual(volumeMm3 - 1e-3);
      }
    }
    // Inside the box it says it has, which the plates are laid out with.
    const p = q.parts.flatMap((e) => Array.from(e.mesh.positions)), xs = p.filter((_, i) => i % 3 === 0), ys = p.filter((_, i) => i % 3 === 1);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(q.x0 - 1e-6);
    expect(Math.max(...xs)).toBeLessThanOrEqual(q.x1 + 1e-6);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(q.y0 - 1e-6);
    expect(Math.max(...ys)).toBeLessThanOrEqual(q.y1 + 1e-6);
  });
  it('has its strips without a gap, the one that goes up furthest outside, so that every layer is one area', () => {
    const { strips } = pieceForm(shape, 4, 225, 60, S)!;
    expect(strips[0]![1]).toBe(1);
    strips.slice(1).forEach(([, to], i) => expect(to).toBe(strips[i]![0]));
    // Filament 2 ends at 20 mm, 3 at 40: above them only the outer strips go on.
    const q = purgePiece(part([[[0, 0, 0, 10, 20, 60], 1], [[10, 0, 0, 20, 20, 20], 2], [[20, 0, 0, 30, 20, 40], 3], [[30, 0, 0, 40, 20, 60], 4]]), LAYER, { ...R, shape })!, tops = q.parts.filter((e) => heights(e.mesh)[1] > 59);
    expect(new Set(tops.map((e) => e.filament))).toEqual(new Set([1, 4]));
  });
  it('is a block where it would be too low to be of use', () => {
    const low = purgePiece(tall(S[shape].leastMm - 1, 2), LAYER, { ...R, shape })!, block = purgePiece(tall(S[shape].leastMm - 1, 2), LAYER, R)!;
    expect(low.shape).toBe('block');
    expect(low.parts).toEqual(block.parts);
  });
  it('is a block where the filaments need more room than it has', () => expect(pieceForm(shape, 8, 45 / 0.08, 60, S)).toBeNull());
});

it('a pot is open above and closed below, a stand has its slot', () => {
  const pot = pieceForm('pot', 2, 225, 60, S)!, stand = pieceForm('stand', 2, 225, 60, S)!;
  expect(2 * Math.min(...pot.band.outer.map((p, i) => Math.hypot(p[0] - pot.band.inner[i]![0], p[1] - pot.band.inner[i]![1]))) * pot.strips.at(-1)![0]).toBeGreaterThanOrEqual(S.pot.openMm - 1e-6);
  const q = purgePiece(tall(60, 2), LAYER, { ...R, shape: 'pot' })!, floor = q.parts.filter((e) => Math.abs(heights(e.mesh)[1] - S.pot.floorMm) < 1e-6);
  expect(floor).toHaveLength(1);
  // The whole body is the outline without the slot.
  expect(stripArea(stand.band, 0, 1)).toBeLessThan(stand.wide * stand.deep - S.stand.slotDeepMm * S.stand.slotMm[0]);
});

describe('on the plates', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
  it('keeps the plain tower when the castle is too tall', () => {
    const parts = [two('A', 20, 253)], options = { keepAlone: true, layoutOnly: false };
    expect(make(parts, options).plates).toHaveLength(1);
    const r = make(parts, { ...options, shape: 'castle' });
    expect(r.plates).toHaveLength(1);
    expect(r.issues.filter((i) => i.message.includes('plain tower'))).toHaveLength(1);
    expect(JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!))).toMatchObject({ enable_prime_tower: '1' });
  });
  const two = (name: string, deep: number, h = 45): FigurePart => ({ ...part([[[0, 0, 0, 15, deep, h], 1], [[15, 0, 0, 30, deep, h], 2]]), name });
  const make = (parts: FigurePart[], more: object = {}) => { const r = buildFigureProject({ title: 'Shapes', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, inTurn: true, layoutOnly: true, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
  it('is what was chosen where there is room', () => {
    for (const shape of SHAPES) { const r = make([two('A', 20), two('B', 20)], { shape }); expect(r.blocks!.map((b) => b.shape)).toEqual([shape, shape]); expect(r.turns).toMatchObject({ pieces: 2, shaped: 2 }); }
  });
  it('stays as narrow as even layers make it in the profiles whose layers follow the shape, so that a stand has room', () => {
    // A wedge in two colors: by its slope alone its layers would be thin.
    const a = two('A', 20), wedge: FigurePart = { ...a, positions: Array.from(a.positions, (v, i) => (i % 3 === 2 && v > 1 ? v - 0.8 * a.positions[i - 1]! : v)) };
    const of = (strategy: FigureInput['strategy'], own: FigureInput['own'] = {}) => { const ask = { strategy, own, shape: 'stand', estimate: true }, both = [wedge, { ...wedge, name: 'B' }], r = make(both, ask), file = make(both, { ...ask, layoutOnly: false }); return { shapes: r.blocks!.map((b) => b.shape), wide: r.blocks![0]!.size[0], changes: r.estimate![0]!.changes, list: 'Metadata/layer_heights_profile.txt' in unzipSync(file.bytes) }; };
    for (const s of ['figure-speed', 'figure-balanced', 'figure-quality'] as const) {
      const now = of(s);
      expect(now, s).toEqual(of(s, { follow_layers: '0' }));
      expect(now, s).toMatchObject({ shapes: ['stand', 'stand'], list: false });
      // Chosen by hand it still follows the shape, with more changes.
      const chosen = of(s, { follow_layers: '1' });
      expect(chosen.list, s).toBe(true);
      expect(chosen.changes, s).toBeGreaterThan(now.changes);
    }
  });
  it('never takes a further plate, or a part its piece: there the block stays', () => {
    // Two tall parts, one behind the other: with a pot behind each they no longer fit on one plate.
    const parts = [two('A', 48), two('B', 48)], blocks = make(parts), pots = make(parts, { shape: 'pot' });
    expect(blocks.plates).toHaveLength(1);
    expect(pots.plates).toHaveLength(1);
    expect(pots.blocks).toHaveLength(2);
    expect(pots.blocks!.some((b) => b.shape === 'block')).toBe(true);
  });
  it('stands beside a whole figure in place of the prime tower when asked, else that tower stays', () => {
    const one = [two('Figure', 20, 80)], cup = make(one, { shape: 'cup', keepAlone: true }), usual = make(one, { shape: 'cup' }), low = make([two('Figure', 20, 25)], { shape: 'castle', keepAlone: true });
    expect(cup.blocks!.map((b) => b.shape)).toEqual(['cup']);
    expect(cup.blocks![0]!.size[2]).toBeCloseTo(80, 0);
    expect(usual.blocks).toHaveLength(0);
    expect(low.blocks).toHaveLength(0);
  });
  it('switches the prime tower off for a figure alone with its piece, and only then', () => {
    // Bambu Studio 02.09.02.65 prints its tower on a plate "by object" too as long as there is one object on it (tools/bambu/useful-tower.ts).
    const tower = (parts: ReturnType<typeof two>[], more: object) => { const r = make(parts, { layoutOnly: false, ...more }); return (JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!)) as { enable_prime_tower: string }).enable_prime_tower; };
    expect(tower([two('Figure', 20, 80)], { shape: 'cup', keepAlone: true })).toBe('0');
    expect(tower([two('Figure', 20, 80)], { shape: 'cup' })).toBe('1');
    expect(tower([two('Figure', 20, 25)], { shape: 'castle', keepAlone: true })).toBe('1');
    expect(tower([two('A', 20), two('B', 20)], {})).toBe('1');
  });
  it('is not said to take far more than it does', () => {
    // These three plates sliced (2026-12-29): the pot took 9 minutes less than the block, the stand 52 more, of 12 hours. The thin strips of a pot are filled along, not across.
    const sum = (shape: PieceShape) => make([two('A', 20), two('B', 20)], { shape, estimate: true }).estimate!.reduce((m, e) => m + e.seconds / 60, 0), block = sum('block');
    for (const [shape, sliced] of [['pot', -9], ['stand', 52]] as const) expect(Math.abs(sum(shape) - block - sliced), shape).toBeLessThan(25);
    expect(block / 727).toBeLessThan(1.1);
  });
  it('is the same file as before with a plain block', () => {
    const file = (shape?: 'block') => { const r = make([two('A', 20), two('B', 20)], { layoutOnly: false, ...(shape && { shape }) }), z = unzipSync(r.bytes); return Object.keys(z).filter((n) => /model/.test(n)).map((n) => strFromU8(z[n]!)); };
    expect(file('block')).toEqual(file());
    expect(R.firstShape).toBe('block');
  });
});
