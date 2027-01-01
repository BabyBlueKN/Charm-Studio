/** Smooth undersides, on made-up shapes: a chin over a neck, a lock of hair beside a wall, a bridge, a flat shelf. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { undersideDefaults as R } from '@charm-studio/defaults';
import { buildFigureProject, undersideOf, type FigurePart } from '../src';
import { boundsOf, gridOf, sectionAt } from '../src/hold';

interface Shape { positions: Float64Array; indices: Uint32Array }
type Any = Pick<FigurePart, 'positions' | 'indices'>;
/** Turned round the vertical through (x, y): radius and height of each ring, from the lowest up. */
function turned(rings: readonly (readonly [r: number, z: number])[], x = 0, y = 0, n = 48): Shape {
  const P = rings.flatMap(([r, z]) => Array.from({ length: n }, (_, j) => [x + r * Math.cos((2 * Math.PI * j) / n), y + r * Math.sin((2 * Math.PI * j) / n), z])), t: number[] = [], low = P.length, top = (rings.length - 1) * n;
  P.push([x, y, rings[0]![1]], [x, y, rings.at(-1)![1]]);
  for (let j = 0; j < n; j++) {
    const k = (j + 1) % n;
    for (let i = 0; i + 1 < rings.length; i++) { const a = i * n + j, b = i * n + k; t.push(a, b, b + n, a, b + n, a + n); }
    t.push(low, k, j, low + 1, top + j, top + k);
  }
  return { positions: Float64Array.from(P.flat()), indices: Uint32Array.from(t) };
}
function box([x0, y0, z0]: readonly number[], [x1, y1, z1]: readonly number[]): Shape {
  const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] as number[][];
  return { positions: Float64Array.from(P.flat()), indices: Uint32Array.from([[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!])) };
}
function joined(...all: readonly Shape[]): Shape {
  const positions: number[] = [], indices: number[] = [];
  for (const m of all) { const from = positions.length / 3; positions.push(...m.positions); for (const i of m.indices) indices.push(from + i); }
  return { positions: Float64Array.from(positions), indices: Uint32Array.from(indices) };
}
/** A ball of 8 mm on a neck of 3 mm that it grows out of: just above the neck it reaches out 0.5 mm in each layer of 0.2 mm. */
const chin = turned([[3, 0], [3, 4.6], ...Array.from({ length: 28 }, (_, i) => { const a = -1.18 + (2.4 * i) / 27; return [8 * Math.cos(a), 12 + 8 * Math.sin(a)] as const; })]);
/** A wall with a lock of hair: its tip begins in the air at 8 mm, `off` mm beside the wall, and is in it from 11 mm up. */
const lock = (off = 0.9) => joined(box([-6, -2, 0], [6, 2, 16]), { ...turned([[0.15, 8], [2.2, 11], [2.2, 14], [0.2, 16]], 0, 2 + off, 24) });
const LAYERS = { lineMm: 0.42, layerMm: 0.2, firstMm: 0.2 };

/** Looked at again, apart from how it was made: of each layer, mm² farther than `reach` mm from the layer below. */
function hanging(part: Any, made: { cut: Any | null; ramps: Any | null } | null, reach: number): number[] {
  const { lo, hi } = boundsOf([part]), c = 0.07, g = gridOf(lo, hi, 2, c), n = g.w * g.h, near: number[] = [], m = Math.ceil(reach / c), out: number[] = [];
  for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) if (Math.hypot(x, y) * c <= reach + 1e-9) near.push(y * g.w + x);
  let below: Uint8Array | null = null;
  for (let z = 0.3; z < hi[2]! - 0.05; z += 0.2) {
    const on = sectionAt([part], z, g), less = made?.cut && sectionAt([made.cut], z, g), more = made?.ramps && sectionAt([made.ramps], z, g);
    for (let i = 0; i < n; i++) { if (less?.[i]) on[i] = 0; if (more?.[i]) on[i] = 1; }
    let mm2 = 0;
    if (below) for (let i = 0; i < n; i++) if (on[i] && !near.some((d) => below![i + d])) mm2 += c * c;
    out.push(mm2);
    below = on;
  }
  return out;
}
/** Every edge is walked as often one way as the other. */
function closed({ indices: t }: Any): boolean {
  const sides = new Map<string, number>();
  for (let q = 0; q < t.length; q += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const i = t[q + a]!, j = t[q + b]!, k = i < j ? `${i} ${j}` : `${j} ${i}`; sides.set(k, (sides.get(k) ?? 0) + (i < j ? 1 : -1)); }
  return [...sides.values()].every((v) => v === 0);
}
const volume = ({ positions: p, indices: t }: Any): number => { let v = 0; for (let q = 0; q < t.length; q += 3) { const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!]; v += (p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) - p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!)) / 6; } return v; };

