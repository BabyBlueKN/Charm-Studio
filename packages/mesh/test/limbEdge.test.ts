import { beforeAll, describe, expect, it } from 'vitest';
import type { Manifold } from 'manifold-3d';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutObject, limbAtColour, loadEngine, planCuts, triangleArea, type Engine, type Plane, type Vec3 } from '../src';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const partOf = (m: Manifold) => { const g = m.getMesh(), c = connect({ positions: Float32Array.from(g.vertProperties), indices: Uint32Array.from(g.triVerts) }); return { ...c, source: Int32Array.from({ length: c.indices.length / 3 }, (_, t) => t) }; };
type Part = ReturnType<typeof partOf>;
const mid = (m: Part, t: number): Vec3 => [0, 1, 2].map((k) => (m.positions[3 * m.indices[3 * t]! + k]! + m.positions[3 * m.indices[3 * t + 1]! + k]! + m.positions[3 * m.indices[3 * t + 2]! + k]!) / 3) as Vec3;
const sizes = { ...splitterDefaults.limbEdge, outlineMm: splitterDefaults.partPlan.outlineMm };
const SKIN = 0, SHELL = 1, ARM = 6, OPENING = 11;
const JOINT: Plane = { normal: [1, 0, 0], point: [30, 15, 30] };

/**
 * A body of 30 x 30 x 60 with an arm (a rod of 6 mm radius, 40 long) out of its side at x = 30. The body is a shell of another colour,
 * but for an opening of 11 mm radius around the arm, of the arm's colour: the stub. `channel`: the arm's colour also goes on from the
 * opening in a strip 6 mm wide, up the side and over the top, as the skin of a shoulder goes on to a neck.
 */
function figure(look: 'opening' | 'channel' | 'plain'): { part: Part; paint: Uint8Array; limb: { triangles: Uint8Array; plane: Plane; neckMm2: number } } {
  const solid = engine.Manifold.union(engine.Manifold.cube([30, 30, 60]), engine.Manifold.cylinder(40, ARM, ARM, 64).rotate([0, 90, 0]).translate([30, 15, 30])).refineToLength(1.2);
  const part = partOf(solid), n = part.indices.length / 3;
  const paint = Uint8Array.from({ length: n }, (_, t) => {
    const c = mid(part, t);
    if (look === 'plain' || c[0] > 30 + 1e-3) return SKIN;
    if (Math.abs(c[0] - 30) < 1e-3 && Math.hypot(c[1] - 15, c[2] - 30) < OPENING) return SKIN;
    if (look === 'channel' && Math.abs(c[1] - 15) < 3 && c[2] > 30 && c[0] > 15) return SKIN;
    return SHELL;
  });
  return { part, paint, limb: { triangles: Uint8Array.from({ length: n }, (_, t) => Number(mid(part, t)[0] > 30 + 1e-3)), plane: JOINT, neckMm2: Math.PI * ARM * ARM } };
}
const areaOf = (part: Part, yes: (t: number) => boolean): number => { let a = 0; for (let t = 0; t < part.indices.length / 3; t++) if (yes(t)) a += triangleArea(part.positions, part.indices, t); return a; };

