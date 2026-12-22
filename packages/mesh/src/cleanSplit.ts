/**
 * After an object was split off: what was hidden is filled, the parts mate again, and each object gets a connector that it can also stand
 * on while it is printed.
 *
 * The rest is made whole where the object sat, as far as that stays inside the model as it was: so nothing that could be seen changes.
 * The object then gives up exactly what the rest gained, and the two rebuild the model without a gap. A connector is a piece of the rest,
 * straight behind the face where they meet, that goes over to the object; the rest keeps a hole for it that is wider by the gap.
 */
import type { CrossSection, Manifold } from 'manifold-3d';
import { checkMesh } from './check';
import type { Local, Own } from './cut';
import { isFatal, withSolids, type Engine } from './engine';
import type { ObjectPart } from './object';
import { findScars, repairPart } from './repair';
import { flatness, seatOf, type SeatSizes } from './seat';
import { connect, edges, triangleArea, volume, volumes, weld } from './topology';
import { toTriangle, TriTree } from './tree';
import { MeshError, painted, type TriMesh, type Vec3 } from './types';
import { wayOf } from './wayUp';

export type ConnectorKind = 'auto' | 'plug' | 'bars' | 'peg' | 'seat' | 'none';
export interface CleanSizes {
  /** Make the rest whole where an object sat, and take that from the object. */
  fill: boolean;
  kind: ConnectorKind;
  /** Room between a connector and its hole, on each side and at its end, mm. */
  gapMm: number;
  /** Room between the end of a connector and the bottom of its hole, mm: the hole is always deeper than the connector is long, so that
   * the seam closes before the connector touches bottom, however the print comes out. Never less than `gapMm`. */
  endGapMm: number;
  /** The strip beside a cut face that is made new with it (`repairPart`), mm. */
  aroundMm: number;
  /** Widths of a square peg to choose from, the widest that fits first, mm. */
  widthsMm: readonly number[];
  /** A surface leaning over more than this needs support (`wayOf`). */
  overhangDeg: number;
  /** This much around the edge of a face stays as it is, so that the seam outside is tight, mm. */
  ledgeMm: number;
  /** Material that stays behind a connector and its slant, mm. */
  behindMm: number;
  /**
   * The length of a connector: short, because every wall of it and of its hole is filament that printing in one piece would not need. It
   * only has to place the part and to carry it on the plate; glue holds it. A peg is as long as it is wide, up to `mostDeepMm`. Mm.
   */
  deepMm: number;
  mostDeepMm: number;
  /** The shallowest connector that still holds, mm. */
  leastDeepMm: number;
  /** How much narrower a connector is tried when the widest has no room, mm. */
  insetsMm: readonly number[];
  /**
   * The tapered seat of a part that lies in the surface (`seatOf`): `auto` gives one to what lies flat enough, where the body has room.
   * Without these sizes no seat is made.
   */
  seat?: SeatSizes;
  /**
   * How parts are kept closed solids beside a seam, by number (`CLEANUP`). 1: as it was before 2026-12-20, for a split that was kept
   * then, so that it is made again exactly as it was. Missing: the newest.
   */
  cleanup?: number;
}
/**
 * The newest way parts are kept closed beside a seam, kept with a split so that it is made again the same. 3 (2026-12-21): Automatic
 * gives a tapered seat to what lies in the surface (and the app cuts such a thing as an inlay). 2 (2026-12-20): an object that keeps a
 * film of skin is cut clear of the rest made whole, triangles without size along a seam are taken out, and the rest around a
 * connector's hole has to stay closed. 1: none of these.
 */
export const CLEANUP = 3;
/** Whether a split made with this cleanup gives tapered seats: from cleanup 3 on, so one kept before is made again without. */
export const seatsIn = (cleanup: number | undefined): boolean => (cleanup ?? CLEANUP) >= 3;
/**
 * Why an object has no connector: it is too small, there is no room behind it, it is held from all around or something is in its way,
 * none was asked for, or the connectors did not pass the checks and were left out (`unsafe`).
 */
export type NoConnector = 'small' | 'no-room' | 'held' | 'off' | 'unsafe';
export interface Connector {
  kind: Exclude<ConnectorKind, 'auto' | 'none'>;
  /** Its section, and how far it goes into the rest behind the lowest point of the face, mm2 and mm. */
  areaMm2: number;
  depthMm: number;
  /** How deep its hole is from there: deeper than `depthMm` by the end gap, mm. */
  holeMm: number;
  /** The share of the face between the two parts that it takes up. */
  share: number;
  /** What points down when the object stands on it. */
  down: Vec3;
}
export interface CleanPart extends ObjectPart {
  /** The rest was made whole under it; for the rest itself: somewhere. */
  filled: boolean;
  connectors: Connector[];
  /** Of an object without a connector. */
  why: NoConnector | null;
  /** What it needs standing on its connector, mm3 of support. Null without one. */
  supportMm3: number | null;
  /** What points down for that: one way for the whole part, also when it is several bodies with a connector each. */
  down: Vec3 | null;
}
export interface CleanSplit {
  /** In the order they came in. */
  parts: CleanPart[];
  /** Objects that were left as they were cut, because filling under them would have taken most of them. */
  unfilled: number;
  /** Why nothing was changed at all, in words for the user. */
  failed: string | null;
  /**
   * A check that came after cleanup 1 (2026-12-20) left a connector out or a part as cut: a connector that would have been kept in
   * place of its part, or one that would have cut a part into more pieces. A split kept before those checks came out otherwise then,
   * so what was done to its parts afterwards may not fit them now.
   */
  safer: boolean;
}

/** A face lies on one made by an earlier cut when it is this near to it, mm. */
const INSIDE_MM = 0.01;
/** Pieces thinner than this on average are rounding, mm. */
const FILM_MM = 0.02;
/**
 * A hollow inside a part (a shell turned inward) with more space than this stays, however thin: something cut off before may lie in it,
 * mm3. Smaller ones are slivers that rounding leaves where faces meet (keeping them all fails sound parts), and nothing printable fits.
 */
const HOLLOW_MM3 = 1e-3;
/** A shell that is only a film of rounding: thinner than `FILM_MM` on the whole, and not a hollow that something may lie in. */
const isFilm = (space: number, area: number): boolean => 2 * Math.abs(space) <= FILM_MM * area && !(space < -HOLLOW_MM3);
/** An object cut clear of the rest made whole may be smaller by this share than one that gave up what the rest gained: rounding. */
const SAME = 0.01;
/** An object that would keep less than this share is left as it was cut. */
const LEAST_KEPT = 0.5;
/** Longer than this many times its width, a face gets rectangles. */
const LONG = 2.2;
/** Sticking out this many times the size of its face, an object gets a peg. */
const FAR = 1.5;
/** Two parts share more than this, or more than `OVERLAP_SHARE` of the smaller: then they would not go together, mm3. Less is rounding along a seam. */
const OVERLAP_MM3 = 0.01;
const OVERLAP_SHARE = 1e-3;
/** What an object had outside its seat is given back to the rest when it is more than this, and thicker than this on average, mm3 and mm. */
const CRUMB_MM3 = 1, CRUMB_MM = 0.2;
export interface Tag { id: number; source: Int32Array }
/**
 * For tests only: called before each try with its number, from 1, and the parts left as cut so far. Giving back a part, or null for
 * none to blame, makes that try end as if that part had not passed its checks: so the tries after a failure can be tested.
 */
export type CleanSeam = (attempt: number, left: ReadonlySet<number>) => number | null | undefined;

/**
 * `whole`: the part that was cut. `parts`: what `cutObject` or `cutColours` made of it. Never throws for a shape it cannot do: then the
 * parts come back as they were. `seam`: for tests only.
 */
