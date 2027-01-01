/** "Load these filaments" on the Print page (W-85): what of a print is in the printer, what goes in and where, what comes out, and what is not at home. Said by the printer, or by the person where it is not heard. */
import { useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import { needsFlexibleTool, findSpool, type PrinterModel } from '@charm-studio/catalog';
import { allSlotsOf } from '@charm-studio/bambu3mf/load';
import { useNeedsHere } from '../inventory/NeedLine';
import { aboutGrams } from '../print/costs';
import type { Loaded } from '../print/GoesWhere';
import { shortSpool } from '../print/words';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { planWords, runsOut, spoolIn, type LoadPlan } from './load';
import { named, rollName, type Placed } from './place';
import { printerOf, saidUnder, useLivePrinters, usePrinters } from './printers';
import { rollsSaid, sayLoaded, saySlots, undoLoaded, useSaid, type Loading, type SaidSlot } from './said';
import type { Roll } from './status';
import './printers.css';

/** The printer of a list, by its name on the page. Of several of one model only the first word counts, as `saidUnder` puts a number behind it. */
export const useModelOf = (printer: string): PrinterModel | undefined => usePrinting((s) => s.catalog?.printers.find((p) => p.name === `Bambu Lab ${printer.split(':')[0]}`));
/** What is in the printer now. `from`: who says so. `mine`: under what the person's word is kept, never the printer's name; null: there are several of this model, and it was not said which is meant. `outside`: the print takes a roll from outside. */
export function useThere(printer: string, outside = false): { rolls: Roll[] | null; from: 'printer' | 'person' | null; mine: string | null } {
  const { list } = useLivePrinters(), which = usePrinters((s) => s.which), live = printerOf(list, printer, which), mine = saidUnder(list, printer, which), said = useSaid((s) => (mine === null ? undefined : s.all[mine])), cat = usePrinting((s) => s.catalog), model = useModelOf(printer);
  const heard = useMemo(() => (live?.link === 'on' && live.rolls?.some((r) => r.ams !== null) ? named(live.rolls, cat) : null), [live, cat]);
  const rolls = useMemo(() => rollsSaid(said, allSlotsOf(model), outside), [said, model, outside]);
  return heard ? { rolls: heard, from: 'printer', mine } : { rolls, from: rolls && 'person', mine };
}

const Dot = ({ hex }: { hex: string | null | undefined }) => <i style={{ background: hex ?? 'transparent' }} aria-hidden />;
export function LoadThese({ printer, plan, gone, filaments, plates, words, disabled }: { printer: string; plan: LoadPlan; /** Lists that had their turn: their plates. */ gone: readonly (readonly number[])[]; filaments: readonly Loaded[]; /** How many there are. */ plates: number; /** Plates in words. */ words: (plates: readonly number[]) => string; disabled?: boolean | undefined }) {
  const needs = useNeedsHere(), cat = usePrinting((s) => s.catalog);
  const buy = new Set(plan.steps.flatMap((s) => s.rows.filter((r) => !r.there && filaments[r.filament - 1]?.have === false).map((r) => r.filament))).size;
  const takes = (f: Loaded): number => (needs?.uses ?? []).reduce((n, u) => (u.of.name === f.name && u.of.colourName === f.colour ? n + u.grams : n), 0);
  const row = (now: Placed, k: number) => {
    const f = filaments[now.filament - 1], short = f && now.there ? runsOut(now.roll, takes(f)) : null, near = now.near, spool = near && spoolIn(cat, near.roll), use = spool && f?.use;
    return (
      <tr key={`${now.filament} ${k}`} data-filament={now.filament} data-there={now.there}>
        <th scope="row">{now.at ?? 'No slot left'}</th>
        <td>
          <span className="goes-name"><Dot hex={f?.hex} /><span>{f ? shortSpool(f.name, f.colour) : 'Any filament'}{now.on && <span className="goes-note">{words(now.on).toLowerCase()}</span>}</span></span>
          {now.there ? <span className="goes-note goes-there" data-testid="goes-there"><Check aria-hidden /> In the printer</span> : now.at && (
            <span className="goes-note" data-testid="goes-put">{f?.have ? 'Put it in, you have it' : 'Put it in'}{now.out && <>, take out <Dot hex={now.out.hex} /> {rollName(now.out)}</>}{now.unknown && '. A roll is in there that is not known: look which it is'}</span>
          )}
          {short && <span className="goes-note" data-testid="goes-short"><strong>May run out:</strong> about {short.left} g left, this print takes {aboutGrams(takes(f!))}.</span>}
          {!now.there && f?.have === false && <span className="goes-note" data-testid="goes-missing"><strong>To buy.</strong>{f.near && ` Nearest at home: ${shortSpool(f.near.spool.product, f.near.spool.colour)}, ${f.near.words}.`}</span>}
          {near && <span className="goes-note goes-near" data-testid="goes-near-there"><span className="goes-pair" aria-hidden><Dot hex={f?.hex} /><Dot hex={near.roll.hex} /></span><span>{near.at} has {rollName(near.roll)}, {near.words}.</span>{use && <button type="button" className="btn" disabled={disabled} onClick={() => use(spool)}>Use it</button>}</span>}
        </td>
      </tr>
    );
  };
  return (
    <>
      <p className="load-sum" role="status" data-testid="load-sum">{planWords(plan, buy)}</p>
      {gone.length > 0 && <p className="print-hint" data-testid="load-done">Loaded before: {gone.map(words).join(', ').toLowerCase()}.</p>}
      {plan.steps.map((s, k) => (
        <table key={s.plates.join()} className="goes-where" data-testid="goes-where-list">
          <caption>{plan.steps.length + gone.length > 1 ? `${gone.length + k + 1}. ${words(s.plates)}` : `${printer}${plates > 1 ? ', all plates' : ''}`}</caption>
          <tbody>{s.rows.map(row)}</tbody>
        </table>
      ))}
      {plan.steps.some((s) => s.rows.some((r) => r.over)) && <p className="print-hint">There are not enough slots for this plate. Join colors above, or use a second AMS.</p>}
      {plan.steps.length > 1 && <p className="print-hint" data-testid="load-order">{plan.moved ? 'Print the plates in this order: it needs the fewest changes.' : 'Change the filaments between these plates.'}</p>}
    </>
  );
}

/** For a printer that is not heard: one press says that all of a list is in it. `slots`: which filament of the file is in which slot, counted from 0; none: all of it is there. */
export function LoadedThese({ printer, slots, filaments, of, list }: { list: Loading; printer: string; slots: ReadonlyMap<number, number>; filaments: readonly Loaded[]; /** Which plates, when there are several lists. */ of: string | null }) {
  const undo = useSaid((s) => s.before?.printer === printer && s.done?.subject === list.subject), pressed = useRef(false);
  const what = new Map([...slots].flatMap(([k, n]) => { const f = filaments[n - 1]; return f ? [[k, { name: f.name, colour: f.colour, hex: f.hex.slice(0, 7) }] as const] : []; }));
  return (
    <>
      {undo && <p className="print-hint" role="status" data-testid="loaded-said">You said that they are loaded. <button type="button" className="link-btn" data-testid="loaded-undo" ref={(b) => { if (b && pressed.current) b.focus(); pressed.current = false; }} onClick={undoLoaded}>Undo</button></p>}
      {what.size > 0 && <button type="button" className="btn" data-testid="loaded-these" onClick={() => { pressed.current = true; saySlots(printer, what, list); }}>I have loaded these{of && ` (${of})`}</button>}
    </>
  );
}

const keyOf = (s: { name: string; colour: string }): string => `${s.name}|${s.colour}`;
/** For a printer that is not heard: the person says what is in each slot. */
export function SayLoaded({ printer, filaments, outside, from }: { printer: string; filaments: readonly Loaded[]; outside?: boolean | undefined; from: 'person' | null }) {
  const cat = usePrinting((s) => s.catalog), owned = useOwned((s) => s.list), said = useSaid((s) => s.all[printer]), model = useModelOf(printer), slots = allSlotsOf(model), last = Math.max(...slots);
  const here = filaments.map(({ name, colour, hex }) => ({ name, colour, hex: hex.slice(0, 7) })), mine = useMemo(() => (cat ? owned.flatMap((o) => { const s = findSpool(cat.filaments, o.productId, o.colour); return s ? [{ name: s.product, colour: s.colour, hex: s.hex }] : []; }) : []), [cat, owned]);
  const known = new Map([...said ?? [], ...mine, ...here].flatMap((s) => (s && s !== 'empty' ? [[keyOf(s), s] as const] : []))), inPrint = new Set(here.map(keyOf)), others = [...known].filter(([k]) => !inPrint.has(k)).sort(([a], [b]) => a.localeCompare(b));
  const option = ([k, s]: readonly [string, { name: string; colour: string }]) => <option key={k} value={k}>{shortSpool(s.name, s.colour)}</option>;
  return (
    <details className="say-loaded" data-testid="say-loaded">
      <summary>{from ? 'You said what is loaded. Change it' : 'Say what is in the printer'}</summary>
      {[...slots.map((s) => s - 1), ...(outside ? [last] : [])].map((k) => {
        const s: SaidSlot = said?.[k] ?? null, special = model?.tools?.flexibleOnly;
        const fits = ([, roll]: [string, { name: string }]) => !special?.length || special.includes(k + 1) === needsFlexibleTool(model, cat, roll);
        return (
          <label key={k}><span>{k < last ? `Slot ${k + 1}` : 'Roll outside'}</span>
            <select value={s === null ? '' : s === 'empty' ? 'empty' : keyOf(s)} data-testid="say-slot" onChange={(e) => sayLoaded(printer, k, e.target.value === 'empty' ? 'empty' : known.get(e.target.value) ?? null)}>
              <option value="">Not known</option><option value="empty">Empty</option>
              <optgroup label="In this print">{[...known].filter(fits).filter(([key]) => inPrint.has(key)).map(option)}</optgroup>
              {others.length > 0 && <optgroup label="My filaments">{others.filter(fits).map(option)}</optgroup>}
            </select>
          </label>
        );
      })}
    </details>
  );
}
