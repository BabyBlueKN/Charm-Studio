import { describe, expect, it } from 'vitest';
import type { FilamentSlot } from '@charm-studio/document';
import { bambuCatalog as cat } from '../src/bambu';
import { checkFilament, checkSetup, compatibleFilaments, filamentById, makeSetup, plateTypesFor, printerById, slotFor } from '../src/catalog';

const a1 = printerById(cat, 'N2S')!;
const x2d = printerById(cat, 'N6')!;
const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('extracted Bambu catalog', () => {
  it('is versioned and lists the current printers', () => {
    expect(cat.source.profilesVersion).toMatch(/^\d\d\.\d\d\.\d\d\.\d\d$/);
    expect(cat.printers.map((p) => p.name)).toEqual(expect.arrayContaining(['Bambu Lab A1', 'Bambu Lab A1 mini', 'Bambu Lab X2D', 'Bambu Lab H2D', 'Bambu Lab P1S', 'Bambu Lab X1 Carbon']));
    for (const p of cat.printers) {
      expect(p.presets.length).toBeGreaterThan(0);
      for (const d of p.nozzleDiametersMm) expect(p.presets.some((q) => q.nozzleMm === d)).toBe(true);
      expect(p.bed.heightMm).toBeGreaterThan(100);
      expect(p.extruders.length).toBeGreaterThan(0);
    }
  });

  it('has the A1 and X2D as Bambu Studio describes them', () => {
    expect(a1.bed.area).toEqual([[0, 0], [256, 0], [256, 256], [0, 256]]);
    expect(a1.bed.heightMm).toBe(256);
    expect(a1.extruders).toHaveLength(1);
    expect(a1.amsType).toBe('AMS lite');
    expect(a1.presets.find((p) => p.nozzleMm === 0.2)!.layerHeightMm).toEqual({ min: 0.04, max: 0.14 });
    expect(x2d.extruders.map((e) => [e.name, e.drive, e.printableHeightMm])).toEqual([['Main', 'Direct Drive', 261], ['Auxiliary', 'Bowden', 256]]);
    expect(x2d.extruders[1]!.printableArea[0]).toEqual([20.5, 0]);
    expect(x2d.mixedNozzleDiameters).toBe(false);
    expect(x2d.presets.every((p) => p.extruderNozzlesMm.every((d) => d === p.nozzleMm))).toBe(true);
  });

  it('has the H3C with its nine tools, one of them for thick TPU only', () => {
    const h3c = printerById(cat, 'N10')!, preset = h3c.presets.find((p) => p.nozzleMm === 0.4)!;
    expect([h3c.name, preset.settingId, h3c.bed.area[2], h3c.bed.heightMm]).toEqual(['Bambu Lab H3C', 'GM060', [330, 320], 325]);
    expect(h3c.tools).toEqual({ count: 9, flexibleOnly: [8], flexibleMm: 2.85 });
    // One extruder that takes them in turn: the setup has one nozzle size, as the profile has.
    expect(checkSetup(cat, makeSetup(h3c, 0.4)).issues).toEqual([]);
    expect(plateTypesFor(h3c)).not.toContain('Smooth PEI Plate / High Temp Plate');
    // The others change the filament, not the tool.
    expect([a1, x2d, printerById(cat, 'O1D')!].map((p) => p.tools)).toEqual([undefined, undefined, undefined]);
  });

  it('lists every Bambu Lab material with official colors, and marks support materials', () => {
    const names = cat.filaments.map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['Bambu PLA Basic', 'Bambu PLA Matte', 'Bambu PETG HF', 'Bambu PETG Basic']));
    expect(names).toEqual(expect.arrayContaining(['Bambu ABS', 'Bambu ASA', 'Bambu PC', 'Bambu PA6-CF', 'Bambu TPU 95A HF', 'Bambu TPU for AMS', 'Bambu PVA']));
    expect(cat.filaments.length).toBeGreaterThanOrEqual(51);
    for (const f of cat.filaments) expect(f.support === true, f.name).toBe(/Support|PVA/.test(f.name));
    expect(new Set(cat.filaments.map((f) => f.id)).size).toBe(cat.filaments.length);
    expect(filamentById(cat, 'GFA00')!.presets.some((p) => p.printerPresets.includes('Bambu Lab P1P 0.4 nozzle'))).toBe(true); // kept in a subfolder
    const basic = filamentById(cat, 'GFA00')!;
    expect(basic.colours.find((c) => c.code === '10100')).toEqual({ code: '10100', name: 'Jade White', hex: ['#FFFFFF'], kind: 'single' });
    expect(basic.densityGcm3).toBe(1.26);
    for (const f of cat.filaments) for (const c of f.colours) for (const h of c.hex) expect(h).toMatch(/^#[0-9A-F]{6}$/);
  });
});

