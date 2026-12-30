import { colourDescription, colourLine, FinishFilter, Swatch, withFinish } from './FilamentFinish';
/**
 * Choosing a filament (W-22): search, brand and material, recently used, colours with their names,
 * and one sentence that says whose print settings the saved file will use. The other vendors'
 * data loads when this opens.
 */
import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { checkFilament, checkSetup, filamentById, PLATE_TYPES, presetFor, slotFor, type BambuCatalog, type CatalogIssue, type FilamentColour, type FilamentPreset, type FilamentProduct, type MachinePreset } from '@charm-studio/catalog';
import { printingDefaults } from '@charm-studio/defaults';
import type { FilamentSlot, PrinterSetup } from '@charm-studio/document';
import { coloursFor, readRecent, searchFilaments, storeRecent, withRecent, type RecentFilament } from '../printing/filamentSearch';
import { ownedProducts, useOwned } from '../printing/ownedFilaments';
import { plainCatalogue } from '../inventory/known';
import { loadVendorCatalog, usePrinting } from '../printing/printing';
import { useApp } from '../state/app';
import { AddFilaments, MineSwitch, useMine } from './MyFilaments';
import { Tap } from './Tap';
import './filamentPicker.css';

const LIST_STEP = 40;
const COLOUR_STEP = 36;
const FIRST_MATERIALS = ['PLA', 'PETG', 'TPU', 'ABS', 'ASA'];

function Facts({ p, preset, machine, printer }: { p: FilamentProduct; preset: FilamentPreset | undefined; machine: MachinePreset | null; printer: PrinterSetup | null }) {
  const plate = PLATE_TYPES.find((t) => t.name === printer?.bedType);
  const bed = plate ? (preset ?? p).bedTempC[plate.temp] : null;
  return (
    <dl className="facts" data-testid="filament-facts">
      <dt>Material</dt><dd>{p.type}{p.finish ? ` · ${p.finish}` : ''}</dd>
      <dt>Nozzle</dt><dd>{preset ? `${preset.nozzleTempC} °C` : 'no settings for this printer'}{p.nozzleTempC.max > 0 ? ` (made for ${p.nozzleTempC.min}–${p.nozzleTempC.max} °C)` : ''}</dd>
      <dt>Bed</dt><dd>{plate && (preset || !p.vendorData) ? (bed !== null ? `${bed} °C on the ${plate.name}` : `not recommended on the ${plate.name}`) : '—'}</dd>
      <dt>Max flow</dt><dd>{preset && machine ? `${preset.maxVolumetricSpeedMm3S} mm³/s with ${machine.name}` : '—'}</dd>
      {p.cooling && <><dt>Cooling</dt><dd>fan {p.cooling.fanMinPct}–{p.cooling.fanMaxPct} %, off for the first {p.cooling.noFanFirstLayers} layers</dd></>}
      <dt>Density</dt><dd>{p.densityGcm3} g/cm³</dd>
      {p.drying.tempC !== null && <><dt>Drying</dt><dd>{p.drying.tempC} °C for {p.drying.hours} h (AMS drying)</dd></>}
      <dt>Nozzle type</dt><dd>{p.minNozzleHrc >= 40 ? `wears nozzles down: needs hardened steel (${p.minNozzleHrc} HRC or more)` : 'any'}</dd>
      <dt>AMS</dt><dd>{p.amsCompatible === false ? 'not from the AMS' : 'yes'}</dd>
      {p.vendorData && <><dt>Data from</dt><dd><a href={p.vendorData.source.url} target="_blank" rel="noreferrer">{p.vendorData.source.name}</a></dd></>}
    </dl>
  );
}

