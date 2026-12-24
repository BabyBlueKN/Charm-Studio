import { describe, expect, it } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { filamentFactsDefaults } from '@charm-studio/defaults';
import { filamentNote } from './filamentNote';

const id = (name: string): string => cat.filaments.find((f) => f.name === name)!.id, on = (bedType: string, nozzleMm = 0.4) => ({ modelId: 'N2S', nozzleMm, bedType });
describe('what matters about a filament', () => {
  it('is said from its profile: weak across the layers, plates and nozzle', () => {
    const none = () => null;
    expect(filamentNote(cat, id('Bambu PLA Basic'), on('Textured PEI Plate'), () => 13.8)).toEqual({ weak: null, notOn: [], badPlate: false, noProfile: false });
    expect(filamentNote(cat, id('Bambu PLA Silk'), on('Textured PEI Plate'), () => 4.6)).toMatchObject({ weak: 4.6 });
    // What a profile has that says nothing of its own.
    expect(filamentNote(cat, id('Bambu PLA Silk'), on('Textured PEI Plate'), () => filamentFactsDefaults.unknownAcrossKjM2)).toMatchObject({ weak: null });
    expect(filamentNote(cat, id('Bambu PETG HF'), on('Cool Plate'), none)).toMatchObject({ notOn: ['Cool Plate'], badPlate: true });
    expect(filamentNote(cat, id('Bambu PETG HF'), on('Textured PEI Plate'), none)).toMatchObject({ badPlate: false });
    const no = cat.filaments.find((f) => !f.vendorData && f.presets.some((p) => p.printerPresets.includes('Bambu Lab A1 0.4 nozzle')) && !f.presets.some((p) => p.printerPresets.includes('Bambu Lab A1 0.2 nozzle')))!;
    expect(filamentNote(cat, no.id, on('Textured PEI Plate', 0.2), none)).toMatchObject({ noProfile: true });
    expect(filamentNote(cat, 'nothing', on('Cool Plate'), none)).toBeNull();
  });
  it('has the figure it compares with in the profiles', () => {
    expect(cat.filaments.find((f) => f.id === filamentFactsDefaults.usualProduct)?.name).toBe('Bambu PLA Basic');
  });
});
