import { describe, expect, it, vi } from 'vitest';

vi.mock('../export/client', () => ({ sheetShapesInWorker: ({ id }: { id: string }) => Promise.resolve({ parts: [{ id: `${id} 0`, name: 'Lid', hexes: [], painted: false, sizeMm: [1, 1, 1], flat: null }], heightMm: 0, guess: false, ignored: false }), sheetDropInWorker: () => undefined }));
vi.mock('./designShapes', () => ({ shapesOfDesign: () => Promise.resolve({ shapes: [], solid: [], left: [], own: { all: {}, parts: {} }, nodes: ['n'], spools: {} }) }));
const { addOpenDesign, keepNozzle, leftNozzle, NO_SHEET, useSheet } = await import('./sheet'), { choosePrinter, chooseSplitWay, useSplitPrinter, useSplitWay } = await import('../split/plates');

describe('the nozzle of several files', () => {
  it('is said to be left from an earlier print until somebody chooses or keeps it here, for this printer', () => {
    useSheet.setState(NO_SHEET, true);
    const left = (printer: string | null, mm: number): boolean => leftNozzle(useSheet.getState().nozzle, printer, mm);
    expect([left('N2S', 0.4), left(null, 0.2), left('N2S', 0.2)]).toEqual([false, false, true]);
    keepNozzle('N2S', 0.2);
    expect([left('N2S', 0.2), left('N2S', 0.6), left('N6', 0.2)]).toEqual([false, true, true]);
    // Back to the usual one: nothing to say.
    keepNozzle('N2S', 0.4);
    expect([left('N2S', 0.4), left('N2S', 0.2)]).toEqual([false, true]);
  });
  it('comes with the printer from the page of a design; beside other parts that page only says what differs', async () => {
    useSheet.setState(NO_SHEET, true);
    choosePrinter('N2S');
    chooseSplitWay({ nozzleMm: 0.4, bedType: undefined });
    const design = (modelId: string, mm: number) => ({ printing: { printer: { modelId, modelName: 'Bambu Lab X2D', nozzles: [{ diameterMm: mm }], bedType: 'Cool Plate' } } }) as never;
    await addOpenDesign('Angel', design('N6', 0.2), []);
    const now = () => [useSplitPrinter.getState().id, useSplitWay.getState().nozzleMm, useSplitWay.getState().bedType];
    expect(now()).toEqual(['N6', 0.2, 'Cool Plate']);
    // Chosen on the page it comes from, so not left from an earlier print.
    expect([leftNozzle(useSheet.getState().nozzle, 'N6', 0.2), useSheet.getState().problems]).toEqual([false, []]);
    useSheet.setState((s) => ({ files: s.files.map((f) => ({ ...f, id: 'another file' })) }));
    await addOpenDesign('Foot', design('N2S', 0.4), []);
    expect(now()).toEqual(['N6', 0.2, 'Cool Plate']);
    expect(useSheet.getState().problems).toEqual(['Foot was set for the Bambu Lab X2D with a 0.4 mm nozzle. Here all parts print with the printer and the nozzle of this list.']);
  });
});
