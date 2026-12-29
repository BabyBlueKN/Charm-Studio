/**
 * Painting where support may come, right at the part as it lies on the plate (W-83 d): seen from below, with what that part takes. The model itself is not changed.
 * One brush for every page. The page begins the painting in the export worker (`Painting`), says what the part takes, and keeps the marks in the end; this knows none of it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eraser, Undo2 } from 'lucide-react';
import type { Vec3 } from '@charm-studio/core';
import { supportPaintDefaults as D } from '@charm-studio/defaults';
import { PartsView } from '@charm-studio/render';
import { paintStepInWorker } from '../export/client';
import type { PaintCosts, PaintOpened } from '../export/painting';
import type { PaintedShape, SupportBrush } from '../export/supportPaint';
import { useApp } from '../state/app';
import { keyOverrides } from '../state/keyBindings';
import { openedPage } from '../state/pages';
import { resolveKey } from '../state/shortcutRegistry';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { isTextEntry } from '../ui/shortcuts';
import { useShownTheme } from '../ui/theme';
import { costTime } from './costs';
import { timeWords } from './paintWords';
import { Segments } from './parts';
import { strokesOf } from './strokes';

const nothing = (): void => {}, ID = 'part', BELOW: Vec3 = [0.35, -1, -0.8], ABOVE: Vec3 = [0.35, -1, 0.8];
const BRUSHES: readonly { id: SupportBrush; name: string }[] = [{ id: 'none', name: 'No support here' }, { id: 'here', name: 'Support here' }, { id: 'off', name: 'Rub out' }];
const WITH = [{ id: 'brush', name: 'Brush' }, { id: 'area', name: 'Whole area' }] as const;
const css = (c: readonly number[], most = 1): string => `rgb(${c.map((v) => Math.round((v / most) * 255)).join(' ')})`;

export interface SupportStageProps {
  /** What the part is called. */
  name: string;
  /** It is known which of its faces are hidden. */
  hides: boolean;
  /** It may have support where it shows too: that was chosen for it. */
  seen?: boolean;
  /** It gets no support by itself, only where it is painted green. */
  off: boolean;
  /** Begins the painting, once. Null: the part is not there any more. */
  begin: () => Promise<PaintOpened | null>;
  /** What the part takes. Asked again after each stroke and when this is another function, so keep it the same while nothing changes. Null: not known yet. */
  costs: (() => Promise<PaintCosts | null>) | null;
  /** It is over, once. `keep`: what was painted is to be kept. Take this away then. Also asked, with `keep`, when the page goes away while there are strokes. */
  onEnd: (keep: boolean) => void;
}
/** For another part, give it another `key`. */
export function SupportStage({ name, hides, seen = false, off, begin, costs, onEnd }: SupportStageProps) {
  const host = useRef<HTMLDivElement>(null), view = useRef<PartsView | null>(null), theme = useShownTheme(), [lost, setLost] = useState(false), [open, setOpen] = useState(false);
  const [how, setHow] = useState<SupportBrush>('none'), [wide, setWide] = useState<number>(D.brushMm), [tool, setTool] = useState<'brush' | 'area'>('brush'), [below, setBelow] = useState(true), [shape, setShape] = useState<PaintedShape | null>(null), [steps, setSteps] = useState(0), [cost, setCost] = useState<PaintCosts | null>(null), [closing, setClosing] = useState(false), [asking, setAsking] = useState(false);
  /** One thing after another, so that a stroke never comes before the one it goes over. */
  const work = useRef<Promise<unknown>>(Promise.resolve()), brush = useRef({ how, wide });
  brush.current = { how, wide };
  /** How many steps there are to lose, also past what Undo goes back; and how to end it when the page goes away. */
  const made = useRef(0), left = useRef(0), over = useRef(false), last = useRef(onEnd);
  last.current = onEnd;
  const next = (does: () => Promise<PaintedShape | null>, step: number): void => { work.current = work.current.then(does).then((s) => { if (s) made.current += step; if (!view.current) return; if (s) { setShape(s); setSteps((left.current = Math.max(0, Math.min(D.undo, left.current + step)))); } view.current.endBrush(); }, nothing); };
  useLayoutEffect(() => {
    const strokes = strokesOf(() => brush.current, (does) => next(does, 1));
    let v: PartsView;
    try {
      v = new PartsView(host.current!, { onPart: nothing, onPlace: nothing, onLine: nothing, onSpot: (_, eye, way) => strokes.area(eye, way), onBrush: (_, eye, ways) => strokes.stroke(eye, ways) });
    } catch {
      setLost(true); // no graphics in this browser
      return;
    }
    view.current = v;
    return () => { view.current = null; v.dispose(); };
  }, []);
  /** Asked when its turn comes, as a key that is held down asks more often than there are steps. */
  const undo = (): void => next(async () => (left.current ? paintStepInWorker('undo') : null), -1), back = useRef(undo);
  back.current = undo;
  // The keys for Undo and Redo mean the strokes here, wherever one is on the page: else they would change the design or the cut behind it, unseen.
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const { id } = resolveKey(keyOverrides(), e, ['app']) ?? {};
      if ((id !== 'undo' && id !== 'redo') || isTextEntry(e.target) || openedPage() || useApp.getState().helpOpen) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (id === 'undo') back.current();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  // The page goes away in the middle of it, for another tab or another list: no stroke is lost.
  useEffect(() => () => { if (!over.current) void work.current.then(() => { if (made.current > 0) last.current(true); }); }, []);
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => {
    let gone = false;
    void begin().then((r) => {
      const v = view.current;
      if (gone || !v) return;
      if (!r) return onEnd(false);
      v.setParts([{ id: ID, shape: r.shape, way: [0, 0, 0], visible: true, tint: css(D.rest, 255) }]);
      v.fit(BELOW);
      setShape(r.painted);
      setOpen(true);
    }, nothing);
    return () => { gone = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = view.current, at = document.activeElement;
    if (!open || !v) return;
    if (tool === 'area') { v.setBrush(null); v.setChoosing(true); } else { v.setChoosing(false); v.setBrush(wide, css(how === 'here' ? D.tints.here : how === 'none' ? D.tints.none : [0.5, 0.5, 0.5])); }
    // The view takes the keys; whoever chooses here with the keyboard goes on here.
    if (at instanceof HTMLElement && at.closest('.support-card')) at.focus({ preventScroll: true });
  }, [open, wide, how, tool]);
  useEffect(() => { if (open) view.current?.setChoice(ID, shape); }, [open, shape]);
  useEffect(() => {
    if (!open || !costs) return;
    let gone = false;
    const soon = setTimeout(() => { costs().then((c) => { if (!gone) setCost(c); }, nothing); }, 250);
    return () => { gone = true; clearTimeout(soon); };
  }, [open, costs, shape]);
  const end = (keep: boolean): void => { over.current = true; setClosing(true); void work.current.then(() => onEnd(keep)); };
  const look = (down: boolean): void => { setBelow(down); view.current?.lookFrom(down ? BELOW : ABOVE, true); }, now = cost && !('problem' in cost.now) ? cost.now : null, busy = !open || closing;
  return (
    <div className="support-stage" data-testid="support-stage" onKeyDown={(e) => { if (e.key !== 'Escape' || e.defaultPrevented) return; if (asking) setAsking(false); else void work.current.then(() => { if (made.current > 0) setAsking(true); else end(false); }); }}>
      <div className="print-view" ref={host} role="img" aria-label={`${name} from ${below ? 'below' : 'above'}, with its painted support`} data-testid="support-view" data-painted={shape?.indices.length ?? 0}>{lost && <p className="print-note">This browser shows no 3D here, so support cannot be painted.</p>}</div>
      <div className="support-card" role="group" aria-label={`Support of ${name}`}>
        <div className="support-head"><strong title={name}>{name}</strong><HelpMark name="How do I paint support?" testId="support-help">{helpLines(
          off ? 'This part gets support only where you paint it green.' : hides && !seen ? 'Brown places hang over and are hidden later: they get support by themselves. Yellow ones show, so they get none until you paint them green.' : 'Brown places hang over: they get support by themselves. Paint them red to keep it away, or paint other places green to add some.',
          'Drag on the part to paint. Whole area paints a face up to its edges with one click. Drag beside it to turn the view, or use the right button.',
          'What you paint stays with the part when the plates are arranged again. If you turn the part, look at it once more.',
          'Places without support can sag. Whether they come out well shows only in a print.',
        )}</HelpMark><button type="button" className="link-btn" disabled={busy} data-testid="support-side" onClick={() => look(!below)}>See it from {below ? 'above' : 'below'}</button></div>
        <Segments label="What the brush does" value={how} options={BRUSHES} disabled={busy} testId="support-brush" onChoose={setHow} />
        <div className="support-with"><Segments label="Paint with" value={tool} options={WITH} disabled={busy} testId="support-tool" onChoose={setTool} />
        <NumberField label="Brush size" disabled={tool === 'area'} value={wide} min={D.rangeMm[0]} max={D.rangeMm[1]} step={D.stepMm} slider={D.rangeMm} testId="support-size" onSlide={setWide} onCommit={(v) => setWide(v)} /></div>
        <div className="support-tools">
          <button type="button" className="btn" disabled={busy || !steps} data-testid="support-undo" onClick={undo}><Undo2 aria-hidden /> Undo</button>
          <button type="button" className="btn" disabled={busy || !shape?.indices.length} data-testid="support-clear" onClick={() => next(() => paintStepInWorker('clear'), 1)}><Eraser aria-hidden /> Clear all</button>
          {hides && seen && <button type="button" className="btn" disabled={busy} data-testid="support-hidden" onClick={() => next(() => paintStepInWorker('hidden'), 1)}>Only on hidden faces</button>}
        </div>
        <p className="support-cost" role="status" data-testid="support-cost">{now ? <>This part alone: {costTime(now)}.{!!shape?.indices.length && <strong> {timeWords(now, cost!.plain)}</strong>}</> : 'Working out what it takes…'}</p>
        {asking ? (
          <div className="support-end" role="alertdialog" aria-label="Leave without what you painted?" data-testid="support-ask"><span>Leave without what you painted?</span><button type="button" className="btn" data-testid="support-leave" onClick={() => end(false)}>Leave</button><button type="button" className="btn btn-primary" autoFocus data-testid="support-go-on" onClick={() => setAsking(false)}>Go on painting</button></div>
        ) : <div className="support-end"><button type="button" className="btn" disabled={closing} data-testid="support-cancel" onClick={() => end(false)}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} data-testid="support-done" onClick={() => end(true)}>Done</button></div>}
      </div>
    </div>
  );
}
