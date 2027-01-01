import { expect, test } from 'vitest';
import { roomWords, wayWords } from './roomWords';

const names = { part: 'Hair', goesIn: 'Head' }, stands = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1], gap = { rimMm: 0.15, roomMm: 0.25 };
test('the gaps and the way out are told, as the part stands on the plate', () => {
  expect(roomWords({ way: [0, -1, 0], gap, why: null, thin: false }, names, stands)).toEqual({ caught: false, tight: false, text: '“Hair” has room for “Head”: 0.15 mm at the edge, up to 0.25 mm where it is hidden. It comes out to the front.' });
  // Lying on its back: what was up is at the back now.
  expect(roomWords({ way: [0, 0, 1], gap, why: null, thin: false }, names, [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]).text).toMatch(/It comes out to the back\.$/);
  expect(['to the left', 'to the right', 'to the front', 'to the back', 'downward', 'upward']).toEqual(([[-1, 0, 0], [0.9, 0.1, 0.3], [0, -1, 0], [0, 1, 0.2], [0, 0, -1], [0.3, 0, 0.9]] as [number, number, number][]).map(wayWords));
});
test('it is said when it cannot be put in any more, and when there is no gap', () => {
  expect(roomWords({ way: null, gap, why: null, thin: false }, names, stands)).toMatchObject({ caught: true, text: expect.stringMatching(/^“Head” can no longer be put into “Hair”: the opening is narrower/) });
  expect(roomWords({ way: [0, 0, 1], gap: null, why: 'thin', thin: false }, names, stands).text).toContain('the wall is too thin for a gap. It may be tight. It comes out upward.');
  const tight = roomWords({ way: [0, 0, 1], gap, why: null, thin: true }, names, stands);
  expect(tight).toMatchObject({ caught: false, tight: true });
  expect(tight.text).toContain('where it is hidden. But they still touch where the wall is thin, so it may be tight. It comes out upward.');
});
