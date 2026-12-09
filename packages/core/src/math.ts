/**
 * Small, dependency-free linear algebra for CAD transforms.
 * Units: millimetres. Angles: degrees at API boundaries, radians internally.
 * Matrices are column-major 4x4 (same layout as Three.js / WebGL).
 */

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w
export type Mat4 = readonly number[]; // length 16, column-major

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export const vec3 = {
  zero: [0, 0, 0] as Vec3,
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  mul: (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  length: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  normalize: (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
  },
  equals: (a: Vec3, b: Vec3, eps = 1e-9): boolean =>
    Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps,
};

/** Quaternion from intrinsic XYZ Euler angles in degrees (matches Three.js 'XYZ' order). */
export function quatFromEulerDeg(e: Vec3): Quat {
  const x = e[0] * DEG2RAD * 0.5;
  const y = e[1] * DEG2RAD * 0.5;
  const z = e[2] * DEG2RAD * 0.5;
  const c1 = Math.cos(x), c2 = Math.cos(y), c3 = Math.cos(z);
  const s1 = Math.sin(x), s2 = Math.sin(y), s3 = Math.sin(z);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

export function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatRotate(q: Quat, v: Vec3): Vec3 {
  const [qx, qy, qz, qw] = q;
  const ix = qw * v[0] + qy * v[2] - qz * v[1];
  const iy = qw * v[1] + qz * v[0] - qx * v[2];
  const iz = qw * v[2] + qx * v[1] - qy * v[0];
  const iw = -qx * v[0] - qy * v[1] - qz * v[2];
  return [
    ix * qw + iw * -qx + iy * -qz - iz * -qy,
    iy * qw + iw * -qy + iz * -qx - ix * -qz,
    iz * qw + iw * -qz + ix * -qy - iy * -qx,
  ];
}

/** Convert rotation matrix (from a Mat4 without scale/mirror) to intrinsic XYZ Euler degrees. */
export function eulerDegFromMat4(m: Mat4): Vec3 {
  const m11 = m[0]!, m12 = m[4]!, m13 = m[8]!;
  const m22 = m[5]!, m23 = m[9]!;
  const m32 = m[6]!, m33 = m[10]!;
  // cos(y) from the first row is accurate near ±90° where asin(m13) is not. Only take the
  // gimbal-lock branch when the axes are genuinely unresolvable (cos y below 1e-12); an
  // earlier threshold silently produced a different rotation (review finding, [0, 89.98, 90]).
  const cy = Math.hypot(m11, m12);
  const y = Math.atan2(m13, cy);
  let x: number, z: number;
  if (cy > 1e-12) {
    x = Math.atan2(-m23, m33);
    z = Math.atan2(-m12, m11);
  } else {
    x = Math.atan2(m32, m22);
    z = 0;
  }
  return [cleanAngle(x * RAD2DEG), cleanAngle(y * RAD2DEG), cleanAngle(z * RAD2DEG)];
}

/** Snap floating noise like 89.99999999 to 90 and -0 to 0. */
export function cleanAngle(a: number): number {
  const r = Math.round(a * 1e9) / 1e9;
  return Object.is(r, -0) ? 0 : r;
}

/** Round to a precision that removes float noise without hiding real values (1e-9 mm). */
export function cleanNumber(v: number, decimals = 9): number {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

export const mat4 = {
  identity(): number[] {
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  },
  /** Compose translation * rotation * scale. */
  compose(position: Vec3, rotation: Quat, scale: Vec3 = [1, 1, 1]): number[] {
    const [x, y, z, w] = rotation;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const [sx, sy, sz] = scale;
    return [
      (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
      (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
      (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
      position[0], position[1], position[2], 1,
    ];
  },
  multiply(a: Mat4, b: Mat4): number[] {
    const out = new Array<number>(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
        out[c * 4 + r] = s;
      }
    }
    return out;
  },
  transformPoint(m: Mat4, p: Vec3): Vec3 {
    return [
      m[0]! * p[0] + m[4]! * p[1] + m[8]! * p[2] + m[12]!,
      m[1]! * p[0] + m[5]! * p[1] + m[9]! * p[2] + m[13]!,
      m[2]! * p[0] + m[6]! * p[1] + m[10]! * p[2] + m[14]!,
    ];
  },
  transformDirection(m: Mat4, d: Vec3): Vec3 {
    return [
      m[0]! * d[0] + m[4]! * d[1] + m[8]! * d[2],
      m[1]! * d[0] + m[5]! * d[1] + m[9]! * d[2],
      m[2]! * d[0] + m[6]! * d[1] + m[10]! * d[2],
    ];
  },
  invertRigid(m: Mat4): number[] {
    // Inverse of rotation+translation (orthonormal upper 3x3, possibly with reflection).
    const r = [m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!];
    const t: Vec3 = [m[12]!, m[13]!, m[14]!];
    const out = [
      r[0]!, r[3]!, r[6]!, 0,
      r[1]!, r[4]!, r[7]!, 0,
      r[2]!, r[5]!, r[8]!, 0,
      0, 0, 0, 1,
    ];
    const it = mat4.transformDirection(out, t);
    out[12] = -it[0];
    out[13] = -it[1];
    out[14] = -it[2];
    return out;
  },
};
