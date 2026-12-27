/** Brush the shape, beside the model: which brush, how wide and how strong. What it does is in `sculpt.ts`. */
import { useEffect, useRef, type RefObject } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Droplets, Hand, Minus, Paintbrush, Shell, ShieldCheck, ShieldOff, Triangle, type LucideIcon } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { BrushKind } from '@charm-studio/mesh';
import type { PartsView } from '@charm-studio/render';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { useKept } from './kept';
import { KeptLine } from './KeptLine';
import { askModel, useModel } from './model';
import { canSculpt, clearKept, leaveSculpt, openSculpt, sculptView, setSculpt, useSculpt } from './sculpt';

const BRUSHES: readonly { kind: BrushKind; name: string; icon: LucideIcon; says: string }[] = [
  { kind: 'smooth', name: 'Smooth', icon: Droplets, says: 'Brush over bumps to even them out.' },
  { kind: 'fill', name: 'Fill a dent', icon: Shell, says: 'Brush over a dent until it is gone.' },
  { kind: 'flatten', name: 'Flatten', icon: Minus, says: 'Brush over a place to make it flat.' },
  { kind: 'sharpen', name: 'Sharpen fold', icon: Triangle, says: 'Brush along a worn fold or seam.' },
  { kind: 'puff', name: 'Puff up', icon: ArrowUpFromLine, says: 'Brush where it should be fuller.' },
  { kind: 'press', name: 'Press in', icon: ArrowDownToLine, says: 'Brush where it should be thinner.' },
  { kind: 'move', name: 'Pull', icon: Hand, says: 'Hold a place and drag it.' },
  { kind: 'protect', name: 'Protect', icon: ShieldCheck, says: 'Brush over what must not change.' },
];

let back = false;
/** The button in Prepare that opens it; the keyboard comes back to it. */
export function SculptStart() {
  const off = useModel((s) => !!s.busy || !canSculpt(s)), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!back || off) return; back = false; if (!document.activeElement || document.activeElement === document.body) button.current?.focus(); }, [off]);
  return <><div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={off} data-testid="sculpt-start" onClick={openSculpt}><Paintbrush aria-hidden /> Brush the shape</button><HelpMark what="Brush the shape">Repairs a place by hand: smooth it, fill a dent, sharpen a fold, or pull it a little. You see it change as you brush. Folds and colours beside it stay.</HelpMark></div><KeptLine /></>;
}

