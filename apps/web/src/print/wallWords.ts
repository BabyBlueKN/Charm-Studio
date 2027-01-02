/** `between`: for each part whether its outer wall prints between two inner ones. No reason is given where none does: overhangs, too few walls and support of ours all keep it from that. */
export function wallOrderWords(between: readonly boolean[]): string {
  const n = between.filter(Boolean).length;
  return !n ? 'Inner/outer' : n === between.length ? 'Inner/outer/inner' : `Inner/outer/inner for ${n} of ${between.length} parts`;
}
