/** The flat seat of a clean split, on figures made here: a patch painted on a ball, a strip over a round back and over the edges of a box, a patch on a thin plate, and a dome that stands out. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, cleanSplit, connect, cutColours, cutObject, loadEngine, packChoice, type CleanPart, type CleanSizes, type CleanSplit, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { readTagged, skinMoved, solidOf, type Tag } from '../src/cleanSplit';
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
  const skin = (m: Local): number => area(m, (t) => m.source[t]! >= 0);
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
});
