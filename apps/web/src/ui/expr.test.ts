import { describe, expect, it } from 'vitest';
import { evaluateExpression, fmt } from './expr';

describe('numeric field expressions', () => {
  it('evaluates arithmetic safely', () => {
    expect(evaluateExpression('20')).toBe(20);
    expect(evaluateExpression('20+0.5')).toBe(20.5);
    expect(evaluateExpression('65/2')).toBe(32.5);
    expect(evaluateExpression('-(3+2)*2')).toBe(-10);
    expect(evaluateExpression('1,5')).toBe(1.5);
    expect(evaluateExpression('1e2')).toBe(100);
  });
  it('rejects anything that is not arithmetic', () => {
    for (const bad of ['', 'abc', 'alert(1)', '2+', '1/0', '(1', '1)', 'constructor']) expect(evaluateExpression(bad)).toBeNull();
  });
  it('takes a percentage as a share of the present value', () => {
    expect(evaluateExpression('120%', 50)).toBe(60);
    expect(evaluateExpression('100% + 2', 50)).toBe(52);
    expect(evaluateExpression('120%')).toBeNull();
    expect(evaluateExpression('%', 50)).toBeNull();
  });
  it('formats without float noise', () => {
    expect(fmt(0.1 + 0.2)).toBe('0.3');
    expect(fmt(-0)).toBe('0');
    expect(fmt(1.31444705)).toBe('1.3144');
  });
});
