/** A made-up bowl with six petals in the list of several files: what is said of it, and that our own support can be had there. */
import { describe, expect, it } from 'vitest';
import { buildFigureProject } from '@charm-studio/bambu3mf';
import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as catalog } from '@charm-studio/catalog/bambu';
import { bambuPresets as presets } from '@charm-studio/catalog/presets';
import { petalBowl } from '../../../../packages/bambu3mf/test/petalBowl';
import { positionOf } from './position';
import { canTurn, howOf, partsOfShapes, sizeOf, turnedAway, type PartHow } from './sheetParts';

const { positions, indices } = petalBowl({ dropMm: 0.7 }), [bowl] = partsOfShapes([{ name: 'Bowl', positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }], 1, true);
const basic = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!;
const made = (how?: PartHow) => {
  const r = buildFigureProject({ title: 'Bowl', catalog, presets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [howOf(bowl!.part, how, undefined, true)], byColour: true, layoutOnly: true, measured: true, estimate: true });
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join(' '));
  return { stand: r.stands![0]!, cradle: r.cradles![0]! };
};

describe('a bowl with petals in the list of several files', () => {
  it('says that six pieces begin in the air, and offers our support without making it by itself', () => {
    const { stand, cradle } = made();
    expect(stand.leg).toMatchObject({ of: 6 });
    expect(cradle).toMatchObject({ can: true, made: null });
    expect(cradle.lid).toBeUndefined();
  });
  it('holds them on our support once that is ticked, and then nothing begins in the air', () => {
    const { stand, cradle } = made({ own: { own_cradle: '1' } });
    expect(cradle.can).toBe(true);
    expect(cradle.lid!.not).toBeFalsy();
    expect(cradle.lid!.grams).toBeGreaterThan(0);
    expect(stand.leg).toBeNull();
  });
  it('lays a part with the side that was found on the plate, and back as it was', () => {
    // A board that stands on its narrow end in its file.
    const w = [20, 4, 60], [board] = partsOfShapes([{ name: 'Board', positions: Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [k & 1 ? w[0]! : 0, k & 2 ? w[1]! : 0, k & 4 ? w[2]! : 0])), indices: Uint32Array.from([0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]) }], 1, true);
    expect(canTurn(board!)).toBe(true);
    const found = positionOf({ positions: Float32Array.from(board!.part.positions), indices: board!.part.indices as Uint32Array });
    expect(found.turned).toBe(true);
    const laid = turnedAway(board!, found.best.down)!, z = Array.from(laid.part.positions).filter((_, i) => i % 3 === 2);
    expect([Math.min(...z), Math.max(...z)].map((v) => Math.round(v * 100) / 100 + 0)).toEqual([0, 4]);
    expect(sizeOf(turnedAway(laid, false)!.part.positions)[2]).toBeCloseTo(60, 3);
  });
});
