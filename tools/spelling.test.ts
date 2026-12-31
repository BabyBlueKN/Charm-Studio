import { describe, expect, it } from 'vitest';
import { american, british, britishNote, newNote } from './spelling.mjs';

const fixed = (source: string): string => british(source).reduceRight((t: string, [from, to, text]: [number, number, string]) => t.slice(0, from) + text + t.slice(to), source);

describe('American spelling', () => {
  it('knows the words, in the case they are written in', () => {
    expect(american('Colours, coloured, a two-colour part, centre, Centred, grey, millimetres, neighbouring, catalogue, recognised, Optimise, cancelled, licences')).toBe('Colors, colored, a two-color part, center, Centered, gray, millimeters, neighboring, catalog, recognized, Optimize, canceled, licenses');
    expect(american('modelling, a mislabelled part')).toBe('modeling, a mislabeled part');
    expect(american('parameters, perimeter, greyhound, Bambu Studio')).toBe('parameters, perimeter, greyhound, Bambu Studio');
  });

  it('changes what people read', () => {
    expect(fixed('<p title="The colour of a part">Its colour</p>')).toBe('<p title="The color of a part">Its color</p>');
    expect(fixed("const t = `${n} ${n === 1 ? 'colour' : 'colours'} in the centre`;")).toBe("const t = `${n} ${n === 1 ? 'color' : 'colors'} in the center`;");
    expect(fixed("const t = 'Different filaments for two-colour parts.';")).toBe("const t = 'Different filaments for two-color parts.';");
  });

  it('leaves names alone: keys, kinds, class names, test ids, files, shaders and what other programs read', () => {
    for (const s of ["const p = { colour: 1, kind: 'colour' };", "import { x } from './colour';", '<i className="touch-colour on" data-testid="colour row" />', "const k = 'charm-studio:recent-colours';", 'const g = `; filament_colour = ${c}`;', 'const v = `vec3 colour; void main() { colour = 1.0; }`;', "type K = 'colour' | 'joints';", "if (step === 'colour') go();"]) expect(british(s), s).toEqual([]);
  });
  it('reads change notes from the day it was put into the checks, but not the names between backticks', () => {
    expect([newNote('2026-12-30-a.md'), newNote('2026-12-31-a.md'), newNote('2027-01-02-b.md')]).toEqual([false, true, true]);
    const note = '- The colour stands in the centre, see `splitColours` and `filament_colour`.\n';
    expect(britishNote(note).reduceRight((t, [from, to, text]) => t.slice(0, from) + text + t.slice(to), note)).toBe('- The color stands in the center, see `splitColours` and `filament_colour`.\n');
  });
  it('knows the other words too, and keeps those that only look like them', () => {
    expect(american('Levelling, bevelled, practise, modeller, utilisation, aluminium, carbon fibre, cancelled, mitred corners, a mitre')).toBe('Leveling, beveled, practice, modeler, utilization, aluminum, carbon fiber, canceled, mitered corners, a miter');
    for (const s of ['towards the exercise', 'a precise surprise', 'cancellation', 'a cancel button', 'Greyhound', 'model']) expect(american(s)).toBe(s);
  });
});
