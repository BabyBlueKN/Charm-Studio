/** When two prices are the same (W-71). When in doubt they are not: a row too many does no harm, a lost price does. */
import { describe, expect, it } from 'vitest';
import { samePrice, samePurchase, withSign } from './filaments';

const SAME = [
  ['19.99', '19.99'], ['$19.99', ' $19.99 '], ['$19.99', '$ 19.99'], ['19.99', '19,99'], ['$19.99', '19.99 USD'], ['US$19.99', 'usd 19,99'], ['€19,99', '19.99 EUR'], ['£5', '5.00 GBP'], ['$20', '$20.00'], ['20.5', '20.50'],
  ['1234', '1,234.00'], ['$1,234.50', '1.234,50 $'], ['$1,234.5', '$1234.50'], ['1 234,50 €', '€1.234,50'], ["CHF 1'234.50", '1234.50 CHF'], ['$1,234,567.89', '1.234.567,89 $'], ['0.99', '$0.99'], ['19.99', '$19.99'],
  // Not clear, but word for word the same.
  ['1.234', '1.234'], ['$19.99 / 2', '$19.99  / 2'], ['$.99', '$.99'], ['gift', ' gift '],
] as const;
const OTHER = [
  ['1.234', '1234'], ['1,234', '1234'], ['1.234', '1.23'], ['1,234', '1.234'], ['$1,234.5', '$1'], ['$.99', '$99'], ['$.99', '$0.99'], ['$19.99 / 2', '$19.99 / 3'], ['$19.99 / 2', '$19.99'], ['2 x 19.99', '19.99'],
  ['19.99 24.99', '19.99'], ['19.99 each', '19.99'], ['about $20', '$20'], ['-19.99', '19.99'], ['$19.99', '€19.99'], ['19.99 CAD', '$19.99'], ['$19.99 EUR', '$19.99'], ['$$19.99', '$19.99'], ['19.999', '20.00'], ['12,34.50', '1234.50'],
  ['1,2345.00', '12345.00'], ['1,234.567', '1234.57'], ['1.234.50', '1234.50'], ['1,234,50', '1234.50'], ['1,234.567,89', '1234567.89'], ['19.', '19'], ['19.99', '20'], ['gift', 'free'], ['', '0'], ['$', '€'], ['kr 199', '199'], ["1 234'567.89", '1234567.89'],
] as const;

describe('two prices', () => {
  it.each(SAME)('%j and %j are the same', (a, b) => { expect([samePrice(a, b), samePrice(b, a)]).toEqual([true, true]); });
  it.each(OTHER)('%j and %j are not', (a, b) => { expect([samePrice(a, b), samePrice(b, a)]).toEqual([false, false]); });
  it('take the currency of the other only when both are clear', () => {
    expect([withSign('19.99', '$19.99'), withSign('40.00', '€20,00'), withSign('19.99', '19,99 EUR'), withSign('€5', '$5'), withSign('1.234', '$1234'), withSign('19.99', '$19.99 / 2')]).toEqual(['$19.99', '€40.00', '19.99 EUR', '€5', '1.234', '19.99']);
  });
  it('that are missing speak against nothing', () => { expect(samePurchase({ price: '', bought: '', shop: '' }, { price: '$.99', bought: '', shop: '' })).toBe(true); });
  it('join only with the same cents and currency, as another reader works them out', () => {
    /** Letter by letter, without a pattern for the whole. Null: not clear. */
    const read = (text: string): { cents: bigint; money: string } | null => {
      let t = text.trim().toUpperCase(), money = '', signs = 0;
      for (const [code, m] of [['US$', 'D'], ['USD', 'D'], ['EUR', 'E'], ['GBP', 'P'], ['CAD', 'C'], ['AUD', 'A'], ['CHF', 'F'], ['$', 'D'], ['€', 'E'], ['£', 'P']] as const) {
        if (t.startsWith(code)) { t = t.slice(code.length).trim(); money = m; signs++; }
        if (t.endsWith(code)) { t = t.slice(0, -code.length).trim(); money = m; signs++; }
      }
      const marks = [...t].filter((c) => c < '0' || c > '9'), runs = t.split(/[^0-9]/);
      if (signs > 1 || !t || runs.some((r) => !r) || marks.some((c) => !".,' ".includes(c))) return null;
      if (!marks.length) return { cents: BigInt(t) * 100n, money };
      const end = runs.pop()!, mark = marks.pop()!;
      if (end.length > 2 || ".,".indexOf(mark) < 0) return null;
      if (marks.length && (marks.some((c) => c !== marks[0]) || marks[0] === mark || runs[0]!.length > 3 || runs.slice(1).some((r) => r.length !== 3))) return null;
      return { cents: BigInt(runs.join('')) * 100n + BigInt(end.length === 1 ? end + '0' : end), money };
    };
    let seed = 11, joined = 0, apart = 0;
    const rnd = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor((seed / 2 ** 32) * n); }, one = <T,>(l: readonly T[]): T => l[rnd(l.length)]!;
    const written = (): string => {
      const n = one(['1', '12', '19', '99', '123', '1234', '1,234', '1.234', "1'234", '1 234', '12,34', '1,234,567', '1234567', '']), end = one(['', '', '.5', ',5', '.50', ',50', '.99', ',99', '.999', '.', '.00', ' / 2', ' / 3', ' 24.99', ' each']), s = one(['', '', '$', '€', 'USD ', 'US$', 'EUR ', '£', 'kr ', '-', '$$']), after = one(['', '', '', '', ' USD', '€', ' EUR', ' CAD']);
      return s + n + end + after;
    };
    const texts = Array.from({ length: 1200 }, written);
    for (const [i, a] of texts.entries()) for (const b of texts.slice(i + 1)) {
      const x = read(a), y = read(b), plain = (s: string): string => s.split(/\s/).filter(Boolean).join(' '), may = plain(a) === plain(b) || (!!x && !!y && x.cents === y.cents && (!x.money || !y.money || x.money === y.money)), is = samePrice(a, b);
      if (is !== may) throw new Error(`${JSON.stringify([a, b])}: ${is}, and the other reader says ${may}`);
      if (is && plain(a) !== plain(b)) joined++; else if (!is) apart++;
    }
    expect(joined).toBeGreaterThan(1000);
    expect(apart).toBeGreaterThan(1000);
  });
});
