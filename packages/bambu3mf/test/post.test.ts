/** The thin post beside a tip that may stay soft (W-70e): its size, where it stands, and that it goes with its part. */
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { splitterDefaults } from '@charm-studio/defaults';
import { buildFigureProject, postSize, thinPost, type FigureInput, type FigurePart, type PostRules } from '../src';

const D = splitterDefaults.post, R: PostRules = { ...D, foot: splitterDefaults.purge.foot, coolSeconds: 6, slowestMmS: 20, lineMm: 0.42 };
const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 3).map((c) => slotFor(basic, c));
/** Four sides that meet in a tip over the middle. With `tip`, the upper half is painted in that filament. */
function spike(name: string, wide: number, tall: number, tip = 0, own: FigurePart['own'] = {}): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  const corner = (k: number, z: number): number[] => { const h = (wide / 2) * (1 - z / tall); return [wide / 2 + h * [-1, 1, 1, -1][k % 4]!, wide / 2 + h * [-1, -1, 1, 1][k % 4]!, z]; };
  const put = (f: number, ...pts: number[][]): void => { indices.push(...pts.map((_, k) => positions.length / 3 + k)); positions.push(...pts.flat()); paint.push(f); };
  put(0, corner(0, 0), corner(2, 0), corner(1, 0));
  put(0, corner(0, 0), corner(3, 0), corner(2, 0));
  for (let k = 0; k < 4; k++) {
    put(0, corner(k, 0), corner(k + 1, 0), corner(k + 1, tall / 2));
    put(0, corner(k, 0), corner(k + 1, tall / 2), corner(k, tall / 2));
    put(tip, corner(k, tall / 2), corner(k + 1, tall / 2), corner(k, tall));
  }
  return { name, filament: 1, positions, indices, ...(tip && { paint }), own };
}
const POST = { thin_post: '1' } as const;
const laid = (parts: FigurePart[], more: Partial<FigureInput> = {}) => buildFigureProject({ title: 'Figure', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, layoutOnly: true, ...more });
type Box = [number, number, number, number];
const span = (p: ArrayLike<number>, by: readonly number[] = [0, 0]): Box => { const b: Box = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 3) for (const a of [0, 1]) { b[a] = Math.min(b[a]!, p[i + a]! + by[a]!); b[a + 2] = Math.max(b[a + 2]!, p[i + a]! + by[a]!); } return b; };
const gap = (a: Box, b: Box): number => Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]);

describe('a thin post beside a tip', () => {
  it('is as thin as the time of a layer and its height allow, and says when none will do', () => {
    const usual = postSize(30, R)!, line = 4 * usual.walls * (usual.wideMm - usual.walls * R.lineMm);
    expect(line).toBeGreaterThanOrEqual(R.slowestMmS * (R.coolSeconds - R.tipSeconds));
    expect(usual.wideMm).toBeLessThanOrEqual(9);
    expect(postSize(120, R)!.wideMm).toBeGreaterThanOrEqual(120 / D.slender);
    expect(postSize(30, { ...R, coolSeconds: 12 })!.wideMm).toBeGreaterThan(usual.wideMm);
    expect(postSize(D.mostMm * D.slender + 10, R)).toBeNull();
    expect(postSize(30, { ...R, coolSeconds: 0 })).toBeNull();
  });
  it('is as tall as the part and stands clear of it', () => {
    const part = spike('Horn', 14, 30), q = thinPost(part, 0.2, R)!;
    expect(Math.max(...q.parts.flatMap((e) => Array.from(e.mesh.positions).filter((_, k) => k % 3 === 2)))).toBeCloseTo(30, 5);
    expect(gap([q.x0, q.y0, q.x1, q.y1], span(part.positions))).toBeGreaterThanOrEqual(D.roomMm - 1e-6);
    expect(q.parts.every((e) => e.filament === 1)).toBe(true);
  });
  it('is printed in the filament of the tip, and below it in the one of the part, so it adds no change', () => {
    const at = new Map(thinPost(spike('Horn', 14, 30, 3), 0.2, R)!.parts.filter((e) => e.mesh.positions.length === 24).map((e) => { const z = Array.from(e.mesh.positions).filter((_, k) => k % 3 === 2); return [e.filament, [Math.min(...z), Math.max(...z)]] as const; }));
    expect(at.get(3)![1]).toBeCloseTo(30, 5);
    expect(at.get(3)![0]).toBeCloseTo(15, 0);
  });
  it.each([['all together', {}], ['one after another', { inTurn: true }], ['one on each plate', { alone: true }]] as const)('stands on the plate of its part, clear of everything: %s', (_, order) => {
    const parts = [spike('Horn', 14, 30, 3, POST), spike('Ear', 20, 24, 2), spike('Nose', 12, 12)], r = laid(parts, order);
    if (!r.ok) throw new Error(r.issues[0]!.message);
    expect(r.posts).toHaveLength(1);
    const q = r.posts![0]!, own = span(q.positions);
    expect(q).toMatchObject({ part: 0, plate: r.places![0]!.plate, heightMm: 30 });
    parts.forEach((p, i) => { if (r.places![i]!.plate === q.plate) expect(gap(own, span(p.positions, r.places![i]!.by)), p.name).toBeGreaterThanOrEqual(D.roomMm - 1e-3); });
    for (const b of r.blocks!) if (b.plate === q.plate) expect(gap(own, span(b.positions))).toBeGreaterThan(0);
    for (const v of own) expect(Math.abs(v)).toBeLessThanOrEqual(128);
    // The reader of the layers counts it as thrown away.
    expect(r.pieces.length).toBe(1 + r.blocks!.length);
  });
  it('is in the file inside its part, and the file is the same as ever without it', () => {
    const file = (own: FigurePart['own']) => { const r = laid([spike('Horn', 14, 30, 0, own), spike('Nose', 12, 12)], { layoutOnly: false }); if (!r.ok) throw new Error(r.issues[0]!.message); return strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!); };
    const with1 = file(POST), without = file({});
    expect(with1.split('<object ').find((o) => o.includes('value="Horn"'))).toContain('value="Thin post"');
    expect(with1.split('<object ').find((o) => o.includes('value="Nose"'))).not.toContain('Thin post');
    expect(without).not.toContain('Thin post');
    expect(file({ thin_post: '0' })).toBe(without);
  });
  it('follows the size of its part, and gives way where there is no room', () => {
    const tall = (mm: number): number => { const r = laid([spike('Horn', 14, mm, 0, POST)]); return (r.ok && r.posts![0]!.heightMm) || 0; };
    expect([tall(20), tall(40)]).toEqual([20, 40]);
    const big = [spike('Horn', 236, 60, 0, POST)], r = laid(big);
    expect(r.ok && r.posts).toEqual([]);
    expect(laid(big, { needPost: true })).toMatchObject({ ok: false, issues: [{ message: 'There is no room for a thin post here.' }] });
    expect(laid([spike('Horn', 40, 230, 0, POST)], { needPost: true })).toMatchObject({ ok: false, issues: [{ message: 'A thin post would not help here.' }] });
  });
});
