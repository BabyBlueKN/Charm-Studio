import { describe, expect, it } from 'vitest';
import { mat4, type Vec3 } from '@charm-studio/core';
import { rotationOnto, turnedDown } from './wayUp';

const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));

describe('best way up', () => {
  it('turns one direction onto another, including the opposite one', () => {
    for (const a of [[1, 0, 0], [0, 0, 1], [0, 0, -1], [0.6, 0, 0.8], [0, -1, 0]] as Vec3[]) {
      close(mat4.transformDirection(rotationOnto(a, [0, 0, -1]), a), [0, 0, -1]);
    }
  });

  it('lays a part with its chosen side down and its lowest point on the plate', () => {
    // A unit tetrahedron tip, placed at (10, 0, 5), whose +X side should go down.
    const pts = new Float32Array([10, 0, 5, 11, 0, 5, 10, 1, 5, 10, 0, 6]);
    const t = turnedDown({ position: [10, 0, 5], rotation: [0, 0, 0], mirror: [false, false, false] }, [1, 0, 0], pts);
    const m = mat4.compose(t.position, [0, 0, 0, 1]);
    expect(t.position[2]).toBeCloseTo(1, 6);
    // The local +X axis now points down.
    const r = t.rotation.map((d) => (d * Math.PI) / 180);
    expect(Math.abs(Math.sin(r[1]!))).toBeCloseTo(1, 6);
    expect(m[14]).toBeCloseTo(1, 6);
  });
});
