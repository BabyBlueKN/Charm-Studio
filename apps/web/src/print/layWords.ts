/** What "Position for me" says of each part, in plain words. */
import type { Lying } from '../export/position';

export type Light = 'green' | 'yellow' | 'red';
/** What was added to a part since: a joined foot, or support of ours. */
export type Helped = 'foot' | 'ours' | null;
/** Never by color alone: each has its word. */
export function lightOf({ stands, why }: Pick<Lying, 'stands' | 'why'>, helped: Helped): { light: Light; word: string } {
  if (stands === 'stands') return { light: 'green', word: 'Good' };
  if (helped === 'ours') return { light: 'yellow', word: 'On our support' };
  // A foot under a tip helps, but what it holds is still little.
  if (stands === 'foot') return helped !== 'foot' ? { light: 'yellow', word: 'Needs a foot' } : why === 'tip' ? { light: 'yellow', word: 'On little, with a foot' } : { light: 'green', word: 'Good, with a foot' };
  return stands === 'held' ? { light: 'yellow', word: 'Needs support' } : { light: 'red', word: 'May fall over' };
}
/** Which side of the figure is down. Its front looks to -Y. */
export function sideWords([x, y, z]: readonly [number, number, number]): string {
  if (z < -0.9) return 'Upright';
  if (z > 0.9) return 'Upside down';
  const side = Math.abs(x) > Math.abs(y) ? 'on its side' : y > 0 ? 'on its back' : 'on its front';
  return Math.abs(z) < 0.5 ? `Lies ${side}` : z < 0 ? 'Tilted' : 'Tilted, upside down';
}
const mm2 = (v: number): string => (v < 1 ? 'less than 1 mm²' : `${Math.round(v)} mm²`);
export const lieWords = (l: Lying, len: (mm: number) => string): string => [`${sideWords(l.down)} on ${mm2(l.footMm2)}`, `${len(l.heightMm)} high`, ...(l.seenMm2 >= 1 ? [`${mm2(l.seenMm2)} of what you see hangs`] : [])].join(', ');
/** Why it does not print by itself. Null: it does. */
export function troubleWords({ stands, why, air, ceilingMm2, heightMm }: Pick<Lying, 'stands' | 'why' | 'air' | 'ceilingMm2' | 'heightMm'>, len: (mm: number) => string): string | null {
  if (stands === 'stands') return null;
  if (stands === 'foot') return why === 'tip' ? 'It stands on little.' : 'It is top-heavy.';
  if (stands === 'held') return air.length ? `${air.length === 1 ? 'One piece begins' : `${air.length} pieces begin`} in the air.` : `A ceiling of ${mm2(ceilingMm2)} hangs over nothing.`;
  return `On no side does it stand by itself: ${why === 'tip' ? 'only on a tip' : why === 'neck' ? 'a thin neck carries it' : `${len(heightMm)} is too tall for its foot`}.`;
}
/** What the button did, in one line. */
export function doneWords(parts: readonly { turned: boolean; lies: Pick<Lying, 'stands'> }[]): string {
  const turned = parts.filter((p) => p.turned).length, bad = parts.filter((p) => p.lies.stands !== 'stands').length, n = parts.length;
  const did = n === 1 ? (turned ? 'Turned.' : 'It lies well already.') : turned ? `${turned} of ${n} parts turned.` : 'No part had to be turned.';
  return n === 1 && bad && !turned ? 'No other way is better.' : `${did}${n > 1 ? (bad ? ` ${bad} ${bad === 1 ? 'needs' : 'need'} a look.` : ' All stand by themselves.') : ''}`;
}
