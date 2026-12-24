/** How the connectors of the cut parts lie while their parts are printed (W-70b): which holes open to the plate, and which pegs stand up. */
import type { Vec3 } from '@charm-studio/core';
import { downOf, type ModelState } from './model';

export type HoleWay = 'down' | 'side' | 'up';
/** Within 45 degrees of straight down or up. */
const STEEP = Math.SQRT1_2;
const DOWN: Vec3 = [0, 0, -1];
const dot = (a: Vec3, b: Vec3): number => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1);

/** `way`: where the connector points, out of its part and into the other. `down`: which way of the part with the hole is on the plate. */
export const holeWay = (way: Vec3, down: Vec3): HoleWay => { const d = -dot(way, down); return d > STEEP ? 'down' : d < -STEEP ? 'up' : 'side'; };
/** A connector whose layers lie across it, so that it breaks along one of them. */
export const standsUp = (way: Vec3, down: Vec3): boolean => Math.abs(dot(way, down)) > STEEP;

export interface JointWay { kind: 'peg' | 'pin' | 'taper'; on: string; into: string; hole: HoleWay; stands: boolean }
/** The joints with a connector that is part of one side, as the parts lie now. */
export function jointWays(s: ModelState): JointWay[] {
  const down = (key: string): Vec3 => downOf(s, key).down ?? DOWN;
  return (s.joined?.now === s.now ? s.joined.joints : []).flatMap((j): JointWay[] => {
    const m = j.made, kind = m?.ask.kind;
    if (!m?.way || !kind || kind === 'none' || (m.ask.kind === 'peg' && m.ask.loose)) return [];
    return [{ kind, on: m.on, into: m.into, hole: holeWay(m.way, down(m.into)), stands: standsUp(m.way, down(m.on)) }];
  });
}
