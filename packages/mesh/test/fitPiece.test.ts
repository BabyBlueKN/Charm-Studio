/** The piece that shows which gap fits (W-70b): every hole has the gap written beside it, and is the hole a split would get. */
import type { Manifold } from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { modelingDefaults, splitterDefaults } from '@charm-studio/defaults';
import { checkMesh, connect, cutAtPlane, FIT_KINDS, fitPiece, lyingFitPiece, gapMark, loadEngine, pegParts, type Engine, type FitKind, type FitPiece, type TriMesh, type Vec3 } from '../src';
import type { Local } from '../src/cut';
import { withSections } from '../src/builtIn';
import { withSolids } from '../src/engine';
import { postHole, postSolid, type Post } from '../src/pegs';
import { boundsOf, roomsBetween } from './measure';

const { pegs: sizes, fitTest: F } = splitterDefaults, gaps = sizes.testGapsMm;
let engine: Engine, piece: FitPiece;
beforeAll(async () => { engine = await loadEngine(); piece = fitPiece(engine, gaps, sizes, F); });
const solidOf = (m: TriMesh): Manifold => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));
const moved = (m: TriMesh, by: Vec3): TriMesh => ({ positions: m.positions.map((v, i) => v + by[i % 3]!), indices: m.indices });
/** A plug put into one of the holes as deep as it goes: its foot against the underside of the block. */
const putIn = (kind: FitKind, at: Vec3): TriMesh => moved(piece.plugs[kind], [at[0] - F.foot.wideMm / 2, at[1] - F.foot.wideMm / 2, -F.foot.highMm]);
/** Where a point of a plug that is in its hole looks to: past the mouth, to the side or up. */
const where = (q: Vec3, n: Vec3): string | null => (q[2] < sizes.mouthMm + 0.05 ? null : Math.abs(n[2]) < 0.2 ? 'side' : n[2] > 0.95 ? 'end' : null);

