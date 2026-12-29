/** Two splits of one figure side by side: both turn together, with what is known of each, and buttons to take the other one or some of its parts. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Check, Columns2, CopyPlus, Pencil, Trash2, X } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { PartsView, type CubeVec } from '@charm-studio/render';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { aboutTime } from '../print/costs';
import { timeWords } from '../print/layers';
import { useShownTheme } from '../ui/theme';
import { useLengths } from '../state/units';
import { useClean } from './cleanParts';
import { dropSplit, factOf, isNow, keepSplit, liveOf, lookOfNow, noFacts, partNamed, renameSplit, resizeTakes, splitAway, splitsFree, swapsWith, takeSplit, takeSwap, useModel, wakeSplit, type KeptSplit } from './model';
import { UnlockOffer } from './LockUi';
import { listed } from './goals';
import { printTimes, type Fact, type SplitFacts, type SplitLook, type Swap } from './splitsKept';
import './compareSplits.css';

/** `id`: the kept split beside the one in view. */
const useCompare = create<{ open: boolean; id: string | null }>(() => ({ open: false, id: null }));
const close = (): void => { noFacts(); useCompare.setState({ open: false }); };

/** Below the list of parts: keep this split, and compare it with those that are kept. */
export function SplitsRow() {
  const s = useModel(), off = !splitsFree(s), n = s.splits.length;
  if (s.now.parts.length < 2 && !n) return null;
  return (
    <div className="simple-line splits-row">
      <button type="button" className="btn" disabled={off || s.now.parts.length < 2} data-testid="split-keep" onClick={() => void keepSplit()}><CopyPlus aria-hidden /> Keep this split</button>
      {n > 0 && <button type="button" className="btn" disabled={off} data-testid="split-compare" onClick={() => useCompare.setState({ open: true, id: s.splits.filter((k) => !isNow(k)).at(-1)?.id ?? s.splits.at(-1)!.id })}><Columns2 aria-hidden /> Compare</button>}
      <HelpMark name="What is it for?">{helpLines('Keeps the parts as they are now under a name. Then undo or cut anew, and compare the two side by side.', 'Take the better one, or only some of its parts. Kept splits are saved with the design.')}</HelpMark>
    </div>
  );
}
export function CompareSplits() {
  const open = useCompare((c) => c.open), there = useModel((s) => s.phase === 'open' && s.splits.length > 0);
  useEffect(() => { if (open && !there) close(); }, [open, there]);
  return open && there ? <Compare /> : null;
}

