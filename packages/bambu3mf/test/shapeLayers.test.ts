import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { shapeLayerDefaults as R } from '@charm-studio/defaults';
import { buildFigureProject, shapeLayers, type FigureInput, type FigurePart } from '../src';

/** A ball of 20 mm on a cylinder of 20 mm, both open below: only its slopes count. */
function dome(): { positions: number[]; indices: number[] } {
  const N = 48, rows = [[10, 0], [10, 20], ...Array.from({ length: 24 }, (_, i) => { const a = ((i + 1) * Math.PI) / 48; return [10 * Math.cos(a), 20 + 10 * Math.sin(a)]; })], positions = rows.flatMap(([r, z]) => Array.from({ length: N }, (_, j) => [r! * Math.cos((2 * Math.PI * j) / N), r! * Math.sin((2 * Math.PI * j) / N), z!]).flat());
  const indices = rows.slice(1).flatMap((_, i) => Array.from({ length: N }, (_, j) => { const a = i * N + j, b = i * N + ((j + 1) % N); return [a, b, b + N, a, b + N, a + N]; }).flat());
  return { positions, indices };
}
const ends = { min: 0.08, max: 0.28 }, of = (hidden?: number[]) => shapeLayers([dome()], hidden, 0.2, 0.4, ends, R), pairs = (profile: string): [number, number][] => { const l = profile.split(';').map(Number); return l.flatMap((v, i) => (i % 2 ? [] : [[v, l[i + 1]!] as [number, number]])); };

describe('layers that follow the shape', () => {
  it('are thick on the steep wall and thin on the gentle top, in small steps, and end at the top of the part', () => {
    const { profile, tops } = of(), list = pairs(profile), at = (z: number): number => list.reduce((b, v) => (Math.abs(v[0] - z) < Math.abs(b[0] - z) ? v : b))[1];
    expect(list.slice(0, 2)).toEqual([[0, 0.2], [0.2, 0.2]]);
    expect(list.at(-1)![0]).toBeCloseTo(30, 5);
    expect(at(10)).toBeCloseTo(R.thick * 0.4, 6);
    expect(at(29.5)).toBeCloseTo(R.thin * 0.4, 2);
    expect(list.every(([, h]) => h >= 0.08 - 1e-9 && h <= 0.2 + 1e-9)).toBe(true);
    expect(list.slice(1).every(([, h], i) => Math.abs(h - list[i]![1]) <= R.changeMm + 1e-4)).toBe(true);
    expect(tops.at(-1)!).toBeGreaterThan(29.9);
    expect(tops.at(-1)!).toBeLessThan(30.1);
    // More layers than thick ones, far fewer than thin ones all the way.
    expect(tops.length).toBeGreaterThan(150);
    expect(tops.length).toBeLessThan(260);
  });
  it('look only at what shows', () => {
    const { tops } = of(new Array(dome().indices.length / 3).fill(1));
    expect(tops).toHaveLength(150);
  });
});

describe('a figure whose layers follow the shape', () => {
  const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, d = dome(), part = (name: string, filament: number, second?: number): FigurePart => ({ name, filament, ...d, support: false, ...(second && { paint: d.indices.filter((_, i) => i % 3 === 0).map((_, t) => (t === 0 ? second : 0)) }) });
  const at = (parts: FigurePart[], more: Partial<FigureInput> = {}) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: basic.colours.slice(0, 3).map((c) => slotFor(basic, c)), parts, estimate: true, own: { follow_layers: '1' }, ...more }); if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; ')); return { r, list: strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).split('\n').filter(Boolean) }; };
  it('has a list for each part, and takes longer than with even layers', () => {
    const { r, list } = at([part('One', 1), part('Two', 1)]), even = at([part('One', 1), part('Two', 1)], { own: {} });
    expect(list.map((l) => l.split('|')[0])).toEqual(['object_id=1', 'object_id=2']);
    expect(even.list).toEqual([]);
    expect(r.estimate!.reduce((n, p) => n + p.seconds, 0)).toBeGreaterThan(even.r.estimate!.reduce((n, p) => n + p.seconds, 0));
  });
  it('stays even for parts of several colours that share a prime tower, and not when they are printed one after another', () => {
    const two = [part('One', 1, 2), part('Two', 1, 2)];
    expect(at(two).list).toEqual([]);
    expect(at(two, { inTurn: true, noPiece: true }).list).toHaveLength(2);
  });
});
