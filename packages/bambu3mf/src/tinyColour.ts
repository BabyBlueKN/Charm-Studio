/**
 * Colours that make many tiny loops, one or more in nearly every layer: thin stripes and spots painted on a wall (W-65). In a real print such stripes, 2 mm wide, came out with
 * holes and blobs, although every change of filament went through a purge piece first: each loop starts and stops within a few millimetres.
 */

export interface TinyRules { /** A colour's stretch along the wall of a layer shorter than this is tiny. */ runMm: number; /** Over so much height or more. */ leastMm: number; /** At least this share of the colour's stretches. */ share: number; stepMm: number }
/** `filament`: counted from 1, as in the part. `heightMm`: over how much height it has tiny stretches. */
export interface TinyColour { filament: number; heightMm: number }

/** The colours of a part, but for the one with most of its skin, that are mostly tiny loops. */
export function tinyColours({ positions: p, indices: t, filament, paint }: { positions: ArrayLike<number>; indices: ArrayLike<number>; filament: number; paint?: ArrayLike<number> | null | undefined }, r: TinyRules): TinyColour[] {
  if (!paint) return [];
  const area = new Map<number, number>(), layers = new Map<number, Map<number, [string, string, number][]>>();
  const colour = (q: number): number => paint[q] || filament, corner = (i: number): [number, number, number] => [p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!];
  for (let q = 0; q < t.length / 3; q++) {
    const [a, b, c] = [corner(t[3 * q]!), corner(t[3 * q + 1]!), corner(t[3 * q + 2]!)], u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!);
    area.set(colour(q), (area.get(colour(q)) ?? 0) + Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2);
  }
  if (area.size < 2) return [];
  const main = [...area].sort((a, b) => b[1] - a[1])[0]![0];
  // Where a plane cuts an edge: the same from both of its sides.
  const cut = (a: number[], b: number[], z: number): number[] => { const [l, h] = a[2]! < b[2]! ? [a, b] : [b, a], f = (z - l[2]!) / (h[2]! - l[2]!); return [l[0]! + f * (h[0]! - l[0]!), l[1]! + f * (h[1]! - l[1]!)]; };
  const name = (v: number[]): string => `${Math.round(v[0]! * 1e3)} ${Math.round(v[1]! * 1e3)}`;
  for (let q = 0; q < t.length / 3; q++) {
    const own = colour(q);
    if (own === main) continue;
    const at = [corner(t[3 * q]!), corner(t[3 * q + 1]!), corner(t[3 * q + 2]!)], low = Math.min(...at.map((v) => v[2])), high = Math.max(...at.map((v) => v[2]));
    for (let k = Math.ceil(low / r.stepMm - 0.5); (k + 0.5) * r.stepMm < high; k++) {
      const z = (k + 0.5) * r.stepMm, ends = at.flatMap((a, i) => { const b = at[(i + 1) % 3]!; return a[2] < z !== b[2] < z ? [cut(a, b, z)] : []; });
      if (ends.length !== 2) continue;
      const of = layers.get(own) ?? new Map<number, [string, string, number][]>(), list = of.get(k) ?? [];
      list.push([name(ends[0]!), name(ends[1]!), Math.hypot(ends[0]![0]! - ends[1]![0]!, ends[0]![1]! - ends[1]![1]!)]);
      of.set(k, list);
      layers.set(own, of);
    }
  }
  return [...layers].flatMap(([own, of]): TinyColour[] => {
    let tiny = 0, all = 0, height = 0;
    for (const list of of.values()) {
      const up = new Map<string, string>(), root = (v: string): string => { let x = v; while (up.has(x)) x = up.get(x)!; return x; };
      for (const [a, b] of list) { const [x, y] = [root(a), root(b)]; if (x !== y) up.set(x, y); }
      const long = new Map<string, number>();
      for (const [a, , l] of list) long.set(root(a), (long.get(root(a)) ?? 0) + l);
      const small = [...long.values()].filter((l) => l < r.runMm).length;
      tiny += small; all += long.size; height += small ? r.stepMm : 0;
    }
    return height >= r.leastMm && tiny >= r.share * all ? [{ filament: own, heightMm: height }] : [];
  }).sort((a, b) => a.filament - b.filament);
}
