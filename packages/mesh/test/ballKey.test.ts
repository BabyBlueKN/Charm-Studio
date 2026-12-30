import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { ballDefaults, ballKeyDefaults, splitterDefaults } from '@charm-studio/defaults';
import { ballKeyTestPiece, checkMesh, connect, connectWithBall, cutAtPlane, keyHold, keyMesh, keySpring, loadEngine, pegsToPrint, type BallAsk, type BallJoint, type Engine, type Peg, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';

const { sizes, friction } = ballKeyDefaults, key = sizes.key;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const meshOf = (s: Manifold): TriMesh => { const m = s.getMesh(); return connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts }); };
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const lowest = (m: TriMesh): number => m.positions.reduce((s, v, i) => (i % 3 === 2 ? Math.min(s, v) : s), Infinity);
const halves = (s: Manifold): Local[] => cutAtPlane(engine, meshOf(s), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local).sort((a, b) => lowest(a) - lowest(b));
/** An arm this thick with a round end on a body. */
const arm = (mm: number): Local[] => halves(engine.Manifold.cube([40, 40, 30], true).translate([0, 0, -15]).add(engine.Manifold.cylinder(26, mm / 2, mm / 2, 64).translate([0, 0, -1])).add(engine.Manifold.sphere(mm / 2, 64).translate([0, 0, 25])));
const make = (parts: Local[], ask: BallAsk = {}): { parts: Local[]; joint: BallJoint } => {
  const done = connectWithBall(engine, parts, sizes, () => ask, { filament: () => ballDefaults.filaments.PLA });
  return { parts: done.parts, joint: done.joints[0]! };
};
const pieceOf = (j: BallJoint): Manifold => solidOf(keyMesh(engine, j.key!, j.at, j.way, j.side!));
const turned = (s: Manifold, at: Vec3, rot: Vec3): Manifold => s.translate([-at[0], -at[1], -at[2]]).rotate(rot).translate(at);

describe('the loose piece of a ball joint', () => {
  it('bends no more than PLA stands when it goes in, also the tightest, and holds an arm many times over', () => {
    for (let ballMm: number = sizes.customMm[0]; ballMm <= sizes.customMm[1]; ballMm += 0.1) {
      const s = keySpring(ballMm, (sizes.neck * ballMm) / 2, key);
      expect(s.strain).toBeLessThanOrEqual(key.mostStrain);
      // Two lines of a 0.4 mm nozzle stand at the very edge of the mouth of its socket.
      expect(sizes.lipMm - sizes.leadMm + s.undercutMm).toBeGreaterThanOrEqual(0.84);
      // The slit still opens: neither half closes it.
      expect(2 * (s.undercutMm + Math.max(...key.tightsMm))).toBeLessThan(key.slitMm);
      // A bare arm of a figure 11 cm high, stretched out: 1.6 g, 17 mm from its joint: 0.27 N mm.
      const hold = keyHold({ tightMm: key.tightsMm[1], flatMm: (key.flat * sizes.neck * ballMm) / 2 }, s.springNmm, friction);
      expect(hold).toBeGreaterThan(0.27);
    }
  });
  it('is bent as a second sum with small squares says', () => {
    const ballMm = 6, neck = 1.95, s = keySpring(ballMm, neck, key), cell = 0.02, steps = 200, flat = key.flat * neck, wide = 3 + key.tightsMm[2];
    let give = 0, most = 0;
    for (let i = 0; i < steps; i++) {
      const z = (s.slitTo * (i + 0.5)) / steps, half = Math.max(neck, Math.sqrt(Math.max(0, wide * wide - z * z)));
      let n = 0, sum = 0, square = 0;
      for (let x = key.slitMm / 2 + cell / 2; x < half; x += cell) for (let y = cell / 2; y < flat; y += cell) if (Math.hypot(x, y) < half) { n += 2; sum += 2 * x; square += 2 * x * x; }
      const middle = sum / n, second = (square - n * middle * middle) * cell * cell;
      give += (z * z * s.slitTo) / steps / second;
      most = Math.max(most, (z * Math.max(half - middle, middle - key.slitMm / 2)) / second);
    }
    expect(s.springNmm / (key.stiffNmm2 / give)).toBeCloseTo(1, 1);
    expect(s.strain / ((most / give) * (s.undercutMm + key.tightsMm[2]))).toBeCloseTo(1, 1);
  });
  it('lies flat to print, neck and ball both on the plate, with its slit open', () => {
    const { joint: j } = make(arm(14)), peg: Peg = { at: j.at, way: j.way, side: j.side!, widthMm: j.ballMm, lengthMm: 1, ball: j.key! }, m = pegsToPrint(engine, [peg, peg], splitterDefaults.pegs), s = solidOf(m);
    expect(checkMesh(engine, m).ready).toBe(true);
    expect(s.decompose()).toHaveLength(2);
    expect(lowest(m)).toBeCloseTo(0, 5);
    // What stands on the plate: under the neck as well as under the ball.
    const first = s.slice(0.1), { min, max } = first.bounds();
    expect(max[1] - min[1]).toBeGreaterThan(1.2 * j.key!.r);
    // Nothing hangs over by more than 45 degrees and a little: each layer lies on the one below.
    for (let z = 0.1; z < j.key!.flatMm; z += 0.2) expect(s.slice(z + 0.2).subtract(s.slice(z).offset(0.2, 'Round')).area()).toBeLessThan(0.02);
  });
});

