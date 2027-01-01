import { createHash } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { splitterDefaults } from '@charm-studio/defaults';
import { connect, cutAtPlane, loadEngine, pegParts, suggestCut, type Engine, type PegOverride } from '../src';
import type { Local } from '../src/cut';
import type { Manifold } from 'manifold-3d';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });
const sizes = splitterDefaults.pegs;
function local(s: Manifold): Local {
  const m = s.getMesh(), mesh = connect({ positions: Float32Array.from(m.vertProperties), indices: m.triVerts });
  return { ...mesh, source: new Int32Array(mesh.indices.length / 3).fill(-1) };
}
const split = (s: Manifold) => cutAtPlane(engine, local(s), { normal: [0, 0, 1], point: [0, 0, 0] }).parts.map((p) => p.mesh as Local);
const solid = (m: Local) => new engine.Manifold(new engine.Mesh({ numProp: 3, vertProperties: m.positions, triVerts: m.indices }));

describe.each([16, 17])('layout %i', (layout) => {
  it.each(['filament', 'dowel', 'on'] as const)('keeps both holes full size after changing direction for %s', (mode) => {
    const parts = split(engine.Manifold.cube([30, 30, 40], true));
    const made = pegParts(engine, parts, sizes, [], {
      layout,
      places: [{ at: [0, 0, 0], way: [0.8, 0, -0.6], side: [0.6, 0, 0.8], widthMm: 4, deepMm: 5, riseMm: 0 }],
      apart: () => [0, 0, -1],
      joints: (): PegOverride => ({ mode, loose: true, widthMm: mode === 'on' ? 4 : 2, count: 1 }),
    });
    expect(made.joints[0]!.pegs.length).toBeGreaterThan(0);
    for (const [i, part] of made.parts.entries()) {
      const holes = solid(parts[i]!).subtract(solid(part)).decompose();
      expect(holes).toHaveLength(made.joints[0]!.pegs.length);
      for (const hole of holes) {
        const box = hole.slice(i ? -1 : 1).bounds();
        expect(box.max[0] - box.min[0]).toBeCloseTo(mode === 'on' ? 4.3 : 2, 3);
      }
    }
  });

  it('keeps a slight skew only when the original hole still fits', () => {
    const parts = split(engine.Manifold.cube([30, 30, 40], true));
    const made = pegParts(engine, parts, sizes, [], {
      layout,
      places: [{ at: [0, 0, 0], way: [0.01, 0, -Math.sqrt(0.9999)], side: [Math.sqrt(0.9999), 0, 0.01], widthMm: 4, deepMm: 5, riseMm: 0 }],
      apart: () => [0, 0, -1],
      joints: () => ({ mode: 'on', loose: true, widthMm: 4, count: 1 }),
    });
    expect(made.joints[0]!.pegs[0]!.side[2]).toBeCloseTo(layout === 16 ? 0.01 : 0, 6);
  });

  it('leaves a wall between a large taper and a blind hole', () => {
    const M = engine.Manifold, block = M.cube([80, 80, 40], true).subtract(M.cylinder(11, 1, 1, 48).translate([0, 0, 10]));
    const parts = split(block), made = pegParts(engine, parts, sizes, [], {
      layout,
      joints: () => ({ mode: 'taper', on: 0, taper: { heightMm: 10, coverShare: 0.75 } }),
    });
    const probe = M.cylinder(20, 0.9, 0.9, 48);
    expect(solid(parts[1]!).intersect(probe).volume()).toBeCloseTo(25.4, 1);
    expect(solid(made.parts[1]!).intersect(probe).volume()).toBeGreaterThan(2);
    expect(made.joints[0]!.taper?.shape.heightMm ?? 0).toBeLessThan(10);
  });

  it('keeps a thin but closed wall only on replay', () => {
    const M = engine.Manifold, block = M.cube([80, 80, 40], true).subtract(M.cylinder(10, 1, 1, 48).translate([0, 0, 10.6]));
    const made = pegParts(engine, split(block), sizes, [], {
      layout, joints: () => ({ mode: 'taper', on: 0, taper: { heightMm: 10, coverShare: 0.75 } }),
    });
    const height = made.joints[0]!.taper!.shape.heightMm;
    if (layout === 16) expect(height).toBe(10);
    else expect(height).toBeLessThan(10);
  });
});

