/** The layers of a plate (W-65): in the middle the lines up to a layer, with the slider below them, and on the right what they cost and mean. */
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { ShownPlate } from '../printing/shownLayers';
import { gramWords, flushedPairs, thrownList, timeWords } from './layers';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Fact } from './parts';
import { GROUP_LOOK, useLayersView, type ColourBy, type LayersOf } from './useLayersView';

export function LayersStage({ old, children, ...of }: Omit<LayersOf, 'twoFingers'> & { /** Something changed since. */ old: boolean; /** On the picture: what its colours mean. */ children?: ReactNode }) {
  const { plate, look } = of, { host, lost, layer, most, high, go } = useLayersView(of), id = useId(), [typed, setTyped] = useState<string | null>(null), top = `${high} above the plate`;
  useEffect(() => { if (look?.plate === plate) setTyped(null); }, [look, plate]);
  return (
    <div className={`layers-stage${old ? ' old' : ''}`} data-testid="layers-stage" data-old={old}>
      <div className="layers-view" ref={host} data-testid="layers-view" data-layer={layer}>
        {lost && <p className="print-note">This browser shows no 3D here. The figures beside it are right all the same.</p>}
      </div>
      {children}
      <div className="layers-bar">
        <p className="layers-at">
          <label htmlFor={`${id}n`}>Layer</label>
          <input id={`${id}n`} inputMode="numeric" autoComplete="off" value={typed ?? String(layer)} data-testid="layer-number" style={{ width: `${String(most).length + 3}ch` }}
            onFocus={(e) => e.currentTarget.select()} onChange={(e) => setTyped(e.target.value)} onBlur={() => { if (typed?.trim() && Number.isFinite(Number(typed))) go(Number(typed)); setTyped(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { if (typed?.trim() && Number.isFinite(Number(typed))) go(Number(typed)); setTyped(null); } else if (e.key === 'Escape') setTyped(null); }} />
          <span data-testid="layer-of">of {most}</span><span className="layers-high" data-testid="layer-height">{top}</span>
        </p>
        <input type="range" min={1} max={most} step={1} value={layer} aria-label="Layer, in the order they are printed" aria-valuetext={`Layer ${layer} of ${most}, ${top}`} data-testid="layer-slider" onChange={(e) => { setTyped(null); go(Number(e.target.value)); }} />
        {plate.inTurn && <p className="layers-hint">The parts are printed one after another, so the height starts again with each.</p>}
      </div>
    </div>
  );
}

/** What plates take, in one line. `all`: of how many plates, when it is not one. */
/** `sides`: two printers at the same time, so their times are not one sum. */
export function LayersSum({ plates, printer, sides }: { plates: readonly ShownPlate[]; printer: string | null; sides?: readonly { name: string; plates: readonly ShownPlate[] }[] | undefined }) {
  const sum = (of: (p: ShownPlate) => number): number => plates.reduce((n, p) => n + of(p), 0), changes = sum((p) => p.changes), bin = sum((p) => thrownList(p.thrown).reduce((n, l) => n + l.grams, 0));
  return (
    <dl className="layers-facts" data-testid="layers-facts">
      {sides ? sides.map((s) => <div key={s.name}><dt>on the {s.name}</dt><dd data-testid="layers-time">{timeWords(s.plates.reduce((n, p) => n + p.seconds, 0))}</dd></div>) : <div><dt>{plates.length > 1 ? `for ${plates.length} plates` : printer ? `on the ${printer.replace(/^Bambu Lab /, '')}` : 'to print'}</dt><dd data-testid="layers-time">{timeWords(sum((p) => p.seconds))}</dd></div>}
      <div><dt>filament</dt><dd data-testid="layers-grams">{gramWords(sum((p) => p.grams))}</dd></div>
      <div><dt><span className="layers-long">colour </span>{changes === 1 ? 'change' : 'changes'}</dt><dd data-testid="layers-changes">{changes}</dd></div>
      <div><dt>thrown away</dt><dd data-testid="layers-thrown">{gramWords(bin)}</dd></div>
    </dl>
  );
}
/** What is thrown away of a plate, and where the figures come from. */
export function LayersBin({ plate, own, names }: { plate: ShownPlate; own: boolean; names: ReadonlyMap<string, string> }) {
  const thrown = thrownList(plate.thrown), pairs = flushedPairs(plate, names), [most] = pairs;
  return (
    <section className="print-group" aria-label="Where the filament goes">
      {thrown.length > 0 && <div data-testid="layers-bin"><h3>Thrown away <HelpMark name="Where do these figures come from?">{helpLines('Time and filament are Bambu Studio’s own figures. How much of it is thrown away is worked out here.', ...(own ? ['Support made by Charm Studio counts as part of the model here.'] : []))}</HelpMark></h3>{thrown.map((l) => <Fact key={l.what} label={l.what[0]!.toUpperCase() + l.what.slice(1)}>{gramWords(l.grams)}</Fact>)}
        {most && pairs.length > 1 && <div className="layers-most" data-testid="layers-pairs"><Fact label={`Most: ${most.what}`}>{gramWords(most.grams)}</Fact><HelpMark name="What is flushed for each pair of colours?">{helpLines(...pairs.slice(0, 8).map((p) => `${p.what}: ${gramWords(p.grams)}`), 'As much as the printer’s own profile asks for. Whether less is clean, only a print shows.')}</HelpMark></div>}</div>}
    </section>
  );
}
/** What the colours of the lines mean, and by what they are told apart. */
export function LayersLegend({ plate, by, onBy, names }: { plate: ShownPlate; by: ColourBy; onBy: (by: ColourBy) => void; names: ReadonlyMap<string, string> }) {
  return (
    <section className="layers-key" aria-label="What you see">
      <div className="segmented" role="radiogroup" aria-label="Colour by" data-testid="layers-by">
        {(['kind', 'filament'] as const).map((b) => <button key={b} type="button" role="radio" aria-checked={by === b} tabIndex={by === b ? 0 : -1} className={by === b ? 'on' : ''} data-testid={`layers-by-${b}`} onClick={() => onBy(b)}>{b === 'kind' ? 'Kind of line' : 'Filament'}</button>)}
      </div>
      <ul className="layers-legend" data-testid="layers-legend">
        {by === 'kind' ? plate.groups.map((g) => <li key={g}><i style={{ background: GROUP_LOOK[g].colour }} aria-hidden />{GROUP_LOOK[g].name}</li>)
          : plate.filaments.map((f) => <li key={f.at}><i style={{ background: f.colour }} aria-hidden /><span>{names.get(f.colour.toUpperCase()) ?? (f.type || 'Filament')}</span><strong>{gramWords(f.grams)}</strong></li>)}
      </ul>
      {plate.unknown.length > 0 && by === 'kind' && <p className="print-hint">“Other” is what this version of Bambu Studio calls: {plate.unknown.join(', ')}.</p>}
    </section>
  );
}

/** All of it below each other, where there is no room for it beside the picture. `names`: of the filaments, by colour, as they were chosen on the page. */
export const LayersFacts = ({ plate, printer, by, onBy, names, own, note }: { plate: ShownPlate; printer: string | null; by: ColourBy; onBy: (by: ColourBy) => void; names: ReadonlyMap<string, string>; own: boolean; /** Right under the figures: what to look at. */ note?: ReactNode }) => (
  <><section className="print-group" aria-label="What this plate takes"><LayersSum plates={[plate]} printer={printer} /></section>{note}<LayersBin plate={plate} own={own} names={names} /><LayersLegend plate={plate} by={by} onBy={onBy} names={names} /></>
);
