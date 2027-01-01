import { expect, it } from 'vitest';
import { noteOpened, notTheOriginal } from './savedName';

it('a file for printing is not called as a file that was opened', () => {
  expect(notTheOriginal('Lamp.3mf')).toBe('Lamp.3mf');
  for (const name of ['lamp.3MF', 'Lamp 1.5.3mf', 'Box.stl']) noteOpened(name);
  expect(['Lamp.3mf', 'Lamp 1.5.3mf', 'Box.3mf'].map(notTheOriginal)).toEqual(['Lamp, to print.3mf', 'Lamp 1.5, to print.3mf', 'Box.3mf']);
});
