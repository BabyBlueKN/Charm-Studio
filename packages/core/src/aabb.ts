import { mat4, type Mat4, type Vec3 } from './math';

/** Axis-aligned bounding box in millimetres. */
export interface Aabb {
  readonly min: Vec3;
  readonly max: Vec3;
}

export const aabb = {
  empty(): Aabb {
    return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  },
  isEmpty(b: Aabb): boolean {
    return b.min[0] > b.max[0] || b.min[1] > b.max[1] || b.min[2] > b.max[2];
  },
  union(a: Aabb, b: Aabb): Aabb {
    return {
      min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
      max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
    };
  },
  unionAll(boxes: readonly Aabb[]): Aabb {
    return boxes.reduce((acc, b) => aabb.union(acc, b), aabb.empty());
  },
  size(b: Aabb): Vec3 {
    return [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  },
  center(b: Aabb): Vec3 {
    return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  },
  translate(b: Aabb, d: Vec3): Aabb {
    return {
      min: [b.min[0] + d[0], b.min[1] + d[1], b.min[2] + d[2]],
      max: [b.max[0] + d[0], b.max[1] + d[1], b.max[2] + d[2]],
    };
  },
  /** Conservative bounds of a transformed box (exact only for axis-aligned rotations). */
  transform(b: Aabb, m: Mat4): Aabb {
    let out = aabb.empty();
    for (let i = 0; i < 8; i++) {
      const p: Vec3 = [i & 1 ? b.max[0] : b.min[0], i & 2 ? b.max[1] : b.min[1], i & 4 ? b.max[2] : b.min[2]];
      const q = mat4.transformPoint(m, p);
      out = aabb.union(out, { min: q, max: q });
    }
    return out;
  },
};
