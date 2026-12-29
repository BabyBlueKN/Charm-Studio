/** Eyes that are balls pressed into round sockets, and the rounded edge of a socket. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { eyeDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, checkParts, connect, cutAtPlane, cutInlay, eyeParts, eyeShape, eyeTestPiece, hurtJoints, keepJoints, loadEngine, pegParts, volume, wayOf, type Engine, type EyeAsk, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { TriTree } from '../src/tree';
import { likeOf } from '../src/types';

const D = splitterDefaults, inlay = { ...D.inlay, gapMm: D.pegs.gapMm, ledgeMm: D.clean.sizes.ledgeMm }, E = eyeDefaults;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold): Local => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const middle = (m: TriMesh, t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, q) => s + m.positions[3 * m.indices[3 * t + q]! + k]! / 3, 0)) as Vec3;
type At = (x: number, z: number) => boolean;
/** A head whose face looks along -y, and the eyes cut out of it: the head first. */
const headWith = (body: Manifold, ...eyes: At[]): { parts: Local[]; model: Local } => {
  const model = partOf(body.refineToLength(0.7));
  let head = model;
  const cut: Local[] = [];
  for (const on of eyes) {
    const { parts } = cutInlay(engine, head, Uint8Array.from({ length: head.source.length }, (_, t) => { const [x, y, z] = middle(head, t); return Number(y < 0 && head.source[t]! >= 0 && on(x, z)); }), inlay, D.inlayPlug);
    cut.push(parts[0]!.mesh as Local);
    head = parts[1]!.mesh as Local;
  }
  return { parts: [head, ...cut], model };
};
const round = (r: number, x0 = 0, z0 = 0): At => (x, z) => Math.hypot(x - x0, z - z0) < r;
const skull = (r = 25): Manifold => engine.Manifold.sphere(r, 128);
const make = (parts: Local[], ...asks: (EyeAsk | undefined)[]) => eyeParts(engine, parts, E, (a, b) => (a === 0 ? asks[b - 1] : undefined));
const shared = (a: Manifold, b: Manifold): number => a.intersect(b).volume();
const whole = (m: TriMesh): void => { expect(checkMesh(engine, m)).toMatchObject({ ready: true, shells: 1 }); };

const moved = (s: Manifold, way: Vec3, by: number): Manifold => s.translate([way[0] * by, way[1] * by, way[2] * by]);
const asked = (parts: Local[], ...asks: EyeAsk[]) => { const done = make(parts, ...asks); return { ...done, j: done.eyes[0]!, head: solidOf(done.parts[0]!), eye: solidOf(done.parts[1]!) }; };
/** Turned so that the way out of the face is up, the middle of the ball at 0. */
const upright = (s: Manifold, at: Vec3): Manifold => s.translate([-at[0], -at[1], -at[2]]).rotate([-90, 0, 0]);

