/** What "Position for me" says of each part, in plain words. */
import { positionDefaults, tiltDefaults } from '@charm-studio/defaults';
import type { Lying } from '../export/position';
import type { Hanging, TiltOffer } from '../export/tilted';

export type Light = 'green' | 'yellow' | 'red';
/** What was added to a part since: a joined foot, thin fins of ours beside it (`short`: they were asked for, but with the layers of this print they would not hold it, so none are made), support of ours, or support of Bambu Studio whose top layers are made to come off. `smooth`: the smooth support stands below all that hangs; `partly`: some of it hangs over the part itself, where nothing can stand. */
export type Helped = 'foot' | 'fins' | 'short' | 'ours' | 'contact' | 'smooth' | 'partly' | null;
/**
 * Which of them counts for a part that lies so. Fins are for one that stands on its edge, or that would fall: laid another way it may have a joined foot, and what was once chosen about
 * fins says nothing then. `fins`: they are made; `asked`: they were asked for, and the plates are drawn.
 `left`: what the smooth support does not reach, mm², null without one. It holds up what hangs, but no part that would tip over.
 */
export const helpedBy = (stands: Lying['stands'], has: { ours: boolean; contact: boolean; fins: boolean; asked: boolean; foot: boolean; left: number | null }): Helped =>
  has.ours ? 'ours' : has.contact ? 'contact' : (stands === 'held' || stands === 'stands') && has.left !== null ? (has.left > 0 ? 'partly' : 'smooth') : (stands === 'fins' || stands === 'falls') && has.fins ? 'fins' : stands === 'fins' && has.asked ? 'short' : has.foot ? 'foot' : null;
