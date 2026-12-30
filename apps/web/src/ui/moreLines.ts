/**
 * The same words on more lines, for a cookie that would be large: the longest line is broken at the space that leaves the shortest
 * lines, until it is `share` of its length or has no space left. Breaks that are there stay. Null: nothing can be broken.
 */
export function onMoreLines(content: string, share: number): string | null {
  const lines = content.split('\n').map((l) => l.trim()), length = (l: string) => [...l.normalize('NFC')].length;
  const longest = () => lines.reduce((a, l, i) => (length(l) > length(lines[a]!) ? i : a), 0);
  const goal = length(lines[longest()]!) * share;
  let broken = false;
  for (;;) {
    const at = longest(), words = lines[at]!.split(/\s+/);
    if (words.length < 2 || (broken && length(lines[at]!) <= goal)) return broken ? lines.join('\n') : null;
    const ways = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')] as const);
    const size = (w: readonly [string, string]) => Math.max(length(w[0]), length(w[1]));
    lines.splice(at, 1, ...ways.reduce((a, w) => (size(w) < size(a) ? w : a)));
    broken = true;
  }
}
