import { describe, expect, it } from 'vitest';
import { GATES, HANDLES_NOT_TESTED, NOT_SLICED, NOT_TESTED, SHAPES_ONLY, checkSummary, copyName, didNotWork, filamentWords, madeFor, nextSteps, partsNotReady, plainMessage, withDetails } from './wording';
import { handleNote } from '../ui/handleWords';

/** Words of the left column of the list in docs/design/FRIENDLY_UI.md, and engine words. */
const BANNED = /\b(kernel|geometry|backing|recess|engraving|deboss\w*|emboss\w*|workplane|transform|contours?|silhouette|tessellat\w*|B-rep|IndexedDB|schema|JSON|topology|preset|3MF)\b/i;

/** From the plan for a printer with two nozzles (packages/printopt/src/strategy.ts). */
const TWO_NOZZLES = 'Bambu Studio 02.09 cannot use 0.4 mm for the cutter, handle and backing and 0.2 mm for the detail in one Bambu Lab X2D job: every Bambu Lab X2D profile sets both nozzles to the same size, and a height range cannot change the nozzle. This plan prints everything with 0.4 mm nozzles instead, using 0.24 mm layers for the structural parts and 0.12 mm layers with careful walls for the transition and detail.';

// Messages as the engine, the catalog and the file reader raise them today.
const REAL = [
  'The geometry kernel stopped twice on this design (worker error). Reload the page, then undo the last change.',
  'Could not load the geometry kernel: TypeError: Failed to fetch',
  'Geometry evaluation keeps timing out for this design (over 60 s). Undo the last change to continue.',
  'Export timed out after 120 s',
  'Measure was interrupted because the geometry kernel restarted',
  'No geometry was built for this part.',
  'Group contains no solid objects',
  "The V7 handle must sit on the stamp's pressing balance point (1.2, 3.4 mm), and a clear Ø19.00 mm area does not fit there. Enlarge the backing or let it fit the design; the handle is never moved off the balance point.",
  'Only 0.50 mm would remain under the handle recess; at least 1.5 mm must remain. Increase the backing.',
  'Only 1.20 mm of material would remain between the engravings and the back of the stamp (minimum 1.5 mm). Make the backing thicker, the engraving shallower or the recess shallower.',
  'Artwork has features below 1 mm. Try a 1 mm engraving and check release on a sample. The current depth has been kept.',
  '1 part is thinner than the 0.5 mm minimum (thinnest strokes about 0.32 mm wide).',
  '3 gaps are narrower than 0.4 mm (narrowest about 0.21 mm); they may close up in the print.',
  'Features narrower than 0.4 mm (two 0.2 mm nozzle lines) may print as a single line or be skipped by the slicer.',
  'The 40 × 30 mm backing is too small for the design and its edge clearance. It needs at least 52.1 × 41.0 mm. Use Auto fit, enlarge the backing, make the text smaller, or reduce the edge clearance.',
  'The handle recess does not fit at the chosen position with a 2 mm margin. It was left out. Move it, use automatic placement, or turn the recess off.',
  'Insufficient continuous backing under the recess',
  TWO_NOZZLES,
  'Invalid project file: nodes.n1.transform is missing',
  'No migration from schema 3',
  'Project file is not valid JSON',
  '"Cat stamp" is not on a plate.',
  '"Cat stamp" is not on a plate. Move it onto a plate or use Arrange.',
  '"Cat cutter" reaches outside the printable area of plate 1.',
  '"Cat cutter" has a geometry problem: Unexpected V7 seat topology.',
  'Cannot read properties of undefined (reading \'solids\')',
];