const SIDES: { name: string; way: CubeVec }[] = [{ name: 'Front', way: [0, -1, 0] }, { name: 'Back', way: [0, 1, 0] }, { name: 'Left', way: [-1, 0, 0] }, { name: 'Right', way: [1, 0, 0] }, { name: 'Below', way: [0, 0, -1] }];
const nothing = (): void => {};
/** `start`: once its parts are there and as far apart as they shall be, the place to look from. Before that there is nothing to look at. */
function Stage({ look, apart, byPart, label, given, start }: { look: SplitLook; apart: number; byPart: boolean; label: string; given: (v: PartsView | null) => void; start: (v: PartsView) => void }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme(), picture = useModel((s) => s.info?.picture ?? null), [lost, setLost] = useState(false);
  useLayoutEffect(() => {
    let v: PartsView;
    try { v = new PartsView(host.current!, { onPart: nothing, onPlace: nothing, onLine: nothing, onSpot: nothing }); } catch { setLost(true); return; }
    view.current = v;
    given(v);
    return () => { given(null); view.current = null; v.dispose(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => view.current?.setPicture(picture), [picture]);
  useEffect(() => { view.current?.setParts([...look.parts.map(({ key, shape, way, tint }) => ({ id: key, shape, way: [...way] as CubeVec, tint, visible: true })), ...look.pegs.map((p) => ({ ...p, way: [...p.way] as CubeVec, visible: true, loose: true }))]); }, [look]);
  useEffect(() => view.current?.setApart(apart), [apart, look]);
  useEffect(() => view.current?.setSingleColours(byPart), [byPart, look]);
  useEffect(() => { if (view.current) start(view.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="compare-stage" ref={host} role="img" aria-label={label}>{lost && <p className="hint">This browser cannot show the parts in 3D.</p>}</div>;
}
/** Whatever turns, moves or comes nearer in one view does so in the other. */
function useTogether(views: React.RefObject<(PartsView | null)[]>): void {
  useEffect(() => {
    let was: string[] = [], frame = 0;
    const of = (v: PartsView): string => JSON.stringify(v.cameraView()), step = (): void => {
      frame = requestAnimationFrame(step);
      const [a, b] = views.current ?? [];
      if (!a || !b) { was = []; return; }
      const now = [of(a), of(b)];
      if (now[0] === was[0] && now[1] === was[1]) return;
      if (was.length && now[0] === was[0]) a.setCameraView(b.cameraView()); else b.setCameraView(a.cameraView());
      was = [of(a), of(b)];
    };
    step();
    return () => cancelAnimationFrame(frame);
  }, [views]);
}

const known = new WeakMap<object, SplitFacts>();
/** What is told of the split `id` (null: in view), one thing after the other, the quick ones first. */
function useFacts(list: readonly { id: string | null; of: object | null }[]): (SplitFacts | null)[] {
  const [, again] = useState(0), asked = list.map((l) => l.of);
  useEffect(() => {
    let gone = false;
    void (async () => {
      for (const [what, name] of [['support', 'noSupport'], ['plain', 'plainMm'], ['thin', 'thin']] as [Fact, keyof SplitFacts][]) for (const { id, of } of list) {
        if (!of || known.get(of)?.[name] !== undefined) continue;
        const v = await factOf(id, what).catch(() => null);
        if (gone) return;
        if (v === null) continue;
        known.set(of, { ...known.get(of), [name]: v });
        again((n) => n + 1);
      }
    })();
    return () => { gone = true; noFacts(); };
  }, asked); // eslint-disable-line react-hooks/exhaustive-deps
  return list.map(({ of }) => (of ? known.get(of) ?? {} : null));
}

function Compare() {
  const s = useModel(), L = useLengths(), asked = useCompare((c) => c.id), kept = s.splits.find((k) => k.id === asked) ?? s.splits[0]!, live = liveOf(kept), away = live ? null : splitAway(kept, s), clean = useClean((c) => c.made);
  const now = useMemo(() => lookOfNow(), [s.now, s.joined, clean, s.names]), same = useMemo(() => isNow(kept), [kept, s.now, s.pegs, s.hollow, s.tidyColours, s.locks]); // eslint-disable-line react-hooks/exhaustive-deps
  const [apart, setApart] = useState(Math.max(s.apart, splitterDefaults.splits.apart)), [byPart, setByPart] = useState(false), [renaming, setRenaming] = useState(false), [swaps, setSwaps] = useState<Swap[]>([]), [sure, setSure] = useState(false);
  const views = useRef<(PartsView | null)[]>([null, null]), off = !splitsFree(s);
  useTogether(views);
  useEffect(() => { setSwaps([]); setSure(false); setRenaming(false); let gone = false; if (live) void swapsWith(kept.id).then((l) => { if (!gone) setSwaps(l); }, () => undefined); return () => { gone = true; }; }, [kept.id, live, s.now]);
  const [mine, theirs] = useFacts([{ id: null, of: s.now.parts }, { id: kept.id, of: live?.state.now.parts ?? null }]) as [SplitFacts, SplitFacts | null];
  const theirName = (key: string): string => live!.look.parts.find((p) => p.key === key)?.name ?? 'a part', names = (keys: readonly string[], of: (k: string) => string): string => listed(keys.map(of));
  const time = (of: object | undefined): string => { const t = of && printTimes.get(of); return t ? (t.about ? aboutTime(t.seconds) : timeWords(t.seconds)) : 'Not known'; }, cm = (mm: number): string => L.len(mm, 0);
  type Row = { name: string; help?: string; now: number | undefined; then: number | undefined; words?: (v: number) => string; /** 1: more is better; -1: less is. */ good?: 1 | -1 };
  const rows: Row[] = [
    { name: 'Parts', now: s.now.parts.length, then: live?.state.now.parts.length },
    { name: 'Parts without support', now: mine.noSupport, then: theirs?.noSupport, good: 1 },
    { name: 'Thin spots', now: mine.thin, then: theirs?.thin, good: -1 },
    { name: 'Seams in plain skin', now: mine.plainMm, then: theirs?.plainMm, words: cm, good: -1 },
  ];
  const better = (r: Row, side: 0 | 1): boolean => { if (!r.good || r.now === undefined || r.then === undefined) return false; const [a, b] = side ? [r.then, r.now] : [r.now, r.then], say = r.words ?? String; return say(a) !== say(b) && (a - b) * r.good > 0; };
  const cell = (r: Row, side: 0 | 1) => { const v = side ? r.then : r.now, good = better(r, side); return <td className={good ? 'better' : ''}>{side && !live ? '' : v === undefined ? <span className="hint">Looking…</span> : <>{(r.words ?? String)(v)}{good && <><Check aria-hidden /><span className="sr-only">, better</span></>}</>}</td>; };
  const take = async (go: () => Promise<boolean>): Promise<void> => { if (await go()) close(); };
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal compare-splits" role="dialog" aria-modal="true" aria-labelledby="compare-title" data-testid="compare-splits" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.defaultPrevented) close(); trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="compare-title"><Columns2 aria-hidden /> Compare two splits</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X /></button>
        </div>
        <div className="compare-tools">
          <div className="segmented" role="group" aria-label="Look at both from">{SIDES.map((v) => <button key={v.name} type="button" data-testid={`compare-${v.name.toLowerCase()}`} onClick={() => views.current[0]?.lookTo(v.way)}>{v.name}</button>)}</div>
          <label className="compare-apart">Apart <input type="range" min={0} max={100} value={Math.round(apart * 100)} data-testid="compare-apart" onChange={(e) => setApart(Number(e.target.value) / 100)} /></label>
          <label className="check"><input type="checkbox" checked={byPart} data-testid="compare-by-part" onChange={(e) => setByPart(e.target.checked)} /> Part colors</label>
        </div>
        <div className="compare-two">
          <section aria-label="Split now">
            <h3>Split now</h3>
            <Stage look={now} apart={apart} byPart={byPart} label={`Split now, ${s.now.parts.length} parts`} given={(v) => { views.current[0] = v; }} start={(v) => v.fit(true)} />
          </section>
          <section aria-label={kept.name}>
            <h3>
              {renaming ? <input className="text-input" autoFocus aria-label="Name of this split" defaultValue={kept.name} maxLength={40} data-testid="split-name" onFocus={(e) => e.target.select()} onBlur={(e) => { renameSplit(kept.id, e.target.value); setRenaming(false); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.value = kept.name; e.preventDefault(); } if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); }} />
                : s.splits.length > 1 ? <select value={kept.id} aria-label="Compare with" data-testid="split-which" onChange={(e) => useCompare.setState({ id: e.target.value })}>{s.splits.map((k: KeptSplit) => <option key={k.id} value={k.id}>{k.name}</option>)}</select> : <span data-testid="split-which">{kept.name}</span>}
              {!renaming && <button type="button" className="icon-btn" aria-label={`Change the name of ${kept.name}`} title="Change the name" disabled={off} onClick={() => setRenaming(true)}><Pencil size={16} /></button>}
              {sure ? <button type="button" className="btn" data-testid="split-drop-sure" disabled={off} onClick={() => dropSplit(kept.id)}>Delete it</button> : <button type="button" className="icon-btn" aria-label={`Delete ${kept.name}`} title="Delete this kept split" data-testid="split-drop" disabled={off} onClick={() => setSure(true)}><Trash2 size={16} /></button>}
            </h3>
            {live ? <Stage key={live.by} look={live.look} apart={apart} byPart={byPart} label={`${kept.name}, ${live.look.parts.length} parts`} given={(v) => { views.current[1] = v; }} start={(v) => { const at = views.current[0]?.cameraView(); if (at) v.setCameraView(at); else v.fit(true); }} />
              : away ? <div className="compare-stage compare-wake"><p data-testid="split-away">{away}</p></div>
              : <div className="compare-stage compare-wake"><p>Its cuts are saved. Make its parts again to see them.</p><button type="button" className="btn btn-primary" disabled={off} data-testid="split-wake" onClick={() => void wakeSplit(kept.id)}>Make it again</button><p className="hint">{s.busy ?? `Up to ${aboutTime(Math.max(60, (resizeTakes(s) * kept.recipe.cuts.length) / Math.max(1, s.now.cuts.length)))}, often much less`}</p></div>}
          </section>
        </div>
        <table className="compare-facts" data-testid="compare-facts">
          <thead className="sr-only"><tr><th scope="col">What</th><th scope="col">Split now</th><th scope="col">{kept.name}</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.name}><th scope="row">{r.name}</th>{cell(r, 0)}{cell(r, 1)}</tr>)}
            <tr><th scope="row">Print time</th><td>{time(s.now.parts)}</td><td>{live ? time(live.state.now.parts) : ''}</td></tr>
          </tbody>
        </table>
        {s.problem && <p className="model-warning" role="alert" data-testid="compare-problem"><span>{s.problem} <UnlockOffer text={s.problem} /></span></p>}
        <div className="modal-actions compare-actions">
          <HelpMark what="these numbers">{helpLines('They are estimates from the shape, without the connectors. No print was made.', 'Seams in plain skin run where both sides have the same color and there is no fold: they show the most.', 'The print time is known once the Print tab has worked it out for a split.')}</HelpMark>
          {same && <span className="hint">These two are the same split.</span>}
          <span className="compare-gap" />
          {!same && swaps.map((w) => <button key={w.node} type="button" className="btn" disabled={off} data-testid="split-swap" title={`In the place of ${names(w.takes, (k) => { const p = s.now.parts.find((q) => q.key === k); return p ? partNamed(s, p) : 'a part'; })}`} onClick={() => void take(() => takeSwap(kept.id, w))}>Take only {names(w.gives, theirName)}</button>)}
          <button type="button" className="btn" data-testid="compare-stay" onClick={close}>Stay with the split now</button>
          {live && !same && <button type="button" className="btn btn-primary" disabled={off} data-testid="split-take" onClick={() => void take(() => takeSplit(kept.id))}>Use {kept.name}</button>}
        </div>
      </div>
    </div>
  );
}
