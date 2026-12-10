import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { PrintingLibrary } from '../src/index';

describe('saved printers and custom filaments', () => {
  it('stores, lists and removes printer setups; refuses invalid ones', async () => {
    const lib = new PrintingLibrary(`t-${Math.random()}`);
    const setup = { modelId: 'N6', modelName: 'Bambu Lab X2D', bedType: 'Textured PEI Plate', nozzles: [0.2, 0.2].map((d) => ({ diameterMm: d, material: 'hardened_steel', flow: 'Standard' })) };
    await lib.putPrinter({ id: 'b', name: 'X2D fine', setup });
    await lib.putPrinter({ id: 'a', name: 'A1 0.2', setup: { ...setup, modelId: 'N2S', modelName: 'Bambu Lab A1', nozzles: [setup.nozzles[0]!] } });
    expect((await lib.listPrinters()).map((p) => p.name)).toEqual(['A1 0.2', 'X2D fine']);
    await expect(lib.putPrinter({ id: 'c', name: 'bad', setup: { ...setup, nozzles: [] } })).rejects.toThrow(/nozzle/);
    await lib.removePrinter('a');
    expect((await lib.listPrinters()).map((p) => p.id)).toEqual(['b']);
  });

  it('stores custom filaments with their properties', async () => {
    const lib = new PrintingLibrary(`t-${Math.random()}`);
    const slot = { vendor: 'Polymaker', name: 'PolyTerra PLA', type: 'PLA', productId: null, colourName: 'Sakura', colourCode: null, hex: '#F4B6C2', custom: { densityGcm3: 1.31, nozzleTempC: { min: 190, max: 230 }, bedTempC: 60, maxVolumetricSpeedMm3S: 12 } };
    await lib.putFilament({ id: 'x', slot });
    expect(await lib.listFilaments()).toEqual([{ id: 'x', slot }]);
    await expect(lib.putFilament({ id: 'y', slot: { ...slot, custom: null } })).rejects.toThrow(/custom/);
  });
});
