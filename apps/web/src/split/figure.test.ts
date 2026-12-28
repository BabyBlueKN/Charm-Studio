// Lead review of CX-37, finding 4: names and limbs went by a figure that faces -y. Here a figure that faces each of four ways.
import { beforeAll, describe, expect, it } from 'vitest';
import { connect, loadEngine, type Engine, type PartCandidate, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import { frontFromEyes, limbName, nameAreas, hairFirst } from './figure';

let engine: Engine;
beforeAll(async () => { engine = await loadEngine(); });

const HEAD: Vec3 = [0, 0, 55], R = 15;
/** A body and a head on it, with eyes and a mouth picked on the head toward `front`: the eyes to its left and right. */
function face(front: Vec3) {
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
  return { mesh, areas: [area(pick(at(-0.45, 0.25), 3)), area(pick(at(0, -0.45), 3.5)), area(pick(at(0.45, 0.25), 3)), area(pick([0, 0, 20], 21))] };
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
    expect(areas.map((a) => a.name)).toEqual(['Right eye', 'Mouth', 'Left eye', 'Area 2']);
    // A hand out to the figure's left is its left arm, whichever way it faces.
    const leftHand: Vec3 = [-front[1] * 30, front[0] * 30, 40];
    expect(limbName('arm', leftHand, frame)).toBe('Left arm');
    expect(limbName('leg', [-leftHand[0], -leftHand[1], 5], frame)).toBe('Right leg');
  });

  it('finds no front without a pair of eyes', () => {
    const { mesh, areas } = face([0, -1, 0]);
    expect(frontFromEyes(mesh, [areas[1]!], 1e5)).toBeUndefined();
  });
});

it('takes the hair off before the face, and leaves the rest of the order as it was', () => {
  const order = (...names: string[]): string[] => hairFirst(names.map((name) => ({ name }))).map((i) => i.name);
  expect(order('Left eye', 'Bodice', 'Face and arms', 'Hair', 'Skirt')).toEqual(['Left eye', 'Bodice', 'Hair', 'Face and arms', 'Skirt']);
  expect(order('Face', 'Neck', 'Hair')).toEqual(['Hair', 'Face', 'Neck']);
  expect(order('Hair', 'Arms', 'Face')).toEqual(['Hair', 'Arms', 'Face']);
  expect(order('Hair', 'Skirt')).toEqual(['Hair', 'Skirt']);
  expect(order('Face', 'Arms')).toEqual(['Face', 'Arms']);
});
