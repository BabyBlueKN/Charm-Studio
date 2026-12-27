/** What an opened 3D model can do with the other chosen parts: take them on, have them cut out, or keep only what they share. */
import { Combine, SquaresIntersect, SquaresSubtract, X } from 'lucide-react';
import type { NodeId } from '@charm-studio/document';
import { joinModel, modelIn, stopJoining, useJoining } from '../state/joinModel';
import { useApp } from '../state/app';
import { HelpMark } from './HelpMark';

const WAYS = [['join', 'Join', Combine], ['cut', 'Cut out', SquaresSubtract], ['keep', 'Keep the overlap', SquaresIntersect]] as const;
export function JoinModel({ ids, disabled = false }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const model = useApp((s) => modelIn(s.project, ids)), busy = useJoining((s) => s.way);
  if (!model || ids.length < 2) return null;
  return (
    <div className="join-model" role="group" aria-label="Join with the 3D model" aria-busy={!!busy}>
      <p className="hint">{busy ? 'Working on it…' : 'Makes one model of triangles.'} <HelpMark name="What do Join and Cut out do?">Join makes one model of all chosen parts. Cut out takes the other parts out of “{model.name}”. Keep the overlap leaves only what they share. The colours stay. Afterwards the sizes of the other parts can no longer be typed, but Undo brings them back.</HelpMark></p>
      <div className="button-row">
        {busy ? <button type="button" className="btn" autoFocus data-testid="join-model-stop" onClick={() => stopJoining()}><X aria-hidden /> Stop</button> : WAYS.map(([way, word, Icon]) => <button key={way} type="button" className="btn" disabled={disabled} data-testid={`join-model-${way}`} onClick={() => void joinModel(ids, way)}><Icon aria-hidden /> {word}</button>)}
      </div>
    </div>
  );
}
