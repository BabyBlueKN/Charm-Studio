/** What an opened 3D model can do with the other chosen parts: take them on, have them cut out, or keep only what they share. */
import { useState } from 'react';
import { ArrowLeftRight, Combine, PackageOpen, SquaresIntersect, SquaresSubtract, TriangleAlert, X } from 'lucide-react';
import type { NodeId } from '@charm-studio/document';
import { joinModel, makeRoom, modelIn, roomPair, stopJoining, useJoining } from '../state/joinModel';
import { useApp } from '../state/app';
import { HelpMark } from './HelpMark';

const WAYS = [['join', 'Join', Combine], ['cut', 'Cut out', SquaresSubtract], ['keep', 'Keep the overlap', SquaresIntersect]] as const;
export function JoinModel({ ids, disabled = false }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const model = useApp((s) => modelIn(s.project, ids)), busy = useJoining((s) => s.way);
  if (!model || ids.length < 2) return null;
  return (
    <div className="join-model" role="group" aria-label="Join with the 3D model" aria-busy={!!busy}>
      <p className="hint">{busy ? 'Working on it…' : 'Makes one model of triangles.'} <HelpMark name="What do Join and Cut out do?">Join makes one model of all chosen parts. Cut out takes the other parts out of “{model.name}”. Keep the overlap leaves only what they share. The colors stay. Afterwards the sizes of the other parts can no longer be typed, but Undo brings them back.</HelpMark></p>
      <div className="button-row">
        {busy ? <button type="button" className="btn" autoFocus data-testid="join-model-stop" onClick={() => stopJoining()}><X aria-hidden /> Stop</button> : WAYS.map(([way, word, Icon]) => <button key={way} type="button" className="btn" disabled={disabled} data-testid={`join-model-${way}`} onClick={() => void joinModel(ids, way)}><Icon aria-hidden /> {word}</button>)}
      </div>
      <MakeRoom ids={ids} disabled={disabled || !!busy} />
    </div>
  );
}
/** One of two parts goes into the other: that one gets room for it, with a gap, and both stay. */
function MakeRoom({ ids, disabled }: { ids: readonly NodeId[]; disabled: boolean }) {
  const [turned, setTurned] = useState(false), project = useApp((s) => s.project), said = useJoining((s) => s.said), pair = roomPair(project, turned ? [...ids].reverse() : ids);
  if (!pair) return null;
  const { part, goesIn, swaps } = pair;
  return (
    <>
      <p className="hint" data-testid="make-room-pair">“{goesIn.name}” goes into “{part.name}”. <HelpMark name="What does Make room do?">“{part.name}” gets a hollow for “{goesIn.name}”, with a small gap so that it goes in after printing. “{goesIn.name}” stays as it is. Use it when two parts stand in each other, for example after one was made larger or bent.</HelpMark></p>
      <div className="button-row">
        <button type="button" className="btn" disabled={disabled} data-testid="make-room" onClick={() => void makeRoom(goesIn.id, part.id)}><PackageOpen aria-hidden /> Make room</button>
        {swaps && <button type="button" className="btn" disabled={disabled} data-testid="make-room-swap" onClick={() => setTurned(!turned)}><ArrowLeftRight aria-hidden /> Other way round</button>}
      </div>
      {said?.design === project && <p className="hint" role="status" data-testid="make-room-said">{(said.caught || said.tight) && <TriangleAlert aria-hidden />} {said.text}</p>}
    </>
  );
}
