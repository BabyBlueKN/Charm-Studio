/** The purge pieces of the plate in view, on the picture: how large, what for, where to, and away with them in one click (W-65, slice 7). */
import { useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { ownPrintDefaults } from '@charm-studio/defaults';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { isUseful } from '@charm-studio/bambu3mf';
import { gramWords } from './layers';
import { shapeWords } from './pieceShapes';
import { pieceTo, type PlatesShown, type ShownPiece } from './plates';

/** What the page does with them. `part`: whose piece; null puts it back where it stands by itself. */
export interface PurgeHost { move: (part: string, at: [number, number] | null) => void; off: () => void; disabled: boolean }

const WAYS = [['left', -1, 0, ArrowLeft], ['to the front', 0, -1, ArrowDown], ['to the back', 0, 1, ArrowUp], ['right', 1, 0, ArrowRight]] as const;
export function PurgeCard({ pieces, room, host }: { pieces: readonly ShownPiece[]; room: Pick<PlatesShown, 'widthMm' | 'depthMm' | 'headMm'>; host: PurgeHost }) {
  const L = useLengths(), [chosen, setChosen] = useState(''), p = pieces.find((q) => q.id === chosen) ?? pieces[0]!, step = ownPrintDefaults.pieceStepMm, words = shapeWords(p.piece), kept = isUseful(p.piece);
  return (
    <section className="print-piece" aria-label="Purge piece" data-testid="purge-card">
      <div className="print-piece-top">
        <strong>{p.piece === 'block' ? 'Purge piece' : kept ? `${words.name} as the tower` : `${words.name}, the purge piece`}</strong>
        <HelpMark what="a purge piece">{helpLines(
          kept ? 'It takes the first plastic after every change of color, as the usual tower does.' : 'Printed one after another, the parts get no tower of Bambu Studio that takes the first plastic after a change of colour. This piece beside the part takes it, so that the colours do not mix in the part.',
          `${words.after} ${p.piece === 'block' || kept ? '' : 'Its own colours come out streaked. '}Not tested in print yet.`,
          'Drag it on the plate, or use the arrows. It only goes where it is still printed first after every change.',
          !kept && room.headMm !== undefined && `Parts stand at least ${L.len(room.headMm, 0)} apart, so that the print head does not hit one that is done.`,
        )}</HelpMark>
        <button type="button" className="link-btn" disabled={host.disabled} data-testid="purge-off" onClick={host.off}>Take away</button>
      </div>
      {pieces.length > 1 ? (
        <label><span>Beside</span><select value={p.id} data-testid="purge-of" onChange={(e) => setChosen(e.target.value)}>{pieces.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>
      ) : <p>Beside {p.name}</p>}
      <p data-testid="purge-size">{L.size(p.size, 0)}, {gramWords(p.grams)}, for {p.changes} changes</p>
      <div className="print-piece-move" role="group" aria-label="Move the purge piece">
        {WAYS.map(([name, x, y, Icon]) => <button key={name} type="button" className="btn" disabled={host.disabled} aria-label={`Move it ${name}`} title={`Move it ${name}`} data-testid={`purge-move-${x},${y}`} onClick={() => { const to = pieceTo(p, [p.corner[0] + x * step, p.corner[1] + y * step], room); host.move(p.id, [to[0] - p.from[0], to[1] - p.from[1]]); }}><Icon aria-hidden /></button>)}
        {p.moved && <button type="button" className="link-btn" disabled={host.disabled} data-testid="purge-back" onClick={() => host.move(p.id, null)}>Put it back</button>}
      </div>
    </section>
  );
}
