/**
 * Parts of the plan made one, taken apart again, and one part of it divided (owner, 2026-12-28), as the model's worker makes them. Whatever is done
 * here, no other part of the plan gets or loses skin. Plain functions, so that they are tested without the worker.
 */
import { ownersOf, packChoice, triangleArea, widthOf, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { mixedOf } from './everyColour';
import { planAt, type HadPart, type MixedArea, type ShapeItem, type ShapePlan } from './shapeLevels';
import { maskOf, near } from './planShape';

type Mesh = TriMesh & { source: Int32Array };
export interface GroupSizes {
  /** Parts that touch along less than this, mm, are not one piece. */
  touchMm: number;
  /** Parts that lie between those are offered to go along, up to so many. */
  mostBetween: number;
  /** A side of a line, or a colour, with less skin than this, mm2, is no part. */
  leastMm2: number;
  /** A scrap of a colour smaller than this, mm2, goes with the part beside it, but an eye, an eyebrow or a mouth never does. */
  scrapMm2: number;
  /** A part by colour that is nowhere wider than this, mm, is told to be narrow before anything is cut. */
  narrowMm: number;
}
const masksFor = (mesh: Mesh, objects: readonly string[]): (Uint8Array | null)[] => objects.map((o) => (o ? maskOf(mesh, o) : null));
const same = (a: Uint8Array, b: Uint8Array): boolean => a.every((v, t) => !v === !b[t]);
/** Only what changed gets a new text, so that the rest is known to be as it was. */
const packed = (mesh: Mesh, on: Uint8Array | null, was: string): string => (!on?.includes(1) ? '' : was && same(on, maskOf(mesh, was)) ? was : packChoice(mesh, on));
const areaIn = (mesh: Mesh, has: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < mesh.source.length; t++) if (has(t)) a += triangleArea(mesh.positions, mesh.indices, t); return a; };
const sideMm = ({ positions: p, indices: x }: Mesh, t: number, k: number): number => { const a = 3 * x[3 * t + k]!, b = 3 * x[3 * t + ((k + 1) % 3)]!; return Math.hypot(p[a]! - p[b]!, p[a + 1]! - p[b + 1]!, p[a + 2]! - p[b + 2]!); };

