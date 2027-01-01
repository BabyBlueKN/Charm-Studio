import { expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { slotFor } from '@charm-studio/catalog';
import { buildFigureProject, type FigureInput, type FigurePart } from '../src';

const basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 7).map((c) => slotFor(basic, c));
const block = (name: string, size: number, filament: number, paint?: number[]): FigurePart => ({
  name, filament, ...(paint && { paint }),
  positions: [0, 0, 0, size, 0, 0, size, size, 0, 0, size, 0, 0, 0, size, size, 0, size, size, size, size, 0, size, size],
  indices: [0, 3, 2, 0, 2, 1, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
});

function make(parts: FigurePart[], more: Partial<FigureInput> = {}) {
  const r = buildFigureProject({ title: 'Blocks', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments, parts, ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(', '));
  return r;
}
function painted(size: number, height: number, color = 2) {
  const p = block(String(color), size, 1, [0, 0, color, color, 0, 0, 0, 0, 0, 0, 0, 0]);
  return { ...p, positions: Array.from(p.positions, (v, i) => i % 3 === 2 && v ? height : v) };
}

it('keeps fine layers on separate plates', () => {
  const p = { ...painted(135, 15), own: { fine_from: '5' } };
  const profiles = (parts: FigurePart[]) => {
    const r = make(parts);
    expect(r.plates).toHaveLength(parts.length);
    return strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).trim().split('\n').map((line) => line.split('|')[1]);
  };
  const [one] = profiles([p]);
  expect(one).toContain('0.08');
  expect(profiles([p, p])).toEqual([one, one]);
});

it('keeps fine layers where the parts share no plate for want of room for the prime tower', () => {
  // The two fit on one plate by themselves, not with the tower.
  const slab = (name: string): FigurePart => ({ ...painted(120, 15), name, positions: Array.from(painted(120, 15).positions, (v, i) => i % 3 === 1 && v ? 235 : v), own: { fine_from: '5' } });
  const files = [[slab('A')], [slab('A'), slab('B')]].map((parts) => { const r = make(parts); return { plates: r.plates.length, layers: strFromU8(unzipSync(r.bytes)['Metadata/layer_heights_profile.txt'] ?? new Uint8Array()).trim().split('\n').map((l) => l.split('|')[1]) }; });
  expect(files.map((q) => q.plates)).toEqual([1, 2]);
  expect(files[0]!.layers[0]).toContain('0.08');
  expect(files[1]!.layers).toEqual([files[0]!.layers[0], files[0]!.layers[0]]);
});

it('gives each part of a color the brim that was chosen for it, in one object', () => {
  const ring = (width: string, kind = 'outer_only') => ({ ...block(width, 20, 1), own: { brim_type: kind, brim_width: width } });
  const read = (...parts: FigurePart[]) => {
    const r = make(parts, { byColour: true }), z = unzipSync(r.bytes);
    expect(r.plates).toHaveLength(1);
    const reach = strFromU8(z['Metadata/brim_ear_points.txt'] ?? new Uint8Array()).split('\n').slice(1).filter(Boolean).flatMap((l) => l.split('|')[1]!.trim().split(' ').map(Number).filter((_, i) => i % 5 === 3));
    return { objects: strFromU8(z['Metadata/model_settings.config']!).split('<object ').slice(1).map((o) => ['brim_type', 'brim_width'].map((key) => new RegExp('key="' + key + '" value="([^"]+)"').exec(o)?.[1])), reach: [...new Set(reach)].sort((a, b) => a - b) };
  };
  const two = read(ring('2'), ring('10')), one = (w: string) => read(ring(w), block('None', 20, 1)).reach;
  expect(two.objects).toEqual([['brim_ears', undefined]]);
  // Points of both widths, as each has beside one without a brim.
  expect(two.reach).toEqual([...new Set([...one('2'), ...one('10')])].sort((a, b) => a - b));
  expect(one('2')).not.toEqual(one('10'));
  expect(read(ring('2', 'inner_only'), ring('2')).objects).toHaveLength(1);
  expect(read(ring('2'), ring('2.0')).objects).toEqual([['outer_only', expect.stringMatching(/^2/)]]);
  // Outside and in holes cannot go by points: there two widths are two objects.
  expect(read(ring('6', 'outer_and_inner'), ring('10', 'outer_and_inner')).objects).toEqual([['outer_and_inner', '6'], ['outer_and_inner', '10']]);
});

it('keeps the chosen order on its own plate', () => {
  const parts = [0, 1].flatMap((plate) => [10, 40].map((h, i) => ({ ...block(String(h), h, i + 1), stay: { plate } })));
  const r = make(parts, { byColour: true, layoutOnly: true, plateTurn: (i: number, plate: number) => plate === 0 ? 2 - i % 2 : undefined });
  expect(r.objects?.map((o) => [o.plate, ...o.parts])).toEqual([[0, 1], [0, 0], [1, 2], [1, 3]]);
});

it('keeps painted parts with their file', () => {
  const parts = Array.from({ length: 6 }, (_, i) => ({ ...painted(20, 15, i + 2), from: String(i) }));
  const r = make(parts, { byColour: true, arrange: 'figure' });
  expect(r.plates).toHaveLength(6);
  expect(r.plates.every((l) => l.length === 2)).toBe(true);
  expect(make(parts.map((p) => ({ ...p, from: 'A' })), { byColour: true, arrange: 'figure' }).plates).toHaveLength(2);
});