describe('plain messages', () => {
  it.each(REAL)('says it plainly and keeps the original: %s', (raw) => {
    const { text, details } = plainMessage(raw);
    expect(text).not.toMatch(BANNED);
    expect(raw).toContain(details);
    expect(text.length).toBeGreaterThan(20);
  });

  it('keeps the numbers and the names that matter', () => {
    expect(plainMessage(REAL[8]!).text).toBe('The stamp would be too thin: 0.50 mm left where it needs at least 1.5 mm. Make the stamp thicker, or press the picture less deep.');
    expect(plainMessage(TWO_NOZZLES).text).toBe('Bambu Studio cannot use two nozzle sizes in one file for the Bambu Lab X2D, so every part prints with the 0.4 mm nozzle.');
    expect(plainMessage(REAL[11]!).text).toContain('1 spot is too thin to print well: about 0.32 mm wide, and 0.5 mm is needed');
    expect(plainMessage('"Cat stamp" is 300.00 mm tall; this printer prints up to 256 mm here.').text).toBe('"Cat stamp" is too tall: 300.00 mm, and this printer can print up to 256 mm.');
    expect(plainMessage('This project was saved by a newer version (schema 999). Please update the app.').text).toMatch(/newer version/);
  });

  it('never hides a message it has no rule for', () => {
    expect(plainMessage('"Cat stamp" is locked. Unlock it to move it.')).toEqual({ text: '"Cat stamp" is locked. Unlock it to move it.' });
    expect(plainMessage('OCCT: BRep_API command not done')).toEqual({ text: expect.stringContaining('Press Undo'), details: 'OCCT: BRep_API command not done' });
  });

  it('words the reason inside an action that failed', () => {
    const t = plainMessage(didNotWork('Resize', new Error('Only 0.50 mm would remain under the handle recess; at least 1.5 mm must remain.')));
    expect(t.text).toMatch(/^Resize did not work\. The stamp would be too thin/);
    expect(t.details).toMatch(/^Only 0\.50 mm/);
    expect(plainMessage(partsNotReady('Align', 'WASM abort'))).toEqual({ text: expect.stringMatching(/^Align did not work\. Some parts are not ready/), details: 'WASM abort' });
    expect(plainMessage(withDetails('Not saved.', new Error('quota')))).toEqual({ text: 'Not saved.', details: 'quota' });
    expect(withDetails('Not saved.', null)).toBe('Not saved.');
  });
});