/** Some of the parts do not touch the others: `apart` are their places in the list, `between` those of the parts that would join them all. */
export class Apart extends Error { constructor(readonly apart: number[], readonly between: number[] = []) { super('These parts do not touch.'); } }
/** The fewest parts that join parts which lie apart, and of as many the ones with the least skin; none when it takes more than `most`, or only the body lies between. `bunch`: each part with the bunch it is in. */
function betweenOf(mesh: Mesh, owner: Int32Array, bunch: readonly (readonly [number, number])[], parts: number, touchMm: number, most: number): number[] {
  const beside = near(mesh), mm = new Map<number, number>(), mm2 = new Float64Array(parts), touch = Array.from({ length: parts }, (): number[] => []);
  owner.forEach((a, t) => {
    if (a < 0) return;
    mm2[a]! += triangleArea(mesh.positions, mesh.indices, t);
    for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!, b = o < 0 ? -1 : owner[o]!; if (b > a) mm.set(a * parts + b, (mm.get(a * parts + b) ?? 0) + sideMm(mesh, t, k)); }
  });
  for (const [k, far] of mm) if (far >= touchMm) { const a = Math.floor(k / parts), b = k % parts; touch[a]!.push(b); touch[b]!.push(a); }
  // Every choice of one part, then every choice of two and so on: only so is a way over few parts never missed for one that looks shorter at first.
  const of = new Map(bunch), free = touch.flatMap((l, m) => (!of.has(m) && l.length ? [m] : [])), ends = new Set(bunch.map(([, b]) => b)).size;
  // From one of them on, over the bunches and the parts between: all of it is reached. A bunch counts as one place, below 0.
  const place = (m: number): number => (of.has(m) ? -1 - of.get(m)! : m);
  const joins = (took: readonly number[]): boolean => {
    const met = new Set([took[0]!]);
    for (let was = 0; was < met.size; ) { was = met.size; for (const m of took) if (met.has(m) || touch[m]!.some((b) => met.has(place(b)))) { met.add(m); for (const b of touch[m]!) if (of.has(b)) met.add(place(b)); } }
    return met.size === ends + took.length;
  };
  let best: number[] = [], least = Infinity;
  const pick = (took: readonly number[], from: number, more: number): void => {
    if (!more) { const skin = took.reduce((a, m) => a + mm2[m]!, 0); if (skin < least && joins(took)) { best = [...took]; least = skin; } return; }
    for (let i = from; i <= free.length - more; i++) pick([...took, free[i]!], i + 1, more - 1);
  };
  for (let n = 1; n <= most && !best.length; n++) pick([], 0, n);
  return best;
}
export interface Grouped { objects: string[]; /** Its place in the list, which is the one of `members` that it takes. */ at: number; /** The skin of each of the parts, mm2. */ mm2: number[] }
/** The parts `members` of the list as one, in the place of one of them; the others of them get a blank object. */
export function groupObjects(mesh: Mesh, objects: readonly string[], members: readonly number[], { touchMm, mostBetween }: GroupSizes): Grouped {
  const n = mesh.source.length, beside = near(mesh), masks = masksFor(mesh, objects), owner = ownersOf(masks, n), its = new Set(members), place = new Map(members.map((m, i) => [m, i]));
  // Which of them hang together, by how far they touch.
  const mm = new Map<number, number>(), root = members.map((_, i) => i), top = (i: number): number => { while (root[i] !== i) i = root[i]!; return i; };
  for (let t = 0; t < n; t++) {
    const a = place.get(owner[t]!);
    if (a === undefined) continue;
    for (let k = 0; k < 3; k++) { const o = beside[3 * t + k]!, b = o < 0 ? undefined : place.get(owner[o]!); if (b !== undefined && b > a) mm.set(a * members.length + b, (mm.get(a * members.length + b) ?? 0) + sideMm(mesh, t, k)); }
  }
  for (const [k, far] of mm) if (far >= touchMm) root[top(k % members.length)] = top(Math.floor(k / members.length));
  const mm2 = members.map(() => 0);
  for (let t = 0; t < n; t++) { const a = place.get(owner[t]!); if (a !== undefined) mm2[a]! += triangleArea(mesh.positions, mesh.indices, t); }
  const bunch = new Map<number, number>();
  members.forEach((_, i) => bunch.set(top(i), (bunch.get(top(i)) ?? 0) + mm2[i]!));
  if (bunch.size > 1) { const main = [...bunch].sort((a, b) => b[1] - a[1])[0]![0]; throw new Apart(members.filter((_, i) => top(i) !== main), betweenOf(mesh, owner, members.map((m, i) => [m, top(i)]), objects.length, touchMm, mostBetween)); }
  // The place among them where the fewest other parts lie on or under it the wrong way round.
  const wrong = (at: number): number => areaIn(mesh, (t) => { const o = owner[t]!; if (its.has(o)) return masks.some((m, j) => !!m?.[t] && !its.has(j) && j < at); return o > at && members.some((m) => !!masks[m]?.[t]); });
  const at = members.map((m) => [m, wrong(m)] as const).sort((a, b) => a[1] - b[1] || b[0] - a[0])[0]![0];
  // Skin that lies under a part cut before it, an eye in the face, goes along.
  const all = Uint8Array.from({ length: n }, (_, t) => (its.has(owner[t]!) || (owner[t]! >= 0 && owner[t]! < at && members.some((m) => !!masks[m]?.[t])) ? 1 : 0));
  const out = objects.map((o, j) => {
    if (j === at) return packChoice(mesh, all);
    if (its.has(j)) return '';
    const m = masks[j];
    return m && j < at ? packed(mesh, m.map((v, t) => (v && !its.has(owner[t]!) ? 1 : 0)), o) : o;
  });
  return { objects: out, at, mm2 };
}
/**
 * The part at `at` taken apart into its members again. `order`: the new list, each a place in the old one or -1 - a member; `texts`: the skin each had before.
 * What the part got since goes to the member beside it, and what it lost stays lost.
 */
