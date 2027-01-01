/** "Position for me" for parts of several files and for a design, as `PositionForMe.tsx` has it for a split: one press lays every part for the best print, one Undo takes it back, and one line for each part says how it lies. */
import { useContext, useState } from 'react';
import { WandSparkles } from 'lucide-react';
import { positionDefaults } from '@charm-studio/defaults';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { ShowPart } from './HoldCheck';
import type { LaidPart } from './layAll';
import type { LayState } from './layRun';
import { doneWords, freedWords, lieWords, lightOf, wantsFoot, wantsOurs, troubleWords, type Helped } from './layWords';

/** 'fins' never comes here: these pages give a part no fins, so no side is chosen that needs them (layRun.ts). */
const WORST = ['falls', 'held', 'fins', 'foot', 'stands'] as const;
export interface LayWays {
  lay: (keys: readonly string[]) => void; stop: () => void; undo: () => void;
  /** One part as it lay before. */ back: (key: string) => void;
  /** A joined foot for it. */ foot?: (key: string) => void;
  /** Our own support for it. Null: it has it, or it cannot have any. */ ours?: (key: string) => (() => void) | null;
}
export function LayParts({ parts, picked = null, idOf, state: { busy, said, problem }, ways, helped, left, stays, disabled }: {
  parts: readonly { key: string; name: string }[]; /** The one that was clicked. */ picked?: string | null; /** Its id on the plates, to show it there. */ idOf: (key: string) => string;
  state: LayState; ways: LayWays; helped: (key: string, stands: LaidPart['lies']['stands']) => Helped; /** What its smooth support does not reach, mm². */ left?: (key: string) => number; /** What is left as it is, for "?". */ stays: string; disabled: boolean;
}) {
  const L = useLengths(), show = useContext(ShowPart), [open, setOpen] = useState(false), nameOf = (key: string): string => parts.find((p) => p.key === key)?.name ?? 'A part', one = parts.length > 1 ? parts.find((p) => p.key === picked) : undefined;
  const list = said ? said.filter((p) => parts.some((q) => q.key === p.key)).sort((a, b) => WORST.indexOf(a.lies.stands) - WORST.indexOf(b.lies.stands)) : [], helpOf = (p: LaidPart): Helped => helped(p.key, p.lies.stands), isGood = (p: LaidPart): boolean => lightOf(p.lies, helpOf(p)).light === 'green', good = list.filter(isGood), look = list.filter((p) => !isGood(p));
  const lay = (keys: readonly string[]): void => { show?.(null); ways.lay(keys); };
  const row = (p: LaidPart) => {
    const { light, word } = lightOf(p.lies, helpOf(p)), { stands } = p.lies, name = nameOf(p.key), /** Only the smooth one is made here, and that holds no part that would tip over. */ ours = wantsOurs(p.lies) && stands !== 'falls' ? ways.ours?.(p.key) ?? null : null, foot = wantsFoot(p.lies) && helpOf(p) !== 'foot' ? ways.foot : undefined;
    return (
      <li key={p.key} data-testid="pose-part" data-light={light} data-stands={stands}>
        <button type="button" className="pose-line" title={`Show ${name}`} disabled={!show} onClick={() => show?.(idOf(p.key))}><i aria-hidden /><strong>{name}</strong><em>{word}</em><span>{lieWords(p.lies, (mm) => L.len(mm, 0))}</span></button>
        {freedWords(p, (mm) => L.len(mm, 0)) && <p className="pose-why" data-testid="pose-freed">{freedWords(p, (mm) => L.len(mm, 0))}</p>}
        {light !== 'green' && (
          <p className="pose-why">{troubleWords(p.lies, L.len, p.cleaner ? p.was : null, helpOf(p), left?.(p.key))}{' '}
            {foot && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-foot" onClick={() => foot(p.key)}>Add a joined foot</button>}{foot && ' '}
            {p.cleaner && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-back" onClick={() => ways.back(p.key)}>Lay it back</button>}{p.cleaner && ' '}
            {ours && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-ours" onClick={ours}>Our support</button>}
          </p>
        )}
      </li>
    );
  };
  return (
    <section className="print-group pose" aria-label="Position for me" data-testid="pose">
      <div className="pose-top">
        {busy ? <button type="button" className="btn" data-testid="pose-stop" onClick={ways.stop}>Stop</button> : <button type="button" className="btn" disabled={disabled || !parts.length} data-testid="pose-all" onClick={() => lay(parts.map((p) => p.key))}><WandSparkles aria-hidden /> Position for me</button>}
        {!busy && one && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-one" onClick={() => lay([one.key])}>Only {one.name}</button>}
        {busy ? <span role="status" data-testid="pose-busy">{busy.done} of {busy.all} parts</span> : !one && !said && <span className="pose-hint">Lays every part for the best print</span>}
        <HelpMark name="How does it choose?" testId="pose-help">{helpLines(
          'First: a part has to print by itself. It stands on no tip and no thin neck, is not too tall for its foot, nothing of it begins in the air but small spots under a broad part, and no wide ceiling hangs over nothing.',
          'Then: what you see should come out smooth, little hangs at all, and the part is low.',
          'The support of Bambu Studio is not counted and not switched on.', stays,
          `Good: nothing speaks against it. Needs a foot: a brim and a thin sheet round it hold it. Rough below: it prints, but what you see hangs over nothing in places. Needs support: something wide begins in the air, or hangs for more than ${positionDefaults.airMm} mm. May fall over: on no side does it stand.`,
          'All of this is worked out, not proven by a print.',
        )}</HelpMark>
      </div>
      {busy && <progress aria-label="Looking at the parts" value={busy.done} max={busy.all} />}
      {problem && <Problem severity="warning" message={problem} testId="pose-problem" />}
      {!busy && list.length > 0 && (
        <>
          <p className="print-cost" role="status" data-testid="pose-said">{doneWords(list, look.length)}{list.some((p) => p.turned) && <> <button type="button" className="link-btn" disabled={disabled} data-testid="pose-undo" onClick={ways.undo}>Undo</button></>}</p>
          {look.length > 0 && <ul className="pose-list" data-testid="pose-look">{look.map(row)}</ul>}
          {good.length > 0 && (list.length === 1 ? <ul className="pose-list">{good.map(row)}</ul> : <details className="pose-more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary data-testid="pose-good">{good.length === list.length ? 'Show how each lies' : `${good.length} good ${good.length === 1 ? 'part' : 'parts'}`}</summary>{open && <ul className="pose-list">{good.map(row)}</ul>}</details>)}
        </>
      )}
    </section>
  );
}
