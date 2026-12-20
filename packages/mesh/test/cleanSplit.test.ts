/** The clean split on figures made here: a dome on a back, an eye painted on, a long patch on a belly, and the end of a tail. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, cleanSplit, connect, cutObject, hollowPart, loadEngine, pegParts, volume, wayOf, type CleanSizes, type CleanSplit, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { triangleArea } from '../src/topology';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50 };
const meshOf = (s: Manifold, edge = 1.5): Local => {
  const q = s.refineToLength(edge).getMesh();
  return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts });
};
const middle = (m: TriMesh, t: number): [number, number, number] => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + m.positions[3 * m.indices[3 * t + c]! + k]! / 3, 0)) as [number, number, number];
const pick = (m: TriMesh, yes: (c: [number, number, number]) => boolean): Uint8Array => Uint8Array.from({ length: m.indices.length / 3 }, (_, t) => Number(yes(middle(m, t))));
/** Closed, the right way round and with thickness everywhere. Where a new face leaves through the skin, rounding may let a few triangles cross. */
const sound = (m: TriMesh): boolean => { const h = checkMesh(engine, m); return h.ready && h.issues.every((i) => i.kind === 'self-intersecting' && i.count <= 6); };
const solid = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));

/** A round body with a dome on its back. */
const domed = (): Local => meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])));
const dome = (c: [number, number, number]): boolean => Math.hypot(...c) > 25.03;
/** A body with a strip on its belly that stands out a little, 5 wide and 30 long. */
const patched = (): Local => meshOf(engine.Manifold.sphere(1, 96).scale([18, 18, 30]).add(engine.Manifold.sphere(1, 96).scale([18, 18, 30]).intersect(engine.Manifold.cube([40, 5, 30], true).translate([20, 0, 0])).translate([1.2, 0, 0])));
/** A body with a tail that ends in a cone. */
const tailed = (): Local => meshOf(engine.Manifold.sphere(20, 96).add(engine.Manifold.cylinder(22, 4, 4, 48).rotate([0, 90, 0]).translate([15, 0, 0])).add(engine.Manifold.cylinder(12, 4, 0.4, 48).rotate([0, 90, 0]).translate([37, 0, 0])));

/** Cuts, then cleans. */
function split(m: Local, chosen: Uint8Array, sizes: Partial<CleanSizes> = {}): { cut: ObjectPart[]; clean: CleanSplit } {
  const cut = cutObject(engine, m, chosen).parts;
  return { cut, clean: cleanSplit(engine, m, cut, { ...SIZES, ...sizes }) };
}
/** What is missing when the parts are put together again, where they run into each other, and how much of the skin of the model is still on them: the seam shows only where skin is lost. */
function together(m: Local, parts: readonly { mesh: Local }[]): { missingMm3: number; overlapMm3: number; skinKept: number } {
  const all = parts.map((p) => solid(p.mesh)), gone = solid(m).subtract(engine.Manifold.union(all)), area = (q: TriMesh, yes: (t: number) => boolean): number => { let sum = 0; for (let t = 0; t < q.indices.length / 3; t++) if (yes(t)) sum += triangleArea(q.positions, q.indices, t); return sum; };
  let overlap = 0;
  for (let i = 0; i < all.length; i++) for (let k = i + 1; k < all.length; k++) overlap += all[i]!.intersect(all[k]!).volume();
  return { missingMm3: gone.volume(), overlapMm3: overlap, skinKept: parts.reduce((n, p) => n + area(p.mesh, (t) => p.mesh.source[t]! >= 0), 0) / area(m, () => true) };
}

