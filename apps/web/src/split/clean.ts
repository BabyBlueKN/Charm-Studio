/** Filling and connecting after a split, in words for the screen: the toast after it, and the line under each part. */
import type { ConnectorChoice } from './recipe';
import type { PartClean, Seams } from './worker';

/** The words for what a cut made: a plug and a seat are both a taper on the screen (owner, 2026-12-23: too many kinds). */
export const CONNECTOR_NAMES: Record<ConnectorChoice | 'seat', string> = { auto: 'Best for this part', plug: 'Slides in', bars: 'Raised bars', peg: 'Peg', seat: 'Slides in', none: 'None' };
const NO_CONNECTOR = { small: 'too small for one', 'no-room': 'no room behind it', held: 'held from all around', off: 'made without one', unsafe: 'it could not be made safely', apart: 'its cut face is flat. Glue it, or add holes for 1, 2 or 3 loose pegs under Connectors' } as const;
const placedPegs = (c: PartClean): number => c.connectors.reduce((n, k) => n + (k.placed ?? 0), 0);
/**
 * Whether a part needs no loose peg anywhere: an eye or a mouth sits in its tapered seat (owner, 2026-12-21), and pegs of its own hold a
 * strip where the body has room (cleanup 8). A loose one beside them, pointing another way, would keep it from going in.
 */
export const holdsItself = (c: PartClean | undefined): boolean => !!c?.connectors.some((k) => k.kind === 'seat' || k.placed);
/** The connectors that the cut itself made; a place for a peg is none yet. */
export const madeWithCut = (c: PartClean | undefined): PartClean['connectors'] => c?.connectors.filter((k) => !k.places) ?? [];
/** Only an estimate of nothing is called no support; a little is said as a little, and none known as that. */
function supportWords(mm3: number | null): string {
  const cm3 = (mm3 ?? 0) / 1000;
  return mm3 === null ? 'support not estimated' : mm3 <= 0 ? 'stands on it with no support' : cm3 < 0.01 ? 'needs next to no support, under 0.01 cm³' : `needs about ${cm3.toFixed(cm3 < 10 ? 2 : 1)} cm³ of support`;
}
/** The flat back of a small part, in words; null for one without. */
export function flatBackWords(c: PartClean | undefined): string | null {
  const back = c?.connectors.find((k) => k.flat);
  return !back ? null : back.flat === 'seat' ? 'Flat back in a shallow seat' : back.flat === 'glue' ? 'Flat back to glue on' : `${back.leanDeg ? 'Slanted back' : back.short ? 'Flat back' : 'Deep flat back'}${back.short ? ', less deep as there is little room behind it' : ''}`;
}
/** Whether a part came off with a taper of its own, as eyes do: the small ones have a plug, the others a seat. */
export const tapered = (c: PartClean | undefined): boolean => holdsItself(c) || !!c?.connectors.some((k) => k.kind === 'plug');
/** `as`: the part as it was cut out of `from`, by their keys. */
export interface Sits { as: string; from: string }
/**
 * The joints that a part's own taper or peg holds (peg layout 11): with the part it was cut out of, and with all that was cut from that later, but
 * not with what was cut out of the part itself. What
 * came off before it, a flower on hair that has a peg of its own, does not sit in that: it needs a connector like any other.
 */
