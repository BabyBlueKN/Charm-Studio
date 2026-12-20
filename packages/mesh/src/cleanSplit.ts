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
import { concat, type Local, type Own } from './cut';
import { wayOut } from './choice';
import { withSolids, type Engine } from './engine';
import type { ObjectPart } from './object';
import { findScars, repairPart } from './repair';
import { connect, edges, triangleArea, volume, volumes } from './topology';
import { TriTree } from './tree';
import { MeshError, type TriMesh, type Vec3 } from './types';
import { wayOf } from './wayUp';

export type ConnectorKind = 'auto' | 'plug' | 'bars' | 'peg' | 'none';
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
}
/** Why an object has no connector: it is too small, there is no room behind it, it is held from all around, or none was asked for. */
export type NoConnector = 'small' | 'no-room' | 'held' | 'off';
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
}
export interface CleanSplit {
  /** In the order they came in. */
  parts: CleanPart[];
  /** Objects that were left as they were cut, because filling under them would have taken most of them. */
  unfilled: number;
  /** Why nothing was changed at all, in words for the user. */
  failed: string | null;
}

/** Around the edge of a face this much stays as it is, so that the seam outside is tight, mm. */
const LEDGE_MM = 0.2;
/** Material that stays behind a connector, mm. */
const BEHIND_MM = 0.8;
/** A face lies on one made by an earlier cut when it is this near to it, mm. */
const INSIDE_MM = 0.01;
/** Pieces thinner than this on average are rounding, mm. */
const FILM_MM = 0.02;
/** An object that would keep less than this share is left as it was cut. */
const LEAST_KEPT = 0.5;
/** Longer than this many times its width, a face gets rectangles. */
const LONG = 2.2;
/** Sticking out this many times the size of its face, an object gets a peg. */
const FAR = 1.5;
/** A connector and its slant stay this far inside the edge of the face, so that they never run along the skin of the model, mm. */
const EDGE_MM = 0.02;
/**
 * How long a connector is: short, because every wall of it and of its hole is filament that printing in one piece would not need. It only
 * has to place the part and to carry it on the plate; glue holds it. A peg is as long as it is wide, up to the most. Mm.
 */
const USUAL_DEEP_MM = 2, MOST_DEEP_MM = 4;
/** How much narrower a connector is tried when it has no room, mm. */
const INSETS_MM = [0, 0.5, 1, 2, 3.5] as const;
/** The shallowest connector that still holds, mm. */
const LEAST_DEEP_MM = 1;

export interface Tag { id: number; source: Int32Array }

/** `whole`: the part that was cut. `parts`: what `cutObject` or `cutColours` made of it. Never throws for a shape it cannot do: then the parts come back as they were. */
export function cleanSplit(engine: Engine, whole: Local, parts: readonly ObjectPart[], sizes: CleanSizes, colours?: Uint8Array | null): CleanSplit {
  const plain = (failed: string | null): CleanSplit => ({ parts: parts.map((p) => ({ ...p, filled: false, connectors: [], why: p.chosen ? 'off' : null, supportMm3: null })), unfilled: 0, failed });
  if (!sizes.fill && sizes.kind === 'none') return plain(null);
  try {
    return withSolids((own) => clean(engine, own, whole, parts, sizes, colours));
  } catch (e) {
    if (!(e instanceof MeshError)) throw e;
    return plain(e.message);
  }
}

