import { expect } from 'vitest';
import type { Local } from '../src/cut';
import { checkMesh, loadEngine, type PegJoint, type Post } from '../src/index';

const engine = await loadEngine();

/** From peg layout 5 on the peg of two parts is part of one of them: exactly one, no loose one, and both parts are still whole. `apartMm`: the room across which it goes. */
export function onePost({ parts, joints }: { parts: Local[]; joints: PegJoint[] }, apartMm?: number): Post {
  expect(joints).toHaveLength(1);
  const [{ why, pegs, posts }] = joints as [PegJoint];
  expect(why).toBeNull();
  expect(pegs).toHaveLength(0);
  expect(posts).toHaveLength(1);
  if (apartMm !== undefined) expect(posts![0]!.apartMm).toBeCloseTo(apartMm, 3);
  for (const part of parts) expect(checkMesh(engine, part)).toMatchObject({ ready: true, shells: 1 });
  return posts![0]!;
}