export function ownSeats(parts: readonly { key: string; sits?: Sits }[]): [string, string][] {
  const holds = ({ sits: s }: { sits?: Sits }, { key }: { key: string }): boolean => !!s && key.startsWith(`${s.from}.`) && key !== s.as && !key.startsWith(`${s.as}.`);
  return parts.flatMap((a, i) => parts.slice(i + 1).flatMap((b): [string, string][] => (holds(a, b) || holds(b, a) ? [[a.key, b.key]] : [])));
}
/** The second line of a part that was split off with a connector, or why it has none. */
export function connectorLine(c: PartClean): string {
  // Said first: it shows, and it can be avoided.
  if (c.leftMm2) return `About ${(c.leftMm2 / 100).toFixed(1)} cm² of it stayed on the other part, because it would not come off in one piece. Split it in two, such as front and back, to take all of it · ${connectorLine({ ...c, leftMm2: undefined })}`;
  if (c.leftShare) return `About ${Math.round(100 * c.leftShare)} % of what you see of it stayed on the other part, in its color, because it would come loose on its own. Touch up the color there · ${connectorLine({ ...c, leftShare: undefined })}`;
  if (c.behindMm3) return `The hollow behind its lip was filled, so that it is one piece. From the front it looks the same · ${connectorLine({ ...c, behindMm3: undefined })}`;
  if (c.cameMm2) return `A piece that hung on by it alone came off with it (about ${(c.cameMm2 / 100).toFixed(1)} cm² of it shows) · ${connectorLine({ ...c, cameMm2: undefined })}`;
  if (c.tookMm2) return `What goes round it came off with it, such as a band or a ribbon (about ${(c.tookMm2 / 100).toFixed(1)} cm²). You can split it off afterwards · ${connectorLine({ ...c, tookMm2: undefined })}`;
  const back = flatBackWords(c);
  if (back) return `${back} · ${supportWords(c.supportMm3)}`;
  if (!c.connectors.length && c.why === 'apart') return 'Flat face, no peg: glue it, or add holes for loose pegs under Connectors';
  if (!c.connectors.length) return `No connector: ${NO_CONNECTOR[c.why ?? 'small']}${c.seat ? ' · flat seat to lie on' : ''}`;
  if (c.connectors.some((k) => k.places)) return 'Held by a peg, see Join';
  // Pegs put where the body has room hold it in its place: it is not made to stand on them.
  const pegs = placedPegs(c), names = pegs ? `${pegs === 1 ? 'Peg' : `${pegs} pegs`} to hold it in place` : [...new Set(c.connectors.map((k) => CONNECTOR_NAMES[k.kind]))].join(' and ');
  return `${names} · ${supportWords(c.supportMm3)}${c.seat ? ' · flat seat' : ''}`;
}

/** One sentence for a part that does not come straight off its flat face, so the hand goes the way it moves apart on the screen. `peg`: the way of its loose peg, which leads it. Null: straight off. */
export function pullWords(c: PartClean | undefined, name: string, peg?: readonly number[] | null): string | null {
  const w = c?.aside;
  if (!w || (peg && Math.abs(w[0] * peg[0]! + w[1] * peg[1]! + w[2] * peg[2]!) < SAME_PULL)) return null;
  return `Pull ${name} off a little to the side, the way it moves apart here.`;
}
/** Two ways this near to each other are one to the hand: the cosine of 1 degree. */
export const SAME_PULL = Math.cos(Math.PI / 180);

/** How far it is, in words: a pass joins triangles and then measures; places that moved too far are left alone in the next one. */
export const lighterStage = (pass: number, stage: 'joining' | 'measuring' | 'checking'): string => `Making it lighter, pass ${pass}: ${{ joining: 'joining triangles', measuring: 'measuring how far the surface moved', checking: 'checking the result' }[stage]}…`;
/** What Make lighter did: the triangles before and after, and how far the surface moved as it was measured. */
export function lighterWords({ before, after, movedMm }: { before: number; after: number; movedMm: number }): string {
  const n = (v: number): string => v.toLocaleString('en');
  return `Made lighter: ${n(before)} triangles became ${n(after)}, ${Math.round(100 * (1 - after / before))} % fewer. The surface moved ${movedMm < 0.0005 ? 'less than 0.001' : (Math.ceil(movedMm * 1000 - 1e-6) / 1000).toFixed(3)} mm at most, as measured.`;
}

