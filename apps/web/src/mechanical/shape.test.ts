/** The hole as it is shown before it is cut, which hole a click is on, and what is offered instead when there is too little plastic. */
import { expect, it } from 'vitest';
import { HARDWARE_SIZES } from '@charm-studio/defaults';
import { chosen, firstChoice, HOLE_TYPES, type HardwareHole, type HoleChoice } from '@charm-studio/document';
import { holeShape, inHole, instead } from './shape';

const box = { min: [-20, -20, 0] as [number, number, number], max: [20, 20, 20] as [number, number, number] };
const hole = (c: Partial<HoleChoice> & { type: HoleChoice['type'] }): HardwareHole => ({ ...chosen(firstChoice(c.type), c), own: false, point: [0, 0, 20], normal: [0, 0, 1], turnDeg: 0 });

it('what is shown lies in the part, and ends where the hole does', () => {
  for (const type of HOLE_TYPES) for (const size of HARDWARE_SIZES) for (const nutFrom of ['face', 'side'] as const) {
    const h = hole({ type, size, nutFrom }), { body: { positions: p, indices }, ring } = holeShape(h, box), z = [...p].filter((_, i) => i % 3 === 2), x = [...p].filter((_, i) => i % 3 === 0);
    expect(Math.max(...z)).toBeCloseTo(20, 4);
    expect(Math.min(...z)).toBeCloseTo(h.depthMm === null ? 0 : 20 - h.depthMm, 3);
    expect(Math.max(...x)).toBeLessThanOrEqual(20.001);
    expect(Math.max(...indices)).toBeLessThan(p.length / 3);
    expect([...ring].every((v, i) => i % 3 !== 2 || Math.abs(v - 20) < 1e-4)).toBe(true);
  }
});
it('a click in a hole is on it, one beside it is not', () => {
  for (const type of HOLE_TYPES) {
    const h = hole({ type }), r = h.holeMm / 2, low = h.depthMm === null ? 1 : 20 - h.depthMm + 0.5;
    expect(inHole(h, [r - 0.01, 0, low]), type).toBe(true);
    expect(inHole(h, [r + 6, 0, 20]), type).toBe(false);
    expect(inHole(h, [0, 0, 30]), type).toBe(false);
  }
  const side = hole({ type: 'nut', nutFrom: 'side' });
  expect(inHole(side, [15, 0, 20 - side.atMm])).toBe(true); // the roof of the slot
  expect(inHole(side, [15, 0, 20])).toBe(false); // the face over it
  expect(inHole(hole({ type: 'insert' }), [0, 0, 20 - 12])).toBe(false); // under its floor
});
it('offers the shorter insert when only the depth is wrong, else the largest size that fits, else nothing', () => {
  const h = hole({ type: 'insert', size: 'M5' });
  expect(instead(h, { besideMm: null, underMm: -1 })!.patch).toEqual({ insertMm: 5.8 });
  expect(instead(h, { besideMm: 1.8, underMm: null })!.patch).toEqual({ size: 'M4' });
  expect(instead(h, { besideMm: -8, underMm: null })).toBeNull();
  expect(instead(hole({ type: 'through', size: 'M2' }), { besideMm: 0.5, underMm: null })).toBeNull();
  expect(instead({ ...h, own: true }, { besideMm: 1.8, underMm: null })).toBeNull();
});
