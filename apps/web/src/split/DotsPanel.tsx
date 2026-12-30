/** Drawing and changing a seam dot by dot: under Cut straight, and for the line of a planned cut under Split it for me. */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, ChevronDown, CircleDot, Redo2, Scissors, Trash2, Undo2, ArrowLeftRight, Layers2 } from 'lucide-react';
import { useKeyLabels } from '../state/keyBindings';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { chooseDot, closeDots, cutAlongSeam, deleteDot, dotSteps, goBehind, keepPlanLine, legsBehind, redoDots, snapToEdges, stopDots, takeOther, undoDot, undoDots, useModel } from './model';
import { toggleBehind, useLookBehind } from './lookBehind';
import { Tap } from '../ui/Tap';

/** What the amber stretches of the line mean, and the second edge beside it, for the keyboard too. */
export function SeamDoubts() {
  const seam = useModel((s) => s.dots?.seam), closed = useModel((s) => !!s.dots?.closed), busy = useModel((s) => !!s.busy), second = !closed && !!seam?.others?.length, ragged = !!seam?.unsure?.some((u) => u.ragged);
  return (
    <div role="status" className="seam-doubts" data-testid="seam-doubts">
      {second && <p className="hint"><Tap>Amber: another edge lies right beside the line. Click the blue line to take that one.</Tap></p>}
      {second && seam!.others!.map((_, k) => <button key={k} type="button" className="btn" disabled={busy} data-testid={`dots-other-${k}`} onClick={() => takeOther(k)}><ArrowLeftRight aria-hidden /> Take the blue line{seam!.others!.length > 1 ? ` ${k + 1}` : ''}</button>)}
      {ragged && <p className="hint" data-testid="dots-ragged">Amber: the line goes to and fro there, and the cut would be ragged. {closed ? 'Drag a dot, or take one away.' : 'Put the dots closer there, or turn Snap to edges off.'}</p>}
    </div>
  );
}

/** Where something that is grown together with the part stands in the way of the line: whether the line goes behind it. */
export function InTheWay() {
  const over = useModel((s) => s.dots?.seam?.over), points = useModel((s) => s.dots?.points) ?? [], behind = legsBehind(points), n = points.length, busy = useModel((s) => !!s.busy);
  return (
    <div role="status" className="seam-doubts" data-testid="in-the-way">
      {over?.map(({ leg }) => { const on = behind.includes(leg); return (
        <div key={leg}>
          <p className="hint">{on ? 'The dashed line goes behind it. What is in front stays whole.' : `Something stands in the way between dots ${leg + 1} and ${((leg + 1) % n) + 1}.`}</p>
          <label className="check"><input type="checkbox" checked={on} disabled={busy} data-testid={`goes-behind-${leg}`} onChange={(e) => goBehind(leg, e.target.checked)} /> Goes behind</label>
        </div>
      ); })}
    </div>
  );
}

/** Look behind what is in the way: for the mouse, a finger and the keyboard. */
export function BehindSwitch() {
  const { key } = useKeyLabels();
  const look = useLookBehind((s) => s.look), busy = useModel((s) => !!s.busy), on = look === 'on' || look === 'next';
  return (
    <div className="look-behind">
      <button type="button" className={`btn${on ? ' on' : ''}`} aria-pressed={on} disabled={busy} title={`Look behind what is in the way: hold ${key('modelBehind')} over it, or press here and click it`} data-testid="look-behind" onClick={toggleBehind}><Layers2 aria-hidden /> Look behind</button>
      <p className="hint" role="status" data-testid="look-behind-says"><Tap>{look === 'next' ? 'Click what is in the way.' : look === 'on' ? 'It is faded: put your dots on the skin behind it.' : look === 'none' ? 'Nothing was found behind that place.' : ''}</Tap></p>
    </div>
  );
}

/**
 * Drawing a seam dot by dot, as in a drawing program: the line follows the skin, and grooves when asked, and is made smooth. The dots can be
 * changed until the cut is made, also after the loop is closed: dragged, put in between two, taken away, and each change taken back.
 */