export function cleanSplit(engine: Engine, whole: Local, cut: readonly ObjectPart[], sizes: CleanSizes, colours?: Uint8Array | null, seam?: CleanSeam): CleanSplit {
  // From here the parts are what is kept and shown: each triangle counts as what it is shown as (after a smooth seam).
  const parts = cut.map((p) => (p.mesh.shown ? { ...p, mesh: painted(p.mesh) } : p));
  const plain = (failed: string | null): CleanSplit => ({ parts: parts.map((p) => ({ ...p, filled: false, connectors: [], why: p.chosen ? (failed ? 'unsafe' : 'off') : null, supportMm3: null, down: null })), unfilled: 0, failed, safer });
  let safer = false;
  if (!sizes.fill && sizes.kind === 'none') return plain(null);
  // First all of it. If that does not pass its checks: without connectors. If that does not either: the parts as they were cut.
  // Each try costs as much as the first: on a large model minutes. So there are at most this many.
  let why = '', tries = TRIES, attempt = 0;
  for (const kind of sizes.kind === 'none' ? [sizes.kind] : [sizes.kind, 'none' as const]) {
    if (kind === 'none' && !sizes.fill) break;
    // A part that does not pass is left as it was cut, and the others are done again without it. One that did not pass with a tapered
    // seat is first done again without the seat (`unseated`).
    const leave = new Set<number>(), unseated = new Set<number>();
    for (;;) {
      try {
        const forced = seam?.(++attempt, leave);
        if (forced !== undefined) throw new PartFailed(forced);
        // What a newer check holds back in a try counts, also when the try does not pass in the end and another is made without it.
        const made = withSolids((own) => clean(engine, own, whole, parts, { ...sizes, kind }, colours, leave, () => { safer = true; }, unseated));
        return { ...made, safer, ...(kind !== sizes.kind && { parts: made.parts.map((p) => (p.chosen ? { ...p, why: 'unsafe' as const } : p)) }) };
      } catch (e) {
        if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
        // Whatever went wrong, the split itself stays.
        why = e instanceof MeshError ? e.message : 'The shapes could not be worked out.';
        if (e instanceof PartFailed && e.safer) safer = true;
        // A seat that did not pass costs no try: that part, and the second time every part, is done again without one.
        if (e instanceof PartFailed && e.part !== null && e.seated && !unseated.has(e.part)) {
          for (const i of unseated.size ? parts.keys() : [e.part]) unseated.add(i);
          continue;
        }
        if (--tries <= 0) return plain(why);
        if (!(e instanceof PartFailed) || e.part === null || leave.has(e.part)) break;
        leave.add(e.part);
      }
    }
  }
  return plain(why);
}

/**
 * Whether an object may be cut clear of the rest made whole (`clear`) in place of giving up what the rest gained (`left`): the volumes
 * of the bodies each way leaves, largest first. It has to keep as much as any object must (`LEAST_KEPT` of what it was as cut), may be
 * smaller only by rounding (`SAME`), and no more may break off it to stay with the rest than rounding either.
 */
export function clearKeeps(wasMm3: number, left: readonly number[], clear: readonly number[]): boolean {
  if (!clear.length || !left.length) return false;
  const off = (list: readonly number[]): number => list.slice(1).reduce((sum, v) => sum + v, 0);
  return clear[0]! >= LEAST_KEPT * wasMm3 && clear[0]! >= (1 - SAME) * left[0]! && off(clear) <= off(left) + SAME * left[0]!;
}

/** How often filling and connecting is tried in all: with every part, without the parts that failed, without connectors. */
const TRIES = 3;

/** Filling and connecting made a part that did not pass its checks; `part`: the chosen part to blame, or null when none can be. */
class PartFailed extends MeshError {
  /** `seated`: that part had a tapered seat. `safer`: by a check that came after cleanup 1 (`CleanSplit.safer`). */
  constructor(readonly part: number | null, readonly seated = false, readonly safer = false) {
    super('cut-failed', 'Filling and connecting did not pass its checks.');
  }
}

