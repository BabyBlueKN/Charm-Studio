import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { acrossOf, checkMesh, connect, cutAtPlane, holeMeshes, joinFace, joinMade, joinShow, joinStart, loadEngine, pegMesh, pegParts, pegTestPiece, type Engine, type JoinAsk, type PegJoint, type PegOverride, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

/** The numbers of the connector sliders (CX-57): gap, turn, one or two, distance apart and place, and the quick picture of them. */
const sizes = splitterDefaults.pegs, square = Math.SQRT1_2;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const zs = (m: TriMesh): number[] => Array.from(m.positions).filter((_, i) => i % 3 === 2);
const box = (x: number, y: number, z = 40): Local[] => cutAtPlane(engine, meshOf(engine.Manifold.cube([x, y, z], true)), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.min(...zs(a)) - Math.min(...zs(b)));
/** Made, closed, no nearer to each other than the gap, and nothing through the skin nearer than the wall. */
function made(x: number, y: number, o: PegOverride, layout?: number): PegJoint {
  const raw = box(x, y), { joints: [joint], parts } = pegParts(engine, raw, sizes, [], { joints: () => ({ on: 0, ...o }), down: () => [0, 0, -1], ...(layout && { layout }) }), [low, high] = parts as [TriMesh, TriMesh], gap = o.gapMm ?? o.taper?.gapMm ?? sizes.gapMm;
  // Round the corners of a taper, made of short straight lines, it is a little less.
  const least = o.mode === 'taper' ? 0.92 * gap : gap;
  parts.forEach((q) => expect(checkMesh(engine, q)).toMatchObject({ ready: true, shells: 1 }));
  const room = solidOf(low).trimByPlane([0, 0, 1], 1).minGap(solidOf(high), 3);
  expect(room).toBeGreaterThan(least - 0.02);
  expect(room).toBeLessThan(gap + 0.06);
  const skin = engine.Manifold.cube([x + 1, y + 1, 42], true).subtract(engine.Manifold.cube([x, y, 50], true));
  expect(solidOf(raw[1]!).subtract(solidOf(high)).minGap(skin, 5)).toBeGreaterThan(0.75);
  return joint!;
}

describe('the numbers of a connector', () => {
  it('keep the gap that was chosen, all round and at the end', () => {
    for (const gapMm of [0.05, 0.3, 0.5]) for (const mode of ['on', 'pin'] as const) {
      const j = made(40, 30, { mode, gapMm });
      expect(j.gapMm).toBe(gapMm);
      // The hole drawn is the hole made.
      const [hole] = holeMeshes(engine, j, sizes);
      expect(Math.min(...zs(hole!.shape))).toBeCloseTo(0, 3);
    }
    made(40, 30, { mode: 'taper', taper: { gapMm: 0.4 } });
  });
  it('turn a peg round its own axis', () => {
    for (const turnDeg of [-30, 0, 20, 45]) {
      const j = made(40, 30, { mode: 'on', turnDeg });
      expect(j.place!.turnDeg).toBeCloseTo(turnDeg, 3);
      expect(j.smaller).toBeUndefined();
    }
    // Where it has room one way only it gets narrower.
    const tight = made(60, 14, { mode: 'on', widthMm: 9, turnDeg: 45 }, 9);
    expect(tight.posts![0]!.widthMm).toBeLessThan(9);
    expect(tight.smaller).toMatchObject({ widthMm: 9 });
    // From peg layout 13 on too, with the wall of 1.2 mm that it has then; a loose one likewise.
    const now = made(60, 14, { mode: 'on', loose: false, widthMm: 10, turnDeg: 45 });
    expect(now.posts![0]!.widthMm).toBeLessThan(10);
    expect(now.smaller).toMatchObject({ widthMm: 10 });
    const { joints: [loose] } = pegParts(engine, box(60, 14), sizes, [], { joints: () => ({ mode: 'on', loose: true, widthMm: 10, turnDeg: 45 }), down: () => [0, 0, -1] });
    expect(loose!.pegs[0]!.widthMm).toBe(now.posts![0]!.widthMm);
    expect(loose!.smaller).toMatchObject({ widthMm: 10 });
  });
  it('make one pin or two, as far apart as asked and no nearer than a wall allows', () => {
    expect(made(60, 30, { mode: 'pin', count: 1 }).pins).toHaveLength(1);
    const two = made(60, 30, { mode: 'pin', count: 2, widthMm: 4, betweenMm: 20 });
    expect(two.pins).toHaveLength(2);
    expect(two.place!.betweenMm).toBeCloseTo(20, 2);
    const near = made(60, 30, { mode: 'pin', count: 2, widthMm: 4, betweenMm: 5 });
    expect(near.place!.betweenMm).toBeGreaterThanOrEqual(4 + 2 * (sizes.gapMm + sizes.mouthMm) + sizes.pin.wallMm - 1e-6);
    expect(near.smaller).toMatchObject({ betweenMm: 5 });
    const far = made(60, 30, { mode: 'pin', count: 2, widthMm: 4, betweenMm: 80 });
    expect(far.place!.betweenMm).toBeLessThan(56);
    expect(far.smaller).toMatchObject({ betweenMm: 80 });
    expect(made(11, 11, { mode: 'pin', count: 2 }).smaller).toMatchObject({ count: 2 });
  });
  it('move it on the cut, and stop at the edge', () => {
    for (const o of [{ mode: 'on', widthMm: 6 }, { mode: 'pin', count: 1, widthMm: 5 }, { mode: 'pin', count: 2, widthMm: 4, betweenMm: 14 }, { mode: 'taper', taper: { coverShare: 0.2 } }] as PegOverride[]) {
      const j = made(60, 40, { ...o, at: [6, -5] });
      expect(j.place!.at[0]).toBeCloseTo(6, 1);
      expect(j.place!.at[1]).toBeCloseTo(-5, 1);
      expect(j.smaller?.at).toBeUndefined();
      const p = j.posts?.[0] ?? j.pins?.[0];
      if (p && !j.pins?.[1]) expect(p.at.slice(0, 2)).toEqual([expect.closeTo(j.centre[0] + 6, 1), expect.closeTo(j.centre[1] - 5, 1)]);
      const edge = made(60, 40, { ...o, at: [200, 0] });
      expect(edge.place!.at[0]).toBeGreaterThan(10);
      expect(edge.place!.at[0]).toBeLessThan(30);
      expect(edge.smaller).toMatchObject({ at: [200, 0] });
    }
  });
  it('are not looked at in a split kept before there were sliders', () => {
    const at = (o: PegOverride) => pegParts(engine, box(40, 30), sizes, [], { layout: 5, joints: () => o, down: () => [0, 0, -1] }).joints[0]!;
    expect(at({ mode: 'on', at: [5, 5], gapMm: 0.5, turnDeg: 20 }).posts).toEqual(at({ mode: 'on' }).posts);
  });
  it('count right and up as seen from before the figure, whichever part it is seen from', () => {
    for (const way of [[0, 0, 1], [0, 1, 0], [1, 0, 0], [square, 0, square]] as Vec3[]) for (const k of ['right', 'up'] as const) acrossOf(way)[k].forEach((v, i) => expect(v).toBeCloseTo(acrossOf(way.map((w) => -w) as Vec3)[k][i]!, 9));
    expect(acrossOf([0, -1, 0]).right[0]).toBe(1);
    expect(acrossOf([0, -1, 0]).up[2]).toBe(1);
    expect(acrossOf([0, 0, -1]).up[1]).toBe(1);
  });
});

it.each(['pin', 'd', 'hex'] as const)('matches both samples and the hole to the %s section', (shape) => {
  const like = shape === 'pin' ? { kind: 'pin' as const, widthMm: 6 } : { kind: 'peg' as const, shape, widthMm: 6 };
  const piece = connect(pegTestPiece(engine, [0.2], sizes, like));
  expect(checkMesh(engine, piece)).toMatchObject({ ready: true, shells: 3 });
  const [block, ...samples] = solidOf(piece).decompose().sort((a, b) => b.volume() - a.volume());
  for (const sample of samples) {
    const { min, max } = sample.boundingBox();
    if (shape === 'pin') expect(max[0] - min[0]).toBeCloseTo(6, 2);
    expect(max[1] - min[1]).toBeCloseTo(shape === 'hex' ? 6 / Math.cos(Math.PI / 6) : 6, 2);
    expect(max[2] - min[2]).toBeCloseTo(shape === 'pin' ? 20 : shape === 'd' ? 4.5 : 6, 2);
  }
  const top = meshOf(block!).positions, rim = [];
  for (let i = 0; i < top.length; i += 3) {
    const x = top[i]!, y = top[i + 1]!;
    if (top[i + 2] === 12 && x > 0 && x < 15 && y > 0 && y < 13) rim.push([x, y] as const);
  }
  expect(Math.min(...rim.map(([, y]) => y))).toBeCloseTo(7.5 - (shape === 'd' ? 1.7 : 3.2), 2);
  if (shape === 'hex') expect(rim).toHaveLength(6);
  if (shape === 'pin') expect(rim).toHaveLength(64);
});

it('the test piece of a joint has its thickness, and is as before without one', () => {
  const gaps = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3], plain = pegTestPiece(engine, gaps, sizes), volume = (m: TriMesh): number => solidOf(connect(m)).volume();
  expect(pegTestPiece(engine, gaps, sizes, { kind: 'peg', widthMm: 5 })).toEqual(plain);
  for (const kind of ['peg', 'pin'] as const) {
    const piece = pegTestPiece(engine, gaps, sizes, { kind, widthMm: 8 });
    expect(checkMesh(engine, connect(piece))).toMatchObject({ ready: true, shells: 3 });
    // Two pegs of 8 mm and 20 mm long, about.
    const [, ...pegs] = solidOf(connect(piece)).decompose().map((s) => s.volume()).sort((a, b) => b - a);
    for (const v of pegs) expect(v).toBeLessThan(kind === 'pin' ? Math.PI * 16 * 20 : 64 * 20);
    expect(volume(piece)).toBeGreaterThan(volume(plain));
  }
});

