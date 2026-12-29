/** Parts like one that came off the plate before, and support that was hard to take off, with what helped then (W-72g). Only said: the warnings and the file stay as they are. */
import { useLearning } from '../state/learning';
import { cameOffBefore, hardSupportBefore, type SupportKind } from '../state/learnedUse';
import { HOLDERS, holderOf } from '@charm-studio/learning';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { listed, type HeldPart } from './HoldCheck';

interface Here { printer?: string; material?: string }
const HELD_BY = { brim: 'a brim', foot: 'a joined foot' } as const;
const KINDS: Readonly<Record<string, string>> = { studio: 'support from Bambu Studio', contact: 'a contact filament', own: 'our own support' };
const times = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export interface CameOffHint { names: string[]; prints: number; helped: 'brim' | 'foot' | null; keys: string[] }
/** One line for the parts that one of these prints is like; those that are warned of anyway are left out, as they have their button already. */
export function cameOffHint(parts: readonly HeldPart[], here: Here): CameOffHint | null {
  const all = parts.flatMap((p) => { const said = p.hold.fine ? cameOffBefore({ ...here, lever: p.hold.lever, holder: holderOf({ brim: p.hold.has.brimMm > 0, foot: p.hold.has.foot }) }) : null; return said ? [{ p, said }] : []; });
  if (!all.length) return null;
  const helps = all.map(({ said }) => said.helped), most = helps.every((h) => h) ? (['foot', 'brim'] as const).find((h) => helps.includes(h)) ?? null : null;
  return { names: all.map(({ p }) => p.name), keys: all.map(({ p }) => p.key), prints: Math.max(...all.map(({ said }) => said.prints)), helped: most };
}
export function CameOffBefore({ parts, here, disabled, onHelp }: { parts: readonly HeldPart[]; here: Here; disabled: boolean; /** Gives these parts what helped. */ onHelp: (keys: readonly string[], by: 'brim' | 'foot') => void }) {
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
  return <p className="print-fact" data-testid="hard-support-before">Support like this was hard to take off in {said.hard} of {said.of} {said.of === 1 ? 'print' : 'prints'}.{better && ` It came off well with ${better}.`}</p>;
}
