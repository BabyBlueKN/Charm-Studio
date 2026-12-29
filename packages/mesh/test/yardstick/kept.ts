// Selected scores at cf9e03bd with the corrected groove and ring measurements.
// --compare accepts full precision rows from --json instead.
const scores: [string, string, number, number, number, number, number, number, number][] = [
  ['doll-clean', 'pick', 0.1164, 1.5214, 85.7796, 17.2053, 17.2053, 0, 0],
  ['doll-clean', 'rest', 0.2213, 1.2441, 68.1343, 1.7089, 1.7089, 9, 0.835],
  ['doll-rough', 'pick', 0.4966, 3.221, 33.8637, 36.6528, 85.4598, 5, 0.8287],
  ['doll-rough', 'rest', 0.5168, 3.3573, 33.7165, 74.9186, 22.4602, 7, 0.467],
  ['braid-clean', 'pick', 0.1753, 1.3296, 80.4188, 0.0859, 0.0859, 0, 0],
  ['braid-clean', 'rest', 0.1307, 1.1451, 87.7759, 23.6068, 23.6068, 4, 0.0507],
  ['braid-rough', 'pick', 0.4592, 2.894, 29.2032, 35.5702, 38.9248, 0, 0],
  ['braid-rough', 'rest', 0.4511, 2.8727, 29.6809, 107.6737, 57.0015, 11, 0.9971],
  ['turtle-clean', 'pick', 0.0201, 0.1169, 100, 1.6211, 1.6211, 0, 0],
  ['turtle-clean', 'rest', 0.0339, 0.1268, 100, 1.1413, 1.1413, 6, 0.0366],
  ['turtle-rough', 'pick', 0.3336, 1.6601, 38.6164, 105.5464, 82.0843, 0, 0],
  ['turtle-rough', 'rest', 0.3329, 1.6812, 39.2316, 116.5828, 69.0257, 5, 0.0316],
];
export const keptScores = scores.map(([label, part, mean, worst, withinPct, neighbour, wrong, specks, longestSpeckMm]) =>
  ({ label, part, mean, worst, withinPct, neighbour, wrong, specks, longestSpeckMm }));

export type Row = Record<string, number | string | boolean | null>;

export function scoreDelta(row: Row, old?: Row): Row {
  const delta: Row = { label: row.label!, part: row.part ?? '-' };
  if (!old) return { ...delta, status: 'unmatched' };
  if ('mean' in row && (!('specks' in old) || 'grooveMean' in old)) return { ...delta, status: 'incompatible yardstick' };
  for (const [k, x] of Object.entries(row)) {
    if (k === 'cpu' || !(k in old)) continue;
    const y = old[k];
    if (typeof x === 'number' && typeof y === 'number') delta[k] = x - y;
    else if (x !== y) delta[k] = String(y) + ' -> ' + String(x);
  }
  return delta;
}
