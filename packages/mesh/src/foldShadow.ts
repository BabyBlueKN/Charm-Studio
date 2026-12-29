/**
 * Shadow that a picture has painted into the folds of one colour (CX-85; owner, 2026-12-29: "make sure color cleanup on ai generated models is accurate").
 * A model made by AI has its light painted on: along the bottom of a fold in a yellow dress runs a brown line. By its colour alone it is the brown of the
 * hair, so the clean-up made a stripe of it, even and wider than it was, and it would have been printed in brown.
 *
 * Such a line has the hue of what lies round it and is only darker, has the same colour on both sides, is thin, and lies in the fold. The lace of a shoe or the
 * trim of a dress has another hue or stands out; a line in the face, as a smile, is meant and is never touched.
 */
import type { Local } from './cut';
import { groupsOf } from './colourLines';
import { labOf } from './regions';
import { triangleArea } from './topology';

export interface ShadowSizes {
  /** No wider than this, mm: its area over half of its outline. */
  mostMm: number;
  /** At least this share of its outline is against the one colour that it takes. */
  ring: number;
  /** Its hue is no further off than this, degrees, and it is darker by at least so much (CIE Lab, 0 to 100). */
  hueDeg: number;
  darker: number;
  /** The colour round it is at least this strong (CIE Lab a and b): on skin and other pale colours a darker line is not told from one that is meant. */
  strong: number;
  /** And there is at least so much of it, mm2, in one patch: a mouth has its own shades. */
  aroundMm2: number;
  /** At least this share of it lies `deepMm` or more in a fold. */
  inFold: number;
  deepMm: number;
  /** Its soft edge goes with it: what is still darker by `edge`, up to so far from it, mm. */
  edge: number;
  edgeMm: number;
  /** Round an eye, mm, and what lies in the skin of the face, up to this large (mm2), nothing is taken for a shadow. */
  eyeMm: number;
  inMm2: number;
}
/** `to`: the colour round it. `wide`, `ring`, `fold`: as in the sizes. */
export interface Streak { triangles: number[]; to: number; mm2: number; wide: number; ring: number; fold: number }
/** Under this strength (CIE Lab) a darker colour has no hue that could be told: black and grey are no shade of another. */
const FAINT = 20;

/** Every thin patch with the hue of the one colour round most of it, and darker. `own`: the colour of each triangle, `deep`: how deep each point lies in a fold, mm. */
export function streaksIn({ positions: p, indices: x }: Local, paint: Uint8Array, near: Int32Array, own: Uint8Array, deep: Float32Array, colours: readonly (readonly [number, number, number])[], none: number, z: Pick<ShadowSizes, 'mostMm' | 'hueDeg' | 'darker' | 'deepMm' | 'strong' | 'aroundMm2'>): Streak[] {
  const lab = labOf(Uint8Array.from(colours.flat())), its = labOf(own), out: Streak[] = [], around = new Float64Array(paint.length);
  for (const list of groupsOf(paint, near, (c) => c !== none)) { const mm2 = list.reduce((s, t) => s + triangleArea(p, x, t), 0); for (const t of list) around[t] = mm2; }
  colours.forEach((_, to) => {
    const c = lab.subarray(3 * to, 3 * to + 3);
    if (Math.hypot(c[1]!, c[2]!) < z.strong) return;
    const mask = Uint8Array.from(paint, (is, t) => (is !== none && c[0]! - its[3 * t]! >= z.darker && turnOf(its, 3 * t, c) <= z.hueDeg ? 1 : 0));
    for (const list of groupsOf(mask, near, (v) => v === 1)) {
      let mm2 = 0, long = 0, by = 0, low = 0, large = 0;
      for (const t of list) {
        const a = triangleArea(p, x, t);
        mm2 += a;
        for (let k = 0; k < 3; k++) {
          if (deep[x[3 * t + k]!]! >= z.deepMm) low += a / 3;
          const o = near[3 * t + k]!;
          if (o >= 0 && mask[o]) continue;
          const u = 3 * x[3 * t + k]!, v = 3 * x[3 * t + ((k + 1) % 3)]!, l = Math.hypot(p[u]! - p[v]!, p[u + 1]! - p[v + 1]!, p[u + 2]! - p[v + 2]!);
          long += l;
          // The soft edge can count as the darker filament already.
          if (o >= 0 && (paint[o] === to || (paint[o] !== none && turnOf(its, 3 * o, c) <= z.hueDeg))) { by += l; large = Math.max(large, around[o]!); }
        }
      }
      const wide = (2 * mm2) / (long || 1);
      if (wide <= z.mostMm && large >= z.aroundMm2) out.push({ triangles: list, to, mm2, wide, ring: by / (long || 1), fold: low / (mm2 || 1) });
    }
  });
  return out;
}
/** How far a colour is turned from the hue of another, degrees; 180 for one too faint to have a hue. */
function turnOf(lab: ArrayLike<number>, i: number, c: ArrayLike<number>): number {
  const a = lab[i + 1]!, b = lab[i + 2]!;
  if (Math.hypot(a, b) < FAINT) return 180;
  const turn = Math.abs(Math.atan2(b, a) - Math.atan2(c[2]!, c[1]!));
  return (Math.min(turn, 2 * Math.PI - turn) * 180) / Math.PI;
}

/** Whether it is a shadow that lies in a fold. */
export const isShadow = (s: Streak, z: ShadowSizes): boolean => s.wide <= z.mostMm && s.ring >= z.ring && s.fold >= z.inFold;

/** Gives such shadows the colour round them in `paint`, with their soft edge: what is still darker beside them, by less. 1 for each triangle of them. */
export function withoutShadows({ positions: p, indices: x }: Local, found: readonly Streak[], paint: Uint8Array, near: Int32Array, own: Uint8Array, colours: readonly (readonly [number, number, number])[], z: ShadowSizes, none: number): Uint8Array {
  const lab = labOf(Uint8Array.from(colours.flat())), its = labOf(own), out = new Uint8Array(paint.length), off = new Float32Array(paint.length).fill(Infinity), list: number[] = [], middle = (t: number, k: number): number => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3;
  for (const s of found) for (const t of s.triangles) { out[t] = 1; paint[t] = s.to; off[t] = 0; list.push(t); }
  for (const t of list) for (let k = 0; k < 3; k++) {
    const o = near[3 * t + k]!, to = paint[t]!, c = lab.subarray(3 * to, 3 * to + 3);
    if (o < 0 || paint[o] === none || c[0]! - its[3 * o]! < z.edge || (paint[o] !== to && (c[0]! - its[3 * o]! >= z.darker || turnOf(its, 3 * o, c) > z.hueDeg))) continue;
    const d = off[t]! + Math.hypot(middle(t, 0) - middle(o, 0), middle(t, 1) - middle(o, 1), middle(t, 2) - middle(o, 2));
    if (d <= z.edgeMm && d < off[o]!) { off[o] = d; out[o] = 1; paint[o] = to; list.push(o); }
  }
  return out;
}