describe('an eye as a ball', () => {
  it.each([['fixed', 3], ['fixed', 5], ['turn', 3], ['turn', 9]] as const)('%s, an eye of radius %f mm: closed, clear of each other, thick enough, and it goes in', (eye, r) => {
    const { parts } = headWith(skull(), round(r)), { j, head, eye: ball, parts: made } = asked(parts, { eye });
    expect(j).toMatchObject({ made: true, why: null, eye: 1, parts: [0, 1], asked: eye });
    expect(j.ballMm! / 2).toBeGreaterThan(r);
    expect(j.ballMm! / 2).toBeLessThan(1.12 * r + 0.2);
    made.forEach(whole);
    // It looks out of the face; a small one lies about level with its edge.
    expect(j.outMm!).toBeGreaterThan(r < 4 ? -E.sunkMm : 0.5);
    // The head goes on over the room behind the lip, as thick as asked for also at the opening, where its edge is rounded off.
    const s = eyeShape(j.ballMm!, { eye }, E), cover = engine.Manifold.cylinder(E.coverMm - 0.06, s.ring + E.freeMm - 0.02, s.ring + E.freeMm - 0.02, 96).subtract(engine.Manifold.cylinder(9, s.well + 0.06, s.well + 0.06, 96, true)).translate([0, 0, s.roof + 0.02]), up = upright(head, j.at);
    expect(cover.subtract(up).volume()).toBeLessThan(1e-3);
    expect(shared(head, ball)).toBeLessThan(1e-3);

    // Pressed in from the front, step by step: nothing but the lip is touched, and one as wide as its opening goes through freely.
    const shape = eyeShape(j.ballMm!, { eye }, E), middleAt = ball.translate([-j.at[0], -j.at[1], -j.at[2]]), narrow = (shape.r - shape.grip - 0.02) / shape.r, slim = middleAt.scale(narrow).translate(j.at);
    let most = 0;
    for (let d = 2.2 * shape.r; d > 0; d -= 0.2 * shape.r) {
      expect(shared(moved(slim, j.way, d), head), `${d} mm in front`).toBeLessThan(1e-3);
      const hit = upright(moved(ball, j.way, d).intersect(head), j.at);
      most = Math.max(most, hit.volume());
      if (hit.volume() < 1e-3) continue;
      const { min, max } = hit.boundingBox();
      expect(min[2]).toBeGreaterThan(shape.lip - 0.5 * shape.r);
      expect(max[2]).toBeLessThan(shape.top + 0.02);
    }
    // It does hold: something is in its way.
    expect(most).toBeGreaterThan(0.01);

    // Beside and behind the socket there is wall enough for two lines of a 0.4 mm nozzle, and so for a 0.2 mm one: opening a slice by that takes only corners away.
    const face = upright(head, j.at), near = engine.Manifold.cylinder(60, shape.ring + 2, shape.ring + 2, 96).translate([0, 0, -30]);
    for (const h of [-0.2 * shape.r, 0, shape.lip, shape.top - 0.05]) {
      const slice = face.intersect(near).slice(h), kept = slice.offset(-0.4, 'Round').offset(0.4, 'Round');
      expect(slice.numContour()).toBeGreaterThan(2);
      expect(slice.area() - kept.area(), `${h} mm`).toBeLessThan(0.03 * slice.area());
    }
    const back = -(shape.deep + (eye === 'fixed' ? E.endMm : E.roomMm)), floor = engine.Manifold.cylinder(E.behindMm - 0.05, 0.5 * shape.r, 0.5 * shape.r, 32).translate([0, 0, back - E.behindMm + 0.02]);
    expect(shared(face, floor)).toBeGreaterThan(0.99 * floor.volume());
  });

  it('prints face up on its flat back without support', () => {
    for (const eye of ['fixed', 'turn'] as const) for (const r of [2.2, 5]) {
      const { parts: [, ball], j } = asked(headWith(skull(), round(r)).parts, { eye }), up = wayOf(ball!, [0, 1, 0], D.wayUp);
      expect(up.supportMm3, `${eye} ${r}`).toBeLessThan(0.5);
      expect(up.contactMm2, `${eye} ${r}`).toBeGreaterThan(0.6 * r * r);
      expect(j.way[1]).toBeCloseTo(-1, 3);
    }
  });

  it('a fixed one goes in one way only, one that can be turned turns to every side it says', () => {
    const { parts } = headWith(skull(), round(4)), spun = (s: Manifold, at: Vec3, turn: Vec3): Manifold => s.translate([-at[0], -at[1], -at[2]]).rotate(turn).translate(at);
    const fixed = asked(parts, { eye: 'fixed' });
    for (const deg of [20, 90, 180]) expect(shared(spun(fixed.eye, fixed.j.at, [0, deg, 0]), fixed.head)).toBeGreaterThan(0.1);
    const turn = asked(parts, { eye: 'turn' });
    expect(turn.j.turnDeg).toBeGreaterThan(40);
    for (const by of [[20, 0, 0], [0, 0, -35], [turn.j.turnDeg!, 0, 0], [0, 77, 0], [-25, 0, 25]] as Vec3[]) expect(shared(spun(turn.eye, turn.j.at, by), turn.head), String(by)).toBeLessThan(1e-3);
    expect(turn.j.text).toContain(`${turn.j.turnDeg}°`);
  });

  it('keeps the picture of the eye as it is seen from the front, and gives the edge the look of the face', () => {
    const { parts, model } = headWith(skull(), round(4)), { parts: [head, ball] } = asked(parts, { eye: 'turn' }), look = (s: number): number => Math.max(s, likeOf(s));
    let same = 0, all = 0;
    for (let t = 0; t < ball!.source.length; t++) {
      const [x, y, z] = middle(ball!, t), s = look(ball!.source[t]!);
      if (y > -24 || Math.hypot(x, z) > 3.7) continue;
      expect(s).toBeGreaterThanOrEqual(0);
      const was = middle(model, s);
      all++;
      // The triangle it looks like lies there, seen from the front.
      if (Math.hypot(was[0] - x, was[2] - z) < 0.8) same++;
    }
    expect(all).toBeGreaterThan(500);
    expect(same).toBe(all);
    // Nor does the ball anywhere show a triangle that lies in the face for the most part: the seam went through it.
    const shown = new Set([...ball!.source].filter((q) => q !== -1).map(look));
    expect([...shown].filter((q) => { const m = middle(model, q); return Math.hypot(m[0], m[2]) > 4.2; })).toEqual([]);
    // The round edge looks like the face beside it, never like the eye.
    let edge = 0;
    for (let t = 0; t < head!.source.length; t++) {
      if (head!.source[t]! >= -1) continue;
      const [x, , z] = middle(model, look(head!.source[t]!));
      expect(Math.hypot(x, z)).toBeGreaterThan(4);
      edge++;
    }
    expect(edge).toBeGreaterThan(200);
  });

  it('holds more or less firmly, by the tightness asked for, never so much that the check before printing calls it stuck', () => {
    for (const tight of [0, 1, 2]) expect(eyeShape(E.ballsMm[1], { eye: 'turn', tight }, E).grip).toBeLessThan(D.partsCheck.snagMm);
    // PLA stretches by 2 % before it cracks, and the lip is a closed ring: at no size and no tightness more than that.
    for (let ballMm: number = E.ballsMm[0]; ballMm <= E.ballsMm[1]; ballMm++) for (const tight of [0, 1, 2]) { const { r, grip } = eyeShape(ballMm, { eye: 'fixed', tight }, E); expect(grip / (r - grip)).toBeLessThanOrEqual(E.mostStretch); }
    const { parts } = headWith(skull(), round(4)), all = [0, 1, 2].map((tight) => asked(parts, { eye: 'fixed', tight }).j), grips = all.map((j) => j.gripMm!);
    for (const j of all) expect(j.stretch!).toBeLessThanOrEqual(E.mostStretch);
    // The ball is the same for each: only its socket is another.
    expect(new Set(all.map((j) => j.ballMm)).size).toBe(1);
    expect(grips[0]!).toBeLessThan(grips[1]!);
    expect(grips[1]!).toBeLessThan(grips[2]!);
    expect(asked(parts, { eye: 'fixed' }).j.gripMm).toBe(grips[1]);
  });
});

