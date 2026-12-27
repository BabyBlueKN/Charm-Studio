/** Room behind the seam in the app: from which cleanup number on a cut gets it, which side gives it, and what is said when a joint stays as it was. */
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, CLEANUP, connect, cutAtPlane, loadEngine, measureJoint, ROOM_CLEANUP, volume, type Engine, type SourcedMesh } from '@charm-studio/mesh';
import { faultWords, groupedFaults, verdictWords } from './beforePrint';
import { joinSeams, seamWords } from './clean';
import { CLEANUP as KEPT } from './recipe';
import { liesOn, upperGoes, withRooms } from './rooms';

let engine: Engine, parts: { mesh: SourcedMesh; side: number; volumeMm3: number }[];
beforeAll(async () => {
  engine = await loadEngine();
  const g = engine.Manifold.cylinder(40, 15, 12, 64).refineToLength(3).getMesh(), m = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
  parts = cutAtPlane(engine, m, { normal: [0, 0, 1], point: [0, 0, 20] }).parts.map((p) => ({ mesh: p.mesh as SourcedMesh, side: p.side, volumeMm3: p.volumeMm3 }));
});
const goes = (p: { side: number }): boolean => p.side === 1;

describe('room behind the seam', () => {
  it('comes with the number that new splits are kept with', () => {
    expect(KEPT).toBe(CLEANUP);
    expect(ROOM_CLEANUP).toBeLessThanOrEqual(CLEANUP);
  });
  it('leaves every split kept with an older number, or with none, just as it was', () => {
    for (const cleanup of [0, 1, 7, ROOM_CLEANUP - 1]) {
      const r = withRooms(engine, parts, goes, cleanup);
      expect(r.rooms).toBeUndefined();
      r.list.forEach((p, i) => expect(p).toBe(parts[i]));
    }
  });
  it('takes it off the part that stays, never off the one that goes on, and tells the new size', () => {
    const { list, rooms } = withRooms(engine, parts, goes, ROOM_CLEANUP, { way: [0, 0, 1] }), at = (s: number) => list.find((p) => p.side === s)!, was = (s: number) => parts.find((p) => p.side === s)!;
    expect(rooms).toEqual({ made: 1, left: 0 });
    expect(at(1)).toBe(was(1));
    expect(at(-1).volumeMm3).toBeLessThan(was(-1).volumeMm3 - 50);
    expect(at(-1).volumeMm3).toBeCloseTo(volume(at(-1).mesh), 6);
    expect(checkMesh(engine, at(-1).mesh).ready).toBe(true);
    const now = measureJoint(at(1).mesh, at(-1).mesh, splitterDefaults.jointRoom, { way: [0, 0, 1] })!;
    expect([now.touchRimMm! < 0.01, now.touchInsideMm! > 0.15]).toEqual([true, true]);
  });
  it('leaves a face flat that its part lies on while it prints: the other part gives the room', () => {
    const top = parts.find((p) => p.side === 1)!, low = parts.find((p) => p.side === -1)!;
    // The upper one, turned over to be the one that stays: it lies on that face, the lower one stands on its own foot.
    expect([liesOn(top.mesh, low.mesh), liesOn(low.mesh, top.mesh)]).toEqual([true, false]);
    const { list, rooms } = withRooms(engine, parts, (p) => p.side === -1, ROOM_CLEANUP, { way: [0, 0, -1] }), at = (s: number) => list.find((p) => p.side === s)!;
    expect(rooms).toEqual({ made: 1, left: 0 });
    expect(at(1)).toBe(top);
    expect(at(-1).volumeMm3).toBeLessThan(low.volumeMm3 - 50);
    const now = measureJoint(at(1).mesh, at(-1).mesh, splitterDefaults.jointRoom, { way: [0, 0, 1] })!;
    expect([now.touchRimMm! < 0.01, now.touchInsideMm! > 0.15]).toEqual([true, true]);
  });
  it('two halves that both lie on their cut face stay flat, and are counted', () => {
    const g = engine.Manifold.sphere(20, 96).getMesh(), m = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) });
    const halves = cutAtPlane(engine, m, { normal: [1, 0, 0], point: [0, 0, 0] }).parts.map((p) => ({ mesh: p.mesh as SourcedMesh, side: p.side }));
    const { list, rooms } = withRooms(engine, halves, goes, ROOM_CLEANUP, { way: [1, 0, 0] });
    expect(rooms).toEqual({ made: 0, left: 1 });
    list.forEach((p, i) => expect(p).toBe(halves[i]));
  });
  it('the lower part of a straight cut gives it, so that the upper one can stand on its face; of an upright cut the larger one', () => {
    expect(upperGoes(parts, [0, 0, 1])).toBe(1);
    expect(upperGoes(parts, [0, 0, -1])).toBe(-1);
    // Side -1 is the wide end, so the other one goes.
    expect(upperGoes(parts, [1, 0, 0])).toBe(1);
  });
});

describe('what is said about it', () => {
  it('counts the joints that stay snug all over, also over several cuts', () => {
    const a = { even: false, fixedMm2: 0 }, words = (tight: number) => seamWords(joinSeams({ ...a, tight }, a));
    expect(words(0)).not.toContain('snug');
    expect(words(1)).toContain('One joint is snug all over: there was no safe place for room inside.');
    expect(seamWords(joinSeams({ ...a, tight: 1 }, { ...a, tight: 2 }))).toContain('3 joints are snug all over');
  });
  it('names a joint that touches inside first in plain words, after what does not go together at all', () => {
    const w = faultWords({ kind: 'inside-first', part: '0.1', other: '0.2', mm: 0.21 }, (k) => (k === '0.1' ? 'Hair' : 'Head'), (mm, d = 1) => `${mm.toFixed(d)} mm`, 0.4);
    expect(w).toMatchObject({ tag: 'Seam stays open', tone: 'warn', title: 'Hair on Head', what: 'They touch inside first: the seam you see would stay open by about 0.21 mm.' });
    const f = (kind: 'inside-first' | 'stuck' | 'thin') => ({ kind, part: '0.1', mm: 1 });
    expect(groupedFaults([f('thin'), f('inside-first'), f('stuck')])).toEqual([[2], [1], [0]]);
    expect(verdictWords([{ kind: 'inside-first' } as never], 3).tone).not.toBe('ok');
  });
});
