/**
 * Another way up for a part that cannot stand while it prints (packages/bambu3mf/src/safe.ts), as no support is counted on (owner, 2026-12-29: another way up first,
 * then our own support, and only then a cut). First that it stands on no tip and has no thin neck, then that little of it hangs where it shows and that it is low.
 */
import { safetyOf, type Risk } from '@charm-studio/bambu3mf';
import { holdDefaults, safeDefaults as S, splitterDefaults } from '@charm-studio/defaults';
import { laid, layDown, waysAround, type WayUp } from '@charm-studio/mesh';
import { gradeOf, markOnly } from '../print/standWords';

export type Vec3 = [number, number, number];
/** `hidden`: 1 for each triangle that nobody sees when the parts are together. Missing: all of it shows. */
export interface Shape { positions: Float32Array; indices: Uint32Array; hidden?: Uint8Array }
export const riskAs = (m: Pick<Shape, 'positions' | 'indices'>): Risk | null => safetyOf([m], { brimMm: 0, foot: false }, holdDefaults, S);

/** `down`, leaning by `lean` to the side `at`. */
export function leaning(down: Vec3, lean: number, at: number): Vec3 {
  const [u, v] = layDown(new Float32Array(3), down).turn, d = down.map((q, k) => q + lean * (Math.cos(at) * u[k]! + Math.sin(at) * v[k]!)), l = Math.hypot(...d);
  return d.map((q) => q / l) as Vec3;
}
/** About what it would stand on that way, mm2: what looks down within `tipAtMm` of its lowest point. Quick, so that all ways can be looked at. */
export function footAt({ positions: p, indices: t }: Shape, down: Vec3): number {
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
/** The seen skin that leans out over nothing, for any side down, mm2: each face counts by how rough it gets (`leansOut`), a flat ceiling in full. What lies on the plate is smooth. */
export function roughOf({ positions: p, indices: t, hidden }: Shape): (down: Vec3) => number {
  const seen: number[] = [];
  for (let q = 0; q < t.length; q += 3) {
    if (hidden?.[q / 3]) continue;
    const [a, b, c] = [3 * t[q]!, 3 * t[q + 1]!, 3 * t[q + 2]!] as Vec3, u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as Vec3, v = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as Vec3, n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]] as Vec3, long = Math.hypot(...n);
    if (long > 0) seen.push(long / 2, n[0] / long, n[1] / long, n[2] / long, (p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3);
  }
  const of = Float64Array.from(seen), last = S.leansOut.length - 1;
  return ([x, y, z]) => {
    let low = -Infinity, sum = 0;
    for (let i = 0; i < p.length; i += 3) low = Math.max(low, p[i]! * x + p[i + 1]! * y + p[i + 2]! * z);
    for (let i = 0; i < of.length; i += 7) {
      const out = of[i + 1]! * x + of[i + 2]! * y + of[i + 3]! * z;
      if (out <= 0 || low - (of[i + 4]! * x + of[i + 5]! * y + of[i + 6]! * z) < S.tipAtMm / 2) continue;
      const at = (Math.asin(Math.min(1, out)) * 2 * last) / Math.PI, k = Math.min(last - 1, Math.floor(at));
      sum += of[i]! * (S.leansOut[k]! + (at - k) * (S.leansOut[k + 1]! - S.leansOut[k]!));
    }
    return sum;
  };
}
/** 0: it stands, or a joined foot, which is offered with it, makes it stand. 1: on a tip or a neck that a joined foot would help. 2: neither. */
const badly = (r: Risk | null): number => (r && markOnly({ risk: r }) ? 0 : gradeOf(r));
/** `from`: what points down now. Null: it stands no better on any. */
export function saferWay({ positions, indices, hidden }: Shape, from: Vec3 = [0, 0, -1]): Vec3 | null {
  const lying = (down: Vec3): Risk | null => riskAs({ positions: laid(positions, layDown(positions, down)), indices }), now = badly(lying(from));
  if (!now) return null;
  const { all, more } = waysAround({ positions, indices }, { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }, hidden ?? null);
  // Those that would stand on a tip last, then by what hangs and by height, as Way up weighs them (`layWay`), but with seen skin by how rough it gets and not by marks alone.
  const rough = roughOf({ positions, indices, ...(hidden && { hidden }) }), { visibleTimes } = splitterDefaults.layWay;
  const sorted = (ways: readonly WayUp[]) => ways.map((w) => ({ down: [...w.down] as Vec3, cost: w.costMm3 + visibleTimes * (rough([...w.down]) - w.skinTouchedMm2), tip: footAt({ positions, indices }, [...w.down]) < S.tipMm2 })).sort((a, b) => Number(a.tip) - Number(b.tip) || a.cost - b.cost);
  // The ways looked at are far from each other: also a little to every side of the best ones.
  const first = sorted(all), list = [...first, ...sorted(more(first.slice(0, S.closer.ways).flatMap(({ down }) => S.closer.leans.flatMap((lean) => Array.from({ length: 6 }, (_, i) => leaning(down, lean, (i * Math.PI) / 3))))))].sort((a, b) => Number(a.tip) - Number(b.tip) || a.cost - b.cost);
  // A real look takes long: only at the best.
  let best: Vec3 | null = null, least = now;
  for (const { down } of list.slice(0, S.turnTries)) {
    const bad = badly(lying(down));
    if (bad < least) { best = down; least = bad; }
    if (!least) break;
  }
  return best;
}
