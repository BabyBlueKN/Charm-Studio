/** "Will it hold on the plate?" (W-65): each part's height against the width it stands on, and one button that gives the weak ones what they need. Said once, by the button that saves. */
import { createContext, useContext, useState } from 'react';
import type { Hold, Stand } from '@charm-studio/bambu3mf';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { EDITOR_NAME } from '../state/uiMode';

/** `feet`: whether a joined foot can be made for it: only a figure's parts have a place for one. */
/** `part`: its id on the plates that are drawn. */
export interface HeldPart { key: string; part: string; name: string; hold: Hold; feet: boolean; /** Only the stricter limit names it, which prints that came loose have made. */ stricter?: boolean; /** Measured for the order of danger. */ stand?: Stand | null | undefined; /** Like one that moved or came loose in a print of this person. */ said?: boolean | undefined }
/** Prints on this printer came loose, so the warning comes earlier. `back`: goes back to the usual one, offered once enough others held. */
export interface Stricter { loose: number; back: (() => void) | null }
/** Thin fins of ours that would hold these parts by the sums, in the place of a brim and a foot. */
export interface FinsFor { keys: ReadonlySet<string>; add: (keys: readonly string[]) => void }
/** Shows a part on its plate, by its id there; null: none any more. Without it there is no picture to show it in. */
export const ShowPart = createContext<((part: string | null) => void) | null>(null);
export const weakOf = (parts: readonly HeldPart[]): HeldPart[] => parts.filter((p) => !p.hold.fine);
/** Those that something can still be added to. */
export const helpable = (weak: readonly HeldPart[]): HeldPart[] => weak.filter((p) => !p.hold.has.brimMm || (p.feet && p.hold.need === 'foot' && !p.hold.has.foot));
export const listed = (names: readonly string[]): string => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
/** `named`: whose names are said; without it, all. The others are counted, as they are listed elsewhere. */
export const weakWords = (weak: readonly HeldPart[], named?: ReadonlySet<string>): string => {
  const by = weak.filter((p) => !named || named.has(p.key)).map((p) => p.name), more = weak.length - by.length, all = [...by, by.length ? `${more} more` : more > 1 ? `${more} slim parts` : 'One slim part'];
  return `${!more ? listed(by) : all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]} may come off the plate while printing.`;
};
/** What the button does, in its own words. */
export const fixWords = (weak: readonly HeldPart[]): string => (weak.length && weak.every((p) => p.hold.has.brimMm && p.hold.need === 'foot' && p.feet) ? `Add a joined foot${weak.length > 1 ? ' to each' : ''}` : weak.some((p) => p.hold.need === 'foot' && p.feet) ? (weak.some((p) => p.hold.need === 'brim' || !p.feet) ? 'Add brims and joined feet' : `Add a brim and a joined foot${weak.length > 1 ? ' to each' : ''}`) : weak.length > 1 ? 'Add a brim to each' : 'Add a brim');
/** Why one is named. */
export const whyWords = ({ name, hold: { heightMm, lever } }: Pick<HeldPart, 'name' | 'hold'>): string => {
  const wide = heightMm / lever;
  return `${name}: ${Math.round(heightMm)} mm tall, ${wide < 1.5 ? 'and its weight is not over what it stands on' : `on about ${Math.round(wide)} mm of width under its weight`}.`;
};

/** Those that got a brim by themselves; with a joined foot, or where that is not enough, the other line speaks of them. */
export const smallOf = (parts: readonly HeldPart[]): HeldPart[] => parts.filter((p) => p.hold.has.small && !p.hold.has.foot && p.hold.fine);
export const smallWords = (small: readonly Pick<HeldPart, 'name'>[]): string => `${listed(small.map((p) => p.name))} ${small.length > 1 ? 'stand on little: each gets a brim that touches it' : 'stands on little: it gets a brim that touches it'}.`;

/** What holds them now: fins of ours count as a foot in the sums, but are not one to see. */
export const heldWords = (parts: readonly Pick<HeldPart, 'name' | 'hold'>[]): string => {
  const others = parts.filter((p) => !p.hold.has.fins), by = [...(others.length < parts.length ? ['thin fins'] : []), ...(others.length ? [others.some((p) => p.hold.has.foot) ? 'a joined foot' : 'a brim'] : [])];
  return `${listed(parts.map((p) => p.name))} ${parts.length > 1 ? 'are' : 'is'} held by ${by.join(' or ')}.`;
};

