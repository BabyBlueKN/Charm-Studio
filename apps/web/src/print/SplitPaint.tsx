/**
 * Painting support on a part of a split figure (W-83 d), with the brush of `SupportStage`: which part, what is painted already, and whether a part was turned or cut anew since. Faces that
 * are hidden once the parts are together come first: they have a colour of their own, and green on what shows is said at once.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { splitPaintCostInWorker, splitPaintEndInWorker, splitPaintInWorker } from '../export/client';
import { asksSupport } from '../export/supportPaint';
import type { MarksFit } from '../export/partMarks';
import type { InkPlan } from '../printing/spools';
import { setMarks, useMarksOf } from '../printing/splitMarks';
import { splitJob } from '../split/inkChoice';
import { toast } from '../state/app';
import { isTextEntry } from '../ui/shortcuts';
import { Pick } from './parts';
import { markWords, seenWords } from './splitPaintWords';
import { SupportStage } from './SupportStage';
import { wayOf } from './useSplitPlates';

export interface PaintParts { catalog: BambuCatalog | null; plan: readonly InkPlan[] | null; subject: string; /** The parts on the plates. */ parts: readonly { key: string; name: string }[]; /** As in `useSplitPlates`. */ plates: { key: string | null; held: readonly string[]; fits: Readonly<Record<string, MarksFit>>; bare: readonly string[] }; disabled: boolean }
/** `stage`: what takes the place of the plates while a part is painted; `rows`: for the panel. */
export function useSplitPaint({ catalog, plan, subject, parts, plates, disabled }: PaintParts): { stage: ReactNode; rows: ReactNode; painting: boolean } {
  const marks = useMarksOf(subject), [on, setOn] = useState<{ subject: string; key: string; name: string; held: string; at: number; bare: boolean } | null>(null), [seen, setSeen] = useState(0);
  const open = (key: string): void => { const at = plates.held.indexOf(key), part = parts.find((p) => p.key === key); if (!plates.key || at < 0 || !part) return void toast('The plates are being made. Try again in a moment.', 'info'); setSeen(0); setOn({ subject, ...part, held: plates.key, at, bare: plates.bare.includes(key) }); };
  const there = on?.subject === subject && parts.some((p) => p.key === on.key);
  // The part is gone, or another model is in view. What was painted by then is kept: the stage ends it as it goes.
  useEffect(() => { if (on && !there) setOn(null); }, [on, there]);
  // Undo from the keyboard would take back a cut behind the painter. A key that the stage takes for itself does not come this far.
  useEffect(() => {
    if (!there) return;
    const stop = (e: KeyboardEvent): void => { if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !isTextEntry(e.target)) { e.stopPropagation(); e.preventDefault(); } };
    document.addEventListener('keydown', stop);
    return () => document.removeEventListener('keydown', stop);
  }, [there]);
  const costs = useMemo(() => {
    const job = on && catalog && plan ? splitJob(catalog, plan) : null;
    if (!job || !on) return null;
    const { key: _, spots: _s, skip: _k, set: _o, ...way } = { skip: undefined, set: undefined, ...wayOf(job, on.held, []) };
    return async () => { const c = await splitPaintCostInWorker(way); setSeen(c?.seenMm2 ?? 0); return c; };
  }, [on, catalog, plan]);
  const end = (keep: boolean): void => void splitPaintEndInWorker(keep).then((m) => { if (keep && m && on) setMarks(on.subject, on.key, m); }, (e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error')).then(() => setOn(null));
  const said = seenWords(seen), painted = parts.filter((p) => marks[p.key]);
  return {
    painting: there,
    stage: on && there ? (
      <>
        <SupportStage key={`${on.held} ${on.key}`} name={on.name} hides off={on.bare} begin={() => splitPaintInWorker(on.held, on.at)} costs={costs} onEnd={end} />
        <div className="split-paint-says">
          <p data-testid="split-paint-colours"><i className="hid" aria-hidden /> Hangs, hidden later <i className="seen" aria-hidden /> Hangs, shows later</p>
          <p role="status" className={said ? 'warn' : undefined} data-testid="split-paint-seen">{said}</p>
        </div>
      </>
    ) : undefined,
    rows: (
      <>
        <Pick label="Paint support on" value="" options={[{ id: '', name: 'Choose a part…' }, ...parts.map((p) => ({ id: p.key, name: p.name }))]} disabled={disabled || !plates.key} testId="split-paint" onChoose={(key) => { if (key) open(key); }} />
        {painted.length > 0 && (
          <ul className="hold-rows" data-testid="split-paint-list">
            {painted.map((p) => {
              const fit = plates.fits[p.key];
              return (
                <li key={p.key} data-testid="split-paint-row" data-fit={fit ?? 'same'}>
                  <span>{p.name}<span className="goes-note">{markWords(fit, asksSupport(marks[p.key]!.marks))}</span></span>
                  <span className="split-paint-do">
                    <button type="button" className="link-btn" disabled={disabled || !plates.key} aria-label={`Look at the support of ${p.name}`} data-testid="split-paint-look" onClick={() => open(p.key)}>{fit === 'other' ? 'Paint' : 'Look'}</button>
                    <button type="button" className="link-btn" disabled={disabled} aria-label={`Take the painted support off ${p.name}`} data-testid="split-paint-drop" onClick={() => setMarks(subject, p.key, null)}>Clear</button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </>
    ),
  };
}
