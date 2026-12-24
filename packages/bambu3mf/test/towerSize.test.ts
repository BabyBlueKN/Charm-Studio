import { describe, expect, it } from 'vitest';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { buildFigureProject, type FigurePart } from '../src';
import { box } from '../src/purge';
import { mostAtOnce, TOWER_RESERVE_MM, towerSide } from '../src/tower';

const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
/** Blocks side by side, each in its filament on every layer. */
function stripes(count: number): FigurePart {
  const positions: number[] = [], indices: number[] = [], paint: number[] = [];
  for (let f = 0; f < count; f++) {
    const b = box(8 * f, 0, 0, 8 * f + 8, 20, 6), n = positions.length / 3;
    positions.push(...Array.from(b.positions));
    indices.push(...Array.from(b.indices, (i) => i + n));
    paint.push(...Array<number>(b.indices.length / 3).fill(f + 1));
  }
  return { name: 'Stripes', filament: 1, positions, indices, paint: Uint8Array.from(paint) };
}

describe('room for the prime tower', () => {
  it('is never less than Bambu Studio took for the blocks of tools/bambu/tower-size.ts', () => {
    // Filaments in a layer, layer height, the longer side of the tower: A1, then X2D.
    for (const [n, h, side] of [[8, 0.2, 47.9], [4, 0.08, 47.3], [6, 0.08, 60.8], [8, 0.12, 58.4], [8, 0.08, 72.7], [6, 0.08, 61.6], [8, 0.2, 53.8], [8, 0.12, 60.1], [8, 0.08, 71.3]] as const) expect(towerSide(n, h)).toBeGreaterThanOrEqual(side);
    expect(towerSide(2, 0.2)).toBe(TOWER_RESERVE_MM);
    expect(towerSide(8, 0.12, 45)).toBeGreaterThan(towerSide(8, 0.12));
  });
  it('counts the filaments at one height, not on the whole plate', () => {
    const at = (z: number, filament: number) => ({ filament, mesh: box(0, 0, z, 10, 10, z + 10) });
    expect(mostAtOnce([at(0, 1), at(0, 2), at(0, 3)])).toBe(3);
    // One part of three colours above each other.
    const floors = [0, 20, 40].map((z) => box(0, 0, z, 10, 10, z + 10));
    expect(mostAtOnce([{ filament: 1, mesh: { positions: floors.flatMap((b) => Array.from(b.positions)), indices: floors.flatMap((b, k) => Array.from(b.indices, (i) => i + 8 * k)), paint: floors.flatMap((b, k) => Array<number>(b.indices.length / 3).fill(k + 1)) } }])).toBe(1);
  });
  it('is kept in the file: the tower stands further from the edge with thin layers of many filaments', () => {
    const y = (layer_height: string): number => {
      const r = buildFigureProject({ title: '', catalog, presets, printerId: 'N2S', filaments: basic.colours.slice(0, 8).map((c) => slotFor(basic, c)), parts: [stripes(8)], own: { layer_height } });
      if (!r.ok) throw new Error(r.issues[0]!.message);
      return Number([(JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']!)) as { wipe_tower_y: string[] }).wipe_tower_y].flat()[0]);
    };
    expect(y('0.2') - y('0.08')).toBeGreaterThan(10);
  });
});
