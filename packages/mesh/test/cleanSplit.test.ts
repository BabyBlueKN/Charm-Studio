/** The clean split on figures made here: a dome on a back, an eye painted on, a long patch on a belly, and the end of a tail. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { checkMesh, cleanSplit, connect, cutObject, hollowPart, loadEngine, pegParts, volume, wayOf, type CleanSizes, type CleanSplit, type Engine, type ObjectPart, type TriMesh } from '../src/index';
import { triangleArea } from '../src/topology';
import { overlapping } from '../src/cleanSplit';
import { concat } from '../src/cut';
import { TriTree } from '../src/tree';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

type Local = TriMesh & { source: Int32Array };
const SIZES: CleanSizes = { fill: true, kind: 'auto', gapMm: 0.15, endGapMm: 0.4, aroundMm: 2.5, widthsMm: [6, 5, 4, 3], overhangDeg: 50, ledgeMm: 0.2, behindMm: 0.8, deepMm: 2, mostDeepMm: 4, leastDeepMm: 1, insetsMm: [0, 0.5, 1, 2, 3.5] };
/** As the app asks for a flat seat: on, as thick as the wall around a peg hole. */
const SEAT: Partial<CleanSizes> = { seat: true, seatMm: 1.2 };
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
/** The same body with two domes, apart from each other. */
const twice = (): Local => meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])).add(engine.Manifold.sphere(9, 64).translate([28, 0, 0])));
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
  it('keeps a hollow space that the model had: neither the rest nor an object is filled up', () => {
    const m = meshOf(engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])).subtract(engine.Manifold.sphere(10, 48)).subtract(engine.Manifold.sphere(3, 32).translate([0, 0, 32])));
    const { clean } = split(m, pick(m, (c) => dome(c) && Math.hypot(c[0], c[1], c[2] - 32) > 3.5)), [top, body] = clean.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    expect(clean.failed).toBeNull();
    expect(top.connectors).toHaveLength(1);
    const hollow = (4 / 3) * Math.PI * 10 ** 3, small = (4 / 3) * Math.PI * 3 ** 3;
    expect(volume(body.mesh)).toBeLessThan((4 / 3) * Math.PI * 25 ** 3 - 0.95 * hollow);
    expect(top.volumeMm3 + body.volumeMm3).toBeLessThan(volume(m) + 1);
    expect(top.volumeMm3 + body.volumeMm3).toBeGreaterThan(volume(m) - 0.05 * volume(m));
    expect(solid(top.mesh).volume()).toBeLessThan(solid(top.mesh).hull().volume() - 0.9 * small);
  });

  it('finds the way out from the face of this cut, whatever earlier cuts left on the part', () => {
    // The dome again, on a body that an earlier cut left with a flat side: the dome still comes off straight up.
    const flat = engine.Manifold.sphere(25, 96).add(engine.Manifold.sphere(9, 64).translate([0, 0, 28])).subtract(engine.Manifold.cube([60, 60, 60], true).translate([42, 0, 0])), q = flat.refineToLength(1.5).getMesh();
    const m0 = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), m = { ...m0, source: m0.source.map((s, t) => (middle(m0, t)[0] > 11.99 ? -1 : s)) };
    const { clean } = split(m, pick(m, (c) => dome(c) && c[0] < 11.9)), top = clean.parts[0]!;
    expect(clean.failed).toBeNull();
    expect(top.connectors).toHaveLength(1);
    expect(top.connectors[0]!.down[2]).toBeLessThan(-0.97);
    top.down!.forEach((d, k) => expect(d).toBeCloseTo(top.connectors[0]!.down[k]!, 6));
  });

  it('saves parts that are closed solids by where their points are, as an STL keeps them', () => {
    const closed = (q: TriMesh): boolean => {
      const id = new Map<string, number>(), of = (i: number): number => { const k = `${q.positions[3 * i]},${q.positions[3 * i + 1]},${q.positions[3 * i + 2]}`; return id.get(k) ?? (id.set(k, id.size), id.size - 1); }, edge = new Map<string, number>();
      for (let t = 0; t < q.indices.length; t += 3) {
        const c = [of(q.indices[t]!), of(q.indices[t + 1]!), of(q.indices[t + 2]!)];
        if (new Set(c).size < 3) return false;
        for (let k = 0; k < 3; k++) edge.set(`${c[k]}>${c[(k + 1) % 3]}`, (edge.get(`${c[k]}>${c[(k + 1) % 3]}`) ?? 0) + 1);
      }
      return [...edge].every(([k, n]) => n === 1 && edge.get(k.split('>').reverse().join('>')) === 1);
    };
    const m = domed(), a = split(m, pick(m, dome)), p = patched(), b = split(p, pick(p, (c) => (c[0] / 18) ** 2 + (c[1] / 18) ** 2 + (c[2] / 30) ** 2 > 1.004 && c[0] > 0));
    for (const made of [a, b]) {
      expect(made.clean.failed).toBeNull();
      for (let i = 0; i < made.cut.length; i++) if (closed(made.cut[i]!.mesh)) expect(closed(made.clean.parts[i]!.mesh)).toBe(true);
    }
    expect(closed(a.clean.parts[0]!.mesh) && closed(a.clean.parts[1]!.mesh)).toBe(true);
  });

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
      // Next to nothing: only the ledge at the seam, where the two touch on purpose, is met when one is moved sideways.
      expect(grown(0.8 * gapMm)).toBeLessThan(0.02 * side * gapMm + 0.3 + 2 * Math.sqrt(Math.PI * c.areaMm2) * SIZES.ledgeMm * gapMm);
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
    // With a flat seat, as the app asks for one: the eye lies in the surface, so it gets a flat underside, and still a plug.
    const flat = split(m, pick(m, (c) => Math.hypot(c[1], c[2]) < 3.2 && c[0] > 0), SEAT).clean, [seated, round] = flat.parts as [CleanSplit['parts'][0], CleanSplit['parts'][0]];
    console.log(`eye: without a seat plug ${eye.connectors[0]!.areaMm2.toFixed(2)} mm2, support ${eye.supportMm3!.toFixed(2)} mm3; with a seat (${seated.seat}) ${seated.connectors.map((c) => `${c.kind} ${c.areaMm2.toFixed(2)} mm2`).join('+')}, support ${seated.supportMm3!.toFixed(2)} mm3`);
    expect(flat.failed).toBeNull();
    for (const p of flat.parts) expect(sound(p.mesh)).toBe(true);
    expect([seated.seat, round.seat, seated.filled, flat.unfilled, flat.seated]).toEqual([true, true, false, 1, 1]);
    expect(seated.connectors.map((c) => c.kind)).toEqual(['plug']);
    // The plug stands inside the seat, so it is smaller than the one of the eye as cut, and the eye needs a little support around it.
    expect(seated.connectors[0]!.areaMm2).toBeGreaterThan(0.4 * eye.connectors[0]!.areaMm2);
    expect(seated.connectors[0]!.areaMm2).toBeLessThan(eye.connectors[0]!.areaMm2);
    expect(seated.connectors[0]!.depthMm).toBeGreaterThan(1.5);
    expect(seated.supportMm3).toBeLessThan(20);
    const s = together(m, flat.parts);
    expect(s.overlapMm3).toBeLessThan(0.2);
    expect(s.skinKept).toBeGreaterThan(0.999);
    expect(s.skinKept).toBeLessThan(1.001);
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
    // A flat seat is only for what lies in the surface. The end of a tail stands out: with a seat asked for, as the app does, it is made
    // exactly as without, with the same peg and the same support.
    const flat = split(tail, pick(tail, (c) => c[0] > 30), SEAT).clean, [was, now] = [end.clean.parts[0]!, flat.parts[0]!];
    console.log(`tail: without a seat peg ${was.connectors[0]!.areaMm2.toFixed(2)} mm2, support ${was.supportMm3!.toFixed(2)} mm3; with a seat asked for (${now.seat}) ${now.connectors.map((c) => `${c.kind} ${c.areaMm2.toFixed(2)} mm2`).join('+')}, support ${now.supportMm3!.toFixed(2)} mm3`);
    expect([flat.failed, flat.unfilled, flat.seated]).toEqual([null, 0, 0]);
    expect(flat.parts.map((p) => p.seat)).toEqual([false, false]);
    expect(now.connectors.map((c) => [c.kind, c.areaMm2, c.depthMm])).toEqual(was.connectors.map((c) => [c.kind, c.areaMm2, c.depthMm]));
    expect(now.connectors[0]!.areaMm2).toBeGreaterThan(20);
    expect(now.supportMm3).toBe(was.supportMm3);
    expect(now.supportMm3).toBeLessThan(20);
    expect(flat.parts.map((p) => p.volumeMm3)).toEqual(end.clean.parts.map((p) => p.volumeMm3));
  });

  it('leaves a part that failed as it was cut, and lets nothing of the others into its place', () => {
    // Two domes, each a part of its own. The first try is made to fail for the first dome: the second is made without it.
    const m = twice(), cut = cutObject(engine, m, pick(m, dome)).parts;
    expect(cut.map((p) => p.chosen)).toEqual([true, true, false]);
    const usual = cleanSplit(engine, m, cut, SIZES), tries: number[][] = [];
    expect(usual.failed).toBeNull();
    expect(usual.parts.map((p) => p.connectors.length)).toEqual([1, 1, 0]);
    expect(together(m, usual.parts).overlapMm3).toBeLessThan(0.02);
    const again = cleanSplit(engine, m, cut, SIZES, null, { seam: (n, left) => (tries.push([n, ...left]), n === 1 ? 0 : undefined) });
    expect(tries).toEqual([[1], [2, 0]]);
    expect(again.failed).toBeNull();
    for (const p of again.parts) expect(sound(p.mesh)).toBe(true);
    // The dome that failed is the very part that was cut, and is said to have no connector.
    expect(again.parts[0]!.mesh).toBe(cut[0]!.mesh);
    expect([again.parts[0]!.volumeMm3, again.parts[0]!.filled, again.parts[0]!.connectors, again.parts[0]!.why]).toEqual([cut[0]!.volumeMm3, false, [], 'unsafe']);
    // The other is done as before, and the rest is made whole under it only.
    expect(again.parts[1]!.connectors).toHaveLength(1);
    expect(again.parts[1]!.filled).toBe(true);
    expect(again.parts[2]!.filled).toBe(true);
    // No two parts lie in one place, and nothing but the room around the one connector is missing.
    for (let i = 0; i < 3; i++) for (let k = i + 1; k < 3; k++) expect(solid(again.parts[i]!.mesh).intersect(solid(again.parts[k]!.mesh)).volume()).toBeLessThan(0.01);
    const t = together(m, again.parts);
    expect(t.overlapMm3).toBeLessThan(0.02);
    expect(t.missingMm3).toBeLessThan(together(m, usual.parts).missingMm3);
  });

  it('tries no more than three times, and then hands the parts back as they were cut', () => {
    const m = twice(), cut = cutObject(engine, m, pick(m, dome)).parts;
    // Each try fails for a part that has not failed yet: the longest way through.
    let tries = 0;
    const made = cleanSplit(engine, m, cut, SIZES, null, { seam: (n, left) => (tries = n, [0, 1].find((i) => !left.has(i)) ?? null) });
    expect(tries).toBe(3);
    expect(made.failed).not.toBeNull();
    expect(made.parts.map((p) => p.mesh)).toEqual(cut.map((p) => p.mesh));
    expect(made.parts.map((p) => p.why)).toEqual(['unsafe', 'unsafe', null]);
    expect(together(m, made.parts).overlapMm3).toBeLessThan(0.01);
    // With none to blame the next try is without connectors, and that is the last.
    tries = 0;
    expect(cleanSplit(engine, m, cut, SIZES, null, { seam: (n) => (tries = n, null) }).failed).not.toBeNull();
    expect(tries).toBe(2);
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

it('finds parts that a cut made lie in one another, not what the shells of the model already shared', () => {
  const box = (at: [number, number, number], size: [number, number, number]) => engine.Manifold.cube(size).translate(at);
  const plain = (m: Manifold): Local => { const q = m.getMesh(); return connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); };
  const both = (a: Local, b: Local): Local => concat([a, b]);
  // One shell, cut in two: nothing shared.
  const ball = engine.Manifold.sphere(20, 96), half = box([-30, -30, 0], [60, 60, 30]);
  const top = meshOf(ball.intersect(half)), bottom = meshOf(ball.subtract(half));
  expect(overlapping(engine, meshOf(ball), [bottom, top])).toBe(false);
  // The top half with a 1 by 1 by 1 mm peg into the bottom one: made by the cut, found.
  expect(overlapping(engine, meshOf(ball), [bottom, meshOf(ball.intersect(half).add(box([0, 0, -1], [1, 1, 1.5])))])).toBe(true);
  // Two painted shells meeting on a curved seam, 0.004 mm into each other over the whole of it: as they were, so not the cut's doing.
  const bowl = (lift: number) => engine.Manifold.cube([40, 40, 10]).refineToLength(0.8).warp((v) => { v[2] += lift + 0.006 * ((v[0] - 20) ** 2 + (v[1] - 20) ** 2); });
  const low = plain(bowl(0)), high = plain(bowl(9.996)), whole = both(low, high);
  const started = performance.now();
  expect(overlapping(engine, whole, [low, high])).toBe(false);
  expect(performance.now() - started).toBeLessThan(10_000);
  // The same, with a peg going 1 mm from the upper shell into the lower: found.
  expect(overlapping(engine, whole, [low, plain(bowl(9.996).add(box([20, 20, 9], [1, 1, 1.5])))])).toBe(true);
  // The film the shells shared goes and a peg as large takes its place: as much shared as before, but in a new place, so found.
  const under = plain(box([0, 0, 0], [50, 50, 10])), filmed = plain(box([1, 1, 9.996], [48, 48, 10]));
  expect(overlapping(engine, both(under, filmed), [under, plain(box([1, 1, 10], [48, 48, 10]).add(box([20, 20, 8.976], [3, 3, 1.1])))])).toBe(true);
  // Four blocks in a row, each 0.00008 mm into the next where the cut made them: 0.008 mm3 at each of three seams. Each pair is judged
  // by itself, as after filling, so rounding along many seams does not add up to a collision; one seam twice as deep is found.
  const row = plain(box([0, 0, 0], [40, 10, 10])), blocks = (deep: number[]) => [0, 1, 2, 3].map((i) => plain(box([10 * i, 0, 0], [10 + (deep[i] ?? 0), 10, 10])));
  expect(overlapping(engine, row, blocks([0.00008, 0.00008, 0.00008]))).toBe(false);
  expect(overlapping(engine, row, blocks([0.00008, 0.00012, 0.00008]))).toBe(true);
  // A part that cannot be made a solid cannot be measured: never taken as fine.
  const open = { ...top, indices: top.indices.slice(3) };
  expect(() => overlapping(engine, meshOf(ball), [bottom, open])).toThrow(/could not be checked/);
});

it('finds a part changed in place that grows into a part next to it, and not one that stays out of the way', async () => {
  const { growsInto } = await import('../src/cleanSplit');
  const solidMesh = (m: Manifold): Local => { const q = m.getMesh(); const c = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }); return { ...c, source: c.source.map((_, t) => t) }; };
  const before = solidMesh(engine.Manifold.cube([10, 10, 10])), wall = solidMesh(engine.Manifold.cube([2, 10, 10]).translate([10, 0, 0]));
  // Grown 0.5 mm into the wall: found. Grown the same on the other side, away from it: not.
  expect(growsInto(engine, before, solidMesh(engine.Manifold.cube([10.5, 10, 10])), [wall])).toBe(true);
  expect(growsInto(engine, before, solidMesh(engine.Manifold.cube([10.5, 10, 10]).translate([-0.5, 0, 0])), [wall])).toBe(false);
});
