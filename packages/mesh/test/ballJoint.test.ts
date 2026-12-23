import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { ballDefaults, splitterDefaults } from '@charm-studio/defaults';
import { ballChoices, ballLip, ballOver, checkMesh, connect, connectWithBall, cutAtPlane, findPlaces, loadEngine, volume, type BallAsk, type BallFilament, type BallJoint, type BallOptions, type Engine, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

const sizes = ballDefaults.sizes, pla: BallFilament = ballDefaults.filaments.PLA, petg: BallFilament = ballDefaults.filaments.PETG, pegs = splitterDefaults.pegs;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => {
  const m = s.getMesh();
  return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
};
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const lowest = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
/** Cut in two at a plane through the middle; the lower part first. */
const halves = (s: Manifold, normal: Vec3 = [0, 0, 1]): Local[] => cutAtPlane(engine, meshOf(s), { normal, point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => lowest(a) - lowest(b));
/** Cut only where the plane z = 0 passes through the place nearest the middle, the smallest of them: what stands round it stays whole. The larger part first. */
const cutMiddle = (s: Manifold): Local[] => {
  const mesh = meshOf(s), plane = { normal: [0, 0, 1] as Vec3, point: [0, 0, 0] as Vec3 }, places = findPlaces(engine, mesh, plane), near = [...places].sort((a, b) => Math.round(Math.hypot(...a.centre)) - Math.round(Math.hypot(...b.centre)) || a.areaMm2 - b.areaMm2)[0]!;
  return cutAtPlane(engine, mesh, plane, [near.id]).parts.map((p) => p.mesh as Local).sort((a, b) => Math.abs(volume(b)) - Math.abs(volume(a)));
};
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const shared = (a: Manifold, b: Manifold): number => a.intersect(b).volume();
const gone = (before: TriMesh, after: TriMesh): Manifold => solidOf(before).subtract(solidOf(after));
const options = (more: Partial<BallOptions> = {}): BallOptions => ({ filament: () => pla, pegs, ...more });
const make = (parts: Local[], ask: BallAsk = {}, more: Partial<BallOptions> = {}): { parts: Local[]; joint: BallJoint } => {
  const done = connectWithBall(engine, parts, sizes, (a, b) => (a === 0 && b === 1 ? ask : undefined), options(more));
  expect(done.joints).toHaveLength(1);
  return { parts: done.parts, joint: done.joints[0]! };
};
/** A solid turned about a line through `at`: worked out here, not with the engine's own sums. */
const turned = (s: Manifold, at: Vec3, axis: Vec3, deg: number): Manifold => {
  const l = Math.hypot(...axis), [x, y, z] = [axis[0] / l, axis[1] / l, axis[2] / l], a = (deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a), t = 1 - c;
  const r = [t * x * x + c, t * x * y + n * z, t * x * z - n * y, 0, t * x * y - n * z, t * y * y + c, t * y * z + n * x, 0, t * x * z + n * y, t * y * z - n * x, t * z * z + c, 0, 0, 0, 0, 1];
  return s.translate([-at[0], -at[1], -at[2]]).transform(r as never).translate(at);
};
/** Two ways across a joint, square to the way out of its socket. */
const across = (way: Vec3): [Vec3, Vec3] => {
  const first: Vec3 = Math.abs(way[2]) < 0.9 ? [way[1], -way[0], 0] : [0, way[2], -way[1]];
  return [first, [way[1] * first[2] - way[2] * first[1], way[2] * first[0] - way[0] * first[2], way[0] * first[1] - way[1] * first[0]]];
};
/** How much of the part that moves lies in the others when it is tipped to a side (0..3: four ways) or turned on the spot. */
const tipped = (parts: Local[], j: BallJoint, deg: number, side: number): number => {
  const [u, v] = across(j.way), axis = [u, v, [-u[0], -u[1], -u[2]] as Vec3, [-v[0], -v[1], -v[2]] as Vec3][side]!;
  return shared(turned(solidOf(parts[j.moves!]!), j.at, axis, deg), solidOf(parts[j.moves === 0 ? 1 : 0]!));
};
const spun = (parts: Local[], j: BallJoint, deg: number): number => shared(turned(solidOf(parts[j.moves!]!), j.at, j.way, deg), solidOf(parts[j.moves === 0 ? 1 : 0]!));

/** An arm with a round end, 18 mm thick, on a body 50 mm wide. */
const armOnBody = (): Manifold => engine.Manifold.cube([50, 50, 40], true).translate([0, 0, -20]).add(engine.Manifold.cylinder(46, 9, 9, 64).translate([0, 0, -1])).add(engine.Manifold.sphere(9, 64).translate([0, 0, 45]));
/** A stud 20 mm thick on a plate of 6 mm. */
const studOnPlate = (): Manifold => engine.Manifold.cube([60, 60, 6], true).translate([0, 0, -3]).add(engine.Manifold.cylinder(31, 10, 10, 64).translate([0, 0, -1]));

describe('a ball joint between an arm and a body', () => {
  it('puts the socket in the thicker part and the ball on the arm, on the line through the middle of the seam', () => {
    const given = halves(armOnBody()), { parts, joint: j } = make(given);
    expect(j).toMatchObject({ why: null, made: 'whole', socket: 0, ball: 1, moves: 1, ballMm: 12, parts: [0, 1] });
    // Out of the socket into the part with the ball: up the arm.
    expect(dot(j.way, [0, 0, 1])).toBeCloseTo(1, 6);
    expect(Math.hypot(j.at[0], j.at[1])).toBeLessThan(1e-3);
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    // The parts were given whole and stay as they were given.
    expect(given[0]!.positions.length).toBeGreaterThan(0);
    expect(parts[0]).not.toBe(given[0]);
  });

  it('leaves the room that was asked for between ball and socket, and no more: not tighter, not looser', () => {
    for (const roomMm of [0.05, 0.15]) {
      const { parts, joint: j } = make(halves(armOnBody()), { ballMm: 10, ball: 'whole' }, { filament: () => ({ ...pla, roomMm }) }), [socket, ball] = [solidOf(parts[j.socket!]!), solidOf(parts[j.ball!]!)];
      expect(shared(socket, ball)).toBeLessThan(1e-6);
      // Round things are made of flat sides: the room is within a few hundredths of what was asked.
      const least = socket.minGap(ball, 1);
      expect(least).toBeGreaterThan(roomMm - 0.03);
      expect(least).toBeLessThan(roomMm + 0.02);
      // The ball itself is as large as asked: a ball of that size about its middle is all there.
      const whole = engine.Manifold.sphere(j.ballMm / 2 - 0.02, 96).translate(j.at);
      expect(shared(ball, whole) / whole.volume()).toBeGreaterThan(0.9999);
      expect(shared(socket, whole)).toBeLessThan(1e-6);
    }
  });

  it('holds the ball: pulled straight out, the ball runs into the lips by the undercut that the joint names', () => {
    const { parts, joint: j } = make(halves(armOnBody())), [socket, ball] = [solidOf(parts[j.socket!]!), solidOf(parts[j.ball!]!)], lip = j.lip!;
    expect(lip.undercutMm).toBeGreaterThan(0.1);
    // The lips are narrowest where they end; when the widest place of the ball is there, it is wider than they are.
    const lift = (j.ballMm / 2 + pla.roomMm) * Math.sin((lip.gripDeg * Math.PI) / 180);
    expect(shared(socket, ball.translate([j.way[0] * lift, j.way[1] * lift, j.way[2] * lift]))).toBeGreaterThan(0.5);
    // What the lips have to bend is within what the filament stretches.
    expect(lip.strain).toBeLessThanOrEqual(pla.strain.standing + 1e-9);
    expect(lip).toEqual(ballLip(12, pla, sizes));
  });

  it('never breaks the skin: all that is taken away lies inside the parts, with a wall left', () => {
    const given = halves(armOnBody()), { parts, joint: j } = make(given), [body, arm] = [gone(given[0]!, parts[0]!), gone(given[1]!, parts[1]!)];
    const box = body.boundingBox();
    // The body: nothing near its sides or its underside, and at its top only by the seam.
    expect(Math.min(box.min[0], box.min[1])).toBeGreaterThan(-25 + sizes.wallMm);
    expect(Math.max(box.max[0], box.max[1])).toBeLessThan(25 - sizes.wallMm);
    expect(box.min[2]).toBeGreaterThan(-40 + sizes.wallMm);
    expect(Math.hypot(box.max[0], box.max[1])).toBeLessThan(Math.SQRT2 * (9 + sizes.grooveMm + 0.05));
    // The arm: a wall of its skin stays round the hollow that the socket stands in.
    const skin = engine.Manifold.cylinder(60, 9.5, 9.5, 64).subtract(engine.Manifold.cylinder(60, 9 - sizes.rimMm + 0.1, 9 - sizes.rimMm + 0.1, 64)).translate([0, 0, 0.3]);
    expect(shared(arm, skin)).toBeLessThan(1e-3);
    expect(j.grooveMm).toBeLessThan(sizes.grooveMm);
  });

  it('turns as far as it says: the arm is tipped and turned step by step, and meets nothing', () => {
    const { parts, joint: j } = make(halves(armOnBody()));
    expect(j.turnDeg).toBeGreaterThanOrEqual(15);
    expect(j.turns).toHaveLength(8);
    for (const t of j.turns) expect(t.deg).toBe(j.turnDeg);
    expect(j.twistDeg).toEqual([180, 180]);
    expect(j.text).toBe(`It tips ${j.turnDeg}° to the side, and turns all the way round.`);
    for (let side = 0; side < 4; side++) for (let deg = 2.5; deg <= j.turnDeg; deg += 2.5) expect(tipped(parts, j, deg, side), `${deg}° to side ${side}`).toBeLessThan(0.05);
    for (const deg of [30, 60, 90, 135, 180, -90]) expect(spun(parts, j, deg), `${deg}° on the spot`).toBeLessThan(0.05);
    // And it is the socket that stops it: much further, the neck lies on the lips.
    expect(tipped(parts, j, j.turnDeg + 15, 0)).toBeGreaterThan(0.05);
  });

  it('gives the lips of each filament their own undercut, and the stiffer filament the smaller one', () => {
    const { joint: a } = make(halves(armOnBody()), { ballMm: 8 }), { joint: b } = make(halves(armOnBody()), { ballMm: 8 }, { filament: () => petg, up: () => [1, 0, 0] });
    expect(a.lip).toEqual(ballLip(8, pla, sizes));
    // Printed lying, the lips bend along the layers and may bend further.
    expect(b.lip).toEqual(ballLip(8, petg, sizes, true));
    expect(b.lip!.undercutMm).toBeGreaterThan(a.lip!.undercutMm);
    expect(b.lip!.strain).toBeLessThanOrEqual(petg.strain.lying + 1e-9);
    expect(b.printing[0]).toMatch(/lying/);
  });
});

describe('where the ball joint goes', () => {
  it('follows a slanted cut, and a mirrored part gives the mirrored joint', () => {
    const tilt: Vec3 = [25, -35, 10], shape = armOnBody().rotate(tilt), up = engine.Manifold.cube([1, 1, 1]).rotate(tilt).boundingBox(), turn = (v: Vec3): Vec3 => { const m = solidOf(meshOf(engine.Manifold.tetrahedron().scale(1e-3).translate(v))).rotate(tilt).boundingBox(); return [(m.min[0] + m.max[0]) / 2, (m.min[1] + m.max[1]) / 2, (m.min[2] + m.max[2]) / 2]; };
    expect(up.max[2]).toBeGreaterThan(0);
    const normal = turn([0, 0, 1]), l = Math.hypot(...normal), n: Vec3 = [normal[0] / l, normal[1] / l, normal[2] / l];
    const cut = (s: Manifold, m: Vec3): Local[] => cutAtPlane(engine, meshOf(s), { normal: m, point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => Math.abs(volume(b)) - Math.abs(volume(a)));
    const { joint: j } = make(cut(shape, n));
    expect(j).toMatchObject({ why: null, socket: 0, ball: 1, ballMm: 12 });
    // The way out of the socket is the way the cut looks, to within the roundness of the numbers; the ball lies on the line through the middle of the seam.
    expect(dot(j.way, n)).toBeGreaterThan(0.99999);
    const along = dot(j.at, n);
    expect(Math.hypot(j.at[0] - along * n[0], j.at[1] - along * n[1], j.at[2] - along * n[2])).toBeLessThan(0.01);
    const { joint: m } = make(cut(shape.mirror([1, 0, 0]), [-n[0], n[1], n[2]]));
    expect(m).toMatchObject({ why: null, socket: 0, ball: 1, ballMm: j.ballMm, turnDeg: j.turnDeg });
    expect(m.at[0]).toBeCloseTo(-j.at[0], 2);
    expect(m.at[1]).toBeCloseTo(j.at[1], 2);
    expect(m.at[2]).toBeCloseTo(j.at[2], 2);
    expect(m.way[0]).toBeCloseTo(-j.way[0], 4);
  });

  it('puts the socket in the stud where the plate is too thin for it, and leaves the back of the plate alone', () => {
    const given = halves(studOnPlate()), { parts, joint: j } = make(given);
    expect(j).toMatchObject({ why: null, socket: 1, ball: 0, moves: 1, turnDeg: 30 });
    // Out of the socket into the plate: down.
    expect(dot(j.way, [0, 0, -1])).toBeCloseTo(1, 6);
    expect(gone(given[0]!, parts[0]!).boundingBox().min[2]).toBeGreaterThan(-6 + sizes.leastMm);
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
    for (let side = 0; side < 4; side++) for (const deg of [10, 20, 30]) expect(tipped(parts, j, deg, side), `${deg}° to side ${side}`).toBeLessThan(0.05);
    expect(spun(parts, j, 77)).toBeLessThan(0.05);
  });

  it('lets a block that is cut in half turn on the spot only: tipped, its edge would have to go into the other half', () => {
    const { parts, joint: j } = make(halves(engine.Manifold.cube([36, 36, 60], true)));
    expect(j).toMatchObject({ why: null, ballMm: 16, turnDeg: 0, twistDeg: [180, 180], text: 'It does not tip to the side, and turns all the way round.' });
    for (const deg of [45, 90, 180]) expect(spun(parts, j, deg)).toBeLessThan(0.05);
    expect(tipped(parts, j, 10, 0)).toBeGreaterThan(1);
  });

  it('opens the seam for tipping only as far as it is asked to', () => {
    const { parts, joint: j } = make(halves(engine.Manifold.cylinder(60, 12, 12, 64).translate([0, 0, -30])), { openMm: 3, turnDeg: 15 });
    expect(j).toMatchObject({ why: null, turnDeg: 15 });
    expect(j.grooveMm).toBeGreaterThan(sizes.grooveMm);
    expect(j.text).toMatch(/The seam is open by about/);
    for (let side = 0; side < 4; side++) expect(tipped(parts, j, 15, side)).toBeLessThan(0.05);
  });

  it('takes no skin away further from the seam than the seam may be opened', () => {
    const given = halves(engine.Manifold.cylinder(60, 12, 12, 64).translate([0, 0, -30])), { parts, joint: j } = make(given, { openMm: 3, turnDeg: 30 });
    // At 30 degrees the edge of the rod would swing 6 mm down over the other half.
    expect(j).toMatchObject({ why: null });
    expect(j.turnDeg).toBeGreaterThanOrEqual(10);
    expect(j.turnDeg).toBeLessThan(30);
    const ring = engine.Manifold.cylinder(60, 13, 13, 64).subtract(engine.Manifold.cylinder(60, 11.8, 11.8, 64)).translate([0, 0, -30]);
    for (const k of [0, 1]) {
      const { min, max } = gone(given[k]!, parts[k]!).intersect(ring).boundingBox();
      if (max[2] > min[2]) expect(Math.max(-min[2], max[2])).toBeLessThan(3 + 1 + 0.8);
    }
  });

  it('measures how far a part turns before something further out is in its way', () => {
    // An arm with a bar to the side, and a post on the body that the bar meets a quarter of the way round.
    const M = engine.Manifold, body = M.cube([50, 50, 40], true).translate([0, 0, -20]).add(M.cube([20, 40, 10]).translate([-10, 20, -40])).add(M.cube([6, 6, 70]).translate([-3, 50, -40]));
    const arm = M.cylinder(46, 9, 9, 64).translate([0, 0, -1]).add(M.cube([56, 4, 4]).translate([0, -2, 20]));
    const { parts, joint: j } = make(cutMiddle(body.add(arm)));
    expect(j).toMatchObject({ why: null, socket: 0, ball: 1 });
    const [less, more] = [Math.min(...j.twistDeg), Math.max(...j.twistDeg)];
    expect(more).toBe(180);
    expect(less).toBeGreaterThan(70);
    expect(less).toBeLessThan(90);
    expect(j.text).toMatch(/turns \d+° one way and \d+° the other on the spot/);
    // Which way round: just short of what it says it is free, just past it not.
    const sign = [1, -1].find((s) => spun(parts, j, s * (less + 4)) > 0.05)!;
    expect(sign).toBeDefined();
    expect(spun(parts, j, sign * (less - 2))).toBeLessThan(0.05);
  });
});

describe('where no ball joint is made', () => {
  it('says that the face is too small, and leaves the parts as they are', () => {
    const given = halves(engine.Manifold.cube([30, 30, 40], true).translate([0, 0, -20]).add(engine.Manifold.cylinder(31, 4, 4, 48).translate([0, 0, -1]))), { parts, joint: j } = make(given);
    expect(j).toMatchObject({ why: 'small-face', made: null, ball: null, socket: null, turns: [] });
    expect(j.text).toMatch(/^The face where these parts meet is too small for a ball of 6 mm: it needs 11\.\d mm across, and there is 8 mm\.$/);
    expect(parts[0]).toBe(given[0]);
    expect(parts[1]).toBe(given[1]);
  });

  it('names the largest size that fits when the one asked for does not', () => {
    const given = halves(armOnBody()), { parts, joint: j } = make(given, { ballMm: 16 });
    expect(j).toMatchObject({ why: 'small-face', made: null, ballMm: 16, largest: 12 });
    expect(j.text).toMatch(/The largest common size that fits is 12 mm\.$/);
    expect(parts[1]).toBe(given[1]);
    expect(() => make(given, { ballMm: 40 })).toThrow(/6 to 30 mm/);
  });

  it('refuses a seam that is not round where the part stands in a well: it could not turn', () => {
    const M = engine.Manifold, block = (deep: number): Manifold => M.cube([40, 40, 20 + deep], true).translate([0, 0, deep / 2 - 10]).subtract(M.cube([14, 14, deep + 1], true).translate([0, 0, (deep + 1) / 2]));
    const { joint: j } = make(cutMiddle(block(3).add(M.cube([12, 12, 31], true).translate([0, 0, 14.5]))));
    expect(j).toMatchObject({ why: 'no-turn', made: null });
    expect(j.text).toMatch(/not round and flat enough/);
    // It says how far the seam would have to be opened: from half a side to half a diagonal, and the room to turn.
    expect(j.text).toMatch(/reaches 6 mm one way and 8\.\d mm another, so it would have to be opened by about 3 mm where it is narrowest\.$/);
  });

  it('tips a round stud in a well as far as the walls of the well let it', () => {
    const M = engine.Manifold, stud = (deep: number): Local[] => cutMiddle(M.cube([40, 40, 20 + deep], true).translate([0, 0, deep / 2 - 10]).subtract(M.cube([14, 14, deep + 1], true).translate([0, 0, (deep + 1) / 2])).add(M.cylinder(31, 6, 6, 64).translate([0, 0, -1])));
    // A millimetre of room beside it and walls of 3 mm: 20 degrees, and at 25 it meets them.
    const { parts, joint: low } = make(stud(3));
    expect(low).toMatchObject({ why: null, turnDeg: 20, twistDeg: [180, 180] });
    for (const deg of [10, 15, 20]) expect(tipped(parts, low, deg, 0)).toBeLessThan(0.05);
    expect(tipped(parts, low, 25, 0)).toBeGreaterThan(0.5);
    // Walls of 8 mm: it only turns on the spot.
    const { parts: deep, joint: high } = make(stud(8));
    expect(high).toMatchObject({ why: null, turnDeg: 0, twistDeg: [180, 180] });
    expect(tipped(deep, high, 10, 0)).toBeGreaterThan(1);
  });

  it('refuses where a third part lies under the seam', () => {
    const [body, arm] = halves(armOnBody()), two = cutAtPlane(engine, body!, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((p): Local => { const m = p.mesh as Local; return { ...m, source: m.source.map((s) => (s < 0 ? -1 : body!.source[s]!)) }; });
    expect(two).toHaveLength(2);
    const { joints } = connectWithBall(engine, [two[0]!, arm!, two[1]!], sizes, (a, b) => (a === 0 && b === 1 ? {} : undefined), options());
    expect(joints[0]).toMatchObject({ why: 'three-parts', made: null });
    expect(joints[0]!.text).toMatch(/^A third part meets these two/);
  });

  it('keeps off spaces that are named, such as a pocket or the hole of a peg', () => {
    const pocket = meshOf(engine.Manifold.cylinder(6, 3, 3, 24).translate([0, 0, -8]));
    const { joint: j } = make(halves(armOnBody()), {}, { keepOff: [pocket] });
    expect(j).toMatchObject({ why: 'cut-near', made: null });
    expect(j.text).toBe('A hole, a seat or another connector is in the way of a ball joint here.');
  });
});

describe('the ball as a part of its own, the list to choose from, and pegs', () => {
  it('makes the ball a loose part on a square peg where that is asked for', () => {
    const given = halves(armOnBody()), { parts, joint: j } = make(given, { ballMm: 8, ball: 'pin' });
    expect(j).toMatchObject({ why: null, made: 'pin', ball: 1 });
    expect(checkMesh(engine, j.pin!.mesh)).toMatchObject({ ready: true, shells: 1 });
    expect(sizes.pin.widthsMm).toContain(j.pin!.widthMm);
    // The arm has the hole of the peg and no ball; the loose part has the ball, and does not lie in the socket's part.
    const ball = engine.Manifold.sphere(3.9, 48).translate(j.at);
    expect(shared(solidOf(parts[1]!), ball)).toBeLessThan(1e-6);
    expect(shared(solidOf(j.pin!.mesh), ball) / ball.volume()).toBeGreaterThan(0.8);
    expect(shared(solidOf(j.pin!.mesh), solidOf(parts[0]!))).toBeLessThan(1e-6);
    expect(j.printing[1]).toMatch(/^Ball: a loose part on a square peg\. Print it lying/);
    for (const p of parts) expect(checkMesh(engine, p)).toMatchObject({ ready: true, shells: 1 });
  });

  it('lists the sizes with the part that gets the socket, and why one does not fit', () => {
    const { choices, largest, best } = ballChoices(halves(armOnBody()), 0, 1, sizes, options());
    expect(choices.map((c) => c.ballMm)).toEqual([16, 14, 12, 10, 8, 6]);
    expect(choices.map((c) => c.fits)).toEqual([false, false, true, true, true, true]);
    expect(choices[0]).toMatchObject({ why: 'small-face', socket: null, tips: false });
    expect(choices[2]).toMatchObject({ why: null, socket: 0, text: '', tips: true });
    expect(largest).toBe(12);
    expect(best).toBe(12);
    expect(ballChoices(halves(armOnBody()), 0, 1, sizes, options(), { socket: 1 }).choices.find((c) => c.fits)).toMatchObject({ ballMm: 10, socket: 1 });
  });

  it('tells the pegs to stay away from a joint that has a ball', () => {
    const { joint: j } = make(halves(armOnBody())), over = ballOver([j], (a, b) => (a === 2 && b === 3 ? { mode: 'on' } : undefined));
    expect(over(0, 1)).toEqual({ mode: 'off' });
    expect(over(1, 0)).toEqual({ mode: 'off' });
    expect(over(2, 3)).toEqual({ mode: 'on' });
    expect(over(0, 2)).toBeUndefined();
    const { joint: no } = make(halves(engine.Manifold.cube([30, 30, 40], true).translate([0, 0, -20]).add(engine.Manifold.cylinder(31, 4, 4, 48).translate([0, 0, -1]))));
    expect(ballOver([no])(0, 1)).toBeUndefined();
  });
});
