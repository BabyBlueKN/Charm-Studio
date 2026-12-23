/** The claws of one foot cut off as one piece, joined by a strip under the foot (cleanup 11), looked at as the exact solids they are. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults as D, standDefaults } from '@charm-studio/defaults';
import { bestWayUp, checkMesh, connect, cutRow, inRows, isRow, loadEngine, offSole, rowsIn, rowStand, standing, triangleArea, type ClawRowSizes, type Engine, type InlayCut, type LooseClaw, type TriMesh } from '../src';
import { clawedFoot, type Foot } from './foot';

/** As the app asks for it. */
const SIZES = { ...D.inlay, gapMm: 0.15, ledgeMm: D.clean.sizes.ledgeMm, mostAstray: D.inlayAstray }, ROW = D.clawRow, AT = D.oneBody.shelfMm;
let engine: Engine;
const solidOf = (m: TriMesh): Manifold => { const c = connect({ positions: m.positions, indices: m.indices }); return new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: c.positions, triVerts: c.indices })); };
const bounds = (m: TriMesh, k: number): [number, number] => { let [lo, hi] = [Infinity, -Infinity]; for (let i = k; i < m.positions.length; i += 3) { lo = Math.min(lo, m.positions[i]!); hi = Math.max(hi, m.positions[i]!); } return [lo, hi]; };
const clawsOf = (turns: readonly number[], scale = 1): { mesh: Foot; claws: LooseClaw[] } => { const { mesh: m, white } = clawedFoot(engine, turns), mesh = { ...m, positions: m.positions.map((v) => v * scale) }; return { mesh, claws: offSole(mesh, white, D.oneBody)!.claws }; };
const together = (mesh: Foot, claws: readonly LooseClaw[]): Uint8Array => Uint8Array.from(mesh.source, (_, t) => (claws.some((c) => c.triangles[t]) ? 1 : 0));
interface Off { cut: InlayCut; on: Uint8Array; mesh: Foot; piece: Foot; foot: Foot }
const off = (turns: readonly number[], scale = 1, gapMm = 0.15): Off => { const { mesh, claws } = clawsOf(turns, scale), on = together(mesh, claws), cut = cutRow(engine, mesh, on, { ...SIZES, gapMm }, ROW, AT); return { cut, on, mesh, piece: cut.parts[0]!.mesh as Foot, foot: cut.parts[1]!.mesh as Foot }; };
let three: Off;
beforeAll(async () => { engine = await loadEngine(); three = off([-32, 0, 32]); }, 120_000);

describe('which claws go together', () => {
  const rows = (turns: readonly number[], sizes: Partial<ClawRowSizes> = {}): number[] => { const { mesh, claws } = clawsOf(turns); return inRows(mesh, claws, { ...ROW, ...sizes }).map((r) => r.length).sort((a, b) => a - b); };
  it('takes three in a row, and two, as one', () => {
    expect(rows([-32, 0, 32])).toEqual([3]);
    expect(rows([-16, 16])).toEqual([2]);
  });
  it('leaves one claw, and claws too far apart, by themselves', () => {
    expect(rows([0])).toEqual([1]);
    expect(rows([-45, 45])).toEqual([1, 1]);
    // Two that sit together go together all the same.
    expect(rows([-50, 20, 45])).toEqual([1, 2]);
  });
  it('leaves large ones, and ones that point another way, by themselves', () => {
    expect(rows([-32, 0, 32], { mostMm2: 40 })).toEqual([1, 1, 1]);
    expect(rows([-32, 0, 32], { turnDeg: 20 })).toEqual([1, 1, 1]);
    expect(rows([-32, 0, 32], { apartMm: 0.2 })).toEqual([1, 1, 1]);
  });
  it('came with cleanup 11, and is told from a claw by itself by the way it comes off', () => {
    expect([6, 9, 10, 11, undefined].map(rowsIn)).toEqual([false, false, false, true, true]);
    expect([rowStand(0.8), { way: [0, -1, 0] as [number, number, number], at: 0.8 }].map(isRow)).toEqual([true, false]);
  });
});

