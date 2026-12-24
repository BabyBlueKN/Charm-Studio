/** The layers of a plate (W-65): in the middle the lines up to a layer, with the slider below them, and on the right what they cost and mean. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { LayersView } from '@charm-studio/render';
import type { Place } from '../printing/lookFor';
import { LINE_GROUPS, type LineGroup, type ShownPlate } from '../printing/shownLayers';
import { useShownTheme } from '../ui/theme';
import { gramWords, thrownList, timeWords } from './layers';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Fact } from './parts';

export type ColourBy = 'kind' | 'filament';
/** The words of the lines and their colours, the same in the picture and beside it. */
export const GROUP_LOOK: Readonly<Record<LineGroup, { name: string; colour: string }>> = {
  outside: { name: 'Outside wall', colour: '#ee8a33' }, inside: { name: 'Inside wall', colour: '#f8cb59' }, air: { name: 'Over air: leans out or spans a gap', colour: '#3d62e0' }, skin: { name: 'Top and underside', colour: '#a06fd0' },
  filling: { name: 'Filling', colour: '#b5684f' }, support: { name: 'Support, to break off', colour: '#45b063' }, tower: { name: 'Tower for filament changes', colour: '#b0b096' }, piece: { name: 'Purge piece, to throw away', colour: '#7f8a99' },
  brim: { name: 'Brim, holds it on the plate', colour: '#2f9a9a' }, other: { name: 'Other', colour: '#d977a8' },
};
const KINDS = LINE_GROUPS.map((g) => GROUP_LOOK[g].colour);

export function LayersStage({ plate, name, widthMm, depthMm, by, old, look, children }: { plate: ShownPlate; name: string; widthMm: number; depthMm: number; by: ColourBy; /** Something changed since. */ old: boolean; /** A place of this plate to go to; the same one again is another object. */ look: { plate: ShownPlate; place: Place } | null; /** On the picture: what its colours mean. */ children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null), view = useRef<LayersView | null>(null), before = useRef<string | null>(null), theme = useShownTheme(), [lost, setLost] = useState(false), id = useId();
  const most = plate.layers.length, [at, setAt] = useState({ plate, layer: most }), layer = at.plate === plate ? at.layer : most, [typed, setTyped] = useState<string | null>(null);
  useLayoutEffect(() => {
    let v: LayersView;
    try {
      v = new LayersView(host.current!);
    } catch {
      setLost(true); // no graphics in this browser
      return;
    }
    view.current = v;
    // For tests and measurements.
    (window.__charmStudio ??= {}).layers = v;
    return () => {
      view.current = null;
      delete window.__charmStudio?.layers;
      v.dispose();
    };
  }, []);
  useEffect(() => view.current?.setTheme(theme), [theme]);
  useEffect(() => view.current?.setPlate(widthMm, depthMm), [widthMm, depthMm]);
  useEffect(() => {
    view.current?.setLines(plate, before.current !== name);
    before.current = name;
  }, [plate, name]);
  useEffect(() => {
    const colours: string[] = [];
    for (const f of plate.filaments) colours[f.at] = f.colour;
    view.current?.setColours({ by, kinds: KINDS, filaments: Array.from(colours, (c) => c ?? '#808080') });
  }, [plate, by]);
  useEffect(() => view.current?.setLayer(layer - 1), [plate, layer]);
  useEffect(() => {
    if (look?.plate !== plate) return view.current?.showPlace(null);
    setAt({ plate, layer: Math.min(plate.layers.length, look.place.layer + 1) });
    setTyped(null);
    view.current?.showPlace(look.place);
  }, [look, plate]);
  const go = (to: number): void => { view.current?.showPlace(null); setAt({ plate, layer: Math.max(1, Math.min(most, Math.round(to) || 1)) }); }, top = `${(plate.layers[layer - 1]?.z ?? 0).toFixed(2).replace(/0$/, '')} mm above the plate`;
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
export function LayersSum({ plates, printer }: { plates: readonly ShownPlate[]; printer: string | null }) {
  const sum = (of: (p: ShownPlate) => number): number => plates.reduce((n, p) => n + of(p), 0), changes = sum((p) => p.changes), bin = sum((p) => thrownList(p.thrown).reduce((n, l) => n + l.grams, 0));
  return (
    <dl className="layers-facts" data-testid="layers-facts">
      <div><dt>{plates.length > 1 ? `for ${plates.length} plates` : printer ? `on the ${printer.replace(/^Bambu Lab /, '')}` : 'to print'}</dt><dd data-testid="layers-time">{timeWords(sum((p) => p.seconds))}</dd></div>
      <div><dt>filament</dt><dd data-testid="layers-grams">{gramWords(sum((p) => p.grams))}</dd></div>
      <div><dt><span className="layers-long">colour </span>{changes === 1 ? 'change' : 'changes'}</dt><dd data-testid="layers-changes">{changes}</dd></div>
      <div><dt>thrown away</dt><dd data-testid="layers-thrown">{gramWords(bin)}</dd></div>
    </dl>
  );
}
/** What is thrown away of a plate, and where the figures come from. */
export function LayersBin({ plate, own }: { plate: ShownPlate; own: boolean }) {
  const thrown = thrownList(plate.thrown);
  return (
    <section className="print-group" aria-label="Where the filament goes">
      {thrown.length > 0 && <div data-testid="layers-bin"><h3>Thrown away <HelpMark name="Where do these figures come from?">{helpLines('Time and filament are Bambu Studio’s own figures. How much of it is thrown away is worked out here.', ...(own ? ['Support made by Charm Studio counts as part of the model here.'] : []))}</HelpMark></h3>{thrown.map((l) => <Fact key={l.what} label={l.what[0]!.toUpperCase() + l.what.slice(1)}>{gramWords(l.grams)}</Fact>)}</div>}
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
  <><section className="print-group" aria-label="What this plate takes"><LayersSum plates={[plate]} printer={printer} /></section>{note}<LayersBin plate={plate} own={own} /><LayersLegend plate={plate} by={by} onBy={onBy} names={names} /></>
);
