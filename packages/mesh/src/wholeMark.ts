/**
 * Something small painted and modelled on skin of one even colour, an eye with its lashes, taken whole (cleanup 16; owner, 2026-12-25: "i can
 * still see some eye lashes remaining on the face"). The edge of a choice follows areas of colour, evened: the blurred rim of the eye and the
 * tips of its lashes are left out of it, and stay on the face when it is cut.
 *
 * `wholeMark`, before the cut: what is as far from the colour of the skin around it as the thing itself, and hangs on it or lies next to it,
 * goes with it, and a margin of the skin round all that, so that a line laid along the edge cuts none of it off.
 * `marginColoured`, after the cut: that margin takes the colour of the thing beside it. A lash comes out that much wider, not with a pale rim.
 * And a speck of its colour that stays on the face takes the colour of the skin.
 */
import type { Local } from './cut';
import { labOf, neighboursOf } from './regions';
import { triangleArea } from './topology';
import { likeOf, type Vec3 } from './types';

export interface WholeMarkSizes {
  /** The skin round the thing is looked at from the first to the second of these from it, mm. */
  roundMm: readonly [number, number];
  /** It is one even colour when this share of it lies within `evenLab` (Lab) of its middle; else nothing is told apart. */
  evenShare: number;
  evenLab: number;
  /** A triangle belongs to the thing from this share of the way from the colour of the skin to that of the thing on. */
  share: number;
  /** ...where no more than this of skin lies between it and the thing, mm, and it is no further from what was chosen than `farMm`. */
  gapMm: number;
  farMm: number;
  /** So much skin round all of it goes along, mm; of triangles no longer than `mostMm`. */
  marginMm: number;
  mostMm: number;
  /** Skin's light on it, which is shown in its own colour: up to `pureShare` of the way to that, and no further than `besideLab` (Lab) beside that way. */
  pureShare: number;
  besideLab: number;
  /** What is this far from the colour of the skin, as a share, is a speck, when it and what lies `gapMm` from it is no longer than `speckMm`: a fold over an eye is longer. */
  speckShare: number;
  speckMm: number;
  /** Where at least this share of what lies round it has its own colour, it was divided inside that colour, as a top in a front and a back: it stays as it was chosen; so it does with that share of its edge on a face that was cut before, where its other half came off. Not looked at without it. */
  dividedShare?: number;
}
export interface WholeMark {
  /** What is chosen, with what belongs to it and the margin. */
  on: Uint8Array;
  /** 1 for a triangle of the margin, and for one that was chosen but shows the colour of the skin at the edge. */
  margin: Uint8Array;
  /** 1 for a speck of its colour that stays on the skin near it: it takes the colour of the skin. */
  stray: Uint8Array;
}

/** What is told apart at the edge of a thing: its dark and its light, when they differ from the skin by at least this (Lab). */
const LEAST_LAB = 12;
/** The colours of a thing are read this near to its edge, mm. */
const EDGE_MM = 1;