describe('the claws of a foot as one piece', () => {
  for (const [name, make] of [['three claws', () => three], ['two claws', () => off([-16, 16])], ['a larger foot and a wider gap', () => off([-32, 0, 32], 1.4, 0.3)], ['a smaller foot', () => off([-32, 0, 32], 0.75)]] as [string, () => Off][]) it(`${name}: one sound piece, that lies flat and comes straight down out of the foot`, () => {
    const { cut, on, mesh, piece, foot } = make(), [a, b] = [solidOf(piece), solidOf(foot)];
    expect(cut.gates.passed).toBe(true);
    expect([piece, foot].map((m) => checkMesh(engine, m).ready)).toEqual([true, true]);
    expect([a, b].map((m) => m.decompose().length)).toEqual([1, 1]);
    // Both stand on the ground.
    expect(bounds(piece, 2)[0]).toBeCloseTo(0, 4);
    expect(bounds(foot, 2)[0]).toBeCloseTo(0, 4);
    // Flat on the plate with nearly all that is seen from below, without support, and it does not fall over.
    let flat = 0;
    for (let t = 0; t < piece.indices.length / 3; t++) if ([0, 1, 2].every((k) => piece.positions[3 * piece.indices[3 * t + k]! + 2]! < 0.01)) flat += triangleArea(piece.positions, piece.indices, t);
    expect(flat / a.project().area()).toBeGreaterThan(0.93);
    const { best } = bestWayUp(piece, D.wayUp);
    expect(best.down[2]).toBeCloseTo(-1, 6);
    expect(best.supportMm3).toBeLessThan(0.05);
    expect(standing(piece, { ...standDefaults.sizes, ...standDefaults.filaments.PLA }).verdict).toBe('stands');
    // Nothing is in its way, from its place until it is out.
    for (const by of [0, 0.1, 0.5, 1, 2, 4, 7]) expect(a.translate([0, 0, -by]).intersect(b).volume()).toBeLessThan(0.02);
    // The claws are the chosen skin: hardly any of it stays on the foot.
    const skin = (m: Foot, mine: number): number => m.source.reduce((s, q, t) => s + (q >= 0 && on[q] === mine && Math.min(...[0, 1, 2].map((k) => m.positions[3 * m.indices[3 * t + k]! + 2]!)) > AT - 1e-3 ? triangleArea(m.positions, m.indices, t) : 0), 0), all = skin(mesh, 1);
    expect(skin(foot, 1) / all).toBeLessThan(0.05);
    expect(skin(piece, 0) / all).toBeLessThan(0.05);
  });

  it('keeps the strip under the foot, no higher than the shelf of a single claw, with room round it', () => {
    const { piece, foot, cut } = three, [a, b] = [solidOf(piece), solidOf(foot)], over = a.slice(AT + 0.02), under = a.slice(AT - 0.02);
    // Over the strip there are three claws, at its height one piece.
    expect(over.decompose().length).toBe(3);
    expect(under.decompose().length).toBe(1);
    expect(cut.plugMm).toBeCloseTo(AT, 4);
    // Over it the foot has the gap, and so has it beside it: the strip made that much larger still does not touch it, but where the claws lie against the foot.
    const strip = a.trimByPlane([0, 0, -1], -(AT - 0.01)).trimByPlane([0, 1, 0], -13);
    expect(strip.volume()).toBeGreaterThan(10);
    for (const by of [[0, 0, 0.14], [0, 0.14, 0]] as [number, number, number][]) expect(strip.translate(by).intersect(b).volume()).toBeLessThan(0.02);
    expect(strip.translate([0, 0.3, 0]).intersect(b).volume()).toBeGreaterThan(0.1);
  });

  it('leaves no point of the foot between two claws, and no edge of its sole beside the strip, thinner than two printed lines', () => {
    const b = solidOf(three.foot), front = new engine.CrossSection([[[-14, -30], [14, -30], [14, -8], [-14, -8]]]);
    for (const z of [0.2, 0.6, 1.2, 2, 3]) {
      const s = b.slice(z).intersect(front), r = ROW.leastMm / 2 - 0.02, thin = s.subtract(s.offset(-r, 'Round').offset(r + 0.25, 'Round'));
      for (const bit of thin.decompose()) expect(bit.area(), `at ${z}`).toBeLessThan(0.05);
    }
  });

  it('refuses what does not stand on the ground', () => {
    const { mesh } = clawsOf([0]), top = Uint8Array.from(mesh.source, (_, t) => ([0, 1, 2].every((k) => mesh.positions[3 * mesh.indices[3 * t + k]! + 2]! > 20) ? 1 : 0));
    expect(() => cutRow(engine, mesh, top, SIZES, ROW, AT)).toThrow();
  });
});