/** A plain name for a colour, as people say it: for a colour part that has no number any more once the parts are made. */
export function colourName([r, g, b]: readonly number[]): string {
  const [R, G, B] = [r!, g!, b!].map((v) => v / 255) as [number, number, number], hi = Math.max(R, G, B), lo = Math.min(R, G, B), light = (hi + lo) / 2, d = hi - lo;
  const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * light - 1));
  if (light < 0.15) return 'black';
  if (sat < 0.18) return light > 0.85 ? 'white' : 'gray';
  const hue = d === 0 ? 0 : hi === R ? (60 * ((G - B) / d) + 360) % 360 : hi === G ? 60 * ((B - R) / d) + 120 : 60 * ((R - G) / d) + 240;
  if ((hue >= 15 && hue < 45) && light < 0.4) return 'brown';
  return hue < 15 || hue >= 340 ? 'red' : hue < 45 ? 'orange' : hue < 70 ? 'yellow' : hue < 165 ? 'green' : hue < 200 ? 'turquoise' : hue < 255 ? 'blue' : hue < 290 ? 'purple' : 'pink';
}

/**
 * Colours of a split by colour that could not be cut out, named by their colour: after the split the parts are numbered again, so a
 * number from the list of colours could name a part that was made. Each with its own reason. `colours`: what the part was made of
 * in the review; a joined part is named by all its colours, the small things of several colours as that.
 */
export function skippedWords(skipped: readonly { index: number; why: string; colours?: readonly ShownColour[] }[]): string {
  const why = (s: { why: string }) => s.why.replace(/, so nothing was cut\./, '.').replace(/ Choose a little more or less and try again\./, '');
  return skipped.map((s) => `${partWords(s.colours)} could not be cut out, so it stays with the rest: ${why(s)}`).join(' ');
}
const WHOLE_WORDS = 'small things of several colors';
function partWords(colours?: readonly ShownColour[]): string {
  if (!colours?.length) return 'One color';
  const names = [...new Set(colours.filter((c) => !c.whole).map((c) => colourName(c.rgb)))];
  if (colours.length === 1) return names.length ? `The ${names[0]} part` : `The part of ${WHOLE_WORDS}`;
  if (names.length < colours.length && colours.some((c) => c.whole)) names.push(`the ${WHOLE_WORDS}`);
  return `The joined part (${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]})`;
}

/** What the grouping by colour did so that every part can be made, after the line that starts the list. */
export function groupWords(notes: { nested: number; merged: number; whole: number; limited?: readonly { from: readonly number[]; to: readonly number[]; body?: boolean }[] } | undefined): string {
  if (!notes) return '';
  const nested = notes.whole === 1 ? ' One small thing of several colors, such as an eye, is not split by its colors: it comes off whole.'
    : notes.whole ? ` ${notes.whole} small things of several colors, such as the eyes, are not split by their colors: they come off together as one part, each whole.` : '';
  const merged = notes.merged ? ` ${notes.merged === 1 ? 'One patch is' : `${notes.merged} patches are`} too small to be a part and ${notes.merged === 1 ? 'goes' : 'go'} with the color around ${notes.merged === 1 ? 'it' : 'them'}.` : '';
  // Colours that had to go with another to stay within the part limit: said by name, with what to do about it.
  const went = (notes.limited ?? []).map(({ from, to, body }) => {
    const a = colourName(from), b = colourName(to);
    return `${a === b ? `one shade of ${a}` : `the ${a}`} ${body ? 'stays on the body' : `goes with the ${a === b ? 'other ' : ''}${b} part`}`;
  });
  const limited = went.length ? ` To stay within the part limit, ${went.length > 1 ? `${went.slice(0, -1).join(', ')} and ${went.at(-1)}` : went[0]}. Raise the part limit to keep ${went.length > 1 ? 'them' : 'it'} apart.` : '';
  return nested + merged + limited;
}

const CONNECTOR_WORDS = { plug: 'a back that slides in', bars: 'raised bars', peg: 'a peg', seat: 'a back that slides in' } as const;
/**
 * What filling and connecting did, in words for the toast after a split. `objects`: what each part that came off got. `unfilled`: how
 * many objects lie in the surface, and `seated`: how many of those got a flat seat. Both count the same thing: each piece by itself,
 * also when two of one colour are one part.
 */
