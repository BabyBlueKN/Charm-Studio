import { describe, expect, it } from 'vitest';
import { FINISHES, finishFromFilament } from './materials';
import { cosineHemisphere, halton } from './photoreal';
import * as THREE from 'three';
import { acceleratedRaycast } from 'three-mesh-bvh';
import './viewport';
import { RELIEF_BACKING, buildReliefMesh, colourRelief, reliefFeatureAt, type ReliefMeshView } from './reliefMesh';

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

describe('relief preview mesh', () => {
  // Two triangles of feature 0, one of feature 1, one of the backing.
  const view = (colours: string[]): ReliefMeshView => ({
    key: 'k', backingColour: '#000000', position: [0, 0, 0], colours,
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 0, 0, 2, 1, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3, 1, 4, 5, 1, 5, 2]),
    faceGeometry: new Uint32Array([0, 0, 1, RELIEF_BACKING]),
  });
  const triColour = (m: ReturnType<typeof buildReliefMesh>, t: number) => {
    const c = m.geometry.getAttribute('color');
    return [c.getX(t * 3), c.getY(t * 3), c.getZ(t * 3)];
  };

  it('maps triangles to features and the backing', () => {
    const m = buildReliefMesh(view(['#ff0000', '#0000ff']));
    expect(m.geometry.getAttribute('position').count).toBe(12);
    expect([0, 1, 2, 3].map((t) => reliefFeatureAt(m, t))).toEqual([0, 0, 1, null]);
    expect(reliefFeatureAt(m, 99)).toBeNull();
  });

  it('paints each feature on its own and repaints without rebuilding', () => {
    const m = buildReliefMesh(view(['#ff0000', '#0000ff']));
    expect(triColour(m, 0)).toEqual([1, 0, 0]);
    expect(triColour(m, 2)).toEqual([0, 0, 1]);
    expect(triColour(m, 3)).toEqual([0, 0, 0]);
    colourRelief(m, ['#00ff00'], '#ffffff'); // feature 1 has no colour: backing colour
    expect(triColour(m, 1)).toEqual([0, 1, 0]);
    expect(triColour(m, 2)).toEqual([1, 1, 1]);
  });

  it('maps picks correctly after a BVH reorders the triangles', () => {
    const m = buildReliefMesh(view(['#ff0000', '#0000ff']));
    m.geometry.computeBoundsTree();
    const index = m.geometry.index!;
    // Whatever order the BVH chose, each picked triangle resolves to its original feature.
    for (let f = 0; f < index.count / 3; f++) {
      const original = Math.floor(index.getX(f * 3) / 3);
      expect(reliefFeatureAt(m, f)).toEqual([0, 0, 1, null][original]);
    }
    // And a real ray hits the right feature: straight down onto the middle of feature 1's triangle.
    m.raycast = acceleratedRaycast;
    const ray = new THREE.Raycaster(new THREE.Vector3(1.75, 0.5, 5), new THREE.Vector3(0, 0, -1));
    const hit = ray.intersectObject(m)[0]!;
    expect(reliefFeatureAt(m, hit.faceIndex!)).toBe(1);
  });

  it('refuses a feature map that does not match the mesh', () => {
    expect(() => buildReliefMesh({ ...view([]), faceGeometry: new Uint32Array([0]) })).toThrow(/do not match/);
  });
});
