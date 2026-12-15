import { describe, expect, it } from 'vitest';
import type { FilamentSlot } from '@charm-studio/document';
import { bambuCatalog } from '../src/bambu';
import { checkFilament, filamentById, makeSetup, presetFor, printerById, slotFor } from '../src/catalog';
import { genericPresetFor, genericFilamentFor, resolvePreset } from '../src/presets';
import { bambuPresets } from '../src/presetData';
import { vendorData } from '../src/vendorData';
import { vendorPresets } from '../src/vendorPresetData';
import { bedCeilings, catalogFor, isVendorId, mergeVendors, settingOverrides } from '../src/vendors';
import type { FilamentProduct, SettingsKind } from '../src/types';
import type { VendorData } from '../src/vendorTypes';

const cat = mergeVendors(bambuCatalog, vendorData);
const vendors = cat.filaments.filter((f) => f.vendorData);
const named = (name: string): FilamentProduct => {
  const f = cat.filaments.find((x) => x.name === name);
  if (!f) throw new Error(`no ${name}`);
  return f;
};
const A1 = 'Bambu Lab A1 0.4 nozzle';
const A1_02 = 'Bambu Lab A1 0.2 nozzle';
const a1 = printerById(cat, 'N2S')!;
const slot = (f: FilamentProduct, extra: Partial<FilamentSlot> = {}): FilamentSlot => ({ ...slotFor(f, f.colours[0]!), id: 'f', ...extra });
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);
const overridesFor = (f: FilamentProduct, machine: string) => settingOverrides(bambuPresets, vendorPresets, presetFor(f, machine)!.settings!);

