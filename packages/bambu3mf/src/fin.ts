/**
 * A thin fin on the plate beside a part, tied to it by small level tines: a hold for a part that is tall on little, in place of a brim. The owner's idea after a video
 * (Slant 3D, "You Don't Use Fins Enough"), with three things taken from it:
 * - the tines lie LEVEL with the plate, also where the face leans, so each is a line across the gap and no pile of dots (Bambu Studio draws it as a loop: out on one side
 *   and back on the other);
 * - they are joined to the part (`intoMm` above 0), so one fin on one side pulls and pushes; with 0 they end at the face and only touch;
 * - the fin is thin and only its base is wide: a small flat ellipse on the plate that keeps clear of the part.
 * The fin stands in an upright plane through `at` along `out`. Its edge toward the part follows the part at `gapMm`, and never comes back toward it higher up, so it needs
 * no support itself. Layer by layer a tine ends where that layer of the part is, which is how it is sliced.
 * How large things are: `finDefaults`. FIRST VALUES, NOTHING HERE HAS BEEN PRINTED.
 */
import { Solid } from './fan';
import type { Mesh } from './writer';

export interface TineRules {
  wideMm: number; highMm: number;
  /** The top of the lowest one above the plate, and from one to the next. */
  firstMm: number; everyMm: number;
  /** How far it goes into the part. 0: it ends at the face. */
  intoMm: number;
  /** How far it goes into the fin. */
  rootMm: number;
  /** The longest it may be between fin and part; a longer one is left out. */
  spanMm: number;
}
export interface FinRules {
  thickMm: number;
  /** Level room between the fin and the part. */
  gapMm: number;
  /** The tines reach so much of the part's height; the fin ends `overMm` above the highest. */
  upTo: number; overMm: number;
  /** How long the fin is at its top, and how much longer at the plate for each mm of its height. */
  topMm: number; spread: number;
  stepMm: number;
  tine: TineRules;
  /** Its foot: an ellipse `overMm` longer than the fin at each end and `wideMm` across, `highMm` thick, no nearer to the part than `clearMm`. */
  base: { overMm: number; wideMm: number; highMm: number; clearMm: number; sides: number };
}
/** Where a fin stands: its tines meet the part at this spot seen from above, and `out` is the level way from the part to the fin. */
export interface FinAt { x: number; y: number; out: readonly [number, number] }
export interface FinTine { /** Where it meets the part, at its top. */ at: [number, number, number]; /** Where it leaves the fin. */ from: [number, number]; /** Between fin and part, the longest of its layers. */ spanMm: number; layers: number }
export interface Fin { mesh: Mesh; mm3: number; footMm2: number; highMm: number; /** At the plate, from its edge near the part to its far end. */ longMm: number; tines: FinTine[]; /** What the tines meet the part with. */ touchMm2: number }

/** The tops of the layers up to `high`. */
function layerTops(firstMm: number, layerMm: number, high: number): number[] {
  const tops: number[] = [];
  for (let z = firstMm; z < high + layerMm - 1e-6; z += layerMm) tops.push(z);
  return tops;
}

/**
 * How far out the part reaches in each layer, within the strip of the fin: along `out` from `at`, or -Infinity where the layer has nothing of it there.
 * Asked half way up each layer, as the slicer does.
 */
