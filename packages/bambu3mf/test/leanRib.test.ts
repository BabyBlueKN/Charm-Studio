import { slotFor } from '@charm-studio/catalog';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { bambuPresets } from '@charm-studio/catalog/presets';
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fanDefaults as F, stayDefaults as S } from '@charm-studio/defaults';
import { buildFigureProject, leanRibFor, WEAK } from '../src';

/** A block 10 mm deep that leans over by `by` on its way up. */
const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
const leaning = (by: number, high = 50, wide = 12) => ({
  positions: Float64Array.from([[0, -5, 0], [wide, -5, 0], [wide, 5, 0], [0, 5, 0], [by, -5, high], [wide + by, -5, high], [wide + by, 5, high], [by, 5, high]].flat()),
  indices: Uint32Array.from(quads.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!])),
});

describe('the thin rib against tipping', () => {
  it('stands under the side a part leans to, and only its few nubs reach the face', () => {
    const part = leaning(28), s = leanRibFor(part, F, S)!, p = s.mesh.positions;
    expect(s.leanDeg).toBeCloseTo(0);
    expect(s.nubs.length).toBeGreaterThan(0);
    expect(s.nubs.length).toBeLessThanOrEqual(S.most);
    // The face is at 12 + 0.56 z: nothing of the rib goes into it, and only the nubs come near.
    let low = Infinity, near = 0;
    for (let i = 0; i < p.length; i += 3) {
      const off = p[i]! - 12 - (28 / 50) * p[i + 2]!;
      expect(off).toBeGreaterThan(-0.02);
      if (off < 0.1) near++;
      low = Math.min(low, p[i + 2]!);
    }
    expect(near).toBe(2 * s.nubs.length);
    expect(low).toBeCloseTo(0);
    expect(s.touchMm2).toBeLessThan(1);
  });
  it('is light, turns with the part, and is not made for one that stands straight', () => {
    const part = leaning(28), s = leanRibFor(part, F, S)!, turned = { ...part, positions: part.positions.map((_, i) => (i % 3 === 0 ? -part.positions[i + 1]! : i % 3 === 1 ? part.positions[i - 1]! : part.positions[i]!)) };
    expect(s.mm3).toBeLessThan(0.05 * 12 * 10 * 50);
    expect(leanRibFor(turned, F, S)!.leanDeg).toBeCloseTo(90);
    expect(leanRibFor(turned, F, S)!.mm3).toBeCloseTo(s.mm3, 0);
    expect(leanRibFor(leaning(0), F, S)).toBeNull();
  });
  it('comes with the thin ribs when they are asked for, as a volume that is weak and keeps its own outline', () => {
    const part = leaning(18, 50, 5), basic = cat.filaments.find((f) => f.name === 'Bambu PLA Basic')!, at = (own?: Record<string, string>) => { const r = buildFigureProject({ title: '', catalog: cat, presets: bambuPresets, printerId: 'N2S', filaments: [slotFor(basic, basic.colours[0]!)], parts: [{ name: 'post', filament: 1, ...part, hidden: new Uint8Array(12), ...(own && { own }) }] }); if (!r.ok) throw new Error(r.issues[0]!.message); return strFromU8(unzipSync(r.bytes)['Metadata/model_settings.config']!); };
    expect(at()).not.toContain('rib beside it');
    const said = at({ own_cradle: '2' });
    expect(said).toContain('rib beside it');
    for (const [k, v] of Object.entries(WEAK)) expect(said).toContain(`key="${k}" value="${v}"`);
  });
});
