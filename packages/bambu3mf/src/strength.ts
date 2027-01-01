/**
 * The least plastic in the parts of a figure or model, whichever profile is chosen (owner, 2027-01-01: "way too thin, I could easily crush it"). Most of
 * Bambu Lab's own profiles draw two walls, some with fewer solid layers. What a person sets goes first; a profile that has more keeps it. Cookie cutters have their standard.
 */
import { figureStrengthDefaults } from '@charm-studio/defaults';
import type { Mesh } from './writer';

type Values = Record<string, string | string[]>;
const first = (v: string | string[] | undefined): string => String([v ?? ''].flat()[0]);

/** So many walls are as thick as they have to be: the one outside and those inside have lines of their own width. */
export function leastWalls(s: Readonly<Values>): number {
  const outer = Number(first(s.outer_wall_line_width)) || 0.42, inner = Number(first(s.inner_wall_line_width)) || outer;
  return 1 + Math.max(0, Math.ceil((figureStrengthDefaults.wallMm - outer) / inner - 1e-6));
}
/** What has to be said over these settings so that a part is not weaker than the least. */
export function strongEnough(s: Readonly<Values>): Record<string, string> {
  const D = figureStrengthDefaults, out: Record<string, string> = {}, walls = leastWalls(s);
  const least = (key: string, of: number, unit = ''): void => { if (!(Number.parseFloat(first(s[key])) >= of)) out[key] = `${of}${unit}`; };
  least('wall_loops', walls);
  least('sparse_infill_density', D.fillPercent, '%');
  least('top_shell_layers', D.topLayers);
  least('top_shell_thickness', D.topMm);
  least('bottom_shell_layers', D.bottomLayers);
  least('bottom_shell_thickness', D.bottomMm);
  if (!(D.patterns as readonly string[]).includes(first(s.sparse_infill_pattern))) out.sparse_infill_pattern = D.pattern;
  // A profile that says nothing of it has it on.
  const upright = first(s.ensure_vertical_shell_thickness);
  if (upright && upright !== 'enabled') out.ensure_vertical_shell_thickness = 'enabled';
  return out;
}

const known = new WeakMap<ArrayLike<number>, boolean>();
/** An arm, a leg, a hand or a peg by itself: thin all over, however it lies. A round bar counts as thick as it is, a ball as two thirds of it, a plate as twice. */
export function isThin({ positions: p, indices: t }: Pick<Mesh, 'positions' | 'indices'>): boolean {
  const had = known.get(p);
  if (had !== undefined) return had;
  let mm3 = 0, mm2 = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [3 * t[i]!, 3 * t[i + 1]!, 3 * t[i + 2]!], at = (k: number, n: number): number => p[k + n]! - p[n]!;
    const ux = at(b, 0) - at(a, 0), uy = at(b, 1) - at(a, 1), uz = at(b, 2) - at(a, 2), vx = at(c, 0) - at(a, 0), vy = at(c, 1) - at(a, 1), vz = at(c, 2) - at(a, 2);
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    mm3 += (at(a, 0) * x + at(a, 1) * y + at(a, 2) * z) / 6;
    mm2 += Math.hypot(x, y, z) / 2;
  }
  const thin = mm2 > 0 && (4 * Math.abs(mm3)) / mm2 <= figureStrengthDefaults.thin.mm;
  known.set(p, thin);
  return thin;
}
