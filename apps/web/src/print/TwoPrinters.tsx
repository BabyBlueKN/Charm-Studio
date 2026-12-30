/** A figure over two printers (W-65): which part goes on which, one click to move one, and one project for each. */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { printerById, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { shareDefaults, tinyFileDefaults } from '@charm-studio/defaults';
import { outsideNozzle, slotsOf } from '@charm-studio/bambu3mf/load';
import { shareParts } from '@charm-studio/bambu3mf/share';
import { figureColoursInWorker, figureShareInWorker } from '../export/client';
import type { FigureShare, MoreFilament, PrintCost } from '../export/shownPart';
import type { PiecePlaces } from '../printing/purgePlaces';
import type { InkPlan } from '../printing/spools';
import type { Made } from '../printing/madeFiles';
import { contactIn, makeShares, splitJob, type OtherWay } from '../split/inkChoice';
import { plateOf, useSecondNozzle } from '../split/plates';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costTime } from './costs';
import { GoesWhere, type Loaded } from './GoesWhere';
import { openLayers } from './layers';
import { Group, Pick } from './parts';
import type { PlatesShown } from './plates';
import { SecondNozzle } from './SecondNozzle';
import { platesOf, wayOf } from './useSplitPlates';
import { shortSpool } from './words';

/** Two printers of the owner: the one that is chosen, and this. Kept while the app is open. `fine`: instead two files for the same printer, the second with the tiny parts for a fine nozzle. */
const useShare = create<{ on: boolean; /** Null: nobody chose, so as it is best. */ fine: boolean | null; other: string | null; moved: Readonly<Record<string, 0 | 1>>; subject: string }>(() => ({ on: false, fine: null, other: null, moved: {}, subject: '' }));
/** The two that share, when nobody chose. */
export const PAIR = ['N2S', 'N6'] as const;
const NONE: Readonly<Record<string, 0 | 1>> = {};
let states = 0;
interface Known { of: string; at: number[] | null; pegs: boolean; seconds: [number, number][] }
interface Side { of: string; /** The same without what was put by hand. */ laid: string; shares: (FigureShare | null)[] }
export type Part = { key: string; name: string; /** Its place among the held parts. */ index: number; /** So small, as it is printed, that a fine nozzle is better for it. */ tiny: boolean };

/** Whether tiny parts can have a file of their own: some are tiny and some are not, and the printer has a finer nozzle than the chosen one. */
export const canFine = (catalog: BambuCatalog | null, printer: string | null, parts: readonly Part[], nozzleMm: number): boolean =>
  !!catalog && !!printer && nozzleMm > tinyFileDefaults.nozzleMm && new Set(parts.map((p) => p.tiny)).size > 1 && !!printerById(catalog, printer)?.presets.some((p) => p.nozzleMm === tinyFileDefaults.nozzleMm);

export interface Sharing {
  /** The parts are shared now. */
  on: boolean;
  /** Not over two printers: the tiny parts are in a file of their own, for a fine nozzle. */
  fine: boolean;
  /** Both files can be made now. */
  ready: boolean;
  problem: string | null;
  /** The plates of both printers, each with the name of its printer. */
  shown: PlatesShown | null;
  /** How many files there are. */
  files: number;
  /** The printers that get one. */
  to: readonly string[];
  /** What all of them take together; undefined while that is not known. */
  takes: PrintCost | undefined;
  /** The file of each printer, one after the other. */
  make: () => Promise<Made | null>;
  /** What the files depend on, besides the choices of the page. */
  of: readonly unknown[];
  /** The plates of each printer that has any. */
  sides: readonly { name: string; plates: readonly string[] }[];
  /** The roll for the contact of the support in each file, and its number in that job: what one printer can, the other may not. */
  contacts: readonly (ReturnType<typeof contactIn>)[];
  known: Known | null; at: readonly number[] | null; now: readonly (FigureShare | null)[] | null; moved: Readonly<Record<string, 0 | 1>>; pair: readonly [string, string]; label: (k: number) => string; choose: (change: { on?: boolean; fine?: boolean; other?: string; moved?: Readonly<Record<string, 0 | 1>> }) => void;
}

