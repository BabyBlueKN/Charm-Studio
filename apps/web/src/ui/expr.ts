/**
 * Safe arithmetic for numeric fields: numbers, + - * / ( ), unary minus. No eval.
 * Lets users type "20+0.5" or "65/2". With `whole` (the field's present value) a percentage is a
 * share of it: "120%" of 50 is 60 and "100% + 2" is 52. Returns null for anything else.
 */
export function evaluateExpression(input: string, whole: number | null = null): number | null {
  const s = input.replace(/,/g, '.').replace(/\s+/g, '');
  if (!s || s.length > 200) return null;
  let i = 0;
  const peek = () => s[i];
  function number(): number | null {
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    if (peek() !== '%') return parseFloat(m[0]);
    i++;
    return whole === null ? null : (parseFloat(m[0]) * whole) / 100;
  }
  function factor(): number | null {
    if (peek() === '-') {
      i++;
      const f = factor();
      return f === null ? null : -f;
    }
    if (peek() === '+') {
      i++;
      return factor();
    }
    if (peek() === '(') {
      i++;
      const v = expr();
      if (peek() !== ')') return null;
      i++;
      return v;
    }
    return number();
  }
  function term(): number | null {
    let v = factor();
    while (v !== null && (peek() === '*' || peek() === '/')) {
      const op = s[i++];
      const r = factor();
      if (r === null) return null;
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function expr(): number | null {
    let v = term();
    while (v !== null && (peek() === '+' || peek() === '-')) {
      const op = s[i++];
      const r = term();
      if (r === null) return null;
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const v = expr();
  if (v === null || i !== s.length || !Number.isFinite(v)) return null;
  return v;
}

/** Display a millimetre value without float noise (up to 4 decimals). */
export function fmt(v: number, decimals = 4): string {
  if (!Number.isFinite(v)) return '—';
  const r = Math.round(v * 10 ** decimals) / 10 ** decimals;
  return (Object.is(r, -0) ? 0 : r).toString();
}