describe('vendor catalogue data', () => {
  it('has every requested brand with at least this many products and colours', () => {
    const least: Record<string, [number, number]> = {
      polymaker: [80, 600], esun: [40, 400], sunlu: [55, 550], overture: [20, 350], elegoo: [20, 230], hatchbox: [15, 200], '3dfuel': [5, 150], creality: [20, 150], voxel: [2, 30], prusament: [20, 110],
    };
    expect(vendorData.brands.map((b) => b.id).sort()).toEqual(Object.keys(least).sort());
    for (const [brand, [products, colours]] of Object.entries(least)) {
      const mine = vendorData.products.filter((p) => p.brand === brand);
      expect(mine.length, brand).toBeGreaterThanOrEqual(products);
      expect(mine.reduce((n, p) => n + p.colours.length, 0), brand).toBeGreaterThanOrEqual(colours);
    }
    const names = vendors.map((f) => f.name).join('\n');
    for (const line of ['PolyLite', 'Panchroma', 'Fiberon', 'PolyMax', 'Polymaker G-Flex PETG']) expect(names).toContain(line);
  });

  it('gives every product a unique, storable id and every colour a name and a valid value', () => {
    const ids = new Set<string>();
    for (const p of vendorData.products) {
      expect(isVendorId(p.id)).toBe(true);
      expect(p.id.length, p.id).toBeLessThanOrEqual(40);
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(p.colours.length, p.name).toBeGreaterThan(0);
      expect(p.densityGcm3, p.name).toBeGreaterThan(0.5);
      expect(p.densityGcm3, p.name).toBeLessThan(5);
      expect(new Set(p.colours.map((c) => c[0].toLowerCase())).size, p.name).toBe(p.colours.length);
      for (const [name, hex] of p.colours) {
        expect(name.trim(), p.name).toBe(name);
        expect(name.length).toBeGreaterThan(0);
        expect(name.length).toBeLessThanOrEqual(120);
        expect(hex.length).toBeGreaterThan(0);
        for (const h of hex) expect(h, `${p.name} ${name}`).toMatch(/^#[0-9A-F]{6}$/);
      }
    }
    expect(new Set(cat.filaments.map((f) => f.id)).size).toBe(cat.filaments.length);
  });

  it('keeps glow and wood-filled colours apart from the plain filament, with its nozzle limits', () => {
    const glow = named('3D-Fuel Standard PLA+ Glow');
    expect(glow.minNozzleHrc).toBeGreaterThanOrEqual(40);
    expect(presetFor(glow, A1_02)).toBeUndefined();
    expect(named('3D-Fuel Standard PLA+').colours.some((c) => /glow/i.test(c.name))).toBe(false);
    expect(named('Prusament PETG').colours.some((c) => /tungsten|magnetite/i.test(c.name))).toBe(false);
  });

  it('knows a fibre-filled filament by its name', () => {
    for (const f of vendors) if (/CF|GF|carbon fib/i.test(f.name)) expect([f.name, f.type, f.minNozzleHrc >= 40]).toEqual([f.name, expect.stringMatching(/-(CF|GF)$/), true]);
  });

  it('names its sources with version, date and licence', () => {
    expect(vendorData.profilesVersion).toBe(bambuCatalog.source.profilesVersion);
    for (const s of vendorData.sources) {
      expect(s.version.length).toBeGreaterThan(0);
      expect(s.date).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect(s.licence.length).toBeGreaterThan(0);
    }
    for (const p of vendorData.products) expect(vendorData.sources[p.source], p.name).toBeDefined();
  });

  it('keeps marks for translucent and multi-colour spools', () => {
    const all = vendors.flatMap((f) => f.colours);
    expect(all.filter((c) => c.translucent).length).toBeGreaterThan(80);
    expect(all.filter((c) => c.kind === 'multicolour' && c.hex.length > 1).length).toBeGreaterThan(80);
    expect(all.filter((c) => c.kind === 'gradient').length).toBeGreaterThan(50);
  });

  it('never says a filament is safe for food', () => {
    expect(JSON.stringify(vendorData)).not.toMatch(/food[- ]?(safe|grade|approved)/i);
  });
});

describe('where settings come from', () => {
  const kind = (name: string, machine: string): SettingsKind | undefined => presetFor(named(name), machine)?.settings?.kind;

  it('takes the first source that has settings for the printer', () => {
    expect(kind('PolyLite PLA', A1)).toBe('studio');
    expect(kind('PolyLite PLA', 'Bambu Lab X2D 0.4 nozzle')).toBe('vendor');
    expect(kind('Polymaker G-Flex PETG', A1)).toBe('vendor');
    expect(kind('Polymaker G-Flex PETG', A1_02)).toBe('named');
    expect(kind('VOXELPLA+', A1)).toBe('named');
    expect(kind('Elegoo PLA+', A1)).toBe('orca');
    expect(kind('Hatchbox PLA', A1)).toBe('generic');
    expect(presetFor(named('eSUN ABS+CF'), A1)).toBeUndefined();
  });

  it('follows that order when one product has every source', () => {
    const p = structuredClone(vendorData.products.find((x) => x.name === 'PolyLite PLA')!);
    p.named = { base: 'Bambu PLA Basic', changes: false, url: 'https://example.com' };
    const seen: (SettingsKind | undefined)[] = [];
    const drop = [(x: typeof p) => delete x.studio, (x: typeof p) => delete x.published, (x: typeof p) => delete x.named, (x: typeof p) => delete x.library, (x: typeof p) => (x.generic = null)];
    for (let i = 0; i <= drop.length; i++) {
      const one: VendorData = { ...vendorData, products: [p] };
      seen.push(presetFor(mergeVendors(bambuCatalog, one).filaments.at(-1)!, A1)?.settings?.kind);
      drop[i]?.(p);
    }
    expect(seen).toEqual(['studio', 'vendor', 'named', 'orca', 'generic', undefined]);
  });

  it('never puts a filament on another material unless its vendor did', () => {
    const plastic = (t: string) => t.toUpperCase().replace(/^PA\d+/, 'PA').replace(/-(CF|GF)$/, '');
    for (const f of vendors)
      for (const p of f.presets) {
        const s = p.settings!;
        if (s.kind === 'studio' || s.kind === 'vendor' || s.kind === 'named') continue;
        const base = cat.bases.find((b) => b.presets.some((q) => q.name === s.base))!;
        if (s.kind === 'generic') expect(base.type.replace(/^PA\d+/, 'PA'), f.name).toBe(f.type);
        else if (f.name !== 'Panchroma CoPE') expect(plastic(base.type), f.name).toBe(plastic(f.type));
      }
  });

  it('credits a source in one sentence, without praise', () => {
    for (const f of vendors)
      for (const p of f.presets) {
        expect(p.settings!.sentence).toMatch(/^Uses .+\.$/);
        expect(p.settings!.sentence).not.toMatch(/\b(best|perfect|ideal|optimal|guaranteed|verified)\b/i);
      }
    expect(presetFor(named('Polymaker G-Flex PETG'), A1)!.settings!.sentence).toBe("Uses Polymaker's recommended settings.");
  });

  it('covers each printer preset at most once per product', () => {
    for (const f of vendors) {
      const machines = f.presets.flatMap((p) => p.printerPresets);
      expect(new Set(machines).size, f.name).toBe(machines.length);
    }
  });
});

describe('G-Flex', () => {
  const gflex = named('Polymaker G-Flex PETG');
  it("uses Polymaker's own preset values on the A1 with a 0.4 mm nozzle", () => {
    const p = presetFor(gflex, A1)!;
    expect(p.name).toBe('Polymaker G-Flex PETG @BBL A1');
    expect([p.nozzleTempC, p.maxVolumetricSpeedMm3S, p.bedTempC.texturedPei, p.bedTempC.coolPlate]).toEqual([230, 12, 70, null]);
    const o = overridesFor(gflex, A1);
    const merged = { ...resolvePreset(bambuPresets, 'filament', p.settings!.base), ...o };
    expect(merged).toMatchObject({ filament_type: ['PETG'], filament_vendor: ['Polymaker'], nozzle_temperature: ['230'], hot_plate_temp: ['70'], filament_max_volumetric_speed: ['12'] });
  });
  it('starts from Bambu PLA Silk, as Polymaker says, where Polymaker has no preset', () => {
    const p = presetFor(gflex, A1_02)!;
    expect(p.settings!.base).toBe('Bambu PLA Silk @BBL A1 0.2 nozzle');
    expect(p.nozzleTempC).toBeGreaterThanOrEqual(230);
    expect(p.nozzleTempC).toBeLessThanOrEqual(240);
    expect(p.bedTempC).toEqual({ coolPlate: null, engineeringPlate: 70, smoothPei: 70, texturedPei: 70 });
    expect(p.maxVolumetricSpeedMm3S).toBeLessThan(5); // the 0.2 mm nozzle's own limit, not Polymaker's 24
    const merged = { ...resolvePreset(bambuPresets, 'filament', p.settings!.base), ...overridesFor(gflex, A1_02) };
    expect(merged).toMatchObject({ filament_type: ['PETG'], cool_plate_temp: ['0'], supertack_plate_temp: ['0'], fan_min_speed: ['0'], fan_max_speed: ['90'] });
  });
  it("passes on Polymaker's statement about food", () => {
    expect(gflex.vendorData!.notes[0]!.text).toContain('not intended for contact with food');
  });
});

describe('printer limits', () => {
  it('stays inside the nozzle and bed limits of every printer', () => {
    const ceilings = bedCeilings(bambuCatalog);
    for (const printer of cat.printers)
      for (const m of printer.presets)
        for (const f of vendors) {
          const p = presetFor(f, m.name);
          if (!p) continue;
          const hot = Math.max(...Object.values(p.bedTempC).map((t) => t ?? 0));
          expect(hot, `${f.name} bed on ${m.name}`).toBeLessThanOrEqual(printer.bedTempMaxC ?? ceilings.get(m.name)!);
          expect(hot, `${f.name} needs a plate on ${m.name}`).toBeGreaterThan(0);
          expect(p.nozzleTempC, `${f.name} nozzle on ${m.name}`).toBeGreaterThan(150);
          if (p.nozzleTempC > printer.nozzleTempMaxC!) expect(codes(checkFilament(cat, makeSetup(printer, m.nozzleMm), slot(f)))).toContain('filament-too-hot');
        }
  });

  it('shows the same numbers as it exports, and raises no flow limit above the base preset', () => {
    const first = (v: string | string[] | undefined) => Number.parseFloat((Array.isArray(v) ? v[0] : v) ?? '');
    for (const f of vendors)
      for (const p of f.presets) {
        const s = p.settings!;
        const base = resolvePreset(bambuPresets, 'filament', s.base);
        const merged = { ...base, ...settingOverrides(bambuPresets, vendorPresets, s) };
        const where = `${f.name}: ${p.name}`;
        expect(first(merged.nozzle_temperature), where).toBe(p.nozzleTempC);
        expect(first(merged.filament_max_volumetric_speed), where).toBe(p.maxVolumetricSpeedMm3S);
        expect(first(merged.hot_plate_temp) || null, where).toBe(p.bedTempC.smoothPei);
        expect(first(merged.textured_plate_temp) || null, where).toBe(p.bedTempC.texturedPei);
        expect(first(merged.cool_plate_temp) || null, where).toBe(p.bedTempC.coolPlate);
        if (s.kind === 'vendor' || s.kind === 'studio') continue;
        const flow = base.filament_max_volumetric_speed as string[];
        (merged.filament_max_volumetric_speed as string[]).forEach((v, i) => expect(Number(v), where).toBeLessThanOrEqual(Number(flow[i])));
      }
  });

  it('asks for a hardened nozzle, a closed printer and the external spool where needed', () => {
    const steel = makeSetup(a1, 0.4, 'stainless_steel');
    expect(codes(checkFilament(cat, steel, slot(named('Elegoo PLA-CF'), { extruder: 0 })))).toContain('filament-abrasive');
    expect(codes(checkFilament(cat, makeSetup(a1, 0.4, 'hardened_steel'), slot(named('Elegoo PLA-CF'))))).not.toContain('filament-abrasive');
    expect(codes(checkFilament(cat, steel, slot(named('Hatchbox ABS'))))).toContain('filament-enclosure');
    expect(codes(checkFilament(cat, steel, slot(named('Hatchbox PLA'))))).toEqual([]);
    expect(codes(checkFilament(cat, steel, slot(named('Overture TPU'))))).toContain('filament-ams');
  });

  it('refuses filled filaments on a 0.2 mm nozzle and says what to do', () => {
    const r = checkFilament(cat, makeSetup(a1, 0.2, 'stainless_steel'), slot(named('Hatchbox Wood PLA')));
    expect(codes(r)).toContain('filament-no-profile');
    expect(r.issues[0]!.message).toContain('Use a 0.4 mm nozzle');
  });

  it('warns when the settings do not allow the chosen plate', () => {
    const cool = { ...makeSetup(a1, 0.4, 'stainless_steel'), bedType: 'Cool Plate' };
    expect(codes(checkFilament(cat, cool, slot(named('Polymaker G-Flex PETG'))))).toContain('filament-plate');
  });
});

describe('custom filaments and the general presets', () => {
  it('gives a material its own general preset or none, never PLA (regression)', () => {
    expect(genericFilamentFor(bambuPresets, 'ABS', A1)).toBe('Generic ABS @BBL A1');
    expect(genericFilamentFor(bambuPresets, 'ASA', A1)).toBe('Generic ASA @BBL A1');
    expect(genericFilamentFor(bambuPresets, 'TPU', A1)).toBe('Generic TPU @BBL A1');
    expect(genericFilamentFor(bambuPresets, 'PLA-CF', A1)).toBe('Generic PLA-CF @BBL A1');
    expect(genericFilamentFor(bambuPresets, 'PETG-CF', A1)).toBe('Generic PETG-CF @BBL A1');
    expect(genericFilamentFor(bambuPresets, 'PLA', 'Bambu Lab P1S 0.4 nozzle')).toBe('Generic PLA'); // a preset without "@" in its name
    expect(genericFilamentFor(bambuPresets, 'TPU', A1_02)).toBeNull();
    expect(genericFilamentFor(bambuPresets, 'PEEK', A1)).toBeNull();
  });
  it('answers the same from the light catalogue, for every material and printer', () => {
    for (const type of ['PLA', 'PETG', 'PLA-CF', 'PETG-CF', 'TPU', 'ABS', 'ASA', 'PA', 'PC', 'PVA', 'ABS-CF'])
      for (const m of cat.printers.flatMap((p) => p.presets)) expect(genericPresetFor(cat, type, m.name)?.name ?? null, `${type} ${m.name}`).toBe(genericFilamentFor(bambuPresets, type, m.name));
  });
  it('stops a custom filament that has no general preset for the nozzle', () => {
    const custom: FilamentSlot = { id: 'c', vendor: 'X', name: 'Soft', type: 'TPU', productId: null, colourName: 'Red', colourCode: null, hex: '#FF0000', custom: { densityGcm3: 1.2, nozzleTempC: { min: 210, max: 230 }, bedTempC: 40, maxVolumetricSpeedMm3S: 3 }, extruder: 'auto' };
    expect(codes(checkFilament(cat, makeSetup(a1, 0.2), custom))).toEqual(['filament-no-profile']);
    expect(codes(checkFilament(cat, makeSetup(a1, 0.4), custom))).toEqual(['filament-custom']);
  });
});

describe('what the export worker gets', () => {
  it('holds only the vendor filaments in use and can be cloned', () => {
    const c = catalogFor(cat, ['GFA00', 'v:polymaker/g-flex', null]);
    expect(c.filaments.filter((f) => f.vendorData).map((f) => f.name)).toEqual(['Polymaker G-Flex PETG']);
    expect(c.filaments.length).toBe(bambuCatalog.filaments.length + 1);
    expect(structuredClone(c)).toEqual(c);
    expect(filamentById(c, 'GFA00')!.name).toBe('Bambu PLA Basic');
  });
});
