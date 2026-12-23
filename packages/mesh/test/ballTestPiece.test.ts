import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { ballDefaults } from '@charm-studio/defaults';
import { ballLip, ballTestPiece, checkMesh, loadEngine, type Engine, type TriMesh, type Vec3 } from '../src';

const { sizes, filaments, test: piece } = ballDefaults, pla = filaments.PLA;
let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));

/**
 * The strain of a lip worked out a second way: its section is cut into small squares and the sums are taken over those, with no
 * formula for pieces of a ring. As in the guide: strain = undercut * max(a c / I) / sum of a a / I dz.
 */
function strainOf(ballMm: number, roomMm: number, gripDeg: number, undercutMm: number): number {
  const R = ballMm / 2 + roomMm, ro = R + sizes.lipMm, deep = (sizes.slotDeep * ballMm) / 2, top = R * Math.sin((gripDeg * Math.PI) / 180), steps = 120, cell = 0.02;
  let give = 0, most = 0;
  for (let i = 0; i < steps; i++) {
    const z = -deep + ((top + deep) * (i + 0.5)) / steps, ri = z >= 0 ? Math.sqrt(R * R - z * z) : z > -(Math.SQRT2 - 1) * R ? R : Math.max(0.2, Math.SQRT2 * R + z);
    let n = 0, sum = 0, square = 0, low = Infinity, high = -Infinity;
    for (let x = cell / 2; x < ro; x += cell) for (let y = cell / 2; y < ro; y += cell) {
      const d = Math.hypot(x, y);
      // One of `slots` pieces of the ring, less half a slot on each side; the half above the middle line stands for both.
      if (d < ri || d > ro || Math.atan2(y, x) > Math.PI / sizes.slots - sizes.slotMm / (ri + ro)) continue;
      n += 2; sum += 2 * x; square += 2 * x * x; low = Math.min(low, x); high = Math.max(high, x);
    }
    const middle = sum / n, stiff = (square - n * middle * middle) * cell * cell, arm = top - z;
    give += (arm * arm * (top + deep)) / steps / stiff;
    most = Math.max(most, (arm * (Math.max(middle - low, high - middle) + cell / 2)) / stiff);
  }
  return (undercutMm * most) / give;
}

describe('the lips of a socket', () => {
  it('are bent by what the formula for a beam gives, summed a second way, and by no more than the filament takes', () => {
    for (const f of Object.values(filaments)) for (const ballMm of [6, 10, 16]) for (const lying of [false, true]) {
      const lip = ballLip(ballMm, f, sizes, lying), most = lying ? f.strain.lying : f.strain.standing;
      expect(lip.strain).toBeLessThanOrEqual(most + 1e-9);
      expect(lip.gripDeg).toBeLessThanOrEqual(sizes.mostGripDeg);
      // Either the filament or the greatest grip sets the undercut.
      expect(most - lip.strain < 1e-4 || sizes.mostGripDeg - lip.gripDeg < 1e-4).toBe(true);
      if (!lying) expect(Math.abs(strainOf(ballMm, f.roomMm, lip.gripDeg, lip.undercutMm) / lip.strain - 1), `${ballMm}`).toBeLessThan(0.02);
    }
  });

  it('have the sizes that were chosen: a changed default shows here', () => {
    expect(sizes).toMatchObject({ ballsMm: [16, 14, 12, 10, 8, 6], customMm: [6, 30], lipMm: 1.2, wallMm: 1.2, slots: 6, slotMm: 0.8, slotDeep: 1.8, mostGripDeg: 25, leadMm: 0.6, freeMm: 0.8, neck: 0.65, leastNeck: 0.5, rimMm: 0.8, leastMm: 0.6, gapMm: 0.2, turnsDeg: [30, 25, 20, 15, 10, 0], grooveMm: 0.5 });
    expect(Object.fromEntries(Object.entries(filaments).map(([k, f]) => [k, [f.strain.standing, f.strain.lying, f.roomMm]]))).toEqual({ 'PLA': [0.017, 0.02, 0.05], 'PLA Tough+': [0.02, 0.024, 0.05], 'PETG': [0.0175, 0.035, 0.05] });
    const lip = ballLip(10, pla, sizes);
    expect(lip.gripDeg).toBeCloseTo(17.8, 1);
    expect(lip.undercutMm).toBeCloseTo(0.192, 3);
  });
});

describe('the test piece', () => {
  it('has one socket for each of three rooms, and one ball: closed, small, and flat on the plate', () => {
    const { mesh, sockets } = ballTestPiece(engine, pla, piece, sizes);
    expect(checkMesh(engine, mesh)).toMatchObject({ ready: true, shells: 2 });
    expect(sockets.map((s) => s.roomMm)).toEqual([0, 0.05, 0.1]);
    const { min, max } = solidOf(mesh).boundingBox();
    expect(min[2]).toBeCloseTo(0, 5);
    expect(max[0] - min[0]).toBeLessThan(60);
    expect(max[1] - min[1]).toBeLessThan(60);
  });

  it('leaves in each socket the room that is written before it, and lets the lips hold the ball', () => {
    const { mesh, sockets, ball } = ballTestPiece(engine, pla, piece, sizes), solid = solidOf(mesh), r = piece.ballMm / 2, shared = (d: number, at: Vec3): number => solid.intersect(engine.Manifold.sphere(d, 128).translate(at)).volume();
    for (const { roomMm, strain, at } of sockets) {
      // A ball a little smaller than the hollow is free in it, a little larger is not.
      expect(shared(r + roomMm - 0.03, at)).toBeLessThan(1e-6);
      expect(shared(r + roomMm + 0.04, at)).toBeGreaterThan(1e-3);
      const lip = ballLip(piece.ballMm, { ...pla, roomMm }, sizes), up: Vec3 = [at[0], at[1], at[2] + (r + roomMm) * Math.sin((lip.gripDeg * Math.PI) / 180)];
      expect(shared(r, up)).toBeGreaterThan(0.01);
      expect(shared(r - lip.undercutMm - 0.03, up)).toBeLessThan(1e-6);
      expect(strain).toBe(lip.strain);
    }
    expect(shared(r, ball) / engine.Manifold.sphere(r, 128).volume()).toBeGreaterThan(0.99);
  });

  it('writes the room in figures that stand out of the plate', () => {
    const { mesh, sockets } = ballTestPiece(engine, pla, piece, sizes), cut = solidOf(mesh).slice(1.9), at = (x: number, y: number): boolean => !cut.intersect(engine.CrossSection.square([0.2, 0.2], true).translate([x, y])).isEmpty();
    // 0.05: four signs, 12.6 mm across from the left; the 5 has its upper left bar and not its upper right one, the 0 before it both.
    const left = sockets[1]!.at[0] - (3 * 3 + 0.9 + 3 * 0.9) / 2, zero = left + 3 + 0.9 + 0.9 + 0.9, five = zero + 3.9;
    expect([at(zero + 0.45, 5.4), at(zero + 2.55, 5.4), at(five + 0.45, 5.4), at(five + 2.55, 5.4)]).toEqual([true, true, true, false]);
    expect([at(five + 0.45, 3.2), at(five + 2.55, 3.2), at(zero + 1.5, 4.3), at(five + 1.5, 4.3)]).toEqual([false, true, false, true]);
  });
});
