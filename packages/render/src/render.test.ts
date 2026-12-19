import { describe, expect, it } from 'vitest';
import { FINISHES, finishFromFilament } from './materials';
import { cosineHemisphere, halton } from './photoreal';

describe('filament finishes', () => {
  it('maps Bambu product names to surface finishes', () => {
    expect(finishFromFilament('PLA', 'Bambu PLA Basic')).toBe('basic');
    expect(finishFromFilament('PLA', 'Bambu PLA Matte')).toBe('matte');
    expect(finishFromFilament('PETG', 'Bambu PETG Matte')).toBe('matte');
    expect(finishFromFilament('PLA', 'Bambu PLA Silk+')).toBe('silk');
    expect(finishFromFilament('PLA', 'Bambu PLA Metal')).toBe('metal');
    expect(finishFromFilament('PETG', 'Bambu PETG HF')).toBe('glossy');
    expect(finishFromFilament('PETG', 'Bambu PETG Translucent')).toBe('translucent');
    expect(finishFromFilament('PETG', 'Bambu PETG-CF')).toBe('carbon');
    expect(finishFromFilament('PLA', 'Bambu PLA Wood')).toBe('wood');
    expect(finishFromFilament('PLA', 'Bambu PLA Galaxy')).toBe('sparkle');
    expect(finishFromFilament('PLA', 'Bambu PLA Glow')).toBe('glow');
    expect(finishFromFilament('PLA', 'Bambu PLA Marble')).toBe('marble');
    expect(finishFromFilament('PLA', 'My custom filament')).toBe('basic');
  });

  it('keeps every finish physically plausible', () => {
    for (const f of Object.values(FINISHES)) {
      for (const v of [f.roughness, f.metalness, f.clearcoat, f.clearcoatRoughness, f.sheen, f.transmission, f.opacity]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      expect(f.roughness).toBeGreaterThan(0.1); // printed plastic is never mirror-smooth
    }
  });
});

describe('progressive sampling', () => {
  it('Halton points are well spread in [0, 1)', () => {
    const n = 256;
    const xs = Array.from({ length: n }, (_, i) => halton(i + 1, 2));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
    // Every 1/16 bin holds exactly 16 of the first 256 base-2 points (stratified).
    const bins = new Array(16).fill(0);
    for (const x of xs) bins[Math.floor(x * 16)]++;
    expect(bins.every((b) => b === 16)).toBe(true);
  });

  it('sky directions are unit vectors, above the ground and cosine-weighted (mean z = 2/3)', () => {
    let zSum = 0;
    const n = 4096;
    for (let i = 1; i <= n; i++) {
      const d = cosineHemisphere(halton(i, 11), halton(i, 13));
      expect(d.length()).toBeCloseTo(1, 9);
      expect(d.z).toBeGreaterThanOrEqual(0);
      zSum += d.z;
    }
    expect(zSum / n).toBeCloseTo(2 / 3, 2);
  });
});