describe('what it is printed in', () => {
  const { plastics, printIn } = ballKeyDefaults, widest = Math.max(...key.tightsMm);
  const of = (name: keyof typeof plastics, ballMm: number, tightMm: number): { strain: number; hold: number } => {
    const neck = (sizes.neck * ballMm) / 2, s = keySpring(ballMm, neck, key), { stiffNmm2 } = plastics[name];
    return { strain: (s.strain * (s.undercutMm + tightMm)) / (s.undercutMm + widest), hold: keyHold({ tightMm, flatMm: key.flat * neck }, (s.springNmm * stiffNmm2) / key.stiffNmm2, friction) };
  };
  it('PLA Tough+ has the most to spare and still holds an arm, and matte PLA is bent too far by the tightest', () => {
    for (const ballMm of sizes.ballsMm) {
      const spare = (name: keyof typeof plastics): number => plastics[name].strain / of(name, ballMm, widest).strain;
      expect(printIn).toBe('PLA Tough+');
      expect(spare('PLA Tough+')).toBeGreaterThan(1.1);
      expect(spare('PLA Tough+')).toBeGreaterThan(spare('PLA Basic'));
      expect(spare('PLA Matte')).toBeLessThan(1);
      // The middle one, against the 0.27 N mm of a bare arm.
      expect(of('PLA Tough+', ballMm, key.tightsMm[1]).hold).toBeGreaterThan(1.5 * 0.27);
    }
  });
});

describe('a joint made with it', () => {
  it('puts a plain socket in the body and a hole in the arm, and the piece fits both', () => {
    for (const ballMm of [5, 6]) {
      const given = arm(12), { parts, joint: j } = make(given, { ballMm, tight: 0 });
      expect(j).toMatchObject({ made: true, ballMm, socket: 0, ball: 1, moves: 1 });
      expect(parts.every((p) => checkMesh(engine, p, (s) => s < 0).ready)).toBe(true);
      const piece = pieceOf(j), body = solidOf(parts[0]!), limb = solidOf(parts[1]!);
      expect(body.intersect(limb).volume()).toBeLessThan(1e-3);
      // In the arm it is free all round; in the socket only the width that is to be pressed together is too much.
      expect(piece.intersect(limb).volume()).toBeLessThan(1e-3);
      const r = ballMm / 2, squeezed = piece.intersect(body).volume();
      expect(squeezed).toBeGreaterThan(0);
      expect(squeezed).toBeLessThan(4 * Math.PI * r * r * key.tightsMm[0]);
      // The mouth is narrower than the ball by the undercut on each side, and no more.
      const mouth = (radius: number): number => engine.Manifold.cylinder(r + 1, radius, radius, 144).translate([j.at[0], j.at[1], j.at[2]]).intersect(body).volume(), by = keySpring(ballMm, sizes.neck * r, key).undercutMm;
      expect(mouth(r - by - 0.02)).toBeLessThan(1e-6);
      expect(mouth(r - 0.02)).toBeGreaterThan(0.01);
    }
  });
  it('turns and tips as far as it says, with the piece going along', () => {
    const { parts, joint: j } = make(arm(12), { ballMm: 6 }), body = solidOf(parts[0]!), limb = solidOf(parts[1]!), piece = pieceOf(j), rest = piece.intersect(body).volume(), deg = Math.min(...j.turns.map((t) => t.deg));
    expect(j.twistDeg).toEqual([180, 180]);
    for (const rot of [[deg, 0, 0], [0, deg, 0], [-deg, 0, 0], [0, 0, 90]] as Vec3[]) {
      expect(turned(limb, j.at, rot).intersect(body).volume()).toBeLessThan(0.05);
      expect(turned(piece, j.at, rot).intersect(body).volume()).toBeLessThan(rest + 0.15);
    }
  });
  it('fits where a ball with a socket with lips does not', () => {
    const given = arm(9), old = connectWithBall(engine, given, ballDefaults.sizes, () => ({}), { filament: () => ballDefaults.filaments.PLA }).joints[0]!;
    expect(old.made).toBe(false);
    expect(make(given).joint.made).toBe(true);
  });
  it('is refused in plain words where the arm is too thin, with the size that would fit', () => {
    const { parts, joint } = make(arm(7.5), { ballMm: 8 });
    expect(joint.made).toBe(false);
    expect(joint.largest).toBeGreaterThanOrEqual(5);
    expect(joint.text).toContain('The largest common size that fits is');
    expect(parts).toHaveLength(2);
    expect(make(arm(4.2)).joint).toMatchObject({ made: false });
  });
});