/** What such layers are for: something of it hangs, in sight or in the air, and no way of lying helps. */
export const wantsContact = ({ stands, seenMm2, spotsMm2 }: Pick<Lying, 'stands' | 'seenMm2' | 'spotsMm2'>): boolean => stands === 'held' || !!spotsMm2 || (stands === 'stands' && seenMm2 > positionDefaults.roughMm2);
/** Whether a joined foot is offered: a usual one, or one made wider. */
export const wantsFoot = ({ stands, wideFoot }: Pick<Lying, 'stands' | 'wideFoot'>): boolean => stands === 'foot' || !!wideFoot;
/** Whether support of ours is offered: not where only skin hangs. */
export const wantsOurs = ({ stands, spotsMm2 }: Pick<Lying, 'stands' | 'spotsMm2'>): boolean => stands === 'held' || stands === 'falls' || !!spotsMm2;
/** Never by color alone: each has its word. */
export function lightOf({ stands, why, seenMm2, spotsMm2, wideFoot, propped }: Pick<Lying, 'stands' | 'why' | 'seenMm2' | 'spotsMm2' | 'wideFoot' | 'propped'>, helped: Helped): { light: Light; word: string } {
  if (helped === 'contact' && wantsContact({ stands, seenMm2, ...(spotsMm2 && { spotsMm2 }) })) return { light: 'yellow', word: 'On contact layers' };
  if ((helped === 'smooth' || helped === 'partly') && wantsContact({ stands, seenMm2, ...(spotsMm2 && { spotsMm2 }) })) return helped === 'smooth' ? { light: 'green', word: 'Good, on smooth support' } : { light: 'yellow', word: 'On smooth support' };
  // Support of ours stands below it though it would print without: that is said too.
  if (helped === 'smooth' && propped && stands === 'stands') return { light: 'green', word: 'Good, on smooth support' };
  const rough = seenMm2 > positionDefaults.roughMm2 ? { light: 'yellow' as const, word: 'Rough below' } : null;
  if (helped === 'ours' && (stands !== 'stands' || spotsMm2)) return { light: 'yellow', word: 'On our support' };
  if (stands === 'stands') return rough ?? (spotsMm2 ? { light: 'yellow', word: 'Small spots hang' } : { light: 'green', word: 'Good' });
  // They hold by the sums only: no print has shown it. Where the sums say no, it is as if it stood alone.
  if (stands === 'fins' && helped === 'short') return { light: 'red', word: 'May fall over' };
  if (stands === 'fins' || helped === 'fins') return { light: 'yellow', word: helped === 'fins' ? 'On fins' : 'Needs fins' };
  // A foot under a tip helps, but what it holds is still little.
  if (stands === 'foot') return helped !== 'foot' ? { light: 'yellow', word: 'Needs a foot' } : why === 'tip' ? { light: 'yellow', word: 'On little, with a foot' } : rough ?? { light: 'green', word: 'Good, with a foot' };
  if (wideFoot) return { light: 'yellow', word: helped === 'foot' ? 'On a wide foot' : 'Needs a wide foot' };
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
export const lieWords = (l: Lying, len: (mm: number) => string): string => [`${sideWords(l.down)} on ${mm2(l.touchMm2 ?? l.footMm2)}`, `${len(l.heightMm)} high`, ...(l.seenMm2 >= 1 ? [`${mm2(l.seenMm2)} of what you see hangs`] : [])].join(', ');
/** Of a part that was turned so that no support has to stand below it: that, and what it costs, for a higher part takes longer. */
export const freedWords = ({ turned, was, lies }: { turned: boolean; was: Pick<Lying, 'propped' | 'heightMm'>; lies: Pick<Lying, 'propped' | 'heightMm' | 'stands'> }, len: (mm: number) => string): string | null =>
  !turned || !was.propped || lies.propped || (lies.stands !== 'stands' && lies.stands !== 'foot') ? null : `Turned so that it needs no support${lies.heightMm - was.heightMm >= 1 ? `; ${len(lies.heightMm - was.heightMm)} higher than before` : ''}.`;
const BEFORE: Record<Lying['stands'], string> = { stands: 'is less steady', foot: 'needs a foot', fins: 'stands only on fins', held: 'needs our support', falls: 'may fall over' };
/** Why it does not print by itself, or not cleanly. Null: it does. `before`: as it lay before it would come out much cleaner, with support of ours. */
export function troubleWords({ stands, why, air, ceilingMm2, outMm, heightMm, seenMm2, spotsMm2, wideFoot }: Pick<Lying, 'stands' | 'why' | 'air' | 'ceilingMm2' | 'outMm' | 'heightMm' | 'seenMm2' | 'spotsMm2' | 'wideFoot'>, len: (mm: number) => string, /** How it stood before, where it came out cleaner that way. */ before: Pick<Lying, 'stands'> | null = null, helped: Helped = null, /** What the smooth support does not reach. */ leftMm2 = 0): string | null {
  if (!before && helped === 'partly' && (stands === 'held' || stands === 'stands')) return `Smooth support stands below what hangs. ${mm2(leftMm2)} ${Math.round(leftMm2) === 1 ? 'hangs' : 'hang'} over the part itself, where none can stand, and may come out rough.`;
  const rough = before ? `What hangs comes out rough. As it lay before it comes out cleaner, but ${BEFORE[before.stands]}.` : seenMm2 > positionDefaults.roughMm2 ? 'What hangs comes out rough; no better side was found.' : null;
  if (stands === 'stands') return [spotsMm2 && `${air.length === 1 ? 'One small piece begins' : `${air.length} small pieces begin`} in the air, ${mm2(spotsMm2)} ${air.length === 1 ? 'wide' : 'in all'}: a little rough there, but it stands well.`, rough].filter(Boolean).join(' ') || null;
  if (stands === 'foot') return [helped !== 'foot' && (why === 'tip' ? 'It stands on little.' : 'It is top-heavy.'), rough].filter(Boolean).join(' ') || null;
  if (stands === 'fins' && helped === 'short') return ['It stands on its edge, tall on little. With the layers chosen here thin fins do not hold it, so none are made.', rough].filter(Boolean).join(' ');
  // Before they are made they hold nothing yet.
  if (stands === 'fins') return [`It stands on its edge, tall on little. Thin fins beside it ${helped === 'fins' ? 'hold it; bend them off after printing.' : 'would hold it.'} Not proven by a print.`, rough].filter(Boolean).join(' ');
  if (helped === 'fins') return 'It is tall on little. Thin fins beside it hold it; bend them off after printing. Not proven by a print.';
  if (stands === 'held') return air.length ? `${air.length === 1 ? 'One piece begins' : `${air.length} pieces begin`} in the air.` : ceilingMm2 <= positionDefaults.hangMm2 && outMm > positionDefaults.outMm ? `A piece of it sticks out ${len(outMm)} over nothing.` : `A ceiling of ${mm2(ceilingMm2)} hangs over nothing.`;
  if (wideFoot) return [helped === 'foot' ? 'It is tall on little, so its foot is made wider and thicker. Not proven by a print.' : `${len(heightMm)} is tall for what it stands on. A wide joined foot holds it by the sums; not proven by a print.`, rough].filter(Boolean).join(' ');
  return `On no side does it stand by itself: ${why === 'tip' ? 'only on a tip' : why === 'neck' ? 'a thin neck carries it' : `${len(heightMm)} is too tall for its foot`}.`;
}
/** Of a figure that may be tilted: what that gives, and once it is, how it stands. As a share: how much hangs is counted by its layers here, not at one angle as in the line above it. */
export function tiltWords({ deg, way, now, then }: Pick<TiltOffer, 'deg' | 'way' | 'now' | 'then'>): { offer: string; now: string; stands: string } {
  // At its face where that is what gains, else on the whole figure.
  const left = (k: keyof Hanging): number => (now[k] ? then[k] / now[k] : 1), face = now.face - then.face >= tiltDefaults.gainMm2 && left('face') <= left('all'), share = Math.round(20 * left(face ? 'face' : 'all')) * 5;
  const gain = `${share < 5 ? 'almost nothing' : `about ${share} % as much`} hangs${face ? ' at its face' : ''}`, worse = then.all - now.all >= tiltDefaults.gainMm2 ? ', a little more elsewhere' : '';
  return { offer: `Tilted ${way} ${deg}°, ${gain}${worse}. It then stands on a wide foot.`, now: `${way === 'back' ? 'Back' : 'Forward'} ${deg}°, ${gain}${worse}`, stands: 'It stands on a wide foot under it that only touches it. Not proven by a print.' };
}
/** What the button did, in one line. `look`: how many are listed as not good, so that the line and the list below it say the same. */
export function doneWords(parts: readonly { turned: boolean; lies: Pick<Lying, 'stands'> }[], look: number): string {
  const turned = parts.filter((p) => p.turned).length, alone = parts.every((p) => p.lies.stands === 'stands'), n = parts.length;
  const did = n === 1 ? (turned ? 'Turned.' : 'It lies well already.') : turned ? `${turned} of ${n} parts turned.` : 'No part had to be turned.';
  return n === 1 && look && !turned ? 'No other way is better.' : `${did}${n > 1 ? (look ? ` ${look} ${look === 1 ? 'needs' : 'need'} a look.` : alone ? ' All stand by themselves.' : '') : ''}`;
}
