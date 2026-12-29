/** Free what touches, beside the model: what to free, how large the gap is, and the model before and after. */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { CircleCheck, Pin, Search, TriangleAlert, Wind } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { LitShape, PartsView, PartShape } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { askedFor, closeFree, findTouching, freeNow, joinFree, keepFree, lookBefore, openFree, putBack, questionShown, sayYes, setGap, tickFree, useFree } from './free';
import { useModel } from './model';

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function FreeStart() {
  const busy = useModel((s) => !!s.busy), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (back && (!document.activeElement || document.activeElement === document.body)) button.current?.focus(); back = false; }, []);
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={busy} data-testid="free-start" onClick={openFree}><Wind aria-hidden /> Free what touches</button><HelpMark what="Free what touches">For an arm, a braid, a flower or something held that lies against the figure. It gets a small gap, so that it does not print as one lump. It stays joined where it belongs.</HelpMark></div>;
}

/** The model as it would be, while that is looked at. */
export const useFreeShape = (): PartShape | null => useFree((f) => (f.tried && !f.tried.before ? f.tried.shape : null));

export function FreePanel() {
  const f = useFree(), busy = useModel((s) => !!s.busy), { tried, items, joining } = f, blocked = busy || f.finding, on = items.filter((i) => i.on).length, says = useRef<HTMLParagraphElement>(null), [least, most] = splitterDefaults.free.gapRangeMm;
  const refused = items.filter((i) => i.on && i.why), toJoin = askedFor(f), guess = !!toJoin?.guess && !toJoin.sure, open = items.some((i) => i.on && !i.sure);
  // The buttons change with the step: the keyboard goes on from what is said.
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) says.current?.focus(); }, [!!tried, busy, toJoin?.object]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { questionShown(toJoin && !f.finding && !tried ? toJoin.object : null); }, [toJoin?.object, f.finding, !!tried]); // eslint-disable-line react-hooks/exhaustive-deps
  // Left by a button or by Escape: the keyboard goes back to where it came from.
  useEffect(() => () => { back = true; }, []);
  if (tried) {
    const n = tried.step.things.length;
    return (
      <>
        <p className="free-done" role="status" tabIndex={-1} ref={says} data-testid="free-says"><CircleCheck aria-hidden className="check-ok" /> <span>{n === 1 ? `${tried.step.things[0]!.name}: free` : `${n} parts are free`}. Turn the model and compare.</span></p>
        {refused.map((i) => <p key={i.object} className="free-why" data-testid="free-why"><TriangleAlert aria-hidden /> <span>{i.name}: {i.why}</span></p>)}
        {tried.thin.map((t) => <p key={t.name} className="free-why" data-testid="free-thin"><TriangleAlert aria-hidden /> <span>{t.name}: only {t.mm.toFixed(1)} mm of the figure is left beside the gap. It may break there.</span></p>)}
        {tried.older && <p className="hint" data-testid="free-older">Older faults of this model are still there, as before. Once this is kept, “What the check found” under More shows where.</p>}
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={tried.before} className={tried.before ? 'btn on' : 'btn'} disabled={busy} data-testid="free-before" onClick={() => lookBefore(true)}>Before</button>
          <button type="button" aria-pressed={!tried.before} className={tried.before ? 'btn' : 'btn on'} disabled={busy} data-testid="free-after" onClick={() => lookBefore(false)}>After</button>
        </div>
        <button type="button" className="btn btn-primary btn-main" disabled={busy} data-testid="free-keep" onClick={() => void keepFree()}>Keep it</button>
        <button type="button" className="btn" disabled={busy} data-testid="free-back" onClick={putBack}>Put it back</button>
        <p className="hint">Not tested in print yet.</p>
      </>
    );
  }
  return (
    <>
      <p className="hint" role="status" tabIndex={-1} ref={says} data-testid="free-says">
        {f.problem ?? (f.finding ? 'Looking at the model…' : toJoin ? (guess ? `Is “${toJoin.name}” joined where the model lights up? If not, click where it stays joined.` : `Click where “${toJoin.name}” stays joined.`) : items.length ? 'Click more on the model, or tick them here.' : f.found ? 'Nothing was found that touches.' : 'Click what should come free.')}{' '}
        <HelpMark name="How do I use it?">What a click takes lights up. “Find them for me” lists what lies against something else; have a look and tick what you want. A pin asks where the part stays joined: click that place, such as the shoulder. By keyboard: turn the model with the arrow keys until the place is in the middle and press Enter.</HelpMark>
      </p>
      {guess && !f.finding && <button type="button" className="btn btn-main" disabled={blocked} data-testid="free-yes" onClick={sayYes}><Pin aria-hidden /> Yes, joined there</button>}
      {items.length > 0 && (
        <ul className="free-list" aria-label="What to free">
          {items.map((i) => (
            <li key={i.object} data-testid="free-item">
              <label className="check"><input type="checkbox" checked={i.on} disabled={blocked} data-testid="free-tick" onChange={(e) => tickFree(i.object, e.target.checked)} /> <span>{i.name}</span></label>
              {(!i.sure || i.at || i.why) && <button type="button" className={joining === i.object ? 'btn on' : 'btn'} aria-pressed={joining === i.object} disabled={blocked} aria-label={`Choose where ${i.name} stays joined`} data-testid="free-join" onClick={() => joinFree(joining === i.object ? null : i.object)}><Pin aria-hidden /> {i.at ? 'Joined there' : 'Joined where?'}</button>}
              {i.why && <p className="free-why" data-testid="free-why"><TriangleAlert aria-hidden /> <span>{i.why}</span></p>}
            </li>
          ))}
        </ul>
      )}
      {!f.found && <button type="button" className="btn btn-main" disabled={blocked} data-testid="free-find" onClick={() => void findTouching()}><Search aria-hidden /> Find them for me</button>}
      <NumberField label="Gap" value={f.gapMm} min={least} max={most} step={splitterDefaults.free.gapStepMm} slider={[least, most]} alwaysMm disabled={blocked} testId="free-gap" onSlide={setGap} onCommit={setGap} />
      {on > 0 && <p className="hint" data-testid="free-takes">Takes about {on === 1 ? 'a minute' : `${on} minutes`} on a detailed figure.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={blocked || !on || open} data-testid="free-go" onClick={() => void freeNow()}><Wind aria-hidden /> {on > 1 ? `Free these ${on}` : 'Free it'}</button>
      <button type="button" className="btn" disabled={busy} data-testid="free-stop" onClick={closeFree}>Cancel</button>
    </>
  );
}

