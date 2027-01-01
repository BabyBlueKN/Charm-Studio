/** Parts like one that came off the plate before, and support that was hard to take off, with what helped then (W-72g). Only said: the file stays as it is, and so does the warning about the plate, also for a part that moved higher up. */
import { useLearning } from '../state/learning';
import { cameOffBefore, hardSupportBefore, movedInPrint, type SupportKind } from '../state/learnedUse';
import { HOLDERS, holderOf } from '@charm-studio/learning';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { HoldCheck, listed, weakOf, type HeldPart, type Stricter } from './HoldCheck';
import { InOrder } from './InOrder';
import type { WaysOut } from './StandCheck';
import { worstFirst, type ShakyPart } from './standWords';

export interface Here { printer?: string; material?: string }
/** Shared over two printers, each part is printed on its own one. */
export type HereOf = Here | ((key: string) => Here);
const hereFor = (here: HereOf, key: string): Here => (typeof here === 'function' ? here(key) : here);
const HELD_BY = { brim: 'a brim', foot: 'a joined foot' } as const;
const KINDS: Readonly<Record<string, string>> = { studio: 'Bambu Studio’s', contact: 'A contact filament', own: 'Ours' };
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

const DID = { shifted: 'shifted near the top', 'off-support': 'came loose from its support', both: 'moved while it printed' } as const;
export interface MovedHint { names: string[]; keys: string[]; prints: number; how: 'off-support' | 'shifted' | 'both' }
/** The parts like one that moved while it printed. */
export function movedHint(parts: readonly HeldPart[], here: HereOf, supportOf: (key: string) => SupportKind): MovedHint | null {
  const all = parts.flatMap((p) => { const said = movedInPrint({ ...hereFor(here, p.key), lever: p.hold.lever, heightMm: p.hold.heightMm, support: supportOf(p.key) }); return said ? [{ p, said }] : []; });
  if (!all.length) return null;
  const hows = new Set(all.map(({ said }) => said.how));
  return { names: all.map(({ p }) => p.name), keys: all.map(({ p }) => p.key), prints: Math.max(...all.map(({ said }) => said.prints)), how: hows.size > 1 ? 'both' : all[0]!.said.how };
}
/** What became of a part like this one, for the warning that it cannot stand. */
export function saidBefore({ hold }: Pick<HeldPart, 'hold'>, here: Here, support: SupportKind): string | null {
  const moved = movedInPrint({ ...here, lever: hold.lever, heightMm: hold.heightMm, support }), off = moved ? null : cameOffBefore({ ...here, lever: hold.lever, holder: holderOf({ brim: hold.has.brimMm > 0, foot: hold.has.foot }) });
  return moved ? `A part like it ${DID[moved.how]} ${times(moved.prints)} before.` : off ? `A part like it came off the plate ${times(off.prints)} before.` : null;
}
/** `lower`: those of them that a lower way to lie is known for. */
export function MovedBeforeWarning({ hint, lower, disabled, onLower }: { hint: MovedHint; lower: readonly string[]; disabled: boolean; onLower: (keys: readonly string[]) => void }) {
  return (
    <Problem severity="warning" testId="moved-before" message={`${listed(hint.names)}: a part like this ${DID[hint.how]} ${times(hint.prints)} before.${lower.length ? '' : ` Lay ${hint.names.length > 1 ? 'them' : 'it'} lower.`}`}>
      {lower.length > 0 && <button type="button" className="btn" disabled={disabled} data-testid="moved-lower" onClick={() => onLower(lower)}>Lay {lower.length > 1 ? 'them' : 'it'} lower</button>}{' '}
      <HelpMark name="Why lower?">{helpLines(
        'It is tall for the little it stands on, as the one that moved. A brim or a foot holds it at the plate, but does not stop the upper end from moving.',
        lower.length > 0 ? 'The button lays it as with Simple, which is lower. You can undo it.' : 'Turn it under “For one part only”, How it lies, or cut it into two lower parts.',
        'From what you said after your prints on this printer. A careful guess, not proven by a print.',
      )}</HelpMark>
    </Problem>
  );
}