function clean(engine: Engine, own: Own, whole: Local, parts: readonly ObjectPart[], sizes: CleanSizes, colours: Uint8Array | null | undefined, leave: ReadonlySet<number>, heldBack: () => void, unseated: ReadonlySet<number> = new Set()): CleanSplit {
  const tags: Tag[] = [], solid = (m: Local): Manifold => solidOf(engine, own, m, tags), tagged = (m: Local): [Manifold, Tag] => [solid(m), tags.at(-1)!];
  // A split kept before the newest cleanup is made again as it was then.
  const fine = (sizes.cleanup ?? CLEANUP) >= 2, stitched = (m: Local): Local => stitch(m, fine);
  // The rest shows what it was made of. Another part only its own skin: what it took from the rest is a face made by the cut.
  const read = (s: Manifold, only?: Tag | readonly Tag[]): Local => readTagged(s, only ? [only].flat() : tags);
  const rest = parts.reduce((b, p, i) => (!p.chosen && (b < 0 || p.volumeMm3 > parts[b]!.volumeMm3) ? i : b), -1);
  if (rest < 0 || !parts.some((p) => p.chosen)) throw new MeshError('cut-failed', 'There is nothing to fill here.');
  // A face made by this cut lies inside the model. One made by an earlier cut lies on a face that the model had already.
  const old = whole.indices.filter((_, i) => whole.source[Math.floor(i / 3)] === -1), before = old.length ? new TriTree(whole.positions, old) : null, inside = (m: TriMesh, t: number): boolean => {
    const c = [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
    return !before || before.nearest(...c, INSIDE_MM) === Infinity;
  };
  const [M, modelTag] = tagged(whole), B0 = solid(parts[rest]!.mesh);
  // A part that is left as it was cut keeps its place: nothing that the rest gains, and so no connector either, may lie in it.
  // It is not among the tags: what it leaves on another part is a face made here.
  const reserved = new Map([...leave].filter((i) => parts[i]?.chosen).map((i) => [i, solidOf(engine, own, parts[i]!.mesh, [])]));
  // Each body that was chosen is an object of its own: two eyes of one colour get a plug each.
  const objects = parts.flatMap((p, part) => {
    if (!p.chosen || leave.has(part)) return [];
    const [all, tag] = tagged(p.mesh);
    return bodiesOf(own, all).filter((s) => s.volume() > 1e-3).map((s) => ({ part, tag, was: s, now: s, volume: s.volume(), filled: false, left: false, seated: false }));
  });

  /* ---- fill: what the rest gains where objects sat ---- */
  let base = B0, unfilled = 0;
  /** The rest made whole, each time as a whole: also where that lies outside the model by a hair. */
  const mended: Manifold[] = [];
  if (sizes.fill) {
    const mesh = parts[rest]!.mesh, places = findScars(mesh).flatMap((s, i) => {
      if (s.floor) return [];
      let all = 0, deep = 0;
      for (let t = 0; t < s.face.indices.length / 3; t++) {
        const a = triangleArea(s.face.positions, s.face.indices, t);
        all += a;
        if (inside(s.face, t)) deep += a;
      }
      return deep > 0.5 * all ? [i] : [];
    });
    let unmade = 0;
    const lumps: Manifold[] = [], gain = (places: number[]): void => {
      const all = solid(repairPart(engine, mesh, { aroundMm: sizes.aroundMm, places }, colours).mesh);
      let made = own(own(all.intersect(M)).subtract(B0));
      mended.push(all);
      // Where a part that is left as cut sat, the rest stays open: that part still fills the place.
      for (const r of reserved.values()) if (meet(made.boundingBox(), r.boundingBox())) made = own(made.subtract(r));
      for (const l of made.decompose().map(own)) if (2 * l.volume() > FILM_MM * l.surfaceArea()) lumps.push(l);
    };
    if (places.length) {
      try {
        gain(places);
      } catch (e) {
        if (!(e instanceof MeshError)) throw e;
        // One place that cannot be made whole does not stop the others.
        if (places.length === 1) unmade++;
        else for (const i of places) {
          try {
            gain([i]);
          } catch (e) {
            if (!(e instanceof MeshError)) throw e;
            unmade++;
          }
        }
      }
    }
    // A thing painted on, such as an eye, lies in the surface: made whole, the rest would swallow it. It stays as it was cut.
    const takes = lumps.map((l) => objects.map((o) => own(l.intersect(o.was)).volume())), lost = objects.map((_, i) => takes.reduce((n, t) => n + t[i]!, 0));
    const kept = lumps.filter((_, k) => {
      const most = takes[k]!.indexOf(Math.max(...takes[k]!));
      return takes[k]![most]! <= 0 || lost[most]! <= (1 - LEAST_KEPT) * objects[most]!.volume;
    });
    objects.forEach((o, i) => {
      if (lost[i]! > (1 - LEAST_KEPT) * o.volume) unfilled += Number((o.left = true));
      else o.filled = kept.some((l) => takes[lumps.indexOf(l)]![i]! > 0);
    });
    if (kept.length) base = own(engine.Manifold.union([B0, ...kept]));
    // A place that could not be made whole: the object on it stays as it was cut, and that is said.
    unfilled = Math.min(objects.length, unfilled + unmade);
  }

  /* ---- mate: every other part gives up what the rest gained ---- */
  if (base !== B0) for (const o of objects) {
    let left = bodiesOf(own, own(o.was.subtract(base))).sort((a, b) => b.volume() - a.volume());
    if (!left.length || left[0]!.volume() < LEAST_KEPT * o.volume) throw new MeshError('cut-failed', 'Made whole, the rest would take most of an object.');
    // What the rest gained ends at the skin of the model, and so does the edge of an object that reaches past its seam, as one cut along
    // a smooth line does. There the two faces lie in each other, and the object keeps a film of its skin without thickness: no closed
    // solid any more. Then it is cut clear of the rest made whole instead, which passes that skin at a slant. Nothing else may change by it.
    const closed = (m: Manifold): boolean => sealed(stitched(read(m, o.tag)));
    if (fine && mended.length && !closed(left[0]!) && closed(o.was)) {
      const clear = bodiesOf(own, own(mended.reduce((m, r) => own(m.subtract(r)), o.was).subtract(base))).sort((a, b) => b.volume() - a.volume());
      if (clearKeeps(o.volume, left.map((l) => l.volume()), clear.map((l) => l.volume())) && closed(clear[0]!)) left = clear;
    }
    o.now = left[0]!;
    // What breaks off the object lies against the rest, and stays with it.
    const flakes = left.slice(1).filter((l) => 2 * l.volume() > FILM_MM * l.surfaceArea());
    if (flakes.length) base = own(engine.Manifold.union([base, ...flakes]));
  }
  const others = parts.map((p, i) => {
    if (p.chosen || i === rest || base === B0) return null;
    const [all, tag] = tagged(p.mesh);
    return { solid: own(all.subtract(base)), tag };
  });

  // Along a seam two faces lie on each other: what rounding leaves there has no thickness and goes.
  const tidy = (m: Manifold): Manifold => {
    const all = m.decompose().map(own), real = all.filter((q) => 2 * q.volume() > FILM_MM * q.surfaceArea());
    return real.length === all.length || all.some((q) => q.volume() < 0) ? m : real.length === 1 ? real[0]! : own(engine.Manifold.union(real));
  };
  /* ---- connectors ---- */
  const rooms: Manifold[] = [], flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c);
  /** A tapered seat (`seatOf`) for an object, with the hole for it in the rest; null when it gets none. `always`: also when it does not lie flat. */
  const seatFor = (o: (typeof objects)[number], always = sizes.kind === 'seat'): { connector: Connector; why: null; supportMm3: number } | null => {
    if (!sizes.seat || !seatsIn(sizes.cleanup) || (sizes.kind !== 'seat' && sizes.kind !== 'auto') || unseated.has(o.part)) return null;
    const mesh = read(o.now, o.tag), lie = flatness(mesh);
    if (!lie || (!always && lie.ratio >= sizes.seat.flat)) return null;
    const taken = [...objects.filter((q) => q !== o).map((q) => q.now), ...reserved.values(), ...rooms], free = (m: Manifold): boolean => taken.every((q) => !meet(q.boundingBox(), m.boundingBox()) || own(q.intersect(m)).volume() <= 0.01);
    const made = seatOf(engine, own, keep, M, mesh, { ...sizes.seat, gapMm: sizes.gapMm, endGapMm: sizes.endGapMm, ledgeMm: sizes.ledgeMm, deepMm: sizes.deepMm, behindMm: sizes.behindMm }, (hole, near, way) => {
      // Nothing else in its place, and material of the model behind it.
      if (!free(hole)) return false;
      return own(own(hole.translate(way.map((q) => -sizes.behindMm * q) as Vec3)).subtract(near)).volume() <= Math.max(0.05, 2e-3 * hole.volume());
    });
    if (!made) return null;
    // It is taken from the model as it was, so it shows the skin of the model: the same skin as it had, and a closed solid.
    const part = bodiesOf(own, tidy(made.part)).sort((a, b) => b.volume() - a.volume())[0]!, now = read(part, modelTag), skin = (m: Local): number => m.source.reduce((n, s, t) => n + (s >= 0 ? triangleArea(m.positions, m.indices, t) : 0), 0), had = skin(mesh), has = skin(now);
    if (!(has > 0.9 * had && has < 1.1 * had) || !sealed(stitched(now))) return null;
    // What the object had deeper than its seat goes back to the rest, unless it is crumbs: those stay empty, out of sight between the
    // two. It goes back from a little under the walls of the seat and the hole is cut after, so that no two faces lie on each other.
    const deeper = own(o.now.subtract(made.above)), back = deeper.decompose().map(own).some((l) => l.volume() > CRUMB_MM3 && 2 * l.volume() > CRUMB_MM * l.surfaceArea()), whole = back ? own(engine.Manifold.union([base, deeper])) : base;
    // It has to go in: pulled straight out, step by step, it may meet nothing of the rest. Only where it passes on its way out is looked at.
    const { min, max } = part.boundingBox(), span = Math.hypot(max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!), from = [0, 1, 2].map((k) => min[k]! + Math.min(0, 2 * span * made.way[k]!) - 1) as Vec3, to = [0, 1, 2].map((k) => max[k]! + Math.max(0, 2 * span * made.way[k]!) + 1) as Vec3;
    const after = own(own(whole.intersect(own(own(engine.Manifold.cube(to.map((q, k) => q - from[k]!) as Vec3)).translate(from)))).subtract(made.hole));
    for (let d = 0.5; d < 2 * span; d *= 2) if (own(own(part.translate(made.way.map((q) => d * q) as Vec3)).intersect(after)).volume() > 0.02) return null;
    base = whole;
    rooms.push(made.hole);
    [o.now, o.tag, o.seated] = [part, modelTag, true];
    const down = made.way.map((q) => -q) as Vec3;
    return { connector: { kind: 'seat', areaMm2: made.areaMm2, depthMm: made.depthMm, holeMm: made.holeMm, share: made.share, down }, why: null, supportMm3: wayOf(now, down, sizes).supportMm3 };
  };
  let joined: { connector: Connector | null; why: NoConnector | null; supportMm3: number | null }[];
  try {
  const usual = (o: (typeof objects)[number]): { connector: Connector | null; why: NoConnector | null; supportMm3: number | null } => {
    if (sizes.kind === 'none') return { connector: null, why: 'off', supportMm3: null };
    // What lies in the surface gets a tapered seat, where the body has room for one: else what its shape suggests, as before.
    const seat = seatFor(o);
    if (seat) return seat;
    if (sizes.kind === 'seat') return { connector: null, why: sizes.seat ? 'no-room' : 'off', supportMm3: null };
    const mesh = read(o.now, o.tag), w = wayFrom(mesh, inside), { positions: p, indices: x } = mesh;
    if (!w) return { connector: null, why: 'held', supportMm3: null };
    const least = w.map(Math.abs).indexOf(Math.min(...w.map(Math.abs))), e = [0, 1, 2].map((k) => Number(k === least)) as Vec3, cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n = cross(w, e), l = Math.hypot(...n), u = n.map((v) => v / l) as Vec3, v = cross(w, u), on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
    // The face it lies against the rest with, seen along the way out.
    const outlines: [number, number][][] = [];
    let low = Infinity, high = -Infinity, top = -Infinity;
    for (let i = 0; i < p.length / 3; i++) top = Math.max(top, on(i, w));
    mesh.source.forEach((from, t) => {
      if (from !== -1 || !inside(mesh, t)) return;
      const c = [0, 1, 2].map((k) => x[3 * t + k]!), q = c.map((i): [number, number] => [on(i, u), on(i, v)]), area = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[1]![1] - q[0]![1]) * (q[2]![0] - q[0]![0]);
      for (const i of c) {
        low = Math.min(low, on(i, w));
        high = Math.max(high, on(i, w));
      }
      if (area) outlines.push(area > 0 ? q : q.reverse());
    });
    if (!outlines.length) return { connector: null, why: 'small', supportMm3: null };
    const face = keep(new engine.CrossSection(outlines)), size = Math.sqrt(face.area()), smooth = 0.06 * size;
    const room = keep(keep(keep(face.offset(-sizes.ledgeMm - smooth, 'Round')).offset(smooth, 'Round')).simplify(0.02));
    if (room.isEmpty() || room.area() < 0.25 * face.area() || room.area() < 1) return { connector: null, why: 'small', supportMm3: null };
    const back = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], end = Math.max(sizes.endGapMm, sizes.gapMm);
    const block = (c: CrossSection, from: number, to: number): Manifold => own(own(own(c.extrude(to - from)).translate([0, 0, from])).transform(back));
    // The largest connector that has the rest all around it. Where the skin falls away just outside the face, as beside a lip that was
    // left standing, one as wide as the face would come out through it: then a narrower one is tried.
    let fitted: { shape: NonNullable<ReturnType<typeof sectionOf>>; depth: number } | null = null, why: NoConnector = 'small';
    for (const inset of sizes.insetsMm) {
      const within = inset ? keep(room.offset(-inset, 'Round')) : room;
      if (within.isEmpty() || within.area() < 1) break;
      const shape = sectionOf(engine, keep, within, sizes.kind === 'auto' ? (top - low >= FAR * size ? 'peg' : 'bars') : sizes.kind, sizes, sizes.kind === 'auto');
      if (!shape) break;
      const fits = (depth: number): boolean => {
        const b = block(shape.section, low - depth - sizes.behindMm, low);
        return own(b.subtract(base)).volume() <= Math.max(0.05, 2e-3 * b.volume());
      };
      // The hole: as deep as the connector is long, and the end gap more.
      let depth = (shape.kind === 'peg' ? Math.min(shape.widthMm, sizes.mostDeepMm) : sizes.deepMm) + end;
      if (!fits(depth)) {
        let [yes, no] = [0, depth];
        while (no - yes > 0.25) [yes, no] = fits((yes + no) / 2) ? [(yes + no) / 2, no] : [yes, (yes + no) / 2];
        depth = Math.floor(4 * yes) / 4;
        if (depth - end < sizes.leastDeepMm) {
          why = 'no-room';
          continue;
        }
      }
      fitted = { shape, depth };
      break;
    }
    if (!fitted) return { connector: null, why, supportMm3: null };
    const { kind, section } = fitted.shape, depth = fitted.depth, plug = keep(section.offset(-sizes.gapMm, 'Round'));
    if (plug.isEmpty() || plug.area() < 0.5) return { connector: null, why: 'small', supportMm3: null };
    // What of the rest lies in front of the face, such as a lip, stays where it is.
    const lowest = (m: Manifold): number => { const { vertProperties: q, numProp } = m.getMesh(); let d = Infinity; for (let i = 0; i < q.length; i += numProp) d = Math.min(d, q[i]! * w[0] + q[i + 1]! * w[1] + q[i + 2]! * w[2]); return d; };
    const front = own(base.intersect(block(section, low - 0.5, high))).decompose().map(own).filter((m) => m.volume() > 0.01 && lowest(m) > low - 0.4), without = (b: Manifold): Manifold => front.reduce((m, f) => own(m.subtract(f)), b);
    const floor = low - depth, straight = without(block(section, floor, high));
    // Between the connector and the ledge at the edge of the face both parts are slanted, so that the object rests on nothing but its
    // connector and overhangs by no more than the ledge. On the ledge the two touch; further in the rest stands back by the gap. The
    // slant ends at the ledge: reaching the edge itself, its room would meet the skin there in a wall without thickness.
    const most = depth - end - 0.1, ring = keep(keep(face.offset(-sizes.ledgeMm, 'Round')).subtract(plug));
    let far = Math.min(most, sizes.ledgeMm + sizes.gapMm);
    if (kind !== 'plug') {
      // As far as the face reaches beyond the connector.
      let [no, yes] = [far, most];
      if (keep(keep(face.offset(-yes, 'Round')).subtract(plug)).isEmpty()) while (yes - no > 0.1) [no, yes] = keep(keep(face.offset(-(no + yes) / 2, 'Round')).subtract(plug)).isEmpty() ? [no, (no + yes) / 2] : [(no + yes) / 2, yes];
      far = Math.max(far, Math.min(most, yes));
    }
    // The slant, with its room, has to stay inside the part with material behind it, as the connector does, and has to leave the object
    // a closed solid: over a thin place, or where it would only touch the object along a line, it is made shorter, and at last left out.
    const peg = own(base.intersect(without(block(plug, floor + end, high)))), span = top - low + depth;
    // Only what was a closed solid as it was cut can be asked to stay one.
    const strict = sealed(stitched(mesh));
    let fit: { hole: Manifold; made: Manifold } | null = null;
    // The rest around the hole has to stay a closed solid too: where two pieces of the slant leave a wall without thickness between
    // them, the slant is made shorter as well. Only what is closed before the hole is cut can be asked to stay so.
    let near: Manifold | null | undefined;
    const holds = (hole: Manifold): boolean => {
      if (!fine) return true;
      if (near === undefined) {
        const { min, max } = hole.boundingBox(), box = own(own(engine.Manifold.cube(max.map((q, k) => q - min[k]! + 2) as Vec3)).translate(min.map((q) => q - 1) as Vec3)), piece = own(base.intersect(box));
        near = sealed(stitched(read(tidy(piece)))) ? piece : null;
      }
      return !near || sealed(stitched(read(tidy(own(near.subtract(hole))))));
    };
    for (let reach = far; !fit; reach = reach > 0.1 ? reach / 2 : 0) {
      const slabs: Manifold[] = [], cleared: Manifold[] = [];
      if (reach > 0) {
        const wedge = slantOf(engine, own, mesh, inside, [u, v, w], plug, reach, high - low + 1, sizes.gapMm, sizes.ledgeMm), over = block(ring, low - reach - 2 * sizes.gapMm - 0.5, high);
        if (!wedge || own(own(own(wedge.rest.intersect(over)).translate(w.map((q) => -sizes.behindMm * q) as Vec3)).subtract(M)).volume() > 0.02) continue;
        const column = own(base.intersect(without(over)));
        slabs.push(own(column.intersect(wedge.object)));
        cleared.push(own(column.intersect(wedge.rest)));
      }
      const hole = cleared.length ? own(engine.Manifold.union([straight, ...cleared])) : straight;
      const bodies = bodiesOf(own, own(engine.Manifold.union([o.now, peg, ...slabs]))).sort((a, b) => b.volume() - a.volume()), made = bodies[0]!;
      // The body kept has to be the part with its connector on: none of the part may be left behind in a piece that comes loose (a peg
      // larger than a thin part, standing apart from it, would otherwise be kept instead of the part).
      const was = o.now.volume(), lost = own(o.now.subtract(made)).volume();
      if (!Number.isFinite(lost) || lost > Math.min(0.05 + 0.005 * was, 0.1 * was)) {
        heldBack();
        return { connector: null, why: 'unsafe', supportMm3: null };
      }
      const closed = !strict || sealed(stitched(read(tidy(made), o.tag)));
      if (closed && (!reach || holds(hole))) fit = { hole, made };
      else if (!reach) return { connector: null, why: 'unsafe', supportMm3: null };
    }
    const { hole, made } = fit;
    if (rooms.some((r) => own(r.intersect(hole)).volume() > 0)) return { connector: null, why: 'no-room', supportMm3: null };
    // It has to go in: pulled straight out, step by step, it may meet nothing of the rest.
    const after = own(base.subtract(hole));
    for (let d = 0.5; d < 2 * span; d *= 2) if (own(own(made.translate(w.map((q) => d * q) as Vec3)).intersect(after)).volume() > 0.02) return { connector: null, why: 'held', supportMm3: null };
    rooms.push(hole);
    o.now = made;
    const down = w.map((q) => -q) as Vec3;
    return { connector: { kind, areaMm2: plug.area(), depthMm: depth - end, holeMm: depth, share: plug.area() / face.area(), down }, why: null, supportMm3: wayOf(read(made, o.tag), down, sizes).supportMm3 };
  };
  // No part is left without something to stand on while there is a way (owner, 2026-12-21: support is hard to take off a small thin part):
  // what got nothing from its shape gets a seat after all, as thick as the curve of the body makes it.
  joined = objects.map((o) => { const got = usual(o); return (!got.connector && sizes.kind === 'auto' && seatFor(o, true)) || got; });
  } finally {
    for (const c of flat) c.delete();
  }
  if (rooms.length) base = own(base.subtract(own(engine.Manifold.union(rooms))));
  // An object with a seat is no longer as it was cut.
  unfilled = Math.max(0, unfilled - objects.filter((o) => o.left && o.seated).length);

  /* ---- the parts again ---- */
  const seatedPart = (i: number): boolean => objects.some((o) => o.part === i && o.seated);
  const done = parts.map((p, i): CleanPart => {
    const mine = objects.flatMap((o, k) => (o.part === i ? [k] : []));
    const changed = i === rest ? base !== B0 : p.chosen ? mine.some((k) => objects[k]!.now !== objects[k]!.was) : !!others[i];
    // Bodies of one part that came to touch, once filled, are one solid: side by side in a file they would share edges.
    // Only what was a closed solid as it was cut can be asked to stay one: a part that the cut left with a flaw is handed on as before.
    const was = changed && sealed(stitched(p.mesh)), raw = !changed ? p.mesh : i === rest ? read(tidy(base)) : p.chosen ? (mine.length === 1 ? read(tidy(objects[mine[0]!]!.now), objects[mine[0]!]!.tag) : read(tidy(own(engine.Manifold.union(mine.map((k) => objects[k]!.now)))), [...new Set(mine.map((k) => objects[k]!.tag))])) : read(tidy(others[i]!.solid), others[i]!.tag), closed = was ? stitched(raw) : raw;
    // What the rest gained reaches the skin of the model along the seam, and there it comes with the skin as the model had it: that
    // of the object. The rest shows none of an object's skin that it did not show as it was cut (cleanup 2).
    const mesh = changed && fine && i === rest ? ownSkin(closed, p.mesh, parts.filter((q) => q.chosen).map((q) => q.mesh)) : closed;
    if (changed) {
      const check = checkMesh(engine, mesh), at = check.ready ? (was ? unsealedAt(mesh) : null) : (check.issues[0]?.at[0] ?? null);
      if (!check.ready || at) {
        if (p.chosen) throw new PartFailed(i, seatedPart(i));
        // Of the rest: the object nearest to where it is wrong, the smallest of those around that place.
        const near = at && objects.map((o, k) => ({ k, box: o.was.boundingBox() })).filter(({ box }) => at.every((q, j) => q >= box.min[j]! - 2 && q <= box.max[j]! + 2)).sort((a, b) => objects[a.k]!.volume - objects[b.k]!.volume)[0];
        throw new PartFailed(near ? objects[near.k]!.part : null, !!near && seatedPart(objects[near.k]!.part));
      }
    }
    const list = mine.flatMap((k) => (joined[k]!.connector ? [joined[k]!.connector] : []));
    // One way up for the whole part: several bodies with a connector each are printed as they lie together.
    const sum = list.reduce((d, c) => d.map((q, k) => q + c.areaMm2 * c.down[k]!) as Vec3, [0, 0, 0] as Vec3), length = Math.hypot(...sum), down = length > 0 ? (sum.map((q) => q / length) as Vec3) : null;
    return {
      mesh, chosen: p.chosen, volumeMm3: changed ? volume(mesh) : p.volumeMm3, connectors: list,
      filled: i === rest ? objects.some((o) => o.filled) : mine.some((k) => objects[k]!.filled),
      why: p.chosen && !list.length ? (leave.has(i) ? 'unsafe' : (joined[mine[0]!]?.why ?? 'small')) : null,
      supportMm3: down ? (list.length === 1 ? joined[mine.find((k) => joined[k]!.connector)!]!.supportMm3 : wayOf(mesh, down, sizes).supportMm3) : null, down,
    };
  });
  if (done.some((p) => !(p.volumeMm3 > 0))) throw new MeshError('cut-failed', 'Filling and connecting would leave nothing of a part.');

  /* ---- no two parts in one place ---- */
  // Filling and connecting may not put two parts in space the two did not share as they were cut: then they would not go together.
  // What they shared as cut (a film of rounding where the model's own shells meet) stays as it was. The parts as they are handed on
  // are measured (tidied, as in the file), and only a pair of which one was changed, only where their boxes meet.
  const asCut = new Map<number, Manifold | null>(), now = new Map<number, Manifold | null>();
  const solidAt = (store: Map<number, Manifold | null>, i: number, m: Local): Manifold | null => {
    if (!store.has(i)) {
      try {
        store.set(i, solidOf(engine, own, m, []));
      } catch (e) {
        if (isFatal(e)) throw e;
        store.set(i, null); // a part that the cut left with a flaw, and that was not touched here
      }
    }
    return store.get(i)!;
  };
  const touched = parts.map((p, i) => (i === rest ? base !== B0 : p.chosen ? objects.some((o) => o.part === i && o.now !== o.was) : !!others[i]));
  for (let i = 0; i < parts.length; i++) for (let k = i + 1; k < parts.length; k++) {
    if (!touched[i] && !touched[k]) continue;
    const a = solidAt(now, i, done[i]!.mesh), b = solidAt(now, k, done[k]!.mesh);
    if (!a || !b || !meet(a.boundingBox(), b.boundingBox())) continue;
    const most = Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(done[i]!.volumeMm3, done[k]!.volumeMm3));
    if (newlyShared(own, a, b, [[solidAt(asCut, i, parts[i]!.mesh), solidAt(asCut, k, parts[k]!.mesh)]]) <= most) continue;
    // The smaller of the two that can still be left as it was cut is to blame; when neither can, this try as a whole.
    const blame = [i, k].filter((q) => parts[q]!.chosen && !leave.has(q)).sort((a, b) => done[a]!.volumeMm3 - done[b]!.volumeMm3)[0];
    throw new PartFailed(blame ?? null, blame !== undefined && seatedPart(blame));
  }
  /* ---- no part comes apart ---- */
  // A connector or a fill may not cut a part into more pieces than it was as cut: a ring left loose around a plug is a piece of its own.
  const lumps = (m: Manifold | null): number => (m ? m.decompose().map(own).filter((q) => q.volume() > 0 && 2 * q.volume() > FILM_MM * q.surfaceArea()).length : 0);
  // A part that was whole counts as at least one body: a thin part (a plate under the film limit) that a connector thickens is
  // still one piece, not a new one.
  const bodiesBefore = (i: number): number => { const m = solidAt(asCut, i, parts[i]!.mesh); return m && m.volume() > 0 ? Math.max(1, lumps(m)) : 0; };
  for (let i = 0; i < parts.length; i++) {
    if (!touched[i] || lumps(solidAt(now, i, done[i]!.mesh)) <= bodiesBefore(i)) continue;
    throw new PartFailed(parts[i]!.chosen && !leave.has(i) ? i : null, false, true);
  }
  return { parts: done, unfilled, failed: null, safer: false };
}