describe('the check before printing', () => {
  it('finds nothing wrong with either kind: nothing too thin, no part in another, no ragged color line', () => {
    const { parts } = headWith(skull(), round(4.5, -9, 3), round(4.5, 9, 3)), look = (list: Local[], out: Vec3[] = []): string[] => {
      // A ball comes out straight away from its socket.
      const work = checkParts(list.map((mesh, i) => ({ mesh, ways: [out[i] ?? (i ? [0, -1, 0] : [0, 1, 0])] as Vec3[] })), [], { ...D.partsCheck, thinMm: 0.4, thinReachMm: 0.4 * D.partsCheck.thinReachNozzles, flakeMm: 0.4 * D.partsCheck.flakeNozzles, flakeReachMm: 0.4 * D.partsCheck.flakeReachNozzles });
      let r = work.next();
      while (!r.done) r = work.next();
      return r.value.map((f) => `${f.kind} ${f.part}`);
    };
    expect(look(parts)).toEqual([]);
    for (const eye of ['flat', 'fixed', 'turn'] as const) {
      const done = make(parts, { eye }, { eye });
      expect(done.eyes.map((e) => e.made)).toEqual([true, true]);
      expect(look(done.parts, eye === 'flat' ? [] : [[0, 1, 0], ...done.eyes.map((e) => e.way)]), eye).toEqual([]);
      // A joint that needs no peg, as before.
      expect(pegParts(engine, done.parts, D.pegs, [1, 2]).joints.flatMap((j) => j.pegs)).toEqual([]);
    }
  });
});