it('keeps the promised wall at both loose peg openings', () => {
  const parts = split(engine.Manifold.cube([8, 24, 40], true));
  const made = pegParts(engine, parts, sizes, [], {
    joints: () => ({ mode: 'on', loose: true, widthMm: 5, depthMm: 5, count: 1 }),
  });
  expect(made.joints[0]!.pegs).toHaveLength(1);
  for (const [i, part] of made.parts.entries()) {
    const box = solid(parts[i]!).subtract(solid(part)).boundingBox();
    expect(4 - Math.max(-box.min[0], box.max[0])).toBeGreaterThanOrEqual(sizes.loose.wallMm - 1e-5);
  }
  expect(made.joints[0]!.smaller?.widthMm).toBe(5);
});

it('checks a small turn both ways against the entire base', () => {
  const M = engine.Manifold, top = M.cube([30, 20, 10], true).translate([0, 0, 5]);
  const base = M.cube([40, 30, 10], true).translate([0, 0, -5]);
  const raised = base.add(M.cube([40, 5, 6], true).translate([0, 12.5, 2]));
  const atJoint = (s: Manifold) => {
    const m = local(s);
    m.source = m.source.map((_, i) => m.indices.slice(3 * i, 3 * i + 3).every((v) => m.positions[3 * v + 2] === 0) ? -1 : i);
    return m;
  };
  const pin = (s: Manifold) => pegParts(engine, [atJoint(s), atJoint(top)], sizes, [], {
    joints: () => ({ mode: 'dowel', pivot: true, count: 1 }),
  }).joints[0]!;
  expect(pin(base).turns).toBe(true);
  for (const angle of [-0.1, 0.1]) expect(raised.intersect(top.rotate([0, 0, angle])).volume()).toBeGreaterThan(0.9);
  const blocked = pin(raised);
  expect(blocked.pegs[0]?.pivot).toBe(true);
  expect(blocked.turns).toBeFalsy();
  expect(blocked.blockedBy).toBe(0);
});

it('replays sound joints and an automatic split point for point', () => {
  const M = engine.Manifold, plate = { widthMm: 60, depthMm: 60, heightMm: 60 };
  // A tall robot with a head and two arms.
  const body = M.cube([30, 30, 240], true).add(M.cube([44, 40, 42], true).translate([0, 0, 138]))
    .add(M.cube([56, 20, 90], true).translate([0, 0, 50]));
  const robot = local(body);
  robot.source = robot.source.map((_, i) => i);
  const divide = (part: Local): Local[] => {
    const { fits, idea } = suggestCut(engine, part, plate, { ...splitterDefaults.wayUp, ...splitterDefaults.autoSplit });
    if (fits) return [part];
    return cutAtPlane(engine, part, idea!.plane).parts.flatMap(({ mesh }) => {
      const child = mesh as Local;
      return divide({ ...child, source: child.source.map((i) => i < 0 ? -1 : part.source[i]!) });
    });
  };
  const parts = divide(robot), pair = split(M.cube([40, 40, 40], true));
  expect(parts).toHaveLength(6);
  // Joint records and raw mesh buffers captured at f62448bfa.
  const hash = createHash('sha256');
  for (const mode of [undefined, 'on', 'dowel', 'filament', 'taper'] as const) {
    const given = mode ? pair : parts;
    const options = mode ? { layout: 16, joints: () => ({ mode }) } : {};
    const made = pegParts(engine, given, sizes, [], options);
    if (!mode) expect(made.joints.flatMap((j) => j.pegs)).toHaveLength(5);
    hash.update(JSON.stringify(made.joints));
    for (const part of made.parts) hash.update(part.positions).update(part.indices);
  }
  expect(hash.digest('hex')).toBe('0c871bbc33e8cdc9b109044a71586cd918a99721f38570341889e3d40d9b405a');
});