function clean(engine: Engine, own: Own, whole: Local, parts: readonly ObjectPart[], sizes: CleanSizes, colours?: Uint8Array | null): CleanSplit {
  const tags: Tag[] = [], solid = (m: Local): Manifold => solidOf(engine, own, m, tags), tagged = (m: Local): [Manifold, Tag] => [solid(m), tags.at(-1)!];
  // The rest shows what it was made of. Another part only its own skin: what it took from the rest is a face made by the cut.
  const read = (s: Manifold, only?: Tag): Local => readTagged(s, only ? [only] : tags);
  const rest = parts.reduce((b, p, i) => (!p.chosen && (b < 0 || p.volumeMm3 > parts[b]!.volumeMm3) ? i : b), -1);
  if (rest < 0 || !parts.some((p) => p.chosen)) throw new MeshError('cut-failed', 'There is nothing to fill here.');
  // A face made by this cut lies inside the model. One made by an earlier cut lies on a face that the model had already.
  const old = whole.indices.filter((_, i) => whole.source[Math.floor(i / 3)] === -1), before = old.length ? new TriTree(whole.positions, old) : null, inside = (m: TriMesh, t: number): boolean => {
    const c = [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
    return !before || before.nearest(...c, INSIDE_MM) === Infinity;
  };
  const M = solid(whole), B0 = solid(parts[rest]!.mesh);
  // Each body that was chosen is an object of its own: two eyes of one colour get a plug each.
  const objects = parts.flatMap((p, part) => {
    if (!p.chosen) return [];
    const [all, tag] = tagged(p.mesh);
    return all.decompose().map(own).filter((s) => s.volume() > 1e-3).map((s) => ({ part, tag, was: s, now: s, volume: s.volume(), filled: false }));
  });

  /* ---- fill: what the rest gains where objects sat ---- */
  let base = B0, unfilled = 0;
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
    const lumps: Manifold[] = [], gain = (places: number[]): void => {
      const made = own(own(solid(repairPart(engine, mesh, { aroundMm: sizes.aroundMm, places }, colours).mesh).intersect(M)).subtract(B0));
      for (const l of made.decompose().map(own)) if (2 * l.volume() > FILM_MM * l.surfaceArea()) lumps.push(l);
    };
    if (places.length) {
      try {
        gain(places);
      } catch (e) {
        if (!(e instanceof MeshError)) throw e;
        // One place that cannot be made whole does not stop the others.
        if (places.length > 1) for (const i of places) {
          try {
            gain([i]);
          } catch (e) {
            if (!(e instanceof MeshError)) throw e;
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
      if (lost[i]! > (1 - LEAST_KEPT) * o.volume) unfilled++;
      else o.filled = kept.some((l) => takes[lumps.indexOf(l)]![i]! > 0);
    });
    if (kept.length) base = own(engine.Manifold.union([B0, ...kept]));
  }

  /* ---- mate: every other part gives up what the rest gained ---- */
  if (base !== B0) for (const o of objects) {
    const left = own(o.was.subtract(base)).decompose().map(own).sort((a, b) => b.volume() - a.volume());
    if (!left.length || left[0]!.volume() < LEAST_KEPT * o.volume) throw new MeshError('cut-failed', 'Made whole, the rest would take most of an object.');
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

  /* ---- connectors ---- */
  const rooms: Manifold[] = [], flat: CrossSection[] = [], keep = (c: CrossSection): CrossSection => (flat.push(c), c);
  let joined: { connector: Connector | null; why: NoConnector | null; supportMm3: number | null }[];
  try {
  joined = objects.map((o): { connector: Connector | null; why: NoConnector | null; supportMm3: number | null } => {
    if (sizes.kind === 'none') return { connector: null, why: 'off', supportMm3: null };
    const mesh = read(o.now, o.tag), w = wayOut(mesh), { positions: p, indices: x } = mesh;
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
    const room = keep(keep(keep(face.offset(-LEDGE_MM - smooth, 'Round')).offset(smooth, 'Round')).simplify(0.02));
    if (room.isEmpty() || room.area() < 0.25 * face.area() || room.area() < 1) return { connector: null, why: 'small', supportMm3: null };
    const back = [...u, 0, ...v, 0, ...w, 0, 0, 0, 0, 1] as Parameters<Manifold['transform']>[0], end = Math.max(sizes.endGapMm, sizes.gapMm);
    const block = (c: CrossSection, from: number, to: number): Manifold => own(own(own(c.extrude(to - from)).translate([0, 0, from])).transform(back));
    // The largest connector that has the rest all around it. Where the skin falls away just outside the face, as beside a lip that was
    // left standing, one as wide as the face would come out through it: then a narrower one is tried.
    let fitted: { shape: NonNullable<ReturnType<typeof sectionOf>>; depth: number } | null = null, why: NoConnector = 'small';
    for (const inset of INSETS_MM) {
      const within = inset ? keep(room.offset(-inset, 'Round')) : room;
      if (within.isEmpty() || within.area() < 1) break;
      const shape = sectionOf(engine, keep, within, sizes.kind === 'auto' ? (top - low >= FAR * size ? 'peg' : 'bars') : sizes.kind, sizes, sizes.kind === 'auto');
      if (!shape) break;
      const fits = (depth: number): boolean => {
        const b = block(shape.section, low - depth - BEHIND_MM, low);
        return own(b.subtract(base)).volume() <= Math.max(0.05, 2e-3 * b.volume());
      };
      // The hole: as deep as the connector is long, and the end gap more.
      let depth = (shape.kind === 'peg' ? Math.min(shape.widthMm, MOST_DEEP_MM) : USUAL_DEEP_MM) + end;
      if (!fits(depth)) {
        let [yes, no] = [0, depth];
        while (no - yes > 0.25) [yes, no] = fits((yes + no) / 2) ? [(yes + no) / 2, no] : [yes, (yes + no) / 2];
        depth = Math.floor(4 * yes) / 4;
        if (depth - end < LEAST_DEEP_MM) {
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
    // From the edge of the face in to the connector both parts are slanted, so that the object rests on nothing but its connector and
    // still needs no support. At the edge itself the two touch; further in the rest stands back by the gap.
    const most = depth - end - 0.1, ring = keep(keep(face.offset(-EDGE_MM / 2, 'Round')).subtract(plug));
    let far = Math.min(most, LEDGE_MM + sizes.gapMm);
    if (kind !== 'plug') {
      // As far as the face reaches beyond the connector.
      let [no, yes] = [far, most];
      if (keep(keep(face.offset(-yes, 'Round')).subtract(plug)).isEmpty()) while (yes - no > 0.1) [no, yes] = keep(keep(face.offset(-(no + yes) / 2, 'Round')).subtract(plug)).isEmpty() ? [no, (no + yes) / 2] : [(no + yes) / 2, yes];
      far = Math.max(far, Math.min(most, yes));
    }
    const slabs: Manifold[] = [], cleared: Manifold[] = [];
    if (far > 0.05) {
      const wedge = slantOf(engine, own, mesh, inside, [u, v, w], plug, far, high - low + 1, sizes.gapMm), column = own(base.intersect(without(block(ring, low - far - 2 * sizes.gapMm - 0.5, high))));
      if (wedge) {
        slabs.push(own(column.intersect(wedge.object)));
        cleared.push(own(column.intersect(wedge.rest)));
      }
    }
    const hole = cleared.length ? own(engine.Manifold.union([straight, ...cleared])) : straight;
    if (rooms.some((r) => own(r.intersect(hole)).volume() > 0)) return { connector: null, why: 'no-room', supportMm3: null };
    const made = own(engine.Manifold.union([o.now, own(base.intersect(without(block(plug, floor + end, high)))), ...slabs])).decompose().map(own).sort((a, b) => b.volume() - a.volume())[0]!;
    rooms.push(hole);
    o.now = made;
    const down = w.map((q) => -q) as Vec3;
    return { connector: { kind, areaMm2: plug.area(), depthMm: depth - end, holeMm: depth, share: plug.area() / face.area(), down }, why: null, supportMm3: wayOf(read(made, o.tag), down, sizes).supportMm3 };
  });
  } finally {
    for (const c of flat) c.delete();
  }
  if (rooms.length) base = own(base.subtract(own(engine.Manifold.union(rooms))));

  // Along a seam two faces lie on each other: what rounding leaves there has no thickness and goes.
  const tidy = (m: Manifold): Manifold => {
    const all = m.decompose().map(own), real = all.filter((q) => 2 * q.volume() > FILM_MM * q.surfaceArea());
    return real.length === all.length ? m : real.length === 1 ? real[0]! : own(engine.Manifold.union(real));
  };
  /* ---- the parts again ---- */
  const done = parts.map((p, i): CleanPart => {
    const mine = objects.flatMap((o, k) => (o.part === i ? [k] : []));
    const changed = i === rest ? base !== B0 : p.chosen ? mine.some((k) => objects[k]!.now !== objects[k]!.was) : !!others[i];
    const mesh = !changed ? p.mesh : i === rest ? read(tidy(base)) : p.chosen ? concat(mine.map((k) => read(tidy(objects[k]!.now), objects[k]!.tag))) : read(tidy(others[i]!.solid), others[i]!.tag);
    if (changed && !checkMesh(engine, mesh).ready) throw new MeshError('cut-failed', 'Filling and connecting did not pass its checks.');
    const list = mine.flatMap((k) => (joined[k]!.connector ? [joined[k]!.connector] : [])), support = mine.map((k) => joined[k]!.supportMm3).filter((s) => s !== null);
    return {
      mesh, chosen: p.chosen, volumeMm3: changed ? volume(mesh) : p.volumeMm3, connectors: list,
      filled: i === rest ? objects.some((o) => o.filled) : mine.some((k) => objects[k]!.filled),
      why: p.chosen && !list.length ? (joined[mine[0]!]?.why ?? 'small') : null,
      supportMm3: support.length ? support.reduce((a, b) => a + b, 0) : null,
    };
  });
  if (done.some((p) => !(p.volumeMm3 > 0))) throw new MeshError('cut-failed', 'Filling and connecting would leave nothing of a part.');
  return { parts: done, unfilled, failed: null };
}

/**
 * The slant between a connector and the edge of its face: all around the connector, from `far` below the face at its wall, out and up at 45
 * degrees (seen along the way out) until it meets the face. So the object rests on nothing but its connector and still needs no support.
 * `object`: what the object gains of the rest. `rest`: what the rest loses: the same where the slant ends, deeper by the gap further in.
 */
function slantOf(engine: Engine, own: Own, { positions: p, indices: x, source }: Local, inside: (m: TriMesh, t: number) => boolean, [u, v, w]: [Vec3, Vec3, Vec3], plug: CrossSection, far: number, high: number, gapMm: number): { object: Manifold; rest: Manifold } | null {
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
  const slope = gapMm * Math.SQRT2, ledge = Math.min(LEDGE_MM, far), least = 0.02;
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
      for (const [list, profile] of [[object, lean], [rest, back]] as const) {
        try {
          const h = own(engine.Manifold.hull([...section(a, profile), ...section(b, profile)]));
          if (h.volume() > 0) list.push(h);
        } catch {
          /* two points at one place */
        }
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

/** Without closed shells that have no thickness: what rounding leaves where two faces lie on each other. */
function withoutFilms(mesh: Local): Local {
  const { shell, shells } = edges(mesh.indices);
  if (shells < 2) return mesh;
  const space = volumes(mesh, shell, shells), area = new Float64Array(shells);
  for (let t = 0; t < mesh.source.length; t++) area[shell[t]!]! += triangleArea(mesh.positions, mesh.indices, t);
  if (space.every((q, i) => 2 * Math.abs(q) > FILM_MM * area[i]!)) return mesh;
  const stays = (t: number): boolean => 2 * Math.abs(space[shell[t]!]!) > FILM_MM * area[shell[t]!]!;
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