describe('the quick picture of a connector', () => {
  const face = (x: number, y: number) => { const [low, high] = box(x, y) as [Local, Local]; return joinFace(engine, low, high, 0.3); };
  it('finds the face two parts meet in, with its outline and middle', () => {
    const { face: f, faces } = face(40, 30);
    expect(f!.way).toEqual([expect.closeTo(0), expect.closeTo(0), expect.closeTo(1)]);
    expect(new engine.CrossSection(f!.outline).area()).toBeCloseTo(1200, 0);
    expect(f!.middle.map(Math.abs)).toEqual([expect.closeTo(0, 3), expect.closeTo(0, 3), expect.closeTo(0, 3)]);
    faces.forEach((m) => expect(m.indices.length).toBeGreaterThan(0));
  });
  it('is the connector that is made with these numbers', () => {
    const p = made(60, 40, { mode: 'on', widthMm: 8, depthMm: 6, turnDeg: 20, gapMm: 0.3, at: [5, 4] }), volume = (m: TriMesh): number => solidOf(m).volume();
    const [low, high] = box(60, 40) as [Local, Local], f = joinFace(engine, low, high, 0.3, { middle: p.centre }).face!, post = joinShow(engine, f, { kind: 'peg', widthMm: 8, lengthMm: 6, turnDeg: 20, gapMm: 0.3, at: [5, 4] }, sizes, 0);
    const lies = (m: TriMesh): number[] => { const b = solidOf(m).boundingBox(); return [...b.min, ...b.max]; };
    const up = (m: TriMesh): TriMesh => meshOf(solidOf(m).trimByPlane([0, 0, 1], 0.001)), real = solidOf(pegParts(engine, box(60, 40), sizes, [], { joints: () => ({ mode: 'on', on: 0, widthMm: 8, depthMm: 6, turnDeg: 20, gapMm: 0.3, at: [5, 4] }) }).parts[0]!).trimByPlane([0, 0, 1], 0.001);
    lies(up(post.plug!)).forEach((v, i) => expect(v).toBeCloseTo(lies(meshOf(real))[i]!, 1));
    expect(volume(holeMeshes(engine, p, sizes)[0]!.shape)).toBeCloseTo(volume(post.hole!), 0);
    const pins = joinShow(engine, f, { kind: 'pin', widthMm: 4, lengthMm: 5, gapMm: 0.2, count: 2, betweenMm: 20, lineDeg: 0, at: [0, 0] }, sizes, 0);
    expect(solidOf(pins.plug!).decompose()).toHaveLength(2);
    expect(pins.got).toMatchObject({ betweenMm: 20 });
  });
  it('stops at the edge and says so, narrower first where it does not fit at all', () => {
    const f = face(40, 30).face!, peg = (o: object): JoinAsk => ({ kind: 'peg', widthMm: 8, lengthMm: 6, turnDeg: 0, gapMm: 0.15, at: [0, 0], ...o });
    const off = joinShow(engine, f, peg({ at: [100, 0] }), sizes, 0);
    expect(off.stopped).toBe(true);
    expect(off.fits).toBe(true);
    // On a face of 2.6 mm no peg has room, however narrow: it is shown as asked for, and says that it does not fit.
    const none = joinShow(engine, face(2.6, 2.6).face!, peg({ widthMm: 3, lengthMm: 3 }), sizes, 0);
    expect([none.fits, none.stopped, none.got.kind === 'peg' && none.got.widthMm]).toEqual([false, false, 3]);
    expect(off.got.at[0]).toBeGreaterThan(13);
    expect(off.got.at[0]).toBeLessThan(16);
    const wide = joinShow(engine, f, peg({ widthMm: 40 }), sizes, 0).got;
    expect(wide.kind === 'peg' && wide.widthMm).toBeLessThan(28);
  });
  it('shows a half round peg and its hole just as they are made, on faces that look any way', () => {
    for (const normal of [[0, 0, 1], [1, 0, 0], [0, -1, 0]] as Vec3[]) {
      const cube = meshOf(engine.Manifold.cube([40, 40, 40], true)), raw = cutAtPlane(engine, cube, { normal, point: [0, 0, 0] }).parts.map((p) => p.mesh as Local);
      const { joints: [j] } = pegParts(engine, raw, sizes, [], { joints: () => ({ mode: 'on', shape: 'half', widthMm: 6 }) }), m = joinMade(j!, sizes), f = joinFace(engine, raw[m.on]!, raw[m.into]!, 0.5, { way: m.way!, middle: j!.centre }).face!, s = joinShow(engine, f, m.ask, sizes, m.apartMm);
      expect(m.ask).toMatchObject({ kind: 'peg', half: true, loose: true, widthMm: 6 });
      expect([s.fits, s.stopped]).toEqual([true, false]);
      const same = (a: TriMesh, b: Manifold): number => { const x = solidOf(a); return x.subtract(b).volume() + b.subtract(x).volume(); };
      expect(same(s.plug!, solidOf(pegMesh(engine, j!.pegs[0]!, sizes)))).toBeLessThan(0.05);
      expect(same(s.hole!, raw.map((q, i) => solidOf(q).subtract(solidOf(pegParts(engine, raw, sizes, [], { joints: () => ({ mode: 'on', shape: 'half', widthMm: 6 }) }).parts[i]!))).reduce((a, b) => a.add(b)))).toBeLessThan(0.5);
    }
  });
  it('starts a cut through a ring with a pin in each leg, soon', () => {
    const ring = meshOf(engine.CrossSection.circle(12, 48).translate([38, 0]).revolve(96)), [a, b] = cutAtPlane(engine, ring, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local), f = joinFace(engine, a!, b!, 0.5).face!, from = Date.now(), pins = joinStart(engine, f, 'pin', sizes);
    expect(pins).toMatchObject({ kind: 'pin', count: 2 });
    expect(pins.kind === 'pin' && pins.betweenMm).toBeGreaterThan(60);
    // Its joint counts from the middle of one leg.
    const leg = joinStart(engine, joinFace(engine, a!, b!, 0.5, { middle: [0, 38, 0] }).face!, 'pin', sizes);
    expect(leg.kind === 'pin' && leg.count === 2 && leg.betweenMm).toBeGreaterThan(60);
    // It took 22 s once, and all else waited for it.
    expect(Date.now() - from).toBeLessThan(5000);
  });
  it('starts a cut that is not made yet about as it will be made', () => {
    const f = face(60, 40).face!, real = made(60, 40, { mode: 'pin' }), pins = joinStart(engine, f, 'pin', sizes), peg = joinStart(engine, f, 'peg', sizes);
    expect(pins).toMatchObject({ kind: 'pin', count: 2, widthMm: real.pins![0]!.widthMm });
    expect(peg.kind === 'peg' && peg.widthMm).toBeCloseTo(made(60, 40, { mode: 'on' }).posts![0]!.widthMm, 0);
  });
});