export interface CameOffHint { names: string[]; prints: number; helped: 'brim' | 'foot' | null; keys: string[] }
/** One line for the parts that one of these prints is like; those that are warned of anyway are left out, as they have their button already. */
export function cameOffHint(parts: readonly HeldPart[], here: HereOf): CameOffHint | null {
  const all = parts.flatMap((p) => { const said = p.hold.fine ? cameOffBefore({ ...hereFor(here, p.key), lever: p.hold.lever, holder: holderOf({ brim: p.hold.has.brimMm > 0, foot: p.hold.has.foot }) }) : null; return said ? [{ p, said }] : []; });
  if (!all.length) return null;
  const helps = all.map(({ said }) => said.helped), most = helps.every((h) => h) ? (['foot', 'brim'] as const).find((h) => helps.includes(h)) ?? null : null;
  return { names: all.map(({ p }) => p.name), keys: all.map(({ p }) => p.key), prints: Math.max(...all.map(({ said }) => said.prints)), helped: most };
}
export function CameOffBefore({ parts, here, disabled, onHelp }: { parts: readonly HeldPart[]; here: HereOf; disabled: boolean; /** Gives these parts what helped. */ onHelp: (keys: readonly string[], by: 'brim' | 'foot') => void }) {
  useLearning((s) => `${s.on} ${s.rev}`);
  const hint = cameOffHint(parts, here);
  if (!hint) return null;
  const { helped } = hint;
  return (
    <p data-testid="came-off-before">
      Like {listed(hint.names)}, a part came off the plate {times(hint.prints)} before.{helped && ` With ${HELD_BY[helped]} it held.`}{' '}
      {helped && <button type="button" className="link-btn" disabled={disabled} data-testid="came-off-help" onClick={() => onHelp(hint.keys, helped)}>{HOLDERS.indexOf(helped) > 1 ? 'Add a joined foot' : 'Add a brim'}</button>}{' '}
      <HelpMark name="Where is that from?">{helpLines('From what you said after your prints on this printer: a part about as tall for its width came off.', 'It is only a hint. You can remove an answer in Settings, What I learned.')}</HelpMark>
    </p>
  );
}

export function HardSupportBefore({ here, support }: { here: Here; support: Exclude<SupportKind, 'none'> }) {
  useLearning((s) => `${s.on} ${s.rev}`);
  const said = hardSupportBefore({ ...here, support });
  if (!said) return null;
  const better = said.better && KINDS[said.better];
  return <p className="print-fact" data-testid="hard-support-before">Hard to take off in {said.hard === said.of ? said.of : `${said.hard} of ${said.of}`} {said.of === 1 ? 'print' : 'prints'}.{better && ` ${better} came off well.`}</p>;
}

/** Whether `HoldSays` has something about holding on the plate. 'seen': a part like one of these came off before, which is said without being asked. */
export function heldSaidOf(parts: readonly HeldPart[], shaky: readonly ShakyPart[], moved: MovedHint | null, here: HereOf): 'seen' | 'more' | null {
  const own = parts.filter((p) => !shaky.some((q) => q.key === p.key));
  return cameOffHint(own.filter((p) => !moved?.keys.includes(p.key)), here) ? 'seen' : moved || own.some((p) => !p.hold.fine || p.hold.need !== 'ok' || p.hold.has.small) ? 'more' : null;
}

/** All that is said of how the parts stand, by the button that saves. What cannot stand is named there only, with what became of parts like it. One like a part that moved higher up is still warned of when it may come off the plate; only the hint about earlier prints that came off, which offers a brim or foot too, leaves it out. */
export function HoldSays({ about, parts, shaky, ways, moved, lower, here, stricter, disabled, onLower, onHelp, onFix, onRemove, fins }: { /** `stands`: only what may fall over; `held`: only what may come off the plate. Without, both. */ about?: 'stands' | 'held'; parts: readonly HeldPart[]; shaky: readonly ShakyPart[]; ways: WaysOut; /** Of the others. */ moved: MovedHint | null; stricter: Stricter | null; here: HereOf; onHelp: Parameters<typeof CameOffBefore>[0]['onHelp'] } & Omit<Parameters<typeof MovedBeforeWarning>[0], 'hint'> & Pick<Parameters<typeof HoldCheck>[0], 'onFix' | 'onRemove' | 'fins'>) {
  const own = parts.filter((p) => !shaky.some((q) => q.key === p.key)), plate = [...worstFirst(weakOf(own)), ...own.filter((p) => p.hold.fine)];
  if (about === 'stands') return <InOrder shaky={shaky} ways={ways} disabled={disabled} />;
  return <>
    {moved && <MovedBeforeWarning hint={moved} lower={lower} disabled={disabled} onLower={onLower} />}
    <CameOffBefore parts={own.filter((p) => !moved?.keys.includes(p.key))} here={here} disabled={disabled} onHelp={onHelp} />
    <InOrder shaky={about ? [] : shaky} weak={weakOf(plate)} ways={ways} disabled={disabled}>{(named) => <HoldCheck parts={plate} named={named} stricter={stricter} disabled={disabled} onFix={onFix} onRemove={onRemove} {...(fins && { fins })} />}</InOrder>
  </>;
}