export function DotsPanel() {
  const L = useLengths(), d = useModel((s) => s.dots)!, busy = useModel((s) => !!s.busy), back = useModel((s) => dotSteps(s).back), forth = useModel((s) => dotSteps(s).forth), chosen = useModel((s) => (s.dotEdit && s.dots && s.dotEdit.of === s.dots.points ? s.dotEdit.chosen : null));
  const seam = d.seam, n = d.points.length;
  const ofParts = !!d.plan?.drag; // the seam of parts that are cut: `SeamPanel.tsx` says what is done with it
  const [open, setOpen] = useState(false), listed = !ofParts || open;
  const hint = d.plan && d.closed ? 'These dots draw the planned cut. Drag a dot to move it.' : !n ? 'Click on the model to put dots around the part.'
    : d.closed ? 'The loop is closed. You can still change it.'
    : `${n} ${n === 1 ? 'dot' : 'dots'}. Go on around the part, then close the loop.`;
  // After a dot is taken away from here the focus goes to the one that has its number now, or the one before; with none left, to the model.
  const panel = useRef<HTMLDivElement>(null), refocus = useRef(false);
  const take = (i: number): void => { refocus.current = deleteDot(i, true); };
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (chosen === null ? document.querySelector<HTMLElement>('.parts-canvas') : panel.current?.querySelector<HTMLElement>(`[data-testid="dots-dot-${chosen}"]`) ?? panel.current?.querySelector<HTMLElement>('[data-testid="dots-show"]'))?.focus();
  }, [d.points]); // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from a row far down the plan, this may lie outside what is shown of the side.
  useEffect(() => { if (d.plan) panel.current?.scrollIntoView({ block: 'nearest' }); }, [d.plan]);
  const key = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.ctrlKey || e.metaKey || e.altKey || ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type !== 'checkbox')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (chosen !== null) take(chosen);
    else if (e.key === 'Backspace') undoDot();
  };
  return (
    <div className="dots-panel" data-testid="dots-panel" ref={panel} onKeyDown={key}>
      {!ofParts && <p className="hint" data-testid="dots-hint"><Tap>{hint} <HelpMark name="How do the dots work?">Put them where the part should come off: each dot is joined to the last along the surface. Enter closes the loop. Drag a dot to move it, click the line to add a dot between two, right-click a dot to take it away. While See through is on, a dot on the far side moves to the side facing you when you drag it.</HelpMark></Tap></p>}
      {!ofParts && <label className="check"><input type="checkbox" checked={!!d.snap || d.groove} disabled={busy} data-testid="dots-snap" onChange={(e) => snapToEdges(e.target.checked)} /> Snap to edges <HelpMark what="Snap to edges">The line jumps to the groove or colour edge beside it, so a few rough dots are enough. When the loop closes, it is smoothed and small slips are taken out. Undo gives your own line back.</HelpMark></label>}
      {!ofParts && <SeamDoubts />}
      {!ofParts && <BehindSwitch />}
      {seam?.closed && !ofParts && <p className="hint" data-testid="dots-flat">{seam.flat ? `Flat: it lies within ${L.len(seam.unevenMm, 1)} of one plane, so it is cut straight across. ${L.len(seam.lengthMm, 0)} around.` : `It bends ${L.len(seam.unevenMm, 1)} away from flat, so it is cut along the line itself, with a flat face behind it for the piece to stand on. ${L.len(seam.lengthMm, 0)} around.`}</p>}
      {n > 0 && listed && (
        <div className="dots-list" id="dots-list" role="group" aria-label="The dots, in order. Choose one, then press Delete to take it away." data-testid="dots-list">
          {d.points.map((_, i) => (
            <button key={i} type="button" aria-pressed={chosen === i} aria-label={`Dot ${i + 1}`} className={chosen === i ? 'on' : ''} disabled={busy} data-testid={`dots-dot-${i}`} onFocus={() => chooseDot(i)} onClick={() => chooseDot(i)}>{i + 1}</button>
          ))}
        </div>
      )}
      <div className="dots-steps">
        <button type="button" className="icon" title="Undo the last change to the dots" aria-label="Undo the last change to the dots" disabled={busy || !back} data-testid="dots-back" onClick={undoDots}><Undo2 aria-hidden /></button>
        <button type="button" className="icon" title="Redo the change to the dots" aria-label="Redo the change to the dots" disabled={busy || !forth} data-testid="dots-forth" onClick={redoDots}><Redo2 aria-hidden /></button>
        {chosen !== null && <button type="button" disabled={busy} data-testid="dots-remove" onClick={() => take(chosen)}><Trash2 aria-hidden /> Take {ofParts ? 'point' : 'dot'} {chosen + 1} away</button>}
        {ofParts && <button type="button" aria-expanded={open} aria-controls={open ? 'dots-list' : undefined} data-testid="dots-show" onClick={() => setOpen(!open)}>Points <ChevronDown aria-hidden style={open ? { transform: 'rotate(180deg)' } : undefined} /></button>}
      </div>
      {!ofParts && <div className="split-ways" role="group" aria-label="Dots">
        <button type="button" disabled={busy || !n} data-testid="dots-undo" onClick={undoDot}><Undo2 aria-hidden /> Last dot away</button>
        <button type="button" disabled={busy || d.closed || n < 3} data-testid="dots-close" onClick={closeDots}><CircleDot aria-hidden /> Close the loop</button>
      </div>}
      {ofParts ? null : d.plan ? (
        <div className="row-buttons">
          <button type="button" className="btn btn-primary btn-main" disabled={busy || !seam?.closed} data-testid="dots-keep" onClick={() => void keepPlanLine()}><Check aria-hidden /> Use this line</button>
          <button type="button" className="btn" disabled={busy} data-testid="dots-cancel" onClick={stopDots}>Back to the plan</button>
        </div>
      ) : (
        <button type="button" className="btn btn-primary btn-main" disabled={busy || !seam?.closed} data-testid="dots-use" onClick={() => void cutAlongSeam()}><Scissors aria-hidden /> Cut along the loop</button>
      )}
    </div>
  );
}
