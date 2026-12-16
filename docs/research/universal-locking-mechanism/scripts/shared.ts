/**
 * One cutter for several stamps: does the present lock land in the same place when only the artwork changes? Two stamps on one oval
 * backing, with the handle on each one's own balance point, as `stampLocks` in packages/kernel/src/occt/stampNodes.ts does it.
 * Writes data/shared-cutter.json. Bars stand in for the letters of a short and a long name.
 *
 *   TSX_TSCONFIG_PATH=docs/research/universal-locking-mechanism/scripts/tsconfig.json node --import tsx docs/research/universal-locking-mechanism/scripts/shared.ts
 */
import { writeFileSync } from 'node:fs';
import { balancePoint, cookieShape, placeLocks, rect, type Region } from '../../../../packages/contours/src/index';

const backing = cookieShape('oval', 80, 56);
const bars = (xs: number[], y: number, h: number): Region[] => xs.flatMap((x) => rect(x - 1.5, y - h / 2, x + 1.5, y + h / 2));
const border = bars([-30, 30], 0, 10);
const art: Record<string, Region[]> = {
  'even line': [...border, ...bars([-18, -12, -6, 0, 6, 12, 18], 0, 12)],
  'a longer line below': [...border, ...bars([-12, -6, 0], 8, 10), ...bars([-18, -12, -6, 0, 6, 12, 18], -10, 12)],
  'a heart on the left': [...border, rect(-24, -7, -12, 7), ...bars([0, 6, 12], 0, 12)],
};
const out = Object.entries(art).map(([name, detail]) => {
  const c = balancePoint(detail, backing, { mirror: false, mode: 'deboss' })!;
  return { name, handle: c.map((v) => +v.toFixed(2)), sites: placeLocks(backing, { handle: { center: c, diameterMm: 15 } }).sites!.map((s) => [+s.x.toFixed(2), +s.y.toFixed(2)]) };
});
const base = out[0]!.sites;
const rows = out.map((o) => ({ ...o, sitesMovedMm: o.sites.map((s) => +Math.min(...base.map((b) => Math.hypot(s[0]! - b[0]!, s[1]! - b[1]!))).toFixed(2)) }));
writeFileSync(new URL('../data/shared-cutter.json', import.meta.url), JSON.stringify({ note: 'Calculated with the program\'s own balancePoint and placeLocks. Gap in the present pin hole: about 0.1 mm a side.', rows }, null, 1) + '\n');
console.log(JSON.stringify(rows, null, 1));