/**
 * The slant between a connector and the edge of its face: all around the connector, from `far` below the face at its wall, out and up at 45
 * degrees (seen along the way out) until it meets the face. So the object rests on nothing but its connector and still needs no support.
 * `object`: what the object gains of the rest. `rest`: what the rest loses: the same where the slant ends, deeper by the gap further in.
 */
function slantOf(engine: Engine, own: Own, { positions: p, indices: x, source }: Local, inside: (m: TriMesh, t: number) => boolean, [u, v, w]: [Vec3, Vec3, Vec3], plug: CrossSection, far: number, high: number, gapMm: number, ledgeMm: number): { object: Manifold; rest: Manifold } | null {
  const mesh = { positions: p, indices: x }, on = (i: number, a: Vec3): number => p[3 * i]! * a[0] + p[3 * i + 1]! * a[1] + p[3 * i + 2]! * a[2];
  // The face as seen along the way out: for a place on it, how high it lies there.
  const flat: number[] = [];
  source.forEach((s, t) => {
    if (s !== -1 || !inside(mesh, t)) return;
    for (let k = 0; k < 3; k++) flat.push(on(x[3 * t + k]!, u), on(x[3 * t + k]!, v), on(x[3 * t + k]!, w));
  });
  const heightAt = (a: number, b: number): number | null => {
    let best: number | null = null;
    for (let i = 0; i < flat.length; i += 9) {
      const ax = flat[i]!, ay = flat[i + 1]!, ux = flat[i + 3]! - ax, uy = flat[i + 4]! - ay, vx = flat[i + 6]! - ax, vy = flat[i + 7]! - ay, d = ux * vy - uy * vx;
      if (!d) continue;
      const g = ((a - ax) * vy - (b - ay) * vx) / d, h = (ux * (b - ay) - uy * (a - ax)) / d;
      if (g < -1e-6 || h < -1e-6 || g + h > 1 + 1e-6) continue;
      const z = flat[i + 2]! + g * (flat[i + 5]! - flat[i + 2]!) + h * (flat[i + 8]! - flat[i + 2]!);
      if (best === null || z < best) best = z;
    }
    return best;
  };
  const slope = gapMm * Math.SQRT2, ledge = Math.min(ledgeMm, far), least = 0.02;
  const lean: [number, number][] = [[-least, -far - least], [far, 0], [far, high], [-least, high]];
  const back: [number, number][] = [[-least, -far - slope - least], [far - ledge, -ledge - slope], [far, 0], [far, high], [-least, high]];
  const object: Manifold[] = [], rest: Manifold[] = [];
  for (const outline of plug.toPolygons()) {
    // Points all along the wall, near enough to each other to follow the face, each with the way out of the connector.
    const points: { at: [number, number]; out: [number, number]; h: number }[] = [];
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length]!, [zx, zy] = outline[(i + outline.length - 1) % outline.length]!, l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(l / 0.5));
      if (!l) return;
      const mine: [number, number] = [(by - ay) / l, -(bx - ax) / l], lz = Math.hypot(ax - zx, ay - zy) || 1, corner: [number, number] = [mine[0] + (ay - zy) / lz, mine[1] - (ax - zx) / lz], lc = Math.hypot(...corner);
      for (let k = 0; k < n; k++) {
        const at: [number, number] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n], h = heightAt(...at);
        if (h !== null) points.push({ at, out: k || lc < 0.3 ? mine : [corner[0] / lc, corner[1] / lc], h });
      }
    });
    const section = ({ at, out, h }: (typeof points)[number], profile: [number, number][]): Vec3[] => profile.map(([by, up]) => [0, 1, 2].map((k) => (at[0] + by * out[0]) * u[k]! + (at[1] + by * out[1]) * v[k]! + (h + up) * w[k]!) as Vec3);
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length]!;
      if (a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 1.5) return; // a stretch of wall under no face
      // Both or neither: the room in the rest always goes with what the object gains.
      try {
        const mine = own(engine.Manifold.hull([...section(a, lean), ...section(b, lean)])), its = own(engine.Manifold.hull([...section(a, back), ...section(b, back)]));
        if (mine.volume() > 0 && its.volume() > 0) {
          object.push(mine);
          rest.push(its);
        }
      } catch (e) {
        if (isFatal(e)) throw e;
        /* two points at one place */
      }
    });
  }
  return object.length ? { object: own(engine.Manifold.union(object)), rest: own(engine.Manifold.union(rest)) } : null;
}