describe('where a ball cannot be', () => {
  const stays = (parts: Local[], why: string, text: RegExp, ...asks: EyeAsk[]): void => {
    const done = make(parts, ...asks), j = done.eyes.at(-1)!;
    expect(j).toMatchObject({ made: false, why });
    expect(j.text).toMatch(text);
    expect(j.text).toMatch(/It stays flat\.$/);
    expect(done.parts[j.eye]).toBe(parts[j.eye]);
    if (done.eyes.length === 1) expect(done.parts[0]).toBe(parts[0]);
  };
  it('an eye that is not round, too small or too large', () => {
    stays(headWith(skull(), (x, z) => Math.hypot(x / 3, z / 5) < 1).parts, 'not-round', /not round \(\d/, { eye: 'fixed' });
    stays(headWith(skull(), round(2.5)).parts, 'size', /from 6 to 20 mm/, { eye: 'turn' });
    stays(headWith(skull(60), round(12)).parts, 'size', /from 6 to 20 mm/, { eye: 'turn' });
  });
  it('a head too thin behind or beside it', () => {
    stays(headWith(engine.Manifold.cube([40, 5.5, 40], true), round(4)).parts, 'thin-behind', /too thin behind/, { eye: 'turn' });
    stays(headWith(engine.Manifold.cube([11, 40, 40], true), round(4)).parts, 'thin-beside', /too little head beside/, { eye: 'turn' });
  });
  it('two sockets that would meet: both stay flat, so that they look the same', () => {
    const { parts } = headWith(engine.Manifold.cube([40, 30, 40], true), round(4, -5), round(4, 5)), asks: EyeAsk[] = [{ eye: 'turn' }, { eye: 'turn' }];
    stays(parts, 'two-meet', /sockets of two eyes would meet/, ...asks);
    expect(make(parts, ...asks).eyes.map((e) => e.why)).toEqual(['two-meet', 'two-meet']);
    // Smaller, or further apart, both are made.
    expect(make(headWith(engine.Manifold.cube([40, 30, 40], true), round(4, -7), round(4, 7)).parts, ...asks).eyes.map((e) => e.made)).toEqual([true, true]);
  });
  it('one that can be no ball takes no room from the eye beside it', () => {
    const { parts } = headWith(engine.Manifold.cube([40, 30, 40], true), round(4, -5.5), (x, z) => Math.hypot((x - 5.5) / 4, z / 3) < 1), { eyes } = make(parts, { eye: 'turn' }, { eye: 'turn' });
    expect(eyes.map((e) => [e.made, e.why])).toEqual([[true, null], [false, 'not-round']]);
  });
  it('a head cut in two: only the half with the eye in it has a line for it', () => {
    const { parts } = headWith(skull(), round(4)), [front, back] = cutAtPlane(engine, parts[0]!, { normal: [0, -1, 0], point: [0, 5, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => a.positions.reduce((s, v, i) => (i % 3 === 1 ? Math.min(s, v) : s), 99) - b.positions.reduce((s, v, i) => (i % 3 === 1 ? Math.min(s, v) : s), 99)) as [Local, Local];
    for (const [list, head] of [[[front, back, parts[1]!], 0], [[back, front, parts[1]!], 1]] as const) {
      const { eyes } = eyeParts(engine, list, E, (_, b) => (b === 2 ? { eye: 'turn' } : undefined));
      expect(eyes).toHaveLength(1);
      expect(eyes[0]).toMatchObject({ made: true, eye: 2, parts: [head, 2] });
    }
  });
  it.each(['fixed', 'turn'] as const)('a cut harms a locked ball where it reaches the socket or the wall round it, on every side, and nowhere else: %s', (eye) => {
    const { parts } = headWith(skull(), round(4)), done = make(parts, { eye }), j = done.eyes[0]!, { r, deep, ring } = eyeShape(j.ballMm!, { eye }, E), end = deep + (eye === 'fixed' ? E.endMm : E.roomMm) + E.behindMm, side = ring + E.freeMm + E.wallMm;
    const harmed = (locked: number, cut: number, normal: Vec3, by: number): number => hurtJoints(engine, [parts[cut]!], cutAtPlane(engine, parts[cut]!, { normal, point: [j.at[0] + by * normal[0], j.at[1] + by * normal[1], j.at[2] + by * normal[2]] }).parts.map((p) => p.mesh as Local), D.pegs, [keepJoints([], [], locked, D.pegs.gapMm, done.eyes)]).length;
    for (const [normal, reach] of [[[0, 1, 0], end], [[1, 0, 0], side], [[-1, 0, 0], side], [[0, 0, 1], side], [[0, 0, -1], side]] as [Vec3, number][]) {
      expect(harmed(1, 0, normal, reach - 0.4), `${normal}`).toBe(1);
      expect(harmed(1, 0, normal, reach + 1), `${normal}`).toBe(0);
    }
    expect(harmed(0, 1, [1, 0, 0], 0.5 * r)).toBe(1);
  });
  it('a locked part keeps the balls it has, and gets no others', () => {
    const { parts } = headWith(engine.Manifold.cube([40, 30, 40], true), round(4, -6), round(4, 6)), turn: EyeAsk = { eye: 'turn' }, only = make(parts, undefined, turn), balls = [only.eyes[0]!.keep!];
    expect(only.eyes[0]!.made).toBe(true);
    // The other eye is chosen as a ball as well, which would meet this one: the one of a locked eye stays, and that comes first.
    const both = eyeParts(engine, parts, E, () => turn, [{ part: 2, balls }]);
    expect(both.eyes.filter((e) => e.parts[0] === 0).map((e) => [e.made, e.why])).toEqual([[false, 'two-meet'], [true, null]]);
    expect(both.parts[2]).toEqual(only.parts[2]);
    // A head that was locked with flat eyes stays as it is.
    const locked = eyeParts(engine, parts, E, (a, b) => (a === 0 && b === 2 ? turn : undefined), [{ part: 0 }]);
    expect(locked.eyes).toMatchObject([{ made: false, why: 'locked' }]);
    expect(locked.parts).toEqual(parts);
  });
  it.each(['fixed', 'turn'] as const)('a part of its own in the way, such as a strand of hair in front of it: %s', (eye) => {
    // It lies 0.25 mm in front of the upper half of the eye, which goes free of it; a ball would stand 1.4 mm out.
    const { parts } = headWith(skull(), round(4)), shell = (from: number): Local => partOf(engine.Manifold.sphere(from + 2.25, 96).subtract(engine.Manifold.sphere(from, 96)).trimByPlane([0, 0, 1], 1)), hair = shell(25.25);
    const only = (a: number, b: number): EyeAsk | undefined => (a === 0 && b === 1 ? { eye } : undefined), near = eyeParts(engine, [...parts, hair], E, only), far = eyeParts(engine, [...parts, shell(26.6)], E, only);
    expect(near.eyes[0]).toMatchObject({ made: false, why: 'in-the-way' });
    expect(near.eyes[0]!.text).toMatch(/^Another part is in the way of a ball of [\d.]+ mm here\. It stays flat\.$/);
    expect(near.parts).toEqual([...parts, hair]);
    // Further away it is in nobody's way.
    expect(far.eyes[0]).toMatchObject({ made: true, why: null });
    expect(shared(solidOf(far.parts[1]!), solidOf(far.parts[2]!))).toBeLessThan(1e-3);
  });
  it('two parts that are no eye and head stay as they are', () => {
    const { parts } = headWith(skull(), round(4)), far = { ...parts[1]!, positions: parts[1]!.positions.map((v, i) => (i % 3 === 1 ? v - 30 : v)) } as Local, done = make([parts[0]!, far], { eye: 'turn' });
    expect(done).toMatchObject({ eyes: [] });
    expect(done.parts[0]).toBe(parts[0]);
    const ball = partOf(engine.Manifold.sphere(3, 32).translate([0, 0, 27.9])), beside = make([parts[0]!, { ...ball, source: ball.source.fill(-1) }], { eye: 'turn' });
    expect(beside.eyes[0]).toMatchObject({ made: false, why: 'apart' });
    // What was not asked for is not touched.
    // Two that touch, but not as an eye and its head do, are told so; two that are far apart have nothing to do with each other.
    expect(make(parts, undefined)).toEqual({ parts, eyes: [] });
  });
});

describe('a flat eye with a rounded edge', () => {
  it.each([['round', round(4)], ['oval', ((x, z) => Math.hypot(x / 3, z / 5) < 1) as At], ['with a lash', ((x, z) => Math.hypot(x, z) < 4 || (Math.abs(z - 2 - x / 3) < 0.45 && x > 0 && x < 7)) as At]])('%s: the edge is round, and no gap is seen from the front', (_, on) => {
    const { parts } = headWith(skull(), on), { parts: made, j, head, eye } = asked(parts, { eye: 'flat' }), was = parts.map(solidOf);
    expect(j).toMatchObject({ made: true, why: null, asked: 'flat' });
    made.forEach(whole);
    expect(shared(head, eye)).toBeLessThan(1e-3);
    // Only a little is taken off the head, all of it near the skin.
    const gone = was[0]!.subtract(head), depth = 25 + gone.boundingBox().min[1];
    expect(gone.volume()).toBeGreaterThan(0.5);
    expect(gone.volume()).toBeLessThan(4);
    expect(depth).toBeLessThan(2);
    expect(head.subtract(was[0]!).volume()).toBeLessThan(0.01);
    // The eye keeps all it had, and its flat back.
    expect(was[1]!.subtract(eye).volume()).toBeLessThan(0.01);
    expect(eye.boundingBox().max[1]).toBeCloseTo(was[1]!.boundingBox().max[1], 4);
    // Seen from the front there is nowhere anything deeper than the round.
    const trees = made.map((m) => new TriTree(m.positions, m.indices));
    let deepest = 0, rounded = 0;
    for (let x = -8; x <= 8; x += 0.093) for (let z = -8; z <= 8; z += 0.097) {
      let seen = Infinity;
      for (const t of trees) t.ray([x, -30, z], [0, 1, 0], (_, d) => { seen = Math.min(seen, d); }, 60);
      const under = seen - (30 - Math.sqrt(625 - x * x - z * z));
      deepest = Math.max(deepest, under);
      if (under > 0.1) rounded++;
    }
    expect(deepest).toBeLessThan(E.rimMm + 0.1);
    expect(rounded).toBeGreaterThan(300);
    // It lies in its hole without being pressed: a little further in it could still go.
    expect(shared(moved(eye, j.way, -0.8 * E.easyMm), head)).toBeLessThan(shared(moved(was[1]!, j.way, -0.8 * E.easyMm), was[0]!) + 0.03);
    // Out to the front nothing is in its way.
    for (const d of [0.3, 1, 3]) expect(shared(moved(eye, j.way, d), head)).toBeLessThan(shared(moved(was[1]!, j.way, d), was[0]!) + 0.05);
  });
});

describe('the test plate', () => {
  it.each(['fixed', 'turn'] as const)('has a socket for each tightness, a ball for each and only one more, all standing on the plate (%s)', (eye) => {
    const { mesh, sockets, balls } = eyeTestPiece(engine, E.testBallMm, eye, E);
    expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 1 + 3 + 1 });
    expect(sockets.map((q) => q.gripMm)).toEqual([...sockets.map((q) => q.gripMm)].sort((a, b) => a - b));
    expect(new Set(sockets.map((q) => q.gripMm)).size).toBe(3);
    expect(balls).toHaveLength(4);
    const pieces = solidOf(mesh).decompose();
    expect(pieces).toHaveLength(5);
    for (const q of pieces) expect(q.boundingBox().min[2]).toBeCloseTo(0, 4);
    expect(volume(mesh)).toBeLessThan(12000);
    // Every ball goes all the way into every socket: it touches nothing there, and has room under it.
    const [plate, ball] = [...pieces].sort((a, b) => b.volume() - a.volume()) as [Manifold, Manifold], b = ball.boundingBox(), mine = balls.find((q) => q[0] > b.min[0] && q[0] < b.max[0])!;
    for (const { at } of sockets) {
      const in_ = ball.translate([at[0] - mine[0], at[1] - mine[1], at[2] - mine[2]]);
      expect(shared(in_, plate)).toBeLessThan(1e-3);
      expect(shared(in_.translate([0, 0, -0.03]), plate)).toBeLessThan(1e-3);
    }
  });
});
