import { expect, it } from 'vitest';
import { leaveOut, leftOutOf, readLeftOut } from './printedAlready';

it('keeps which parts are printed already for each model, and the loose pegs only when asked for', () => {
  expect(leftOutOf('model a')).toEqual({ done: [], pegs: false });
  leaveOut('model a', { done: ['0.1'] }, 'model null');
  leaveOut('model a', { pegs: true }, 'model null');
  leaveOut('model a', { stand: true }, 'model null');
  expect([leftOutOf('model a'), leftOutOf('model b')]).toEqual([{ done: ['0.1'], pegs: true, stand: true }, { done: [], pegs: false }]);
  leaveOut('model a', { done: [], pegs: false, stand: false }, 'model null');
  expect(leftOutOf('model a')).toEqual({ done: [], pegs: false });
});
it('reads only what it wrote', () => {
  expect(readLeftOut('{"model a":{"done":["0.1"],"pegs":true,"x":1},"model b":{"done":[2],"pegs":true},"model c":5}')).toEqual({ 'model a': { done: ['0.1'], pegs: true } });
  expect([readLeftOut('nonsense'), readLeftOut(null), readLeftOut('[]')]).toEqual([{}, {}, {}]);
});
