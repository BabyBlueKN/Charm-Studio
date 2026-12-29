/**
 * Another way up for a part that cannot stand while it prints (packages/bambu3mf/src/safe.ts): on which it stands, and least of it hangs, as no support is counted on
 * (owner, 2026-12-29: another way up first, then our own support, and only then a cut).
 */
import { safetyOf, type Risk } from '@charm-studio/bambu3mf';
import { holdDefaults, safeDefaults as S, splitterDefaults } from '@charm-studio/defaults';
import { laid, layDown, waysAround } from '@charm-studio/mesh';
import { gradeOf } from '../print/standWords';

type Vec3 = [number, number, number];
export interface Shape { positions: Float32Array; indices: Uint32Array }
export const riskAs = (m: Pick<Shape, 'positions' | 'indices'>): Risk | null => safetyOf([m], { brimMm: 0, foot: false }, holdDefaults, S);

/** The middle of its weight. */
function middleOf({ positions: p, indices: t }: Shape): Vec3 {
  let v = 0;
  const m: Vec3 = [0, 0, 0], o = [p[0]!, p[1]!, p[2]!] as const;
  for (let q = 0; q < t.length; q += 3) {
    const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => p[3 * t[q + i]! + k]! - o[k]!)) as [Vec3, Vec3, Vec3], w = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    v += w;
    for (let k = 0; k < 3; k++) m[k]! += (w * (a[k]! + b[k]! + c[k]!)) / 4;
  }
  return m.map((x, k) => (v ? x / v : 0) + o[k]!) as Vec3;
}
/** About how easily it tips that way: its height against the narrowest width between its weight and the edge of what it stands on. Only the points are looked at, so that all ways can be. */
function tipsAt(p: Float32Array, middle: Vec3, down: Vec3): number {
  const side = Math.abs(down[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = unit([down[1] * side[2]! - down[2] * side[1]!, down[2] * side[0]! - down[0] * side[2]!, down[0] * side[1]! - down[1] * side[0]!]), v: Vec3 = [down[1] * u[2] - down[2] * u[1], down[2] * u[0] - down[0] * u[2], down[0] * u[1] - down[1] * u[0]];
  const deep = (i: number): number => p[i]! * down[0] + p[i + 1]! * down[1] + p[i + 2]! * down[2], reach = new Float64Array(TURNS).fill(-Infinity);
  let low = -Infinity, high = Infinity;
  for (let i = 0; i < p.length; i += 3) { const d = deep(i); low = Math.max(low, d); high = Math.min(high, d); }
  for (let i = 0; i < p.length; i += 3) {
    if (low - deep(i) > S.tipAtMm) continue;
    const x = [p[i]! - middle[0], p[i + 1]! - middle[1], p[i + 2]! - middle[2]] as const, a = x[0] * u[0] + x[1] * u[1] + x[2] * u[2], b = x[0] * v[0] + x[1] * v[1] + x[2] * v[2];
    for (let k = 0; k < TURNS; k++) reach[k] = Math.max(reach[k]!, a * COS[k]! + b * SIN[k]!);
  }
  return (low - high) / (2 * Math.max(0.05, Math.min(...reach)));
}
const TURNS = 24, COS = Array.from({ length: TURNS }, (_, k) => Math.cos((2 * Math.PI * k) / TURNS)), SIN = Array.from({ length: TURNS }, (_, k) => Math.sin((2 * Math.PI * k) / TURNS));
const unit = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Null: it stands no better on any. */
export function saferWay({ positions, indices }: Shape): Vec3 | null {
  const now = gradeOf(riskAs({ positions, indices }));
  if (!now) return null;
  const middle = middleOf({ positions, indices }), all = waysAround({ positions, indices }, { ...splitterDefaults.wayUp, ...splitterDefaults.layWay }).all.map((w) => ({ ...w, tips: tipsAt(positions, middle, [...w.down] as Vec3) })), stands = (w: { tips: number }): number => (w.tips < holdDefaults.lever.brimFrom ? 0 : w.tips < holdDefaults.lever.footFrom ? 1 : 2);
  let best: Vec3 | null = null, least: number = now;
  for (const w of [...all].sort((a, b) => stands(a) - stands(b) || a.supportMm3 - b.supportMm3 || a.costMm3 - b.costMm3).slice(0, S.turnTries)) {
    const down = [...w.down] as Vec3, grade = gradeOf(riskAs({ positions: laid(positions, layDown(positions, down)), indices }));
    if (grade < least) { best = down; least = grade; }
    if (!least) break;
  }
  return best;
}
