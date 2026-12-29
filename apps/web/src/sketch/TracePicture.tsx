/** The picture to trace (W-63): under the lines of the drawing, and its few settings on the right. */
import { useDrawings } from '../state/drawings';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { LEAST_STRENGTH, LEAST_WIDE, MOST_WIDE, pictureOf, type Trace } from './trace';

export function TraceImage({ trace: t }: { trace: Trace }) {
  const src = pictureOf(t.pic), high = t.wide * t.ratio;
  return src ? <image className="sk-trace" data-testid="sk-trace-image" href={src} x={t.x - t.wide / 2} y={-t.y - high / 2} width={t.wide} height={high} opacity={t.strength} preserveAspectRatio="none" /> : null;
}

export function TracePanel({ trace, moving, sizes, onLive, onChange, onMove, onOther }: {
  trace: Trace; /** It is being moved or resized. */ moving: boolean; /** Sizes count here; a cookie gets its size later. */ sizes: boolean;
  /** While the slider is pulled. */ onLive: (t: Trace) => void; onChange: (t: Trace | null) => void; onMove: () => void; onOther: () => void;
}) {
  const share = Math.round(trace.strength * 100), done = () => onChange(trace), noRoom = useDrawings((s) => !!s.noRoom[s.tab]);
  return (
    <section className="section" aria-labelledby="trace-title" data-testid="sk-trace-panel">
      <h3 id="trace-title" className="draw-heading">Picture to trace <HelpMark name="What does the picture do?">{helpLines('It lies under your drawing, so you can draw over it.', 'It does not become part of what you make, and it stays in this browser.')}</HelpMark></h3>
      <label className="trace-row"><span>Strength</span>
        <input type="range" min={LEAST_STRENGTH * 100} max={100} step={5} value={share} disabled={trace.hidden} data-testid="sk-trace-strength" aria-valuetext={`${share} %`}
          onChange={(e) => onLive({ ...trace, strength: Number(e.target.value) / 100 })} onPointerUp={done} onKeyUp={done} onBlur={done} />
        <output>{share} %</output>
      </label>
      {sizes && <NumberField label="Wide" value={Number(trace.wide.toFixed(4))} decimals={trace.wide % 1 ? 2 : undefined} min={LEAST_WIDE} max={MOST_WIDE} testId="sk-trace-wide" onCommit={(v) => onChange({ ...trace, wide: v })} />}
      <div className="trace-buttons">
        <button type="button" className={`btn ${moving ? 'on' : ''}`} aria-pressed={moving} data-testid="sk-trace-move" title="Drag the picture, or pull a corner" onClick={onMove}>Move</button>
        <button type="button" className="btn" data-testid="sk-trace-hide" onClick={() => onChange({ ...trace, hidden: !trace.hidden })}>{trace.hidden ? 'Show' : 'Hide'}</button>
        <button type="button" className="btn" data-testid="sk-trace-other" onClick={onOther}>Another</button>
        <button type="button" className="btn" data-testid="sk-trace-remove" title="Undo brings it back" onClick={() => onChange(null)}>Take away</button>
      </div>
      <p className="hint" data-testid="sk-trace-kept">Kept only until you finish this drawing.</p>
      {noRoom && <p className="hint" role="status" data-testid="sk-trace-no-room">No room in this browser to keep the picture over a reload. Your lines are kept.</p>}
    </section>
  );
}
