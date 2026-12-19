import { describe, expect, it } from 'vitest';
import { qualitySuffix, STANDARD_PART_SETTINGS, strategyFor, withStandardSettings } from './exportQuality';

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

  it('names files by quality, and never as sliced', () => {
    expect(qualitySuffix('fine')).toBe('-FineDetail-NotSliced');
    expect(qualitySuffix('ultra')).toBe('-UltraFineDetail-NotSliced');
    expect(qualitySuffix('shapes')).toBe('-GeometryOnly');
  });
});
