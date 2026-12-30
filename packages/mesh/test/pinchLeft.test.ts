import { expect, it } from 'vitest';
import type { Local } from '../src/cut';
import { withoutStrays } from '../src/pinchLeft';
import { connect } from '../src';
import { sphere } from './shapes';

/** A ball, and beside it a shell of four triangles without any thickness, so wide. */
function ballAnd(wideMm: number): Local {
  const ball = connect(sphere(10, 24)), n = ball.positions.length / 3, at = [[12, 0, 0], [12 + wideMm, 0, 0], [12, wideMm, 0], [12 + wideMm, wideMm, 0]].flat();
  const mesh = { positions: Float32Array.from([...ball.positions, ...at]), indices: Uint32Array.from([...ball.indices, ...[0, 1, 2, 1, 3, 2, 0, 2, 1, 1, 2, 3].map((i) => n + i)]) };
  return { ...mesh, source: Int32Array.from({ length: mesh.indices.length / 3 }, (_, t) => t) } as Local;
}

it('leaves out a flake that a pinched place left beside a cut: no later part could come off with it', () => {
  const model = ballAnd(1e-3), less = withoutStrays(model), ball = model.source.length - 4;
  expect(less.source.length).toBe(ball);
  expect([...less.source].every((s) => s < ball)).toBe(true);
});
it('leaves one alone that has skin to be seen, and a body with none', () => {
  const large = ballAnd(3), only = connect(sphere(10, 24)) as Local;
  expect(withoutStrays(large)).toBe(large);
  expect(withoutStrays(only)).toBe(only);
});
