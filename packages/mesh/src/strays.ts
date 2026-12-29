/**
 * Patches of colour that look out of place (CX-66): yellow on brown hair, black on a red apple. Only offered: the user ticks what goes, and
 * each is then healed as by a click (heal.ts).
 *
 * A figure has many small patches that belong there: eyes, brows, cheeks, earrings, buttons, shading painted into folds. A patch is named when
 *  - it is an island in one large area of a colour, and most of it has a clearly other hue: shading has the hue of what it lies on;
 *  - its colour covers much of the model elsewhere: it was spilled from there. The colours of eyes and cheeks are nowhere else;
 *  - it lies flat: a ball or an open mouth has more skin than a flat patch with the same edge;
 *  - the skin runs on as it is, over its edge and in it: a jewel, a mouth or a set-in panel begins at a crease or is shaped itself;
 *  - it is compact, not a line, and has no twin at the same height, as brows and buttons do;
 *  - there are not several like it: eight red drops on blue sleeves are a pattern.
 * The limits were chosen on six figures and have not been tried on others, and on one of the six the back of a jewel is named. So it can be mistaken,
 * and nothing is ticked beforehand.
 */
import type { Local } from './cut';
import type { HealPaint } from './heal';
import { neighboursOf } from './regions';
import { triangleArea } from './topology';
import { likeOf, type Vec3 } from './types';

export interface StraySizes {
  /** From so large an area on something can lie in it, and a patch is between these, mm2. */
  areaMm2: number;
  leastMm2: number;
  mostMm2: number;
  /** So much of its colour there has to be elsewhere, mm2, and so much of the patch has it, as a share. */
  elsewhereMm2: number;
  mainShare: number;
  /** Other hue: so far apart in the shares of red, green and blue. */
  hue: number;
  /** How compact: its area beside that of a circle with the same edge. Below the first a line, above the second no flat patch. */
  compact: readonly [number, number];
  /** At most so much bend, in degrees from one triangle to the next: the mean of that along its edge and that within it. */
  bendDeg: number;
  /** Twins: within so many mm of the same height, and at most so many times as large. */
  twinMm: number;
  twinTimes: number;
  /** A pattern: so many others of its colour on the same colour, at most `patternTimes` as large. */
  pattern: number;
  patternTimes: number;
}
/** `at`: a point on it, for a click. `way`: where it faces. `rgb`: its colour. */
export interface Stray { at: Vec3; way: Vec3; rgb: Vec3; mm2: number; triangles: number[] }

const model = (s: number): number => Math.max(s, likeOf(s));

function normal(p: ArrayLike<number>, x: ArrayLike<number>, t: number): Vec3 {
  const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
  const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n) || 1;
  return [n[0] / l, n[1] / l, n[2] / l];
}

