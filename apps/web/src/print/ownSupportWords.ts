/** What the Print page says of support of our own: how it comes off, what the thin ribs cost, and what to know before. */
import type { CradleSaid, LidBrim } from '@charm-studio/bambu3mf';
import { belowDefaults, holdDefaults } from '@charm-studio/defaults';

/** From this height against narrow width a support of ours may fall while it is printed: the bar a part itself is held to. */
const TALL = holdDefaults.lever.brimFrom;
/**
 * Whether the hollow support that stands under a part is offered for it: where it can be made and is not chosen yet. Also beside the smooth support,
 * chosen or made by itself: that one holds nothing, so a part that hangs and would tip over still needs the other.
 */
export const hollowOffered = (said: CradleSaid | undefined): boolean => !!said?.cradle && (!said.asked || !!said.lid) && !said.only;
/** What the smooth support that stands under a part does not reach, mm²: this much hangs over the part itself. Null: there is none under it, or it is only offered. */
export const lidLeft = (said: CradleSaid | undefined): number | null => (said?.lid && !said.lid.not && !said.lid.offered ? (said.lid.leftMm2 >= LEFT ? said.lid.leftMm2 : 0) : null);
/** Which support of ours one press gives a part, as `own_cradle` has it. The smooth one first, which lifts off: it came off well in a print, where the hollow one did not. `tips`: the part would tip over, and only the hollow one holds such a part. */
export const offeredFor = (said: CradleSaid | undefined, tips: boolean): '1' | '5' | null => (!tips && said?.can && !said.asked && !said.only && lidLeft(said) === null && !said.lid?.not ? '1' : hollowOffered(said) ? '5' : null);
/** Which brim part and support got, and why, in one short sentence: the app decides it by how the part stands by itself. */
export function brimWords(brim: LidBrim | undefined): string {
  if (!brim) return '';
  if (brim.how === 'one') return brim.wider ? 'One brim round part and support: apart they would stand less wide.' : brim.bare ? 'A brim round the support, clear of the face that shows: hardly any of it touches the part.' : brim.clear ? 'One brim round part and support, clear of the face that shows: the part alone could come off the plate.' : 'One brim round part and support: the part alone could come off the plate.';
  return `The part stands by itself: ${brim.own && brim.pieces ? 'part and support each have their own brim' : brim.own ? 'its brim keeps clear of the support' : brim.pieces ? 'only the support has a brim' : 'no brim'}.`;
}
/** The smooth support that lifts off: one line, and only what a person has to know more. */
export function lidWords({ lid, red }: CradleSaid): string {
  if (!lid) return '';
  if (lid.not) return red ? 'Painted red where it would stand, so it has no support.' : 'Nothing can stand below what hangs here, so it has no support. Lay it another way or cut it.';
  const left = Math.round(lid.leftMm2), other = lid.other ? ` ${lid.kind === 'legs' ? 'As a closed block' : 'On thin walls'}: ${cost(lid.other)}.` : '';
  // It would add hours: said with its time and left off, and what it would not reach.
  if (lid.offered) return [`Smooth support would add ${cost(lid)}${lid.kind === 'legs' ? ', on thin walls' : ''}, so it is not made by itself. Tick to use it.`, ...(left >= 1 ? [`${left} mm² hang over the part itself and would still have nothing below.`] : [])].join(' ');
  return [
    `${lid.kind === 'legs' ? 'Smooth support on thin walls' : 'Smooth support'}, made to lift off: ${cost(lid)}.${other}`,
    ...(lid.brim ? [brimWords(lid.brim)] : []),
    ...(left >= LEFT ? [`${left} mm² hang over the part itself and have nothing below: lay it another way or cut it.`] : []),
    ...(lid.layers ? ['Its layers change in height, so the room below it is not one layer everywhere.'] : []),
    ...(lid.lever >= TALL ? ['The support is tall and narrow: watch this print.'] : []),
    ...(red ? ['Keeps off where you painted it red.'] : []),
  ].join(' ');
}
/** Less than this left without support is not said. */
const LEFT = belowDefaults.saidFromMm2;
/** How it comes off, and what else to know, in one line each. */
export function comesOff(said: CradleSaid): string {
  const { asked, made, small, only, idle, red, alone, lid } = said;
  if (lid) return lidWords(said);
  if (only) return 'Leans. A thin rib beside it could keep it from tipping.';
  if (!asked) return 'Hangs. Smooth support could go below it.';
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
