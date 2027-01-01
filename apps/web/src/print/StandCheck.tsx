/** Parts that cannot stand while they print, one at a time, with the ways out in the order in which to try them: another way up, our own support, a cut (owner, 2026-12-29). Nothing is done by itself. */
import { useContext, useState } from 'react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { ShowPart } from './HoldCheck';
import { shakyWords, stopsSave, type ShakyPart } from './standWords';

export interface WaysOut {
  /** Finds another way up on which it stands, and lays it so. False: there is none. */
  turn: (key: string) => Promise<boolean>;
  /** Gives it a brim and a joined foot, for one that this would hold. Null: that is offered elsewhere. */
  foot: ((key: string) => void) | null;
  /** Null: ours cannot hold this one, or does already. */
  ours: (key: string, /** It would tip over, and only some support holds that. */ tips?: boolean) => (() => void) | null;
  /** Thin fins beside it, joined to it by small tines, for a thin part on its edge or a tall column. Null: it has a choice for them already. */
  fins?: (key: string) => (() => void) | null;
  /** Lays it lower, where a lower way is known: offered when no way up stands better. */
  lower?: (key: string) => (() => void) | null;
  /** Goes where it can be cut. */
  cut: ((key: string) => void) | null;
}
/** `at`: the one that is shown; without it the first of `parts`, which come in their order. */
export function StandCheck({ parts: list, at, onAt: setAt, ways, disabled }: { parts: readonly ShakyPart[]; at: string | null; onAt: (key: string) => void; ways: WaysOut; disabled: boolean }) {
  const show = useContext(ShowPart), [turning, setTurning] = useState(false), [none, setNone] = useState<ReadonlyMap<string, string>>(new Map());
  const k = Math.max(0, list.findIndex((p) => p.key === at)), p = list[k];
  if (!p) return null;
  // As it lies now: laid otherwise it can be asked again.
  const as = JSON.stringify(p.risk), tried = none.get(p.key) === as, ours = ways.ours(p.key, true), fins = p.risk.finsHelp ? ways.fins?.(p.key) : null, lower = ways.lower?.(p.key), next = list[(k + 1) % list.length]!, off = disabled || turning;
  const turn = (): void => { setTurning(true); void ways.turn(p.key).catch(() => false).then((ok) => { setTurning(false); if (!ok) setNone((m) => new Map([...m, [p.key, as]])); }); };
  return (
    <Problem severity={stopsSave(p) ? 'error' : 'warning'} testId="stand-warning" message={`${shakyWords(p)}${p.before ? ` ${p.before}` : ''}`}>
      {fins && <><button type="button" className="btn" disabled={off} data-testid="stand-fins" onClick={fins}>Add fins</button>{' '}</>}
      {tried ? <span data-testid="stand-none">No other way up we know stands better.</span> : <button type="button" className="btn" disabled={off} data-testid="stand-turn" onClick={turn}>{turning ? 'Looking…' : 'Turn the part'}</button>}{' '}
      {tried && lower && <button type="button" className="btn" disabled={off} data-testid="stand-lower" onClick={lower}>Lay it lower</button>}{' '}
      {ways.foot && p.risk.footHelps && <button type="button" className="btn" disabled={off} data-testid="stand-foot" onClick={() => ways.foot!(p.key)}>Add a joined foot</button>}{' '}
      {ours && <button type="button" className="btn" disabled={off} data-testid="stand-ours" onClick={ours}>Our support</button>}{' '}
      {ways.cut && <button type="button" className={tried && !ours ? 'btn' : 'link-btn'} disabled={off} data-testid="stand-cut" onClick={() => ways.cut!(p.key)}>Cut it</button>}{' '}
      {show && <button type="button" className="link-btn" data-testid="stand-show" onClick={() => show(p.part)}>Show it</button>}{' '}
      {list.length > 1 && <button type="button" className="link-btn" data-testid="stand-next" onClick={() => { setAt(next.key); show?.(next.part); }}>Next of {list.length}</button>}{' '}
      <HelpMark name="What can I do about it?" testId="stand-why">{helpLines(
        fins && 'Fins: thin fins beside it, joined to it by small tines, hold a part that is tall on little. Bend them off after printing. Not proven by a print.',
        fins ? 'Turn the part: lays it so that it stands by itself.' : 'Turn the part: lays it so that it stands by itself. Try this first.',
        ways.foot && p.risk.footHelps && 'Joined foot: a thin sheet round all places where it stands, with a brim. Peel or cut it off after printing.',
        ours && 'Our support: holds it at faces that are hidden later. It leaves marks there.',
        ways.cut ? 'Cut it: in two pieces, each lies flat. Only when nothing else helps.' : 'When nothing else helps, cut it in two in 3D Editor and add the pieces here.',
        'The support of Bambu Studio is not counted: two tall parts that stood on their tips on it fell over.',
        'The limits come from those two prints and are careful guesses. Not yet proven by a print.',
      )}</HelpMark>
    </Problem>
  );
}
