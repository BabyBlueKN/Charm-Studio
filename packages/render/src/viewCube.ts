/**
 * The view cube's arithmetic: pressing, dragging, the directions of its sides, edges and corners,
 * and the turn of the camera to one of them.
 *
 * Adapted on 2026-12-15 from layerling (https://github.com/henmedia/layerling, commit 84ab646b,
 * apps/web/src/lib/viewCubeDrag.ts and viewCubeTransition.ts). Copyright (C) 2026 layerling
 * contributors and SketchForge contributors, AGPL-3.0-only. Changed: Charm Studio has Z up and
 * looks at the front from -Y, so directions are converted at the edges of this file.
 */
import * as THREE from 'three';

export type CubeVec = [number, number, number];
/** A press that moves further than this is a drag, not a click. */
/** What the view cube needs of a 3D view; each tab's view has it. */
export interface TurnedView {
  /** Called with the cube angles (degrees) whenever the view has turned; also once when set. */
  set onTurned(listener: ((a: { pitch: number; yaw: number }) => void) | null);
  lookTo(direction: CubeVec, animate?: boolean): void;
  orbitBy(dx: number, dy: number): void;
}
export const CUBE_DRAG_THRESHOLD_PX = 4;
/** About 80 px turns the view half way round. */
export const CUBE_RADIANS_PER_PX = 0.04;
export const CUBE_TURN_MS = 320;
/** Keeps the camera a hair off straight up and down, where "up" on screen is undefined. */
const POLE = 0.002;

// The borrowed arithmetic has Y up and +Z towards the viewer.
const toYUp = (v: THREE.Vector3) => new THREE.Vector3(v.x, v.z, -v.y);
const toZUp = (v: THREE.Vector3) => new THREE.Vector3(v.x, -v.z, v.y);
const clampPhi = (phi: number) => THREE.MathUtils.clamp(phi, POLE, Math.PI - POLE);

export interface CubeDrag { pointerId: number; startX: number; startY: number; lastX: number; lastY: number; dragging: boolean }
export const beginCubeDrag = (pointerId: number, x: number, y: number): CubeDrag => ({ pointerId, startX: x, startY: y, lastX: x, lastY: y, dragging: false });

/** Null while the press is still a click; then the pixels moved since the last call. */
export function moveCubeDrag(d: CubeDrag, x: number, y: number): { started: boolean; dx: number; dy: number } | null {
  let started = false;
  if (!d.dragging) {
    if (Math.hypot(x - d.startX, y - d.startY) < CUBE_DRAG_THRESHOLD_PX) return null;
    d.dragging = true;
    started = true;
  }
  const move = { started, dx: x - d.lastX, dy: y - d.lastY };
  d.lastX = x;
  d.lastY = y;
  return move;
}

/** The camera's offset from its target after dragging the cube; the distance stays. */
export function orbitOffset(offset: THREE.Vector3, dx: number, dy: number): THREE.Vector3 {
  const s = new THREE.Spherical().setFromVector3(toYUp(offset));
  s.theta -= dx * CUBE_RADIANS_PER_PX;
  s.phi = clampPhi(s.phi - dy * CUBE_RADIANS_PER_PX);
  return toZUp(new THREE.Vector3().setFromSpherical(s));
}

/** How the cube is drawn for a camera offset, in degrees. */
export function cubeAngles(offset: THREE.Vector3): { pitch: number; yaw: number } {
  const o = toYUp(offset);
  return {
    pitch: THREE.MathUtils.radToDeg(Math.atan2(o.y, Math.max(1e-9, Math.hypot(o.x, o.z)))),
    yaw: THREE.MathUtils.radToDeg(Math.atan2(o.x, o.z)),
  };
}
/** The same yaw, moved by whole turns to lie nearest the one drawn before, so the cube never spins round. */
export const yawNear = (yaw: number, previous: number | null): number => (previous === null ? yaw : yaw + 360 * Math.round((previous - yaw) / 360));

export type CubeFace = 'top' | 'bottom' | 'front' | 'back' | 'right' | 'left';
/** Each side's outward direction, and which way its own right and down run (Z up). */
const FRAMES: Record<CubeFace, { normal: CubeVec; right: CubeVec; down: CubeVec }> = {
  front: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, -1] },
  back: { normal: [0, 1, 0], right: [-1, 0, 0], down: [0, 0, -1] },
  right: { normal: [1, 0, 0], right: [0, 1, 0], down: [0, 0, -1] },
  left: { normal: [-1, 0, 0], right: [0, -1, 0], down: [0, 0, -1] },
  top: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  bottom: { normal: [0, 0, -1], right: [1, 0, 0], down: [0, 1, 0] },
};
export type CubeStep = -1 | 0 | 1;
/** The eight areas round a side's middle; the middle is the side itself. */
export const CUBE_ZONES: readonly (readonly [CubeStep, CubeStep])[] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** Where to look from for a side (0, 0), one of its edges or one of its corners. */
export function cubeDirection(face: CubeFace, column: CubeStep = 0, row: CubeStep = 0): CubeVec {
  const f = FRAMES[face];
  const v = [0, 1, 2].map((i) => f.normal[i]! + f.right[i]! * column + f.down[i]! * row) as CubeVec;
  const n = Math.hypot(...v);
  return [v[0] / n, v[1] / n, v[2] / n];
}

export interface CubeTurn { from: THREE.Spherical; to: THREE.Spherical; startedAt: number; duration: number }

/** A turn from one offset to a direction: the distance stays and the short way round is taken. */
export function cubeTurn(offset: THREE.Vector3, direction: CubeVec, startedAt: number, duration = CUBE_TURN_MS): CubeTurn {
  const from = new THREE.Spherical().setFromVector3(toYUp(offset));
  const to = new THREE.Spherical().setFromVector3(toYUp(new THREE.Vector3(...direction)));
  to.radius = from.radius;
  to.phi = clampPhi(to.phi);
  if (to.theta - from.theta > Math.PI) to.theta -= Math.PI * 2;
  else if (to.theta - from.theta < -Math.PI) to.theta += Math.PI * 2;
  return { from, to, startedAt, duration };
}
export function turnOffset(turn: CubeTurn, now: number): { offset: THREE.Vector3; done: boolean } {
  const p = turn.duration <= 0 ? 1 : THREE.MathUtils.clamp((now - turn.startedAt) / turn.duration, 0, 1);
  const e = 1 - (1 - p) ** 3;
  const s = new THREE.Spherical(turn.from.radius, THREE.MathUtils.lerp(turn.from.phi, turn.to.phi, e), THREE.MathUtils.lerp(turn.from.theta, turn.to.theta, e));
  return { offset: toZUp(new THREE.Vector3().setFromSpherical(s)), done: p >= 1 };
}