/** The section of a connector inside `room`. `auto`: what does not fit becomes a plug; else null. */
function sectionOf(engine: Engine, keep: (c: CrossSection) => CrossSection, room: CrossSection, kind: Exclude<ConnectorKind, 'auto' | 'none'>, { widthsMm }: CleanSizes, auto: boolean): { kind: Exclude<ConnectorKind, 'auto' | 'none'>; section: CrossSection; widthMm: number } | null {
  const plug = { kind: 'plug' as const, section: room, widthMm: 0 };
  if (kind === 'plug') return plug;
  // Its long axis, from how its outline is spread.
  const points = room.toPolygons().flat();
  let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
  for (const [a, b] of points) {
    mx += a / points.length;
    my += b / points.length;
  }
  for (const [a, b] of points) {
    xx += (a - mx) * (a - mx);
    xy += (a - mx) * (b - my);
    yy += (b - my) * (b - my);
  }
  const deg = (Math.atan2(2 * xy, xx - yy) / 2) * (180 / Math.PI), turned = keep(room.rotate(-deg)), { min, max } = turned.bounds(), long = max[0]! - min[0]!, wide = max[1]! - min[1]!;
  const rect = (w: number, h: number, cx: number, cy: number): CrossSection => keep(keep(engine.CrossSection.square([w, h], true)).translate([cx, cy]));
  if (kind === 'bars') {
    if (auto && long < LONG * wide) return plug;
    // Along its length, a third of its width, in pieces short enough to follow a bend.
    const across = Math.max(Math.min(2, wide), wide / 3), n = Math.max(1, Math.min(4, Math.round(long / Math.max(12, 2.5 * wide)))), between = across, each = (0.85 * long - (n - 1) * between) / n;
    if (!(each > 0)) return auto ? plug : null;
    const bars = Array.from({ length: n }, (_, i) => rect(each, across, (min[0]! + max[0]!) / 2 + (i - (n - 1) / 2) * (each + between), middleAt(keep, turned, (min[0]! + max[0]!) / 2 + (i - (n - 1) / 2) * (each + between), each, (min[1]! + max[1]!) / 2)));
    const section = keep(keep(keep(engine.CrossSection.union(bars)).rotate(deg)).intersect(room));
    return section.area() >= Math.min(4, 0.2 * room.area()) ? { kind, section, widthMm: across } : auto ? plug : null;
  }
  // A square peg in the middle of the face, the widest that lies wholly on it.
  let cx = 0, cy = 0, area = 0;
  for (const poly of turned.toPolygons()) for (let i = 0; i < poly.length; i++) {
    const [a, b] = poly[i]!, [c, d] = poly[(i + 1) % poly.length]!, f = a * d - c * b;
    area += f / 2;
    cx += ((a + c) * f) / 6;
    cy += ((b + d) * f) / 6;
  }
  if (!area) return auto ? plug : null;
  for (const width of widthsMm) {
    const square = rect(width, width, cx / area, cy / area);
    if (keep(square.subtract(turned)).area() < 1e-3 * width * width) return { kind, section: keep(square.rotate(deg)), widthMm: width };
  }
  return auto ? plug : null;
}

