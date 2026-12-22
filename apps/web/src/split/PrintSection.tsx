/** How the parts are laid on the plate: which way up, for which printer, and whether they fit. */
import { useEffect } from 'react';
import { Layers, TriangleAlert, WandSparkles } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { partNamed, setLay, setStay, showOnPlate, splitByItself, stopSplitting, useModel, waysNow } from './model';
import { choosePrinter, fitsHow, plateOf, useSplitPrinter } from './plates';

const cm3 = (v: number): string => `${(v / 1000).toFixed(v < 10_000 ? 1 : 0)} cm³`;
/** Less than this is not worth a word. */
const HARDLY_MM3 = 50;
/** As the start of a sentence, or within one. */
const support = (v: number): string => (v < HARDLY_MM3 ? 'hardly any support' : `${cm3(v)} of support`);
/** Less than this inside a closed room is the rounding of a roof. */
const SHUT_IN_MM3 = 100;

export function PrinterField({ testId }: { testId: string }) {
  const catalog = usePrinting((p) => p.catalog), failed = usePrinting((p) => p.catalogError), printer = useSplitPrinter((p) => p.id);
  useEffect(() => { void loadCatalog(); }, []);
  return (
    <>
      <label className="field long-choice">
        <span>Printer</span>
        <select value={catalog && printer ? printer : ''} disabled={!catalog} data-testid={testId} onChange={(e) => choosePrinter(e.target.value || null)}>
          <option value="">{plateOf(null, null).name}</option>
          {catalog?.printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {failed && <p className="hint">The list of printers could not be loaded.</p>}
    </>
  );
}

export function AutoSection({ most, setMost }: { most: number; setMost: (n: number) => void }) {
  const s = useModel(), { busy, health, splitting } = s, { mostRange } = splitterDefaults.autoSplit;
  if (health && !health.ready) return null;
  const go = async (): Promise<void> => splitByItself(most, plateOf(await loadCatalog(), useSplitPrinter.getState().id));
  return (
    <Section kind="shape" icon={WandSparkles} title="Split it for me" id="model-auto">
      <p className="hint">Cuts the model straight through until everything fits your printer and needs little support. Seams keep away from the front and from painted details.</p>
      {splitting ? <button type="button" className="btn" disabled={splitting === 'stopping'} data-testid="auto-stop" onClick={stopSplitting}>{splitting === 'stopping' ? 'Stopping…' : 'Stop after this step'}</button> : (
        <>
          <PrinterField testId="auto-printer" />
          <NumberField label="Parts, at most" value={most} min={mostRange[0]} max={mostRange[1]} step={1} unit="" integer disabled={!!busy || s.choosing} testId="auto-most" onCommit={(v) => setMost(v)} />
          <button type="button" className="btn btn-primary btn-main" disabled={!!busy || !health} data-testid="auto-go" onClick={() => void go()}><WandSparkles aria-hidden /> Split it</button>
          {!health && <p className="hint" data-testid="auto-go-why">The model is still being checked. This takes a moment.</p>}
          <p className="hint">“Parts, at most” counts the parts one split makes, here and under “Split off an object”: the parts there are already do not count. Takes up to a minute or two for a large model. Every cut can be undone, and hidden parts are left alone. To take off single things, such as an apple or hair, click them under “Split off an object”.</p>
        </>
      )}
    </Section>
  );
}

export function PrintSection() {
  const L = useLengths(), s = useModel(), { lay, now, busy, health, onPlate, wayProblem } = s, catalog = usePrinting((p) => p.catalog), printer = useSplitPrinter((p) => p.id);
  if (health && !health.ready) return null;
  const plate = plateOf(catalog, printer), ways = waysNow(s), list = ways ? now.parts.flatMap((p) => {
    const w = ways.parts[p.key];
    if (!w) return [];
    const stays = lay.stay.includes(p.key), turns = w.best.down !== w.now.down && w.best.down.some((v, k) => Math.abs(v - w.now.down[k]!) > 1e-6), used = turns && !stays ? w.best : w.now, size = (stays ? w.stands : w.turned).size;
    return [{ key: p.key, name: now.parts.length > 1 ? partNamed(s, p) : 'The model', stays, turns, used, before: w.now, after: w.best, size, fits: fitsHow(size, plate) !== null }];
  }) : [];
  const before = list.reduce((n, p) => n + p.before.supportMm3, 0), after = list.reduce((n, p) => n + p.used.supportMm3, 0), big = list.filter((p) => !p.fits);
  return (
    <Section kind="shape" icon={Layers} title="On the plate" id="model-print">
      <label className="check"><input type="checkbox" checked={lay.on} disabled={!!busy || !health} data-testid="lay-on" onChange={(e) => setLay(e.target.checked)} /> Turn {now.parts.length > 1 ? 'each part' : 'the model'} the way that needs least support</label>
      {!lay.on ? <p className="hint">Looks at every way {now.parts.length > 1 ? 'a part' : 'the model'} can lie on the plate. Files are then saved already turned.</p> : (
        <>
          <PrinterField testId="lay-printer" />
          <p className="lay-verdict" role="status" data-testid="lay-verdict">{wayProblem ?? (!ways ? 'Looking for the best way up…' : before < HARDLY_MM3 ? 'Hardly any support is needed.' : after < before - 1 ? `Now ${support(after)} instead of ${cm3(before)}.` : `About ${cm3(before)} of support. No other way needs much less.`)}</p>
          {big.length > 0 && <p className="model-warning" role="alert" data-testid="lay-big"><TriangleAlert aria-hidden /> {big.map((p) => p.name).join(', ')} {big.length === 1 ? 'is' : 'are'} too big for this printer ({L.size([plate.widthMm, plate.depthMm, plate.heightMm], 0)}). Cut {big.length === 1 ? 'it' : 'them'} into more parts.</p>}
          {ways && (
            <>
              <button type="button" className={`btn${onPlate ? ' on' : ''}`} aria-pressed={onPlate} disabled={!!busy} data-testid="lay-show" onClick={() => showOnPlate(!onPlate)}><Layers aria-hidden /> {onPlate ? 'Back to the model' : 'Show on the plate'}</button>
              <ul className="lay-list">
                {list.map((p) => (
                  <li key={p.key} data-testid="lay-part">
                    <div>
                      <strong>{p.name}</strong>
                      <small>{!p.turns ? `Stays as it stands, ${support(p.before.supportMm3)}.` : p.stays ? `Stays as it stands, ${support(p.before.supportMm3)}. Turned it would be ${support(p.after.supportMm3)}.` : `Turned: ${support(p.after.supportMm3)} instead of ${cm3(p.before.supportMm3)}.`}</small>
                      <small>{L.size(p.size, 0)}{p.fits ? '' : ', too big'}</small>
                      {p.used.shutInMm3 > SHUT_IN_MM3 && <small className="warn">This way its hollow inside needs support that cannot be taken out.</small>}
                    </div>
                    {p.turns && <button type="button" className="btn" disabled={!!busy} aria-label={p.stays ? `Turn ${p.name}` : `Leave ${p.name} as it stands`} data-testid="lay-turn" onClick={() => setStay(p.key, !p.stays)}>{p.stays ? 'Turn it' : 'Leave it'}</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="hint">An estimate: it counts the space under surfaces that lean over more than {splitterDefaults.wayUp.overhangDeg}°. Your printing program makes the supports and may need more or less.</p>
        </>
      )}
    </Section>
  );
}
