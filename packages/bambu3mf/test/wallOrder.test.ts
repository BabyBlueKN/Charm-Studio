/** Parts without overhangs print inner/outer/inner in Quality and Ultra, all others inner/outer (owner, 2027-01-01). Made-up shapes only. */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { buildFigureProject, noOverhang, type FigureInput, type FigurePart } from '../src';

const BETWEEN = 'inner-outer-inner wall', basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, filaments = basic.colours.slice(0, 2).map((c) => slotFor(basic, c));
/** A square tower, 20 mm wide on the plate and `top` mm wide at 20 mm. */
const tower = (top: number, z = 0): { positions: number[]; indices: number[] } => {
  const at = (w: number, h: number): number[] => [[-w, -w], [w, -w], [w, w], [-w, w]].flatMap(([x, y]) => [x! / 2, y! / 2, h]);
  return { positions: [...at(20, z), ...at(top, z + 20)], indices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] };
};
const part = (name: string, top: number, more: Partial<FigurePart> = {}): FigurePart => ({ name, filament: 1, ...tower(top), ...more });
/** What the file says of the walls of each part, and what `between` says. */
function order(parts: FigurePart[], more: Partial<FigureInput> = {}): { file: Record<string, string>; between: boolean[] | undefined; objects: number } {
  const r = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S', filaments, parts, strategy: 'figure-quality', ...more });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join('; '));
  const objects = strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!).split('<object ').slice(1), says = (t: string): string | undefined => /key="wall_sequence" value="([^"]*)"/.exec(t)?.[1];
  return { between: r.between, objects: objects.length, file: Object.fromEntries(objects.flatMap((o) => { const [head, ...list] = o.split('<part '); return list.map((p) => [/key="name" value="([^"]*)"/.exec(p)![1]!, says(p) ?? says(head!) ?? 'as usual']); })) };
}

describe('the order of the walls', () => {
  it('finds overhangs by how a part lies, and leaves out what stands on the plate', () => {
    expect([20, 10, 36, 60].map((top) => noOverhang(tower(top)))).toEqual([true, true, true, false]);
    // The same shape away from the plate, and the wide one the other way up.
    expect(noOverhang(tower(20, 7))).toBe(true);
    const { positions, indices } = tower(60), turned = { positions: positions.map((v, i) => (i % 3 ? -v : v)), indices };
    expect(noOverhang(turned)).toBe(true);
  });
  it('is inner/outer/inner for parts without overhangs in Quality and Ultra only', () => {
    const parts = [part('Straight', 20), part('Leaning', 60)];
    for (const strategy of ['figure-quality', 'figure-ultra'] as const) { const r = order(parts, { strategy }); expect(r.file, strategy).toEqual({ Straight: BETWEEN, Leaning: 'as usual' }); expect(r.between).toEqual([true, false]); }
    for (const strategy of ['figure-speed', 'figure-balanced'] as const) { const r = order(parts, { strategy }); expect(r.file, strategy).toEqual({ Straight: 'as usual', Leaning: 'as usual' }); expect(r.between).toBeUndefined(); }
  });
  it('is said at each part where a color is one object, and does not split the color', () => {
    const r = order([part('Straight', 20), part('Leaning', 60), part('Other', 20, { filament: 2 })], { byColour: true });
    expect([r.file, r.objects]).toEqual([{ Straight: BETWEEN, Leaning: 'as usual', Other: BETWEEN }, 2]);
  });
  it('stays as usual with fewer than three walls, and where fins or a thin post of ours are part of it', () => {
    expect(order([part('Straight', 20)], { own: { wall_loops: '2' } }).file).toEqual({ Straight: 'as usual' });
    expect(order([part('Straight', 20, { own: { wall_loops: '2' } })]).file).toEqual({ Straight: 'as usual' });
    expect(order([part('Straight', 20, { own: { fin_hold: '1' } })], {}).file.Straight).toBe('as usual');
    expect(order([part('Straight', 20, { own: { thin_post: '1' } })]).file.Straight).toBe('as usual');
  });
});
