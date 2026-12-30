/**
 * The properties of one side of a part (3D Editor, W-14): what it is, how big it is, and what can be
 * done from it with the commands there are. The part stays chosen behind it; going back shows it.
 */
import type { ReactNode } from 'react';
import { ArrowDownToLine, ChevronLeft, PencilRuler, Ruler, SquareDashedBottom, SquareRoundCorner } from 'lucide-react';
import { hasFixedPrintPart, type SceneNode } from '@charm-studio/document';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { clearFace, type ChosenFace } from '../state/face';
import { useLengths } from '../state/units';
import { openSketchDialog } from '../sketch/SketchDialog';
import { Section } from './Section';
import { Tap } from './Tap';

/** A button, with the reason in reach of everyone when it cannot be used. */
function Do({ id, icon, label, help, why, onClick }: { id: string; icon: ReactNode; label: string; help: string; why?: string | null; onClick: () => void }) {
  return (
    <button type="button" className="btn" aria-disabled={!!why || undefined} title={why || help} aria-description={why || help} data-testid={id} onClick={() => { if (!why) onClick(); }}>{icon} {label}</button>
  );
}

export function FacePanel({ n, face }: { n: SceneNode; face: ChosenFace }) {
  const L = useLengths();
  const cookie = useApp((s) => hasFixedPrintPart(s.project, n.id));
  const { words } = face;
  const ends = words.end ? null : words.flat ? 'This works from the top or the bottom of a part.' : 'This works from a flat top or bottom.';
  const flat = words.flat ? null : 'This needs a flat side.';
  return (
    <section className="panel inspector simple" aria-label="Properties" data-testid="face-panel">
      <button type="button" className="btn btn-small simple-back" data-testid="face-back" onClick={clearFace}><ChevronLeft aria-hidden /> {n.name}</button>
      <header className="part-head">
        <div className="part-title" role="status">
          <h2>{words.flat ? 'Flat side of the part' : 'Side of the part'}</h2>
          <p className="piece-name" data-testid="face-name">{words.title}</p>
          <p data-testid="face-size">{words.size ? L.size(words.size) : 'A curved side has no width and height of its own.'}</p>
        </div>
      </header>
      <Section kind="more" title="Do with this side" id="face-actions">
        <div className="face-actions">
          <Do id="face-sketch" icon={<PencilRuler aria-hidden />} label="Sketch on it" help="Draw a new part that starts on this side" why={flat} onClick={() => { A.buildOnSide(face); openSketchDialog('sketch', null, true); }} />
          <Do id="face-measure" icon={<Ruler aria-hidden />} label="Measure from here" help="Then click a second spot" onClick={() => A.measureFrom(face)} />
          {!cookie && n.parentId === null && <Do id="face-plate" icon={<ArrowDownToLine aria-hidden />} label="Put it on the plate" help="Turn the part so that this side lies on the plate" why={flat ?? (words.onPlate ? 'This side is on the plate already.' : null)} onClick={() => void A.layOnPlate(n.id, face)} />}
          {!cookie && <Do id="face-round" icon={<SquareRoundCorner aria-hidden />} label="Round its edges" help="Round the edges around this side" why={ends} onClick={() => A.addFeature('fillet', words.end!)} />}
          {!cookie && <Do id="face-hollow" icon={<SquareDashedBottom aria-hidden />} label="Hollow from here" help="Open this side and leave walls around the inside" why={ends} onClick={() => A.addFeature('shell', words.end!)} />}
        </div>
        {!cookie && ends && <p className="hint" data-testid="face-ends">Rounding and hollowing work from the flat top or bottom of a part.</p>}
      </Section>
      <p className="hint"><Tap>Click another side to choose it, or press Escape to go back to the part.</Tap></p>
    </section>
  );
}
