import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import type { SolidZone } from '@charm-studio/document';
import { buildFigureProject, solidPart, solidParts, SOLID_NAME, type FigureInput, type FigurePart } from '../src';

/** A round block 20 mm tall and 40 wide, with a hole in the middle of its top; `deep` 20: through. */
function block(r: number, deep: number, low = 0, high = 20): { positions: number[]; indices: number[] } {
  const n = 48, end = 20 - deep, blind = end > low, rows = [[r, blind ? end : low], [r, high], [20, high], [20, low], ...(blind ? [] : [[r, low]])] as [number, number][];
  const positions = rows.flatMap(([q, z]) => Array.from({ length: n }, (_, j) => [q * Math.cos((2 * Math.PI * j) / n), q * Math.sin((2 * Math.PI * j) / n), z]).flat()), indices: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + ((j + 1) % n); indices.push(a, b + n, b, a, a + n, b + n); }
  if (blind) { positions.push(0, 0, end, 0, 0, low); const c = 4 * n; for (let j = 0; j < n; j++) { const k = (j + 1) % n; indices.push(c, j, k, c + 1, 3 * n + k, 3 * n + j); } }
  return { positions, indices };
}
const zone = (r: number, depthMm: number | null): SolidZone => ({ at: [0, 0, 20], n: [0, 0, 1], holeMm: 2 * r, wideMm: 9.2, depthMm });
const heights = (p: { mesh: { positions: ArrayLike<number> } }): [number, number] => { const z = Array.from(p.mesh.positions).filter((_, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)]; };

describe('solid plastic round a hole', () => {
  it('goes from the face to a little under the end of the hole, as wide as asked', () => {
    const made = solidPart(block(2, 6), zone(2, 6), 15, 2)!, [low, high] = heights(made);
    expect(low).toBeCloseTo(20 - 6 - D.solid.underMm, 5);
    expect(high).toBeCloseTo(20, 1);
    expect(Math.max(...Array.from(made.mesh.positions))).toBeCloseTo(20, 1);
    expect(Math.max(...Array.from(made.mesh.positions).filter((_, i) => i % 3 === 0))).toBeCloseTo(4.6, 5);
    expect(made).toMatchObject({ kind: 'modifier_part', filament: 0, settings: { sparse_infill_density: '100%', wall_loops: '6' }, fills: { over: 15 } });
    // Never fewer walls than the part has.
    expect(solidPart(block(2, 6), zone(2, 6), 15, 8)!.settings.wall_loops).toBe('8');
    expect(made.fills!.mm3).toBeGreaterThan(50);
  });
  it('is a closed shape that faces outward', () => {
    const { positions: p, indices: t } = solidPart(block(2, 6), zone(2, 6), 15, 2)!.mesh, edges = new Map<string, number>();
    let volume = 0;
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((d) => p[3 * t[i + k]! + d]!)) as [number[], number[], number[]];
      volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      for (let k = 0; k < 3; k++) { const x = t[i + k]!, y = t[i + ((k + 1) % 3)]!; edges.set(`${Math.min(x, y)} ${Math.max(x, y)}`, (edges.get(`${Math.min(x, y)} ${Math.max(x, y)}`) ?? 0) + (x < y ? 1 : -1)); }
    }
    expect([...edges.values()].every((v) => v === 0)).toBe(true);
    expect(volume).toBeCloseTo(Math.PI * 4.6 ** 2 * (6 + D.solid.underMm), -1);
  });
  it('goes through with a hole that goes through, and ends with a thin part', () => {
    expect(heights(solidPart(block(2, 20), zone(2, null), 15, 2)!).map((v) => Math.abs(Math.round(v)))).toEqual([0, 20]);
    expect(heights(solidPart(block(2, 19.5), zone(2, 19.5), 15, 2)!)[0]).toBeCloseTo(0, 5);
  });
  it('is only in the part that has the hole after a cut, also when the cut goes across the hole', () => {
    expect(solidPart(block(2, 6, 0, 10), zone(2, 6), 15, 2)).toBeNull();
    expect(heights(solidPart(block(2, 6, 8, 20), zone(2, 6), 15, 2)!)[0]).toBeCloseTo(12.8, 5);
    const upper = solidPart(block(2, 6, 17, 20), zone(2, 6), 15, 2)!;
    expect(heights(upper)[0]).toBeCloseTo(17, 5);
  });
  it('is not in a lid that lies on the hole, whose own hole a screw only goes through', () => {
    for (const deep of [6, null]) for (const r of [1.7, 2.3]) expect(solidPart(block(r, 20, 20, 24), zone(2, deep), 15, 2), `${deep} ${r}`).toBeNull();
    // The upper piece of a part cut only a little under its face has some of the thread.
    expect(solidPart(block(2, 6, 19.5, 20), zone(2, 6), 15, 2)).not.toBeNull();
  });
  it('through one arm of a fork: the other arm is solid where the thread goes on in it, and stays as it is where there is none', () => {
    const join = (...m: { positions: number[]; indices: number[] }[]) => ({ positions: m.flatMap((q) => q.positions), indices: m.flatMap((q, i) => q.indices.map((v) => v + m.slice(0, i).reduce((n, w) => n + w.positions.length / 3, 0))) });
    const plate = (low: number, high: number) => ({ positions: [low, high].flatMap((z) => [[-20, -20], [20, -20], [20, 20], [-20, 20]].flatMap(([x, y]) => [x!, y!, z])), indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, ...[0, 1, 2, 3].flatMap((i) => { const j = (i + 1) % 4; return [i, j, j + 4, i, j + 4, i + 4]; })] });
    expect(heights(solidPart(join(block(2, 20, 14, 20), block(2, 20, 0, 6)), zone(2, null), 15, 2)!)[0]).toBeCloseTo(0, 1);
    const arm = heights(solidPart(join(block(2, 20, 14, 20), plate(0, 6)), zone(2, null), 15, 2)!)[0];
    expect(arm).toBeCloseTo(6 - D.solid.underMm, 5);
  });
});

