import { describe, expect, it, vi } from 'vitest';

vi.mock('../export/client', () => ({}));
const { keepNozzle, leftNozzle, NO_SHEET, useSheet } = await import('./sheet');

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
});
