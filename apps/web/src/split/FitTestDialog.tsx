/** "Test how tight it fits" (W-70b): print one small piece, tap what fits, and it is offered for new connectors. See `fitTest.ts`. */
import { useEffect, useState } from 'react';
import { Download, Ruler, Trash2, X } from 'lucide-react';
import { filamentById, printerById } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { fitList, fitOf, keepFit, useFits, type FitGaps, type FitKind, type FitOn } from '../printing/fitResults';
import { useOwned } from '../printing/ownedFilaments';
import { loadCatalog, usePrinting } from '../printing/printing';
import { toast } from '../state/app';
import { FIT_KIND_LIST, fitRange } from '../state/joinLists';
import { useLengths } from '../state/units';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { useOwnedData } from '../ui/MyFilaments';
import { NumberField } from '../ui/NumberField';
import { COMMON_PRINTERS } from '../ui/printerChoice';
import { SharedLine } from '../ui/SharedLine';
import { closeFitTest, FIT_NAMES, fitWords, saveFitPiece, sayFilament, testProducts, useFitNow, useFitTest } from './fitTest';
import { useModel } from './model';
import { choosePrinter } from './plates';
import './fitTest.css';

const GAPS = splitterDefaults.pegs.testGapsMm;
/** The holes as they look from below, each kind by its own shape. */
const HOLE: Record<FitKind, React.ReactNode> = { peg: <rect x="3" y="3" width="14" height="14" />, pin: <circle cx="10" cy="10" r="6.5" />, taper: <rect x="4.5" y="1.5" width="11" height="17" rx="3" /> };

export function FitTestDialog() {
  return useFitTest((s) => s.open) ? <FitTest /> : null;
}

