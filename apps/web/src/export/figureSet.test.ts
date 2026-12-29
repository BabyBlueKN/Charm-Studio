import { expect, it } from 'vitest';
import type { FigureInput } from '@charm-studio/bambu3mf';
import { withFigures } from './figureSet';

const slot = (colourName: string, hex: string) => ({ name: 'PLA Basic', colourName, hex }) as FigureInput['filaments'][number];
const part = (name: string, filament: number) => ({ name, filament }) as FigureInput['parts'][number];
const red = slot('Red', '#FF0000'), white = slot('White', '#FFFFFF'), blue = slot('Blue', '#0000FF');
const other = { subject: 'model b', name: 'Second', filaments: [white, blue, red], parts: [part('Hair', 3), part('Dress', 2), part('Eyes', 1)], tiny: [false, false, true] };

it('gives a filament that both figures have one number, and adds only what is new', () => {
  const r = withFigures([red, white], [part('Head', 1)], [other], { not: 'model a', which: 'all' });
  expect(r.parts.map((p) => [p.name, p.filament])).toEqual([['Head', 1], ['Second, Hair', 1], ['Second, Dress', 3], ['Second, Eyes', 2]]);
  expect([r.filaments, r.more]).toEqual([[red, white, blue], [blue]]);
});
it('shares the parts of the others over the usual and the fine nozzle too, and never prints the figure in view twice', () => {
  const names = (which: 'tiny' | 'large', not = 'model a') => withFigures([red], [part('Head', 1)], [other], { not, which }).parts.map((p) => p.name);
  expect([names('tiny'), names('large'), names('large', 'model b')]).toEqual([['Head', 'Second, Eyes'], ['Head', 'Second, Hair', 'Second, Dress'], ['Head']]);
  expect(withFigures([red], [part('Head', 1)], [other], undefined).more).toEqual([]);
});