describe('honest wording (manufacturing claims)', () => {
  it('has a plain line for every release gate and never claims one passed', () => {
    expect(GATES.map((g) => g.technical)).toEqual(['Geometry qualification', 'Configuration audit', 'Native reimport', 'Slicing', 'Physical qualification']);
    for (const g of GATES) expect(g.plain).not.toMatch(BANNED);
    expect(NOT_TESTED.title).toMatch(/not tested/i);
    expect(NOT_TESTED.hold).toMatch(/on hold/i);
    expect(NOT_SLICED.title).toMatch(/not checked/i);
  });

  it('names the printer, nozzle, plate and filament a file is made for, so that they can be compared', () => {
    const one = filamentWords([{ part: 'stamp', filament: 'Bambu PLA Tough+' }, { part: 'cookie cutter', filament: 'Bambu PLA Tough+' }]);
    expect(one).toBe('Bambu PLA Tough+');
    const two = filamentWords([{ part: 'stamp', filament: 'Bambu PLA Tough+ White' }, { part: 'handle', filament: 'Bambu PLA Tough+ White' }, { part: 'cookie cutter', filament: 'Bambu PETG HF Black' }]);
    expect(two).toBe('Bambu PLA Tough+ White for the stamp and handle, and Bambu PETG HF Black for the cookie cutter');
    expect(filamentWords(['Red', 'Green', 'Blue', 'White'].map((filament) => ({ part: 'shape', filament })))).toBe('4 filaments');
    const made = madeFor({ printer: 'Bambu Lab A1', nozzle: '0.4', plate: 'Textured PEI Plate', filament: one });
    for (const steps of [nextSteps('Cat.3mf', { shapesOnly: false, made }), nextSteps('Cat', { shapesOnly: false, apart: ['a.3mf', 'b.3mf'], made })])
      expect(steps[1]!.body).toMatch(/made for Bambu Lab A1 with a 0\.4 mm nozzle and the Textured PEI Plate\. Filament: Bambu PLA Tough\+\. If your printer has something else in it/);
  });

  it('never tells anyone to try a handle without glue, and says why', () => {
    const handles = nextSteps('10 handles.3mf', { shapesOnly: true, handlesOnly: true, glue: 'in', handles: true }).map((s) => s.body).join(' ');
    expect(handles).toMatch(/Print one handle and glue it in its stamp before you print many/);
    expect(handles).toMatch(/Do not try it without glue first/);
    expect(handles).not.toMatch(/try one handle/);
    expect(handleNote('V7.1')).toMatch(/Do not try it without glue first/);
    expect(`${HANDLES_NOT_TESTED.title} ${HANDLES_NOT_TESTED.body}`).toMatch(/Not tested in print yet.*print one handle and glue it/);
    expect(HANDLES_NOT_TESTED.body).not.toMatch(/on hold/);
  });

  it('gives the steps after saving, with the filling for a cookie set, and asks to wait with printing while the parts are untested', () => {
    const zip = nextSteps('Cat-GeometryOnly.zip', { shapesOnly: true, files: [{ file: 'X2D-GeometryOnly', parts: 'the stamp' }, { file: 'A1-GeometryOnly', parts: 'the cutter and the handle' }] });
    expect(zip).toHaveLength(4);
    expect(zip[2]!.body).toMatch(/“Sparse infill density” to 100%/);
    expect(zip[0]!.body).toContain('Cat-GeometryOnly.zip');
    expect(zip[0]!.body).toContain('X2D-GeometryOnly has the stamp, and A1-GeometryOnly has the cutter and the handle.');
    // The file is for no printer in particular, and says so.
    expect(zip[0]!.body).toContain('yours can be a different one');
    expect(zip[1]!.body).toMatch(/shapes only, with no print settings.*choose your printer.*place the parts/);
    expect(SHAPES_ONLY).toMatch(/not made for this printer/);
    // A handle that is glued in gets one more step.
    const glued = nextSteps('Cat.zip', { shapesOnly: true, glue: 'in', handles: true, files: [{ file: 'A1-GeometryOnly', parts: 'the handle' }] });
    expect(glued).toHaveLength(5);
    expect(glued[4]!.body).toMatch(/glue.*turn it until it stops.*its own handle/);
    // A set without a handle says where to make them; a flat handle goes on the back.
    const flat = nextSteps('Cat.zip', { shapesOnly: true, glue: 'on', files: [{ file: 'X2D-GeometryOnly', parts: 'the stamp' }] });
    expect(flat.at(-1)!.title).toBe('Later: glue the handle on');
    expect(flat.at(-1)!.body).toMatch(/flat side.*on the Handles page/);
    const both = nextSteps('Cat.zip', { shapesOnly: true, glue: 'both', handles: true, files: [] }).at(-1)!;
    expect(both.body).toMatch(/with a hole, put a little glue in the hole.*flat back, put a little glue on the flat side/);
    expect(nextSteps('Box.zip', { shapesOnly: true, files: [{ file: 'Other-GeometryOnly', parts: 'the shape' }] })).toHaveLength(3);
    expect(nextSteps('Box.zip', { shapesOnly: true, files: [{ file: 'Other-GeometryOnly', parts: 'the shape' }] })[0]!.body).not.toContain('X2D');
    expect(zip[3]!.body).toMatch(/wait with printing.*not been tested as a full set/);
    const own = nextSteps('10 handles.3mf', { shapesOnly: true, handlesOnly: true, glue: 'in', handles: true });
    expect(own).toHaveLength(4);
    expect(own[1]!.body).toMatch(/0\.4 mm nozzle and Bambu PLA Tough\+/);
    expect(own.map((x) => x.body).join(' ')).not.toMatch(/shapes only/);
    const mixed = nextSteps('Cat.zip', { shapesOnly: true, files: [{ file: 'A1-Handles', parts: 'the handle' }] });
    expect(mixed[1]!.body).toMatch(/named GeometryOnly hold shapes only.*A1-Handles has its settings already/);
    const full = nextSteps('Cat.3mf', { shapesOnly: false });
    expect(full).toHaveLength(3);
    expect(full[2]!.body).toMatch(/before you print/);
    // A file with print settings has a handle to glue as well.
    const withGlue = nextSteps('Cat.3mf', { shapesOnly: false, glue: 'in', handles: true });
    expect(withGlue).toHaveLength(4);
    expect(withGlue[3]!.body).toMatch(/glue.*turn it until it stops/);
  });

  it('a clean check is not called a print test', () => {
    expect(checkSummary({ building: false, errors: 0, warnings: 0 })).toBe('No problems found');
    expect(checkSummary({ building: true, errors: 2, warnings: 0 })).toBe('Working…');
    expect(checkSummary({ building: false, errors: 1, warnings: 4 })).toBe('1 thing to fix');
    expect(checkSummary({ building: false, errors: 0, warnings: 2 })).toBe('2 things to look at');
  });
});

describe('the name of a copy', () => {
  it('counts, and never grows', () => {
    expect(copyName('Bunny', ['Bunny'])).toBe('Bunny copy');
    expect(copyName('Bunny', ['Bunny', 'Bunny copy'])).toBe('Bunny copy 2');
    expect(copyName('Bunny copy', ['Bunny', 'Bunny copy'])).toBe('Bunny copy 2');
    expect(copyName('Bunny copy 2', ['Bunny', 'Bunny copy', 'Bunny copy 2'])).toBe('Bunny copy 3');
    expect(copyName('Bunny 2', ['Bunny 2'])).toBe('Bunny 2 copy');
  });
});
