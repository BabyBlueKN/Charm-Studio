import { describe, expect, it } from 'vitest';
import { defaultStampSettings, defaultTextSpec } from '@charm-studio/document';
import { reachSize, scaleSettings, scaleText } from './setScale';

describe('what follows the size of a cookie', () => {
  it('words: lengths grow with the letters, printing limits and angles do not', () => {
    const t = { ...defaultTextSpec('Mia'), capHeightMm: 10, boldMm: 0.2, letterSpacingMm: -0.3 };
    const r = scaleText(t, 1.4);
    expect(r).toMatchObject({ content: 'Mia', capHeightMm: 14, boldMm: 0.28, letterSpacingMm: -0.42, lineSpacing: t.lineSpacing, thicken: t.thicken });
    expect(r.curve).toEqual({ ...t.curve, radiusMm: t.curve.radiusMm * 1.4, rxMm: t.curve.rxMm * 1.4, ryMm: t.curve.ryMm * 1.4 });
  });

  it('settings: only a typed stamp size and a handle placed by hand', () => {
    const s = defaultStampSettings('deboss');
    expect(scaleSettings(s, 0.5)).toEqual({});
    const own = { ...s, backing: { ...s.backing, sizing: 'manual' as const, widthMm: 80, heightMm: 60 }, recess: { ...s.recess, manual: { x: 4, y: -2, angleDeg: 30 } } };
    const r = scaleSettings(own, 0.5);
    expect(r.backing).toEqual({ ...own.backing, widthMm: 40, heightMm: 30 });
    expect(r.recess).toEqual({ ...s.recess, manual: { x: 2, y: -1, angleDeg: 30 } });
    expect(Object.keys(r).sort()).toEqual(['backing', 'recess']);
  });
});

describe('reaching the size asked for', () => {
  const tries = (stamp: (mm: number, i: number) => number) => { let i = 0; const asked: number[] = []; return { asked, make: async (mm: number) => { asked.push(mm); return { size: { stamp: stamp(mm, i++) } }; } }; };
  it('corrects by what was missing, and stops when it is there', async () => {
    const t = tries((mm) => mm + 0.4);
    expect((await reachSize(50, t.make))!.size.stamp).toBeCloseTo(50, 9);
    expect(t.asked).toHaveLength(2);
  });
  it('goes on from 65.0018 to 65: the page shows the size that was asked for', async () => {
    const t = tries((_, i) => 65 + [0.3, 0.0018, 0.0002][i]!);
    expect((await reachSize(65, t.make))!.size.stamp).toBeCloseTo(65, 3);
    expect(t.asked).toHaveLength(3);
  });
  it('takes the nearest when the edge moves in steps, and refuses a size that cannot be reached', async () => {
    expect((await reachSize(50, tries((_, i) => 50 + [0.4, -0.06, 0.03, 0.05, -0.04][i]!).make))!.size.stamp).toBeCloseTo(50.03, 9);
    await expect(reachSize(20, tries(() => 34).make)).rejects.toThrow('Cannot fit this size');
  });
  it('gives up quietly when nobody waits for it', async () => {
    expect(await reachSize(50, async () => null)).toBeNull();
  });
});
