/** A figure over two printers (W-65): which part goes on which, one click to move one, and one project for each. */
import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import { printerById, type BambuCatalog } from '@charm-studio/catalog';
import { shareDefaults, splitterDefaults } from '@charm-studio/defaults';
import { outsideNozzle } from '@charm-studio/bambu3mf/load';
import { shareParts } from '@charm-studio/bambu3mf/share';
import { figureColoursInWorker, figureShareInWorker } from '../export/client';
import type { FigureShare } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { saveShare, splitJob } from '../split/inkChoice';
import { orderOf } from '../split/model';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costTime } from './costs';
import { GoesWhere, type Loaded } from './GoesWhere';
import { Group, Pick } from './parts';

/** Two printers of the owner: the one that is chosen, and this. Kept while the app is open. */
const useShare = create<{ on: boolean; other: string | null; moved: Readonly<Record<string, 0 | 1>>; subject: string }>(() => ({ on: false, other: null, moved: {}, subject: '' }));
const PAIR = ['N2S', 'N6'] as const;
const NONE: Readonly<Record<string, 0 | 1>> = {};
let states = 0;
interface Known { of: string; at: number[] | null; pegs: boolean; seconds: [number, number][] }
interface Side { of: string; shares: (FigureShare | null)[] }

export function TwoPrinters({ catalog, plan, printer, subject, lookKey, stamp, parts, printers, loadedOf, disabled }: {
  catalog: BambuCatalog; plan: readonly InkPlan[]; printer: string; subject: string;
  /** The parts as the export worker holds them, and what tells one state of all choices from another. */
  lookKey: string | null; stamp: readonly unknown[];
  parts: readonly { key: string; name: string }[]; printers: readonly { id: string; name: string }[]; loadedOf: (given: readonly number[]) => Loaded[]; disabled: boolean;
}) {
  const s = useShare(), on = s.on && s.subject === subject, usual = PAIR.find((p) => p !== printer)!, other = s.other && s.other !== printer ? s.other : usual, moved = s.subject === subject ? s.moved : NONE;
  const [known, setKnown] = useState<Known | null>(null), [side, setSide] = useState<Side | null>(null), [saving, setSaving] = useState(false), [problem, setProblem] = useState<string | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => String(++states), [...stamp, printer, other, lookKey, catalog]), pair = [printer, other] as const, label = (k: number): string => (printers.find((p) => p.id === pair[k])?.name ?? 'Printer').replace(/^Bambu Lab /, '');
  const ask = async (k: number, only: readonly number[]): Promise<FigureShare | null> => {
    const job = splitJob(catalog, plan, { printerId: pair[k]! });
    return job && lookKey ? figureShareInWorker({ key: lookKey, plain: !job.painted, only, catalog, printerId: job.printerId, filaments: job.filaments, ...orderOf(job) }) : null;
  };
  useEffect(() => {
    if (!on || !lookKey) return;
    let gone = false;
    void (async () => {
      try {
        const colours = await figureColoursInWorker(lookKey, !splitJob(catalog, plan)?.painted), seconds: [number, number][] = [];
        if (!colours || gone) return;
        for (let i = 0; i < parts.length; i++) {
          const both: number[] = [];
          for (const k of [0, 1]) { const r = await ask(k, [i]); if (gone || !r) return; both.push('problem' in r.cost ? Infinity : r.cost.seconds); }
          seconds.push([both[0]!, both[1]!]);
        }
        const room = [0, 1].map((k) => splitterDefaults.project.amsSlots + (outsideNozzle(printerById(catalog, pair[k]!)) === null ? 0 : 1)) as [number, number];
        setKnown({ of: state, at: shareParts(seconds.map((v, i) => ({ seconds: v, colours: colours[i]! })), room, shareDefaults), pegs: colours.length > parts.length, seconds });
        setProblem(null);
      } catch (e) { if (!gone) setProblem(e instanceof Error ? e.message : String(e)); }
    })();
    return () => { gone = true; };
  }, [on, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = known?.of === state ? known : null, at = useMemo(() => fresh?.at?.map((k, i) => moved[parts[i]!.key] ?? k) ?? null, [fresh, moved, parts]), way = at?.join('') ?? '';
  // The loose pegs go with the printer that has the first part.
  const pegsOn = at?.[0] ?? 0, shareOf = `${state} ${way}`;
  useEffect(() => {
    if (!on || !at || !fresh) return;
    let gone = false;
    void (async () => {
      try {
        const shares: (FigureShare | null)[] = [];
        for (const k of [0, 1]) { const only = [...at.flatMap((v, i) => (v === k ? [i] : [])), ...(fresh.pegs && pegsOn === k ? [parts.length] : [])]; shares.push(only.length ? await ask(k, only) : null); if (gone) return; }
        setSide({ of: shareOf, shares });
      } catch (e) { if (!gone) setProblem(e instanceof Error ? e.message : String(e)); }
    })();
    return () => { gone = true; };
  }, [on, shareOf, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  if (parts.length < 2) return null;
  const now = side?.of === shareOf ? side.shares : null, save = async (k: 0 | 1): Promise<void> => {
    setSaving(true);
    try { await saveShare(catalog, plan, { printerId: pair[k], only: { keys: parts.flatMap((p, i) => (at![i] === k ? [p.key] : [])), pegs: !!fresh?.pegs && pegsOn === k, tag: label(k) } }); } finally { setSaving(false); }
  };
  return (
    <Group title="Two printers" testId="two-printers" help={<HelpMark name="How are the parts shared?">{helpLines(
      'So that both printers are ready at about the same time, each has room for its colours, and few colours are needed on both.',
      'Move a part with one click. Each printer gets a file of its own.',
      'The times are worked out here, not by the slicer.',
    )}</HelpMark>}>
      <label className="check"><input type="checkbox" checked={on} disabled={disabled} data-testid="two-on" onChange={(e) => useShare.setState({ on: e.target.checked, subject, ...(s.subject !== subject && { moved: {} }) })} /> Share the parts over two printers</label>
      {on && (
        <>
          <Pick label="The other printer" value={other} options={printers.filter((p) => p.id !== printer)} disabled={disabled} testId="two-other" onChoose={(id) => useShare.setState({ other: id, moved: {} })} />
          {problem ? <p className="print-hint" role="alert">{problem}</p> : !fresh ? <p className="print-hint" role="status">Working out each part on both printers…</p> : !at ? <p className="print-hint" role="alert">A part fits on neither printer.</p> : ([0, 1] as const).map((k) => {
            const mine = parts.filter((_, i) => at[i] === k), share = now?.[k], cost = share?.cost;
            return (
              <section key={k} className="two-side" aria-label={label(k)} data-testid="two-side" data-printer={pair[k]}>
                <h3>{label(k)}<span className="goes-note" data-testid="two-time">{!mine.length ? 'Nothing to print' : !cost ? '…' : 'problem' in cost ? cost.problem : costTime(cost)}</span></h3>
                <ul className="hold-rows">
                  {mine.map((p) => { const i = parts.indexOf(p), fits = Number.isFinite(fresh.seconds[i]![1 - k]); return (
                    <li key={p.key} data-testid="two-part"><span>{p.name}</span><button type="button" className="link-btn" disabled={disabled || !fits} data-testid="two-move" onClick={() => useShare.setState({ moved: { ...moved, [p.key]: (1 - k) as 0 | 1 } })} aria-label={`Move to ${label(1 - k)}: ${p.name}`}>{fits ? `Move to ${label(1 - k)}` : `Too large for ${label(1 - k)}`}</button></li>
                  ); })}
                </ul>
                {share && !('problem' in share.cost) && <GoesWhere printer={label(k)} plates={share.plates} filaments={loadedOf(share.given)} outside={share.outside} disabled={disabled} />}
                {mine.length > 0 && <button type="button" className="btn" disabled={disabled || saving || !share || 'problem' in share.cost} data-testid="two-save" onClick={() => void save(k)}>Save for {label(k)}</button>}
              </section>
            );
          })}
          {Object.keys(moved).length > 0 && <button type="button" className="link-btn" disabled={disabled} data-testid="two-reset" onClick={() => useShare.setState({ moved: {} })}>Share them anew</button>}
        </>
      )}
    </Group>
  );
}
