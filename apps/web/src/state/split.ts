/** The 3D Splitter workspace (W-61): the cut being set up. It is made by `cutInTwo` (actions.ts) with `commands.cutStraight`. */
import { create } from 'zustand';
import type { Aabb, Vec3 } from '@charm-studio/core';
import type { Axis } from '@charm-studio/document';
import type { GizmoMode } from '@charm-studio/render';
import { useApp } from './app';

export const useSplit = create<{
  /** The Cut tool is on; off while a part is moved or turned. */
  cutting: boolean;
  /** 0: left and right, 1: front and back, 2: top and bottom. */
  axis: Axis;
  /** Where the cut is, from 0 (left, front or bottom) to 1. A share, so it stays put when the part changes. */
  at: number;
  /** A cut is being tried. */
  trying: boolean;
  /** Gives up the cut that is being tried; there once it takes long. */
  giveUp: (() => void) | null;
}>(() => ({ cutting: true, axis: 0, at: 0.5, trying: false, giveUp: null }));

/** Move, turn or resize, instead of cutting. */
export function chooseGizmo(gizmoMode: GizmoMode): void {
  useSplit.setState({ cutting: false });
  useApp.setState({ gizmoMode, tool: 'select' });
}

/** How far past the part the cut is drawn, mm. Display only. */
const PAST = 6;
export const cutPlace = (b: Aabb, axis: Axis, at: number): number => b.min[axis] + (b.max[axis] - b.min[axis]) * at;

/** The cut as a closed line around the part. */
export function cutLine(b: Aabb, axis: Axis, at: number): Vec3[] {
  const [u, v] = ([0, 1, 2] as const).filter((a) => a !== axis) as [Axis, Axis], w = cutPlace(b, axis, at);
  const p = (hu: boolean, hv: boolean): Vec3 => {
    const q: Vec3 = [w, w, w];
    q[u] = hu ? b.max[u] + PAST : b.min[u] - PAST;
    q[v] = hv ? b.max[v] + PAST : b.min[v] - PAST;
    return q;
  };
  return [p(false, false), p(true, false), p(true, true), p(false, true), p(false, false)];
}