/** The middle of a shape across, where a piece of it along x lies. */
function middleAt(keep: (c: CrossSection) => CrossSection, shape: CrossSection, x: number, long: number, usual: number): number {
  const piece = keep(shape.intersect([[[x - long / 2, -1e6], [x + long / 2, -1e6], [x + long / 2, 1e6], [x - long / 2, 1e6]]]));
  if (piece.isEmpty()) return usual;
  const { min, max } = piece.bounds();
  return (min[1]! + max[1]!) / 2;
}

/** Whether two boxes have room in common. */
/**
 * Space two solids share that was not shared before: by no pair of `before` (solids that may be missing, or not meet). The place
 * itself is compared, not how much: a new collision is found also where a film that was there went.
 */
function newlyShared(own: Own, a: Manifold, b: Manifold, before: readonly (readonly [Manifold | null, Manifold | null])[]): number {
  let s = own(a.intersect(b));
  if (s.isEmpty()) return 0;
  const box = s.boundingBox();
  for (const [p, q] of before) if (p && q && meet(boxOf(p), boxOf(q)) && meet(box, boxOf(p)) && meet(box, boxOf(q))) s = own(s.subtract(sharedOf(own, p, q)));
  return s.volume();
}
/** What two solids share, worked out once: the same pair of shells is held against many pairs of parts. */
const shared = new WeakMap<Manifold, WeakMap<Manifold, Manifold>>();
function sharedOf(own: Own, p: Manifold, q: Manifold): Manifold {
  let of = shared.get(p);
  if (!of) shared.set(p, (of = new WeakMap()));
  let s = of.get(q);
  if (!s) of.set(q, (s = own(p.intersect(q))));
  return s;
}

/** The box of a solid, asked of the library once: with many shells, asking again for every pair costs more than the check. */
const boxes = new WeakMap<Manifold, Box>();
type Box = { min: ArrayLike<number>; max: ArrayLike<number> };
function boxOf(s: Manifold): Box {
  let b = boxes.get(s);
  if (!b) boxes.set(s, (b = s.boundingBox()));
  return b;
}

/**
 * Do parts cut from `whole` lie in one another where the shells of `whole` did not, by more than rounding: then the cut made two parts
 * share space, and they would not go together. Where shells of the model already met or overlapped (a film of rounding where painted
 * pieces touch) is as it was, and not the cut's doing: the check of the model on opening reports shells that do more than touch.
 * A part that cannot be made a solid cannot be measured, and is never taken as fine: that throws.
 */
/**
 * Does a part changed in place (`before` → `after`, such as an enhanced one) take up space of any of `others` that it did not take
 * before, by more than rounding: then it would no longer go together with them.
 */
export function growsInto(engine: Engine, before: Local, after: Local, others: readonly Local[]): boolean {
  return withSolids((own) => {
    const was = solidOf(engine, own, before, []), now = solidOf(engine, own, after, []), box = boxOf(now), size = now.volume();
    return others.some((o) => {
      const other = solidOf(engine, own, o, []);
      if (!meet(box, boxOf(other))) return false;
      return newlyShared(own, now, other, [[was, other]]) > Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(size, other.volume()));
    });
  });
}

