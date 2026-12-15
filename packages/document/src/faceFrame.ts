/**
 * The frame a face is worked in: its outward normal and the in-plane axes shapes line up with and
 * grid lines follow. Used by the kernel for exact faces and by the app for the display mesh, so a
 * preview and the exact placement use the same axes.
 */
import { vec3, type Vec3 } from '@charm-studio/core';

export interface FaceAxes { x: Vec3; y: Vec3; n: Vec3 }

/** A straight edge sets the direction of the face only when it is at least this share of its size. */
const LONG_EDGE = 0.35;
/** Edges this close to the longest count as equally long. */
const SAME_LENGTH = 0.01;
/** Directions that agree to this (radians) are the same. */
const SAME_ANGLE = 1e-6;

/**
 * Axes of a face with outward normal `normal`. On a wall y points up, on a level face x points
 * along world X. When the face has a long straight edge the axes then turn, by 45° at most, until
 * one of them runs along it, so a shape sits square on an object that is itself turned.
 */
export function faceAxes(normal: Vec3, edges: readonly (readonly [Vec3, Vec3])[] = []): FaceAxes {
  const n = vec3.normalize(normal);
  const level = Math.hypot(n[0], n[1]) < 1e-6;
  const x: Vec3 = level ? [1, 0, 0] : vec3.normalize([-n[1], n[0], 0]);
  const y = vec3.cross(n, x);

  const uv = edges.map(([a, b]) => [[vec3.dot(a, x), vec3.dot(a, y)], [vec3.dot(b, x), vec3.dot(b, y)]] as const);
  if (!uv.length) return { x, y, n };
  const us = uv.flatMap((e) => [e[0][0]!, e[1][0]!]), vs = uv.flatMap((e) => [e[0][1]!, e[1][1]!]);
  const span = (v: number[]) => v.reduce((m, q) => Math.max(m, q), -Infinity) - v.reduce((m, q) => Math.min(m, q), Infinity);
  const size = Math.hypot(span(us), span(vs));
  let length = 0, turn = 0;
  for (const [a, b] of uv) {
    const du = b[0]! - a[0]!, dv = b[1]! - a[1]!, len = Math.hypot(du, dv);
    if (len < size * LONG_EDGE || len <= 0) continue;
    const quarter = Math.PI / 2;
    let t = Math.atan2(dv, du) % quarter;
    if (t > quarter / 2 + SAME_ANGLE) t -= quarter;
    if (t < -quarter / 2 + SAME_ANGLE) t += quarter;
    const longer = len > length * (1 + SAME_LENGTH), same = !longer && len >= length * (1 - SAME_LENGTH);
    // Of equally long edges the one that turns the axes least wins.
    if (longer || (same && Math.abs(t) < Math.abs(turn) - SAME_ANGLE)) {
      length = Math.max(length, len);
      turn = t;
    }
  }
  if (Math.abs(turn) <= SAME_ANGLE) return { x, y, n };
  const c = Math.cos(turn), s = Math.sin(turn);
  return { x: vec3.add(vec3.scale(x, c), vec3.scale(y, s)), y: vec3.add(vec3.scale(x, -s), vec3.scale(y, c)), n };
}

/** A face as placement sees it. In-plane values are measured from `origin` along the axes. */
export interface FaceInfo {
  planar: boolean;
  /** World: the middle of the face's bounds, on its plane. On a curved face, the middle of its 3D bounds. */
  origin: Vec3;
  axes: FaceAxes;
  /** Half the size of the face's bounds along x and y (0 on a curved face). */
  half: [number, number];
}
