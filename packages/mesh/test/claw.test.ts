/** Claws cut off a foot with a flat underside, on which they print (cleanup 9), looked at as the exact solids they are. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { CrossSection, Manifold } from 'manifold-3d';
import { splitterDefaults as D, standDefaults } from '@charm-studio/defaults';
import { checkMesh, CLEANUP, connect, cutStanding, levelIn, loadEngine, neighboursOf, offSole, standing, triangleArea, type ClawSizes, type Engine, type InlayCut, type OneBodySizes, type Stand, type TriMesh, type Vec3 } from '../src';
import { clawedFoot, type Foot } from './foot';

/** As the app asks for it. */
const SIZES: ClawSizes = { ...D.inlay, gapMm: 0.15, ledgeMm: D.clean.sizes.ledgeMm, mostAstray: D.inlayAstray, seat: D.clawSeat };
const PLA = { ...standDefaults.sizes, ...standDefaults.filaments.PLA };
/** Thinner than this is no wall but a feather, that no slicer prints, mm. */
const FEATHER_MM = 0.1;

interface Off { cut: InlayCut; claw: Foot; stand: Stand; from: Foot; on: Uint8Array }
let engine: Engine, whole: Foot, off: Off[], foot: Foot;
const solidOf = (m: TriMesh): Manifold => { const c = connect({ positions: m.positions, indices: m.indices }); return new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: c.positions, triVerts: c.indices })); };
/** The claws of a foot, cut off one after another. */
function cutAll(mesh: Foot, white: Uint8Array, sizes: ClawSizes = SIZES, body: OneBodySizes = D.oneBody, most = Infinity): { off: Off[]; foot: Foot } {
  const out: Off[] = [];
  let from = mesh;
  for (const claw of offSole(mesh, white, body)!.claws.slice(0, most)) {
    const on = Uint8Array.from(from.source, (s) => (s >= 0 ? claw.triangles[s]! : 0)), cut = cutStanding(engine, from, on, sizes, D.inlayPlug, claw.stand);
    out.push({ cut, claw: cut.parts[0]!.mesh as Foot, stand: claw.stand, from, on });
    from = cut.parts[1]!.mesh as Foot;
  }
  return { off: out, foot: from };
}
beforeAll(async () => {
  engine = await loadEngine();
  const made = clawedFoot(engine);
  whole = made.mesh;
  ({ off, foot } = cutAll(whole, made.white));
}, 120_000);

const heightsOf = (m: TriMesh, t: number): [number, number, number] => [0, 1, 2].map((k) => m.positions[3 * m.indices[3 * t + k]! + 2]!) as [number, number, number];
/** The share of a claw, as it is seen from below, that lies level with its shelf: what touches the plate. */
function level(claw: TriMesh, at: number): number {
  let on = 0;
  for (let t = 0; t < claw.indices.length / 3; t++) if (heightsOf(claw, t).every((z) => Math.abs(z - at) < 0.01)) on += triangleArea(claw.positions, claw.indices, t);
  return on / solidOf(claw).project().area();
}
const shared = (a: Manifold, b: Manifold): number => a.intersect(b).volume();
const moved = (m: Manifold, way: Vec3, by: number): Manifold => m.translate([way[0] * by, way[1] * by, way[2] * by]);
/** Pulled out the way it points, from its place until it is out: the most that claw and foot ever share, mm³. */
const inTheWay = (claw: Manifold, from: Manifold, way: Vec3): number => Math.max(...[0, 0.1, 0.3, 0.6, 1, 2, 3, 4, 6, 9].map((by) => shared(moved(claw, way, by), from)));
/** The part of a claw that is only plug: what lies behind the place where the slope from its edge has ended. */
const plugOf = ({ cut, claw, stand: { way } }: Off): Manifold => {
  const { positions: p } = claw;
  let back = Infinity;
  for (let i = 0; i < p.length; i += 3) back = Math.min(back, p[i]! * way[0] + p[i + 1]! * way[1]);
  return solidOf(claw).trimByPlane([-way[0], -way[1], 0], -(back + cut.plugMm! - 0.02));
};
/** What of a section is as thin as a feather, mm². A corner of 45 degrees has 0.003 at its tip. */
const feathers = (s: CrossSection): number => s.subtract(s.offset(-FEATHER_MM / 2, 'Round').offset(FEATHER_MM / 2 + 0.01, 'Round')).area();

