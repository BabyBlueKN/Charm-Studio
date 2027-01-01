/** "Position for me", at the top of Print (owner, 2026-12-29): one press lays every part for the best print, one Undo takes it back. Then one line for each part, those that need something first. */
import { useContext, useEffect, useState } from 'react';
import { WandSparkles } from 'lucide-react';
import { positionDefaults } from '@charm-studio/defaults';
import { partNamed, undoModel, useModel } from '../split/model';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { listed, ShowPart } from './HoldCheck';
import type { FinLayers } from '../export/position';
import type { TiltLayers } from '../export/tilted';
import { finsWanted, layAll, layBack, saidNow, stopLaying, tiltIt, useLayAll, type LaidPart } from './layAll';
import { doneWords, freedWords, lieWords, lightOf, wantsFoot, wantsOurs, tiltWords, troubleWords, wantsContact, type Helped } from './layWords';
import type { WaysOut } from './StandCheck';

const WORST = ['falls', 'held', 'fins', 'foot', 'stands'] as const;

export function PositionForMe({ parts, picked, idOf, ways, helped, left, contact, tilting, finsIn, disabled }: {
  /** Those that are printed. */ parts: readonly string[];
  /** The one that was clicked on the plate. */ picked: string | null;
  /** Its id on the plates, to show it there. */ idOf: (key: string) => string;
  ways: Pick<WaysOut, 'foot' | 'fins' | 'ours' | 'cut'>; helped: (key: string, stands: LaidPart['lies']['stands']) => Helped; /** What its smooth support does not reach, mm². */ left: (key: string) => number; /** The layers its fins would be made for. */ finsIn?: (key: string) => FinLayers | null; /** Layers under it that are made to come off, of that roll. Null: none at home, or not for this printer. */ contact: { name: string; use: () => void } | null; /** The layers of a figure that is printed whole, for which a tilt is offered; null for parts. */ tilting: TiltLayers | null; disabled: boolean;
}) {
  const s = useModel(), L = useLengths(), state = useLayAll(), show = useContext(ShowPart), [open, setOpen] = useState(false), { busy } = state, said = saidNow(state, s), nameOf = (key: string): string => { const p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : 'A part'; };
  useEffect(() => stopLaying, []);
  const one = picked !== null && parts.length > 1 && parts.includes(picked) ? picked : null, lay = (keys: readonly string[], whole: boolean, also = false): void => { show?.(null); void layAll({ keys, whole, also, tilting, finsIn }).then((ok) => { if (ok) for (const key of finsWanted(keys)) ways.fins?.(key)?.(); }); };
  const helpOf = (p: LaidPart): Helped => helped(p.key, p.lies.stands);
  const list = said ? [...said.parts].sort((a, b) => WORST.indexOf(a.lies.stands) - WORST.indexOf(b.lies.stands)) : [], isGood = (p: LaidPart): boolean => lightOf(p.lies, helpOf(p)).light === 'green', good = list.filter(isGood), look = list.filter((p) => !isGood(p)), turned = list.some((p) => p.turned);
  const row = (p: LaidPart) => {
    const { light, word } = lightOf(p.lies, helpOf(p)), wants = wantsContact(p.lies) && !p.cleaner, onIt = wants && helpOf(p) === 'contact', why = light === 'green' ? null : onIt ? `What hangs lies on layers of ${contact?.name ?? 'another filament'}. Not proven by a print.` : troubleWords(p.lies, (mm) => L.len(mm, 0), p.cleaner ? p.was : null, helpOf(p), left(p.key)), { stands } = p.lies, stuck = (wantsOurs(p.lies) && !(stands === 'falls' && helpOf(p) === 'fins')) || (stands === 'fins' && helpOf(p) === 'short'), ours = stuck && helpOf(p) !== 'partly' ? ways.ours(p.key, stands === 'falls' || stands === 'fins') : null, fins = stands === 'fins' && helpOf(p) !== 'fins' ? ways.fins?.(p.key) : null, name = nameOf(p.key), { tilt } = p, tilts = (on: boolean) => () => tiltIt(p.key, on);
    if (tilt?.on) return (
      <li key={p.key} data-testid="pose-part" data-light="yellow" data-stands="tilted">
        <button type="button" className="pose-line" title={`Show ${name}`} disabled={!show} onClick={() => show?.(idOf(p.key))}><i aria-hidden /><strong>{name}</strong><em>Tilted</em><span>{tiltWords(tilt).now}</span></button>
        <p className="pose-why">{tiltWords(tilt).stands} <button type="button" className="link-btn" disabled={disabled} data-testid="pose-upright" onClick={tilts(false)}>Stand it up again</button></p>
      </li>
    );
    return (
      <li key={p.key} data-testid="pose-part" data-light={light} data-stands={stands}>
        <button type="button" className="pose-line" title={`Show ${name}`} disabled={!show} onClick={() => show?.(idOf(p.key))}><i aria-hidden /><strong>{name}</strong><em>{word}</em><span>{lieWords(p.lies, (mm) => L.len(mm, 0))}</span></button>
        {freedWords(p, (mm) => L.len(mm, 0)) && <p className="pose-why" data-testid="pose-freed">{freedWords(p, (mm) => L.len(mm, 0))}</p>}
        {why && (
          <p className="pose-why">{why}{' '}
            {wantsFoot(p.lies) && helpOf(p) !== 'foot' && ways.foot && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-foot" onClick={() => ways.foot!(p.key)}>Add a joined foot</button>}{fins && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-fins" onClick={fins}>Add fins</button>}{p.cleaner && ' '}
            {p.cleaner && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-back" onClick={() => layBack(p.key)}>Lay it back</button>}
            {wants && !onIt && contact && <><button type="button" className="link-btn" disabled={disabled} data-testid="pose-contact" onClick={contact.use}>Hold it with {contact.name}</button>{' '}</>}
            {ours && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-ours" onClick={ours}>Our support</button>}{ours && ways.cut && ' '}
            {stuck && helpOf(p) !== 'ours' && ways.cut && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-cut" onClick={() => ways.cut!(p.key)}>Cut it</button>}
          </p>
        )}
        {tilt && <p className="pose-why" data-testid="pose-tilt-words">{tiltWords(tilt).offer} <button type="button" className="link-btn" disabled={disabled} data-testid="pose-tilt" onClick={tilts(true)}>Tilt {tilt.way} {tilt.deg}°</button></p>}
      </li>
    );
  };
  return (
    <section className="print-group pose" aria-label="Position for me" data-testid="pose">
      <div className="pose-top">
        {busy ? <button type="button" className="btn" data-testid="pose-stop" onClick={stopLaying}>Stop</button> : <button type="button" className="btn" disabled={disabled || !parts.length} data-testid="pose-all" onClick={() => lay(parts, true)}><WandSparkles aria-hidden /> Position for me</button>}
        {!busy && one && <button type="button" className="link-btn" disabled={disabled} data-testid="pose-one" onClick={() => lay([one], false)}>Only {nameOf(one)}</button>}
        {busy ? <span role="status" data-testid="pose-busy">{busy.done} of {busy.all} parts</span> : !one && !said && <span className="pose-hint">Lays every part for the best print</span>}
        <HelpMark name="How does it choose?" testId="pose-help">{helpLines(
          'First: a part has to print by itself. It stands on no tip and no thin neck, is not too tall for its foot, nothing of it begins in the air but small spots under a broad part, and no wide ceiling hangs over nothing.',
          'Then: what you see should come out smooth, so nothing of it hangs where another side does without.',
          'Then: little hangs at all, and the part is low.',
          contact ? 'The support of Bambu Studio is not counted, and never switched on by itself. Where no side helps, support with top layers that are made to come off is offered.' : 'The support of Bambu Studio is not counted and not switched on.',
          'Parts that you laid by hand stay as they are.',
          ...(tilting ? ['A whole figure may do better tilted, as its chin then leans out less. That is only offered, and only where it stands on a wide foot that is made with it.'] : []),
          `Good: nothing speaks against it. Needs a foot: a brim and a thin sheet round it hold it. On fins: a thin part stands on its edge, held by thin fins beside it. Rough below: it prints, but what you see hangs over nothing in places. Needs support: something of it hangs for more than ${positionDefaults.airMm} mm. May fall over: on no side does it stand.`,
          'All of this is worked out, not proven by a print.',
        )}</HelpMark>
      </div>
      {busy && <progress aria-label="Looking at the parts" value={busy.done} max={busy.all} />}
      {state.problem && <Problem severity="warning" message={state.problem} testId="pose-problem" />}
      {said && (
        <>
          <p className="print-cost" role="status" data-testid="pose-said">{said.parts.some((p) => p.tilt?.on) ? 'Tilted.' : doneWords(said.parts, look.length)}{turned && <> <button type="button" className="link-btn" disabled={disabled} data-testid="pose-undo" onClick={() => void undoModel()}>Undo</button></>}</p>
          {said.byHand.length > 0 && <p className="print-hint" data-testid="pose-by-hand">{listed(said.byHand.map(nameOf))} {said.byHand.length === 1 ? 'stays as you laid it' : 'stay as you laid them'}. <button type="button" className="link-btn" disabled={disabled} data-testid="pose-also" onClick={() => lay(parts, true, true)}>{said.byHand.length === 1 ? 'Lay it too' : 'Lay them too'}</button></p>}
          {look.length > 0 && <ul className="pose-list" data-testid="pose-look">{look.map(row)}</ul>}
          {good.length > 0 && (said.parts.length === 1 ? <ul className="pose-list">{good.map(row)}</ul> : <details className="pose-more" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary data-testid="pose-good">{good.length === said.parts.length ? 'Show how each lies' : `${good.length} good ${good.length === 1 ? 'part' : 'parts'}`}</summary>{open && <ul className="pose-list">{good.map(row)}</ul>}</details>)}
        </>
      )}
    </section>
  );
}