export function cleanWords(objects: readonly (PartClean | undefined)[], fill: boolean, connect: boolean, unfilled: number, failed: string | null, seated = 0): string {
  if (failed) return `Split off, but it could not be filled and connected: ${failed}`;
  const joined = objects.filter((o) => o?.connectors.length), filled = fill && objects.some((o) => o?.filled), one = objects.length === 1;
  if (one && objects[0]?.connectors.some((k) => k.flat)) return 'Split off. The small part got a flat back, so it lies flat to print.';
  if (one && objects[0]?.connectors.some((k) => k.places)) return `Split off.${filled ? ' The hidden sides are filled.' : ''} A peg will hold it: see Join.`;
  const kinds = [...new Set(joined.flatMap((o) => o!.connectors.map((c) => c.kind)))], pegs = joined.map((o) => placedPegs(o!)), first = pegs[0] ?? 0;
  const got = !connect ? '' : !joined.length ? (one ? `the object got no connector: ${NO_CONNECTOR[objects[0]?.why ?? 'small']}` : 'no object got a connector') : one
    ? `the object got ${first ? `${first === 1 ? 'a peg' : `${first} pegs`} to hold it in place` : `${CONNECTOR_WORDS[kinds[0]!]}${kinds[0] === 'plug' || kinds[0] === 'seat' ? '' : ' to stand on'}`}`
    : `${joined.length === objects.length ? (objects.length === 2 ? 'both' : `all ${objects.length}`) : `${joined.length} of ${objects.length}`} objects got a connector${pegs.some((n) => n) ? '' : ' to stand on'}`;
  const what = filled && got ? `The hidden sides are filled and ${got}.` : filled ? 'The hidden sides are filled.' : got ? `${got[0]!.toUpperCase()}${got.slice(1)}.` : '';
  // An object in the surface that got a seat was not left as cut. "It" only when it is the one thing that came off.
  const seats = Math.max(0, seated), still = Math.max(0, unfilled - seats);
  const flat = !seats ? '' : one && seats === 1 && !still ? ' It lies in the surface, so it got a flat seat to lie on.' : ` ${seats === 1 ? 'One object lies' : `${seats} objects lie`} in the surface, so ${seats === 1 ? 'it' : 'they'} got a flat seat to lie on.`;
  const left = still ? ` ${still === 1 ? 'One object lies' : `${still} objects lie`} in the surface, so ${still === 1 ? 'it was' : 'they were'} left as cut.` : '';
  return `Split off.${what && ` ${what}`}${flat}${left}`;
}

export interface ColourPlan { leave: number[]; joins: number[][] }
/** A colour part as the review lists it. `whole`: the small things of several colours, such as the eyes. */
export interface ShownColour { rgb: readonly number[]; whole?: boolean }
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

/**
 * The parts that are cut off, as reviewed and in the order they are cut: for each the colour parts it is made of. What is left on the
 * body is not among them, so a place in this list is a place in what is cut; the colours go along with it, whatever was joined or left.
 */
export function cutUnits<G extends ShownColour>(groups: readonly G[], plan?: ColourPlan): { members: number[]; colours: G[] }[] {
  return unitsOf(groups.length, plan).filter((u) => !u.left).map((u) => ({ members: u.members, colours: u.members.map((i) => groups[i]!) }));
}

/** The seams of two cuts together. */
export const joinSeams = (a: Seams | undefined, b: Seams | undefined): Seams | undefined => (a && b ? { even: a.even || b.even, fixedMm2: a.fixedMm2 + b.fixedMm2 } : a ?? b);
/** What was done to the seams, in words; nothing when there is nothing to see of it. */
export function seamWords(seams: Seams | undefined): string {
  const fixed = !!seams && seams.fixedMm2 >= 0.5;
  return seams?.even ? `Seams made smooth${fixed ? ', color fixed along them' : ''}.` : fixed ? 'Color fixed along the seam.' : '';
}
