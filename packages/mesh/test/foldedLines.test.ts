/** A model on which a line folds the skin over wherever it is laid keeps its colour step (review of CX-80): no line, but clean colours. */
import { splitterDefaults } from '@charm-studio/defaults';
import { expect, it, vi } from 'vitest';
import type { Vec3 } from '../src/index';
import { sphere } from './shapes';

const found = vi.hoisted(() => ({ calls: 0 }));
// Each time in another place, so that leaving out the line there does not help.
vi.mock('../src/metBeside', async (original) => ({ ...(await original<typeof import('../src/metBeside')>()), metBeside: (): Vec3[] => [[100 + ++found.calls, 0, 0]] }));
const { colourLines, connect, likeOf } = await import('../src/index');

it('lays no line at all when each of them would make the surface pass through itself', () => {
  const ball = connect(sphere(20, 40)), n = ball.source.length, rgb = new Uint8Array(3 * n);
  const middle = (t: number): Vec3 => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, c) => s + ball.positions[3 * ball.indices[3 * t + c]! + k]!, 0) / 3) as Vec3;
  // Two colours, with teeth between them, and a speck.
  for (let t = 0; t < n; t++) { const [x, y, z] = middle(t); rgb.set(z > 0.8 * Math.sin(12 * Math.atan2(y, x)) || t === 3 ? [220, 110, 40] : [30, 60, 160], 3 * t); }
  const made = colourLines(ball, rgb, null, splitterDefaults.filaments.most, splitterDefaults.colourLines)!;
  expect(found.calls).toBeGreaterThan(3);
  expect(made).toMatchObject({ lines: 0, unlaid: true });
  expect(made.specks).toBeGreaterThan(0);
  expect(made.mesh.positions).toEqual(ball.positions);
  const s = made.mesh.source[3]!;
  expect([...rgb.subarray(3 * Math.max(s, likeOf(s)), 3 * Math.max(s, likeOf(s)) + 3)]).toEqual([30, 60, 160]);
});