export function wholeMark(mesh: Local, on: Uint8Array, rgb: (t: number) => Vec3 | null, sizes: WholeMarkSizes): WholeMark | null {
  const { positions: p, indices: x } = mesh, n = x.length / 3, near = neighboursOf(x, p.length / 3);
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mids = new Map<number, Vec3>(), mid = (t: number): Vec3 => { let m = mids.get(t); if (!m) mids.set(t, (m = middle(t))); return m; };
  const labs = new Map<number, Vec3 | null>(), lab = (t: number): Vec3 | null => {
    let v = labs.get(t);
    if (v === undefined) {
      const c = rgb(t);
      labs.set(t, (v = c && ([...labOf(Uint8Array.from(c))] as unknown as Vec3)));
    }
    return v;
  };
  /** How far over the skin from `start`, up to `most`. `to`: how far it is after a step of `d` onto a triangle, or Infinity for not there. */
  const spread = (start: readonly number[], most: number, to: (o: number, was: number, d: number) => number): Map<number, number> => {
    const far = new Map<number, number>(start.map((t) => [t, 0]));
    for (let todo = [...start]; todo.length; ) {
      const next: number[] = [];
      for (const t of todo) for (let k = 0; k < 3; k++) {
        const o = near[3 * t + k]!;
        if (o < 0 || mesh.source[o] === -1) continue;
        const d = to(o, far.get(t)!, apart(mid(t), mid(o)));
        if (d <= most && d < (far.get(o) ?? Infinity) - 1e-6) { far.set(o, d); next.push(o); }
      }
      todo = next;
    }
    return far;
  };
  const rims: number[] = [];
  for (let t = 0; t < n; t++) if (on[t] && [0, 1, 2].some((k) => near[3 * t + k]! >= 0 && !on[near[3 * t + k]!])) rims.push(t);
  if (!rims.length) return null;
  // The skin around it.
  const out = spread(rims, Math.max(sizes.roundMm[1], sizes.farMm), (o, was, d) => (on[o] ? Infinity : was + d)), ring = [...out].filter(([t, d]) => !on[t] && d >= sizes.roundMm[0] && d <= sizes.roundMm[1] && lab(t)).map(([t]) => t);
  if (!ring.length) return null;
  const halfway = (ts: readonly number[]): Vec3 => [0, 1, 2].map((k) => {
    const list = ts.map((t) => [lab(t)![k]!, triangleArea(p, x, t)] as const).sort((a, b) => a[0] - b[0]), half = list.reduce((a, q) => a + q[1], 0) / 2;
    let sum = 0;
    return list.find((q) => (sum += q[1]) >= half)?.[0] ?? list.at(-1)![0];
  }) as Vec3;
  const skin = halfway(ring), areaOf = (ts: readonly number[]): number => ts.reduce((a, t) => a + triangleArea(p, x, t), 0);
  if (areaOf(ring.filter((t) => apart(lab(t)!, skin) <= sizes.evenLab)) < sizes.evenShare * areaOf(ring)) return null;
  if (sizes.dividedShare !== undefined) {
    const over = rims.flatMap((t) => [0, 1, 2].map((k) => near[3 * t + k]!).filter((o) => o >= 0 && !on[o]));
    if (over.filter((o) => mesh.source[o] === -1).length >= sizes.dividedShare * over.length) return null;
    // Its colour as far inside its edge as the ring lies outside it; paint runs a little over every line.
    const inside = [...spread(rims, sizes.roundMm[1], (o, was, d) => (on[o] ? was + d : Infinity))].filter(([t, d]) => d >= sizes.roundMm[0] && lab(t)).map(([t]) => t), main = inside.length ? halfway(inside) : null;
    if (main && areaOf(ring.filter((t) => apart(lab(t)!, main) <= LEAST_LAB)) >= sizes.dividedShare * areaOf(ring)) return null;
  }
  // Its own colours at its edge: what is darker than the skin, and what is lighter.
  const edge = [...spread(rims, EDGE_MM, (o, was, d) => (on[o] ? was + d : Infinity)).keys()].filter((t) => lab(t) && apart(lab(t)!, skin) > LEAST_LAB);
  const own = [edge.filter((t) => lab(t)![0] < skin[0]), edge.filter((t) => lab(t)![0] >= skin[0])].filter((ts) => ts.length).map(halfway).filter((c) => apart(c, skin) > LEAST_LAB);
  if (!own.length) return null;
  const its = (t: number, share = sizes.share): boolean => {
    const v = lab(t);
    return !!v && own.some((c) => c.reduce((s, q, k) => s + (q - skin[k]!) * (v[k]! - skin[k]!), 0) >= share * apart(c, skin) ** 2);
  };
  /** A colour between that of the skin and its own: the light of the skin on a lash. The colour of an iris lies beside the way between the two. */
  const mixed = (t: number): boolean => {
    const v = lab(t);
    return !!v && own.some((c) => {
      const f = c.reduce((s, q, k) => s + (q - skin[k]!) * (v[k]! - skin[k]!), 0) / apart(c, skin) ** 2;
      return f < sizes.pureShare && Math.hypot(...v.map((q, k) => q - skin[k]! - f * (c[k]! - skin[k]!))) < sizes.besideLab;
    });
  }, pale = (t: number): boolean => !!lab(t) && (!its(t) || mixed(t));
  // What belongs to it: from one to the next, over a little skin at most.
  const gaps = spread(rims, sizes.gapMm, (o, was, d) => (on[o] || (out.get(o) ?? Infinity) > sizes.farMm ? Infinity : its(o) ? 0 : was + d));
  const whole = on.slice(), margin = new Uint8Array(n);
  for (const [t] of gaps) if (!whole[t] && its(t)) whole[t] = 1;
  // What of it shows skin, or a colour on the way there, from the edge in is as good as margin: the far side of a lash has the skin's light on it.
  for (const t of spread(rims.filter(pale), EDGE_MM, (o, was, d) => (on[o] && pale(o) ? was + d : Infinity)).keys()) margin[t] = 1;
  const start = [...rims, ...[...gaps.keys()].filter((t) => whole[t])], long = (t: number): number => Math.max(...[0, 1, 2].map((k) => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); }));
  for (const [t] of spread(start, sizes.marginMm, (o, was, d) => (whole[o] || long(o) > sizes.mostMm ? Infinity : was + d))) if (!whole[t]) { whole[t] = 1; margin[t] = 1; }
  // Specks that stay on the skin.
  const stray = new Uint8Array(n), left = [...out.keys()].filter((t) => !whole[t] && its(t, sizes.speckShare)), of = new Set(left), done = new Set<number>();
  for (const t of left) {
    if (done.has(t)) continue;
    const near = [...spread([t], sizes.gapMm, (o, was, d) => (whole[o] ? Infinity : of.has(o) ? 0 : was + d)).keys()].filter((o) => of.has(o)), all = near.flatMap((o) => [0, 1, 2].map((k): Vec3 => { const i = 3 * x[3 * o + k]!; return [p[i]!, p[i + 1]!, p[i + 2]!]; }));
    const long = Math.hypot(...[0, 1, 2].map((k) => all.reduce((m, q) => Math.max(m, q[k]!), -Infinity) - all.reduce((m, q) => Math.min(m, q[k]!), Infinity)));
    for (const o of near) { done.add(o); if (long <= sizes.speckMm) stray[o] = 1; }
  }
  return { on: whole, margin, stray };
}

