/** Which height a typed size counts for: the whole figure, or up to a point that was clicked, such as the top of the hair under a crown. The figure always changes evenly. */
import type { Vec3 } from '@charm-studio/core';
import { create } from 'zustand';
import { askModel, tallShown, useModel, type ModelState } from './model';

/** `share`: how high the point is, as a share of the whole height, so that it stays right at any size. `turns`: the way up it was clicked in. */
export const useHeightPoint = create<{ on: boolean; at: { name: string; turns: number; share: number } | null }>(() => ({ on: false, at: null }));
useModel.subscribe((s, was) => { if (s.phase !== was.phase || s.name !== was.name) useHeightPoint.setState({ on: false, at: null }); });

const low = (s: Pick<ModelState, 'now'>): number => Math.min(...s.now.parts.map((p) => p.min[2]));
/** The point, while it belongs to the model as it stands now. */
export const pointNow = (s: ModelState, { on, at }: { on: boolean; at: { name: string; turns: number; share: number } | null }): { share: number } | null => (on && at && at.name === s.name && at.turns === s.turns ? at : null);
/** Where the line round the model goes, in the model. */
export const lineAt = (s: ModelState, share: number): number => low(s) + share * tallShown(s);

/** A click on the model while the height goes up to a point. True: the click was for this. */
export function heightSpot(part: string, from: Vec3, way: Vec3): boolean {
  if (!useHeightPoint.getState().on) return false;
  const { now, name, turns } = useModel.getState();
  askModel((a) => a.seamDot(part, from, way, false)).then((p) => {
    const s = useModel.getState();
    if (!p || s.now !== now || !useHeightPoint.getState().on) return;
    const share = (p[2] - low(s)) / tallShown(s);
    if (share > 0.01) useHeightPoint.setState({ at: { name, turns, share: Math.min(1, share) } });
  }, () => undefined);
  return true;
}
