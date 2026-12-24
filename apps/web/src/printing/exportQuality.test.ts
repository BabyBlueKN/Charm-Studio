import { describe, expect, it } from 'vitest';
import { qualitySuffix, STANDARD_PART_SETTINGS, strategyFor, withPartSupports, withStandardSettings } from './exportQuality';

describe('export quality', () => {
  it('keeps layer heights inside what the printer prints', () => {
    const fast = strategyFor('fast', 0.4, { min: 0.08, max: 0.28 });
    const ultra = strategyFor('ultra', 0.4, { min: 0.08, max: 0.28 });
    expect(fast.custom).toEqual({ structuralLayerMm: 0.28, precisionLayerMm: 0.16 });
    expect(ultra.custom).toEqual({ structuralLayerMm: 0.16, precisionLayerMm: 0.08 });
    expect(strategyFor('ultra', 0.2, { min: 0.06, max: 0.14 }).custom).toEqual({ structuralLayerMm: 0.08, precisionLayerMm: 0.06 });
    expect(strategyFor('fine', 0.4, { min: 0.08, max: 0.28 })).toEqual({ kind: 'intelligent', custom: null });
  });

  it('puts the standard settings on cookie parts only', () => {
    const o = (role: string) => ({ id: role, name: role, role, heightMm: 5, layerHeightMm: 0.2, settings: { wall_loops: '2' }, ranges: [], note: null });
    const r = withStandardSettings({ ok: true, plan: { objects: [o('stamp'), o('part')] } } as never);
    if (!r.ok) throw new Error('plan');
    expect(r.plan.objects[0]!.settings).toMatchObject(STANDARD_PART_SETTINGS);
    expect(r.plan.objects[1]!.settings).toEqual({ wall_loops: '2' });
  });

  it('sets Bambu support keys per part and protects lock parts', () => {
    const objects = ['off', 'normal', 'tree', 'lock'].map(id => ({ id, settings: {} }));
    const result = withPartSupports({ ok: true, plan: { objects } } as never, { nodes: {
      off: {}, normal: { support: 'normal' }, tree: { support: 'tree' }, lock: { kind: 'lockPart', support: 'tree' },
    } } as never);
    if (!result.ok) throw new Error('plan');
    expect(result.plan.objects.map(o => o.settings)).toMatchObject([
      { enable_support: '0' },
      { enable_support: '1', support_type: 'normal(auto)', support_threshold_angle: '40' },
      { enable_support: '1', support_type: 'tree(auto)', support_threshold_angle: '40' },
      STANDARD_PART_SETTINGS,
    ]);
  });

  // Bambu Studio makes no ears by itself: a design that still has them prints with no brim, as it always did.
  it('writes brim and seam only when chosen, after the standard, and never a brim on a handle', () => {
    const objects = ['plain', 'ears', 'cutter', 'handle'].map(id => ({ id, settings: {} }));
    const result = withPartSupports({ ok: true, plan: { objects } } as never, { nodes: {
      plain: {}, ears: { brim: 'ears', seam: 'back', ironing: 'topmost' }, cutter: { kind: 'cutter', brim: 'full', seam: 'random' }, handle: { kind: 'handle', brim: 'ears', seam: 'nearest' },
    } } as never);
    if (!result.ok) throw new Error('plan');
    const [plain, ears, cutter, handle] = result.plan.objects.map(o => o.settings);
    expect(plain).not.toHaveProperty('brim_type');
    expect(plain).not.toHaveProperty('seam_position');
    expect(plain).not.toHaveProperty('ironing_type');
    expect(ears).toMatchObject({ brim_type: 'no_brim', seam_position: 'back', ironing_type: 'topmost' });
    expect(cutter).toMatchObject({ ...STANDARD_PART_SETTINGS, brim_type: 'outer_only', seam_position: 'random' });
    expect(handle).not.toHaveProperty('brim_type');
    expect(handle).toMatchObject({ ...STANDARD_PART_SETTINGS, seam_position: 'nearest' });
  });

  it('names files by quality, and never as sliced', () => {
    expect(qualitySuffix('fine')).toBe('-FineDetail-NotSliced');
    expect(qualitySuffix('ultra')).toBe('-UltraFineDetail-NotSliced');
    expect(qualitySuffix('shapes')).toBe('-GeometryOnly');
  });
});
