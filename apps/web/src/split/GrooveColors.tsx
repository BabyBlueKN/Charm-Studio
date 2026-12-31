/** "Give each area its own color", at the top of Paint with filaments: the work is in `grooveDesk.ts`. */
import { useEffect, useRef } from 'react';
import { PaintBucket } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Tap } from '../ui/Tap';
import { goToTab } from '../ui/AppTabs';
import { useByHand } from './byHand';
import { canGroove, colourByGrooves, keepColours, madeNow, useGrooves } from './grooveDesk';
import { useModel } from './model';

/** `first`: the file has no colors and nothing was painted, so there is nothing else to do here. */
export function GrooveColors({ first = false }: { first?: boolean }) {
  const s = useModel(), g = useGrooves(), waits = useByHand((h) => h.waiting > 0 || h.ending), box = useRef<HTMLDivElement>(null), can = canGroove(s), made = madeNow(g, s), { evenRangeMm, evenStepMm } = splitterDefaults.grooveColours;
  useEffect(() => { if (g.asking) box.current?.querySelector('button')?.focus(); }, [g.asking]);
  if (!can && !first) return null;
  const edit = <>
    <p className="hint" data-testid="paint-why"><Tap>This file has no colors yet.{can ? '' : ' Give each part its filament in Edit: click the part, then choose under Color.'}</Tap></p>
    {!can && <button type="button" className="btn btn-main" data-testid="paint-edit" onClick={() => goToTab('editor')}>{s.now.cuts.length ? 'Go to Edit with the parts' : 'Go to Edit'}</button>}
  </>;
  return (
    <div className="paint-hand" ref={box} role="group" aria-label="Color by areas" data-testid="grooves">
      {first && edit}
      {can && !g.asking && <div className="simple-line">
        <button type="button" className={first ? 'btn btn-primary btn-main' : 'btn btn-main'} disabled={!!s.busy || waits || g.making} data-testid="groove-go" onClick={() => void colourByGrooves()}><PaintBucket aria-hidden /> Give each area its own color</button>
        <HelpMark what="Give each area its own color">{helpLines('Finds the eyes, arms, belly and other areas by the grooves around them. Each gets a filament that is easy to tell from the others.', 'Then choose a filament and click an area to change it.', 'It is one step to undo, and the shape stays as it is.')}</HelpMark>
      </div>}
      {g.asking && <div role="alert" data-testid="groove-ask">
        <p className="hint">{s.info?.coloured ? 'This model has colors already. Cover them with one new color for each area?' : 'You painted this model already. Paint over it with one new color for each area?'}</p>
        <div className="paint-end">
          <button type="button" className="btn" data-testid="groove-no" onClick={keepColours}>Keep my colors</button>
          <button type="button" className="btn" data-testid="groove-yes" onClick={() => void colourByGrooves({ yes: true })}>Cover them</button>
        </div>
      </div>}
      {made && !g.asking && <>
        <NumberField label="Areas" unit="" integer value={made.count} min={2} max={made.most} step={1} slider={[2, made.most]} disabled={g.making || waits} testId="groove-count" onCommit={(count) => void colourByGrooves({ count, evenMm: made.evenMm })} />
        <NumberField label="Smooth borders" value={made.evenMm} min={evenRangeMm[0]} max={evenRangeMm[1]} step={evenStepMm} slider={evenRangeMm} disabled={g.making || waits} testId="groove-even" onCommit={(evenMm) => void colourByGrooves({ count: made.count, evenMm })} />
      </>}
      {(g.making || g.problem) && <p className="hint" role="status" data-testid="groove-says">{g.making ? 'Looking for the areas…' : g.problem}</p>}
    </div>
  );
}