describe('smooth undersides', () => {
  it('hold a chin: nearly nothing reaches out farther than half a line any more', () => {
    const r = undersideOf([chin], LAYERS, R)!, before = hanging(chin, null, 0.3), after = hanging(chin, r, 0.3), sum = (v: number[]): number => v.reduce((a, b) => a + b, 0);
    expect(sum(before)).toBeGreaterThan(5);
    expect(sum(after)).toBeLessThan(0.1 * sum(before));
    expect([r.left, r.places > 0]).toEqual([0, true]);
    for (const m of [r.cut!, r.ramps!]) { expect(closed(m)).toBe(true); expect(volume(m)).toBeGreaterThan(0); }
    expect([volume(r.cut!) / r.cutMm3, volume(r.ramps!) / r.rampMm3]).toEqual([expect.closeTo(1, 6), expect.closeTo(1, 6)]);
    // Below the ball and not beside it, and nowhere near the plate.
    const { lo, hi } = boundsOf([r.ramps!]);
    expect(Math.max(-lo[0]!, -lo[1]!, hi[0]!, hi[1]!)).toBeLessThan(7.5);
    expect(lo[2]).toBeGreaterThan(R.fromMm);
  });
  it('hold the tip of a lock that begins in the air', () => {
    const part = lock(), r = undersideOf([part], LAYERS, R)!, before = hanging(part, null, 0.3), after = hanging(part, r, 0.3);
    expect(Math.max(...before)).toBeGreaterThan(0.1);
    expect(Math.max(...after)).toBeLessThan(0.05);
    expect([r.places, r.left]).toEqual([1, 0]);
    expect(r.longestMm).toBeLessThanOrEqual(R.longMm);
  });
  it('leave a tip as drawn that no ramp reaches, and say so', () => {
    const part = joined(box([-6, -2, 0], [6, 2, 20]), turned([[0.15, 4], [1, 7], [1, 19]], 0, 9, 24), box([-1, 1, 17], [1, 9, 19])), r = undersideOf([part], LAYERS, R)!;
    expect(r.left).toBeGreaterThan(0);
    // The layers of the tip are those that were drawn.
    expect(hanging(part, r, 0.3).slice(15, 30)).toEqual(hanging(part, null, 0.3).slice(15, 30));
  });
  it('leave a bridge, a flat shelf and a plain block alone', () => {
    const gate = joined(box([0, 0, 0], [3, 3, 8]), box([5, 0, 0], [8, 3, 8]), box([0, 1, 6], [8, 2, 8]));
    for (const m of [gate, joined(box([0, 0, 0], [5, 5, 10]), box([0, 0, 6], [12, 5, 10])), box([0, 0, 0], [5, 5, 5])]) expect(undersideOf([m], LAYERS, R)).toBeNull();
  });
  it('touch no face that goes into another part, and nothing that is too large', () => {
    expect(undersideOf([{ ...chin, hidden: new Uint8Array(chin.indices.length / 3).fill(1) }], LAYERS, R)).toBeNull();
    expect(undersideOf([chin], LAYERS, { ...R, mostCells: 50 })).toBeNull();
  });
});

describe('smooth undersides in the print file', () => {
  const PLA = bambuCatalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = PLA.colours.slice(0, 2).map((c) => slotFor(PLA, c));
  const made = (own?: FigurePart['own'], more: Partial<FigurePart> = {}, all?: FigurePart['own']) => { const r = buildFigureProject({ title: 'B', catalog: bambuCatalog, presets: bambuPresets, printerId: 'N2S', filaments, parts: [{ name: 'Head', filament: 1, ...chin, ...(own && { own }), ...more }], measured: true, ...(all && { own: all }) }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return r; };
  const files = (r: { bytes: Uint8Array }): Record<string, string> => Object.fromEntries(Object.entries(unzipSync(r.bytes)).map(([n, b]) => [n, strFromU8(b)])), text = (r: { bytes: Uint8Array }): string => files(r)['Metadata/model_settings.config']!;
  it('come only when they were chosen; without them the file is the one it was', () => {
    const bare = made(), on = made({ smooth_under: '1' });
    expect(files(made({ smooth_under: '0' }))).toEqual(files(bare));
    expect([bare.unders, text(bare).includes('negative_part')]).toEqual([undefined, false]);
    expect(on.unders).toEqual([{ places: expect.any(Number), longestMm: expect.any(Number), left: 0, grams: expect.any(Number) }]);
    expect(on.unders![0]!.places).toBeGreaterThan(0);
    expect(text(on)).not.toContain('smooth_under');
    // Chosen for all parts, it is the same.
    expect(made(undefined, {}, { smooth_under: '1' }).unders).toEqual(on.unders);
  });
  it('are taken away after the part and added after that, in one object and its filament', () => {
    const t = text(made({ smooth_under: '1' })), kinds = [...t.matchAll(/<part id="\d+" subtype="(\w+)">[\s\S]*?key="name" value="([^"]*)"/g)].map((m) => [m[1], m[2]]);
    expect(kinds).toEqual([['normal_part', 'Head'], ['negative_part', 'Head, begins higher'], ['normal_part', 'Head, small ramps']]);
    expect(t.match(/<object /g)).toHaveLength(1);
  });
  it('are not made on a part of several colors, and that is said', () => {
    const paint = new Uint8Array(chin.indices.length / 3).fill(1); paint.fill(2, 0, 40);
    const r = made({ smooth_under: '1' }, { paint });
    expect(r.unders![0]!.not).toBe('colors');
    expect(text(r)).not.toContain('small ramps');
  });
});
