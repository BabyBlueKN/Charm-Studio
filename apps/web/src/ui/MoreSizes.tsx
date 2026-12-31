/**
 * One cookie in more sizes (W-33): tick small, medium or large, or type a size, and see every cookie
 * at its true size beside the others. Each size gets its own stamp and cutter, made new with the
 * same checks, and its own handle when the handle is glued in; another handle fits all. Everything is added in one undo step.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cookie, Plus, X } from 'lucide-react';
import { commands, defaultCutterSettings, handleRevision, setPartsOf, sharedCutterOf, sharedHandleOf, type StampNode } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';
import { isGluedMount } from '@charm-studio/defaults';
import type { FinishedSize } from '@charm-studio/kernel/browser';
import { docStore, kernel, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { makeSize, sizedByLetters, sizeNow, thinnestLineMm, type MadeSize } from '../state/setSizes';
import { useLengths } from '../state/units';
import { dialogFocus } from './dialogFocus';
import { previewStamp } from './cookiePreview';
import { handleLine } from './handleWords';
import { MainButton } from './MainButton';
import { NumberField } from './NumberField';
import { plainError, plainNotes, type PlainNote } from './plainIssues';
import { boundsOfRegions, CookieLegend, CookiePicture, COOKIE_SIZES, LETTER_SIZES, PlainNotes } from './StartParts';

const MAX_SIZES = 6;
/** Two sizes closer than this are the same cookie (mm). */
const SAME_MM = 0.25;
const listed = (xs: readonly string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Drawn { outline: Region[]; art: Region[]; w: number; h: number }
interface Entry { made: MadeSize; drawn: Drawn }
type Job = { thicken: boolean; entry?: Entry; error?: string };

async function draw(n: StampNode, made: Pick<MadeSize, 'artwork' | 'settings'>): Promise<Drawn> {
  const stamp = { ...n, artwork: made.artwork, settings: { ...n.settings, ...made.settings } } as StampNode;
  const { outline, top } = await kernel.cookiePreview(stamp, defaultCutterSettings());
  const b = boundsOfRegions(outline);
  return { outline, art: [...outline, ...top], w: b ? b.x1 - b.x0 : 0, h: b ? b.y1 - b.y0 : 0 };
}

export function MoreSizesPage() {
  const id = useApp((s) => s.sizesOf);
  const n = useApp((s) => {
    const node = s.sizesOf ? s.project.nodes[s.sizesOf] : undefined;
    return node?.kind === 'stamp' ? previewStamp(s.project, node) : undefined;
  });
  // Undo can take the stamp away while its page is open.
  useEffect(() => { if (id && n?.kind !== 'stamp') useApp.setState({ sizesOf: null }); }, [id, n]);
  return n?.kind === 'stamp' ? <MoreSizes key={n.id} n={n} /> : null;
}

function MoreSizes({ n }: { n: StampNode }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  const words = sizedByLetters(n);
  const choices = words ? LETTER_SIZES : COOKIE_SIZES;
  const base = n.name.replace(/\s*stamp$/i, '') || 'Cookie';
  const [now, setNow] = useState<{ of: StampNode; size: FinishedSize; drawn: Drawn } | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [extra, setExtra] = useState<number[]>([]);
  const [own, setOwn] = useState<number>(words ? 12 : 100);
  const [thicken, setThicken] = useState(false);
  /** Finished sizes of this stamp, so ticking one on and off does not make it again. */
  const jobs = useRef<{ of: StampNode; by: Map<number, Job> }>({ of: n, by: new Map() });
  const [, redraw] = useState(0);
  if (jobs.current.of !== n) jobs.current = { of: n, by: new Map() };
  const close = () => useApp.setState({ sizesOf: null });

  useEffect(() => {
    let live = true;
    setBroken(null);
    void (async () => {
      try {
        const size = await sizeNow(n), drawn = await draw(n, { artwork: n.artwork, settings: {} });
        if (live) setNow({ of: n, size, drawn });
      } catch (e) {
        if (live) setBroken(errorText(e));
      }
    })();
    return () => { live = false; };
  }, [n]);

  const ready = now?.of === n ? now : null;
  const current = words ? words.capHeightMm : ready?.size.stamp ?? null;
  const same = (mm: number) => current !== null && Math.abs(mm - current) < SAME_MM;
  const all = useMemo(() => [...choices.map((c) => ({ label: c.label, mm: c.mm })), ...extra.map((mm) => ({ label: null, mm }))], [choices, extra]);
  const chosen = useMemo(() => picked.filter((mm) => !same(mm)).sort((a, b) => a - b), [picked, current]); // eslint-disable-line react-hooks/exhaustive-deps -- `same` only reads `current`

  // Make the chosen sizes one after the other, smallest first.
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const by = jobs.current.by;
    void (async () => {
      for (const mm of chosen) {
        const was = by.get(mm);
        if (was && was.thicken === thicken) continue;
        try {
          const made = await makeSize(n, mm, { now: ready.size, thickenLetters: thicken, live: () => live });
          if (!made || !live) return;
          const drawn = await draw(n, made);
          if (!live) return;
          by.set(mm, { thicken, entry: { made, drawn } });
        } catch (e) {
          if (!live) return;
          by.set(mm, { thicken, error: errorText(e) });
        }
        redraw((k) => k + 1);
      }
    })();
    return () => { live = false; };
  }, [n, ready, chosen, thicken]);

  const job = (mm: number) => { const j = jobs.current.by.get(mm); return j?.thicken === thicken ? j : undefined; };
  const done = chosen.filter((mm) => job(mm)).length;
  const failed = chosen.filter((mm) => job(mm)?.error);
  const made = chosen.flatMap((mm) => { const e = job(mm)?.entry; return e ? [{ mm, ...e }] : []; });
  const waiting = !broken && chosen.length > 0 && done < chosen.length;
  const label = (mm: number) => all.find((c) => c.mm === mm)?.label ?? null;
  const says = (mm: number) => (label(mm) ? `${label(mm)}` : L.len(mm));
  const notesOf = (e: MadeSize): PlainNote[] => words
    ? plainNotes(e.notes as Parameters<typeof plainNotes>[0], { of: 'text', thickened: e.thickened })
    : [
      ...(e.stillThin ? [{ tone: 'look' as const, text: 'Some lines are still too thin to print well, because there is no room to make them thicker.' }] : []),
      ...(e.narrowGaps ? [{ tone: 'look' as const, text: 'Some lines are very close together and may join when you press the dough.' }] : []),
      ...(e.thickened ? [{ tone: 'fixed' as const, text: 'Some lines were too thin to print. We made them thicker.' }] : []),
    ];
  // The same finding for several sizes is said once, with the sizes it is about.
  const found: { note: PlainNote; at: string[] }[] = [];
  for (const m of made) for (const x of notesOf(m.made)) {
    const seen = found.find((f) => f.note.text === x.text);
    if (seen) seen.at.push(says(m.mm));
    else found.push({ note: x, at: [says(m.mm)] });
  }
  const notes = found.map((f) => ({ ...f.note, text: `${f.at.length === made.length && made.length > 1 ? 'All sizes' : listed(f.at)}: ${f.note.text}` }));
  const details = made.flatMap((m) => [...m.made.notes.map((x) => `${says(m.mm)}: ${L.text(x.message)}`), ...(m.made.thickened && !words ? [`${says(m.mm)}: lines are at least ${L.len(thinnestLineMm)} wide.`] : [])]);
  const blocked = failed.length > 0 || made.some((m) => m.made.notes.some((x) => x.severity === 'error'));

  const toggle = (mm: number) => setPicked((p) => (p.includes(mm) ? p.filter((x) => x !== mm) : p.length < MAX_SIZES ? [...p, mm] : p));
  const full = chosen.length >= MAX_SIZES;
  const add = () => {
    const known = all.find((c) => Math.abs(c.mm - own) < SAME_MM);
    if (!known) setExtra((x) => [...x, own]);
    setPicked((p) => (p.includes(known?.mm ?? own) ? p : [...p, known?.mm ?? own]));
  };

  const withCutter = setPartsOf(project, n.id).cutterIds.length > 0 || !!sharedCutterOf(project, n.id);
  const withHandle = setPartsOf(project, n.id).handleIds.length > 0 || !!sharedHandleOf(project, n.id);
  const ownHandles = withHandle && !sharedHandleOf(project, n.id) && isGluedMount(handleRevision(n.settings.recess.enabled, n.settings.standard));
  const count = chosen.length;
  const kinds = ['stamp', ...(withCutter ? ['cutter'] : []), ...(ownHandles ? ['handle'] : [])];
  const apply = () => {
    if (made.length !== count || blocked) return;
    try {
      const ids = commands.addSetSizes(docStore, n.id, made.map((m) => ({ name: `${base} ${label(m.mm)?.toLowerCase() ?? L.len(m.mm)}`, artwork: m.made.artwork, settings: m.made.settings })));
      A.setSelection([ids[0]!]);
      close();
      void A.fitWhenReady();
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const pictures = [...(ready ? [{ mm: -1, title: 'This one', drawn: ready.drawn, size: ready.size.stamp }] : []), ...made.map((m) => ({ mm: m.mm, title: says(m.mm), drawn: m.drawn, size: m.made.size.stamp }))]
    .sort((a, b) => a.size - b.size);
  // One scale for all: the widest fills its place and the tallest fits the height of the row.
  const widest = Math.max(1, ...pictures.map((p) => p.drawn.w)), tallest = Math.max(1, ...pictures.map((p) => p.drawn.h));
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal modal-wide simple" role="dialog" aria-label="Make more sizes" data-testid="sizes-page" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
        <div className="modal-head">
          <h2><Cookie size={18} /> Make more sizes</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        <div className="import-body">
          <div className="import-preview">
            <div className="names-stage sizes-stage" data-testid="sizes-preview">
              {broken ? <p className="hint picture-wait">This cookie needs a fix before it can be made in other sizes.</p>
                : !ready ? <p className="hint picture-wait">Drawing your cookie…</p>
                  : (
                    <ul className="sizes-row">
                      {pictures.map((p) => (
                        <li key={p.mm} className={p.mm < 0 ? 'now' : ''} data-testid={p.mm < 0 ? 'sizes-now' : `sizes-cookie-${p.mm}`}>
                          <span className="sizes-cookie" style={{ width: `min(${(p.drawn.w / widest) * 100}%, ${(p.drawn.w / tallest) * 100} * var(--row-h) / 100)` }}><CookiePicture outline={p.drawn.outline} art={p.drawn.art} cutter={false} label={`${p.title}, ${L.len(p.size, 0)}`} /></span>
                          <span><b>{p.title}</b> <small>{L.len(p.size, 1)}</small></span>
                        </li>
                      ))}
                    </ul>
                  )}
            </div>
            <p className="names-status" role="status" data-testid="sizes-status">
              {waiting ? `Making your cookies: ${done} of ${count} ready` : count ? 'The pictures show how big they are next to each other.' : 'Tick the sizes you want.'}
            </p>
            <CookieLegend cutter={false} />
            <div className="stage-notes">
              {broken && <div className="alert alert-error" role="alert" data-testid="sizes-broken">{plainError(broken)}<details className="note-details"><summary>Details</summary>{L.text(broken)}</details></div>}
              {failed.length > 0 && <div className="alert alert-error" role="alert" data-testid="sizes-error">{listed(failed.map(says))} cannot be made. Try a larger one.<details className="note-details"><summary>Details</summary>{failed.map((mm) => <p key={mm}>{says(mm)}: {L.text(job(mm)!.error!)}</p>)}</details></div>}
              <PlainNotes testId="sizes-notes" notes={notes} details={details}
                action={() => <button type="button" className="btn" onClick={() => setThicken(true)} data-testid="sizes-fix-thin">Make them thicker</button>} />
            </div>
          </div>
          <div className="import-controls">
            <h3 className="start-step">{words ? 'How big are the letters?' : 'Which sizes do you want?'}</h3>
            <div className="sizes-choices" role="group" aria-label={words ? 'Letter sizes' : 'Cookie sizes'}>
              {all.map((c) => {
                const on = picked.includes(c.mm) && !same(c.mm);
                return (
                  <button key={c.mm} type="button" role="checkbox" aria-checked={on} className={on ? 'on' : ''} disabled={!ready || same(c.mm) || (full && !on)} onClick={() => toggle(c.mm)} data-testid={`sizes-${c.label?.toLowerCase() ?? c.mm}`}>
                    <span className="sizes-tick" aria-hidden>{on && <Check size={16} />}</span>
                    <b>{c.label ?? L.len(c.mm)}</b>
                    <span>{same(c.mm) ? 'You have this one' : c.label ? L.len(c.mm) : ''}</span>
                  </button>
                );
              })}
            </div>
            <div className="sizes-own">
              <NumberField label="Another size" value={own} min={words ? 2 : 30} max={words ? 100 : 300} testId="sizes-own" onCommit={setOwn} />
              <button type="button" className="btn" disabled={!ready || full || same(own)} onClick={add} data-testid="sizes-add"><Plus aria-hidden /> Add</button>
            </div>
            <p className="hint">{words ? 'This is the height of a capital letter. The cookie grows with the letters.' : 'This is the longer way across the cookie.'} {full ? `You can make up to ${MAX_SIZES} sizes at a time.` : ''}</p>
            <p className="hint">Every size is made new, not stretched, so the cutter keeps its thin edge{n.settings.recess.enabled ? ' and the hole for the handle keeps its size' : ''}.</p>
          </div>
        </div>
        <div className="modal-actions">
          <p className="you-get" data-testid="you-get">
            {count > 0
              ? <span>You get {listed(kinds.map((k) => (count === 1 ? `a ${k}` : `${count} ${k}s`)))}.{withHandle && !ownHandles ? ' The handle you have fits every size.' : ''} This one stays as it is.</span>
              : <span>This one stays as it is.</span>}
            {ownHandles && <small>{handleLine({ hole: n.settings.recess.enabled, handle: true, lock: true })}</small>}
          </p>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <MainButton ready={count > 0 && made.length === count && !blocked} waiting={waiting} onPress={apply} testId="sizes-apply">{count > 1 ? `Make ${count} sizes` : 'Make this size'}</MainButton>
        </div>
      </div>
    </div>
  );
}
