import { expect, test } from 'vitest';
import type { SceneNode } from '@charm-studio/document';
import { paintOf } from './joinPaint';

const model = (paint?: object) => ({ kind: 'mesh', color: '#ffffff', filamentId: 'w', ...(paint && { paint }) }) as unknown as SceneNode, box = (color: string, filamentId?: string) => ({ kind: 'box', color, filamentId }) as unknown as SceneNode;
const made = (pairs: [number, number][]) => ({ shape: Uint32Array.from(pairs, (p) => p[0]), triangle: Uint32Array.from(pairs, (p) => p[1]) });

test('every triangle keeps the colour of the one it lies on, and new walls take that of their shape', () => {
  const paint = { of: '01', colours: [{ hex: '#ff0000', filamentId: 'r' }, { hex: '#00ff00', filamentId: 'g' }] };
  expect(paintOf(made([[0, 1], [0, 0], [1, 4], [0, 1]]), [model(paint), box('#0000ff')], 'first')).toEqual({ of: '0120', colours: [paint.colours[1], paint.colours[0], { hex: '#0000ff', filamentId: 'first' }] });
});
test('a model of one colour stays without paint, and no part gets more than sixteen', () => {
  expect(paintOf(made([[0, 0], [1, 0]]), [model(), box('#ffffff', 'w')], null)).toBeUndefined();
  const nodes = [model(), ...Array.from({ length: 20 }, (_, i) => box(`#0000${(10 + 5 * i).toString(16).padStart(2, '0')}`, 'b'))], r = paintOf(made(nodes.map((_, i) => [i, 0])), nodes, null)!;
  expect(r.colours).toHaveLength(16);
  expect(r.of).toBe('0123456789abcdeffffff');
});
