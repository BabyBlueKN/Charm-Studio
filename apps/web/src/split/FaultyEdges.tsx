/** At the top of Prepare: how many edges of the model are faulty, where they are, in red, and the repair for them. What kinds they are is told under More. */
import { Bandage, Eye, EyeOff, TriangleAlert } from 'lucide-react';
import { HelpMark } from '../ui/HelpMark';
import { checkedNow, showMarks, useModel } from './model';
import { lookNow, readyMend, useReady } from './ready';
import { faultyEdgeCount } from './readyWords';

export function FaultyEdges() {
  const s = useModel(), look = useReady((r) => lookNow(s, r)), count = faultyEdgeCount(s.health), shown = s.marking === 'edges', [one, them] = count === 1 ? ['1 faulty edge', 'it'] : [`${count.toLocaleString('en')} faulty edges`, 'them'];
  if (!count || !checkedNow(s)) return null;
  return (
    <div className="ready-edges" role="group" aria-label="Faulty edges" data-testid="edges">
      <p className="ready-first"><TriangleAlert aria-hidden /> <span data-testid="edges-count"><strong>{one}</strong></span> <HelpMark what="Faulty edges">Edges where the surface has a hole, meets itself in a way no real object can, or turns inside out. They have to be mended before the model can be split or printed.</HelpMark></p>
      <div className="ready-near">
        <button type="button" className={shown ? 'btn on' : 'btn'} aria-pressed={shown} disabled={!!s.busy} data-testid="edges-show" onClick={() => showMarks('edges')}>{shown ? <EyeOff aria-hidden /> : <Eye aria-hidden />} {shown ? 'Hide' : 'Show in red'}</button>
        {(!look || look.mendable) && <button type="button" className="btn" disabled={!!s.busy} data-testid="edges-mend" onClick={() => void readyMend()}><Bandage aria-hidden /> Mend {them}</button>}
      </div>
    </div>
  );
}
