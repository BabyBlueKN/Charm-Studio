// Selected scores at 6b681347. Rounded to four decimals for the default
// comparison. --compare accepts full precision rows from --json instead.
const scores: [string, string, number, number, number, number, number, number][] = [
  ['doll-clean', 'pick', 0.1164, 1.5214, 85.7796, 17.2053, 17.2053, 28.626],
  ['doll-clean', 'rest', 0.2223, 5.4917, 67.9618, 1.7089, 1.7089, 28.626],
  ['doll-rough', 'pick', 0.5595, 2.9926, 27.4184, 36.6528, 85.4598, 29.859],
  ['doll-rough', 'rest', 0.5350, 8.6728, 26.8278, 74.9186, 22.4602, 29.859],
  ['braid-clean', 'pick', 0.1753, 1.3296, 80.4188, 0.0859, 0.0859, 15.859],
  ['braid-clean', 'rest', 0.1309, 2.0608, 87.7575, 23.6068, 23.6068, 15.859],
  ['braid-rough', 'pick', 0.7464, 3.7034, 17.3103, 35.5702, 38.9248, 15.750],
  ['braid-rough', 'rest', 0.7443, 13.9335, 14.2014, 107.6737, 57.0015, 15.750],
  ['turtle-clean', 'pick', 0.0201, 0.1169, 100, 1.6211, 1.6211, 58.859],
  ['turtle-clean', 'rest', 0.0342, 6.1728, 99.9880, 1.1413, 1.1413, 58.859],
  ['turtle-rough', 'pick', 0.4724, 1.3957, 17.7073, 105.5464, 82.0843, 68.407],
  ['turtle-rough', 'rest', 0.4736, 7.8828, 18.2618, 116.5828, 69.0257, 68.407],
];
export const keptScores = scores.map(([label, part, mean, worst, withinPct, neighbour, wrong, cpu]) =>
  ({ label, part, mean, worst, withinPct, neighbour, wrong, cpu }));
