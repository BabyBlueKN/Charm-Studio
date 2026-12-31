/** "Arrange by": each way to share the parts over plates with a small picture and what it takes, before one chooses (W-83 b). */
import { useId, type ReactNode } from 'react';
import type { PrintCost } from '../export/shownPart';
import type { ArrangeBy } from '../export/sheetRuns';
import { gramWords } from './layers';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costGrams, costTime } from './costs';
import { Group, Pick } from './parts';

type Row = ArrangeBy | 'hand';
const DOT = (x: number, y: number, r: number, full = true): ReactNode => <circle key={`${x} ${y}`} cx={x} cy={y} r={r} {...(full && { fill: 'currentColor' })} />;
const plate = (x: number): ReactNode => <rect key={x} x={x} y="4" width="14" height="16" rx="2" />;
/** Plates from above, but for the heights and the clock. */
const PICTURES: Readonly<Record<Row, ReactNode>> = {
  plates: <><rect x="8" y="3" width="18" height="18" rx="2" />{DOT(13, 8, 2.5)}{DOT(20.5, 8, 2.5, false)}{DOT(13, 15.5, 2.5, false)}{DOT(20.5, 15.5, 2.5)}</>,
  colour: <>{plate(2)}{plate(18)}{DOT(9, 8.5, 2.4)}{DOT(9, 15.5, 2.4)}{DOT(25, 8.5, 2.4, false)}{DOT(25, 15.5, 2.4, false)}</>,
  small: <>{plate(2)}{plate(18)}{DOT(9, 12, 4.6, false)}{DOT(22.5, 9, 1.2)}{DOT(27.5, 9, 1.2)}{DOT(22.5, 15, 1.2)}{DOT(27.5, 15, 1.2)}</>,
  height: <><path d="M2 20h14M18 20h14M4.5 20v-4h3.5v4M10.5 20v-4H14v4M20.5 20V5H24v15M26.5 20V5H30v15" /></>,
  figure: <>{plate(2)}{plate(18)}{DOT(9, 8, 2)}<path d="M6 17l3-6 3 6zM25 6l3.5 6h-7zM22.5 14h5v3.5h-5z" /></>,
  fast: <><circle cx="17" cy="12.5" r="8" /><path d="M17 8v4.5l3 2M14.5 1.800h5" /></>,
  hand: <><rect x="8" y="3" width="18" height="18" rx="2" />{DOT(13, 8, 2.5)}<path d="M15.5 15.5h6m-2-2 2 2-2 2" /></>,
};
export const WAY_NAMES: Readonly<Record<Row, string>> = { plates: 'Fewest plates', colour: 'By color', small: 'Small parts together', height: 'By height', figure: 'By file', fast: 'Fastest', hand: 'As you placed them' };
const MEANS: Readonly<Record<ArrangeBy, string>> = {
  plates: 'Several colors share a plate, one printed after another. The usual way.',
  colour: 'One color on each plate, so no filament is changed while it prints.',
  small: 'Small parts get plates of their own. Where the printer has a finer nozzle, they get a file of their own for it.',
  height: 'Low, middle and tall parts are apart, so the plates with low parts are done early.',
  figure: 'The parts of each file are on plates of their own.',
  fast: 'The one of these with the least hours.',
};

