import { expect, it } from 'vitest';
import { staysBlock } from './pieceShapes';

it('says in one line which pieces stay blocks, and why', () => {
  const p = (piece: 'block' | 'pot' | 'stand', h: number) => ({ piece, size: [30, 20, h] });
  expect(staysBlock('block', [p('block', 5)])).toBeNull();
  expect(staysBlock('pot', [])).toBeNull();
  expect(staysBlock('pot', [p('pot', 40), p('pot', 20)])).toBeNull();
  expect(staysBlock('pot', [p('pot', 40), p('block', 5)])).toBe('1 of 2 stays a block: too low.');
  expect(staysBlock('stand', [p('stand', 40), p('block', 5), p('block', 45)])).toBe('2 of 3 stay blocks: too low, or without room.');
  expect(staysBlock('pot', [p('block', 5)])).toBe('The piece here is too low for a pot: still a block.');
  expect(staysBlock('pot', [p('block', 45), p('block', 45)])).toBe('All pieces here are without room for pots: still blocks.');
});