describe('printer setup checks', () => {
  it('accepts the A1 with a 0.2 mm nozzle and finds its Bambu Studio preset', () => {
    const r = checkSetup(cat, makeSetup(a1, 0.2, 'stainless_steel'));
    expect(r.issues).toEqual([]);
    expect(r.preset!.name).toBe('Bambu Lab A1 0.2 nozzle');
  });

  it('refuses X2D 0.2 mm main + 0.4 mm auxiliary and offers both matched setups', () => {
    const s = makeSetup(x2d, 0.2);
    s.nozzles[1] = { ...s.nozzles[1]!, diameterMm: 0.4 };
    const r = checkSetup(cat, s);
    expect(codes(r.issues)).toContain('mixed-nozzles-unsupported');
    expect(r.issues[0]!.message).toContain('Main 0.2 mm + Auxiliary 0.4 mm');
    expect(r.alternatives.map((a) => a.setup.nozzles.map((n) => n.diameterMm))).toEqual([[0.2, 0.2], [0.4, 0.4]]);
    expect(s.nozzles[1]!.diameterMm).toBe(0.4); // the user's setup is never changed
  });

  it('accepts X2D with 0.2 mm on both nozzles', () => {
    const r = checkSetup(cat, makeSetup(x2d, 0.2));
    expect(r.issues).toEqual([]);
    expect(r.preset!.name).toBe('Bambu Lab X2D 0.2 nozzle');
  });

  it('warns (not refuses) where Bambu Studio lists mixed-nozzle rules', () => {
    const h2d = printerById(cat, 'O1D')!;
    const s = makeSetup(h2d, 0.4);
    s.nozzles[0] = { ...s.nozzles[0]!, diameterMm: 0.2 };
    const r = checkSetup(cat, s);
    expect(codes(r.issues)).toEqual(['mixed-nozzles-unverified']);
  });

  it('reports sizes, flows, materials and plates the printer does not take', () => {
    const s = makeSetup(a1, 0.3);
    s.nozzles[0] = { diameterMm: 0.3, material: 'tungsten_carbide', flow: 'Turbo' };
    s.bedType = '3D Effect Plate';
    expect(codes(checkSetup(cat, s).issues)).toEqual(['nozzle-size', 'nozzle-flow', 'nozzle-material', 'plate-type']);
    expect(plateTypesFor(x2d)).not.toContain('Cool Plate');
    expect(codes(checkSetup(cat, { ...makeSetup(x2d, 0.4), bedType: 'Cool Plate' }).issues)).toEqual(['plate-type']);
    expect(codes(checkSetup(cat, { ...makeSetup(a1, 0.4), modelId: 'nope' }).issues)).toEqual(['unknown-printer']);
    expect(codes(checkSetup(cat, { ...makeSetup(a1, 0.4), nozzles: [] }).issues)).toEqual(['nozzle-count']);
  });
});

describe('filament checks', () => {
  const slot = (id: string, extra: Partial<FilamentSlot> = {}): FilamentSlot => ({ ...slotFor(filamentById(cat, id)!, null), id: 'f1', ...extra });

  it('finds the Bambu Studio filament preset for the setup', () => {
    const r = checkFilament(cat, makeSetup(a1, 0.2, 'stainless_steel'), slot('GFA00'));
    expect(r.issues).toEqual([]);
    expect(r.preset!.name).toBe('Bambu PLA Basic @BBL A1 0.2 nozzle');
    expect(r.preset!.maxVolumetricSpeedMm3S).toBe(2);
  });

  it('refuses carbon-fiber PLA on an A1 0.2 mm stainless nozzle', () => {
    const r = checkFilament(cat, makeSetup(a1, 0.2, 'stainless_steel'), slot('GFA50', { extruder: 0 }));
    expect(codes(r.issues)).toEqual(['filament-no-profile', 'filament-abrasive']);
    expect(compatibleFilaments(cat, makeSetup(a1, 0.2)).map((f) => f.id)).not.toContain('GFA50');
    expect(compatibleFilaments(cat, makeSetup(a1, 0.2)).map((f) => f.id)).toContain('GFA00');
  });

  it('warns about plates Bambu Studio does not recommend', () => {
    const s = { ...makeSetup(a1, 0.4), bedType: 'Cool Plate' };
    expect(codes(checkFilament(cat, s, slot('GFG02')).issues)).toEqual(['filament-plate']);
  });

  it('checks custom filaments against the printer limits', () => {
    const custom: FilamentSlot = {
      id: 'c',
      vendor: 'Other',
      name: 'Hot PLA',
      type: 'PLA',
      productId: null,
      colourName: 'Red',
      colourCode: null,
      hex: '#FF0000',
      custom: { densityGcm3: 1.24, nozzleTempC: { min: 310, max: 330 }, bedTempC: 130, maxVolumetricSpeedMm3S: 10 },
      extruder: 'auto',
    };
    // The A1's bed limit is not in Bambu Studio's files (null), so only the nozzle limit applies there.
    expect(codes(checkFilament(cat, makeSetup(a1, 0.4), custom).issues)).toEqual(['filament-too-hot', 'filament-custom']);
    expect(codes(checkFilament(cat, makeSetup(x2d, 0.4), custom).issues)).toEqual(['filament-too-hot', 'filament-bed-too-hot', 'filament-custom']);
    expect(codes(checkFilament(cat, makeSetup(x2d, 0.4), { ...custom, extruder: 3 }).issues)).toContain('filament-extruder');
  });
});