export function overlapping(engine: Engine, whole: Local, parts: readonly Local[]): boolean {
  return withSolids((own) => {
    const solid = (m: Local): Manifold => {
      try {
        return solidOf(engine, own, m, []);
      } catch (e) {
        if (isFatal(e)) throw e; // the library itself: said as it is, so the app can start it again
        throw new MeshError('cut-failed', 'The parts could not be checked against each other. Split the model another way.');
      }
    };
    const shells = solid(whole).decompose().map(own), solids = parts.map(solid), before: [Manifold, Manifold][] = [];
    // Shells sorted along x, so each is only held against those whose boxes can reach it: many small shells stay quick.
    const order = shells.map((q, i) => ({ q, box: boxOf(q), i })).sort((a, b) => a.box.min[0]! - b.box.min[0]!);
    for (let i = 0; i < order.length; i++) for (let k = i + 1; k < order.length && order[k]!.box.min[0]! < order[i]!.box.max[0]!; k++) if (meet(order[i]!.box, order[k]!.box)) before.push([order[i]!.q, order[k]!.q]);
    // Each pair judged by itself, as after filling: slivers of rounding along many seams do not add up to a collision.
    const volumes = solids.map((q) => q.volume());
    for (let i = 0; i < solids.length; i++) for (let k = i + 1; k < solids.length; k++) {
      if (!meet(boxOf(solids[i]!), boxOf(solids[k]!))) continue;
      if (newlyShared(own, solids[i]!, solids[k]!, before) > Math.min(OVERLAP_MM3, OVERLAP_SHARE * Math.min(volumes[i]!, volumes[k]!))) return true;
    }
    return false;
  });
}

function meet(a: { min: ArrayLike<number>; max: ArrayLike<number> }, b: { min: ArrayLike<number>; max: ArrayLike<number> }): boolean {
  return [0, 1, 2].every((k) => a.min[k]! < b.max[k]! && b.min[k]! < a.max[k]!);
}

/** The bodies of a solid, each for itself; all in one when it has hollow spaces, which belong to the body around them. */
function bodiesOf(own: Own, m: Manifold): Manifold[] {
  const all = m.decompose().map(own);
  return all.some((q) => q.volume() < 0) ? [m] : all;
}

/** The way an object leaves the rest: away from the faces that this cut made on it. Null when they face every way alike, or there are none. */
function wayFrom(mesh: Local, inside: (m: TriMesh, t: number) => boolean): Vec3 | null {
  const { positions: p, indices: x, source } = mesh, sum: Vec3 = [0, 0, 0];
  let all = 0;
  for (let t = 0; t < source.length; t++) {
    if (source[t] !== -1 || !inside(mesh, t)) continue;
    const a = 3 * x[3 * t]!, b = 3 * x[3 * t + 1]!, c = 3 * x[3 * t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n: Vec3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let k = 0; k < 3; k++) sum[k]! -= n[k]!;
    all += Math.hypot(...n);
  }
  const l = Math.hypot(...sum);
  return l > 0.02 * all ? (sum.map((q) => q / l) as Vec3) : null;
}

/**
 * A part as it will be once saved: points that lie at one place (as numbers of a file are that) are one point, and what that leaves
 * without size goes: triangles with two corners at one place, and pairs of triangles that lie back to back on the same three points.
 * `caps`: triangles without size along a seam go too, where the part is not closed otherwise (`uncapped`; cleanup 2).
 */
function stitch(mesh: Local, caps: boolean): Local {
  const { positions: p, indices: x, source } = mesh, at = new Map<string, number>(), id = new Uint32Array(p.length / 3), points: number[] = [];
  for (let i = 0; i < id.length; i++) {
    const key = `${p[3 * i]},${p[3 * i + 1]},${p[3 * i + 2]}`;
    let to = at.get(key);
    if (to === undefined) {
      to = at.size;
      at.set(key, to);
      points.push(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
    }
    id[i] = to;
  }
  const n = at.size, faces = new Map<string, number[]>(), gone = new Uint8Array(source.length);
  for (let t = 0; t < source.length; t++) {
    const [a, b, c] = [id[x[3 * t]!]!, id[x[3 * t + 1]!]!, id[x[3 * t + 2]!]!];
    if (a === b || b === c || c === a) gone[t] = 1;
    else {
      const key = [a, b, c].sort((q, r) => q - r).join(','), list = faces.get(key);
      if (list) list.push(t);
      else faces.set(key, [t]);
    }
  }
  // Back to back: the same three points, one turning each way.
  const turn = (t: number): boolean => { const [a, b, c] = [id[x[3 * t]!]!, id[x[3 * t + 1]!]!, id[x[3 * t + 2]!]!], low = Math.min(a, b, c); return (low === a ? b < c : low === b ? c < a : a < b); };
  for (const list of faces.values()) if (list.length === 2 && turn(list[0]!) !== turn(list[1]!)) gone[list[0]!] = gone[list[1]!] = 1;
  // A closed sheet without thickness, which only shows once its points are one: it goes too.
  const group = Int32Array.from(source.keys()), top = (t: number): number => { while (group[t] !== t) t = group[t] = group[group[t]!]!; return t; }, by = new Map<number, number>();
  for (let t = 0; t < source.length; t++) {
    if (gone[t]) continue;
    for (let k = 0; k < 3; k++) {
      const a = id[x[3 * t + k]!]!, b = id[x[3 * t + (k + 1) % 3]!]!, key = Math.min(a, b) * n + Math.max(a, b), other = by.get(key);
      if (other === undefined) by.set(key, t);
      else group[top(t)] = top(other);
    }
  }
  const size = new Map<number, [number, number]>();
  for (let t = 0; t < source.length; t++) {
    if (gone[t]) continue;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], sum = size.get(top(t)) ?? [0, 0];
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    sum[0] += (p[a]! * nx + p[a + 1]! * ny + p[a + 2]! * nz) / 6;
    sum[1] += Math.hypot(nx, ny, nz) / 2;
    size.set(top(t), sum);
  }
  for (let t = 0; t < source.length; t++) {
    const [v, area] = size.get(top(t)) ?? [1, 0];
    if (!gone[t] && isFilm(v, area)) gone[t] = 1;
  }
  if (n === id.length && !gone.includes(1)) return mesh;
  const keep = [...source.keys()].filter((t) => !gone[t]);
  const made = { positions: Float32Array.from(points), indices: Uint32Array.from(keep.flatMap((t) => [id[x[3 * t]!]!, id[x[3 * t + 1]!]!, id[x[3 * t + 2]!]!])), source: Int32Array.from(keep, (t) => source[t]!) };
  return (caps && uncapped(made)) || made;
}

/**
 * A part made anew, showing only skin of its own: a triangle that is shown as one that `asCut` (the part as it was cut) did not show
 * and one of `others` did, is shown as the skin of `asCut` nearest to it instead. The same mesh when there is none such.
 */
function ownSkin(mesh: Local, asCut: Local, others: readonly Local[]): Local {
  const mine = new Set<number>(), theirs = new Set<number>();
  for (const s of asCut.source) if (s >= 0) mine.add(s);
  for (const o of others) for (const s of o.source) if (s >= 0 && !mine.has(s)) theirs.add(s);
  if (!mesh.source.some((s) => theirs.has(s))) return mesh;
  const from = [...asCut.source.keys()].filter((t) => asCut.source[t]! >= 0);
  if (!from.length) return mesh;
  const { positions: q, indices: y } = asCut, tree = new TriTree(q, Uint32Array.from(from.flatMap((t) => [y[3 * t]!, y[3 * t + 1]!, y[3 * t + 2]!]))), { positions: p, indices: x } = mesh;
  const source = mesh.source.map((s, t) => {
    if (!theirs.has(s)) return s;
    const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!], cx = (p[a]! + p[b]! + p[c]!) / 3, cy = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, cz = (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3;
    const far = tree.nearest(cx, cy, cz), reach = far * (1 + 1e-6) + 1e-6;
    let best = -1, least = Infinity;
    tree.query(cx - reach, cy - reach, cz - reach, cx + reach, cy + reach, cz + reach, (i) => {
      const o = from[i]!, d = toTriangle(q, 3 * y[3 * o]!, 3 * y[3 * o + 1]!, 3 * y[3 * o + 2]!, cx, cy, cz);
      if (d < least || (d === least && o < best)) [best, least] = [o, d];
    });
    return best < 0 ? s : asCut.source[best]!;
  });
  return { ...mesh, source };
}

/** Points nearer than this are at one place, and a triangle lower than this over its longest side has its three on one line: what rounding leaves, mm. */
const CAP_MM = 1e-4;

/**
 * Where points that were apart came to lie at one place or on one line, as rounding leaves them along a seam, the triangles between them
 * have no size: such a triangle lies with its longest side on its two others, and so on the sides of the triangles next to it. By where
 * its points are, the part is not closed there. Points at one place become one; a triangle without size goes, and the triangle across its
 * longest side is divided at the point between. Null when the part is closed as it is, or would not be closed after this.
 *
 * Only shells that are not closed are worked on. A shell that is closed by itself stays triangle for triangle, however thin: a hollow
 * the part is meant to keep (`HOLLOW_MM3`) may be thinner than `CAP_MM`, and its two sides would become one and go. And whatever was
 * worked on, every such hollow has to be there after: null when one would be lost.
 */
