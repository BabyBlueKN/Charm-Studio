/** Which slot of the AMS holds which filament, and what hangs outside, for each plate: the same numbers as in the saved file (W-65). */
import { useMemo, type ReactNode } from 'react';
import type { Spool } from '@charm-studio/catalog';
import { usePrinting } from '../printing/printing';
import { loadListsFor, slotsOf, type PlateLoad } from '@charm-studio/bambu3mf/load';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Group } from './parts';
import { shortSpool } from './words';
import { keyOfList, planLoads, stillToLoad } from '../printers/load';
import { doneOf, useSaid } from '../printers/said';
import { useSubjectHere } from '../inventory/NeedLine';
import { LoadedThese, LoadThese, SayLoaded, useModelOf, useThere } from '../printers/LoadThese';
import { slotName } from '../printers/place';
import { WhichPrinter } from '../printers/WhichPrinter';

/** One filament of the file, in the order of its numbers. */
export interface Loaded { name: string; colour: string; hex: string; /** Null: there is no list of what is at home. */ have: boolean | null; near: { spool: Spool; words: string } | null; /** Prints with another one instead, where that can be changed here. */ use?: (spool: Spool) => void }
/** Plates in words: "Plate 2", "Plates 1 and 3", "Plates 1 to 4". */
export const platesInWords = (plates: readonly number[], names?: readonly string[]): string => {
  if (names?.some((name, k) => name !== `Plate ${k + 1}`)) return plates.map((k) => names[k]).join(' and ');
  const n = plates.map((k) => k + 1), run = n.length > 2 && n.at(-1)! - n[0]! === n.length - 1;
  return n.length < 2 ? `Plate ${n[0]}` : run ? `Plates ${n[0]} to ${n.at(-1)}` : `Plates ${n.slice(0, -1).join(', ')} and ${n.at(-1)}`;
};