export function ArrangeWays({ ways, value, took, costs, hand, undo, disabled, onChoose, onUndo, onCompare, first, children }: {
  ways: readonly ArrangeBy[]; value: ArrangeBy; /** The way that "Fastest" took, when it is chosen. */ took: ArrangeBy | null;
  /** Missing: it is being worked out. */ costs: Readonly<Partial<Record<string, PrintCost>>>;
  /** Parts were moved by hand: what that takes; null: it is being worked out. Undefined: nothing was moved. */ hand: PrintCost | null | undefined;
  undo: boolean; disabled: boolean; onChoose: (w: ArrangeBy) => void; onUndo: () => void; /** Opens two ways beside each other. */ onCompare: () => void; /** Above the ways. */ first?: ReactNode; children?: ReactNode;
}) {
  const id = useId(), rows: readonly Row[] = hand === undefined ? ways : ['hand', ...ways], on: Row = hand === undefined ? value : 'hand';
  return (
    <Group title="Arrange by" testId="arrange" help={<HelpMark name="How do these differ?" testId="arrange-help">{helpLines(...ways.map((w) => `${WAY_NAMES[w]}: ${MEANS[w]}`), 'Parts that you hold stay where they are.', 'Waste is what is flushed when the color changes, with support and brim. ≈ is an estimate made here, not by the slicer.')}</HelpMark>}>
      {first}
      <div role="radiogroup" aria-labelledby={id} data-testid="arrange-ways" data-known={ways.every((w) => costs[w])}>
        <span id={id} hidden>Arrange by</span>
        {rows.map((w) => {
          const c = w === 'hand' ? hand : costs[w], ok = c && !('problem' in c) ? c : null, name = WAY_NAMES[w], here = w === on;
          const what = ok ? [`${ok.plates} ${ok.plates === 1 ? 'plate' : 'plates'}`, `${ok.changes || 'no'} ${ok.changes === 1 ? 'change' : 'changes'}`, `${gramWords(ok.binGrams)} waste`].join(', ') : c ? 'Does not fit' : 'Working it out…';
          return (
            <button key={w} type="button" role="radio" aria-checked={here} tabIndex={here ? 0 : -1} disabled={disabled} className={`arrange-way${here ? ' on' : ''}`} data-testid={`arrange-${w}`} onClick={() => { if (w !== 'hand') onChoose(w); }}>
              <svg viewBox="0 0 34 24" width="34" height="24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{PICTURES[w]}</svg>
              <span className="arrange-line"><strong>{name}{here && w === 'fast' && took && <span className="arrange-took">, {WAY_NAMES[took].toLowerCase()}</span>}</strong><span className="arrange-time">{ok && costTime(ok)}</span></span>
              <span className="arrange-line"><span className="arrange-what" title={c && 'problem' in c ? c.problem : undefined}>{what}</span><span className="arrange-grams">{ok && costGrams(ok)}</span></span>
            </button>
          );
        })}
      </div>
      {undo && <p className="print-hint" role="status">Arranged. <button type="button" className="link-btn" disabled={disabled} data-testid="arrange-undo" onClick={onUndo}>Undo</button></p>}
      <button type="button" className="link-btn arrange-compare" disabled={disabled} data-testid="arrange-compare" onClick={onCompare}>Compare two side by side</button>
      {children}
    </Group>
  );
}

/** Another printer takes some of the parts. */
export function ShareWith({ on, other, printers, sides, small, disabled, onChoose }: { on: boolean; other: string; printers: readonly { id: string; name: string }[]; /** What each printer does, once that is known. */ sides: readonly { name: string; cost: PrintCost }[]; /** Small parts are by themselves, so they go to the other one. */ small: boolean; disabled: boolean; onChoose: (id: string | null) => void }) {
  return (
    <div className="arrange-share" data-testid="share">
      <label className="check"><input type="checkbox" checked={on} disabled={disabled} data-testid="share-on" onChange={(e) => onChoose(e.target.checked ? other : null)} /> Share with a second printer</label>
      <HelpMark name="How are they shared?">{helpLines(small ? 'The small parts go to the second printer, the others to the first.' : 'So that both are done early, each has room for its colors, and few colors are needed on both.', 'Each printer gets a file of its own. Open a part in the list to send it to the other one, or drag it to a plate there. Parts that you hold stay on their printer.')}</HelpMark>
      {on && <Pick label="Second printer" value={other} options={printers} disabled={disabled} testId="share-other" onChoose={onChoose} />}
      {on && sides.length > 0 && <ul className="arrange-sides">{sides.map((s) => <li key={s.name} data-testid="share-side"><strong>{s.name}</strong> {'problem' in s.cost ? s.cost.problem : `${costTime(s.cost)}, ${s.cost.plates} ${s.cost.plates === 1 ? 'plate' : 'plates'}, ${costGrams(s.cost)}`}</li>)}</ul>}
    </div>
  );
}