describe('the test plate', () => {
  const { test } = ballKeyDefaults;
  it('has a socket for each of three balls, and for each ball and width an arm, its piece and a spare, all apart and lying', () => {
    const { mesh, sockets, pieces, arms } = ballKeyTestPiece(engine, test, sizes), bodies = solidOf(mesh).decompose(), many = test.ballsMm.length * test.tights.length;
    expect(checkMesh(engine, mesh).ready).toBe(true);
    expect(sockets.map((s) => s.ballMm)).toEqual(test.ballsMm);
    expect([arms.length, pieces.length]).toEqual([many, many * (1 + test.spares)]);
    expect(bodies).toHaveLength(1 + arms.length + pieces.length);
    for (const b of bodies) expect(b.boundingBox().min[2]).toBeCloseTo(0, 5);
  });
  it('has a word on every arm and the size at every socket, clear of the numbers and of the edges', () => {
    const { mesh, sockets, arms } = ballKeyTestPiece(engine, test, sizes), all = solidOf(mesh), W = test.word;
    /** What stands on the top of a box from (x0, y0) to (x1, y1), as so many outlines and how wide and high they are together. */
    const onTop = (x0: number, x1: number, y0: number, y1: number, z: number) => { const q = all.slice(z).intersect(new engine.CrossSection([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]])), { min, max } = q.bounds(); return { letters: q.decompose().length, min, max }; };
    expect(test.words).toHaveLength(test.tights.length);
    for (const a of arms) {
      const box = all.decompose().map((b) => b.boundingBox()).find(({ min, max }) => min[0] < 1 && a.at[1] > min[1] && a.at[1] < max[1])!, word = test.words[([...test.tights] as number[]).indexOf(a.tight)]!;
      const { letters, min, max } = onTop(0, test.armMm - 4.4, box.min[1], box.max[1], box.max[2] - 0.3);
      expect(letters).toBe(word.length);
      expect(max[1] - min[1]).toBeCloseTo(W.tallMm, 2);
      expect(Math.min(min[0], min[1] - box.min[1], box.max[1] - max[1])).toBeGreaterThan(0.6);
      // The number stands well apart from it.
      expect(test.armMm - 4 - max[0]).toBeGreaterThan(1.2);
    }
    const top = Math.max(...all.decompose().map((b) => b.boundingBox().max[2]));
    for (const s of sockets) expect(onTop(s.at[0] - 9, s.at[0] + 9, s.at[1] + s.ballMm / 2 + 3, s.at[1] + 40, top - 0.3).letters).toBe(String(s.ballMm).length + 2);
  });
  it('each piece fits its socket and the hole of its arm, and its number tells which one it is', () => {
    const { mesh, sockets, pieces, arms } = ballKeyTestPiece(engine, test, sizes), bodies = solidOf(mesh).decompose(), all = solidOf(mesh);
    const at = ([x, y, z]: Vec3): Manifold => bodies.find((b) => { const { min, max } = b.boundingBox(); return x > min[0] && x < max[0] && y > min[1] && y < max[1] && z <= max[2]; })!, block = bodies.reduce((a, b) => (b.volume() > a.volume() ? b : a));
    for (const p of pieces) {
      const one = at(p.at).translate([-p.at[0], -p.at[1], -p.at[2]]), to = sockets.find((s) => s.ballMm === p.ballMm)!.at, r = p.ballMm / 2, squeezed = one.rotate([0, -90, 0]).translate(to).intersect(block).volume();
      expect(squeezed).toBeGreaterThan(0);
      expect(squeezed).toBeLessThan(4 * Math.PI * r * r * key.tightsMm[p.tight]!);
      const arm = arms.find((a) => a.ballMm === p.ballMm && a.tight === p.tight)!;
      expect(one.translate(arm.at).intersect(all).volume()).toBeLessThan(1e-3);
      // The same number as on its arm, and in front of its socket.
      expect(p.mark).toBe(arm.mark);
      expect(sockets.filter((s) => s.marks.includes(p.mark)).map((s) => s.ballMm)).toEqual([p.ballMm]);
      // Pressed into its flat side, with plastic left all round it, one line wide or more.
      const { max } = one.boundingBox(), floor = one.slice(max[2] - test.digit.deepMm + 0.05), inward = floor.toPolygons().filter((q) => q.reduce((s, [x, y], i) => { const [u, v] = q[(i + 1) % q.length]!; return s + x * v - u * y; }, 0) < 0).map((q) => [...q].reverse());
      expect(inward).toHaveLength([6, 9].includes(p.mark) ? 2 : 1);
      const number = new engine.CrossSection(inward);
      expect(number.area()).toBeGreaterThan(1.5);
      expect(number.offset(0.45, 'Miter').subtract(floor.add(number)).area()).toBeLessThan(0.02);
    }
    expect(new Set(arms.map((a) => a.mark))).toEqual(new Set(arms.map((_, i) => i + 1)));
  });
});