describe('a limb that comes out of another colour', () => {
  it('is taken with its stub, out to the edge of the opening it comes out of', () => {
    const { part, paint, limb } = figure('opening'), found = limbAtColour(part, paint, limb, sizes);
    expect(found).not.toBeNull();
    const { triangles, colourMm, openMm, stubMm2 } = found!, ring = Math.PI * (OPENING ** 2 - ARM ** 2);
    // All of the limb, and the ring of its colour around it on the body; next to nothing of the shell.
    limb.triangles.forEach((v, t) => { if (v) expect(triangles[t]).toBe(1); });
    expect(stubMm2).toBeGreaterThan(0.9 * ring);
    expect(stubMm2).toBeLessThan(1.1 * ring);
    expect(areaOf(part, (t) => !!triangles[t] && !limb.triangles[t] && paint[t] === SKIN)).toBeGreaterThan(0.85 * ring);
    expect(areaOf(part, (t) => !!triangles[t] && paint[t] === SHELL)).toBeLessThan(0.08 * ring);
    // The whole edge lies where the colours meet: about once around the opening (the line of triangles is longer than the circle).
    expect(openMm).toBe(0);
    expect(colourMm).toBeGreaterThan(2 * Math.PI * OPENING);
    expect(colourMm).toBeLessThan(2.2 * 2 * Math.PI * OPENING);
  });

  it('is closed off across its own colour near the opening, where that colour goes on over the body', () => {
    const { part, paint, limb } = figure('channel'), found = limbAtColour(part, paint, limb, sizes);
    expect(found).not.toBeNull();
    const { triangles, openMm, colourMm } = found!;
    // Across the strip, 6 mm wide, and not around the arm (38 mm) or along the strip.
    expect(openMm).toBeGreaterThan(4);
    expect(openMm).toBeLessThan(10);
    expect(colourMm).toBeGreaterThan(5 * openMm);
    // The strip is left on the body: nothing of it beyond a few mm above the opening comes off, and nothing of the top.
    let highest = -Infinity;
    triangles.forEach((v, t) => { if (v && !limb.triangles[t]) highest = Math.max(highest, mid(part, t)[2]); });
    expect(highest).toBeLessThan(30 + OPENING + 6);
  });

  it('stays a flat cut when the body has the colour of the limb, or no reach finds the edge', () => {
    const plain = figure('plain');
    expect(limbAtColour(plain.part, plain.paint, plain.limb, sizes)).toBeNull();
    // The opening lies out of reach: what could be closed off is a line through the limb's own colour, no better than the joint.
    const { part, paint, limb } = figure('opening');
    expect(limbAtColour(part, paint, limb, { ...sizes, reach: 1.3 })).toBeNull();
  });

  it('stays a flat cut when the joint lies at a change of colour already', () => {
    const { part, limb } = figure('plain'), paint = Uint8Array.from(limb.triangles, (v) => (v ? SKIN : SHELL));
    expect(limbAtColour(part, paint, limb, sizes)).toBeNull();
  });

  it('can be cut off along that edge: the arm with its stub, and the body with a seat for it', () => {
    const { part, paint, limb } = figure('opening'), found = limbAtColour(part, paint, limb, sizes)!;
    const { parts } = cutObject(engine, part, found.triangles), arm = parts.filter((p) => p.chosen);
    expect(parts).toHaveLength(2);
    expect(arm).toHaveLength(1);
    // The rod and a little of the body behind the stub.
    const rod = Math.PI * ARM * ARM * 40;
    expect(arm[0]!.volumeMm3).toBeGreaterThan(0.98 * rod);
    expect(arm[0]!.volumeMm3).toBeLessThan(1.3 * rod);
    expect(parts[0]!.volumeMm3 + parts[1]!.volumeMm3).toBeCloseTo(30 * 30 * 60 + rod, -2);
  });

  it('is planned with a seam that shows less than the flat cut in the open', () => {
    const { part, paint, limb } = figure('opening'), found = limbAtColour(part, paint, limb, sizes)!;
    const plan = { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit, ...splitterDefaults.partPlan, leastSavedMm3: 0, leastSavedShare: 0 }, plate = { widthMm: 256, depthMm: 256, heightMm: 256 };
    const flat = planCuts(engine, part, plate, plan, paint, [{ kind: 'limb', name: 'Arm', triangles: limb.triangles, plane: JOINT }]).ideas.find((i) => i.kind === 'limb')!;
    const edge = planCuts(engine, part, plate, plan, paint, [{ kind: 'limb', name: 'Arm', triangles: found.triangles, plane: JOINT, atEdge: true }]).ideas.find((i) => i.kind === 'limb')!;
    expect(flat.atEdge).toBeUndefined();
    expect(edge.atEdge).toBe(true);
    expect(edge.triangles).toBe(found.triangles);
    // The longer seam along the colours counts less than the shorter one through the arm.
    expect(edge.gainMm3).toBeGreaterThan(flat.gainMm3);
  });
});