function reach(part: Mesh, at: FinAt, ox: number, oy: number, half: number, tops: readonly number[], firstMm: number, layerMm: number, low: number): Float64Array {
  const r = new Float64Array(tops.length).fill(-Infinity), p = part.positions, t = part.indices;
  const mid = (k: number): number => (k ? tops[k]! - layerMm / 2 : firstMm / 2), u = new Float64Array(3), s = new Float64Array(3), z = new Float64Array(3);
  for (let q = 0; q < t.length; q += 3) {
    for (let k = 0; k < 3; k++) { const i = 3 * t[q + k]!, dx = p[i]! - at.x, dy = p[i + 1]! - at.y; u[k] = dx * ox + dy * oy; s[k] = dy * ox - dx * oy; z[k] = p[i + 2]! - low; }
    if (Math.min(s[0]!, s[1]!, s[2]!) > half || Math.max(s[0]!, s[1]!, s[2]!) < -half) continue;
    const zl = Math.min(z[0]!, z[1]!, z[2]!), zh = Math.max(z[0]!, z[1]!, z[2]!);
    // The first layer whose middle is not below the triangle.
    let k = zl <= firstMm / 2 ? 0 : Math.max(1, Math.ceil((zl - firstMm - layerMm / 2) / layerMm - 1e-9) + 1);
    for (; k < tops.length && mid(k) <= zh; k++) {
      const h = mid(k), cut: [number, number][] = [];
      for (let e = 0; e < 3; e++) { const a = e, b = (e + 1) % 3; if (z[a]! < h === z[b]! < h) continue; const w = (h - z[a]!) / (z[b]! - z[a]!); cut.push([u[a]! + w * (u[b]! - u[a]!), s[a]! + w * (s[b]! - s[a]!)]); }
      if (cut.length < 2) continue;
      const [a, b] = [cut[0]!, cut[1]!];
      // The piece of that line inside the strip.
      let from = 0, to = 1;
      const ds = b[1] - a[1];
      if (Math.abs(ds) < 1e-12) { if (Math.abs(a[1]) > half) continue; } else { const w0 = (-half - a[1]) / ds, w1 = (half - a[1]) / ds; from = Math.max(0, Math.min(w0, w1)); to = Math.min(1, Math.max(w0, w1)); if (from > to) continue; }
      r[k] = Math.max(r[k]!, a[0] + from * (b[0] - a[0]), a[0] + to * (b[0] - a[0]));
    }
  }
  return r;
}

/**
 * The fin for a part as it is printed, or null where no tine finds the part. `layers`: the first layer and the others, mm, as the part is sliced.
 * `tine`: other tines than `r.tine`, where only they differ.
 */