/** `lookKey`: the parts as the export worker holds them, in the order of `parts`; `stamp`: what tells one state of all choices from another. */
export function useSharing({ catalog, plan, printer, subject, lookKey, stamp, parts, held, pegs, fineFirst, places, hand, printers, nozzleMm }: { /** All parts that are held, by their keys. */ held: readonly string[]; /** The loose pegs are printed too. */ pegs: boolean; /** The tiny parts have a file of their own unless that is turned off. */ fineFirst: boolean; /** The nozzle that is chosen. */ nozzleMm: number; /** What was put on other plates by hand. Not in `stamp`: the plates from before are shown until those with it are there. */ hand: unknown; catalog: BambuCatalog | null; plan: readonly InkPlan[] | null; printer: string | null; subject: string; lookKey: string | null; stamp: readonly unknown[]; parts: readonly Part[]; places: PiecePlaces; printers: readonly { id: string; name: string }[] }): Sharing {
  const s = useShare(), usual = PAIR.find((p) => p !== printer)!, other = s.other && s.other !== printer ? s.other : usual, mine = s.subject === subject, moved = mine ? s.moved : NONE, fine = ((mine ? s.fine : null) ?? (fineFirst && !(s.on && mine))) && !!catalog && canFine(catalog, printer, parts, nozzleMm), on = ((s.on && mine && parts.length > 1) || fine) && !!catalog && !!plan && !!printer, pair = [printer ?? '', fine ? printer ?? '' : other] as const;
  const onSide = (k: number): OtherWay => ({ printerId: pair[k]!, ...(fine && k === 1 && { nozzleMm: tinyFileDefaults.nozzleMm, order: 'layers' as const, mainNozzle: true as const }), ...(fine ? { file: k as 0 | 1, set: k ? 'tiny' as const : 'large' as const } : k === 1 && { set: null }) });
  const [known, setKnown] = useState<Known | null>(null), [side, setSide] = useState<Side | null>(null), [problem, setProblem] = useState<{ of: string; says: string } | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => String(++states), [...stamp, printer, other, fine, lookKey, catalog]), label = (k: number): string => fine ? `${k ? tinyFileDefaults.nozzleMm : nozzleMm} mm nozzle` : (printers.find((p) => p.id === pair[k])?.name ?? 'Printer').replace(/^Bambu Lab /, ''), keys = held;
  const ask = async (k: number, only: readonly number[], look = false): Promise<FigureShare | null> => { const job = splitJob(catalog!, plan!, onSide(k)); return job && lookKey ? figureShareInWorker({ ...wayOf(job, lookKey, keys), only, look }) : null; };
  const contacts = useMemo(() => [0, 1].map((k) => (on ? contactIn(splitJob(catalog!, plan!, onSide(k)), catalog!) : null)), [on, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const wrong = (e: unknown): void => setProblem({ of: state, says: e instanceof Error ? e.message : String(e) });
  useEffect(() => {
    if (!on || !lookKey) return;
    let gone = false;
    void (async () => {
      try {
        const all = await figureColoursInWorker(lookKey, !splitJob(catalog!, plan!)?.painted), colours = all && parts.map((p) => all[p.index]!), some = !!all && all.length > held.length && pegs, seconds: [number, number][] = [];
        if (!colours || gone) return;
        if (fine) { setKnown({ of: state, at: parts.map((p) => (p.tiny ? 1 : 0)), pegs: some, seconds: parts.map(() => [0, 0]) }); return; }
        for (let i = 0; i < parts.length; i++) {
          const both: number[] = [];
          for (const k of [0, 1]) { const r = await ask(k, [parts[i]!.index]); if (gone || !r) return; both.push('problem' in r.cost ? Infinity : r.cost.seconds); }
          seconds.push([both[0]!, both[1]!]);
        }
        const room = [0, 1].map((k) => slotsOf(printerById(catalog!, pair[k]!)).length + (outsideNozzle(printerById(catalog!, pair[k]!)) === null || !useSecondNozzle.getState().partsToo.includes(pair[k]!) ? 0 : 1)) as [number, number];
        setKnown({ of: state, at: shareParts(seconds.map((v, i) => ({ seconds: v, colours: colours[i]! })), room, shareDefaults), pegs: some, seconds });
      } catch (e) { if (!gone) wrong(e); }
    })();
    return () => { gone = true; };
  }, [on, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = known?.of === state ? known : null, at = useMemo(() => fresh?.at?.map((k, i) => (fine ? undefined : moved[parts[i]!.key]) ?? k) ?? null, [fresh, moved, parts, fine]), way = at?.join('') ?? '';
  // The loose pegs go with the printer that has the first part.
  const pegsOn = fine ? 0 : at?.[0] ?? 0, laid = `${state} ${way}`, byHand = useMemo(() => String(++states), [hand]), shareOf = `${laid} ${byHand}`; // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!on || !at || !fresh) return;
    let gone = false;
    void (async () => {
      try {
        const shares: (FigureShare | null)[] = [];
        for (const k of [0, 1]) { const only = [...at.flatMap((v, i) => (v === k ? [parts[i]!.index] : [])), ...(fresh.pegs && pegsOn === k ? [held.length] : [])]; shares.push(only.length ? await ask(k, only, true) : null); if (gone) return; }
        setSide({ of: shareOf, laid, shares });
      } catch (e) { if (!gone) wrong(e); }
    })();
    return () => { gone = true; };
  }, [on, shareOf, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = side?.laid === laid ? side.shares : null, fits = side?.of === shareOf, shown = useMemo((): PlatesShown | null => {
    if (!on || !now || !catalog || !plan) return null;
    const plates = now.flatMap((share, k) => {
      if (!share?.look?.ok) return [];
      const { widthMm, depthMm } = plateOf(catalog, pair[k]!), hexes = [...(splitJob(catalog, plan, onSide(k))?.filaments ?? []), ...(share.more ?? [])].map((f) => f.hex), made = platesOf(share.look, { keys, hexes, places, widthMm, depthMm, only: share.only });
      return made.plates.map((p) => ({ ...p, key: `${k} ${p.key}`, file: k === 1 && !now[0] ? 0 : k, name: `${label(k)}, ${p.name.toLowerCase()}`, size: { widthMm, depthMm, ...(made.headMm && { headMm: made.headMm }) } }));
    });
    return plates.length ? { ...plates[0]!.size, plates } : null;
  }, [on, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const wanted = at ? ([0, 1] as const).filter((k) => at.includes(k)) : [], costs = wanted.flatMap((k) => { const c = now?.[k]?.cost; return c && !('problem' in c) ? [c] : []; });
  const takes: PrintCost | undefined = fits && costs.length && costs.length === wanted.length ? { ...costs[0]!, uses: costs.flatMap((c) => c.uses) } : undefined;
  return {
    contacts, to: [...new Set(wanted.map((k) => pair[k]))], takes, on, fine, problem: problem?.of === state ? problem.says : null, shown, files: wanted.length, known: fresh, at, now, moved, pair, label,
    ready: fits && !!now && wanted.length > 0 && wanted.every((k) => now[k] && !('problem' in now[k].cost)),
    choose: ({ on: to, fine: small, other: next, moved: m }) => { if (to || small) openLayers(false); useShare.setState({ subject, ...(!mine && { moved: {}, on: false, fine: null }), ...(to !== undefined && { on: to, fine: to ? false : null }), ...(small !== undefined && { fine: small, on: false }), ...(next !== undefined && { other: next, moved: {} }), ...(m && { moved: m }) }); },
    of: [shareOf, now], sides: wanted.map((k) => ({ name: label(k), plates: shown?.plates.flatMap((p) => (p.key.startsWith(`${k} `) ? [p.key] : [])) ?? [] })),
    make: () => makeShares(catalog!, plan!, wanted.map((k) => ({ ...onSide(k), only: { keys: parts.flatMap((p, i) => (at![i] === k ? [p.key] : [])), pegs: !!fresh?.pegs && pegsOn === k, tag: label(k), ...(fine && k === 1 && { beside: true as const }) } }))),
  };
}

export function TwoPrinters({ sharing: s, parts, printers, loadedOf, disabled }: { sharing: Sharing; parts: readonly Part[]; printers: readonly { id: string; name: string }[]; loadedOf: (given: readonly number[], more?: readonly MoreFilament[], contact?: Spool | null) => Loaded[]; disabled: boolean }) {
  const partsToo = useSecondNozzle((n) => n.partsToo);
  if (parts.length < 2) return null;
  const { at, known, label, moved } = s;
  return (
    <Group title="Two printers" testId="two-printers" help={<HelpMark name="How are the parts shared?">{helpLines(
      'So that both printers are ready at about the same time, each has room for its colours, and few colours are needed on both.',
      'Move a part with one click. Each printer gets a file of its own.',
      'The times are worked out here, not by the slicer.',
    )}</HelpMark>}>
      <label className="check"><input type="checkbox" checked={s.on && !s.fine} disabled={disabled} data-testid="two-on" onChange={(e) => s.choose({ on: e.target.checked })} /> Share the parts over two printers</label>
      {s.on && !s.fine && (
        <>
          <Pick label="The other printer" value={s.pair[1]} options={printers.filter((p) => p.id !== s.pair[0])} disabled={disabled} testId="two-other" onChoose={(id) => s.choose({ other: id })} />
          {s.problem ? <p className="print-hint" role="alert">{s.problem}</p> : !known ? <p className="print-hint" role="status">Working out each part on both printers…</p> : !at ? <p className="print-hint" role="alert">A part fits on neither printer.</p> : ([0, 1] as const).map((k) => {
            const mine = parts.filter((_, i) => at[i] === k), share = s.now?.[k], cost = share?.cost, touch = s.contacts[k] ?? null;
            return (
              <section key={k} className="two-side" aria-label={label(k)} data-testid="two-side" data-printer={s.pair[k]}>
                <h3>{label(k)}<span className="goes-note" data-testid="two-time">{!mine.length ? 'Nothing to print' : !cost ? '…' : 'problem' in cost ? cost.problem : costTime(cost)}</span></h3>
                <ul className="hold-rows">
                  {mine.map((p) => { const i = parts.indexOf(p), fits = Number.isFinite(known.seconds[i]![1 - k]); return (
                    <li key={p.key} data-testid="two-part"><span>{p.name}</span><button type="button" className="link-btn" disabled={disabled || !fits} data-testid="two-move" onClick={() => s.choose({ moved: { ...moved, [p.key]: (1 - k) as 0 | 1 } })} aria-label={`Move to ${label(1 - k)}: ${p.name}`}>{fits ? `Move to ${label(1 - k)}` : `Too large for ${label(1 - k)}`}</button></li>
                  ); })}
                </ul>
                {share && !('problem' in share.cost) && <GoesWhere printer={label(k)} plates={share.plates} filaments={loadedOf(share.given, share.more, touch?.roll ?? null)} outside={share.outside} mainNozzle={!partsToo.includes(s.pair[k]!)} disabled={disabled} inside>{share.outside && <SecondNozzle printerId={s.pair[k]!} disabled={disabled} />}</GoesWhere>}
                {touch && share?.given.includes(touch.at) && <p className="print-hint" data-testid="two-contact">Where support touches a part, this file prints {shortSpool(touch.roll.product, touch.roll.colour)}.</p>}
              </section>
            );
          })}
          {Object.keys(moved).length > 0 && <button type="button" className="link-btn" disabled={disabled} data-testid="two-reset" onClick={() => s.choose({ moved: {} })}>Share them anew</button>}
        </>
      )}
    </Group>
  );
}
