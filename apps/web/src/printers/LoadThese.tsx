/** "Load these filaments" on the Print page (W-85): what of a print is in the printer, what goes in and where, what comes out, and what is not at home. Said by the printer, or by the person where it is not heard. */
import { useMemo } from 'react';
import { Check } from 'lucide-react';
import { findSpool } from '@charm-studio/catalog';
import type { LoadList } from '@charm-studio/bambu3mf/load';
import { splitterDefaults } from '@charm-studio/defaults';
import { useNeedsHere } from '../inventory/NeedLine';
import { aboutGrams } from '../print/costs';
import type { Loaded } from '../print/GoesWhere';
import { shortSpool } from '../print/words';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { planLoads, planWords, runsOut, spoolIn } from './load';
import { named, rollName, type Placed } from './place';
import { printerOf, useLivePrinters } from './printers';
import { rollsSaid, sayLoaded, useSaid, type SaidSlot } from './said';
import type { Roll } from './status';
import './printers.css';

const SLOTS = splitterDefaults.project.amsSlots;
/** What is in the printer now. `from`: who says so. */
export function useThere(printer: string): { rolls: Roll[] | null; from: 'printer' | 'person' | null } {
  const { list } = useLivePrinters(), live = printerOf(list, printer), said = useSaid((s) => s.all[printer]), cat = usePrinting((s) => s.catalog);
  const heard = useMemo(() => (live?.link === 'on' && live.rolls?.some((r) => r.ams !== null) ? named(live.rolls, cat) : null), [live, cat]);
  if (heard) return { rolls: heard, from: 'printer' };
  const rolls = rollsSaid(said, SLOTS);
  return { rolls, from: rolls && 'person' };
}

const Dot = ({ hex }: { hex: string | null | undefined }) => <i style={{ background: hex ?? 'transparent' }} aria-hidden />;
export function LoadThese({ printer, lists, rolls, filaments, plates, words, disabled }: { printer: string; lists: readonly LoadList[]; rolls: readonly Roll[]; filaments: readonly Loaded[]; /** How many there are. */ plates: number; /** Plates in words. */ words: (plates: readonly number[]) => string; disabled?: boolean | undefined }) {
  const plan = useMemo(() => planLoads(lists, filaments, rolls), [lists, filaments, rolls]), needs = useNeedsHere(), cat = usePrinting((s) => s.catalog);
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
      {plan.steps.map((s, k) => (
        <table key={s.plates.join()} className="goes-where" data-testid="goes-where-list">
          <caption>{plan.steps.length > 1 ? `${k + 1}. ${words(s.plates)}` : `${printer}${plates > 1 ? ', all plates' : ''}`}</caption>
          <tbody>{s.rows.map(row)}</tbody>
        </table>
      ))}
      {plan.steps.some((s) => s.rows.some((r) => r.over)) && <p className="print-hint">There are not enough slots for this plate. Join colours above, or use a second AMS.</p>}
      {plan.steps.length > 1 && <p className="print-hint" data-testid="load-order">{plan.moved ? 'Print the plates in this order: it needs the fewest changes.' : 'Change the filaments between these plates.'}</p>}
    </>
  );
}

const keyOf = (s: { name: string; colour: string }): string => `${s.name}|${s.colour}`;
/** For a printer that is not heard: the person says what is in each slot. */
export function SayLoaded({ printer, filaments, outside, from }: { printer: string; filaments: readonly Loaded[]; outside?: boolean | undefined; from: 'person' | null }) {
  const cat = usePrinting((s) => s.catalog), owned = useOwned((s) => s.list), said = useSaid((s) => s.all[printer]);
  const here = filaments.map(({ name, colour, hex }) => ({ name, colour, hex: hex.slice(0, 7) })), mine = useMemo(() => (cat ? owned.flatMap((o) => { const s = findSpool(cat.filaments, o.productId, o.colour); return s ? [{ name: s.product, colour: s.colour, hex: s.hex }] : []; }) : []), [cat, owned]);
  const known = new Map([...said ?? [], ...mine, ...here].flatMap((s) => (s && s !== 'empty' ? [[keyOf(s), s] as const] : []))), inPrint = new Set(here.map(keyOf)), others = [...known].filter(([k]) => !inPrint.has(k)).sort(([a], [b]) => a.localeCompare(b));
  const option = ([k, s]: readonly [string, { name: string; colour: string }]) => <option key={k} value={k}>{shortSpool(s.name, s.colour)}</option>;
  return (
    <details className="say-loaded" data-testid="say-loaded">
      <summary>{from ? 'You said what is loaded. Change it' : 'Say what is in the printer'}</summary>
      {Array.from({ length: SLOTS + (outside ? 1 : 0) }, (_, k) => {
        const s: SaidSlot = said?.[k] ?? null;
        return (
          <label key={k}><span>{k < SLOTS ? `Slot ${k + 1}` : 'Roll outside'}</span>
            <select value={s === null ? '' : s === 'empty' ? 'empty' : keyOf(s)} data-testid="say-slot" onChange={(e) => sayLoaded(printer, k, e.target.value === 'empty' ? 'empty' : known.get(e.target.value) ?? null)}>
              <option value="">Not known</option><option value="empty">Empty</option>
              <optgroup label="In this print">{[...known].filter(([key]) => inPrint.has(key)).map(option)}</optgroup>
              {others.length > 0 && <optgroup label="My filaments">{others.map(option)}</optgroup>}
            </select>
          </label>
        );
      })}
    </details>
  );
}
