import { expect, it, vi } from 'vitest';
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

it('keeps six unaffected archives byte for byte', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date(2026, 5, 1, 12));
    const hashes = [];
    for (const printerId of ['N2S', 'N6']) for (const count of [1, 2, 4]) {
      const byColour = (count === 2) === (printerId === 'N2S');
      const parts = byColour ? Array.from({ length: count }, (_, i) => block(String(i), 12 + i, i + 1))
        : [block('A', 20, 1, Array.from({ length: 12 }, (_, i) => i % count + 1))];
      const r = make(parts, { printerId, byColour });
      expect(r.plates).toHaveLength(1);
      expect(r.plates[0]).toHaveLength(count);
      hashes.push(Buffer.from(await crypto.subtle.digest('SHA-256', Uint8Array.from(r.bytes))).toString('hex'));
    }
    expect(hashes).toEqual([
      '5e5ace9c0d46aa0da20506e5c8f46c63d3a2ab692352c15af67ff7785e1ac85a',
      '79e0948b9e95711412e172322cbeedcc08c8661b23b5b175ac1b31c5491f0092',
      '56e449b1bac599d942cc98c27e463f31f4816e730799d95d9249e9516cc7d5d7',
      'f643d5064612c1f36ead1ba447818f6ef8ab7392674bc1fbeda63af9640805ce',
      'cf58ccf6f32b1afd33d5e7c250acaad5d21c87265560b26ba6e71b5cfd0a51e9',
      '02ac42ab7fbaa36a1f517aae909ce71ada1234c05c104e285602065dff35ec5a',
    ]);
  } finally { vi.useRealTimers(); }
});

it('separates only different hand brims', () => {
  const ring = (width: string, kind = 'outer_only') => ({ ...block(width, 20, 1), own: { brim_type: kind, brim_width: width } });
  const settings = (...parts: FigurePart[]) => {
    const r = make(parts, { byColour: true });
    expect(r.plates).toHaveLength(1);
    return strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1)
      .map((o) => ['brim_type', 'brim_width'].map((key) => new RegExp('key="' + key + '" value="([^"]+)"').exec(o)?.[1]));
  };
  expect(settings(ring('2'), ring('10'))).toEqual([['outer_only', '2'], ['outer_only', '10']]);
  expect(settings(ring('2', 'inner_only'), ring('2'))).toEqual([['inner_only', '2'], ['outer_only', '2']]);
  expect(settings(ring('2'), ring('2.0'))).toHaveLength(1);
  expect(settings(block('A', 20, 1), block('B', 4, 1))).toHaveLength(1);
  const wide = { ...block('A', 100, 1), positions: painted(100, 5).positions };
  expect(settings(wide, { ...wide, own: { brim_type: 'no_brim' } })).toEqual([['no_brim', undefined]]);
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
