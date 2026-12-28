/**
 * Which colours of a model meet, on one part or where two parts sit against each other. Two alike colours that meet are told apart by their
 * colour alone, so they must never be printed as one; on two places far apart nobody misses the difference.
 */
export interface Tinted { positions: ArrayLike<number>; indices: ArrayLike<number>; /** The colour of each triangle, from 0; below 0: none, as on the face of a cut. */ of: ArrayLike<number> }
export interface Meeting { /** Pairs of colours, the smaller number first. */ colours: [number, number][]; /** Pairs of parts whose surfaces meet, whatever their colours. */ parts: [number, number][] }

/** Half of the cells round one: each two neighbours are looked at once. */
const ROUND = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z] as const))).filter(([x, y, z]) => x > 0 || (!x && (y > 0 || (!y && z > 0))));
/** Cells to each side of the middle; one number for each cell. */
const FAR = 1 << 16, WIDE = 2 * FAR;

/**
 * `reachMm`: surfaces up to this far apart meet, as those of parts with room between them do; some up to nearly three times as far do too, which is the
 * safe side. `leastMm`: they do so over about this length, so that a stray speck does not count.
 */
export function coloursThatMeet(parts: readonly Tinted[], { reachMm, leastMm }: { reachMm: number; leastMm: number }): Meeting {
  // What is in each cell: numbers of part and colour as one.
  const cells = new Map<number, number[]>(), most = 1 + parts.reduce((m, { of }) => { for (let t = 0; t < of.length; t++) if (of[t]! > m) m = of[t]!; return m; }, 0), at = (x: number, y: number, z: number): number => ((x + FAR) * WIDE + (y + FAR)) * WIDE + (z + FAR);
  parts.forEach(({ positions: p, indices: x, of }, part) => {
    for (let t = 0; t < x.length / 3; t++) {
      if (of[t]! < 0) continue;
      const [a, b, c] = [3 * x[3 * t]!, 3 * x[3 * t + 1]!, 3 * x[3 * t + 2]!] as [number, number, number], what = part * most + of[t]!;
      const side = (i: number, j: number): number => Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!, p[i + 2]! - p[j + 2]!), n = Math.max(1, Math.ceil(Math.max(side(a, b), side(b, c), side(c, a)) / reachMm));
      let last = -1;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const u = i / n, v = j / n, w = 1 - u - v, key = at(...([0, 1, 2].map((k) => Math.floor((u * p[a + k]! + v * p[b + k]! + w * p[c + k]!) / reachMm)) as [number, number, number]));
        if (key === last) continue;
        last = key;
        const here = cells.get(key);
        if (!here) cells.set(key, [what]);
        else if (!here.includes(what)) here.push(what);
      }
    }
  });
  const colours = new Map<number, number>(), sides = new Map<number, number>(), total = Math.max(most, parts.length), least = Math.max(1, Math.round(leastMm / reachMm));
  const add = (to: Map<number, number>, a: number, b: number): void => { const key = Math.min(a, b) * total + Math.max(a, b); to.set(key, (to.get(key) ?? 0) + 1); };
  for (const [key, here] of cells) {
    const z = key % WIDE, y = Math.floor(key / WIDE) % WIDE, x = Math.floor(key / WIDE / WIDE), inks = new Set<number>(), on = new Set<number>();
    // Each cell counts once for each pair, however many of its neighbours have the other one.
    const meets = (a: number, b: number): void => {
      const ia = a % most, ib = b % most, pa = Math.floor(a / most), pb = Math.floor(b / most);
      if (ia !== ib) inks.add(Math.min(ia, ib) * total + Math.max(ia, ib));
      if (pa !== pb) on.add(Math.min(pa, pb) * total + Math.max(pa, pb));
    };
    here.forEach((a, i) => { for (const b of here.slice(i + 1)) meets(a, b); });
    for (const [dx, dy, dz] of ROUND) for (const b of cells.get(((x + dx) * WIDE + y + dy) * WIDE + z + dz) ?? []) for (const a of here) meets(a, b);
    for (const k of inks) add(colours, Math.floor(k / total), k % total);
    for (const k of on) add(sides, Math.floor(k / total), k % total);
  }
  const listed = (of: Map<number, number>): [number, number][] => [...of].filter(([, n]) => n >= least).map(([k]) => [Math.floor(k / total), k % total] as [number, number]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { colours: listed(colours), parts: listed(sides) };
}
