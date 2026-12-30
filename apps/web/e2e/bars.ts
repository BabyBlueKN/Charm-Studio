/** Shapes of our own for the hints on changes of color, as the text of an OBJ file with colors. */
const COLORS = { red: '0.9 0.1 0.1', blue: '0.2 0.3 0.8', white: '0.95 0.95 0.95', green: '0.1 0.6 0.2' } as const;
export type BarColor = keyof typeof COLORS;
/**
 * Two bars of 64 x 23 x 24 mm over each other, held together at their left ends. `low`, `high`: the colors of each at its left end, in its left half and in its right one: two of
 * them are on every layer while it lies. A flat cut in the middle goes through the left end only. On its end one is just short enough not to be called top-heavy.
 */
export function bars(low: readonly [BarColor, BarColor, BarColor], high: readonly [BarColor, BarColor, BarColor]): string {
  const v: string[] = [], f: string[] = [], X = [-32, -20, 0, 32], Y = [0, 23, 24, 25, 48];
  const solid = (i: number, j: number): boolean => i >= 0 && i < 3 && j >= 0 && j < 4 && !(i > 0 && (j === 1 || j === 2));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
    if (!solid(i, j)) continue;
    const colour = COLORS[(j < 2 ? low : high)[i]!];
    const [a, b, c, d] = [X[i]!, X[i + 1]!, Y[j]!, Y[j + 1]!], quad = (...p: [number, number, number][]): void => { const o = v.length; for (const q of [p[0]!, p[1]!, p[2]!, p[0]!, p[2]!, p[3]!]) v.push(`v ${q.join(' ')} ${colour}`); f.push(`f ${o + 1} ${o + 2} ${o + 3}`, `f ${o + 4} ${o + 5} ${o + 6}`); };
    // Up is y in the file.
    quad([a, c, 12], [b, c, 12], [b, d, 12], [a, d, 12]);
    quad([b, c, -12], [a, c, -12], [a, d, -12], [b, d, -12]);
    if (!solid(i, j + 1)) quad([a, d, 12], [b, d, 12], [b, d, -12], [a, d, -12]);
    if (!solid(i, j - 1)) quad([a, c, -12], [b, c, -12], [b, c, 12], [a, c, 12]);
    if (!solid(i - 1, j)) quad([a, c, -12], [a, c, 12], [a, d, 12], [a, d, -12]);
    if (!solid(i + 1, j)) quad([b, c, 12], [b, c, -12], [b, d, -12], [b, d, 12]);
  }
  return [...v, ...f].join('\n');
}