export function ungroupObjects(mesh: Mesh, objects: readonly string[], at: number, order: readonly number[], texts: readonly string[]): string[] {
  const n = mesh.source.length, beside = near(mesh), was = ownersOf(masksFor(mesh, objects), n), masks = masksFor(mesh, texts).map((m) => m && m.slice()), place = new Map(order.map((o, i) => [o, i]));
  const mine = order.flatMap((o, i) => (o < 0 ? [i] : [])), first = ownersOf(masks.map((m, i) => (mine.includes(i) ? m : null)), n), to = new Int32Array(n), list: number[] = [];
  for (let t = 0; t < n; t++) { to[t] = was[t] === at ? first[t]! : was[t]! < 0 ? -1 : place.get(was[t]!)!; if (was[t] === at && to[t]! >= 0) list.push(t); }
  for (let i = 0; i < list.length; i++) for (let k = 0; k < 3; k++) { const o = beside[3 * list[i]! + k]!; if (o >= 0 && was[o] === at && to[o]! < 0) { to[o] = to[list[i]!]!; list.push(o); } }
  // Loose skin that nothing of it touches goes with the first.
  for (let t = 0; t < n; t++) if (was[t] === at && to[t]! < 0) to[t] = mine[0]!;
  masks.forEach((m, i) => { if (m) for (let t = 0; t < n; t++) if (to[t] === i) m[t] = 1; else if (m[t] && (to[t]! < 0 || to[t]! > i)) m[t] = 0; });
  return masks.map((m, i) => packed(mesh, m, texts[i]!));
}

/** What one part of the list is made of now: the texts of the two sides of a line drawn across it, straight in along `along`; the smaller first. Null when it takes off nothing that can be a part. */
export function acrossObjects(mesh: Mesh, objects: readonly string[], index: number, line: readonly Vec3[], along: Vec3, { leastMm2 }: GroupSizes): string[] | null {
  const n = mesh.source.length, beside = near(mesh), { positions: p, indices: x } = mesh, masks = masksFor(mesh, objects), owner = ownersOf(masks, n), whole = index < 0 ? Uint8Array.from(owner, (o) => (o < 0 ? 1 : 0)) : masks[index];
  if (!whole || line.length < 2) return null;
  const l = Math.hypot(...along) || 1, w = along.map((v) => v / l) as Vec3, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], u0 = cross(w, Math.abs(w[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]), ul = Math.hypot(...u0), u = u0.map((v) => v / ul) as Vec3, v = cross(w, u);
  const flat = (q: ArrayLike<number>, i = 0): [number, number] => [q[i]! * u[0] + q[i + 1]! * u[1] + q[i + 2]! * u[2], q[i]! * v[0] + q[i + 1]! * v[1] + q[i + 2]! * v[2]], path = line.map((q) => flat(q));
  // On past both ends, and round one side far away: what lies inside that is on this side.
  let far = 1;
  for (let i = 0; i < p.length; i += 3) { const [a, b] = flat(p, i); far = Math.max(far, Math.abs(a - path[0]![0]), Math.abs(b - path[0]![1])); }
  const R = 8 * far, on = ([a, b]: [number, number], [c, d]: [number, number]): [number, number] => { const m = Math.hypot(a - c, b - d) || 1; return [a + (R * (a - c)) / m, b + (R * (b - d)) / m]; };
  const back = Math.max(1, Math.floor(path.length / 8)), start = on(path[0]!, path[back]!), end = on(path.at(-1)!, path.at(-1 - back)!), mid = path[0]!, turn = (q: [number, number]): number => Math.atan2(q[1] - mid[1], q[0] - mid[0]), from = turn(end), all = (turn(start) - from + 4 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
  const ring = [start, ...path, end, ...Array.from({ length: 15 }, (_, i): [number, number] => { const g = from + (all * (i + 1)) / 16; return [mid[0] + 3 * R * Math.cos(g), mid[1] + 3 * R * Math.sin(g)]; })];
  const side = Uint8Array.from({ length: n }, (_, t) => {
    if (!whole[t]) return 0;
    const [a, b, c] = [0, 1, 2].map((k) => flat(p, 3 * x[3 * t + k]!)) as [[number, number], [number, number], [number, number]], X = (a[0] + b[0] + c[0]) / 3, Y = (a[1] + b[1] + c[1]) / 3;
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!; if (yi > Y !== yj > Y && X < ((xj - xi) * (Y - yi)) / (yj - yi) + xi) inside = !inside; }
    return inside ? 1 : 2;
  });
  // Two pieces, whatever the line crosses: of each side only what hangs together in one stays there.
  for (const s of [1, 2]) {
    const met = new Uint8Array(n), bits: { ts: number[]; mm2: number }[] = [];
    for (let t = 0; t < n; t++) if (side[t] === s && !met[t]) {
      const ts = [t];
      met[t] = 1;
      for (let i = 0; i < ts.length; i++) for (let k = 0; k < 3; k++) { const o = beside[3 * ts[i]! + k]!; if (o >= 0 && side[o] === s && !met[o]) { met[o] = 1; ts.push(o); } }
      bits.push({ ts, mm2: ts.reduce((a, i) => a + triangleArea(p, x, i), 0) });
    }
    bits.sort((a, b) => b.mm2 - a.mm2);
    for (const bit of bits.slice(1)) if (bit.ts.some((t) => [0, 1, 2].some((k) => { const o = beside[3 * t + k]!; return o >= 0 && side[o] === 3 - s; }))) for (const t of bit.ts) side[t] = 3 - s;
  }
  const has = (s: number): number => areaIn(mesh, (t) => side[t] === s && owner[t] === index), [one, two] = [has(1), has(2)], small = one <= two ? 1 : 2;
  if (Math.min(one, two) < leastMm2) return null;
  const text = (s: number): string => packChoice(mesh, Uint8Array.from(side, (v) => (v === s ? 1 : 0)));
  return index < 0 ? [text(small)] : [text(small), text(3 - small)];
}

