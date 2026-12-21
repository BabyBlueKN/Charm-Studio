/** Filling and connecting after a split, in words for the screen: the toast after it, and the line under each part. */
import type { ConnectorChoice } from './recipe';
import type { PartClean } from './worker';

export const CONNECTOR_NAMES: Record<ConnectorChoice, string> = { auto: 'Automatic', plug: 'Plug', bars: 'Rectangles', peg: 'Peg', none: 'None' };
const NO_CONNECTOR = { small: 'too small for one', 'no-room': 'no room behind it', held: 'held from all around', off: 'none was chosen', unsafe: 'it could not be made safely' } as const;
/** The second line of a part that was split off with a connector, or why it has none. */
export function connectorLine(c: PartClean): string {
  if (!c.connectors.length) return `No connector: ${NO_CONNECTOR[c.why ?? 'small']}${c.seat ? ' · flat seat to lie on' : ''}`;
  const names = [...new Set(c.connectors.map((k) => CONNECTOR_NAMES[k.kind]))].join(' and '), cm3 = (c.supportMm3 ?? 0) / 1000;
  // Only an estimate of nothing is called no support; a little is said as a little, and none known as that.
  return `${names} · ${c.supportMm3 === null ? 'support not estimated' : c.supportMm3 <= 0 ? 'stands on it with no support' : cm3 < 0.01 ? 'needs next to no support, under 0.01 cm³' : `needs about ${cm3.toFixed(cm3 < 10 ? 2 : 1)} cm³ of support`}${c.seat ? ' · flat seat' : ''}`;
}

/** A plain name for a colour, as people say it: for a colour part that has no number any more once the parts are made. */
export function colourName([r, g, b]: readonly number[]): string {
  const [R, G, B] = [r!, g!, b!].map((v) => v / 255) as [number, number, number], hi = Math.max(R, G, B), lo = Math.min(R, G, B), light = (hi + lo) / 2, d = hi - lo;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * light - 1));
  if (light < 0.15) return 'black';
  if (sat < 0.18) return light > 0.85 ? 'white' : 'grey';
  const hue = d === 0 ? 0 : hi === R ? (60 * ((G - B) / d) + 360) % 360 : hi === G ? 60 * ((B - R) / d) + 120 : 60 * ((R - G) / d) + 240;
  if ((hue >= 15 && hue < 45) && light < 0.4) return 'brown';
  return hue < 15 || hue >= 340 ? 'red' : hue < 45 ? 'orange' : hue < 70 ? 'yellow' : hue < 165 ? 'green' : hue < 200 ? 'turquoise' : hue < 255 ? 'blue' : hue < 290 ? 'purple' : 'pink';
}

/**
 * Colours of a split by colour that could not be cut out, named by their colour: after the split the parts are numbered again, so a
 * number from the list of colours could name a part that was made. Each with its own reason.
 */
export function skippedWords(skipped: readonly { index: number; why: string; rgb?: readonly number[] }[]): string {
  const why = (s: { why: string }) => s.why.replace(/, so nothing was cut\./, '.').replace(/ Choose a little more or less and try again\./, '');
  return skipped.map((s) => `${s.rgb ? `The ${colourName(s.rgb)} part` : 'One colour'} could not be cut out, so it stays with the rest: ${why(s)}`).join(' ');
}

/** What the grouping by colour did so that every part can be made, after the line that starts the list. */
export function groupWords(notes: { nested: number; merged: number; ignored: number } | undefined): string {
  if (!notes) return '';
  const nested = notes.ignored ? ` ${notes.ignored === 1 ? 'One small thing' : `${notes.ignored} small things`} of several colours, such as an eye, ${notes.ignored === 1 ? 'is' : 'are'} not split and ${notes.ignored === 1 ? 'stays' : 'stay'} with the rest.` : '';
  const merged = notes.merged ? ` ${notes.merged === 1 ? 'One patch is' : `${notes.merged} patches are`} too small to be a part and ${notes.merged === 1 ? 'goes' : 'go'} with the colour around ${notes.merged === 1 ? 'it' : 'them'}.` : '';
  return nested + merged;
}

const CONNECTOR_WORDS = { plug: 'a plug', bars: 'rectangles', peg: 'a peg' } as const;
/**
 * What filling and connecting did, in words for the toast after a split. `objects`: what each part that came off got. `unfilled`: how
 * many objects lie in the surface, and `seated`: how many of those got a flat seat. Both count the same thing: each piece by itself,
 * also when two of one colour are one part.
 */
export function cleanWords(objects: readonly (PartClean | undefined)[], fill: boolean, connect: boolean, unfilled: number, failed: string | null, seated = 0): string {
  if (failed) return `Split off, but it could not be filled and connected: ${failed}`;
  const joined = objects.filter((o) => o?.connectors.length), filled = fill && objects.some((o) => o?.filled), one = objects.length === 1;
  const kinds = [...new Set(joined.flatMap((o) => o!.connectors.map((c) => c.kind)))];
  const got = !connect ? '' : !joined.length ? (one ? `the object got no connector: ${NO_CONNECTOR[objects[0]?.why ?? 'small']}` : 'no object got a connector') : one
    ? `the object got ${CONNECTOR_WORDS[kinds[0]!]} to stand on`
    : `${joined.length === objects.length ? (objects.length === 2 ? 'both' : `all ${objects.length}`) : `${joined.length} of ${objects.length}`} objects got a connector to stand on`;
  const what = filled && got ? `The hidden sides are filled and ${got}.` : filled ? 'The hidden sides are filled.' : got ? `${got[0]!.toUpperCase()}${got.slice(1)}.` : '';
  // An object in the surface that got a seat was not left as cut. "It" only when it is the one thing that came off.
  const seats = Math.max(0, seated), still = Math.max(0, unfilled - seats);
  const flat = !seats ? '' : one && seats === 1 && !still ? ' It lies in the surface, so it got a flat seat to lie on.' : ` ${seats === 1 ? 'One object lies' : `${seats} objects lie`} in the surface, so ${seats === 1 ? 'it' : 'they'} got a flat seat to lie on.`;
  const left = still ? ` ${still === 1 ? 'One object lies' : `${still} objects lie`} in the surface, so ${still === 1 ? 'it was' : 'they were'} left as cut.` : '';
  return `Split off.${what && ` ${what}`}${flat}${left}`;
}