export function SculptPanel() {
  const t = useSculpt(), busy = useModel((s) => !!s.busy), row = useRef<HTMLDivElement>(null), { wideRangeMm: [least, most], wideStepMm, strengthRange: [weak, strong] } = splitterDefaults.brush, now = BRUSHES.find((b) => b.kind === t.kind)!, off = t.opening || busy, some = t.back > 0;
  const pick = (i: number): void => { setSculpt({ kind: BRUSHES[i]!.kind }); row.current?.querySelectorAll('button')[i]?.focus(); };
  return (
    <>
      <div className="sculpt-brushes" role="radiogroup" aria-label="Brush" ref={row} onKeyDown={(e) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (!step) return;
        e.preventDefault();
        pick((BRUSHES.indexOf(now) + step + BRUSHES.length) % BRUSHES.length);
      }}>
        {BRUSHES.map(({ kind, name, icon: Icon }, i) => <button key={kind} type="button" role="radio" aria-checked={t.kind === kind} tabIndex={t.kind === kind ? 0 : -1} className={t.kind === kind ? 'on' : ''} data-testid={`sculpt-${kind}`} onClick={() => pick(i)}><Icon aria-hidden /> {name}</button>)}
      </div>
      <p className="hint" role="status" data-testid="sculpt-says">
        {t.problem ?? (t.opening ? 'Getting the model ready…' : t.was ? 'This is how it was before.' : now.says)}{' '}
        <HelpMark name="How do I use the brushes?">Drag over the model. To turn it, drag beside it, with the right mouse button, or with two fingers. Several light strokes work better than one strong one. Undo takes back one stroke at a time. By keyboard: turn the model with the arrow keys until the place is in the middle, and press Enter for one dab; Pull needs a pointer.</HelpMark>
      </p>
      <NumberField label="Size" value={t.wideMm} min={least} max={most} step={wideStepMm} slider={[least, most]} testId="sculpt-size" onSlide={(wideMm) => setSculpt({ wideMm })} onCommit={(wideMm) => setSculpt({ wideMm })} />
      <NumberField label="Strength" unit="%" value={Math.round(100 * t.strength)} disabled={t.kind === 'protect'} min={100 * weak} max={100 * strong} step={5} integer slider={[100 * weak, 100 * strong]} testId="sculpt-strength" onSlide={(v) => setSculpt({ strength: v / 100 })} onCommit={(v) => setSculpt({ strength: v / 100 })} />
      {t.kind !== 'sharpen' && <div className="simple-line"><label className="check"><input type="checkbox" checked={t.stops} data-testid="sculpt-stops" onChange={(e) => setSculpt({ stops: e.target.checked })} /> Stop at folds and colours</label><HelpMark what="Stop at folds and colours">A fold, a seam or a line between two colours stays sharp and where it is, however wide the brush is. Turn it off to brush over them.</HelpMark></div>}
      <label className="check"><input type="checkbox" checked={t.mirror} data-testid="sculpt-mirror" onChange={(e) => setSculpt({ mirror: e.target.checked })} /> Same on the left and right</label>
      {t.some && <div className="simple-line"><button type="button" className="btn" disabled={off} data-testid="sculpt-clear" onClick={clearKept}><ShieldOff aria-hidden /> Clear protection</button><HelpMark what="Protection">The striped places stay exactly as they are, here and in every other tool that repairs the model. They are saved with the design. Undo brings them back when you clear them.</HelpMark></div>}
      {some && (
        <div className="ready-both" role="group" aria-label="Before and after">
          <button type="button" aria-pressed={t.was} className={t.was ? 'btn on' : 'btn'} disabled={off} data-testid="sculpt-before" onClick={() => setSculpt({ was: true })}>Before</button>
          <button type="button" aria-pressed={!t.was} className={t.was ? 'btn' : 'btn on'} disabled={off} data-testid="sculpt-after" onClick={() => setSculpt({ was: false })}>After</button>
        </div>
      )}
      <button type="button" className="btn btn-primary btn-main" disabled={off} data-testid="sculpt-done" onClick={() => { back = true; leaveSculpt(); }}>Done</button>
    </>
  );
}

/** What the tool needs of the 3D view: the brush, and the points that move under it. */
export function useSculptView(view: RefObject<PartsView | null>): void {
  const { shape, was, wideMm } = useSculpt(), key = useModel((s) => s.now.parts[0]?.key), on = !!shape && !was;
  useEffect(() => {
    if (!on) return;
    const v = view.current;
    return () => v?.setBrush(null);
  }, [on, view]);
  useEffect(() => { if (on) view.current?.setBrush(wideMm, undefined, true); }, [on, wideMm, view]);
  useEffect(() => {
    if (!shape || !key) return;
    sculptView.move = (p) => view.current?.movePoints(key, p.at, p.positions, p.normals, p.kept);
    return () => { sculptView.move = null; };
  }, [shape, key, view]);
  // What is protected, on whatever is shown: looked at again for another step, and when the model before was looked at.
  const { some, turn } = useKept();
  useEffect(() => {
    const v = view.current;
    if (!v || !key) return;
    if (was || (!shape && !some)) return void v.setKept(key, null);
    let gone = false;
    askModel((a) => a.keptShown(key)).then((kept) => { if (!gone) v.setKept(key, kept); }, () => undefined);
    return () => { gone = true; };
  }, [shape, was, key, some, turn, view]);
}
