// Lead review of CX-37, finding 4: names and limbs went by a figure that faces -y. Here a figure that faces each of four ways.
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, loadEngine, type Engine, type PartCandidate, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { frontFromEyes, limbName, nameAreas } from './figure';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const HEAD: Vec3 = [0, 0, 55], R = 15;
/** A body and a head on it, with eyes and a mouth picked on the head toward `front`: the eyes to its left and right. */
function face(front: Vec3, more: readonly { side: number; up: number; r: number }[] = []) {
  const solid = engine.Manifold.sphere(20, 64).translate([0, 0, 20]).add(engine.Manifold.sphere(R, 96).translate(HEAD)), q = solid.getMesh();
  solid.delete();
  const mesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }) as TriMesh & { source: Int32Array };
  const left: Vec3 = [-front[1], front[0], 0], at = (side: number, up: number): Vec3 => {
    const d = [0, 1, 2].map((k) => front[k]! + side * left[k]! + up * (k === 2 ? 1 : 0)), l = Math.hypot(...d);
    return d.map((v, k) => HEAD[k]! + (R * v) / l) as Vec3;
  };
  const pick = (c: Vec3, r: number): Uint8Array => Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => {
    const m = [0, 1, 2].map((k) => [0, 1, 2].reduce((s, j) => s + mesh.positions[3 * mesh.indices[3 * t + j]! + k]! / 3, 0));
    return Number(Math.hypot(m[0]! - c[0], m[1]! - c[1], m[2]! - c[2]) < r);
  });
  const area = (triangles: Uint8Array): PartCandidate => ({ kind: 'colour', triangles } as unknown as PartCandidate);
  // Listed right eye, mouth, left eye: the names must come from where they are, not from the order.
  // And the body, a large area of its own colour, as the figures have.
  return { mesh, areas: [area(pick(at(-0.45, 0.25), 3)), area(pick(at(0, -0.45), 3.5)), area(pick(at(0.45, 0.25), 3)), area(pick([0, 0, 20], 21)), ...more.map((q) => area(pick(at(q.side, q.up), q.r)))] };
}

describe('a figure that faces any way', () => {
  it.each([[[0, -1, 0]], [[1, 0, 0]], [[0, 1, 0]], [[-0.6, -0.8, 0]]] as [Vec3][])('finds the front from the eyes and names eyes, mouth and sides as the figure sees them (facing %j)', (front) => {
    const { mesh, areas } = face(front);
    let total = 0;
    for (let t = 0; t < mesh.indices.length / 3; t++) {
      const p = mesh.positions, x = mesh.indices, a = [0, 1, 2].map((k) => p[3 * x[3 * t]! + k]!), b = [0, 1, 2].map((k) => p[3 * x[3 * t + 1]! + k]! - a[k]!), c = [0, 1, 2].map((k) => p[3 * x[3 * t + 2]! + k]! - a[k]!);
      total += Math.hypot(b[1]! * c[2]! - b[2]! * c[1]!, b[2]! * c[0]! - b[0]! * c[2]!, b[0]! * c[1]! - b[1]! * c[0]!) / 2;
    }
    const found = frontFromEyes(mesh, areas.slice(0, 3), total)!;
    expect(found).toBeDefined();
    expect(found[0] * front[0] + found[1] * front[1]).toBeGreaterThan(Math.cos((10 * Math.PI) / 180));
    const frame = { front: found, centre: [0, 0, 20] as Vec3 };
    nameAreas(mesh, areas, frame);
    expect(areas.map((a) => a.name)).toEqual(['Right eye', 'Mouth', 'Left eye', 'Part 2']);
    // A hand out to the figure's left is its left arm, whichever way it faces.
    const leftHand: Vec3 = [-front[1] * 30, front[0] * 30, 40];
    expect(limbName('arm', leftHand, frame)).toBe('Left arm');
    expect(limbName('leg', [-leftHand[0], -leftHand[1], 5], frame)).toBe('Right leg');
  });

  it('takes one pair for the eyes: not the brows over them, nor the cheeks under them', () => {
    const { mesh, areas } = face([0, -1, 0], [...[-0.45, 0.45].map((side) => ({ side, up: 0.62, r: 1.4 })), ...[-0.62, 0.62].map((side) => ({ side, up: -0.25, r: 3.2 }))]);
    nameAreas(mesh, areas, { front: [0, -1, 0], centre: [0, 0, 20] });
    expect(areas.map((a) => a.name).filter((n) => n.endsWith(' eye'))).toEqual(['Right eye', 'Left eye']);
    expect([areas[0]!.name, areas[2]!.name]).toEqual(['Right eye', 'Left eye']);
    expect(areas.slice(4).every((a) => /^Part \d+, (left|right)$/.test(a.name))).toBe(true);
  });

  it('finds the eyes beside cheeks as large as they are, in every order of the list', () => {
    const { mesh, areas } = face([0, -1, 0], [{ side: -0.62, up: -0.12, r: 3 }, { side: 0.62, up: -0.12, r: 3 }]);
    const its = [['Right eye', areas[0]!], ['Left eye', areas[2]!], ['Mouth', areas[1]!], ['right cheek', areas[4]!], ['left cheek', areas[5]!]] as const;
    const orders = (l: readonly number[]): number[][] => (l.length < 2 ? [[...l]] : l.flatMap((v, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map((r) => [v, ...r])));
    for (const order of orders([0, 1, 2, 3, 4])) {
      const list = order.map((i): PartCandidate => ({ kind: 'colour', name: '', triangles: its[i]![1].triangles }));
      nameAreas(mesh, list, { front: [0, -1, 0], centre: [0, 0, 20] });
      const of = (what: number): PartCandidate => list[order.indexOf(what)]!;
      expect([of(0).name, of(1).name, of(2).name], order.join()).toEqual(['Right eye', 'Left eye', 'Mouth']);
      expect([of(3).name, of(4).name].map((n) => /^Part 2, (left|right)$/.exec(n)?.[1]), order.join()).toEqual(['right', 'left']);
      expect(of(0).pair).toBe(of(1).pair);
      expect(of(3).pair).toBe(of(4).pair);
    }
  }, 60_000);

  it('does not take two hands held out in the upper half for eyes, and says so by a number', () => {
    const solid = engine.Manifold.sphere(20, 64).add(engine.Manifold.cylinder(80, 4, 4, 48, true).rotate([0, 90, 0]).translate([0, -5, 12])), q = solid.getMesh();
    solid.delete();
    const mesh = connect({ positions: Float32Array.from(q.vertProperties), indices: q.triVerts }), x = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]!]! / 3, 0), y = (t: number): number => [0, 1, 2].reduce((s, k) => s + mesh.positions[3 * mesh.indices[3 * t + k]! + 1]! / 3, 0);
    const hand = (side: number): PartCandidate => ({ kind: 'colour', name: '', triangles: Uint8Array.from({ length: mesh.indices.length / 3 }, (_, t) => Number(side * x(t) > 20 && y(t) < -5)) }), hands = [hand(-1), hand(1)];
    nameAreas(mesh, hands, { front: [0, -1, 0], centre: [0, 0, 0] });
    expect(hands.map((a) => a.name)).toEqual(['Part 1, right', 'Part 1, left']);
  });

  it('finds no front without a pair of eyes', () => {
    const { mesh, areas } = face([0, -1, 0]);
    expect(frontFromEyes(mesh, [areas[1]!], 1e5)).toBeUndefined();
  });
});
