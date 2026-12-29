/** What the Print page says of support of our own: how it comes off, what the thin ribs cost, and what to know before. */
import type { CradleSaid } from '@charm-studio/bambu3mf';

/** How it comes off, and what else to know, in one line each. */
export function comesOff({ asked, made, small, only, idle, red, alone }: CradleSaid): string {
  if (only) return 'Leans. A thin rib beside it could keep it from tipping.';
  if (!asked) return 'Leans or hangs. Ours could hold it.';
  if (red && !made) return 'Painted red where ours would touch, so it gets none of ours.';
  if (idle) return idle === 'foot' ? 'Nothing hidden hangs, so ours does nothing here. It gets a wide foot and a brim instead.' : 'Nothing hidden hangs, so ours does nothing here.';
  if (!made) return 'No room for ours without touching what shows.';
  const { necks, touches, sure, slicerToo } = made, tips = `${touches} ${touches === 1 ? 'tip' : 'tips'}`;
  return [
    ...(small ? ['Very hard to take off such a small part. It stays because it was chosen.'] : []),
    necks ? `Touches at ${necks} small ${necks === 1 ? 'place' : 'places'}. Lift it off.` : touches ? 'Pull it away sideways.' : 'Lift it off.',
    ...(touches ? [`Touches a face that shows with ${tips}, as it would tip over without.`] : []),
    ...(sure ? [] : ['May let go early: watch this print.']),
    ...(red ? ['Keeps off where you painted it red.'] : []),
    ...(slicerToo ? [alone ? NO_MORE : 'Bambu Studio supports the rest.'] : []),
  ].join(' ');
}
/** Where the slicer makes none. */
const NO_MORE = 'What it does not reach has no support.';
export const cost = (c: { grams: number; minutes: number }): string => `about ${c.grams.toFixed(1)} g, ${Math.max(1, Math.round(c.minutes))} min`;
/** What the thin ribs cost beside the slicer's support, or why there are none. */
export function ribWords({ leans, ...said }: CradleSaid, better: boolean | null): string {
  // Without the rib a part like this may fall over: said first.
  return `${leans === 'red' ? 'It leans, and it is painted red where a rib would keep it from tipping. Clear some of the red there, or lay it another way. ' : leans ? 'It leans, and a rib could only touch a face that shows, so nothing keeps it from tipping. Lay it another way, or paint green where a rib may touch. ' : ''}${ribsSay(said, better)}`;
}
function ribsSay({ fan, stay, only, red, alone }: CradleSaid, better: boolean | null): string {
  const tried = better ? 'Came off better in your test.' : better === false ? 'Did not come off better in your test.' : 'Not printed yet.';
  const beside = stay ? `One thin rib beside it against tipping, about ${stay.grams.toFixed(1)} g, touches at ${stay.nubs} ${stay.nubs === 1 ? 'point' : 'points'}.` : '';
  if (!fan && stay) return `${beside} ${tried}`;
  if (!fan && only) return `One thin rib on the side it leans to. ${tried}`;
  if (red && (!fan || fan.not === 'no-room') && !stay) return 'Painted red where they would reach, so there are none.';
  if (!fan) return `Stop one empty layer below the part. ${tried}`;
  if (fan.not === 'no-room') return [beside, `They do not reach enough of it. ${alone ? 'So it has no support.' : 'Bambu Studio supports it.'}`].filter(Boolean).join(' ');
  if (fan.not === 'tall') return [beside, `One thin line would have to stand too high here. ${alone ? 'So it has no support.' : 'Bambu Studio supports it.'}`].filter(Boolean).join(' ');
  const words = `${beside && `${beside} `}Ribs ${cost(fan)}, on ${Math.round(fan.footMm2)} mm² of the plate. Bambu Studio at least ${cost(fan.slicer).slice(6)}, on ${Math.round(fan.slicer.footMm2)} mm².`;
  return fan.not ? `${words} So Bambu Studio supports it.` : `${words}${fan.points ? ` ${fan.points} small points touch it.` : ''}${fan.slicerToo ? ` ${alone ? NO_MORE : 'Bambu Studio supports the rest.'}` : ''} ${tried}`;
}