function uncapped(mesh: Local): Local | null {
  if (sealed(mesh)) return null;
  const { shell, shells, open, nonManifold, flipped } = edges(mesh.indices), faulty = new Uint8Array(shells);
  for (const h of [...open, ...nonManifold, ...flipped]) faulty[shell[Math.floor(h / 3)]!] = 1;
  // Not closed for a reason that no edge shows: then nothing can be said to be sound.
  if (!faulty.includes(1)) faulty.fill(1);
  const mend = (t: number): boolean => faulty[shell[t]!] === 1;
  const { positions: p } = mesh, n = p.length / 3, far = (a: number, b: number): number => Math.hypot(p[3 * a]! - p[3 * b]!, p[3 * a + 1]! - p[3 * b + 1]!, p[3 * a + 2]! - p[3 * b + 2]!);
  const one = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (one[i] !== i) i = one[i] = one[one[i]!]!; return i; };
  for (let i = 0; i < mesh.indices.length; i += 3) for (let k = 0; mend(i / 3) && k < 3; k++) {
    const a = top(mesh.indices[i + k]!), b = top(mesh.indices[i + ((k + 1) % 3)]!);
    if (a !== b && far(a, b) < CAP_MM) one[Math.max(a, b)] = Math.min(a, b);
  }
  // A sound shell keeps its own points, also one that a point of a faulty shell came to lie on.
  const x = Array.from(mesh.indices, (v, i) => (mend(Math.floor(i / 3)) ? top(v) : v)), from = Array.from(mesh.source), sound = from.map((_, t) => !mend(t)), alive = from.map((_, t) => x[3 * t] !== x[3 * t + 1] && x[3 * t + 1] !== x[3 * t + 2] && x[3 * t + 2] !== x[3 * t]), at = new Map<number, number>();
  const sides = (t: number, each: (key: number) => void): void => { for (let k = 0; k < 3; k++) each(x[3 * t + k]! * n + x[3 * t + ((k + 1) % 3)]!); };
  const drop = (t: number): void => { alive[t] = false; sides(t, (key) => { if (at.get(key) === t) at.delete(key); }); };
  /** Takes a triangle in, unless it lies back to back with one that is there: then both go. */
  const put = (t: number): void => {
    const back = at.get(x[3 * t + 1]! * n + x[3 * t]!);
    if (back !== undefined && alive[back] && [0, 1, 2].some((k) => x[3 * back + k] === x[3 * t + 2])) {
      drop(back);
      alive[t] = false;
    } else sides(t, (key) => at.set(key, t));
  };
  for (let t = 0; t < from.length; t++) if (alive[t] && !sound[t]) put(t);
  // What dividing makes is looked at again: it can lie on the same line. Never more often than there are triangles to begin with.
  for (let t = 0, most = 2 * from.length; t < from.length && t < most; t++) {
    if (!alive[t] || sound[t]) continue;
    let long = 0, k = 0;
    for (let i = 0; i < 3; i++) {
      const l = far(x[3 * t + i]!, x[3 * t + ((i + 1) % 3)]!);
      if (l > long) [long, k] = [l, i];
    }
    const a = x[3 * t + k]!, b = x[3 * t + ((k + 1) % 3)]!, c = x[3 * t + ((k + 2) % 3)]!;
    if (2 * triangleArea(p, Uint32Array.of(a, b, c), 0) >= CAP_MM * long) continue;
    const u = at.get(b * n + a);
    if (u === undefined || u === t || !alive[u]) continue;
    const i = [0, 1, 2].find((q) => x[3 * u + q] === b && x[3 * u + ((q + 1) % 3)] === a);
    if (i === undefined) continue;
    const d = x[3 * u + ((i + 2) % 3)]!;
    drop(t);
    drop(u);
    // Back to back with the triangle across: both go.
    if (d === c) continue;
    for (const corners of [[b, c, d], [c, a, d]]) {
      x.push(...corners);
      from.push(from[u]!);
      alive.push(true);
      put(from.length - 1);
    }
  }
  const keep = from.flatMap((_, t) => (alive[t] ? [t] : [])), made = { positions: p, indices: Uint32Array.from(keep.flatMap((t) => x.slice(3 * t, 3 * t + 3))), source: Int32Array.from(keep, (t) => from[t]!) };
  if (!sealed(made)) return null;
  const [were, space] = hollowsOf(mesh), [are, left] = hollowsOf(made);
  return are >= were && left <= (1 - SAME) * space ? made : null;
}

/** The hollows of a part that are meant to stay (`HOLLOW_MM3`): how many, and their space together (below zero), mm3. */
function hollowsOf(mesh: TriMesh): [number, number] {
  const { shell, shells } = edges(mesh.indices), space = volumes(mesh, shell, shells).filter((q) => q < -HOLLOW_MM3);
  return [space.length, space.reduce((sum, q) => sum + q, 0)];
}

/**
 * Whether a part is still a closed solid once it is saved: an STL keeps only where the corners of each triangle are, so points at one
 * place become one point. No triangle may have two corners at one place, and every edge must be used once each way.
 */
export function sealed(mesh: TriMesh): boolean {
  return !unsealedAt(mesh);
}

/** Where a part is not a closed solid by where its points are (see `sealed`), or null when it is one. */
function unsealedAt(mesh: TriMesh): Vec3 | null {
  // Points joined by their exact place, as an STL joins them (weld treats -0 as 0, as the file's text would).
  const w = weld({ positions: mesh.positions, indices: mesh.indices }), at = (v: number): Vec3 => [w.positions[3 * v]!, w.positions[3 * v + 1]!, w.positions[3 * v + 2]!];
  if (w.indices.length !== mesh.indices.length) {
    // A triangle whose corners meet: the first one dropped.
    let t = 0;
    while (t < w.source.length && w.source[t] === t) t++;
    const v = mesh.indices[3 * t]!;
    return [mesh.positions[3 * v]!, mesh.positions[3 * v + 1]!, mesh.positions[3 * v + 2]!];
  }
  const e = edges(w.indices), h = e.open[0] ?? e.nonManifold[0] ?? e.flipped[0];
  return h === undefined ? null : at(w.indices[h]!);
}

/** Without closed shells that have no thickness: what rounding leaves where two faces lie on each other. */
function withoutFilms(mesh: Local): Local {
  const { shell, shells } = edges(mesh.indices);
  if (shells < 2) return mesh;
  const space = volumes(mesh, shell, shells), area = new Float64Array(shells);
  for (let t = 0; t < mesh.source.length; t++) area[shell[t]!]! += triangleArea(mesh.positions, mesh.indices, t);
  if (space.every((q, i) => !isFilm(q, area[i]!))) return mesh;
  const stays = (t: number): boolean => !isFilm(space[shell[t]!]!, area[shell[t]!]!);
  return connect({ positions: mesh.positions, indices: mesh.indices.filter((_, i) => stays(Math.floor(i / 3))), source: mesh.source.filter((_, t) => stays(t)) });
}

/** A solid whose triangles stay recognisable through what is done with it (`readTagged`). */
export function solidOf(engine: Engine, own: Own, m: Local, tags: Tag[]): Manifold {
  const id = engine.Manifold.reserveIDs(1);
  tags.push({ id, source: m.source });
  return own(new engine.Manifold(new engine.Mesh64({
    numProp: 3, vertProperties: Float64Array.from(m.positions), triVerts: m.indices, runIndex: new Uint32Array([0, m.indices.length]), runOriginalID: new Uint32Array([id]),
    faceID: Uint32Array.from({ length: m.indices.length / 3 }, (_, t) => t), // keeps every triangle recognisable
  })));
}
/** Triangles of a solid, each with what the triangle it came from was; -1 on faces made here. */
export function readTagged(solid: Manifold, tags: readonly Tag[]): Local {
  const m = solid.getMesh64(), source = new Int32Array(m.triVerts.length / 3).fill(-1);
  for (let r = 0; r < m.runOriginalID.length; r++) {
    const from = tags.find((t) => t.id === m.runOriginalID[r])?.source;
    if (from) for (let t = m.runIndex[r]! / 3; t < m.runIndex[r + 1]! / 3; t++) source[t] = from[m.faceID[t]!]!;
  }
  return withoutFilms(connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts, source }));
}