describe('a claw with a flat underside', () => {
  it('came with cleanup 9: one kept before is cut again as it was', () => {
    expect([6, 7, 8, 9, CLEANUP, undefined].map(levelIn)).toEqual([false, false, false, true, true, true]);
  });

  it('lies on the plate with nearly all of it, and stands; before, it lay on little more than its front edge', () => {
    expect(off).toHaveLength(3);
    for (const { claw, stand } of off) {
      expect(level(claw, stand.at)).toBeGreaterThan(0.97);
      // Lying as it does on the figure, which is how it is printed.
      expect(standing(claw, PLA)).toMatchObject({ verdict: 'stands', hanging: 0 });
    }
    const { from, on, stand } = off[0]!, { seat: _, mostAstray: __, ...older } = SIZES, was = cutStanding(engine, from, on, older, D.inlayPlug, stand).parts[0]!.mesh;
    expect(level(was, stand.at)).toBeLessThan(0.1);
    expect(standing(was, PLA).verdict).not.toBe('stands');
  });

  it('keeps its edge on the edge of its colour, and takes its own skin only', () => {
    for (const { claw, stand, from, on, cut } of off) {
      const segments = (m: TriMesh, inside: (t: number) => boolean, above: number): [Vec3, Vec3][] => {
        const beside = neighboursOf(m.indices, m.positions.length / 3), at = (i: number): Vec3 => [m.positions[3 * i]!, m.positions[3 * i + 1]!, m.positions[3 * i + 2]!], out: [Vec3, Vec3][] = [];
        for (let t = 0; t < m.indices.length / 3; t++) if (inside(t)) for (let k = 0; k < 3; k++) {
          const o = beside[3 * t + k]!, a = at(m.indices[3 * t + k]!), b = at(m.indices[3 * t + ((k + 1) % 3)]!);
          if (!(o >= 0 && inside(o)) && Math.max(a[2], b[2]) > above) out.push([a, b]);
        }
        return out;
      };
      const model = connect({ positions: from.positions, indices: from.indices }), piece = connect({ positions: claw.positions, indices: claw.indices }), line = segments(model, (t) => !!on[model.source[t]!], stand.at), seam = segments(piece, (t) => claw.source[piece.source[t]!]! >= 0, stand.at + 0.01);
      const far = seam.flatMap(([a, b]) => [0.25, 0.75].map((f): Vec3 => [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]), a[2] + f * (b[2] - a[2])])).map((q) => Math.min(...line.map(([a, b]) => {
        const d: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = Math.max(0, Math.min(1, ((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1)));
        return Math.hypot(q[0] - a[0] - f * d[0], q[1] - a[1] - f * d[1], q[2] - a[2] - f * d[2]);
      })));
      // The edge of the colour runs along triangles 0.8 mm wide, and the seam evenly through its teeth.
      expect(seam.length).toBeGreaterThan(20);
      expect(far.reduce((a, b) => a + b, 0) / far.length).toBeLessThan(0.08);
      expect(Math.max(...far)).toBeLessThan(0.25);
      const own = new Set<number>(), skin = (m: Foot, mine: boolean): number => m.source.reduce((sum, s, t) => (s >= 0 && own.has(s) === mine && Math.min(...heightsOf(m, t)) > stand.at - 1e-3 ? sum + triangleArea(m.positions, m.indices, t) : sum), 0);
      on.forEach((v, t) => { if (v) own.add(from.source[t]!); });
      const all = skin(claw, true);
      expect(skin(cut.parts[1]!.mesh as Foot, true)).toBeLessThan(0.02 * all);
      expect(skin(claw, false)).toBeLessThan(0.03 * all);
    }
  });

  it('goes straight in, with the same gap beside, over and under its plug and more behind it', () => {
    const body = solidOf(foot), claws = off.map((o) => solidOf(o.claw));
    off.forEach((o, i) => {
      const { way, at } = o.stand, plug = plugOf(o), side: Vec3 = [-way[1], way[0], 0], g = SIZES.gapMm;
      expect(inTheWay(claws[i]!, body, way)).toBeLessThan(1e-3);
      claws.forEach((other, k) => { if (k !== i) expect(inTheWay(claws[i]!, other, way)).toBeLessThan(1e-3); });
      // Moved a little less than the gap the plug still touches nothing, a little more than that and it does.
      expect(plug.volume()).toBeGreaterThan(5);
      for (const to of [side, side.map((v) => -v) as Vec3, [0, 0, 1] as Vec3, [0, 0, -1] as Vec3]) {
        expect(shared(moved(plug, to, g - 0.01), body)).toBeLessThan(1e-3);
        expect(shared(moved(plug, to, g + 0.04), body)).toBeGreaterThan(0.01);
      }
      expect(shared(moved(plug, way, -(SIZES.endGapMm - 0.01)), body)).toBeLessThan(1e-3);
      expect(shared(moved(plug, way, -(SIZES.endGapMm + 0.04)), body)).toBeGreaterThan(0.01);
      // It lies on its shelf: a little lower, and it goes into the rim.
      expect(shared(moved(claws[i]!, [0, 0, -1], 0.02), body)).toBeGreaterThan(0.1);
      expect(at).toBeCloseTo(D.oneBody.shelfMm, 6);
    });
  });

  it('leaves the foot whole: in one piece, with its shelf and a rim on it, and no feathers beside the claws', () => {
    const before = solidOf(whole), after = solidOf(foot), at = off[0]!.stand.at, gap = SIZES.gapMm;
    expect(after.decompose()).toHaveLength(1);
    for (const o of off) for (const p of o.cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
    for (const o of off) expect(o.cut.gates.passed).toBe(true);
    // Under the claws the shelf is all there.
    const low = (m: Manifold): number => m.trimByPlane([0, 0, -1], -(at - gap - 0.02)).volume();
    expect(low(after)).toBeCloseTo(low(before), 3);
    // Over that, it is sunk but for the rim.
    for (const { claw } of off) {
      const under = solidOf(claw).slice(at + 0.02), rim = after.slice(at - gap / 2).intersect(under), wide = D.clawSeat.rimMm;
      expect(rim.area()).toBeGreaterThan(0.2 * under.area());
      expect(rim.area()).toBeLessThan(0.5 * under.area());
      // As wide as it should be nearly all along, where the claw lies in front of the foot.
      const own = rim.subtract(before.slice(at - gap / 2).offset(-wide - 0.02, 'Round')), good = own.offset(0.03 - wide / 2, 'Round').offset(wide / 2, 'Round');
      expect(own.subtract(good).area()).toBeLessThan(0.1 * own.area());
    }
    let left = 0;
    for (let z = at + 0.1; z < 5; z += 0.2) left += 0.2 * Math.max(0, feathers(after.slice(z)) - feathers(before.slice(z)));
    expect(left).toBeLessThan(0.15);
  });

  it.each<[string, { sizes?: Partial<ClawSizes>; shelfMm?: number; turns?: number[]; scale?: number }]>([
    ['a wide gap and a wide rim', { sizes: { gapMm: 0.3, seat: { ...D.clawSeat, rimMm: 1.2, floorMm: 0.3 } } }],
    ['no gap', { sizes: { gapMm: 0 } }],
    ['no strip where the two touch at the surface', { sizes: { ledgeMm: 0 } }],
    ['a thicker shelf', { shelfMm: 1.4 }],
    ['claws close together', { turns: [-25, 0, 25] }],
    ['a large foot', { scale: 2 }],
  ])('also with %s', (_, { sizes = {}, shelfMm = D.oneBody.shelfMm, turns, scale = 1 }) => {
    const { mesh, white } = clawedFoot(engine, turns), all: ClawSizes = { ...SIZES, ...sizes }, foot0 = { ...mesh, positions: mesh.positions.map((v) => v * scale) };
    const got = cutAll(foot0, white, all, { ...D.oneBody, shelfMm }, turns ? Infinity : 1), body = solidOf(got.foot);
    expect(got.off.length).toBe(turns ? 3 : 1);
    expect(body.decompose()).toHaveLength(1);
    for (const o of got.off) {
      expect(o.cut.plugMm).toBeGreaterThan(0);
      expect(o.stand.at).toBeCloseTo(shelfMm, 5);
      expect(level(o.claw, o.stand.at)).toBeGreaterThan(0.97);
      for (const p of o.cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
      expect(inTheWay(solidOf(o.claw), body, o.stand.way)).toBeLessThan(1e-3);
      // Beside and over its plug. Under it the rim goes on along the pocket of a claw close by.
      if (all.gapMm > 0) expect(plugOf(o).trimByPlane([0, 0, 1], shelfMm + all.gapMm).minGap(body, 2)).toBeGreaterThan(all.gapMm - 0.01);
    }
  });

  it('does not sink the shelf where too little of the foot would stay under it', () => {
    const { from, on, stand } = off[0]!, cut = cutStanding(engine, from, on, { ...SIZES, seat: { ...D.clawSeat, floorMm: 0.7 } }, D.inlayPlug, stand), [claw, body] = cut.parts.map((p) => solidOf(p.mesh)) as [Manifold, Manifold];
    // All of the claw lies on it.
    expect(claw.slice(stand.at + 0.02).subtract(body.slice(stand.at - 0.02)).area()).toBeLessThan(0.01);
    expect(inTheWay(claw, body, stand.way)).toBeLessThan(1e-3);
  });

  it.each([0.3, 0.4])('draws a wide plug in with a gap of %s mm, so that a wall of the foot stays between its hole and the skin', (gapMm) => {
    const { from, on, stand } = off[0]!, skin = (m: Foot): number => m.source.reduce((sum, s, t) => (s >= 0 && !on[s] ? sum + triangleArea(m.positions, m.indices, t) : sum), 0);
    // Nine tenths as wide as the claw: this and the gap can both be chosen in the app. Its room came out through the skin beside the claw.
    const cut = cutStanding(engine, from, on, { ...SIZES, gapMm }, { ...D.inlayPlug, shares: [0.9] }, stand), [claw, body] = cut.parts.map((p) => p.mesh as Foot) as [Foot, Foot];
    expect(cut.plugMm).toBe(D.inlayPlug.deepsMm[0]);
    // The foot keeps all of its skin but the hair that any cut takes along at the edge.
    expect(skin(claw) + skin(body)).toBeGreaterThan(skin(from) - 0.1);
    const model = solidOf(from), { min, max } = model.boundingBox(), size = max.map((v, k) => v - min[k]! + 4) as Vec3, air = engine.Manifold.cube(size).translate(min.map((v) => v - 2) as Vec3).subtract(model);
    const wall = plugOf({ cut, claw, stand, from, on }).trimByPlane([0, 0, 1], stand.at + gapMm).minGap(air, 5) - gapMm;
    expect(wall).toBeGreaterThan(D.clawSeat.wallMm - 0.03);
    expect(inTheWay(solidOf(claw), solidOf(body), stand.way)).toBeLessThan(1e-3);
  });

  it('a claw too small for a plug gets straight walls, and still lies on most of its underside', () => {
    const { mesh, white } = clawedFoot(engine), small = cutAll({ ...mesh, positions: mesh.positions.map((v) => 0.65 * v) }, white, SIZES, D.oneBody, 1).off[0]!;
    expect(small.cut.plugMm).toBeUndefined();
    expect(level(small.claw, small.stand.at)).toBeGreaterThan(0.8);
    expect(standing(small.claw, PLA).verdict).toBe('stands');
    for (const p of small.cut.parts) expect(checkMesh(engine, p.mesh).ready).toBe(true);
  });
});
