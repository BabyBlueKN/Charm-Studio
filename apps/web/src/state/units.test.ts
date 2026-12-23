import { describe, expect, it } from 'vitest';
import { lengthsFor, lengthsInText, shownLimit, shownStep, toShown, toStored } from './units';

describe('sizes in millimetres or inches (W-16c)', () => {
  const mm = lengthsFor('mm'), inch = lengthsFor('in');

  it('leaves millimetres exactly as they are', () => {
    for (const v of [0, 0.1 + 0.2, 12.345678901234, 1e-9]) {
      expect(toShown(v, 'mm')).toBe(v);
      expect(toStored(v, 'mm')).toBe(v);
    }
    expect(shownStep(0.5, 'mm')).toBe(0.5);
    expect(shownLimit(0.14, 'mm', 'max')).toBe('0.14');
    expect(mm.text('Make it 65 mm wide')).toBe('Make it 65 mm wide');
  });

  it('stores a typed inch without the noise of the multiplication', () => {
    expect(toStored(2.5, 'in')).toBe(63.5);
    expect(toStored(0.1, 'in')).toBe(2.54);
    expect(toStored(3, 'in')).toBe(76.2);
    for (const v of [0.4, 2, 23.5, 65, 75, 123.456]) expect(toStored(toShown(v, 'in'), 'in')).toBe(v);
  });

  it('shows sizes with the unit', () => {
    expect(mm.len(65)).toBe('65 mm');
    expect(inch.len(63.5)).toBe('2.5 in');
    expect(mm.size([65, 40.126], 1)).toBe('65 × 40.1 mm');
    expect(inch.size([50.8, 25.4], 1)).toBe('2 × 1 in');
    expect(inch.fixed(25.4, 1)).toBe('1.00');
  });

  it('writes sizes in a view with one decimal, two below a millimetre', () => {
    expect(lengthsFor('mm').seen(6.8198, 0.4512)).toBe('6.8 × 0.45 mm');
    expect(lengthsFor('mm').seen(34)).toBe('34 mm');
    expect(lengthsFor('in').seen(6.8198)).toBe('0.27 in');
  });
  it('steps by round inches', () => {
    expect(shownStep(1, 'in')).toBe(0.05);
    expect(shownStep(0.5, 'in')).toBe(0.02);
    expect(shownStep(0.1, 'in')).toBe(0.005);
    expect(shownStep(0.0001, 'in')).toBe(0.0001);
  });

  it('names limits that are themselves accepted', () => {
    for (const v of [0.4, 2, 3, 23.5, 150, 254]) {
      expect(toStored(Number(shownLimit(v, 'in', 'min')), 'in')).toBeGreaterThanOrEqual(v);
      expect(toStored(Number(shownLimit(v, 'in', 'max')), 'in')).toBeLessThanOrEqual(v);
    }
  });

  it('converts sizes inside a sentence, and nothing else', () => {
    const t = (s: string) => lengthsInText(s, 'in');
    expect(t('It is 25.4 mm wide.')).toBe('It is 1 in wide.');
    expect(t('Make it 50.8 × 25.4 mm')).toBe('Make it 2 × 1 in');
    expect(t('Between 25.4 to 50.8 mm')).toBe('Between 1 to 2 in');
    for (const s of ['12 mm²', '300 mm³', '50 mm/s', 'a 0.4 mm nozzle', 'a 0.12 mm layer', 'P1 version 7', 'all 3 pieces']) expect(t(s)).toBe(s);
  });
});
