/**
 * Line up and space the chosen artwork pieces (W-10), under the settings of the pieces in the Cookie
 * Cutter and at the foot of the object list in the 3D Editor: choosing one more never moves the row under the pointer.
 */
import type { AlignMode } from '@charm-studio/document';
import { HelpMark } from './HelpMark';
import { useApp } from '../state/app';
import { arrangeArtwork } from '../state/artwork';
import { pieceUnits, type Arrangement } from '../state/designOps';
import { livePieces, useWorkspace } from '../state/workspace';

const LINES: { axis: 0 | 1; name: string; sides: { mode: AlignMode; word: string; title: string }[] }[] = [
  { axis: 0, name: 'Across', sides: [
    { mode: 'min', word: 'Left', title: 'Line up their left sides' },
    { mode: 'center', word: 'Middle', title: 'Put their middles under each other' },
    { mode: 'max', word: 'Right', title: 'Line up their right sides' },
  ] },
  { axis: 1, name: 'Up and down', sides: [
    { mode: 'max', word: 'Top', title: 'Line up their tops' },
    { mode: 'center', word: 'Middle', title: 'Put their middles at the same height' },
    { mode: 'min', word: 'Bottom', title: 'Line up their bottoms' },
  ] },
];

export function ArrangePieces() {
  const sel = useWorkspace((s) => s.pieceSel);
  const n = useApp((s) => (sel.stampId ? s.project.nodes[sel.stampId] : undefined));
  if (n?.kind !== 'stamp' || !n.artwork.design) return null;
  const ids = livePieces(n, sel);
  if (!ids.length) return null;
  const units = pieceUnits(n.artwork.design, ids);
  // Letters of one word count as one piece here; there is something to line up from the second on.
  if (units.length < 2) return n.artwork.design.entities.length > ids.length ? <p className="arrange-pieces hint" data-testid="arrange-hint">Line pieces up <HelpMark name="How can pieces be lined up?">Hold Shift and click another piece. Buttons to line them up come here.</HelpMark></p> : null;
  const go = (a: Arrangement) => () => void arrangeArtwork(n.id, ids, a);
  const few = units.length < 3;
  const held = units.some((u) => u.locked);
  return (
    <div className="arrange-pieces" role="group" aria-label={`Line up ${units.length} pieces`} data-testid="arrange-pieces">
      <strong>Line up {units.length} pieces</strong>
      {LINES.map((l) => (
        <div key={l.axis} className="arrange-row" role="group" aria-label={l.name}>
          {l.sides.map((s) => (
            <button key={s.mode} type="button" className="btn btn-small" disabled={n.locked} title={s.title} data-testid={`arrange-${'xy'[l.axis]}-${s.mode}`} onClick={go({ kind: 'align', axis: l.axis, mode: s.mode })}>{s.word}</button>
          ))}
        </div>
      ))}
      <strong id="arrange-gaps">Equal gaps</strong>
      <div className="arrange-row two" role="group" aria-labelledby="arrange-gaps">
        {LINES.map((l) => (
          <button key={l.axis} type="button" className="btn btn-small" disabled={n.locked || few} title={few ? 'Choose three or more pieces first' : `Make the gaps between them equal, ${l.name.toLowerCase()}`} data-testid={`arrange-space-${'xy'[l.axis]}`} onClick={go({ kind: 'space', axis: l.axis })}>{l.name}</button>
        ))}
      </div>
      {held && <p className="hint">Locked pieces stay where they are. The others line up with them.</p>}
    </div>
  );
}