function Detail({ cat, p, printer, machine, search, onPick }: { cat: BambuCatalog; p: FilamentProduct; printer: PrinterSetup | null; machine: MachinePreset | null; search: string; onPick: (p: FilamentProduct, c: FilamentColour | null) => void }) {
  const [all, setAll] = useState(false);
  const preset = machine ? presetFor(p, machine.name) : undefined;
  const { colours, matching } = coloursFor(p, search);
  const shown = all ? colours : colours.slice(0, COLOUR_STEP);
  const issues: CatalogIssue[] = printer ? checkFilament(cat, printer, { ...slotFor(p, null), id: 'preview' }).issues : [];
  const source = preset?.settings;
  return (
    <div className="filament-detail" data-testid="filament-detail">
      <h3>{p.name}</h3>
      {!printer && <p className="filament-source" data-testid="filament-source">Choose a printer first to see which settings this filament will use.</p>}
      {preset && (
        <p className="filament-source" data-testid="filament-source">
          {source?.sentence ?? "Uses Bambu Lab's own settings for this filament."}
          {source?.url && <> <a href={source.url} target="_blank" rel="noreferrer">See the source</a></>}
        </p>
      )}
      {p.support && <p className="hint">Support material: it holds up overhangs while printing. Do not make your part from it.</p>}
      {issues.map((i, k) => <div key={k} className={`issue issue-${i.severity}`}>{i.message}</div>)}
      {p.vendorData?.notes.map((n) => <div key={n.text} className="issue issue-info">{n.text}{n.url && <> <a href={n.url} target="_blank" rel="noreferrer">Source</a></>}</div>)}
      <p className="filament-step"><Tap>{colours.length ? `Click your colour to add it${matching ? `. ${matching} match${matching === 1 ? 'es' : ''} your search` : ''}.` : 'No colours are listed for this filament.'}</Tap></p>
      <div className="filament-colours" data-testid="filament-colours">
        {shown.map((c) => (
          <button key={`${c.code} ${c.name}`} type="button" className="filament-colour" title={`${c.name} ${c.code} · ${colourDescription(p, c)}`} aria-description={colourDescription(p, c)} aria-label={`${p.name} ${c.name}${c.translucent ? ', see-through' : ''}`} onClick={() => onPick(p, c)}>
            <Swatch p={p} c={c} />
            <span className="filament-colour-name" data-finish={colourLine(p, c)}>{c.name}</span>
          </button>
        ))}
        {colours.length === 0 && <button type="button" className="btn" onClick={() => onPick(p, null)}>Add without a colour</button>}
      </div>
      {shown.length < colours.length && <button type="button" className="btn" onClick={() => setAll(true)} data-testid="filament-all-colours">Show all {colours.length} colours</button>}
      <details className="disclosure" data-testid="filament-details">
        <summary>Details</summary>
        <Facts p={p} preset={preset} machine={machine} printer={printer} />
        <p className="hint">The settings are the source's recommendation. Charm Studio has not test printed them.</p>
      </details>
    </div>
  );
}

