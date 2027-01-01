/**
 * An inlay cut along the way it comes out (cleanup 8), on a head made here. The upper lip hangs in front of its open mouth: straight
 * out the way it faces, the mouth came to nothing, and cut along its own edge it was held in the head.
 */
import { createHash } from 'node:crypto';
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, checkParts, cleanSplit, cutInlay, cutInlayAlong, cutInlayLeaned, cutObject, freeWay, loadEngine, MeshError, triangleArea, TriTree, wayOf, type Engine, type InlayCut, type OutSizes, type PartsCheckSizes, type PartsFinding, type TriMesh, type Vec3 } from '../src';
import { inMouth, inPocket, middleOf, modelOf, mouthHead, onLip, onRidge, onTooth, pickOn, pocketHead, type Whole } from './mouth';

const D = splitterDefaults, before = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm }, sizes = { ...before, mostAstray: D.inlayAstray }, P = D.inlayPlug, W = D.inlayWay;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
/** The part that comes off, and the body. */
const both = (cut: { parts: readonly { chosen: boolean; mesh: Whole }[] }): [Whole, Whole] => [cut.parts.find((p) => p.chosen)!.mesh, cut.parts.find((p) => !p.chosen)!.mesh];
/** The skin of a part that came from triangles for which `on` says so: mm2. Of the model itself: all of it. */
const skin = (q: Whole, on: (from: number) => boolean): number => q.source.reduce((s, from, t) => (from >= 0 && on(from) ? s + triangleArea(q.positions, q.indices, t) : s), 0);
/** What the part shares with the body, pulled straight out along `way` by each of some lengths: mm3, the most of them. */
function inTheWay(cut: InlayCut, way: Vec3): number {
  const [part, body] = both(cut).map(solidOf) as [Manifold, Manifold];
  return Math.max(...[0, 0.5, 1, 2, 3, 5, 8, 12, 18, 30].map((s) => part.translate([s * way[0], s * way[1], s * way[2]]).intersect(body).volume()));
}
const { thinReachNozzles, ...looks } = D.partsCheck, CHECK = { ...looks, thinMm: D.project.nozzleMm, thinReachMm: thinReachNozzles * D.project.nozzleMm };
/** What the check before printing finds: it reads the finished parts alone. */
function findings(parts: readonly Whole[], way: Vec3): PartsFinding[] {
  const work = checkParts(parts.map((mesh, i) => ({ mesh, ways: i ? [] : [way] })), [], CHECK);
  for (let r = work.next(); ; r = work.next()) if (r.done) return r.value;
}
/** All there is to a cut, as one number: every point and triangle of its parts, and what is told about it. */
function made(cut: InlayCut): string {
  const h = createHash('sha256');
  for (const { mesh, ...p } of cut.parts) h.update(JSON.stringify(p)).update(Buffer.from(mesh.positions.slice().buffer)).update(Buffer.from(mesh.indices.slice().buffer)).update(Buffer.from(mesh.source.slice().buffer));
  return h.update(JSON.stringify({ ...cut, parts: 0 })).digest('hex');
}

