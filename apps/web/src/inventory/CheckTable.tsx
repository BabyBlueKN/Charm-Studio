/** What was read from a list or a picture, to check before anything is added (W-71). Every value can be put right; what was not sure is marked. */
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { usePrinting } from '../printing/printing';
import { Problem } from '../ui/Problem';
import { Fields, GramsLeft, Rolls } from './Fields';
import { FILAMENTS, type Filament } from './filaments';
import type { Given, Reading } from './given';
import { plainCatalogue, resolve } from './known';
import { StockName, words } from './parts';
import { wasAdded } from './readBefore';
import { sameRow } from './stock';

export function CheckTable({ reading, onAdd, onBack }: { reading: Reading; onAdd: (items: Filament[]) => void; onBack: () => void }) {
  const [rows, setRows] = useState<Given[]>(reading.rows), [open, setOpen] = useState<number | null>(null), cat = usePrinting((s) => s.catalog);
  const refs = useMemo(() => (cat ? resolve(rows.map((r) => ({ key: String(r.id), item: r.item })), cat, plainCatalogue(cat), true).refs : new Map()), [rows, cat]);
  const put = (id: number, change: Partial<Given>): void => setRows((all) => all.map((r) => (r.id === id ? { ...r, ...change } : r)));
  const on = rows.filter((r) => r.on), ready = on.filter((r) => FILAMENTS.keyOf(r.item)), look = rows.filter((r) => r.unsure.length).length;
  return (
    <section className="stock-check" aria-label="Check what was read" data-testid="stock-check">
      <div className="stock-say">
        <h2>Check before adding</h2>
        <p role="status" data-testid="check-says">{rows.length ? `${words(rows.length, 'filament')} read.${look ? ` ${look === 1 ? 'One is' : `${look} are`} marked: look at ${look === 1 ? 'it' : 'them'}.` : ''}` : 'No filament was recognised. Write the brand, the name and the colour.'}</p>
      </div>
      {reading.mark && wasAdded(reading.mark) && <Problem severity="warning" testId="check-again" message="The same filaments with the same day were added from a picture before. Add them only if this is another order." />}
      {reading.notes?.map((n) => <Problem key={n} severity="warning" message={n} />)}
      {reading.bad.map((b) => <Problem key={b.line} severity="warning" message={`Line ${b.line} is left out. ${b.why}`} />)}
      <ul className="stock-list">
        {rows.map((r) => {
          const ref = refs.get(String(r.id)), had = r.on ? sameRow(r.item) : undefined, name = [r.item.product, r.item.colour].filter(Boolean).join(' ') || 'filament', set = (item: Filament): null => { put(r.id, { item, on: true }); return null; };
          return (
            <li key={r.id} className={`stock-row${r.on ? '' : ' off'}${r.unsure.length ? ' unsure' : ''}`} data-testid="check-row">
              <div className="stock-line">
                <label className="check stock-on"><input type="checkbox" checked={r.on} aria-label={`Add ${name}`} data-testid="check-on" onChange={(e) => put(r.id, { on: e.target.checked })} /></label>
                <StockName item={r.item} at={ref} />
                <Rolls item={r.item} set={set} name={name} />
                <GramsLeft item={r.item} set={set} name={name} />
                <button type="button" className="icon-btn stock-open" aria-expanded={open === r.id} aria-label={`Change ${name}`} title="Change it" data-testid="check-open" onClick={() => setOpen(open === r.id ? null : r.id)}><ChevronDown aria-hidden /></button>
              </div>
              {r.cut && <img className={`stock-cut${open === r.id ? ' large' : ''}`} src={r.cut} alt={`${name} in the picture`} data-testid="check-cut" />}
              {r.unsure.map((u) => <p key={u} className="stock-note warn" data-testid="check-unsure"><strong>Look at this.</strong> {u}</p>)}
              {had && <p className="stock-note" data-testid="check-had">{reading.stock ? 'Already on your list: this takes its place.' : `Already on your list: ${words(had.item.rolls, 'roll')}, then ${had.item.rolls + r.item.rolls}.`}</p>}
              {open === r.id && <Fields item={r.item} set={set} maker={ref && !ref.own ? ref.spool : undefined} numbers={false} />}
            </li>
          );
        })}
      </ul>
      <div className="stock-foot">
        <button type="button" className="btn" data-testid="check-back" onClick={onBack}>Back</button>
        <button type="button" className="btn btn-primary" disabled={!ready.length || ready.length < on.length} data-testid="check-add" onClick={() => onAdd(ready.map((r) => r.item))}>{ready.length ? `Add ${words(ready.length, 'filament')}` : 'Add'}</button>
      </div>
    </section>
  );
}
