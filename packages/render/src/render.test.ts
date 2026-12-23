import { describe, expect, it } from 'vitest';
import { FINISHES, finishFromFilament } from './materials';
import * as THREE from 'three';
import { cosineHemisphere, halton, PHOTO_TONE } from './photoreal';
import { decoratePhoto, layerBands } from './photoSurface';
import { decorateSpool } from './spool';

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

describe('photo surface', () => {
  /** The physical material's shader after everything the photo view adds to it. */
  const shaderOf = (m: THREE.Material) => {
    const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader, fragmentShader };
    m.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };
  const layers = { heightMm: 0.12, ranges: [{ minZ: 3.8, maxZ: 7, heightMm: 0.06 }] };

  it('uses the neutral tone curve', () => expect(PHOTO_TONE).toBe(THREE.NeutralToneMapping));

  it('draws lines at the layer heights of the part, bands included', () => {
    const m = new THREE.MeshPhysicalMaterial();
    decoratePhoto(m, 'matte', layers, 2);
    const { uniforms, vertexShader, fragmentShader } = shaderOf(m);
    expect(uniforms.photoLayer!.value).toBe(0.12);
    expect(uniforms.photoBottom!.value).toBe(2);
    expect(uniforms.photoBands!.value).toEqual([new THREE.Vector3(3.8, 7, 0.06)]);
    // Both places in Three.js's shader are still there to add to.
    expect(vertexShader).toContain('photoZ = ');
    expect(fragmentShader).toContain('photoLean');
    expect(fragmentShader).not.toContain('photoFlakes');
  });

  it('leaves out bands without a height, and limits their number', () => {
    expect(layerBands({ heightMm: 0.2, ranges: [{ minZ: 1, maxZ: 1, heightMm: 0.1 }, { minZ: 1, maxZ: 2, heightMm: 0 }, { minZ: 2, maxZ: 3, heightMm: 0.1 }] })).toEqual([[2, 3, 0.1]]);
    expect(layerBands({ heightMm: 0.2, ranges: Array.from({ length: 40 }, (_, i) => ({ minZ: i, maxZ: i + 1, heightMm: 0.1 })) })).toHaveLength(12);
  });

  it('adds flakes to sparkle filaments only, and keeps the colours of a mixed spool', () => {
    const m = new THREE.MeshPhysicalMaterial();
    decorateSpool(m, new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(1, 1, 1)), { kind: 'gradient', hex: ['#ff0000', '#0000ff'] });
    decoratePhoto(m, 'sparkle', undefined, 0);
    const { fragmentShader } = shaderOf(m);
    expect(fragmentShader).toContain('spoolColours[0]');
    for (const part of ['vec4 photoFlake =', 'roughnessFactor = mix', 'photoFlake.xyz']) expect(fragmentShader).toContain(part);
    const plain = new THREE.MeshPhysicalMaterial(), key = plain.customProgramCacheKey();
    decoratePhoto(plain, 'basic', undefined, 0);
    expect(plain.customProgramCacheKey()).toBe(key);
    expect(m.customProgramCacheKey()).not.toBe(key);
  });
});
