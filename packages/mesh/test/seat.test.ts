/** The flat seat of a clean split, on figures made here: a patch painted on a ball, a strip over a round back and over the edges of a box, a patch on a thin plate, and a dome that stands out. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, cleanSplit, connect, cutColours, cutObject, loadEngine, packChoice, type CleanPart, type CleanSizes, type CleanSplit, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { heldIn, readTagged, skinMoved, solidOf, type CleanProbe, type Tag } from '../src/cleanSplit';
import { smoothArea } from '../src/repair';
import { withSolids } from '../src/engine';
import { triangleArea, volume } from '../src/topology';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
type V = [number, number, number];
const THICK = 1.2;
const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
const SEAT: CleanSizes = { ...SIZES, seat: true, seatMm: THICK };
const meshOf = (s: Manifold, edge = 1.5): Local => {
  const q = s.refineToLength(edge).getMesh();
  return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
};
const middle = (m: TriMesh, t: number): V => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as V;
const pick = (m: TriMesh, yes: (c: V) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));
/** Closed, the right way round and with thickness everywhere. Where a new face leaves through the skin, rounding may let a few triangles cross. */
const sound = (m: TriMesh): boolean => { const h = checkMesh(engine, m); return h.ready && h.issues.every((i) => i.kind === 'self-intersecting' && i.count <= 6); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const area = (q: TriMesh, yes: (t: number) => boolean): number => { let sum = 0; for (let t = 0; t < q.indices.length / 3; t++) if (yes(t)) sum += triangleArea(q.positions, q.indices, t); return sum; };
const normal = (m: TriMesh, t: number): V => {
  const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => m.positions[3 * m.indices[3 * t + k]! + j]!)) as [V, V, V], u = b.map((q, k) => q - a[k]!), v = c.map((q, k) => q - a[k]!);
  const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1;
  return n.map((q) => q / l) as V;
};
/** The largest flat face that a cut made on a part and that looks along `way`: its area, and where it lies along z. */
function flatFace(m: Local, way: V): { areaMm2: number; z: number } {
  const at = new Map<number, number>();
  for (let t = 0; t < m.source.length; t++) {
    if (m.source[t]! >= 0 || normal(m, t).reduce((s, q, k) => s + q * way[k]!, 0) < 0.9999) continue;
    const z = Math.round(20 * middle(m, t)[2]) / 20;
    at.set(z, (at.get(z) ?? 0) + triangleArea(m.positions, m.indices, t));
  }
  const best = [...at].sort((a, b) => b[1] - a[1])[0] ?? [NaN, 0];
  return { areaMm2: best[1], z: best[0] };
}
/** How thick a part is straight down under its skin, at the places of it that `yes` picks: the least and the middle one, mm. */
function thickness(m: Local, yes: (c: V) => boolean): { least: number; usual: number } {
  const out: number[] = [], P = m.positions, X = m.indices;
  for (let t = 0; t < m.source.length; t += 3) {
    if (m.source[t]! < 0) continue;
    const c = middle(m, t);
    if (!yes(c)) continue;
    let best = Infinity;
    for (let f = 0; f < m.source.length; f++) {
      const [a, b, d] = [0, 1, 2].map((k) => [P[3 * X[3 * f + k]!]!, P[3 * X[3 * f + k]! + 1]!, P[3 * X[3 * f + k]! + 2]!]) as [V, V, V];
      // Straight down: where the triangle lies over the place, seen from above.
      const det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]);
      if (f === t || Math.abs(det) < 1e-12) continue;
      const g = ((c[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (c[1] - a[1])) / det, h = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / det;
      if (g < 0 || h < 0 || g + h > 1) continue;
      const deep = c[2] - (a[2] + g * (b[2] - a[2]) + h * (d[2] - a[2]));
      if (deep > 1e-6 && deep < best) best = deep;
    }
    if (best < Infinity) out.push(best);
  }
  out.sort((a, b) => a - b);
  return { least: out[0] ?? NaN, usual: out[Math.floor(out.length / 2)] ?? NaN };
}
/** Cut once, then cleaned without and with a seat; how long the two took. */
function both(m: Local, chosen: Uint8Array): { cut: ObjectPart[]; plain: CleanSplit; seat: CleanSplit; ms: [number, number] } {
  const cut = cutObject(engine, m, chosen).parts, a = performance.now(), plain = cleanSplit(engine, m, cut, SIZES), b = performance.now(), seat = cleanSplit(engine, m, cut, SEAT);
  return { cut, plain, seat, ms: [Math.round(b - a), Math.round(performance.now() - b)] };
}
/** Every part sound, the parts together the model again but for the room around what goes into the rest, nothing in two parts at once, and the skin where it was. */
function whole(m: Local, made: CleanSplit, roomMm3: number): void {
  expect(made.failed).toBeNull();
  for (const p of made.parts) expect(sound(p.mesh)).toBe(true);
  const all = made.parts.map((p) => solid(p.mesh)), missing = solid(m).subtract(engine.Manifold.union(all)).volume();
  expect(missing).toBeLessThan(roomMm3);
  for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) expect(all[i]!.intersect(all[k]!).volume()).toBeLessThan(0.01);
  expect(made.parts.reduce((n, p) => n + area(p.mesh, (t) => p.mesh.source[t]! >= 0), 0) / area(m, () => true)).toBeGreaterThan(0.999);
  // The rest is still in one piece.
  expect(all[made.parts.findIndex((p) => !p.chosen)]!.decompose().filter((q) => q.volume() > 0.01)).toHaveLength(1);
}
const say = (name: string, r: ReturnType<typeof both>, yes: (c: V) => boolean): void => {
  const line = (p: CleanPart): string => `${p.seat ? 'seat' : 'no seat'}, ${p.connectors.map((c) => c.kind).join('+') || `no connector (${p.why})`}, ${p.volumeMm3.toFixed(0)} mm3, least ${thickness(p.mesh, yes).least.toFixed(2)} usual ${thickness(p.mesh, yes).usual.toFixed(2)} mm thick`;
  console.log(`${name}: as cut ${r.cut[0]!.volumeMm3.toFixed(0)} mm3; without a seat ${line(r.plain.parts[0]!)}, ${r.ms[0]} ms; with ${line(r.seat.parts[0]!)}, ${r.ms[1]} ms`);
};