export function HoldCheck({ parts, named, disabled, onFix, onRemove, stricter, fins }: { fins?: FinsFor; /** Said where it names a part. */ stricter?: Stricter | null; /** The only ones that are named. */ named?: ReadonlySet<string> | undefined; parts: readonly HeldPart[]; disabled: boolean; onFix: (weak: readonly HeldPart[]) => void; /** Takes brim, foot and fins of these parts away; `none`: they had their brim by itself, and get none from now on. */ onRemove: (keys: readonly string[], none?: boolean) => void }) {
  const show = useContext(ShowPart), [last, setLast] = useState<string | null>(null);
  const weak = weakOf(parts), next = weak[(weak.findIndex((p) => p.key === last) + 1) % weak.length], can = helpable(weak), early = stricter && weak.some((p) => p.stricter) ? stricter : null, small = smallOf(parts), finned = weak.filter((p) => fins?.keys.has(p.key)), helped = parts.filter((p) => p.hold.fine && p.hold.need !== 'ok' && !small.includes(p));
  const ringed = small.length > 0 && <p data-testid="small-brim">{smallWords(small)} <button type="button" className="link-btn" disabled={disabled} data-testid="small-brim-off" onClick={() => onRemove(small.map((p) => p.key), true)}>Leave {small.length > 1 ? 'them' : 'it'} out</button>{' '}<HelpMark name="Why a brim?">{helpLines(
    'A small foot can come off the plate. The brim is one thin layer that touches the part all the way round, except where support stands close to it. Peel it off after printing.',
    ...(small.length > 1 ? ['For one part only: choose the part under “For one part only” and set Brim to None.'] : []),
    ...(small.some((p) => p.hold.has.small === 'inside') ? ['Where only the inside of a ring is hidden later, the brim is in there.'] : []),
    'Printed by color, all parts of one color get it when one needs it. A part with Brim set to None stays without.',
    'Where nothing of such a part hangs, it goes without support: that would take the place of the brim.',
    'How wide it is comes from the size of the foot and the height of the part. Not yet proven by a print.',
  )}</HelpMark></p>;
  if (weak.length) return (<>{ringed}
    <Problem severity="warning" testId="hold-warning" message={weakWords(weak, named)}>
      {can.length > 0 ? <button type="button" className="btn" disabled={disabled} data-testid="hold-fix" onClick={() => { show?.(null); onFix(can); }}>{fixWords(can)}</button> : !finned.length && 'Lay it on a wider side.'}{' '}
      {finned.length > 0 && <button type="button" className="btn" disabled={disabled} data-testid="hold-fins" onClick={() => { show?.(null); fins!.add(finned.map((p) => p.key)); }}>{finned.length < weak.length ? `Add fins to ${listed(finned.map((p) => p.name))}` : 'Add fins'}</button>}{' '}
      {/* With several, each press goes to the next one. */}
      {show && <button type="button" className="link-btn" data-testid="hold-show" onClick={() => { setLast(next!.key); show(next!.part); }}>{weak.length > 1 ? `Show ${next!.name}` : 'Show it'}</button>}{' '}
      {early?.back && <button type="button" className="link-btn" disabled={disabled} data-testid="hold-usual" onClick={early.back}>Back to the usual warning</button>}{' '}
      <HelpMark name="Why may it come off?" testId="hold-why">{helpLines(
        ...weak.filter((p) => !named?.size || named.has(p.key)).map(whyWords),
        weak.some((p) => p.hold.has.small) && 'A brim that touches it is there by itself, as its foot is small too. Here that is not enough.',
        early && `This warning comes earlier than usual: ${early.loose} prints came loose on this printer.${early.back ? ' Others like it held since, so you can go back to the usual one.' : ''}`,
        'The nozzle tips over what is tall on little width. A brim is one thin layer round the part. A joined foot is a sheet of a few thin layers round all places where it stands. Peel or cut both off after printing.',
        finned.length > 0 && 'Fins: thin fins beside a tall part, joined to it by small tines, in the place of a brim and a foot. Bend them off after printing. Not proven by a print.',
        'The limits come from one real print that came off and are careful guesses. Not yet proven by a print.',
      )}</HelpMark>
    </Problem></>
  );
  if (!helped.length) return ringed || null;
  return <>{ringed}<p data-testid="hold-fine">{heldWords(helped)} <button type="button" className="link-btn" disabled={disabled} data-testid="hold-remove" onClick={() => onRemove(helped.map((p) => p.key))}>Remove</button></p></>;
}

/** Colours of a part in many tiny loops: better as pieces of their own. */
export function TinyWarning({ parts }: { parts: readonly { name: string; colours: readonly string[] }[] }) {
  if (!parts.length) return null;
  return <Problem severity="warning" testId="tiny-colours" message={`${listed(parts.map((p) => `${p.colours.join(' and ')} on ${p.name}`))}: thin stripes or spots like this may print with holes and blobs.`}>Cut them out as parts of their own in {EDITOR_NAME}, under Split, and press them in.</Problem>;
}

/** Support that should only touch, but cannot be told apart from its part: never joined without asking. */
export function StuckSupport({ names, disabled, onJoin, onStudio }: { names: readonly string[]; disabled: boolean; onJoin: () => void; onStudio: () => void }) {
  if (!names.length) return null;
  const one = names.length === 1;
  return (
    <Problem severity="warning" testId="stuck-support" message={`Our support cannot only touch ${listed(names)}. How should ${one ? 'it' : 'they'} be held?`}>
      <button type="button" className="btn" disabled={disabled} data-testid="stuck-join" onClick={onJoin}>By small necks</button>{' '}
      <button type="button" className="btn" disabled={disabled} data-testid="stuck-studio" onClick={onStudio}>Bambu Studio's support for all</button>
    </Problem>
  );
}