export function strayPatches(mesh: Local, paint: HealPaint, sizes: StraySizes): Stray[] {
  const { positions: p, indices: x, source } = mesh, n = source.length, near = neighboursOf(x, p.length / 3), area = new Float64Array(n), kind = new Uint8Array(n).fill(255), all = new Map<number, { mm2: number; rgb: Vec3 }>();
  for (let t = 0; t < n; t++) {
    const s = model(source[t]!);
    area[t] = triangleArea(p, x, t);
    if (s < 0) continue;
    const c: Vec3 = [paint.rgb[3 * s]!, paint.rgb[3 * s + 1]!, paint.rgb[3 * s + 2]!], k = (kind[t] = paint.kind(...c)), of = all.get(k) ?? { mm2: 0, rgb: [0, 0, 0] };
    of.mm2 += area[t]!;
    c.forEach((v, i) => { of.rgb[i]! += v * area[t]!; });
    all.set(k, of);
  }
  // The colour of each kind in the middle of all that has it, and its hue.
  const hue = new Map([...all].map(([k, { rgb }]) => { const sum = rgb[0] + rgb[1] + rgb[2] || 1; return [k, rgb.map((v) => v / sum) as Vec3]; }));
  const other = (a: number, b: number): boolean => { const u = hue.get(a)!, v = hue.get(b)!; return Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) > sizes.hue; };
  const group = new Int32Array(n).fill(-1), hosts: { id: number; kind: number; list: number[] }[] = [];
  for (let start = 0, id = 0; start < n; start++) if (group[start]! < 0) {
    const list = [start];
    let sum = 0;
    group[start] = id;
    for (const t of list) { sum += area[t]!; for (let k = 0; k < 3; k++) { const o = near[3 * t + k]!; if (o >= 0 && group[o]! < 0 && kind[o] === kind[start]) { group[o] = id; list.push(o); } } }
    if (sum >= sizes.areaMm2 && kind[start] !== 255) hosts.push({ id, kind: kind[start]!, list });
    id++;
  }
  const long = (t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };
  const turn = (t: number, o: number): number => { const u = normal(p, x, t), v = normal(p, x, o); return (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]))) * 180) / Math.PI; };
  const found: (Stray & { host: number; kind: number; edge: number; bend: number; spilled: boolean; compact: number })[] = [], seen = new Int32Array(n).fill(-1), walk = new Int32Array(n).fill(-1);
  let walks = 0;
  for (const host of hosts) for (const t0 of host.list) for (let k0 = 0; k0 < 3; k0++) {
    const start = near[3 * t0 + k0]!;
    if (start < 0 || group[start] === host.id || seen[start] === host.id) continue;
    // All that lies there within the one area; not what goes on, or meets something seen before that does.
    const list = [start], by = new Map<number, number>();
    let sum = 0, edge = 0, bend = 0, inner = 0, turns = 0, ends = true;
    const own = walks++;
    seen[start] = host.id;
    walk[start] = own;
    for (const t of list) {
      sum += area[t]!;
      by.set(kind[t]!, (by.get(kind[t]!) ?? 0) + area[t]!);
      if (sum > sizes.mostMm2) { ends = false; break; }
      for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0) ends = false;
        else if (group[o] === host.id) { edge += long(t, k); bend += long(t, k) * turn(t, o); }
        else if (seen[o] !== host.id) { seen[o] = host.id; walk[o] = own; list.push(o); }
        else if (walk[o] !== own) ends = false; // The rest of something too large, left where the search in it stopped.
      }
    }
    if (!ends || sum < sizes.leastMm2) continue;
    // Its main colour: one that is spilled, before the shades of its smudge.
    const spilled = ([k, mm2]: [number, number]): boolean => all.get(k)!.mm2 - mm2 >= sizes.elsewhereMm2 && mm2 >= sizes.mainShare * sum;
    const main = [...by].filter(([k]) => k !== 255 && other(k, host.kind)).sort((a, b) => Number(spilled(b)) - Number(spilled(a)) || b[1] - a[1] || a[0] - b[0])[0];
    if (!main) continue;
    for (const t of list) for (let k = 0; k < 3; k++) if (near[3 * t + k]! >= 0 && walk[near[3 * t + k]!] === own) { inner += long(t, k); turns += long(t, k) * turn(t, near[3 * t + k]!); }
    // A twin may have another shade, so all islands of another hue are kept until twins were looked for.
    const its = list.filter((t) => kind[t] === main[0]), centre = [0, 1, 2].map((k) => its.reduce((s, t) => s + (area[t]! * (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!)) / 3, 0) / main[1]) as Vec3;
    const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
    const way: Vec3 = [0, 0, 0], rgb: Vec3 = [0, 0, 0];
    for (const t of its) { const u = normal(p, x, t), s = model(source[t]!); for (let k = 0; k < 3; k++) { way[k]! += area[t]! * u[k]!; rgb[k]! += (area[t]! * paint.rgb[3 * s + k]!) / main[1]; } }
    let at = centre, off = Infinity;
    for (const t of its) { const q = middle(t), d = Math.hypot(q[0] - centre[0], q[1] - centre[1], q[2] - centre[2]); if (d < off) { off = d; at = q; } }
    found.push({ at, way, rgb, mm2: sum, triangles: list, host: host.id, kind: main[0], edge, bend: (bend / edge + turns / (inner || 1)) / 2, spilled: spilled(main), compact: (4 * Math.PI * sum) / (edge * edge) });
  }
  const like = (a: number, b: number): boolean => Math.max(a, b) <= sizes.twinTimes * Math.min(a, b);
  const twins = (a: typeof found[number], b: typeof found[number]): boolean => a !== b && a.host === b.host && a.kind === b.kind && like(a.mm2, b.mm2) && like(a.edge, b.edge) && like(a.compact, b.compact) && Math.abs(a.at[2] - b.at[2]) <= sizes.twinMm;
  const times = (a: number, b: number): number => Math.max(a, b) / Math.min(a, b), lies = new Map(hosts.map((h) => [h.id, h.kind]));
  const pattern = (f: typeof found[number]): boolean => found.filter((o) => o !== f && o.kind === f.kind && lies.get(o.host) === lies.get(f.host) && times(o.mm2, f.mm2) <= sizes.patternTimes && times(o.compact, f.compact) <= sizes.patternTimes).length >= sizes.pattern;
  return found.filter((f) => f.spilled && !pattern(f) && f.bend <= sizes.bendDeg && f.compact >= sizes.compact[0] && f.compact <= sizes.compact[1] && !found.some((o) => twins(f, o)))
    .sort((a, b) => b.mm2 - a.mm2).map(({ at, way, rgb, mm2, triangles }) => ({ at, way, rgb, mm2, triangles }));
}