describe('a flat seat', () => {
  it('gives a patch painted on a ball a flat underside, a wall to sit in and a plug, and leaves the skin of both as it was', () => {
    const m = meshOf(engine.Manifold.sphere(25, 96)), inner = (c: V): boolean => Math.hypot(c[0], c[1]) < 10, r = both(m, pick(m, (c) => Math.hypot(c[0], c[1]) < 12 && c[2] > 0)), [patch, body] = r.seat.parts as [CleanPart, CleanPart];
    say('patch on a ball', r, inner);
    expect(r.plain.parts.map((p) => p.seat)).toEqual([false, false]);
    expect([patch.seat, body.seat]).toEqual([true, true]);
    expect(patch.connectors.map((c) => c.kind)).toEqual(['plug']);
    whole(m, r.seat, 260);
    // Its edge lies at about 21.9; from the seat, 1.2 below that, down to the end of the plug, 2 more, it stands straight in the rest.
    const lowest = Math.min(...Array.from({ length: patch.mesh.positions.length / 3 }, (_, i) => patch.mesh.positions[3 * i + 2]!));
    expect(lowest).toBeGreaterThan(Math.sqrt(25 ** 2 - 12 ** 2) - 1 - THICK - 2 - 0.05);
    expect(lowest).toBeLessThan(Math.sqrt(25 ** 2 - 12 ** 2) - THICK - 2 + 0.05);
    expect(thickness(patch.mesh, inner).least).toBeGreaterThan(THICK + 2 - 0.05);
    expect(patch.down!.map((q) => Math.round(q) || 0)).toEqual([0, 0, -1]);
  });

  it('frees a strip over a round back that was held, so that it gets a connector', () => {
    const m = meshOf(engine.Manifold.cylinder(40, 15, 15, 96, true).rotate([0, 90, 0]).add(engine.Manifold.cube([40, 30, 15], true).translate([0, 0, -7.5])), 1);
    const inner = (c: V): boolean => Math.abs(c[0]) < 2.5 && c[2] > 9, r = both(m, pick(m, (c) => Math.abs(c[0]) < 4 && c[2] > 7)), strip = r.seat.parts[0]!;
    say('strip over a round back', r, inner);
    // As it was cut it reaches in under the skin beside it at its ends, and cannot come out.
    expect([r.plain.parts[0]!.connectors.length, r.plain.parts[0]!.why]).toEqual([0, 'held']);
    expect(strip.seat).toBe(true);
    expect(strip.connectors.length).toBeGreaterThan(0);
    whole(m, r.seat, 150);
    expect(thickness(strip.mesh, inner).least).toBeGreaterThan(THICK);
    // It stands on its rectangles, which go straight down from the seat.
    expect(flatFace(strip.mesh, [0, 0, -1]).areaMm2).toBeGreaterThan(20);
    expect(strip.down!.map((q) => Math.round(q) || 0)).toEqual([0, 0, -1]);
  });

  it('seats a strip that goes over two edges of a box between walls that the box keeps, with the seam where it was', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 20], true), 1), inner = (c: V): boolean => Math.abs(c[0]) < 3.5 && Math.abs(c[1]) < 12 && c[2] > 9;
    const r = both(m, pick(m, (c) => Math.abs(c[0]) < 5 && c[2] > -2)), [strip, body] = r.seat.parts as [CleanPart, CleanPart];
    say('strip over two edges', r, inner);
    expect([r.plain.parts[0]!.connectors.length, r.plain.parts[0]!.why]).toEqual([0, 'held']);
    expect(strip.seat).toBe(true);
    expect(strip.connectors.length).toBeGreaterThan(0);
    whole(m, r.seat, 260);
    // The box keeps its sides below the strip: a wall at each end of the seat, as thick as asked for.
    const side = (p: CleanPart): number => area(p.mesh, (t) => p.mesh.source[t]! >= 0 && Math.abs(middle(p.mesh, t)[1]) > 14.99 && middle(p.mesh, t)[2] < -2.6);
    expect(side(strip)).toBe(0);
    expect(side(body)).toBeGreaterThan(2 * 40 * 7.4 - 1);
    // The seat lies 1.2 below the lowest point of the strip's skin. Just above it, under the middle of the strip, only the walls are the box's.
    const rim = strip.mesh.source.reduce((low, from, t) => (from < 0 ? low : Math.min(low, ...[0, 1, 2].map((k) => strip.mesh.positions[3 * strip.mesh.indices[3 * t + k]! + 2]!))), Infinity);
    expect(rim).toBeLessThan(-1.5);
    expect(rim).toBeGreaterThan(-3);
    const ends = solid(body.mesh).intersect(engine.Manifold.cube([6, 30, 0.2], true).translate([0, 0, rim - THICK + 0.15])).volume() / (2 * 6 * 0.2);
    expect(ends).toBeGreaterThan(THICK - 0.1);
    expect(ends).toBeLessThan(THICK + 0.3);
  });

  it('makes a thin patch on a plate thick enough to print, flat on a flat place, where no connector has room', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 3], true), 1), inner = (c: V): boolean => Math.abs(c[0]) < 6.5 && Math.abs(c[1]) < 6.5;
    const r = both(m, pick(m, (c) => Math.abs(c[0]) < 8 && Math.abs(c[1]) < 8 && c[2] > 1.4)), [patch, body] = r.seat.parts as [CleanPart, CleanPart], before = r.plain.parts[0]!;
    say('patch on a plate', r, inner);
    expect([before.connectors.length, before.why, before.down]).toEqual([0, 'no-room', null]);
    expect(thickness(before.mesh, inner).least).toBeLessThan(THICK - 0.05);
    expect([patch.seat, patch.connectors.length, patch.why]).toEqual([true, 0, 'no-room']);
    whole(m, r.seat, 12);
    // As thick as asked for all over, and it lies on its seat: that points down.
    const t = thickness(patch.mesh, inner);
    expect(t.least).toBeGreaterThan(THICK - 0.01);
    expect(t.usual).toBeLessThan(THICK + 0.01);
    expect(patch.down!.map((q) => Math.round(q) || 0)).toEqual([0, 0, -1]);
    expect(patch.supportMm3).not.toBeNull();
    // Both have the flat face, 1.2 under the top of the plate: the patch nearly all it covers, the plate that and the room around it.
    const mine = flatFace(patch.mesh, [0, 0, -1]), its = flatFace(body.mesh, [0, 0, 1]);
    expect(mine.z).toBeCloseTo(1.5 - THICK, 1);
    expect(mine.areaMm2).toBeGreaterThan(0.85 * 16 * 16);
    expect(its.z).toBeCloseTo(1.5 - THICK, 1);
    expect(its.areaMm2).toBeGreaterThan(mine.areaMm2);
    expect(its.areaMm2).toBeLessThan(17 * 17.5);
    // A seat alone, with nothing filled and no connector asked for, is made the same.
    const alone = cleanSplit(engine, m, r.cut, { ...SEAT, fill: false, kind: 'none' }).parts[0]!;
    expect([alone.seat, alone.why, alone.connectors.length]).toEqual([true, 'off', 0]);
    expect(alone.volumeMm3).toBeCloseTo(patch.volumeMm3, 3);
  });

  it('seats two patches side by side, each on its own, with a wall of the rest between them', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 12], true), 1), on = (c: V): boolean => Math.abs(c[1]) < 7 && c[2] > 5.9;
    const cut = cutColours(engine, m, [packChoice(m, pick(m, (c) => on(c) && c[0] > -9 && c[0] < 0)), packChoice(m, pick(m, (c) => on(c) && c[0] >= 0 && c[0] < 9))]);
    const made = cleanSplit(engine, m, cut, SEAT), patches = made.parts.filter((p) => p.chosen);
    expect(patches.map((p) => p.seat)).toEqual([true, true]);
    whole(m, made, 400);
    for (const p of patches) expect(thickness(p.mesh, (c) => Math.abs(c[1]) < 5 && Math.abs(Math.abs(c[0]) - 4.5) < 2.5).least).toBeGreaterThan(THICK - 0.01);
    // Just above the two floors (1.2 under the top) the patches stand apart: neither seat reaches to the other.
    const band = engine.Manifold.cube([8, 8, 0.15], true).translate([0, 0, 6 - THICK + 0.1]), between = band.subtract(engine.Manifold.union(patches.map((p) => solid(p.mesh)))).volume() / (8 * 0.15);
    console.log(`two patches side by side: ${between.toFixed(2)} mm apart above their seats; ${patches.map((p) => p.connectors.map((c) => c.kind).join('+') || `no connector (${p.why})`).join(', ')}`);
    expect(between).toBeGreaterThan(0.6);
    expect(between).toBeLessThan(THICK + 1.5);
  });

  it('makes no seat that would leave too little behind it, nor under an object that stands out: those stay as without it', () => {
    const plate = meshOf(engine.Manifold.cube([40, 30, 1.6], true), 1), thin = both(plate, pick(plate, (c) => Math.abs(c[0]) < 8 && Math.abs(c[1]) < 8 && c[2] > 0.7));
    expect(thin.seat.parts.map((p) => p.seat)).toEqual([false, false]);
    expect(thin.seat.parts.map((p) => p.volumeMm3)).toEqual(thin.plain.parts.map((p) => p.volumeMm3));
    expect(thin.seat.parts[0]!.why).toBe('no-room');
    // A dome on a back: the back is made whole under it, and the dome keeps the face that leaves it.
    const domed = meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28]))), dome = both(domed, pick(domed, (c) => Math.hypot(...c) > 25.03));
    expect(dome.seat.parts.map((p) => [p.seat, p.filled])).toEqual([[false, true], [false, true]]);
    expect(dome.seat.parts.map((p) => p.volumeMm3)).toEqual(dome.plain.parts.map((p) => p.volumeMm3));
    expect(dome.seat.parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    // Asked for without a thickness, or not at all: nothing.
    expect(cleanSplit(engine, plate, thin.cut, { ...SIZES, seat: true }).parts.map((p) => p.seat)).toEqual([false, false]);
    expect(cleanSplit(engine, plate, thin.cut, { ...SIZES, fill: false, kind: 'none' }).parts.map((p) => p.mesh)).toEqual(thin.cut.map((p) => p.mesh));
  });
});

