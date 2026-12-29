/**
 * Another way up for a part that cannot stand while it prints (packages/bambu3mf/src/safe.ts), as no support is counted on (owner, 2026-12-29: another way up first,
 * then our own support, and only then a cut). First that it stands on no tip and has no thin neck, then that little of it hangs where it shows and that it is low.
 */
import { safetyOf, type Risk } from '@charm-studio/bambu3mf';
import { holdDefaults, safeDefaults as S, splitterDefaults } from '@charm-studio/defaults';
import { laid, layDown, waysAround, type WayUp } from '@charm-studio/mesh';
import { gradeOf, markOnly } from '../print/standWords';

type Vec3 = [number, number, number];
/** `hidden`: 1 for each triangle that nobody sees when the parts are together. Missing: all of it shows. */
export interface Shape { positions: Float32Array; indices: Uint32Array; hidden?: Uint8Array }
export const riskAs = (m: Pick<Shape, 'positions' | 'indices'>): Risk | null => safetyOf([m], { brimMm: 0, foot: false }, holdDefaults, S);

/** `down`, leaning by `lean` to the side `at`. */
function leaning(down: Vec3, lean: number, at: number): Vec3 {
  const [u, v] = layDown(new Float32Array(3), down).turn, d = down.map((q, k) => q + lean * (Math.cos(at) * u[k]! + Math.sin(at) * v[k]!)), l = Math.hypot(...d);
  return d.map((q) => q / l) as Vec3;
}
/** About what it would stand on that way, mm2: what looks down within `tipAtMm` of its lowest point. Quick, so that all ways can be looked at. */
function footAt({ positions: p, indices: t }: Shape, down: Vec3): number {
  const at = (q: number, k: number): number => p[3 * t[q]! + k]!, deep = (q: number): number => at(q, 0) * down[0] + at(q, 1) * down[1] + at(q, 2) * down[2];
  let low = -Infinity, sum = 0;
  for (let i = 0; i < p.length; i += 3) low = Math.max(low, p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2]);
  for (let q = 0; q < t.length; q += 3) {
    if (low - (deep(q) + deep(q + 1) + deep(q + 2)) / 3 > S.tipAtMm) continue;
    const u = [0, 1, 2].map((k) => at(q + 1, k) - at(q, k)) as Vec3, v = [0, 1, 2].map((k) => at(q + 2, k) - at(q, k)) as Vec3;
    sum += Math.max(0, (u[1] * v[2] - u[2] * v[1]) * down[0] + (u[2] * v[0] - u[0] * v[2]) * down[1] + (u[0] * v[1] - u[1] * v[0]) * down[2]) / 2;
  }
  return sum;
}
/** What it costs in looks, and in height, which stands less firmly: as Way up weighs them (`layWay`). */
const spoils = (w: Pick<WayUp, 'skinTouchedMm2' | 'heightMm'>): number => splitterDefaults.layWay.visibleTimes * w.skinTouchedMm2 + splitterDefaults.layWay.perMm * w.heightMm;

/** 0: it stands, or a joined foot, which is offered with it, makes it stand. 1: on a tip or a neck that a joined foot would help. 2: neither. */
const badly = (r: Risk | null): number => (r && markOnly({ risk: r }) ? 0 : gradeOf(r));
/** `from`: what points down now. Null: it stands no better on any. */
export function saferWay({ positions, indices, hidden }: Shape, from: Vec3 = [0, 0, -1]): Vec3 | null {
  const lying = (down: Vec3): Risk | null => riskAs({ positions: laid(positions, layDown(positions, down)), indices }), now = badly(lying(from));
  if (!now) return null;
  const { all, more } = waysAround({ positions, indices }, { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, hidden ?? null);
  // Those that would stand on a tip last.
  const sorted = (ways: readonly WayUp[]) => ways.map((w) => ({ down: [...w.down] as Vec3, spoils: spoils(w), tip: footAt({ positions, indices }, [...w.down]) < S.tipMm2 })).sort((a, b) => Number(a.tip) - Number(b.tip) || a.spoils - b.spoils);
  // The ways looked at are far from each other: also a little to every side of the best ones.
  const first = sorted(all), list = [...first, ...sorted(more(first.slice(0, S.closer.ways).flatMap(({ down }) => S.closer.leans.flatMap((lean) => Array.from({ length: 6 }, (_, i) => leaning(down, lean, (i * Math.PI) / 3))))))].sort((a, b) => Number(a.tip) - Number(b.tip) || a.spoils - b.spoils);
  // A real look takes long: only at the best.
  let best: Vec3 | null = null, least = now;
  for (const { down } of list.slice(0, S.turnTries)) {
    const bad = badly(lying(down));
    if (bad < least) { best = down; least = bad; }
    if (!least) break;
  }
  return best;
}