export function GoesWhere({ printer, plates, names, filaments, twoNozzles, outside, disabled, onUseNear, mainNozzle, inside, parted, children }: {
  printer: string;
  plates: readonly PlateLoad[];
  /** What the plates are called, where that is not "Plate 1" and so on. */
  names?: readonly string[];
  filaments: readonly Loaded[];
  /** It has two nozzles, and the file leaves it to Bambu Studio which filament goes to which. */
  twoNozzles?: boolean;
  /** A roll outside feeds its second nozzle. */
  outside?: boolean;
  disabled?: boolean;
  /** Takes the nearest one at home for each that is not there. */
  onUseNear?: () => void;
  /** The roll outside prints only the contact of the support. */
  mainNozzle?: boolean;
  /** In the group of its printer: the lists alone. */
  inside?: boolean;
  /** Painted parts are on more plates than they fill, for their colours. */
  parted?: boolean;
  /** Below the lists. */
  children?: ReactNode;
}) {
  const model = useModelOf(printer), catalog = usePrinting((s) => s.catalog), lists = useMemo(() => loadListsFor(plates, model, catalog, filaments), [plates, model, catalog, filaments]), beyond = Math.max(...slotsOf(model));
  // What is in the printer now, when it is known: then its own slots take the place of the numbers of the file.
  const { rolls, from, mine } = useThere(printer, outside), subject = useSubjectHere(), done = useSaid((s) => doneOf(from === 'person' ? s.done : null, mine, subject));
  const { still, gone } = useMemo(() => (rolls ? stillToLoad(lists, filaments, rolls, done) : { still: lists, gone: [] }), [lists, filaments, rolls, done]), plan = useMemo(() => rolls && planLoads(still, filaments, rolls), [still, filaments, rolls]);
  // The next list that is not all there, for "I have loaded these": each slot once, the roll outside after the last of them.
  const step = plan?.steps.find((s) => s.rows.some((r) => !r.there && r.at)), todo = new Map<number, number>(), puts = (k: number, filament: number): void => { if (!todo.has(k)) todo.set(k, filament); };
  if (!rolls) for (const r of lists[0]?.rows ?? []) { if (!r.over) puts(r.slot === null ? beyond : r.slot - 1, r.filament); }
  else for (const r of step?.rows ?? []) if (!r.there && r.at) { const q = rolls.find((l) => slotName(l, rolls) === r.at); puts(!q || q.ams === null ? beyond : q.slot - 1, r.filament); }
  // The list that is said to be loaded with one press.
  const next = (step && lists.find((l) => l.plates.join() === step.plates.join())) ?? lists[0];
  const missing = filaments.filter((f, i) => f.have === false && f.near && plates.some((p) => p.filaments.includes(i + 1)));
  const all = (
    <>
      <WhichPrinter printer={printer} />
      {plan ? <LoadThese printer={printer} plan={plan} gone={gone.map((l) => l.plates)} filaments={filaments} plates={plates.length} words={(on) => platesInWords(on, names)} disabled={disabled} /> : lists.map(({ plates: on, rows }) => (
        <table key={on.join()} className="goes-where" data-testid="goes-where-list">
          <caption className={inside && lists.length < 2 ? 'sr-only' : undefined}>{printer}{plates.length > 1 && `, ${lists.length > 1 ? platesInWords(on, names).toLowerCase() : 'all plates'}`}</caption>
          <tbody>
            {rows.map((r) => {
              const f = filaments[r.filament - 1];
              return (
                <tr key={`${r.filament} ${r.slot}`} data-filament={r.filament}>
                  <th scope="row">{r.over ? 'No slot left' : r.slot === null ? 'Roll outside' : `Slot ${r.slot}`}</th>
                  <td>
                    <span className="goes-name"><i style={{ background: f?.hex }} aria-hidden /><span>{f ? shortSpool(f.name, f.colour) : 'Any filament'}{r.on && <span className="goes-note">{platesInWords(r.on, names).toLowerCase()}</span>}</span></span>
                    {f?.have === false && <span className="goes-note" data-testid="goes-missing"><strong>Not at home.</strong>{f.near && ` Nearest: ${shortSpool(f.near.spool.product, f.near.spool.colour)}, ${f.near.words}.`}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ))}
      {from !== 'printer' && mine && next && <LoadedThese printer={mine} list={{ subject, key: keyOfList(next, filaments) }} slots={todo} filaments={filaments} of={lists.length > 1 ? platesInWords(next.plates, names).toLowerCase() : null} />}
      {missing.length > 0 && onUseNear && <button type="button" className="btn" disabled={disabled} data-testid="goes-near" onClick={onUseNear}>{missing.length > 1 ? 'Print with the nearest I have' : `Print with ${shortSpool(missing[0]!.near!.spool.product, missing[0]!.near!.spool.colour)}`}</button>}
      {!rolls && lists.some((l) => l.rows.some((r) => r.over)) && <p className="print-hint">{model?.tools ? `The ${printer} has tools for ${slotsOf(model).length} colors at once. Join colors above.` : `One AMS has ${slotsOf(model).length} slots. Join colors above, or use a second AMS.`}</p>}
      {parted && <p className="print-hint" data-testid="goes-parted">The painted parts are on more plates because their colors do not fit into the printer at once.</p>}
      {!rolls && lists.length > 1 && <p className="print-hint">Change the filaments between these plates.</p>}
      {from !== 'printer' && mine && <SayLoaded printer={mine} filaments={filaments} outside={outside} from={from} />}
      {children}
    </>
  );
  if (inside) return <div data-testid="goes-where">{all}</div>;
  return (
    <Group title={rolls ? 'Load these filaments' : 'What goes where'} testId="goes-where" help={<HelpMark name="What goes where: what is this?">{helpLines(
      rolls ? `These are the slots of your ${printer} and what ${from === 'printer' ? 'it says' : 'you said'} is in them. Bambu Studio numbers the filaments of a file in its own way: before you press Print there, check that each one gets the slot that is named here.` : `Put the filaments into the ${model?.tools ? 'slots' : 'AMS'} of your ${printer} like this before you print. ${model?.tools ? 'Bambu Studio numbers the filaments of a file one after another: before you press Print there, check that each one gets the slot that is named here.' : 'The numbers are those that Bambu Studio shows for this file.'}`,
      outside && !mainNozzle && 'The AMS feeds the main nozzle. The roll outside feeds the second nozzle: the filament there needs no flushing, so it is the one that saves the most.',
      !!model?.tools && `Each slot has a tool of its own, so nothing is flushed at a change of color. A little goes onto a small tower each time.${model.tools.flexibleOnly.length ? ` Slot ${model.tools.flexibleOnly.join(' and ')} takes only thick TPU.` : ''}`,
      twoNozzles && 'Bambu Studio chooses the nozzles for this file when it slices.',
    )}</HelpMark>}>{all}</Group>
  );
}