describe('an inlay cut along the way it comes out', () => {
  it('a mouth with teeth under an upper lip comes out under that lip with all its teeth, where before it was held from all around', () => {
    const m = modelOf(mouthHead(engine)), mouth = pickOn(m, inMouth), on = (f: number): boolean => !!mouth[f], teeth = (f: number): boolean => on(f) && onTooth(middleOf(m, f));
    // As it was: it cannot be cut straight back the way it faces, and cut along its own edge no connector lets it out.
    for (const s of [before, sizes]) expect(() => cutInlay(engine, m, mouth, s, P)).toThrow(MeshError);
    const was = cleanSplit(engine, m, cutObject(engine, m, mouth).parts, { fill: true, kind: 'auto', gapMm: D.pegs.gapMm, endGapMm: D.pegs.endGapMm, aroundMm: D.repair.aroundMm, widthsMm: [...D.pegs.widthsMm], overhangDeg: D.wayUp.overhangDeg, ...D.clean.sizes, insetsMm: [...D.clean.sizes.insetsMm] });
    expect(was.parts.find((p) => p.chosen)).toMatchObject({ connectors: [], why: 'held' });

    const cut = cutInlayAlong(engine, m, mouth, sizes, W), [part, body] = both(cut), all = skin(m, on);
    // Forward and a little down, and not to a side: the head is the same on the left and on the right.
    expect(cut.way[1]).toBeLessThan(-0.9);
    expect(cut.way[2]).toBeLessThan(-0.15);
    expect(Math.abs(cut.way[0])).toBeLessThan(0.01);
    expect(cut.parts).toHaveLength(2);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    // It comes straight out, with nothing in the way at any place, and the check before printing agrees.
    expect(inTheWay(cut, cut.way)).toBeLessThan(0.01);
    expect(findings([part, body], cut.way).filter((f) => f.kind !== 'thin')).toEqual([]);
    // All of every tooth, and the mouth but for the strip behind the lip, which stays on the head. Next to nothing of the head.
    expect(skin(m, teeth)).toBeGreaterThan(60);
    expect(skin(part, teeth)).toBeCloseTo(skin(m, teeth), 1);
    expect(skin(part, on)).toBeGreaterThan(0.88 * all);
    expect(skin(part, on) + cut.leftMm2).toBeCloseTo(all, -1);
    expect(skin(part, (f) => !on(f))).toBeLessThan(0.5);
    // The lip is whole, and none of it on the part.
    const lip = (f: number): boolean => onLip(middleOf(m, f));
    expect(skin(part, lip)).toBe(0);
    expect(skin(body, lip)).toBeCloseTo(skin(m, lip), 1);
    // A flat back to stand on, face up.
    expect(cut.share).toBeGreaterThan(0.7);
    expect(wayOf(part, cut.way.map((v) => -v) as Vec3, D.wayUp).contactMm2).toBeGreaterThan(0.9 * cut.areaMm2);
  });

  it('keeps clear of what hangs over it by the first of the clearances that works, and gives the same cut every time', () => {
    // Under this lip a piece of the head would come loose with 0.3 mm, the first of the defaults: it is cut with the next.
    const m = modelOf(mouthHead(engine, 25)), mouth = pickOn(m, inMouth), by = (...clearsMm: readonly number[]): string => made(cutInlayAlong(engine, m, mouth, sizes, { ...W, clearsMm })), one = by(0.5);
    expect(W.clearsMm).toEqual([0.3, 0.5, 0.8]);
    expect(() => by(0.3)).toThrow(MeshError);
    expect(by(...W.clearsMm)).toBe(one);
    // 60 mm clear of the lip nothing is left of the mouth, and it goes on to the next.
    expect(by(60, 0.5)).toBe(one);
    expect(by(0.5, 0.8)).toBe(one);
    expect(by(0.8)).not.toBe(one);
    expect(() => by(60)).toThrow(MeshError);
  });

  it('one that no straight way lets out is not cut', () => {
    // The lip hangs in front of more of the mouth than may stay behind.
    const deep = modelOf(mouthHead(engine, 21)), mouth = pickOn(deep, inMouth);
    expect(freeWay(engine, deep, mouth, W)).toBeNull();
    expect(() => cutInlayAlong(engine, deep, mouth, sizes, W)).toThrow(MeshError);
    // A hollow wider than the gap in front of it, above and below.
    const M = engine.Manifold, slot = modelOf(M.cube([40, 40, 40]).subtract(M.cube([28, 12, 20]).translate([6, 4, 10])).subtract(M.cube([28, 6, 4]).translate([6, -1, 18])).refineToLength(1)), inside = pickOn(slot, (c) => c[0] > 5.99 && c[0] < 34.01 && c[1] > 0.01 && c[1] < 16.01 && c[2] > 9.99 && c[2] < 30.01);
    expect(freeWay(engine, slot, inside, W)).toBeNull();
    expect(() => cutInlayAlong(engine, slot, inside, sizes, W)).toThrow(MeshError);
  });

  it('leaves alone what comes out the way it faces: an eye, and a mouth with nothing in front of it, are cut as before to the last corner', () => {
    const M = engine.Manifold, ball = modelOf(M.sphere(20, 96).refineToLength(1)), eye = pickOn(ball, (c) => c[1] > 0 && Math.hypot(c[0], c[2]) < 7);
    const face = modelOf(M.cube([40, 40, 40]).translate([-20, 0, -20]).subtract(M.sphere(1, 64).scale([12, 2, 7])).add(M.cylinder(2, 1.5, 0.8, 16).rotate([90, 0, 0]).translate([0, 2.2, 0])).refineToLength(1)), open = pickOn(face, (c) => c[1] > 0.001 && c[1] < 3 && Math.hypot(c[0] / 12, c[2] / 7) < 1.001);
    for (const [m, on] of [[ball, eye], [face, open]] as const) {
      expect(freeWay(engine, m, on, W)).toBeNull();
      expect(made(cutInlay(engine, m, on, sizes, P))).toBe(made(cutInlay(engine, m, on, before, P)));
    }
  });

  it.each([14, 20])('a wide open mouth, a pocket %i mm deep that rises behind the upper lip, comes out through its opening', (deep) => {
    const m = modelOf(pocketHead(engine, deep)), mouth = pickOn(m, inPocket), on = (f: number): boolean => !!mouth[f], all = skin(m, on);
    // Neither straight back nor along a way that shows nearly all of it.
    expect(() => cutInlay(engine, m, mouth, sizes, P)).toThrow(MeshError);
    expect(() => cutInlayAlong(engine, m, mouth, sizes, W)).toThrow(MeshError);
    for (const pocket of D.inlayPocket) {
      const cut = cutInlayAlong(engine, m, mouth, sizes, { ...W, ...pocket }), [part, body] = both(cut);
      expect(cut.way[1]).toBeLessThan(-0.85);
      for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
      expect(inTheWay(cut, cut.way)).toBeLessThan(0.01);
      // No wall of it is thinner than one line either.
      expect(findings([part, body], cut.way)).toEqual([]);
      expect(cut.leftShare ?? 0).toBeLessThan(D.pocketSaidShare);
      // Seen from in front the opening is full of it: next to none of the skin there stays on the head.
      const seen = (q: Whole, is: (f: number) => boolean): number => q.source.reduce((s, from, t) => {
        if (from < 0 || !is(from)) return s;
        const c = middleOf(q, t), [a, b, e] = [0, 1, 2].map((k) => { const v = 3 * q.indices[3 * t + k]!; return [q.positions[v]!, q.positions[v + 2]!]; }) as [number[], number[], number[]];
        return c[2] < 20 ? s + Math.abs((b[0]! - a[0]!) * (e[1]! - a[1]!) - (e[0]! - a[0]!) * (b[1]! - a[1]!)) / 2 : s;
      }, 0), open = seen(m, on);
      expect(seen(body, on)).toBeLessThan(0.02 * open);
      // The rest of it is covered by its own walls, one line wide.
      expect(seen(part, on)).toBeGreaterThan(0.8 * open);
      if (!('behind' in pocket.pocket)) expect(skin(part, (f) => !on(f))).toBeLessThan(0.5);
      expect(skin(part, on)).toBeLessThan(all);
    }
  });

  it('its walls are made thicker only where the check before printing finds one too thin, and then none of it is lost', () => {
    const m = modelOf(pocketHead(engine, 14)), mouth = pickOn(m, inPocket), [pocket] = D.inlayPocket, { leastWall: _, ...plain } = pocket!.pocket;
    const cut = (look: Partial<typeof W> & { check?: PartsCheckSizes }, walls = true): InlayCut => cutInlayAlong(engine, m, mouth, sizes, { ...W, ...pocket, ...(!walls && { pocket: plain }), ...look }), size = (c: InlayCut): number => c.parts.find((q) => q.chosen)!.volumeMm3;
    const bare = cut({}, false), thick = cut({ check: CHECK });
    expect(findings([both(bare)[0]], bare.way).some((f) => f.kind === 'thin')).toBe(true);
    expect(findings(both(thick), thick.way)).toEqual([]);
    // Its new walls end as evenly as the rim does, which leans from the way out: no stairs, whose tops would face that way at one height after the other.
    const [part] = both(thick), w = thick.way, stairs = new Map<number, number>();
    part.source.forEach((from, t) => {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = 3 * part.indices[3 * t + k]!; return [part.positions[v]!, part.positions[v + 1]!, part.positions[v + 2]!]; }) as [number[], number[], number[]], e = b.map((v, k) => v - a[k]!), f = c.map((v, k) => v - a[k]!);
      const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!], twice = Math.hypot(...n);
      const at = Math.round(20 * (a[0]! * w[0] + a[1]! * w[1] + a[2]! * w[2]));
      if (from < 0 && n[0]! * w[0] + n[1]! * w[1] + n[2]! * w[2] > 0.9995 * twice) stairs.set(at, (stairs.get(at) ?? 0) + twice / 2);
    });
    expect([...stairs.values()].filter((mm2) => mm2 > 0.1).length).toBeLessThan(3);
    // Thicker, by walls of one line: nothing was taken away.
    expect(size(thick)).toBeGreaterThan(size(bare) + 1);
    expect(size(thick)).toBeLessThan(1.25 * size(bare));
    // With a check that finds nothing it stays as it was.
    expect(size(cut({ check: { ...CHECK, thinMm: 0.05 } }))).toBeCloseTo(size(bare), 6);
  });

  // A wall that is missing for a stretch, behind the rim or right through to the front.
  it.each([[1, 0.8], [1.8, 0.8], [3, 0.8], [1.8, -1]])('a wall with a hollow of %s mm in it, from %s mm behind the front, is bridged by the thicker one', (wide, from) => {
    const hollow = engine.Manifold.cube([3, 3 - from, wide]).translate([-7, from, 16]), m = modelOf(pocketHead(engine, 14).subtract(hollow).refineToLength(0.8)), mouth = pickOn(m, inPocket), [pocket] = D.inlayPocket, { leastWall: _, ...plain } = pocket!.pocket;
    const cut = (q: NonNullable<OutSizes['pocket']>): InlayCut => cutInlayAlong(engine, m, mouth, sizes, { ...W, pocket: q, check: CHECK }), bare = cut(plain), thick = cut(pocket!.pocket), left = (c: InlayCut): number => skin(both(c)[1], (f) => !!mouth[f]);
    for (const p of thick.parts) {
      expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
      expect(solidOf(p.mesh).decompose()).toHaveLength(1);
    }
    expect(inTheWay(thick, thick.way)).toBeLessThan(0.01);
    expect(findings([both(bare)[0]], bare.way).some((f) => f.kind === 'thin')).toBe(true);
    expect(findings([both(thick)[0]], thick.way).filter((f) => f.kind === 'thin')).toEqual([]);
    expect(left(thick)).toBeLessThan(left(bare) + 0.01 * skin(m, (f) => !!mouth[f]));
    // Not past the front of the face.
    expect(both(thick)[0].positions.reduce((low, v, i) => (i % 3 === 1 ? Math.min(low, v) : low), Infinity)).toBeGreaterThan(-0.05);
  });

  it('a lip in the color of the mouth comes out in one piece with it, the hollow behind it filled, and looks the same from in front', () => {
    const m = modelOf(pocketHead(engine, 14, true)), mouth = pickOn(m, (c) => inPocket(c) || onRidge(c));
    expect(() => cutInlayAlong(engine, m, mouth, sizes, { ...W, ...D.inlayPocket[0]! })).toThrow(MeshError);
    const cut = cutInlayAlong(engine, m, mouth, sizes, { ...W, ...D.inlayPocket[1]! }), [part, body] = both(cut);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(inTheWay(cut, cut.way)).toBeLessThan(0.01);
    expect(cut.behindMm3).toBeGreaterThan(10);
    // Nothing too thin to print, nothing that runs into the head, nothing that catches; along its stepped rim there are teeth of a fraction of a mm2.
    expect(findings([part, body], cut.way).filter((f) => f.kind !== 'ragged' || f.areaMm2 > 0.2)).toEqual([]);
    // The lip went along, and next to nothing of its colour is seen on the head.
    const lip = (f: number): boolean => onRidge(middleOf(m, f));
    expect(skin(part, lip)).toBeGreaterThan(5 * skin(body, lip));
    expect(cut.leftShare ?? 0).toBeLessThan(D.pocketSaidShare);
    // Along the way out, what is met first lies where it lay before: on a grid over the opening, but for the seam round it.
    const w = cut.way, a: Vec3 = [1, 0, 0], b: Vec3 = [w[1] * a[2] - w[2] * a[1], w[2] * a[0] - w[0] * a[2], w[0] * a[1] - w[1] * a[0]], far = 100;
    const before = new TriTree(m.positions, m.indices), after = [part, body].map((q) => new TriTree(q.positions, q.indices)), mid = [0, 0, 0], own = [...mouth.keys()].filter((f) => mouth[f]);
    for (const f of own) middleOf(m, f).forEach((v, k) => { mid[k]! += v / own.length; });
    const first = (tree: TriTree, from: Vec3): number => { let near = Infinity; tree.ray(from, w.map((v) => -v) as Vec3, (_, s) => { near = Math.min(near, s); }); return near; };
    const n = 65, whose: number[] = [], differs: number[] = [];
    for (let i = 0; i < n * n; i++) {
      const c = -8 + 0.25 * (i % n), d = -8 + 0.25 * Math.floor(i / n), from = [0, 1, 2].map((k) => mid[k]! + c * a[k]! + d * b[k]! + far * w[k]!) as Vec3, [onPart, onBody] = after.map((t) => first(t, from)) as [number, number];
      whose.push(onPart < onBody ? 1 : 2);
      if (Math.abs(first(before, from) - Math.min(onPart, onBody)) > 0.05) differs.push(i);
    }
    // Only in the seam itself, where the part and the head are both within 0.5 mm.
    const seam = (i: number): boolean => new Set([-2, -1, 0, 1, 2].flatMap((x) => [-2, -1, 0, 1, 2].map((y) => whose[i + x + n * y]).filter(Boolean))).size === 2;
    expect(differs.filter((i) => !seam(i)).length).toBeLessThanOrEqual(3);
    expect(differs.length).toBeLessThan(0.06 * n * n);
  });

  it('where that hollow cannot be filled the lip stays on the face, and how much of what is seen stays there is told', () => {
    const m = modelOf(pocketHead(engine, 14, true)), mouth = pickOn(m, (c) => inPocket(c) || onRidge(c));
    const cut = cutInlayAlong(engine, m, mouth, sizes, { ...W, ...D.inlayPocket[2]! }), [part, body] = both(cut);
    for (const p of cut.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(inTheWay(cut, cut.way)).toBeLessThan(0.01);
    expect(findings([part, body], cut.way).filter((f) => f.kind !== 'ragged' || f.areaMm2 > 0.2)).toEqual([]);
    expect(skin(part, (f) => onRidge(middleOf(m, f)))).toBeLessThan(0.5);
    expect(skin(body, (f) => onRidge(middleOf(m, f)))).toBeGreaterThan(1);
    expect(skin(part, (f) => !!mouth[f])).toBeGreaterThan(10);
    expect(cut.leftShare).toBeGreaterThan(D.pocketSaidShare);
    expect(cut.behindMm3).toBeUndefined();
  });

  it('leans away from the underside of a lip that runs along the way out, and only then', () => {
    // A mark on the front of a block, with the middle of a lip right over its edge. The underside of that runs straight to the front, a hair's breadth above the edge of the mark.
    const M = engine.Manifold, block = (lip: boolean) => { const b = M.cube([40, 20, 40], true); return modelOf((lip ? b.add(M.cube([5, 8, 6], true).translate([0, -11, 9])) : b).refineToLength(0.6)); }, all = { ...sizes, whole: D.wholeMark.outline };
    const cut = (lip: boolean): { m: Whole; on: Uint8Array; was: InlayCut; now: ReturnType<typeof cutInlayLeaned> } => { const m = block(lip), on = pickOn(m, (c) => c[1] < -9.999 && c[1] > -10.001 && Math.abs(c[0]) < 8 && c[2] < 6.001 && c[2] > -6), was = cutInlay(engine, m, on, all, P); return { m, on, was, now: cutInlayLeaned(engine, m, on, all, P, was, D.inlayLean) }; };
    const { m, was, now } = cut(true), under = (f: number): boolean => { const c = middleOf(m, f); return c[1] < -10.3 && Math.abs(c[2] - 6) < 0.001; };
    expect(was.way[1]).toBeCloseTo(-1, 5);
    expect(skin(both(was)[0], under)).toBeGreaterThan(3);
    expect(now).not.toBeNull();
    // Down, to where the underside faces; none of it comes along, and the part comes straight out that way.
    expect(D.inlayLean.stepsDeg).toContain(now!.tiltDeg);
    expect(now!.way[2]).toBeCloseTo(-Math.sin((now!.tiltDeg * Math.PI) / 180), 2);
    expect(skin(both(now!)[0], under)).toBeLessThan(0.5);
    expect(inTheWay(now!, now!.way)).toBeLessThan(0.01);
    for (const p of now!.parts) expect(checkMesh(engine, p.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(cut(false).now).toBeNull();
  }, 120_000);

  it('what stands out is no pocket, however little of it faces one way', () => {
    const M = engine.Manifold, m = modelOf(M.cube([40, 40, 40]).translate([-20, 0, 0]).add(M.cylinder(12, 4, 5, 32).rotate([90, 0, 0]).translate([0, 0.5, 20])).refineToLength(1)), nose = pickOn(m, (c) => c[1] < -0.01);
    expect(freeWay(engine, m, nose, { ...W, ...D.inlayPocket[0]! })).toBeNull();
  });
});