describe('the fit test piece', () => {
  it('is whole, lies on the plate and has the sizes it is said to have', () => {
    for (const m of [piece.block, ...FIT_KINDS.map((k) => piece.plugs[k])]) {
      expect(checkMesh(engine, m).ready).toBe(true);
      expect(boundsOf(m).min[2]).toBeCloseTo(0, 6);
    }
    const { size } = boundsOf(piece.block);
    [60, 40, 11].forEach((v, k) => expect(size[k]).toBeCloseTo(v, 5));
    // The height of the row without the peg, and the top of the peg.
    expect(Array.from(piece.block.positions).filter((v, i) => i % 3 === 2 && Math.abs(v - 6) < 1e-5).length).toBeGreaterThan(3);
    expect(boundsOf(piece.plugs.peg).size[2]).toBeCloseTo(16, 5);
    expect(piece.holes.map((h) => h.gapMm)).toEqual([...gaps, ...gaps, ...gaps]);
  });

  it('has the gap that is written beside it round every plug, and material round every hole', () => {
    const block = solidOf(piece.block);
    for (const { kind, gapMm, at } of piece.holes) {
      const plug = putIn(kind, at), rooms = roomsBetween(plug, piece.block, where, 0.25);
      // Square to the leaning wall of a taper a little less, as docs/design/SPLIT_SIZES.md has it.
      expect(rooms.side!.least, `${kind} ${gapMm}`).toBeGreaterThan(kind === 'taper' ? 0.87 * gapMm : gapMm - 0.002);
      expect(rooms.side!.most, `${kind} ${gapMm}`).toBeLessThan(gapMm + 0.02);
      expect(rooms.end!.usual, `${kind} ${gapMm}`).toBeGreaterThan(0.96 * Math.max(sizes.endGapMm, gapMm));
      const own = solidOf(plug), both = own.intersect(block);
      expect(both.volume()).toBeLessThan(0.001);
      for (const s of [own, both]) s.delete();
    }
    block.delete();
  });

  it('has at least the wall of a split over and between its holes', () => {
    const block = solidOf(piece.block), rows: [number, number, number][] = [[F.numbersMm, F.numbersMm + F.rowMm.peg, F.pegHighMm], [F.numbersMm + F.rowMm.peg, 40, F.highMm]];
    for (const [from, to, high] of rows) {
      const roof = block.intersect(engine.Manifold.cube([F.longMm, to - from, sizes.wallMm]).translate([0, from, high - sizes.wallMm]));
      expect(roof.volume()).toBeCloseTo(F.longMm * (to - from) * sizes.wallMm, 3);
    }
    // At their mouths, where they are widest, every hole is still by itself: the outline has a hole for each, and none is cut open.
    const mouths = block.slice(0.01), dots = gaps.length;
    expect(mouths.toPolygons().filter((l) => l.length > 3).length).toBeGreaterThanOrEqual(1 + piece.holes.length + dots);
    expect(mouths.decompose().filter((c) => c.area() > 100).length).toBe(1);
    block.delete();
  });

  it('has the very holes that a split gets', () => {
    const block = solidOf(piece.block);
    for (const [kind, loose] of [['peg', false], ['peg', true], ['pin', false]] as const) for (const gapMm of [0.1, 0.3]) {
      const whole = engine.Manifold.cube([40, 40, 60], true).getMesh(), halves = cutAtPlane(engine, connect({ positions: Float32Array.from(whole.vertProperties), indices: Uint32Array.from(whole.triVerts) }), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((q) => q.mesh as Local);
      const { widthMm, lengthMm } = F[kind], r = pegParts(engine, halves, sizes, [], { down: () => [0, 0, -1], joints: () => ({ mode: kind === 'peg' ? 'on' : 'pin', loose, widthMm, depthMm: lengthMm, gapMm, ...(kind === 'pin' && { count: 1 as const }) }) });
      const split = r.joints[0]!, into = solidOf(r.parts[(split.posts ?? split.pins)?.[0]!.into ?? split.parts[1]]!), taken = 40 * 40 * 30 - into.volume();
      const { at } = piece.holes.find((h) => h.kind === kind && h.gapMm === gapMm)!, high = kind === 'peg' ? F.pegHighMm : F.highMm, cell = engine.Manifold.cube([9.9, 9.9, high]).translate([at[0] - 4.95, at[1] - 4.95, 0]);
      expect(cell.subtract(block).volume(), `${kind} ${loose ? 'loose' : 'built in'} ${gapMm}`).toBeCloseTo(taken, 1);
    }
    block.delete();
  });

  it('writes the gaps so that they are read from the side the holes are open to', () => {
    expect(gaps.map(gapMark)).toEqual(['.05', '.10', '.15', '.20', '.25', '.30']);
    const cut = solidOf(piece.block).slice(0.3), open = (x: number, y: number): boolean => cut.intersect(engine.CrossSection.square([0.2, 0.2], true).translate([x, y])).isEmpty();
    // ".20", the fourth: its 2 has a line at the upper right and none at the lower right; seen from below, up is toward the front.
    const { wideMm, tallMm, lineMm, apartMm } = F.digit, all = lineMm + 2 * wideMm + 2 * apartMm, x = 35 - all / 2 + lineMm + apartMm + wideMm - lineMm / 2, y = F.numbersMm / 2;
    expect(open(x, y - tallMm / 4)).toBe(true);
    expect(open(x, y + tallMm / 4)).toBe(false);
    expect(open(35 - all / 2 + lineMm / 2, y + tallMm / 2 - lineMm / 2)).toBe(true);
  });
});

describe('lying fit piece', () => {
  it('matches a real square peg and hole at the mouth, shaft and bevel', () => {
    const { block, peg } = lyingFitPiece(engine, gaps, sizes, F);
    const post: Post = { ...F.peg, on: 0, into: 1, at: [0, 0, 0], way: [0, 0, 1], side: [1, 0, 0], apartMm: 0, pointed: true };
    const pitch = F.longMm / gaps.length, z = F.lying.wallMm + Math.max(...gaps) + F.peg.widthMm / 2;
    withSolids((own) => withSections((keep) => {
      const upright = (m: TriMesh, offset: Vec3) => own(own(own(solidOf(m)).translate(offset)).rotate([90, 0, 0]));
      const probe = upright(peg, [-F.foot.wideMm / 2, -F.lying.depthMm, -F.peg.widthMm / 2]);
      const real = own(postSolid(engine, post, sizes.post.rootMm, sizes.edge));
      const cell = keep(engine.CrossSection.square([pitch, 2 * z], true));
      gaps.forEach((gapMm, i) => {
        const rail = upright(block, [-(i + 0.5) * pitch, 0, -z]);
        const hole = own(postHole(engine, post, { ...sizes, gapMm, endGapMm: Math.max(sizes.endGapMm, gapMm) }));
        for (const at of [sizes.mouthMm / 2, F.peg.lengthMm / 2, F.peg.lengthMm - sizes.mouthMm / 2]) {
          const cut = (s: Manifold) => keep(s.slice(at));
          const same = (a: typeof cell, b: typeof cell) => {
            expect(keep(a.subtract(b)).area() + keep(b.subtract(a)).area()).toBeCloseTo(0, 4);
          };
          same(cut(probe), cut(real));
          same(keep(cell.subtract(cut(rail))), cut(hole));
        }
      });
    }));
  });
  it('has closed parts seated on one A1 plate, short bridges and printable walls and marks', () => {
    const p = lyingFitPiece(engine, gaps, sizes, F), { wallMm, depthMm } = F.lying;
    let across = 0;
    for (const m of Object.values(p)) {
      expect(checkMesh(engine, m).ready).toBe(true);
      const { min, size } = boundsOf(m);
      expect(min[2]).toBeCloseTo(0);
      across += size[0] + depthMm;
      expect(size[1]).toBeLessThan(modelingDefaults.buildPlate.depth);
    }
    expect(across).toBeLessThan(modelingDefaults.buildPlate.width);
    const pitch = F.longMm / gaps.length, bridge = F.peg.widthMm + 2 * Math.max(...gaps);
    expect(bridge).toBeLessThan(7);
    expect(Math.min((pitch - bridge) / 2, wallMm, (depthMm - F.digit.tallMm) / 2)).toBeGreaterThanOrEqual(1.2);
    expect(Math.min(F.digit.lineMm, F.digit.apartMm, F.digit.wideMm - 2 * F.digit.lineMm,
      (F.digit.tallMm - 3 * F.digit.lineMm) / 2)).toBeGreaterThanOrEqual(0.4);
    for (const rail of [p.block, p.filament]) {
      const solid = solidOf(rail), top = solid.slice(boundsOf(rail).size[2] - F.digit.deepMm / 2);
      expect(top.numContour()).toBeGreaterThan(1 + (rail === p.block ? gaps.length : F.lying.boresMm.length));
      top.delete();
      solid.delete();
    }
  });

  it('measures each inserted probe all around, including its flat underside, and each filament bore', () => {
    for (const steps of [gaps, [0.08, 0.22]]) {
      const p = lyingFitPiece(engine, steps, sizes, F), { wallMm, boresMm, filamentMm, depthMm, segments } = F.lying;
      const pitch = F.longMm / steps.length, max = Math.max(...steps);
      const check = (probe: TriMesh, rail: TriMesh, gap: number, start = 0.1) => {
        const room = roomsBetween(probe, rail, (q, n) => q[1] > start && Math.abs(n[1]) < 0.01 ? 'side' : null).side!;
        expect(room.least).toBeCloseTo(gap, 2);
        expect(room.most).toBeCloseTo(gap, 2);
      };
      steps.forEach((gap, i) => {
        const x = (i + 0.5) * pitch - F.foot.wideMm / 2;
        check(moved(p.peg, [x, -depthMm, wallMm + max]), p.block, gap, sizes.mouthMm + sizes.endGapMm);
        check(moved(p.pin, [x, -depthMm, 2 * wallMm + 3 * max + F.peg.widthMm]), p.block, gap);
      });
      const cylinder = engine.Manifold.cylinder(depthMm, filamentMm / 2, filamentMm / 2, segments);
      const rod = cylinder.rotate([-90, 0, 0]), mesh = rod.getMesh();
      boresMm.forEach((d, i) => check(moved({ positions: mesh.vertProperties, indices: mesh.triVerts },
        [(i + 0.5) * pitch, 0, wallMm + Math.max(...boresMm) / 2]), p.filament, (d - filamentMm) / 2));
      rod.delete();
      cylinder.delete();
    }
  });
});
