import { expect, it } from 'vitest';
import { wasWords } from './asWas';

const at = (min: number, grams = 100, plates = 4) => ({ seconds: 60 * min, grams, plates }), printers = ['P1S', 'A1'] as const;
it('says what the file took, what it takes here, and what each change costs', () => {
  const r = wasWords({ was: at(200), printer: at(230), size: at(160, 70) }, at(150, 68, 1), { printers, percent: 83.33, thinTops: true });
  expect([r.was, r.now]).toEqual(['≈ 3 h 20 min, ≈ 100 g, 4 plates, P1S', '≈ 2 h 30 min, ≈ 68 g, 1 plate, A1']);
  expect(r.why).toEqual(['The A1 instead of the P1S: ≈ 30 min more.', '83.3 % of its size: ≈ 1 h 10 min less.', 'Smoother tops, and its parts put together by color: ≈ 10 min less.']);
});
it('leaves out what did not change', () => {
  expect(wasWords({ was: at(200) }, at(201), { printers: ['A1', 'A1'], percent: 100, thinTops: false }).why).toEqual(['Its parts put together by color: about the same time.']);
});