const PLA = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filament = slotFor(PLA, PLA.colours[0]!);
const figure = (parts: FigurePart[], more: Partial<FigureInput> = {}) => buildFigureProject({ title: 'test', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [filament], parts, estimate: true, ...more });
// A grid of square cells with through bores. The same closed triangles serve both export and probing.
function grid(columns: number, rows: number, pitch: number) {
  const positions: number[] = [], indices: number[] = [], solid: SolidZone[] = [];
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const cell = block(2, 20), u = col * pitch, v = row * pitch;
    solid.push({ ...zone(2, null), at: [u, v, 20] });
    const start = positions.length / 3;
    for (let i = 0; i < cell.positions.length; i += 3) {
      const x = cell.positions[i]!, y = cell.positions[i + 1]!;
      const scale = Math.hypot(x, y) < 10 ? 1 : pitch / (2 * Math.max(Math.abs(x), Math.abs(y)));
      positions.push(u + x * scale, v + y * scale, cell.positions[i + 2]!);
    }
    indices.push(...cell.indices.map((i) => start + i));
  }
  return { positions, indices, solid };
}

describe('in the file', () => {
  it('shares one outer boundary across 18 touching rings without reducing any solid width', () => {
    const pitch = 9.2, plate = grid(6, 3, pitch);
    const r = figure([{ name: 'Plate', filament: 1, ...plate }], { own: { sparse_infill_density: '15%' } });
    if (!r.ok) throw new Error('not made');
    const files = unzipSync(r.bytes), config = strFromU8(files['Metadata/model_settings.config']!);
    expect(r.summary.solid).toBe(18);
    expect(config.match(/subtype="modifier_part"/g)).toHaveLength(1);
    const helper = config.split('subtype="modifier_part"')[1]!.split('</part>')[0]!;
    expect(helper).toContain('key="wall_loops" value="6"');
    expect(helper).toContain('key="sparse_infill_density" value="100%"');
    expect(helper).toContain('key="sparse_infill_pattern" value="zig-zag"');
    expect(helper).not.toContain('extruder');
    expect(JSON.parse(strFromU8(files['Metadata/project_settings.config']!)).sparse_infill_density).toBe('15%');
    const id = /<part id="(\d+)" subtype="modifier_part"/.exec(config)![1]!;
    const model = strFromU8(files['3D/Objects/object_' + id + '.model']!);
    const vertices = model.split('<vertices>').at(-1)!.split('</vertices>')[0]!;
    const xy = [...vertices.matchAll(/<vertex x="([^"]+)" y="([^"]+)"/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
    const loop = xy.slice(0, xy.length / 2);
    expect(loop.length).toBeGreaterThan(3);
    const left = Math.min(...loop.map(([x]) => x)) + pitch / 2, bottom = Math.min(...loop.map(([, y]) => y)) + pitch / 2;
    let perimeter = 0;
    loop.forEach(([x, y], i) => {
      const [a, b] = loop[(i + 1) % loop.length]!, length = Math.hypot(a - x, b - y);
      perimeter += length;
      for (const { at: [u, v] } of plate.solid) {
        expect(((a - x) * (bottom + v - y) - (b - y) * (left + u - x)) / length).toBeGreaterThanOrEqual(pitch / 2 - 0.0001);
      }
    });
    expect(perimeter).toBeLessThan(18 * Math.PI * pitch / 3);
  });
  it('keeps distant holes and different floors separate', () => {
    const fill = { full: 15, walls: 2 }, far = grid(2, 1, 15), close = grid(2, 1, 9);
    expect(solidParts(far, far.solid, fill)).toHaveLength(2);
    expect(solidParts(close, close.solid, fill)).toHaveLength(1);
    close.solid[1]!.depthMm = 6;
    expect(solidParts(close, close.solid, fill)).toHaveLength(2);
  });
  it('keeps the available wall of an M12 nut only 14 mm across the flats at 15% fill', () => {
    // Hex exterior and a through bore at the major diameter. Even the corners stop before radius 8.4.
    const nut = block(6, 20);
    for (let i = 0; i < nut.positions.length; i += 3) {
      const x = nut.positions[i]!, y = nut.positions[i + 1]!;
      if (Math.hypot(x, y) < 10) continue;
      const scale = 7 / Math.max(Math.abs(y), (Math.abs(y) + Math.sqrt(3) * Math.abs(x)) / 2);
      nut.positions[i] = x * scale;
      nut.positions[i + 1] = y * scale;
    }
    const r = figure([{ name: 'M12', filament: 1, ...nut, solid: [{ ...zone(6, null), wideMm: 36 }] }], { own: { sparse_infill_density: '15%' } });
    if (!r.ok) throw new Error('not made');
    const config = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!);
    expect(config).toContain(SOLID_NAME);
    expect(config).toContain('key="sparse_infill_density" value="100%"');
    expect(r.summary.solid).toBe(1);
  });
  const part = (solid?: SolidZone[]): FigurePart => ({ name: 'Block', filament: 1, ...block(2, 6), ...(solid && { solid }) });
  it('is a helper shape without a filament, counted in what the print takes', () => {
    const plain = figure([part()]), solid = figure([part([zone(2, 6)])]);
    if (!plain.ok || !solid.ok) throw new Error('not made');
    const settings = strFromU8(unzipSync(solid.bytes)['Metadata/model_settings.config']!), at = settings.indexOf(SOLID_NAME), own = settings.slice(settings.lastIndexOf('<part', at), settings.indexOf('</part>', at));
    expect(own).toContain('modifier_part');
    expect(own).toMatch(/sparse_infill_density" value="100%"/);
    expect(own).not.toContain('extruder');
    expect(solid.summary).toMatchObject({ solid: 1, objects: plain.summary.objects });
    expect(plain.summary.solid).toBeUndefined();
    expect(solid.estimate![0]!.grams).toBeGreaterThan(plain.estimate![0]!.grams);
    expect(solid.estimate![0]!.seconds).toBeGreaterThan(plain.estimate![0]!.seconds);
  });
  it('is not needed in a part that is solid anyway', () => {
    const r = figure([part([zone(2, 6)])], { own: { sparse_infill_density: '100%' } });
    expect(r.ok && r.summary.solid).toBeUndefined();
  });
  it('goes along when parts of one color become one object', () => {
    const r = figure([part([zone(2, 6)]), { ...part([zone(2, 6)]), name: 'Second' }], { byColour: true });
    expect(r.ok && r.summary.solid).toBe(2);
  });
});
