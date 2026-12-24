/** The layers of a plate (W-65): in the middle the lines up to a layer, with the slider below them, and on the right what they cost and mean. */
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { ShownPlate } from '../printing/shownLayers';
import { gramWords, thrownList, timeWords } from './layers';
import { Fact } from './parts';
import { GROUP_LOOK, useLayersView, type ColourBy, type LayersOf } from './useLayersView';

export function LayersStage({ old, ...of }: Omit<LayersOf, 'twoFingers'> & { /** Something changed since. */ old: boolean }) {
  const { plate, look } = of, { host, lost, layer, most, high, go } = useLayersView(of), id = useId(), [typed, setTyped] = useState<string | null>(null), top = `${high} above the plate`;
  useEffect(() => { if (look?.plate === plate) setTyped(null); }, [look, plate]);
  return (
    <div className={`layers-stage${old ? ' old' : ''}`} data-testid="layers-stage" data-old={old}>
      <div className="layers-view" ref={host} data-testid="layers-view" data-layer={layer}>
        {lost && <p className="print-note">This browser shows no 3D here. The figures beside it are right all the same.</p>}
      </div>
      <div className="layers-bar">
        <p className="layers-at">
          <label htmlFor={`${id}n`}>Layer</label>
          <input id={`${id}n`} inputMode="numeric" autoComplete="off" value={typed ?? String(layer)} data-testid="layer-number" style={{ width: `${String(most).length + 3}ch` }}
            onFocus={(e) => e.currentTarget.select()} onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (typed?.trim() && Number.isFinite(Number(typed))) go(Number(typed)); setTyped(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (typed?.trim() && Number.isFinite(Number(typed))) go(Number(typed)); setTyped(null); } else if (e.key === 'Escape') setTyped(null); }} />
          <span data-testid="layer-of">of {most}</span><span className="layers-high" data-testid="layer-height">{top}</span>
        </p>
        <input type="range" min={1} max={most} step={1} value={layer} aria-label="Layer, in the order they are printed" aria-valuetext={`Layer ${layer} of ${most}, ${top}`} data-testid="layer-slider" onChange={(e) => { setTyped(null); go(Number(e.target.value)); }} />
        <p className="layers-hint">Drag, or use the arrow keys.{plate.inTurn && ' The parts are printed one after another, so the height starts again with each.'}</p>
      </div>
    </div>
  );
}

/** `names`: of the filaments, by colour, as they were chosen on the page. */
export function LayersFacts({ plate, printer, by, onBy, names, own, note }: { plate: ShownPlate; printer: string | null; by: ColourBy; onBy: (by: ColourBy) => void; names: ReadonlyMap<string, string>; own: boolean; /** Right under the figures: what to look at. */ note?: ReactNode }) {
  const thrown = thrownList(plate.thrown), bin = thrown.reduce((s, l) => s + l.grams, 0);
  return (
    <>
      <section className="print-group" aria-label="What this plate takes">
        <dl className="layers-facts" data-testid="layers-facts">
          <div><dt>{printer ? `on the ${printer.replace(/^Bambu Lab /, '')}` : 'to print'}</dt><dd data-testid="layers-time">{timeWords(plate.seconds)}</dd></div>
          <div><dt>filament in all</dt><dd data-testid="layers-grams">{gramWords(plate.grams)}</dd></div>
          <div><dt>of it thrown away</dt><dd data-testid="layers-thrown">{gramWords(bin)}</dd></div>
          <div><dt>filament {plate.changes === 1 ? 'change' : 'changes'}</dt><dd data-testid="layers-changes">{plate.changes}</dd></div>
        </dl>
      </section>
      {note}
      <section className="print-group" aria-label="Where the filament goes">
        {thrown.length > 0 && <div data-testid="layers-bin"><h3>Thrown away</h3>{thrown.map((l) => <Fact key={l.what} label={l.what[0]!.toUpperCase() + l.what.slice(1)}>{gramWords(l.grams)}</Fact>)}</div>}
        <p className="print-hint">Time and filament are Bambu Studio’s own figures. How much of it is thrown away is worked out here.{own && ' Support made by Charm Studio counts as part of the model here.'}</p>
      </section>
      <section className="print-group" aria-labelledby="layers-legend">
        <h2 id="layers-legend">What you see</h2>
        <div className="segmented" role="radiogroup" aria-label="Colour by" data-testid="layers-by">
          {(['kind', 'filament'] as const).map((b) => <button key={b} type="button" role="radio" aria-checked={by === b} tabIndex={by === b ? 0 : -1} className={by === b ? 'on' : ''} data-testid={`layers-by-${b}`} onClick={() => onBy(b)}>{b === 'kind' ? 'Kind of line' : 'Filament'}</button>)}
        </div>
        <ul className="layers-legend" data-testid="layers-legend">
          {by === 'kind' ? plate.groups.map((g) => <li key={g}><i style={{ background: GROUP_LOOK[g].colour }} aria-hidden />{GROUP_LOOK[g].name}</li>)
            : plate.filaments.map((f) => <li key={f.at}><i style={{ background: f.colour }} aria-hidden /><span>{names.get(f.colour.toUpperCase()) ?? (f.type || 'Filament')}</span><strong>{gramWords(f.grams)}</strong></li>)}
        </ul>
        {plate.unknown.length > 0 && by === 'kind' && <p className="print-hint">“Other” is what this version of Bambu Studio calls: {plate.unknown.join(', ')}.</p>}
      </section>
    </>
  );
}