/** `onAdd` puts the filament in the project and says whether that worked. */
export function FilamentPicker({ cat, onAdd, to = 'this project', own = false }: { cat: BambuCatalog; /** What it is added to, as words. */ to?: string; /** It fills the own list, so it always shows every brand. */ own?: boolean; onAdd: (slot: Omit<FilamentSlot, 'id'>) => boolean | Promise<boolean> }) {
  const printer = useApp((s) => s.project.printing.printer);
  const vendors = usePrinting((s) => s.vendors);
  const [finish, setFinish] = useState('');
  const [text, setText] = useState('');
  const [brand, setBrand] = useState('');
  const [material, setMaterial] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [limit, setLimit] = useState(LIST_STEP);
  const [picked, setPicked] = useState<string>(printingDefaults.filament.productId);
  const [recent, setRecent] = useState<RecentFilament[]>(readRecent);
  const [added, setAdded] = useState('');
  useEffect(() => void loadVendorCatalog(), []);

  const machine = useMemo(() => (printer ? checkSetup(cat, printer).preset : null), [cat, printer]);
  const mine = useMine() && !own;
  const owned = useOwned((s) => s.list);
  const source = useMemo(() => (mine ? ownedProducts(cat.filaments, owned) : plainCatalogue(cat)), [cat, mine, owned]);
  const brands = useMemo(() => [...new Set((mine ? cat.filaments : plainCatalogue(cat)).map((f) => f.vendor))], [cat, mine]);
  const materials = useMemo(() => {
    const types = [...new Set(cat.filaments.map((f) => f.type))].sort();
    return [...FIRST_MATERIALS.filter((t) => types.includes(t)), ...types.filter((t) => !FIRST_MATERIALS.includes(t))];
  }, [cat]);
  const found = useMemo(() => searchFilaments(withFinish(source, finish), { text, brand, material }), [source, finish, text, brand, material]);
  const usable = useMemo(() => (machine && !own ? found.filter((f) => presetFor(f, machine.name)) : found), [found, machine, own]);
  const list = showAll ? found : usable;
  const without = found.length - usable.length;
  const product = list.find((f) => f.id === picked) ?? list[0];
  // The chosen one stays in view of the keyboard even when it is further down than the list shows.
  const rows = product && !list.slice(0, limit).includes(product) ? [product, ...list.slice(0, limit)] : list.slice(0, limit);
  const recents = recent.flatMap((r) => {
    const p = filamentById(cat, r.productId);
    const c = p?.colours.find((x) => x.name === r.colour);
    return p && c ? [{ p, c }] : [];
  });

  const change = (fn: () => void) => {
    fn();
    setLimit(LIST_STEP);
    setAdded('');
  };
  const pick = async (p: FilamentProduct, c: FilamentColour | null) => {
    const done = onAdd(slotFor(p, c));
    if (!(typeof done === 'boolean' ? done : await done)) return;
    setAdded(`Added ${p.name}${c ? ` ${c.name}` : ''} to ${to}.`);
    if (!c) return;
    const next = withRecent(recent, { productId: p.id, colour: c.name });
    setRecent(next);
    storeRecent(next);
  };

  return (
    <fieldset className="section filament-picker" data-testid="filament-picker">
      <legend>Add a filament</legend>
      {!own && <MineSwitch onChange={() => change(() => { setBrand(''); setMaterial(''); setFinish(''); })} />}
      {mine && <AddFilaments />}
      <label className="filament-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" className="text-input" placeholder="Brand, name or colour" aria-label="Search filaments by brand, name or colour" value={text} onChange={(e) => change(() => setText(e.target.value))} data-testid="filament-search" />
      </label>
      <div className="filament-filters">
        <select value={brand} aria-label="Brand" onChange={(e) => change(() => setBrand(e.target.value))} data-testid="filament-brand">
          <option value="">All brands</option>
          {brands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select value={material} aria-label="Material" onChange={(e) => change(() => setMaterial(e.target.value))} data-testid="filament-material">
          <option value="">All materials</option>
          {materials.map((m) => <option key={m}>{m}</option>)}
        </select>
        <FinishFilter products={source} value={finish} change={(v) => change(() => setFinish(v))} />
      </div>
      {recents.length > 0 && !mine && !finish && !text && (
        <div className="filament-recent" data-testid="filament-recent">
          <span className="hint">Used recently</span>
          {recents.map(({ p, c }) => (
            <button key={`${p.id} ${c.name}`} type="button" className="filament-colour" title={`${p.name} ${c.name}`} aria-label={`Add ${p.name} ${c.name} again`} onClick={() => void pick(p, c)}>
              <Swatch p={p} c={c} />
              <span className="filament-colour-name">{p.name} · {c.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="filament-two">
      <div>
      <div className="filament-list" role="radiogroup" aria-label="Filaments" data-testid="filament-list">
        {rows.map((f) => (
          <label key={f.id} className={`filament-row${f === product ? ' on' : ''}`} data-testid="filament-row">
            <input type="radio" name="filament-product" className="sr-only" checked={f === product} onChange={() => { setPicked(f.id); setAdded(''); }} />
            <span className="filament-row-name" title={f.name}>{f.name}</span>
            <span className="filament-dots" aria-hidden="true">{coloursFor(f, text).colours.slice(0, 5).map((c) => <Swatch key={`${c.code} ${c.name}`} p={f} c={c} />)}</span>
            <span className="filament-row-note">{f.type} · {f.colours.length === 1 ? '1 colour' : `${f.colours.length} colours`}</span>
          </label>
        ))}
        {list.length > limit && <button type="button" className="btn" onClick={() => setLimit(limit + LIST_STEP)} data-testid="filament-more">Show more ({list.length - limit} left)</button>}
        {list.length === 0 && <p className="hint">{vendors === 'loading' ? 'Looking…' : mine && !owned.length ? 'Your list is empty.' : 'No filament matches. Try fewer words, or add your own under "Custom filament".'}</p>}
      </div>
      <p className="hint" role="status" data-testid="filament-status">
        {vendors === 'loading' ? 'Loading the other brands…' : vendors === 'failed' ? 'The other brands did not load. Reload the page to try again. Bambu Lab filaments still work.' : `${list.length} filament${list.length === 1 ? '' : 's'}`}
      </p>
      {machine && without > 0 && (
        <label className="check check-row">
          <input type="checkbox" checked={showAll} onChange={(e) => change(() => setShowAll(e.target.checked))} data-testid="filament-show-all" /> Also show {without} without settings for {machine.name}
        </label>
      )}
      </div>
      {product && <Detail key={product.id} cat={cat} p={product} printer={printer} machine={machine} search={text} onPick={pick} />}
      </div>
      <p className="filament-added" role="status" data-testid="filament-added">{added}</p>
      <p className="hint filament-credit">
        Filament data from <a href="https://github.com/SimplyPrint/open-filament-database" target="_blank" rel="noreferrer">Open Filament Database</a>, Bambu Studio, OrcaSlicer and Polymaker.
      </p>
    </fieldset>
  );
}
