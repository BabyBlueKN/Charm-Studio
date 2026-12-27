import { expect, test } from 'vitest';
import type { SceneNode } from '@charm-studio/document';
import { paintOf } from './joinPaint';

const model = (paint?: object) => ({ kind: 'mesh', color: '#ffffff', filamentId: 'w', ...(paint && { paint }) }) as unknown as SceneNode, box = (color: string, filamentId?: string) => ({ kind: 'box', color, filamentId }) as unknown as SceneNode;
const made = (pairs: [number, number][]) => ({ shape: Uint32Array.from(pairs, (p) => p[0]), triangle: Uint32Array.from(pairs, (p) => p[1]) });

test('every triangle keeps the colour of the one it lies on, and new walls take that of their shape', () => {
  const paint = { of: '01', colours: [{ hex: '#ff0000', filamentId: 'r' }, { hex: '#00ff00', filamentId: 'g' }] };
  expect(paintOf(made([[0, 1], [0, 0], [1, 4], [0, 1]]), [model(paint), box('#0000ff')], 'first')).toEqual({ paint: { of: '0120', colours: [paint.colours[1], paint.colours[0], { hex: '#0000ff', filamentId: 'first' }] } });
});
const all = (n: number, ink = (_: number): string => 'b'): SceneNode[] => [model(), ...Array.from({ length: n }, (_, i) => box(`#0000${(10 + 5 * i).toString(16).padStart(2, '0')}`, ink(i)))], each = (nodes: SceneNode[]) => made(nodes.map((_, i) => [i, 0]));
test('a model of one colour stays without paint; when only the colour of another part is left, it gets that and its filament', () => {
  expect(paintOf(made([[0, 0], [1, 0]]), [model(), box('#ffffff', 'w')], null)).toEqual({});
  expect(paintOf(made([[0, 0]]), [model(), box('#0000ff', 'b')], null)).toEqual({});
  expect(paintOf(made([[1, 0], [1, 1]]), [model(), box('#0000ff', 'b')], null)).toEqual({ colour: { hex: '#0000ff', filamentId: 'b' } });
  // The same colour on another spool is another filament.
  expect(paintOf(made([[1, 0]]), [model(), box('#ffffff', 'x')], null)).toEqual({ colour: { hex: '#ffffff', filamentId: 'x' } });
  expect(paintOf(made([[1, 0]]), [model({ of: '0', colours: [{ hex: '#ff0000', filamentId: 'r' }] }), box('#0000ff', 'b')], null)).toEqual({ paint: { of: '0', colours: [{ hex: '#0000ff', filamentId: 'b' }] } });
});
test('sixteen colours all stay; more are refused and never merged, nor are filaments', () => {
  const sixteen = all(15), r = paintOf(each(sixteen), sixteen, null);
  expect(r).toMatchObject({ paint: { of: '0123456789abcdef' } });
  expect('paint' in r && r.paint!.colours).toHaveLength(16);
  expect(paintOf(each(all(17)), all(17), null)).toEqual({ why: 'Joined, this would have 18 colours, and one part can have 16 at most. Give some of them the same colour and filament first.' });
  // Colours that nothing is left of do not count.
  expect(paintOf(made([[0, 0], [20, 0]]), all(20), null)).toMatchObject({ paint: { of: '01' } });
});