/** What the review of the flat seat found (CX-35f, review 1): each of these failed before its fix. */
describe('a flat seat, after review', () => {
  // What can be seen of a part: skin of the model, and faces that a repair made (below -1). Not faces that a cut made (-1).
  const skin = (m: Local): number => area(m, (t) => m.source[t]! !== -1);
  const lowestZ = (m: TriMesh): number => Math.min(...Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions[3 * i + 2]!));
  const missing = (m: Local, made: CleanSplit): number => solid(m).subtract(engine.Manifold.union(made.parts.map((p) => solid(p.mesh)))).volume();
  /** The most a part meets the rest anywhere on its way straight up and out, in steps of a quarter millimetre, mm3. */
  const inTheWay = (part: TriMesh, rest: TriMesh, far: number): number => {
    const a = solid(part), b = solid(rest);
    let most = 0;
    for (let d = 0.25; d <= far; d += 0.25) most = Math.max(most, a.translate([0, 0, d]).intersect(b).volume());
    return most;
  };

  it('keeps the connector on a seated patch: as long as it says, and nothing missing but the room around it', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 8], true), 1), cut = cutColours(engine, m, [packChoice(m, pick(m, (c) => Math.abs(c[0]) < 4 && Math.abs(c[1]) < 12 && c[2] > 3.99))]);
    const alone = cleanSplit(engine, m, cut, { ...SEAT, kind: 'none' }), made = cleanSplit(engine, m, cut, SEAT), flat = alone.parts.find((p) => p.chosen)!, patch = made.parts.find((p) => p.chosen)!;
    expect([flat.seat, patch.seat]).toEqual([true, true]);
    // The seat lies 1.2 under the top of the box: by itself the patch ends there.
    expect(lowestZ(flat.mesh)).toBeCloseTo(4 - THICK, 3);
    const room = missing(m, alone);
    expect(room).toBeLessThan(8);
    whole(m, made, 80);
    console.log(`connector on a seated patch: seat only ${flat.volumeMm3.toFixed(2)} mm3, lowest ${lowestZ(flat.mesh).toFixed(3)}, missing ${room.toFixed(2)} mm3; with ${patch.connectors.map((c) => `${c.kind} ${c.areaMm2.toFixed(1)} mm2 x ${c.depthMm}`).join('+') || `no connector (${patch.why})`}: ${patch.volumeMm3.toFixed(2)} mm3, lowest ${lowestZ(patch.mesh).toFixed(3)}, missing ${missing(m, made).toFixed(2)} mm3`);
    // There is room for one behind this patch.
    expect(patch.connectors).toHaveLength(1);
    const c = patch.connectors[0]!, long = c.areaMm2 * c.depthMm;
    // The connector is on the part: it reaches as far under the seat as it says, and the part is heavier by it.
    expect(lowestZ(patch.mesh)).toBeCloseTo(4 - THICK - c.depthMm, 2);
    expect(patch.volumeMm3 - flat.volumeMm3).toBeGreaterThan(0.95 * long);
    // Nothing is missing but the room around the connector: its hole less itself.
    expect(missing(m, made) - room).toBeLessThan(0.6 * long);
  });

  it('never takes skin off a part to free it: a part that is wider below its top keeps all that can be seen of it', () => {
    // A box 30 x 16 x 14. The part: 10 x 16 x 2 of its top, and on each long side a patch 16 wide, 0.3 thick and 4 high that ends just under the top.
    const m = meshOf(engine.Manifold.cube([30, 16, 14], true), 1);
    const shape = engine.Manifold.union([engine.Manifold.cube([10, 16, 2], true).translate([0, 0, 6]), ...[1, -1].map((s) => engine.Manifold.cube([16, 0.3, 4], true).translate([0, s * 7.85, 4.9]))]);
    const cut = withSolids((own): ObjectPart[] => {
      const tags: Tag[] = [], all = solidOf(engine, own, m, tags);
      return [own(all.intersect(shape)), own(all.subtract(shape))].map((s, i) => { const mesh = readTagged(s, tags); return { mesh, volumeMm3: volume(mesh), chosen: i === 0 }; });
    });
    expect(cut.every((p) => checkMesh(engine, p.mesh).ready)).toBe(true);
    const before = cut.map((p) => skin(p.mesh));
    expect(before[0]!).toBeCloseTo(160 + 2 * 64 + 2 * 10 * 0.1, 1);
    for (const sizes of [SEAT, { ...SEAT, kind: 'none' as const }]) {
      const made = cleanSplit(engine, m, cut, sizes), after = made.parts.map((p) => skin(p.mesh));
      console.log(`wider below its top (${sizes.kind}): seat ${made.parts[0]!.seat}; skin of the part ${before[0]!.toFixed(1)} -> ${after[0]!.toFixed(1)} mm2, of the rest ${before[1]!.toFixed(1)} -> ${after[1]!.toFixed(1)} mm2`);
      expect(made.failed).toBeNull();
      for (const p of made.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
      // Each part by itself: what could be seen of it is still on it, and none of it went over to the other.
      expect(Math.abs(after[0]! - before[0]!)).toBeLessThan(0.1);
      expect(Math.abs(after[1]! - before[1]!)).toBeLessThan(0.1);
      const moved = skinMoved(cut[0]!.mesh, made.parts[0]!.mesh);
      expect(moved.lostMm2).toBeLessThan(0.1);
    }
  });

  it('measures skin that left a part, triangle by triangle', () => {
    const m = meshOf(engine.Manifold.cube([10, 10, 10], true), 2.5), half: Local = { positions: m.positions, indices: m.indices.slice(0, 3 * Math.floor(m.source.length / 2)), source: m.source.slice(0, Math.floor(m.source.length / 2)) };
    expect(skinMoved(m, m)).toEqual({ lostMm2: 0, gainedMm2: 0 });
    expect(skinMoved(m, half).lostMm2).toBeCloseTo(area(m, (t) => t >= half.source.length), 3);
    expect(skinMoved(half, m).gainedMm2).toBeCloseTo(area(m, (t) => t >= half.source.length), 3);
    // A face that a cut made counts as no skin.
    expect(skinMoved(m, { ...m, source: m.source.map(() => -1) }).lostMm2).toBeCloseTo(600, 2);
  });

  it('makes no seat under a roof: the part has to come out all the way, with connectors and without', () => {
    // A plate with a patch on top; in one, a roof on a post stands over the patch, 5 above the plate.
    const plate = engine.Manifold.cube([40, 30, 8], true), roof = engine.Manifold.union([plate, engine.Manifold.cube([4, 20, 5.5], true).translate([14, 0, 6.75]), engine.Manifold.cube([24, 20, 1.5], true).translate([4, 0, 9.75])]);
    const on = (c: V): boolean => Math.abs(c[0]) < 6 && Math.abs(c[1]) < 6 && c[2] > 3.99 && c[2] < 4.01;
    for (const kind of ['auto', 'none'] as const) {
      const open = meshOf(plate, 1), free = cleanSplit(engine, open, cutObject(engine, open, pick(open, on)).parts, { ...SEAT, kind });
      expect(free.parts[0]!.seat).toBe(true);
      expect(free.parts[0]!.connectors.length).toBe(kind === 'auto' ? 1 : 0);
      expect(inTheWay(free.parts[0]!.mesh, free.parts[1]!.mesh, 12)).toBeLessThan(0.02);
      const m = meshOf(roof, 1), made = cleanSplit(engine, m, cutObject(engine, m, pick(m, on)).parts, { ...SEAT, kind }), [patch, rest] = made.parts as [CleanPart, CleanPart];
      console.log(`patch under a roof (${kind}): seat ${patch.seat}, ${patch.connectors.map((c) => c.kind).join('+') || `no connector (${patch.why})`}; meets the rest by ${inTheWay(patch.mesh, rest.mesh, 12).toFixed(2)} mm3 on its way out`);
      expect(made.failed).toBeNull();
      expect([patch.seat, rest.seat, patch.connectors.length]).toEqual([false, false, 0]);
      if (kind === 'auto') expect(patch.why).toBe('held');
    }
  });

  it('counts seats by object, as it counts the objects that lie in the surface: two patches of one colour are two', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 12], true), 1), on = (c: V): boolean => Math.abs(c[1]) < 5 && c[2] > 5.9 && Math.abs(Math.abs(c[0]) - 10) < 5;
    const made = cleanSplit(engine, m, cutColours(engine, m, [packChoice(m, pick(m, on))]), SEAT), patches = made.parts.filter((p) => p.chosen);
    whole(m, made, 400);
    // One part, in two pieces: each lies in the surface and each got its seat.
    expect(patches).toHaveLength(1);
    expect(solid(patches[0]!.mesh).decompose().filter((q) => q.volume() > 0.01)).toHaveLength(2);
    expect([patches[0]!.seat, made.unfilled, made.seated]).toEqual([true, 2, 2]);
    // Without a seat both are left as cut, and no seat is counted.
    const plain = cleanSplit(engine, m, cutColours(engine, m, [packChoice(m, pick(m, on))]), SIZES);
    expect([plain.unfilled, plain.seated]).toEqual([2, 0]);
  });

  /** A part cut from a model with a shape, as `cutObject` hands parts on: each face with what it came from. */
  const cutWith = (m: Local, shape: Manifold): ObjectPart[] => withSolids((own) => {
    const tags: Tag[] = [], all = solidOf(engine, own, m, tags);
    return [own(all.intersect(shape)), own(all.subtract(shape))].map((s, i) => { const mesh = readTagged(s, tags); return { mesh, volumeMm3: volume(mesh), chosen: i === 0 }; });
  });
  const same = (a: CleanSplit, b: CleanSplit): void => {
    expect(a.parts.map((p) => [p.seat, p.filled, p.why, p.connectors, p.volumeMm3])).toEqual(b.parts.map((p) => [p.seat, p.filled, p.why, p.connectors, p.volumeMm3]));
    a.parts.forEach((p, i) => {
      expect(p.mesh.positions).toEqual(b.parts[i]!.mesh.positions);
      expect(p.mesh.indices).toEqual(b.parts[i]!.mesh.indices);
      expect(p.mesh.source).toEqual(b.parts[i]!.mesh.source);
    });
  };

  it('keeps faces that a repair made before on the part as it keeps skin: they carry colour too (review 2)', () => {
    // A box 30 x 16 x 30, made smooth on both long sides where the side patches of the part will lie: those faces are no longer
    // triangles of the model, but made like them. The part: 10 x 16 x 11 of the top, and the two side patches as above.
    const box = meshOf(engine.Manifold.cube([30, 16, 30], true), 1);
    const m = smoothArea(engine, box, { chosen: pick(box, (c) => Math.abs(c[1]) > 7.99 && Math.abs(c[0]) > 4 && Math.abs(c[0]) < 9 && c[2] > 2 && c[2] < 8), keepColours: true }).mesh;
    expect(m.source.some((from) => from < -1)).toBe(true);
    const cut = cutWith(m, engine.Manifold.union([engine.Manifold.cube([10, 16, 11], true).translate([0, 0, 9.5]), ...[1, -1].map((s) => engine.Manifold.cube([16, 0.3, 4], true).translate([0, s * 7.85, 4.9]))]));
    expect(cut.every((p) => checkMesh(engine, p.mesh).ready)).toBe(true);
    const before = cut.map((p) => skin(p.mesh));
    expect(before[0]!).toBeCloseTo(450, 0);
    // Some of what can be seen of the part is repaired faces.
    expect(area(cut[0]!.mesh, (t) => cut[0]!.mesh.source[t]! < -1)).toBeGreaterThan(40);
    for (const sizes of [SEAT, { ...SEAT, kind: 'none' as const }]) {
      const made = cleanSplit(engine, m, cut, sizes), after = made.parts.map((p) => skin(p.mesh)), moved = skinMoved(cut[0]!.mesh, made.parts[0]!.mesh);
      console.log(`repaired sides (${sizes.kind}): seat ${made.parts[0]!.seat}; seen of the part ${before[0]!.toFixed(1)} -> ${after[0]!.toFixed(1)} mm2, of the rest ${before[1]!.toFixed(1)} -> ${after[1]!.toFixed(1)} mm2; lost by the count ${moved.lostMm2.toFixed(2)} mm2`);
      expect(made.failed).toBeNull();
      for (const p of made.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
      expect(Math.abs(after[0]! - before[0]!)).toBeLessThan(0.1);
      expect(Math.abs(after[1]! - before[1]!)).toBeLessThan(0.1);
      expect(moved.lostMm2).toBeLessThan(0.1);
    }
    // The count of skin sees repaired faces: taken off, they are lost.
    const bare: Local = { ...cut[0]!.mesh, source: cut[0]!.mesh.source.map((from) => (from < -1 ? -1 : from)) };
    expect(skinMoved(cut[0]!.mesh, bare).lostMm2).toBeGreaterThan(40);
  });

  it('finds a lip thinner than any step in the way of a part: no seat and no connector under it (review 2)', () => {
    // The box of the part that is wider below its top; its side patches are 0.25 high and lie 0.2 under the top. Pulled out, the
    // part meets that lip between 0 and 0.45 mm, and nothing after.
    const m = meshOf(engine.Manifold.cube([30, 16, 14], true), 1), top = engine.Manifold.cube([10, 16, 2], true).translate([0, 0, 6]);
    const cut = cutWith(m, engine.Manifold.union([top, ...[1, -1].map((s) => engine.Manifold.cube([16, 0.3, 0.25], true).translate([0, s * 7.85, 6.675]))]));
    expect(cut.every((p) => checkMesh(engine, p.mesh).ready)).toBe(true);
    const a = solid(cut[0]!.mesh), b = solid(cut[1]!.mesh), meets = (d: number): number => a.translate([0, 0, d]).intersect(b).volume();
    expect(meets(0.2)).toBeGreaterThan(0.5);
    expect(meets(0.5)).toBeLessThan(0.001);
    for (const kind of ['auto', 'none'] as const) {
      const made = cleanSplit(engine, m, cut, { ...SEAT, kind }), patch = made.parts[0]!;
      console.log(`lip thinner than a step (${kind}): seat ${patch.seat}, ${patch.connectors.map((c) => c.kind).join('+') || `no connector (${patch.why})`}`);
      expect(made.failed).toBeNull();
      expect([patch.seat, made.parts[1]!.seat, patch.connectors.length, made.seated]).toEqual([false, false, 0, 0]);
      if (kind === 'auto') expect(patch.why).toBe('held');
    }
    // The check itself, on the parts as cut: held, however far it is pulled; and free without the side patches.
    const frame: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    expect([heldIn(engine, a, b, frame, null), heldIn(engine, a, b, frame, 1), heldIn(engine, a, b, frame, 0.05)]).toEqual([true, true, true]);
    const open = cutWith(m, top);
    expect(heldIn(engine, solid(open[0]!.mesh), solid(open[1]!.mesh), frame, null)).toBe(false);
  });

  it('tells in good time that nothing is in the way of a large part, also beside a tall post (review 2)', () => {
    // A round patch 40 mm across of fine triangles in a plate; beside it, inside the square around the patch but not over the
    // patch itself, a post 150 mm tall. All the way out is then far, and still nothing of the post is looked at.
    const round = engine.Manifold.cylinder(1.2, 20, 20, 256), plate = engine.Manifold.cube([80, 80, 6], true).translate([0, 0, -1.8]).subtract(round);
    const fine = (s: Manifold, edge: number): Manifold => s.refineToLength(edge), patch = fine(round, 0.35);
    const beside = fine(plate.add(engine.Manifold.cube([3, 3, 150]).translate([16, 16, 1.2])), 0.6), over = fine(plate.add(engine.Manifold.cube([3, 3, 150]).translate([16, 16, 1.2])).add(engine.Manifold.cube([20, 3, 3]).translate([0, 16, 100])), 0.6);
    const frame: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sizes = [patch.numTri(), beside.numTri()];
    expect(sizes[0]!).toBeGreaterThan(10_000);
    expect(sizes[1]!).toBeGreaterThan(40_000);
    heldIn(engine, patch, beside, frame, 6); // once before it is timed
    const t0 = performance.now(), free = heldIn(engine, patch, beside, frame, null), t1 = performance.now(), blocked = heldIn(engine, patch, over, frame, null), t2 = performance.now();
    console.log(`way out of ${sizes[0]} triangles past ${sizes[1]}: free in ${Math.round(t1 - t0)} ms, held under a beam in ${Math.round(t2 - t1)} ms`);
    expect([free, blocked]).toEqual([false, true]);
    // Measured at about a tenth of this; the room is for a machine that is busy.
    expect(t1 - t0).toBeLessThan(1000);
    expect(t2 - t1).toBeLessThan(2000);
  });

  it('makes a part again without its seat when it fails after the seat was made, and that part is as without a seat (review 2)', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 8], true), 1), cut = cutObject(engine, m, pick(m, (c) => Math.abs(c[0]) < 6 && Math.abs(c[1]) < 6 && c[2] > 3.99)).parts;
    for (const kind of ['auto', 'none'] as const) {
      const plain = cleanSplit(engine, m, cut, { ...SIZES, kind }), flat = cleanSplit(engine, m, cut, { ...SEAT, kind });
      expect([flat.parts[0]!.seat, flat.seated, flat.parts[0]!.connectors.length]).toEqual([true, 1, kind === 'auto' ? 1 : 0]);
      // The seat is made, then the part is said to have failed: once.
      const calls: [number, number[]][] = [], again = cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: { seated: (n, parts) => (calls.push([n, [...parts]]), n === 1 ? parts[0] : undefined) } });
      // Asked once, after the first seat: the second try makes no seat, so there is nothing to ask about.
      expect(calls).toEqual([[1, [0]]]);
      expect([again.failed, again.seated, again.unfilled]).toEqual([null, 0, 1]);
      expect(again.parts.map((p) => [p.seat, p.chosen])).toEqual([[false, true], [false, false]]);
      // The same connector as without a seat, the same pieces, and the very same triangles.
      expect(again.parts[0]!.connectors.map((c) => c.kind)).toEqual(plain.parts[0]!.connectors.map((c) => c.kind));
      expect(again.parts[0]!.why).toBe(plain.parts[0]!.why);
      expect(again.parts.map((p) => solid(p.mesh).decompose().filter((q) => q.volume() > 0.01).length)).toEqual([1, 1]);
      same(again, plain);
      whole(m, again, 80);
      // Blaming no part takes the seat from all that had one, with the same end.
      same(cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: { seated: (n) => (n === 1 ? null : undefined) } }), plain);
      // A probe that says nothing changes nothing.
      same(cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: { seated: () => undefined, finished: () => undefined } }), flat);
    }
  }, 180_000);

  it('ends as without seats when seated parts keep failing: seats take no try from what is done without them (review 4)', () => {
    // Three patches on a box, each a part of its own, and each gets a seat.
    const m = meshOf(engine.Manifold.cube([60, 30, 12], true), 1), on = (c: V, x: number): boolean => Math.abs(c[1]) < 6 && c[2] > 5.9 && Math.abs(c[0] - x) < 5;
    const cut = cutColours(engine, m, [-18, 0, 18].map((x) => packChoice(m, pick(m, (c) => on(c, x)))));
    const plain = cleanSplit(engine, m, cut, SIZES), flat = cleanSplit(engine, m, cut, SEAT);
    expect([plain.failed, flat.failed, flat.seated, flat.parts.filter((p) => p.chosen && p.seat).length]).toEqual([null, null, 3, 3]);
    // Every try that made seats is said to fail, each time by another seated part: three in a row.
    const calls: number[][] = [], again = cleanSplit(engine, m, cut, SEAT, null, { probe: { seated: (_, parts) => (calls.push([...parts]), parts[0]) } });
    // The first takes the seat of that part, the second the seats of all: no third try makes one. And the try without seats is
    // the one that not asking for seats makes, with all that it fills and connects.
    expect(calls.map((c) => c.length)).toEqual([3, 2]);
    expect([again.failed, again.seated]).toEqual([null, 0]);
    expect(again.parts.map((p) => p.connectors.map((c) => c.kind))).toEqual(plain.parts.map((p) => p.connectors.map((c) => c.kind)));
    expect(again.parts.some((p) => p.connectors.length > 0)).toBe(true);
    same(again, plain);
    // The same when the part to blame has no seat: then the seats of all go at once.
    same(cleanSplit(engine, m, cut, SEAT, null, { probe: { seated: () => cut.findIndex((p) => !p.chosen) } }), plain);
    // Tries that fail without seats are counted as before, and end with the parts as they were cut.
    const tries: number[] = [], none = cleanSplit(engine, m, cut, SEAT, null, { seam: (n) => (tries.push(n), null), probe: { seated: (_, parts) => parts[0] } });
    expect([tries, none.failed !== null, none.seated]).toEqual([[1, 2], true, 0]);
  }, 180_000);

  it('keeps the plug of a seated patch on a finely meshed ball: nothing without thickness is left in the rest for the hole to open (review 4)', () => {
    // A cap of a ball of 40 mm, meshed finely, with a patch of 7 mm around its top: the figure a large model failed on, cut down to
    // the place. Material that the seat puts on the rest left faces without thickness in it, on the plane of the seat near its walls:
    // closed once saved, until the hole of the connector cut them again. Then the connector was left out as not safe, and on the
    // large model, with several holes at once, the rest came out open and the whole try was thrown away.
    const m = meshOf(engine.Manifold.sphere(40, 256).intersect(engine.Manifold.cube([80, 80, 80], true).translate([70, 0, 0])), 0.9);
    const near = (c: V): boolean => Math.abs(Math.hypot(...c) - 40) <= 0.3 && c[0] / Math.hypot(...c) > Math.cos(7 / 40);
    const cut = cutColours(engine, m, [packChoice(m, pick(m, near))]), plain = cleanSplit(engine, m, cut, SIZES);
    let tries = 0;
    const made = cleanSplit(engine, m, cut, SEAT, null, { probe: { seated: () => void tries++ } }), patch = made.parts.find((p) => p.chosen)!, rest = made.parts.find((p) => !p.chosen)!;
    console.log(`patch on a fine ball, ${m.indices.length / 3} triangles: ${patch.seat ? 'seat' : 'no seat'}, ${patch.connectors.map((c) => c.kind).join('+') || `no connector (${patch.why})`}; without a seat ${plain.parts.find((p) => p.chosen)!.connectors.map((c) => c.kind).join('+') || 'no connector'}`);
    expect(m.indices.length / 3).toBeGreaterThan(20_000);
    // One try, and the patch has its seat and the plug that it has without a seat.
    expect([tries, made.failed, made.seated, patch.seat]).toEqual([1, null, 1, true]);
    expect(patch.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(plain.parts.find((p) => p.chosen)!.connectors.map((c) => c.kind)).toEqual(['plug']);
    // Sound but for triangles that rounding lets cross where the new faces leave through the fine skin.
    expect(made.parts.map((p) => checkMesh(engine, p.mesh)).every((h) => h.ready && h.issues.every((i) => i.kind === 'self-intersecting'))).toBe(true);
    const all = made.parts.map((p) => solid(p.mesh));
    // Missing: the room around the patch and its plug, and no more.
    expect(solid(m).subtract(engine.Manifold.union(all)).volume()).toBeLessThan(80);
    expect(all[0]!.intersect(all[1]!).volume()).toBeLessThan(0.01);
    // The rest as it is saved: closed, with nothing back to back left in it.
    expect(checkMesh(engine, rest.mesh).issues.filter((i) => i.kind !== 'self-intersecting')).toEqual([]);
    const points = new Set(Array.from({ length: rest.mesh.positions.length / 3 }, (_, i) => rest.mesh.positions.slice(3 * i, 3 * i + 3).join(',')));
    expect(points.size).toBe(rest.mesh.positions.length / 3);
  }, 120_000);

  it('makes two seats and two plugs on a large finely meshed ball in one try: no try is lost to a rest that the holes left open (review 4)', () => {
    // The larger figure of the same fault: most of that ball at an edge of 0.6 mm, with two patches. Each hole alone left the rest
    // closed; taken out together they cut the faces without thickness at a seat again, the rest came out open, and the try was
    // thrown away and made again without that seat.
    const m = meshOf(engine.Manifold.sphere(40, 256).intersect(engine.Manifold.cube([80, 80, 80], true).translate([0, 52, 0])), 0.6);
    const ways = ([[0, 1, 0], [0.6, 0.6, -0.5]] as V[]).map((d) => d.map((q) => q / Math.hypot(...d)) as V);
    const cut = cutColours(engine, m, ways.map((d) => packChoice(m, pick(m, (c) => Math.abs(Math.hypot(...c) - 40) <= 0.3 && (c[0] * d[0] + c[1] * d[1] + c[2] * d[2]) / Math.hypot(...c) > Math.cos(7 / 40)))));
    let tries = 0;
    const t0 = performance.now(), made = cleanSplit(engine, m, cut, SEAT, null, { probe: { seated: () => void tries++ } }), patches = made.parts.filter((p) => p.chosen);
    console.log(`two patches on a fine ball, ${m.indices.length / 3} triangles: ${tries} ${tries === 1 ? 'try' : 'tries'}, ${Math.round(performance.now() - t0)} ms; ${patches.map((p) => `${p.seat ? 'seat' : 'no seat'}, ${p.connectors.map((c) => c.kind).join('+') || `no connector (${p.why})`}`).join('; ')}`);
    expect(m.indices.length / 3).toBeGreaterThan(100_000);
    expect([tries, made.failed, made.seated]).toEqual([1, null, 2]);
    expect(patches.map((p) => [p.seat, p.connectors.map((c) => c.kind)])).toEqual([[true, ['plug']], [true, ['plug']]]);
    for (const p of made.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
  }, 600_000);

  it('checks the skin of the finished parts by itself: skin gone from a seated part, or come to the rest, takes the seat away (review 2)', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 8], true), 1), cut = cutObject(engine, m, pick(m, (c) => Math.abs(c[0]) < 6 && Math.abs(c[1]) < 6 && c[2] > 3.99)).parts;
    for (const kind of ['auto', 'none'] as const) {
      const plain = cleanSplit(engine, m, cut, { ...SIZES, kind }), flat = cleanSplit(engine, m, cut, { ...SEAT, kind });
      expect(flat.parts[0]!.seat).toBe(true);
      // The check is given the finished part with its skin gone, though every check before it passed: only it can tell.
      const seen: [number, number][] = [], lost: CleanProbe = { finished: (n, part, mesh) => (seen.push([n, part]), n === 1 && part === 0 ? { ...mesh, source: mesh.source.map(() => -1) } : undefined) };
      const again = cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: lost });
      // Asked about the rest and the part of the first try; the second has no seat, and so nothing to check.
      expect(seen).toEqual([[1, 1], [1, 0]]);
      expect([again.failed, again.seated, again.parts[0]!.seat]).toEqual([null, 0, false]);
      same(again, plain);
      // The other ways once, with a connector: each is a whole split again.
      if (kind === 'none') continue;
      // A little of its skin gone is enough: one triangle in twenty.
      const some: CleanProbe = { finished: (n, part, mesh) => (n === 1 && part === 0 ? { ...mesh, source: mesh.source.map((from, t) => (t % 20 ? from : -1)) } : undefined) };
      same(cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: some }), plain);
      // The skin of the part come to the rest: the rest is given the part as it was cut in its place.
      const moved: CleanProbe = { finished: (n, part) => (n === 1 && part === 1 ? cut[0]!.mesh : undefined) };
      same(cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: moved }), plain);
      // The rest with skin of its own that it had not as cut, which is none of the part's: that is not this check's to refuse.
      const other: CleanProbe = { finished: (n, part, mesh) => (n === 1 && part === 1 ? { ...mesh, source: mesh.source.map((from) => (from === -1 ? cut[1]!.mesh.source.find((q) => q >= 0)! : from)) } : undefined) };
      same(cleanSplit(engine, m, cut, { ...SEAT, kind }, null, { probe: other }), flat);
    }
  }, 180_000);

  const FRAME: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  /** A block with a square foot of half-width `foot` and a square head of half-width `head`, `tall` high: narrower above, it is held in a pocket. */
  const wedge = (foot: number, head: number, tall: number, at = 0): Manifold => engine.Manifold.hull([[-foot, -foot, at], [foot, -foot, at], [foot, foot, at], [-foot, foot, at], [-head, -head, at + tall], [head, -head, at + tall], [head, head, at + tall], [-head, head, at + tall]]);

  it('finds a part held by walls that lean in over it, however little they lean from its way out (review 3)', () => {
    // Through the whole split, with no seat asked for: a patch 10 mm square in the top of a box, 2.5 deep, its walls undercut.
    // Its connector may only be made when the patch comes out.
    const m = meshOf(engine.Manifold.cube([30, 30, 14], true), 1);
    for (const deg of [0, 5, 10, 14]) {
      const cut = cutWith(m, wedge(5, 5 - 2 * Math.tan((deg * Math.PI) / 180), 2.5, 5));
      for (const fill of [true, false]) {
        const patch = cleanSplit(engine, m, cut, { ...SIZES, fill }).parts[0]!;
        console.log(`walls undercut by ${deg} degrees (fill ${fill}): ${patch.connectors.map((c) => c.kind).join('+') || `no connector (${patch.why})`}`);
        if (deg) expect([patch.connectors.length, patch.why]).toEqual([0, 'held']);
        else expect(patch.connectors.length).toBe(1);
      }
    }
    // The check by itself, in a pocket of its own shape: from 3 degrees, all the way and for a pull of 2 mm.
    for (const deg of [3, 10, 14, 20, 30, 45]) {
      const part = wedge(5, 5 - 2 * Math.tan((deg * Math.PI) / 180), 2), rest = engine.Manifold.cube([30, 30, 5], true).translate([0, 0, -0.5]).subtract(part);
      expect([deg, heldIn(engine, part, rest, FRAME, null), heldIn(engine, part, rest, FRAME, 2)]).toEqual([deg, true, true]);
    }
    // Walls that lean the other way, or stand straight, hold nothing.
    for (const head of [5, 5.3]) {
      const part = wedge(5, head, 2);
      expect(heldIn(engine, part, engine.Manifold.cube([30, 30, 5], true).translate([0, 0, -0.5]).subtract(part), FRAME, null)).toBe(false);
    }
  });

  it('finds a lip beside walls that lean by a hair, and tells a film from a lip by how thick it is (review 3)', () => {
    // A part 10 x 10 x 3 in a pocket with a lip 1 x 1 x 0.3 over one edge. The walls of the pocket lean in by nothing, by 0.002
    // and by 0.01 mm over their height: that film along the walls may not make the lip a film too.
    for (const lean of [0, 0.002, 0.01]) {
      const part = wedge(5, 5 - lean, 3), open = engine.Manifold.cube([30, 30, 6.3]).translate([-15, -15, -3]).subtract(part).subtract(engine.Manifold.cube([10 - 2 * lean, 10 - 2 * lean, 1], true).translate([0, 0, 3.5]));
      expect([lean, heldIn(engine, part, open, FRAME, null)]).toEqual([lean, false]);
      expect([lean, heldIn(engine, part, open.add(engine.Manifold.cube([1, 1, 0.3]).translate([5 - lean - 1, -0.5, 3])), FRAME, null)]).toEqual([lean, true]);
    }
    // A rim all around that reaches in over the part: 0.03 mm is a film (`WAY_FILM_MM` is 0.04), 0.05 mm and more holds.
    const block = engine.Manifold.cube([10, 10, 3], true).translate([0, 0, 1.5]), rim = (over: number): Manifold => engine.Manifold.cube([30, 30, 6.3]).translate([-15, -15, -3]).subtract(block).subtract(engine.Manifold.cube([10 - 2 * over, 10 - 2 * over, 1], true).translate([0, 0, 3.5]));
    expect([0.03, 0.05, 0.08, 0.12, 0.3].map((over) => heldIn(engine, block, rim(over), FRAME, null))).toEqual([false, true, true, true, true]);
    // Turned any way, with its way out turned along: the same answers.
    const turn = [23, 61, 17].map((d) => (d * Math.PI) / 180), [sx, sy, sz] = turn.map(Math.sin) as V, [cx, cy, cz] = turn.map(Math.cos) as V;
    const R = [[cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx], [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx], [-sy, cy * sx, cy * cx]], T = [R[0]![0]!, R[1]![0]!, R[2]![0]!, 0, R[0]![1]!, R[1]![1]!, R[2]![1]!, 0, R[0]![2]!, R[1]![2]!, R[2]![2]!, 0, 3, -7, 11, 1] as Parameters<Manifold['transform']>[0];
    const frame = [0, 1, 2].map((k) => [R[0]![k]!, R[1]![k]!, R[2]![k]!] as V) as [V, V, V], turned = (part: Manifold, rest: Manifold): boolean => heldIn(engine, part.transform(T), rest.transform(T), frame, null);
    const tail = wedge(5, 4.4, 2), roofed = engine.Manifold.cube([30, 30, 6]).translate([-15, -15, -3]).subtract(block).subtract(engine.Manifold.cube([10, 10, 3], true).translate([0, 0, 4])).add(engine.Manifold.cube([12, 2, 1], true).translate([0, 0, 23]));
    expect([turned(block, rim(0.03)), turned(block, rim(0.3)), turned(tail, engine.Manifold.cube([30, 30, 5]).translate([-15, -15, -3]).subtract(tail)), turned(block, roofed)]).toEqual([false, true, true, true]);
  });

  it('tells in good time that nothing is in the way when the walls around a large part lean by a hair (review 3)', () => {
    // The round patch in its plate again, the wall around it leaning in by 0.01 mm: thousands of faces that each fill no more than a film.
    const round = engine.Manifold.cylinder(1.2, 20, 19.99, 1024), patch = round.refineToLength(0.35), rest = engine.Manifold.cube([80, 80, 6], true).translate([0, 0, -1.8]).subtract(round).add(engine.Manifold.cube([3, 3, 150]).translate([16, 16, 1.2])).refineToLength(0.6);
    heldIn(engine, patch, rest, FRAME, 6); // once before it is timed
    const t0 = performance.now(), free = heldIn(engine, patch, rest, FRAME, null), t1 = performance.now();
    console.log(`way out of ${patch.numTri()} triangles past ${rest.numTri()}, walls leaning by 0.01 mm: free in ${Math.round(t1 - t0)} ms`);
    expect(free).toBe(false);
    // Measured at about a tenth of this; before, it took seconds.
    expect(t1 - t0).toBeLessThan(1000);
  });

  it('counts no face that filling makes as skin: next to a seat, what the last check reads of the rest has none (review 3)', () => {
    // A ball with a dome on top, which the ball is made whole under, and a patch painted on its side, which gets a seat.
    const m = meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])));
    const cut = cutColours(engine, m, [packChoice(m, pick(m, (c) => Math.hypot(...c) > 25.03)), packChoice(m, pick(m, (c) => Math.hypot(c[1], c[2]) < 8 && c[0] > 0 && Math.hypot(...c) <= 25.03))]);
    const at = cut.findIndex((p) => !p.chosen), read: Local[] = [], made = cleanSplit(engine, m, cut, { ...SEAT, kind: 'none' }, null, { probe: { finished: (_, part, mesh) => (part === at ? void read.push(mesh) : undefined) } }), rest = made.parts[at]!;
    expect(made.failed).toBeNull();
    expect(made.parts.map((p) => [p.chosen, p.filled, p.seat]).sort()).toEqual([[false, true, true], [true, false, true], [true, true, false]]);
    // The rest as it is handed on has the faces that filling made under the dome, each made like a triangle of the model. (No
    // connector is asked for: the hole of a plug would take most of them away again.)
    const filled = area(rest.mesh, (t) => rest.mesh.source[t]! < -1);
    expect(filled).toBeGreaterThan(50);
    // The model had no repaired face. So what the last check of the skin read of the rest has none either: it reads the rest
    // again without what filling made, not the part as handed on.
    expect(read).toHaveLength(1);
    expect(read[0]!).not.toBe(rest.mesh);
    expect(area(read[0]!, (t) => read[0]!.source[t]! < -1)).toBe(0);
    expect(area(read[0]!, (t) => read[0]!.source[t]! >= 0)).toBeCloseTo(area(rest.mesh, (t) => rest.mesh.source[t]! >= 0), 1);
  });

  // With the smooth seams of main (cleanup numbers, what a step made, `safer`).
  it('is made again the same with a seat, whatever cleanup it was kept with, and makes a split of before without what came with the seat', () => {
    const m = meshOf(engine.Manifold.cube([40, 30, 8], true), 1), cut = cutObject(engine, m, pick(m, (c) => Math.abs(c[0]) < 6 && Math.abs(c[1]) < 6 && c[2] > 3.99)).parts;
    const first = cleanSplit(engine, m, cut, SEAT), again = cleanSplit(engine, m, cut, SEAT);
    expect([first.seated, first.safer, first.parts[0]!.connectors.length]).toEqual([1, false, 1]);
    // The very same parts: the volumes a step is kept with, and every triangle.
    expect(again.parts.map((p) => p.volumeMm3)).toEqual(first.parts.map((p) => p.volumeMm3));
    same(again, first);
    // A seat is always made the newest way: kept with an older cleanup number, it comes out the same.
    same(cleanSplit(engine, m, cut, { ...SEAT, cleanup: 2 }), first);
    // Without a seat, a split kept with cleanup 2 is made as then, and a new one as now: here both give the same plug.
    const then = cleanSplit(engine, m, cut, { ...SIZES, cleanup: 2 }), now = cleanSplit(engine, m, cut, SIZES);
    expect([then, now].map((r) => [r.seated, r.safer, r.parts[0]!.connectors.map((c) => c.kind)])).toEqual([[0, false, ['plug']], [0, false, ['plug']]]);
    expect(then.parts.map((p) => p.volumeMm3.toFixed(3))).toEqual(now.parts.map((p) => p.volumeMm3.toFixed(3)));
  }, 120_000);

  it('still says what a newer check held back when seats are asked for: three bands of a square rod', () => {
    // The rod of the smooth seams' review: a connector that would have been kept in place of its thin part is held back.
    const wide = 1.65, levels = [0, 10, 10.025, 10.275], positions = levels.flatMap((z) => [[0, 0], [wide, 0], [wide, wide], [0, wide]].flatMap(([x, y]) => [x!, y!, z])), indices = [0, 2, 1, 0, 3, 2, 12, 13, 14, 12, 14, 15];
    for (let l = 0; l < 3; l++) for (let k = 0; k < 4; k++) {
      const a = 4 * l + k, b = 4 * l + ((k + 1) % 4);
      indices.push(a, b, b + 4, a, b + 4, a + 4);
    }
    const m = connect({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }), band = (from: number, to: number): Uint8Array => pick(m, (c) => c[2] > from && c[2] >= 10 && c[2] <= to);
    const cut = cutColours(engine, m, [band(10.025, 11), band(9.99, 10.025)].map((on) => packChoice(m, on)));
    const plain = cleanSplit(engine, m, cut, SIZES), seat = cleanSplit(engine, m, cut, SEAT);
    expect([plain.safer, seat.safer]).toEqual([true, true]);
    expect(seat.parts.map((p) => p.volumeMm3.toFixed(3))).toEqual(plain.parts.map((p) => p.volumeMm3.toFixed(3)));
  }, 120_000);
});