describe('a clean split', () => {
  it.each(['plug', 'bars', 'peg'] as const)('makes the hole of a %s deeper than the connector is long, by the end gap at least', (kind) => {
    for (const endGapMm of [0.4, 0.05]) {
      const m = domed(), { clean } = split(m, pick(m, dome), { kind, endGapMm }), [top, body] = clean.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
      expect(clean.failed).toBeNull();
      const c = top.connectors[0]!, end = Math.max(endGapMm, SIZES.gapMm); // never less than the gap at the sides
      expect(c.kind).toBe(kind);
      expect(c.holeMm).toBeGreaterThanOrEqual(c.depthMm + end - 1e-9);
      // Measured on the parts, along the way the connector goes in: its end, and the bottom of the hole in the rest.
      const along = (q: TriMesh, i: number): number => q.positions[3 * i]! * c.down[0] + q.positions[3 * i + 1]! * c.down[1] + q.positions[3 * i + 2]! * c.down[2];
      let tip = -Infinity, bottom = -Infinity;
      for (let i = 0; i < top.mesh.positions.length / 3; i++) tip = Math.max(tip, along(top.mesh, i));
      body.mesh.source.forEach((from, t) => {
        if (from < 0) for (let k = 0; k < 3; k++) bottom = Math.max(bottom, along(body.mesh, body.mesh.indices[3 * t + k]!));
      });
      expect(bottom - tip).toBeGreaterThan(end - 1e-3);
      expect(bottom - tip).toBeLessThan(end + 0.01); // and no deeper than it has to be
      // Put together, nothing of the connector touches the rest.
      expect(solid(top.mesh).intersect(solid(body.mesh)).volume()).toBeLessThan(1e-3);
    }
  });

  it('makes the back whole under a dome, mates the dome to it, and gives it a plug to stand on', () => {
    const m = domed(), { cut, clean } = split(m, pick(m, dome)), [top, body] = clean.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    expect(clean.failed).toBeNull();
    expect(clean.parts.map((p) => p.chosen)).toEqual([true, false]);
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    expect([top.filled, body.filled, clean.unfilled]).toEqual([true, true, 0]);
    // The back carries on its curve: the body has gained, the dome has given that up and has a hollow underside.
    expect(top.volumeMm3).toBeGreaterThan(cut[0]!.volumeMm3 + 200);
    expect(body.volumeMm3).toBeLessThan(cut[1]!.volumeMm3 - 200);
    expect(top.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(top.connectors[0]!.share).toBeGreaterThan(0.7);
    expect(top.supportMm3).toBeLessThan(0.01 * top.volumeMm3);
    // Together again: only the room around the plug is missing, away from where the seam shows.
    const t = together(m, clean.parts), c = top.connectors[0]!, ring = 2 * Math.sqrt(Math.PI * c.areaMm2) * 0.15 * (c.depthMm + 8) + c.areaMm2 * 0.15;
    expect(t.overlapMm3).toBeLessThan(0.5);
    expect(t.missingMm3).toBeLessThan(2.5 * ring);
    expect(t.missingMm3).toBeGreaterThan(0.2 * ring);
    expect(t.skinKept).toBeGreaterThan(0.999);
    expect(t.skinKept).toBeLessThan(1.001);
    // The skin of the model is on the parts as it was.
    const skin = new TriTree(m.positions, m.indices);
    for (const p of clean.parts) p.mesh.source.forEach((s, f) => { if (s >= 0) for (let k = 0; k < 3; k++) expect(skin.nearest(...(Array.from(p.mesh.positions.subarray(3 * p.mesh.indices[3 * f + k]!, 3 * p.mesh.indices[3 * f + k]! + 3)) as [number, number, number]))).toBeLessThan(1e-3); });
  });

  it('only fills, or only connects, and leaves the parts alone when neither is asked for', () => {
    const m = domed(), chosen = pick(m, dome), cut = cutObject(engine, m, chosen).parts;
    const fill = cleanSplit(engine, m, cut, { ...SIZES, kind: 'none' }), t = together(m, fill.parts);
    expect(fill.parts[0]!.connectors).toEqual([]);
    expect(fill.parts[0]!.why).toBe('off');
    expect(fill.parts[1]!.volumeMm3).toBeGreaterThan(cut[1]!.volumeMm3 + 5);
    // Where the dome sat, the back is round again.
    const b = fill.parts[1]!.mesh;
    b.source.forEach((s, f) => { if (s < -1) for (let k = 0; k < 3; k++) expect(Math.abs(Math.hypot(...b.positions.subarray(3 * b.indices[3 * f + k]!, 3 * b.indices[3 * f + k]! + 3)) - 25)).toBeLessThan(0.3); });
    expect(b.source.some((s) => s < -1)).toBe(true);
    expect(t.missingMm3).toBeLessThan(0.5);
    expect(t.overlapMm3).toBeLessThan(0.5);
    const plug = cleanSplit(engine, m, cut, { ...SIZES, fill: false });
    expect(plug.parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(plug.parts[0]!.filled).toBe(false);
    expect(together(m, plug.parts).overlapMm3).toBeLessThan(0.5);
    const none = cleanSplit(engine, m, cut, { ...SIZES, fill: false, kind: 'none' });
    expect(none.parts.map((p) => p.mesh)).toEqual(cut.map((p) => p.mesh));
  });

  it('keeps the gap that was asked for all around a connector', () => {
    const m = domed(), chosen = pick(m, dome), cut = cutObject(engine, m, chosen).parts;
    for (const gapMm of [0.1, 0.4]) {
      const { parts } = cleanSplit(engine, m, cut, { ...SIZES, gapMm }), [a, b] = parts.map((p) => solid(p.mesh)) as [Manifold, Manifold];
      // Grown by a little less than the gap it does not touch the hole; grown by a little more it does.
      const grown = (by: number): number => a.intersect(engine.Manifold.union([b, b.translate([by, 0, 0]), b.translate([-by, 0, 0]), b.translate([0, by, 0]), b.translate([0, -by, 0])])).volume();
      const c = parts[0]!.connectors[0]!, side = 2 * Math.sqrt(Math.PI * c.areaMm2) * c.depthMm;
      expect(grown(0.8 * gapMm)).toBeLessThan(0.02 * side * gapMm + 0.3);
      expect(grown(1.6 * gapMm)).toBeGreaterThan(0.05 * side * gapMm);
    }
  });

  it('leaves an eye that is painted on as it was cut, and gives it a plug almost its own size', () => {
    const m = meshOf(engine.Manifold.sphere(25, 128), 1), { clean } = split(m, pick(m, (c) => Math.hypot(c[1], c[2]) < 3.2 && c[0] > 0)), [eye, body] = clean.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    expect(clean.failed).toBeNull();
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    expect([eye.filled, clean.unfilled]).toEqual([false, 1]);
    expect(eye.connectors.map((c) => c.kind)).toEqual(['plug']);
    expect(eye.connectors[0]!.share).toBeGreaterThan(0.6);
    expect(eye.connectors[0]!.depthMm).toBeGreaterThan(1.5);
    expect(eye.supportMm3).toBeLessThan(2);
    expect(body.connectors).toEqual([]);
    const t = together(m, clean.parts);
    expect(t.overlapMm3).toBeLessThan(0.2);
    expect(t.skinKept).toBeGreaterThan(0.999);
    expect(t.skinKept).toBeLessThan(1.001);
  });

  it('gives a long patch rectangles along its length, and a tail end a peg', () => {
    const m = patched(), { clean } = split(m, pick(m, (c) => (c[0] / 18) ** 2 + (c[1] / 18) ** 2 + (c[2] / 30) ** 2 > 1.004 && c[0] > 0)), strip = clean.parts[0]!;
    expect(clean.failed).toBeNull();
    for (const p of clean.parts) expect(sound(p.mesh)).toBe(true);
    expect(strip.connectors.map((c) => c.kind)).toEqual(['bars']);
    expect(together(m, clean.parts).overlapMm3).toBeLessThan(0.5);
    // A choice by the user wins over what its shape suggests.
    const cut = cutObject(engine, m, pick(m, (c) => (c[0] / 18) ** 2 + (c[1] / 18) ** 2 + (c[2] / 30) ** 2 > 1.004 && c[0] > 0)).parts;
    expect(cleanSplit(engine, m, cut, { ...SIZES, kind: 'plug' }).parts[0]!.connectors.map((c) => c.kind)).toEqual(['plug']);

    const tail = tailed(), end = split(tail, pick(tail, (c) => c[0] > 30));
    expect(end.clean.failed).toBeNull();
    for (const p of end.clean.parts) expect(sound(p.mesh)).toBe(true);
    expect(end.clean.parts[0]!.connectors.map((c) => c.kind)).toEqual(['peg']);
    expect(end.clean.parts[0]!.connectors[0]!.areaMm2).toBeGreaterThan(8);
    expect(together(tail, end.clean.parts).overlapMm3).toBeLessThan(0.5);
  });

  it('lets a part that was split off be hollow, and pegs leave it alone (S11)', () => {
    const tail = tailed(), { clean } = split(tail, pick(tail, (c) => c[0] > 30)), flame = clean.parts[0]!;
    const room = hollowPart(engine, flame.mesh, { wallMm: 1.2, solidMm: 0, leastMm3: 20, ridgeMm: 20 });
    expect(room).not.toBeNull();
    expect(room!.hollowMm3).toBeGreaterThan(20);
    expect(sound(room!.mesh)).toBe(true);
    expect(wayOf(room!.mesh, flame.connectors[0]!.down, SIZES).shutInMm3).toBeLessThan(40);
    // Loose pegs on top of the connector: found without a failure, and none where there is no room.
    const pegged = pegParts(engine, clean.parts.map((p) => p.mesh), { widthsMm: [6, 5, 4, 3], deep: [1.5, 1], gapMm: 0.15, endGapMm: 0.4, wallMm: 1.2, mouthMm: 0.4, edge: 0.15 });
    for (const p of pegged.parts) expect(sound(p)).toBe(true);
    expect(volume(pegged.parts[0]!)).toBeGreaterThan(0);
  });
});