/**
 * Where each scrap goes: to the part that it touches along the most. `touch`: of each scrap, how far it touches the parts and the other scraps, mm.
 * One that touches another scrap the most waits until it is known where that one goes, so that scraps side by side stay together. `main` takes what touches nothing.
 */
export function scrapsTo(scraps: readonly number[], touch: ReadonlyMap<number, ReadonlyMap<number, number>>, main: number): Map<number, number> {
  const goes = new Map<number, number>(), left = new Set(scraps);
  while (left.size) {
    const all = [...left].map((k) => {
      const by = new Map<number, number>();
      for (const [o, mm] of touch.get(k) ?? []) { const to = goes.get(o) ?? o; by.set(to, (by.get(to) ?? 0) + mm); }
      const far = [...by].sort((a, b) => b[1] - a[1]), [to, mm] = far.find(([o]) => !left.has(o)) ?? [main, 0];
      return { k, to, mm, sure: !far.length || !left.has(far[0]![0]) };
    });
    // Where each waits for another, the one that touches a part the furthest goes first.
    const sure = all.filter((a) => a.sure), next = sure.length ? sure : [all.reduce((a, b) => (b.mm > a.mm ? b : a))];
    for (const { k, to } of next) { goes.set(k, to); left.delete(k); }
  }
  return goes;
}
/** What is a part however small it is. */
const FACE = / eye$| eyebrow$|^Mouth$/;
export interface ByColour { items: ShapeItem[]; /** Colours that stay on, and why. */ stays: MixedArea[]; /** Those nowhere wider than `GroupSizes.narrowMm`: how many, and how wide the narrowest is where it is widest, mm. */ narrow: { count: number; mm: number } | null }
/** The list by every colour, and the part of it on each triangle: worked out once for a figure, as it takes some seconds. */
const everyList = new WeakMap<ShapePlan, { items: ShapeItem[]; theirs: Int32Array }>();
function listOf(every: ShapePlan): { items: ShapeItem[]; theirs: Int32Array } {
  let l = everyList.get(every);
  if (!l) { const { items } = planAt(every, every.figure.natural); everyList.set(every, (l = { items, theirs: ownersOf(items.map((i) => maskOf(every.shown, i.object)), every.shown.source.length) })); }
  return l;
}
/** Areas of one colour that stay on for one reason are told once: as spots, all of them together. */
export function asOne(areas: readonly MixedArea[]): MixedArea[] {
  const told = new Map<string, MixedArea>();
  for (const a of areas) {
    const key = `${a.on} ${a.why} ${a.rgb.join()}`, had = told.get(key);
    told.set(key, had ? { ...had, mm2: had.mm2 + a.mm2, sizeMm: Math.max(had.sizeMm, a.sizeMm), pieces: [...new Set([...had.pieces, ...a.pieces])] } : a);
  }
  return [...told.values()];
}
/** One part of the list with every colour of it its own part; what cannot be printed by itself stays on. `every`: the plan of the figure by every colour. The first of the list is cut first. */
export function byColour(every: ShapePlan, had: readonly HadPart[], index: number, { leastMm2, scrapMm2, narrowMm }: GroupSizes): ByColour {
  const { shown } = every, n = shown.source.length, masks = had.map((h) => (h.object && !h.off ? maskOf(shown, h.object) : null)), owner = ownersOf(masks, n), { items, theirs: seen } = listOf(every);
  let theirs = seen;
  const all = new Map<number, number>(), here = new Map<number, number>(), of = every.shownOf(), pieces = new Map<number, number>(), add = (m: Map<number, number>, k: number, v: number): void => void m.set(k, (m.get(k) ?? 0) + v);
  for (let t = 0; t < n; t++) { const mm2 = triangleArea(shown.positions, shown.indices, t); add(all, theirs[t]!, mm2); if (owner[t] === index) add(here, theirs[t]!, mm2); }
  // What is mostly on another part is only its edge; the largest is the part itself, and takes the rest.
  const whole = [...here].filter(([k, mm2]) => mm2 >= leastMm2 && mm2 > all.get(k)! / 2).sort((a, b) => b[1] - a[1]), main = whole[0]?.[0] ?? [...here].sort((a, b) => b[1] - a[1])[0]?.[0], apart = whole.slice(1).map(([k]) => k).filter((k) => k >= 0).sort((a, b) => a - b);
  // A scrap goes with the one that it touches the most, and is told of.
  const scraps = apart.filter((k) => here.get(k)! < scrapMm2 && !FACE.test(items[k]!.name)).sort((a, b) => here.get(a)! - here.get(b)!), off = apart.filter((k) => !scraps.includes(k)), small: MixedArea[] = [];
  if (scraps.length && main !== undefined) {
    const beside = near(shown), touch = new Map<number, Map<number, number>>(), is = new Set(scraps);
    for (let t = 0; t < n; t++) if (owner[t] === index && is.has(seen[t]!)) for (let j = 0; j < 3; j++) {
      const o = beside[3 * t + j]!, to = o >= 0 && owner[o] === index ? seen[o]! : seen[t]!;
      if (to !== seen[t]) { let m = touch.get(seen[t]!); if (!m) touch.set(seen[t]!, (m = new Map())); add(m, is.has(to) || off.includes(to) ? to : main, sideMm(shown, t, j)); }
    }
    const goes = scrapsTo(scraps, touch, main);
    theirs = seen.slice();
    for (const k of scraps) {
      const ts = [...seen.keys()].filter((t) => owner[t] === index && seen[t] === k), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], its = new Set<number>();
      for (const t of ts) {
        if (of[t]! >= 0) its.add(of[t]!);
        for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) { const v = shown.positions[3 * shown.indices[3 * t + j]! + a]!; lo[a] = Math.min(lo[a]!, v); hi[a] = Math.max(hi[a]!, v); }
        theirs[t] = goes.get(k)!;
      }
      small.push({ on: index, why: 'small', rgb: [...items[k]!.rgb] as [number, number, number], mm2: here.get(k)!, sizeMm: Math.hypot(...hi.map((v, a) => v - lo[a]!)), pieces: [...its] });
    }
  }
  const told = new Set(small.flatMap((s) => s.pieces));
  for (let t = 0; t < n; t++) if (owner[t] === index && !off.includes(theirs[t]!) && of[t]! >= 0 && !told.has(of[t]!)) add(pieces, of[t]!, triangleArea(shown.positions, shown.indices, t));
  const stays = asOne(mixedOf(every.figure, pieces, every.sizes.every.speckMm2).map(({ colour, ...a }): MixedArea => ({ on: index, ...a, rgb: [...(every.colours[colour] ?? [200, 200, 200])] as [number, number, number] })).concat(small));
  if (!off.length || main === undefined) return { items: [], stays, narrow: null };
  // Those that come off lie on the part: it keeps the skin under them, and is cut after them.
  const list = off.map((k): ShapeItem => { const on = maskOf(shown, items[k]!.object); return { ...items[k]!, object: packed(shown, Uint8Array.from(on, (v, t) => Number(owner[t] === index ? (scraps.includes(seen[t]!) ? theirs[t] === k : !!v) : !!v && owner[t]! >= 0 && (index < 0 || owner[t]! < index))), items[k]!.object) }; });
  const wide = off.map((k) => widthOf(shown, near(shown), Uint8Array.from(owner, (o, t) => (o === index && theirs[t] === k ? 1 : 0)), 2 * narrowMm)).filter((mm) => mm <= narrowMm), narrow = wide.length ? { count: wide.length, mm: Math.min(...wide) } : null;
  if (index < 0) return { items: list, stays, narrow };
  return { items: [...list, { ...(items[main] ?? list[0]!), object: had[index]!.object }], stays, narrow };
}
