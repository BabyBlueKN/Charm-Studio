/** `between`: for each part whether its outer wall prints between two inner ones. `fine`: the profile is one that looks for such parts. */
export function wallOrderWords(between: readonly boolean[], fine: boolean): string {
  const n = between.filter(Boolean).length;
  if (!n) return fine && between.length ? `Inner/outer, as ${between.length > 1 ? 'every part has' : 'it has'} overhangs` : 'Inner/outer';
  return n === between.length ? 'Inner/outer/inner' : `Inner/outer/inner for ${n} of ${between.length} parts`;
}
