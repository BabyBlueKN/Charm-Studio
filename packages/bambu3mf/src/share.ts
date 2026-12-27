/**
 * The parts of a figure over two printers (W-65): both ready at about the same time, no printer with more colours than it has room for, and few colours that both need.
 */
export interface SharePart { /** On each of the printers, s; Infinity: it does not fit there. */ seconds: readonly [number, number]; colours: readonly number[] }
export interface ShareRules { /** What a colour to load is worth, s. */ loadSeconds: number; /** What the time of both together counts beside the longer one. */ sumShare: number; /** Up to so many parts every way is tried. */ exact: number }

/** How good a way is, the least the best. `at`: 0 or 1 for each part. */
export function shareCost(parts: readonly SharePart[], at: readonly number[], room: readonly [number, number], r: ShareRules): number {
  const time = [0, 0], has = [new Set<number>(), new Set<number>()];
  parts.forEach((p, i) => { const k = at[i]!; time[k]! += p.seconds[k]!; for (const c of p.colours) has[k]!.add(c); });
  const over = has.reduce((n, s, k) => n + Math.max(0, s.size - room[k]!), 0);
  // More colours than there is room for means changing rolls by hand: worse than any wait.
  return Math.max(...time) + r.sumShare * (time[0]! + time[1]!) + r.loadSeconds * (has[0]!.size + has[1]!.size) + over * 1e6;
}
/** Which printer each part goes to; null when one fits on neither. `room`: how many colours each holds at once. */
export function shareParts(parts: readonly SharePart[], room: readonly [number, number], r: ShareRules): number[] | null {
  if (parts.some((p) => !Number.isFinite(Math.min(...p.seconds)))) return null;
  const cost = (at: readonly number[]): number => shareCost(parts, at, room, r);
  if (parts.length <= r.exact) {
    let best: number[] = [], least = Infinity;
    for (let m = 0; m < 2 ** parts.length; m++) { const at = parts.map((_, i) => (m >> i) & 1), c = cost(at); if (c < least) { least = c; best = at; } }
    return best;
  }
  // The longest first, each where it is best; then one moved or two swapped as long as that helps.
  const at: number[] = parts.map((p) => (Number.isFinite(p.seconds[0]) ? 0 : 1)), done: number[] = [];
  for (const i of parts.map((_, k) => k).sort((a, b) => Math.min(...parts[b]!.seconds) - Math.min(...parts[a]!.seconds))) {
    done.push(i);
    const some = done.map((k) => parts[k]!), of = (k: number): number => shareCost(some, done.map((q) => (q === i ? k : at[q]!)), room, r);
    at[i] = of(0) <= of(1) ? 0 : 1;
  }
  for (let better = true; better;) {
    better = false;
    const tryIt = (...change: number[]): void => { const was = cost(at); for (const i of change) at[i] = 1 - at[i]!; if (cost(at) < was - 1e-6) better = true; else for (const i of change) at[i] = 1 - at[i]!; };
    for (let i = 0; i < at.length; i++) { tryIt(i); for (let j = i + 1; j < at.length; j++) if (at[i] !== at[j]) tryIt(i, j); }
  }
  return at;
}