function FitTest() {
  const L = useLengths(), now = useFitNow(), catalog = usePrinting((p) => p.catalog), failed = usePrinting((p) => p.catalogError), owned = useOwned((o) => o.list), all = useFits((s) => s.all), ready = useModel((s) => s.phase === 'open' && !!s.health), busy = useModel((s) => !!s.busy);
  const [picked, setPicked] = useState<Partial<FitOn>>({}), [saving, setSaving] = useState(false);
  useOwnedData();
  useEffect(() => { void loadCatalog(); }, []);
  const [lying, setLying] = useState(false);
  const kept = fitList(all), printerId = picked.printerId ?? now.printerId ?? kept[0]?.printerId ?? '', model = catalog && printerId ? printerById(catalog, printerId) : undefined;
  const nozzles = [...new Set(model?.presets.map((p) => p.nozzleMm) ?? [])].sort((a, b) => a - b), wanted = picked.nozzleMm ?? now.nozzleMm, nozzleMm = nozzles.includes(wanted) ? wanted : (nozzles.find((n) => n === splitterDefaults.project.nozzleMm) ?? nozzles[0] ?? wanted);
  const products = catalog ? testProducts(catalog, owned) : { mine: [], rest: [] }, productId = picked.productId ?? now.productIds?.[0] ?? products.mine[0]?.id ?? kept[0]?.productId ?? '';
  const on: FitOn | null = catalog && model && filamentById(catalog, productId) ? { printerId, nozzleMm, productId } : null, saved: FitGaps = on ? (fitOf(all, on)?.gaps ?? {}) : {};
  const { lying: side = {}, ...standing } = saved, gaps = lying ? side : standing;
  const keep = (o: FitOn, g: FitGaps): void => { if (!keepFit(o, g)) toast('This browser does not keep the test. It lasts until you close the page.', 'warning'); };
  const choose = (kind: FitKind, v: number | null): void => {
    if (!on) return;
    const { [kind]: _, ...rest } = gaps;
    const row = v === null ? rest : { ...rest, [kind]: v }, next = lying ? row : side;
    keep(on, { ...(lying ? standing : row), ...(Object.keys(next).length && { lying: next }) });
    // The test is for this printer: with none chosen yet it is the one of the design too, so that the test is offered there.
    if (!now.printerId) choosePrinter(on.printerId);
    if (!now.productIds) sayFilament(on.productId);
  };
  const save = async (): Promise<void> => {
    if (!on || !catalog) return;
    setSaving(true);
    try {
      await saveFitPiece(catalog, on, lying);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    } finally {
      setSaving(false);
    }
  };
  const printers = catalog ? [...COMMON_PRINTERS.flatMap((id) => catalog.printers.find((p) => p.id === id) ?? []), ...catalog.printers.filter((p) => !COMMON_PRINTERS.includes(p.id))] : [];
  return (
    <div className="modal-backdrop">
      <div ref={dialogFocus} tabIndex={-1} className="modal fit-test" role="dialog" aria-modal="true" aria-labelledby="fit-title" data-testid="fit-test" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' && !e.defaultPrevented) closeFitTest(); trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="fit-title"><Ruler aria-hidden /> Test how tight it fits</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={closeFitTest}><X /></button>
        </div>
        {failed && <p className="hint">The list of printers and filaments did not load. Reload the page to try again.</p>}
        <div className="fit-on">
          <label><span>Printer</span><select value={printerId} disabled={!catalog} data-testid="fit-printer" onChange={(e) => setPicked({ ...picked, printerId: e.target.value })}>{!model && <option value="">Choose…</option>}{printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span>Nozzle</span><select value={nozzleMm} disabled={!model} data-testid="fit-nozzle" onChange={(e) => setPicked({ ...picked, nozzleMm: Number(e.target.value) })}>{(nozzles.length ? nozzles : [nozzleMm]).map((n) => <option key={n} value={n}>{n} mm</option>)}</select></label>
          <label className="wide"><span>Filament</span><select value={productId} disabled={!catalog} data-testid="fit-filament" onChange={(e) => setPicked({ ...picked, productId: e.target.value })}>
            {!productId && <option value="">Choose…</option>}
            {products.mine.length > 0 && <optgroup label="My filaments">{products.mine.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>}
            <optgroup label={products.mine.length ? 'Others' : 'Filaments'}>{products.rest.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</optgroup>
          </select></label>
        </div>
        <section>
          <h3><b>1</b> Print the piece <small>{lying ? 'about 8 g, 32 min' : 'about 14 g, 50 min'}</small> <HelpMark name="How do I print it?">{helpLines('Use the same filament and the same settings as for your figure. The file has them already.', 'Print it as it lies, without support. Take off any rim at the edges of the holes, as you would on the figure.')}</HelpMark></h3>
          <label>Test piece <select data-testid="fit-lying" value={lying ? 'side' : 'standing'} onChange={(e) => setLying(e.target.value === 'side')}>
            <option value="standing">Standing</option><option value="side">Lying on its side</option>
          </select></label>
          {lying && <p className="hint">Read the gaps on top. Try the square peg and half-round pin flat side down. The separate strip shows hole diameters for {splitterDefaults.fitTest.lying.filamentMm} mm filament.</p>}
          <div className="fit-save">
            <button type="button" className="btn btn-primary" disabled={!on || !ready || busy || saving} data-testid="fit-save" onClick={() => void save()}><Download aria-hidden /> {saving ? 'Making it…' : 'Save for Bambu Studio'}</button>
            <span className="hint">Same filament and settings as your figure.</span>
          </div>
        </section>
        <section>
          <h3><b>2</b> Tap the hole that fits <HelpMark name="What does fits mean?">{helpLines('It goes in by hand and does not fall out when you turn it over.', 'If two holes do that, take the looser one: a joint that is too tight cannot be put together, and glue holds one that is a little loose.', lying ? 'Read the number above the hole.' : 'Hold each piece with its groove toward the numbers. They are on the underside, beside the holes.', 'Between two holes? Type a number between them.')}</HelpMark></h3>
          <p className="hint">Fits: goes in by hand, stays in when turned over.</p>
          {FIT_KIND_LIST.filter((k) => !lying || k !== 'taper').map((k) => {
            const label = lying && k === 'pin' ? 'Half-round pin' : FIT_NAMES[k];
            const range = fitRange(k), v = gaps[k], own = v !== undefined && !GAPS.some((g) => g === v), near = own ? GAPS.reduce((a, g) => (Math.abs(g - v) < Math.abs(a - v) ? g : a)) : null;
            return (
              <div key={k} className="fit-row" role="group" aria-label={`${label}: which hole fits`} data-testid={`fit-${k}`}>
                <span>{label}{own && <small>your number</small>}</span>
                <div className="fit-holes">
                  {GAPS.map((g) => (
                    <button key={g} type="button" className={v === g ? 'on' : near === g ? 'near' : ''} aria-pressed={v === g} aria-label={L.len(g, 2)} disabled={!on} data-testid={`fit-${k}-${g.toFixed(2)}`} onClick={() => choose(k, v === g ? null : g)}>
                      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">{lying && k === 'pin' ? <path d="M3 14a7 7 0 0 1 14 0Z" /> : HOLE[k]}</svg>{g.toFixed(2).slice(1)}
                    </button>
                  ))}
                </div>
                <NumberField label={`${label}, your own number`} value={v ?? null} min={range[0]} max={range[1]} step={splitterDefaults.fitTest.stepMm} disabled={!on} testId={`fit-${k}-mm`} onCommit={(n) => choose(k, n)} />
              </div>
            );
          })}
          <p className="hint" data-testid="fit-side">{lying ? 'Your test offers the square peg gap for sideways holes. The half-round result is only for a matching half-round peg.' : <>Joints that print on their side can come out tighter. <HelpMark name="What about joints on their side?">In this piece the pegs stand and the holes open to the plate. In a figure many lie on their side, where a roof can sag a little. If such a joint is too tight, give it the next larger gap.</HelpMark></>}</p>
        </section>
        {kept.length > 0 && (
          <section>
            <h3>Your tests <HelpMark name="What are they used for?">They are offered beside the usual gap for connectors of split figures, and only used when you choose them. Cookie cutters, stamps, handles and locks keep their own gaps.</HelpMark></h3>
            <ul className="fit-kept" data-testid="fit-kept">
              {kept.map((f) => {
                const name = fitWords(catalog, f);
                return (
                  <li key={`${f.printerId} ${f.nozzleMm} ${f.productId}`}>
                    <span>{name}<small>{FIT_KIND_LIST.flatMap((k) => {
                      const a = f.gaps[k], b = f.gaps.lying?.[k];
                      return [...(a === undefined ? [] : [`${FIT_NAMES[k]} ${L.len(a, 2)}`]), ...(b === undefined ? [] : [`${k === 'pin' ? 'Half-round pin' : FIT_NAMES[k]} lying ${L.len(b, 2)}`])];
                    }).join(' · ')}</small></span>
                    <button type="button" className="icon-btn" aria-label={`Remove the test of ${name}`} title="Remove" onClick={() => keep(f, {})}><Trash2 size={16} /></button>
                  </li>
                );
              })}
            </ul>
            <SharedLine kind="fits" />
          </section>
        )}
        <div className="modal-actions"><button type="button" className="btn" data-testid="fit-done" onClick={closeFitTest}>Done</button></div>
      </div>
    </div>
  );
}
