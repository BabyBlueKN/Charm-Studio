/** Move a seam (docs/design/DRAG_A_SEAM.md): which one, and, once its points are shown, what to do with them. */
import { useEffect, useRef, useState } from 'react';
import { Scissors, Spline } from 'lucide-react';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { DotsPanel } from './DotsPanel';
import { useModel } from './model';
import { allSeamJoints, cutSeam, leaveSeam, nextEdge, openSeam, seamChanged, seamJoints, setSeamSnap, useSeamDrag, useSeamSnap, type SeamJoint } from './seamDrag';

export function SeamSection() {
  const parts = useModel((s) => s.now.parts.length), cuts = useModel((s) => s.now.cuts.length), drag = useModel((s) => !!s.dots?.plan?.drag), busy = useModel((s) => !!s.splitting || !!s.plan || (!!s.dots && !s.dots.plan?.drag)), under = useSeamDrag((d) => d.name !== null);
  if (!under && !drag && (parts < 2 || !cuts || busy)) return null;
  return (
    <Section kind="shape" icon={Spline} title="Move a seam" id="model-seam" one="cut" defaultOpen={false} force={drag || under} help={helpLines('For a seam that runs a little beside the color line. Choose the part, then drag a point on its seam. It keeps to the surface and jumps to the edge beside it.', 'When you let go, only this joint is cut again. All other parts stay as they are, and one Undo brings both parts back.')}>
      {drag ? <SeamPoints /> : under ? <p className="hint" role="status">Finding the seam…</p> : <SeamList />}
    </Section>
  );
}

/** The parts whose seam can be moved. The one chosen on the model is marked. */
function SeamList() {
  const now = useModel((s) => s.now), names = useModel((s) => s.names), locks = useModel((s) => s.locks), selected = useModel((s) => s.selected), off = useModel((s) => !!s.busy || !!s.finding);
  const [found, setFound] = useState<SeamJoint[] | null>(() => { const known = seamJoints(useModel.getState()); return known.length ? known : null; });
  useEffect(() => {
    let mine = true;
    if (!off) allSeamJoints().then((j) => { if (mine) setFound(j); }, () => { if (mine) setFound([]); });
    return () => { mine = false; };
  }, [now, names, locks, off]);
  if (!found) return <p className="hint" role="status">Looking for the seams…</p>;
  if (!found.length) return <p className="hint" data-testid="seam-none">No seam here can be moved. Draw around the part to cut it anew.</p>;
  return (
    <>
      <p className="hint">Which part has the seam?</p>
      <ul className="seam-list" data-testid="seam-list">
        {found.map((j) => (
          <li key={j.id}>
            <button type="button" className={`btn${j.part === selected ? ' on' : ''}`} disabled={off || !!j.not} data-testid="seam-of" onClick={() => void openSeam(j)}>{j.name}</button>
            {j.not && <small>{j.not}</small>}
          </li>
        ))}
      </ul>
    </>
  );
}

/** The seam with its points on it: they are dragged on the model. */
function SeamPoints() {
  const { name, soon } = useSeamDrag(), busy = useModel((s) => !!s.busy), changed = useModel(seamChanged), edges = useModel((s) => s.dots?.plan?.edges ?? 1), edge = useModel((s) => s.dots?.plan?.edge ?? 0), ready = useModel((s) => !!s.dots?.seam?.closed);
  const snap = useSeamSnap((q) => q.on), top = useRef<HTMLParagraphElement>(null);
  // The button that was pressed is gone: the keyboard goes on from here.
  useEffect(() => { top.current?.focus(); }, []);
  return (
    <div className="seam-points" data-testid="seam-points">
      <p className="hint" tabIndex={-1} ref={top}>The seam of <strong>{name}</strong>. Drag a point on the model.</p>
      <p className="hint" role="status" data-testid="seam-soon">{soon ? 'Cuts in a moment. Take hold of another point to go on.' : changed ? 'Not cut yet.' : ''}</p>
      {edges > 1 && <button type="button" className="btn" disabled={busy || changed} data-testid="seam-edge" onClick={() => void nextEdge()}>Another edge of it ({edge + 1} of {edges})</button>}
      <label className="check"><input type="checkbox" checked={snap} disabled={busy} data-testid="seam-snap" onChange={(e) => setSeamSnap(e.target.checked)} /> Snap to edges <HelpMark what="Snap to edges">The point and the line beside it jump to the groove or color line next to them. Hold Alt while you drag to leave that off for one point.</HelpMark></label>
      <DotsPanel />
      <div className="row-buttons">
        <button type="button" className="btn btn-primary btn-main" disabled={busy || !changed || !ready} data-testid="seam-cut" onClick={() => void cutSeam()}><Scissors aria-hidden /> Cut now</button>
        <button type="button" className="btn" disabled={busy} data-testid="seam-cancel" onClick={leaveSeam}>Cancel</button>
      </div>
    </div>
  );
}