export function finFor(part: Mesh, at: FinAt, layers: { firstMm: number; layerMm: number }, r: FinRules, tine: TineRules = r.tine): Fin | null {
  const p = part.positions, long = Math.hypot(at.out[0], at.out[1]);
  if (!long || !p.length) return null;
  let low = Infinity, top = -Infinity;
  for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); top = Math.max(top, p[i]!); }
  const ox = at.out[0] / long, oy = at.out[1] / long, { firstMm, layerMm } = layers, tall = top - low, tops = layerTops(firstMm, layerMm, tall);
  const far = reach(part, at, ox, oy, Math.max(r.thickMm, tine.wideMm) / 2 + r.stepMm / 4, tops, firstMm, layerMm, low), met = reach(part, at, ox, oy, tine.wideMm / 2, tops, firstMm, layerMm, low);
  const start = far.find((v) => Number.isFinite(v));
  if (start === undefined) return null;
  // The edge toward the part: its room in every layer, and never back toward the part higher up.
  const edge = new Float64Array(tops.length);
  for (let k = 0, e = start + r.gapMm; k < tops.length; k++) { if (Number.isFinite(far[k]!)) e = Math.max(e, far[k]! + r.gapMm); edge[k] = e; }
  // The tines, each some whole layers that end at a layer's top.
  const n = Math.max(1, Math.round(tine.highMm / layerMm)), layerAt = (z: number): number => Math.max(0, Math.round((z - firstMm) / layerMm)), made: { k: number; span: number }[] = [];
  for (let z = tine.firstMm; z <= r.upTo * tall + 1e-6; z += tine.everyMm) {
    const k = layerAt(z);
    if (k - n + 1 < 1 || k >= tops.length) continue;
    let span = 0, all = true;
    for (let j = k - n + 1; j <= k; j++) { if (!Number.isFinite(met[j]!)) all = false; else span = Math.max(span, edge[j]! - met[j]!); }
    if (all && span <= tine.spanMm + 1e-6 && !made.some((m) => m.k === k)) made.push({ k, span });
  }
  if (!made.length) return null;
  const last = Math.min(tops.length - 1, layerAt(tops[made[made.length - 1]!.k]! + r.overMm)), high = tops[last]!, u0 = edge[0]!, u1 = edge[last]! + r.topMm, end = u1 + r.spread * high, c = r.stepMm;
  const solid = new Solid();
  // The fin: as high as its edge allows, and down to the plate at its far end. Each step takes the height of the one before, so that it is nowhere nearer than its room.
  const room = (u: number): number => { let k = -1; while (k + 1 <= last && edge[k + 1]! <= u + 1e-9) k++; return k < 0 ? 0 : tops[k]!; };
  const count = Math.max(2, Math.ceil((end - u0) / c) + 1), heights: number[] = [];
  for (let i = 0; i < count; i++) { const u = u0 + i * c, slope = u <= u1 ? high : (high * (end - u)) / (end - u1); heights.push(Math.max(firstMm, Math.min(room(i ? u - c : u), slope))); }
  solid.wall({ turned: false, at: 0, thick: r.thickMm, from: u0, low: heights.map(() => 0), high: heights }, c);
  // Its foot.
  const from = u0 + Math.max(0, r.base.clearMm - r.gapMm), to = u0 + (count - 1) * c, a = (to - from) / 2 + r.base.overMm, b = r.base.wideMm / 2, mid = (from + to) / 2;
  let ring: [number, number][] = Array.from({ length: r.base.sides }, (_, i) => { const w = (2 * Math.PI * i) / r.base.sides; return [mid + a * Math.cos(w), b * Math.sin(w)]; });
  // Nothing of it nearer to the part than where it starts.
  const cutAt = from, kept: [number, number][] = [];
  for (let i = 0; i < ring.length; i++) {
    const g = ring[i]!, h = ring[(i + 1) % ring.length]!, gin = g[0] >= cutAt, hin = h[0] >= cutAt;
    if (gin) kept.push(g);
    if (gin !== hin) { const w = (cutAt - g[0]) / (h[0] - g[0]); kept.push([cutAt, g[1] + w * (h[1] - g[1])]); }
  }
  ring = kept;
  const o = solid.positions.length / 3, m = ring.length;
  for (const zed of [0, r.base.highMm]) for (const [x, y] of ring) solid.positions.push(x, y, zed);
  let area = 0;
  for (let i = 1; i + 1 < m; i++) { solid.indices.push(o, o + i + 1, o + i, o + m, o + m + i, o + m + i + 1); area += Math.abs((ring[i]![0] - ring[0]![0]) * (ring[i + 1]![1] - ring[0]![1]) - (ring[i + 1]![0] - ring[0]![0]) * (ring[i]![1] - ring[0]![1])) / 2; }
  for (let i = 0; i < m; i++) { const j = (i + 1) % m; solid.indices.push(o + i, o + j, o + m + j, o + i, o + m + j, o + m + i); }
  solid.mm3 += area * r.base.highMm; solid.footMm2 += area;
  // The tines, layer by layer: from inside the fin to the part as that layer has it.
  const tines: FinTine[] = [];
  let touchMm2 = 0;
  for (const { k, span } of made) {
    for (let j = k - n + 1; j <= k; j++) { solid.box(met[j]! - tine.intoMm, -tine.wideMm / 2, tops[j]! - layerMm, edge[j]! + tine.rootMm, tine.wideMm / 2, tops[j]!); touchMm2 += tine.wideMm * layerMm; }
    tines.push({ at: [at.x + met[k]! * ox, at.y + met[k]! * oy, low + tops[k]!], from: [at.x + edge[k]! * ox, at.y + edge[k]! * oy], spanMm: span, layers: n });
  }
  const back = new Float64Array(solid.positions.length);
  for (let i = 0; i < back.length; i += 3) { const u = solid.positions[i]!, s = solid.positions[i + 1]!; back[i] = at.x + u * ox - s * oy; back[i + 1] = at.y + u * oy + s * ox; back[i + 2] = solid.positions[i + 2]! + low; }
  return { mesh: { positions: back, indices: Uint32Array.from(solid.indices) }, mm3: solid.mm3, footMm2: solid.footMm2, highMm: high, longMm: to - u0, tines, touchMm2 };
}
