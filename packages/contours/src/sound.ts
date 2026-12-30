/**
 * Outlines that run over themselves: drawn twice, crossing, or with a point given twice in a row.
 * They passed as artwork, and what was made of them was a little wider than drawn, or crossed again.
 * Sound outlines are returned as the same objects.
 */
import { normalize } from './clip';
import { validateRegions } from './validate';
import type { Region, Ring, Vec2 } from './types';

export interface SoundOutlines {
  regions: Region[];
  /** For each of `regions`, the number of the outline it came from. */
  of: number[];
  /** Where an outline crosses itself. One that was only drawn twice has no such place. */
  crossed: Vec2[];
}

const known = new WeakMap<Region[], SoundOutlines>();
const same = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1];
const once = (r: Ring): Ring => (r.some((p, i) => same(p, r[(i + 1) % r.length]!)) ? r.filter((p, i) => !same(p, r[(i + 1) % r.length]!)) : r);

export function soundOutlines(rs: Region[]): SoundOutlines {
  const had = known.get(rs);
  if (had) return had;
  const out: SoundOutlines = { regions: [], of: [], crossed: [] };
  let changed = false;
  rs.forEach((g, i) => {
    const outer = once(g.outer), holes = g.holes.map(once), tidy = outer !== g.outer || holes.some((h, k) => h !== g.holes[k]);
    const one = tidy ? { outer, holes: holes.filter((h) => h.length > 2) } : g, report = validateRegions([one]);
    out.crossed.push(...report.crossed);
    const made = report.crossings ? normalize([one]) : [one];
    if (made.length !== 1 || made[0] !== g) changed = true;
    for (const x of made) { out.regions.push(x); out.of.push(i); }
  });
  if (!changed) out.regions = rs;
  known.set(rs, out);
  return out;
}
