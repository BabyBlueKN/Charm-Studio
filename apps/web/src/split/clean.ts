/** Filling and connecting after a split, in words for the screen: the toast after it, and the line under each part. */
import type { ConnectorChoice } from './recipe';
import type { PartClean } from './worker';

export const CONNECTOR_NAMES: Record<ConnectorChoice, string> = { auto: 'Automatic', plug: 'Plug', bars: 'Rectangles', peg: 'Peg', none: 'None' };
const NO_CONNECTOR = { small: 'too small for one', 'no-room': 'no room behind it', held: 'held from all around', off: 'none was chosen', unsafe: 'it could not be made safely' } as const;
/** The second line of a part that was split off with a connector, or why it has none. */
export function connectorLine(c: PartClean): string {
  if (!c.connectors.length) return `No connector: ${NO_CONNECTOR[c.why ?? 'small']}`;
  const names = [...new Set(c.connectors.map((k) => CONNECTOR_NAMES[k.kind]))].join(' and '), cm3 = (c.supportMm3 ?? 0) / 1000;
  // Only an estimate of nothing is called no support; a little is said as a little, and none known as that.
  return `${names} · ${c.supportMm3 === null ? 'support not estimated' : c.supportMm3 <= 0 ? 'stands on it with no support' : cm3 < 0.01 ? 'needs next to no support, under 0.01 cm³' : `needs about ${cm3.toFixed(cm3 < 10 ? 2 : 1)} cm³ of support`}`;
}

/** Colours of a split by colour that could not be cut out. `asked`: how many were asked for. */
export function skippedWords(skipped: readonly { index: number; why: string }[]): string {
  // Named as in the list of parts, where the rest is Part 1 and the colours follow: each with its own reason.
  const why = (s: { why: string }) => s.why.replace(/, so nothing was cut\./, '.').replace(/ Choose a little more or less and try again\./, '');
  return skipped.map((s) => `Part ${s.index + 2} could not be cut out, so it stays with the rest: ${why(s)}`).join(' ');
}

/** What the grouping by colour did so that every part can be made, after the line that starts the list. */
export function groupWords(notes: { nested: number; merged: number; ignored: number } | undefined): string {
  if (!notes) return '';
  const nested = notes.ignored ? ` ${notes.ignored === 1 ? 'One small thing' : `${notes.ignored} small things`} of several colours, such as an eye, ${notes.ignored === 1 ? 'is' : 'are'} not split and ${notes.ignored === 1 ? 'stays' : 'stay'} with the rest.` : '';
  const merged = notes.merged ? ` ${notes.merged === 1 ? 'One patch is' : `${notes.merged} patches are`} too small to be a part and ${notes.merged === 1 ? 'goes' : 'go'} with the colour around ${notes.merged === 1 ? 'it' : 'them'}.` : '';
  return nested + merged;
}

const CONNECTOR_WORDS = { plug: 'a plug', bars: 'rectangles', peg: 'a peg' } as const;
/** What filling and connecting did, in words for the toast after a split. `objects`: what each part that came off got. */
export function cleanWords(objects: readonly (PartClean | undefined)[], fill: boolean, connect: boolean, unfilled: number, failed: string | null): string {
  if (failed) return `Split off, but it could not be filled and connected: ${failed}`;
  const joined = objects.filter((o) => o?.connectors.length), filled = fill && objects.some((o) => o?.filled), one = objects.length === 1;
  const kinds = [...new Set(joined.flatMap((o) => o!.connectors.map((c) => c.kind)))];
  const got = !connect ? '' : !joined.length ? (one ? `the object got no connector: ${NO_CONNECTOR[objects[0]?.why ?? 'small']}` : 'no object got a connector') : one
    ? `the object got ${CONNECTOR_WORDS[kinds[0]!]} to stand on`
    : `${joined.length === objects.length ? (objects.length === 2 ? 'both' : `all ${objects.length}`) : `${joined.length} of ${objects.length}`} objects got a connector to stand on`;
  const what = filled && got ? `The hidden sides are filled and ${got}.` : filled ? 'The hidden sides are filled.' : got ? `${got[0]!.toUpperCase()}${got.slice(1)}.` : '';
  const left = unfilled ? ` ${unfilled === 1 ? 'One object lies' : `${unfilled} objects lie`} in the surface, so ${unfilled === 1 ? 'it was' : 'they were'} left as cut.` : '';
  return `Split off.${what && ` ${what}`}${left}`;
}

export interface ColourPlan { leave: number[]; joins: number[][] }
/** One part the review makes of the colour parts: one colour, or several joined. `left`: it stays on the body. */
export interface ColourUnit { members: number[]; left: boolean }
/** The parts a split by colour makes as it was reviewed, the body (colour part 0) not among them; in the order of their first colour. */
export function unitsOf(count: number, plan?: ColourPlan): ColourUnit[] {
  const joins = plan?.joins ?? [], leave = plan?.leave ?? [], seen = new Set<number>(), units: ColourUnit[] = [];
  for (let i = 1; i < count; i++) {
    if (seen.has(i)) continue;
    const members = joins.find((j) => j.includes(i)) ?? [i];
    for (const m of members) seen.add(m);
    units.push({ members: [...members].sort((a, b) => a - b), left: members.some((m) => leave.includes(m)) });
  }
  return units;
}