/**
 * The sources of a part with the margin shown as what lies beside it: each triangle whose source `isMargin` like the nearest one of the part that
 * is not (`likeOf`), no further off than `mostMm`.
 */
export function marginColoured({ positions: p, indices: x, source }: Local, isMargin: (source: number) => boolean, mostMm: number): Int32Array {
  const near = neighboursOf(x, p.length / 3), out = source.slice(), from = new Map<number, number>(), far = new Map<number, number>();
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => (p[3 * x[3 * t]! + k]! + p[3 * x[3 * t + 1]! + k]! + p[3 * x[3 * t + 2]! + k]!) / 3) as Vec3;
  const model = (t: number): number => Math.max(source[t]!, likeOf(source[t]!)), todo: number[] = [];
  source.forEach((s, t) => { if (s !== -1 && !isMargin(model(t)) && [0, 1, 2].some((k) => { const o = near[3 * t + k]!; return o >= 0 && source[o] !== -1 && isMargin(model(o)); })) { from.set(t, model(t)); far.set(t, 0); todo.push(t); } });
  for (let list = todo; list.length; ) {
    const next: number[] = [];
    for (const t of list) for (let k = 0; k < 3; k++) {
      const o = near[3 * t + k]!;
      if (o < 0 || source[o] === -1 || !isMargin(model(o))) continue;
      const a = middle(t), b = middle(o), d = far.get(t)! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (d <= mostMm && d < (far.get(o) ?? Infinity) - 1e-6) { far.set(o, d); from.set(o, from.get(t)!); next.push(o); }
    }
    list = next;
  }
  for (const [t, s] of from) if (isMargin(model(t))) out[t] = -2 - s;
  return out;
}
