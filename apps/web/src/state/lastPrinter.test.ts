import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@charm-studio/document';
import { emptyDesign, LAST_PRINTER_KEY, rememberPrinter } from './lastPrinter';

const kept = new Map<string, string>();
const x2d = { modelId: 'N6', modelName: 'Bambu Lab X2D', bedType: 'Smooth PEI Plate', nozzles: [{ diameterMm: 0.2, material: 'hardened_steel', flow: 'Standard' }, { diameterMm: 0.4, material: 'hardened_steel', flow: 'High Flow' }] };

beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});

describe('the printer a new design starts with', () => {
  it('is the standard one until something was chosen', () => {
    expect(emptyDesign().printing).toEqual({ ...createProject().printing, plates: expect.any(Array) });
  });

  it('is the one chosen last, with every nozzle and the plate; nothing else is carried over', () => {
    rememberPrinter(x2d);
    const p = emptyDesign(), plain = createProject();
    expect(p.printing.printer).toEqual(x2d);
    expect({ ...p.printing, printer: null, plates: [] }).toEqual({ ...plain.printing, printer: null, plates: [] });
    expect(p.schemaVersion).toBe(plain.schemaVersion);
  });

  it('starts from the standard one again after "no printer"', () => {
    rememberPrinter(x2d);
    rememberPrinter(null);
    expect(emptyDesign().printing.printer).toEqual(createProject().printing.printer);
  });

  it.each(['not json', '{}', '{"modelId":"N2S","modelName":"A1","bedType":"x","nozzles":[]}', '{"modelId":"N2S","modelName":"A1","bedType":"x","nozzles":[{"diameterMm":-1,"material":"a","flow":"b"}]}'])('does not use what cannot be read: %s', (text) => {
    kept.set(LAST_PRINTER_KEY, text);
    expect(emptyDesign().printing.printer).toEqual(createProject().printing.printer);
  });

  it('works without browser storage', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } });
    expect(() => rememberPrinter(x2d)).not.toThrow();
    expect(emptyDesign().printing.printer).toEqual(createProject().printing.printer);
  });
});
