import { expect } from 'vitest';
import type { Local } from '../src/cut';
import { checkMesh, loadEngine, type Peg, type PegJoint, type Post } from '../src/index';

const engine = await loadEngine();

/** Peg layouts 5 to 10, for splits kept before: ask for them with `{ layout: 10 }`. The peg of two parts is part of one of them: exactly one, no loose one, and both parts are still whole. `apartMm`: the room across which it goes. */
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

/** From peg layout 11 on, where no part prints well with a peg (owner, 2026-12-27): exactly one loose peg, a hole for it in both parts, and both are still whole. `apartMm`: the room across which it goes. */
export function oneLoose({ parts, joints }: { parts: Local[]; joints: PegJoint[] }, apartMm?: number): Peg {
  expect(joints).toHaveLength(1);
  const [{ why, pegs, posts }] = joints as [PegJoint];
  expect(why).toBeNull();
  expect(posts).toBeUndefined();
  expect(pegs).toHaveLength(1);
  if (apartMm !== undefined) expect(pegs[0]!.apartMm ?? 0).toBeCloseTo(apartMm, 3);
  for (const part of parts) expect(checkMesh(engine, part)).toMatchObject({ ready: true, shells: 1 });
  return pegs[0]!;
}