/** Several shapes as one, to be coloured together. */
function together(list: readonly LitShape[]): LitShape | null {
  if (!list.length) return null;
  const join = (all: Float32Array[]): Float32Array => { const out = new Float32Array(all.reduce((n, a) => n + a.length, 0)); let at = 0; for (const a of all) { out.set(a, at); at += a.length; } return out; };
  const indices = new Uint32Array(list.reduce((n, s) => n + s.indices.length, 0));
  let at = 0, from = 0;
  for (const s of list) { indices.set(s.indices.map((v) => v + from), at); at += s.indices.length; from += s.positions.length / 3; }
  return { positions: join(list.map((s) => s.positions)), indices, edge: join(list.map((s) => s.edge)) };
}
/** What the tool needs of the 3D view: clicks, what lights up under the pointer, and what is ticked in the colour of a choice. */
export function useFreeView(view: RefObject<PartsView | null>): void {
  const f = useFree(), { open, items, hover, tried, working } = f, asked = open ? askedFor(f) : null, joint = asked && !asked.sure ? asked.guess : null, part = useModel((s) => s.now.parts[0]?.key) ?? null, clicks = open && !tried && !working, chosen = useMemo(() => (clicks ? together(items.filter((i) => i.on).map((i) => i.shape)) : null), [clicks, items]);
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); v?.setLit(null, null, []); };
  }, [clicks, view]);
  useEffect(() => { if (clicks) view.current?.setLit(part, joint?.shape ?? hover, [...items.flatMap((i) => (i.on && i.at ? [i.at] : [])), ...(joint ? [joint.at] : [])].map((at) => ({ at, out: false }))); }, [clicks, hover, items, joint, part, view]);
  useEffect(() => {
    if (!chosen) return;
    const v = view.current;
    v?.setChoice(part, chosen, splitterDefaults.choiceColour);
    return () => v?.setChoice(null, null);
  }, [chosen, part, view]);
}
