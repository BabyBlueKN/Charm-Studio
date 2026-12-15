import { describe, expect, it } from 'vitest';
import { genericFilamentFor, resolvePreset, type PresetData } from '../src/presets';
import { bambuPresets } from '../src/presetData';

const tiny: PresetData = {
  format: 1,
  profilesVersion: 'test',
  machine: {
    base: { name: 'base', a: '1', b: '1', c: '1' },
    tpl: { name: 'tpl', b: '2', c: '2' },
    child: { name: 'child', inherits: 'base', include: ['tpl'], c: '3', n: 5, list: [1, 2] },
    loop: { name: 'loop', inherits: 'loop' },
  },
  process: {},
  filament: {},
  genericFilaments: [],
};

describe('Bambu preset resolution', () => {
  it('applies the parent, then the include templates, then the preset itself', () => {
    const r = resolvePreset(tiny, 'machine', 'child');
    expect(r).toMatchObject({ a: '1', b: '2', c: '3', n: '5', list: ['1', '2'], name: 'child' });
    expect(r.inherits).toBeUndefined();
    expect(r.include).toBeUndefined();
  });
  it('refuses unknown and self-inheriting presets', () => {
    expect(() => resolvePreset(tiny, 'machine', 'nope')).toThrow(/not in the bundled presets/);
    expect(() => resolvePreset(tiny, 'machine', 'loop')).toThrow(/inherits from itself/);
  });
  it('resolves the bundled A1 and X2D presets completely', () => {
    const a1 = resolvePreset(bambuPresets, 'machine', 'Bambu Lab A1 0.2 nozzle');
    expect(a1.nozzle_diameter).toEqual(['0.2']);
    expect(a1.printable_area).toEqual(['0x0', '256x0', '256x256', '0x256']);
    expect(Object.keys(a1).length).toBeGreaterThan(100);
    const x2d = resolvePreset(bambuPresets, 'machine', 'Bambu Lab X2D 0.2 nozzle');
    expect(x2d.nozzle_diameter).toEqual(['0.2', '0.2']);
    const pla = resolvePreset(bambuPresets, 'filament', 'Bambu PLA Basic @BBL A1 0.2 nozzle');
    expect(pla.filament_type).toEqual(['PLA']);
  });
  it('picks the generic PLA or PETG preset that fits the printer, for custom filaments', () => {
    expect(genericFilamentFor(bambuPresets, 'PLA', 'Bambu Lab A1 0.2 nozzle')).toBe('Generic PLA @BBL A1 0.2 nozzle');
    expect(genericFilamentFor(bambuPresets, 'PETG', 'Bambu Lab A1 0.2 nozzle')).toBe('Generic PETG @BBL A1 0.2 nozzle');
    expect(genericFilamentFor(bambuPresets, 'PLA', 'No such printer')).toBeNull();
  });

  it('gives a custom filament the general preset of its own material or none, never PLA (regression)', () => {
    const a1 = 'Bambu Lab A1 0.4 nozzle';
    for (const type of ['PLA', 'PETG', 'PLA-CF', 'PETG-CF', 'TPU', 'ABS', 'ASA']) {
      const name = genericFilamentFor(bambuPresets, type, a1)!;
      expect(name).toBe(`Generic ${type} @BBL A1`);
      expect(resolvePreset(bambuPresets, 'filament', name).filament_type).toEqual([type]);
    }
    expect(genericFilamentFor(bambuPresets, 'PLA', 'Bambu Lab P1S 0.4 nozzle')).toBe('Generic PLA'); // no "@" in its name
    expect(genericFilamentFor(bambuPresets, 'TPU', 'Bambu Lab A1 0.2 nozzle')).toBeNull();
    expect(genericFilamentFor(bambuPresets, 'PEEK', a1)).toBeNull();
  });
});
