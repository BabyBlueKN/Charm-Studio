/** Two ways to arrange the parts beside each other, with a picture of each plate, before one is taken (W-83 d). */
import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { sheetLookInWorker } from '../export/client';
import type { PrintCost } from '../export/shownPart';
import type { ArrangeBy } from '../export/sheetRuns';
import type { SheetJob, SheetLook } from '../export/worker';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { WAY_NAMES } from './ArrangeWays';
import { costGrams, costTime } from './costs';
import { gramWords } from './layers';
import { PlatePicture } from './PlateStage';
import type { PlatesShown } from './plates';
import { plateWords } from './words';

export type Way = ArrangeBy | 'hand';
interface Laid { shown: PlatesShown | null; cost: PrintCost }
const FACTS: readonly { name: string; of: (c: Exclude<PrintCost, { problem: string }>) => string; much: (c: Exclude<PrintCost, { problem: string }>) => number }[] = [
  { name: 'Time', of: costTime, much: (c) => Math.round(c.seconds / 60) }, { name: 'Filament', of: costGrams, much: (c) => Math.round(c.grams) }, { name: 'Waste', of: (c) => gramWords(c.binGrams), much: (c) => Math.round(10 * c.binGrams) },
  { name: 'Changes', of: (c) => String(c.changes), much: (c) => c.changes }, { name: 'Plates', of: (c) => String(c.plates), much: (c) => c.plates },
];
/** `now`: how it is; `hand` when parts were moved. `asked`: the job for the other ways. `draw`: its plates. */
export function CompareWays({ ways, now, here, asked, draw, onTake, onClose }: { ways: readonly ArrangeBy[]; now: Way; here: Laid; asked: SheetJob; draw: (seen: SheetLook, job: SheetJob) => PlatesShown | null; onTake: (w: ArrangeBy) => void; onClose: () => void }) {
  const list: readonly Way[] = now === 'hand' ? ['hand', ...ways] : ways, [picked, setPicked] = useState<readonly [Way, Way]>([now, ways.find((w) => w !== now) ?? now]), [known, setKnown] = useState<Readonly<Partial<Record<Way, Laid>>>>({ [now]: here });
  useEffect(() => {
    let gone = false;
    for (const w of new Set(picked)) if (w !== 'hand' && !known[w]) sheetLookInWorker({ ...asked, arrange: w }).then((seen): Laid => ({ shown: draw(seen, asked), cost: seen.cost }), (e: unknown): Laid => ({ shown: null, cost: { problem: e instanceof Error ? e.message : String(e) } })).then((r) => { if (!gone) setKnown((k) => ({ ...k, [w]: r })); });
    return () => { gone = true; };
  }, [picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const costs = picked.map((w) => { const c = known[w]?.cost; return c && !('problem' in c) ? c : null; });
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal compare-ways" role="dialog" aria-modal="true" aria-labelledby="compare-title" data-testid="compare" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.defaultPrevented) onClose(); trapTab(e, e.currentTarget); }}>
        <div className="modal-head"><h2 id="compare-title">Compare two ways</h2><button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}><X /></button></div>
        <div className="compare-two">
          {picked.map((w, k) => {
            const laid = known[w], cost = costs[k], than = costs[1 - k];
            return (
              <section key={k} aria-label={k ? 'Right' : 'Left'} data-testid={`compare-${k}`} data-known={!!laid}>
                <select aria-label={k ? 'Way on the right' : 'Way on the left'} value={w} data-testid={`compare-way-${k}`} onChange={(e) => setPicked(k ? [picked[0], e.target.value as Way] : [e.target.value as Way, picked[1]])}>{list.map((v) => <option key={v} value={v}>{WAY_NAMES[v]}{v === now ? ' (now)' : ''}</option>)}</select>
                {laid && 'problem' in laid.cost ? <p className="print-hint">{laid.cost.problem}</p> : (
                  <dl className="compare-facts">{FACTS.map((f) => { const less = !!cost && !!than && f.much(cost) < f.much(than); return <div key={f.name} data-less={less}><dt>{f.name}</dt><dd>{cost ? f.of(cost) : '…'}{less && <><Check aria-hidden /><span className="sr-only">, the lower of the two</span></>}</dd></div>; })}</dl>
                )}
                <ul className="compare-plates">{laid?.shown?.plates.map((p) => <li key={p.key}><PlatePicture shown={p.size ?? laid.shown!} plate={p} /><span><strong>{p.name}</strong> {plateWords(p.parts.length, p.filaments)}</span></li>) ?? (laid ? null : <li role="status">Working it out…</li>)}</ul>
                <button type="button" className={`btn${w === now ? '' : ' btn-primary'}`} disabled={w === now || !laid?.shown} data-testid={`compare-take-${k}`} onClick={() => { if (w !== 'hand') onTake(w); }}>{w === now ? 'This is how it is now' : 'Take this one'}</button>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
