import { measureVolume } from 'replicad';
import { beforeAll, describe, expect, it } from 'vitest';
import { primitiveDefs, primitiveKinds, primitiveLocalBounds, type PrimitiveParams } from '@charm-studio/document';
import { buildPrimitive } from '../src/occt/primitives';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

/** Non-default parameter sets (spec §20: test non-default combinations). */
const variants: Record<string, PrimitiveParams[]> = {
  box: [{ width: 37.5, depth: 12.25, height: 3.1 }],
  roundedBox: [{ width: 40, depth: 15, height: 7, radius: 7.5 }, { width: 10, depth: 10, height: 2, radius: 0 }],
  cylinder: [{ width: 15, depth: 15, height: 2 }, { width: 30, depth: 10, height: 5 }, { width: 8, depth: 22, height: 5 }],
  tube: [{ diameter: 50, wall: 0.8, height: 12 }],
  sphere: [{ width: 7, depth: 7, height: 7 }, { width: 30, depth: 20, height: 10 }],
  cone: [{ bottomDiameter: 20, topDiameter: 10, height: 15 }, { bottomDiameter: 0, topDiameter: 12, height: 9 }],
  pyramid: [{ width: 30, depth: 10, height: 25 }],
  torus: [{ majorRadius: 25, minorRadius: 2.5 }],
  wedge: [{ width: 40, depth: 8, height: 12 }],
  polygon: [{ sides: 3, diameter: 30, height: 5 }, { sides: 5, diameter: 17, height: 4 }, { sides: 64, diameter: 40, height: 2 }],
  teardrop: [{ diameter: 6.5, length: 40, tipAngle: 30 }, { diameter: 25, length: 3, tipAngle: 60 }, { diameter: 3.2, length: 11, tipAngle: 52.5 }],
};

describe('parametric primitives are exact B-rep solids', () => {
  for (const kind of primitiveKinds) {
    const def = primitiveDefs[kind];
    const cases = [def.defaults, ...(variants[kind] ?? [])];
    cases.forEach((params, i) => {
      it(`${kind} #${i} volume and bounds match analytic values`, () => {
        const s = buildPrimitive(kind, params);
        try {
          const v = measureVolume(s);
          expect(v).toBeGreaterThan(0);
          expect(Math.abs(v - def.volume(params)) / def.volume(params)).toBeLessThan(1e-6);
          const [min, max] = s.boundingBox.bounds;
          const expected = primitiveLocalBounds(kind, params);
          for (let a = 0; a < 3; a++) {
            expect(min[a]).toBeCloseTo(expected.min[a]!, 6);
            expect(max[a]).toBeCloseTo(expected.max[a]!, 6);
          }
        } finally {
          s.delete();
        }
      });
    });
  }

  it('rejects invalid parameters with a readable error', () => {
    expect(() => buildPrimitive('roundedBox', { width: 10, depth: 10, height: 5, radius: 6 })).toThrow(/radius/i);
    expect(() => buildPrimitive('tube', { diameter: 10, wall: 5, height: 5 })).toThrow(/wall/i);
    expect(() => buildPrimitive('box', { width: 0, depth: 10, height: 10 })).toThrow(/at least/);
    expect(() => buildPrimitive('torus', { majorRadius: 2, minorRadius: 3 })).toThrow(/smaller/);
  });
});
