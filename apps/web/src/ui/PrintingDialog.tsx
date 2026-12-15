/**
 * Printer & filaments (spec §14): choose and save printer setups (with Bambu Studio's own limits
 * and compatibility checks), manage the project's filaments (Bambu catalog colours or custom
 * third-party profiles) and its build plates. Simple mode asks only for the printer (SimplePrinting).
 */
import { useEffect, useMemo, useState } from 'react';
import { Printer, Trash2, X } from 'lucide-react';
import {
  checkFilament,
  checkSetup,
  compatibleFilaments,
  filamentById,
  makeSetup,
  materialName,
  PLATE_TYPES,
  plateTypesFor,
  presetFor,
  printerById,
  slotFor,
  type BambuCatalog,
  type CatalogIssue,
  type FilamentProduct,
  type PrinterModel,
} from '@charm-studio/catalog';
import { printingDefaults } from '@charm-studio/defaults';
import { commands, type CustomFilament, type FilamentSlot, type PrinterSetup } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import {
  addPlate,
  arrangeAll,
  checkProject,
  deleteCustomFilament,
  deleteSavedPrinter,
  loadCatalog,
  refreshLibrary,
  removePlate,
  runPrinting,
  saveCustomFilament,
  savePrinter,
  setPrinter,
  showPlate,
  usePrinting,
} from '../printing/printing';
import { NumberField } from './NumberField';
import { OptimiseTab } from './OptimiseTab';
import { useSimple } from '../state/uiMode';
import { dialogFocus } from './dialogFocus';
import { setupForModel } from './printerChoice';
import { Problem } from './Problem';
import { SimplePrinting } from './SimplePrinting';

export function Issues({ list, testId }: { list: readonly CatalogIssue[]; testId?: string }) {
  if (!list.length) return null;
  return (
    <div data-testid={testId}>
      {list.map((i, k) => (
        <Problem key={k} severity={i.severity} message={i.message} />
      ))}
    </div>
  );
}

const describeSetup = (s: PrinterSetup, model?: PrinterModel | null) =>
  `${s.modelName} · ${s.nozzles.map((n, i) => `${model?.extruders[i]?.name ? `${model.extruders[i]!.name} ` : ''}${n.diameterMm} mm`).join(' + ')}`;

/** Two setups the project owner prints with most (AGENTS.md "Priority printer configs"). */
function prioritySetups(cat: BambuCatalog): { label: string; setup: PrinterSetup }[] {
  const out: { label: string; setup: PrinterSetup }[] = [];
  const a1 = printerById(cat, 'N2S');
  if (a1) out.push({ label: 'A1 · 0.2 mm stainless', setup: makeSetup(a1, 0.2, 'stainless_steel') });
  const x2d = printerById(cat, 'N6');
  if (x2d) {
    const s = makeSetup(x2d, 0.2, 'hardened_steel');
    s.nozzles[1] = { ...s.nozzles[1]!, diameterMm: 0.4 };
    out.push({ label: 'X2D · 0.2 mm main + 0.4 mm auxiliary', setup: s });
  }
  return out;
}

// ---------------------------------------------------------------- Printer tab

function PrinterTab({ cat }: { cat: BambuCatalog }) {
  const project = useApp((s) => s.project);
  const saved = usePrinting((s) => s.savedPrinters);
  const current = project.printing.printer;
  const [draft, setDraft] = useState<PrinterSetup>(() => current ?? makeSetup(printerById(cat, printingDefaults.printer.modelId) ?? cat.printers[0]!, printingDefaults.printer.nozzleMm));
  const [name, setName] = useState('');
  const check = useMemo(() => checkSetup(cat, draft), [cat, draft]);
  const model = check.model;
  const blocking = check.issues.some((i) => i.severity === 'error');
  const same = JSON.stringify(current) === JSON.stringify(draft);

  const pickModel = (id: string) => {
    setDraft(setupForModel(printerById(cat, id)!, draft.nozzles[0]?.diameterMm));
  };
  const setNozzle = (i: number, patch: Partial<PrinterSetup['nozzles'][number]>) => setDraft({ ...draft, nozzles: draft.nozzles.map((n, k) => (k === i ? { ...n, ...patch } : n)) });
  const materials = model?.nozzleMaterials ?? Object.keys(cat.nozzleHrc);

  return (
    <div className="printing-grid">
      <div>
        <fieldset className="section">
          <legend>Printer</legend>
          <label className="field">
            <span className="field-label">Model</span>
            <select value={draft.modelId} onChange={(e) => pickModel(e.target.value)} data-testid="printer-model">
              {!model && <option value={draft.modelId}>{draft.modelName} (not in catalog)</option>}
              {cat.printers.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          {model &&
            draft.nozzles.map((n, i) => {
              const ex = model.extruders[i];
              return (
                <div key={i} className="nozzle-row" data-testid={`nozzle-${i}`}>
                  <div className="nozzle-title">{ex?.name ? `${ex.name} nozzle (${ex.drive})` : 'Nozzle'}</div>
                  <label className="field">
                    <span className="field-label">Diameter</span>
                    <select value={n.diameterMm} onChange={(e) => setNozzle(i, { diameterMm: Number(e.target.value) })} data-testid={`nozzle-${i}-size`}>
                      {[...new Set([...model.nozzleDiametersMm, n.diameterMm])].map((d) => (
                        <option key={d} value={d}>{d} mm</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Material</span>
                    <select value={n.material} onChange={(e) => setNozzle(i, { material: e.target.value })}>
                      {[...new Set([...materials, n.material])].map((m) => (
                        <option key={m} value={m}>{materialName(m)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Flow</span>
                    <select value={n.flow} onChange={(e) => setNozzle(i, { flow: e.target.value })}>
                      {[...new Set([...(ex?.variants ?? []), n.flow])].map((v) => (
                        <option key={v} value={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                </div>
              );
            })}
          {model && (
            <label className="field">
              <span className="field-label">Build plate</span>
              <select value={draft.bedType} onChange={(e) => setDraft({ ...draft, bedType: e.target.value })} data-testid="printer-plate-type">
                {[...new Set([...plateTypesFor(model), draft.bedType])].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
          )}
        </fieldset>
        <Issues list={check.issues} testId="printer-issues" />
        {check.alternatives.length > 0 && (
          <div className="alternatives" data-testid="printer-alternatives">
            {check.alternatives.map((a) => (
              <button key={a.label} type="button" className="btn" onClick={() => setDraft(a.setup)}>{a.label}</button>
            ))}
            <span className="hint">Or print the parts for each nozzle size as separate jobs with their own setup.</span>
          </div>
        )}
        <div className="button-row">
          <button type="button" className="btn btn-primary" disabled={blocking || same} onClick={() => void setPrinter(draft)} data-testid="printer-apply">
            {same ? 'In use for this project' : 'Use for this project'}
          </button>
        </div>
        <div className="list-row">
          <input className="text-input" placeholder="Name to save as" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-label="Printer name" />
          <button type="button" className="btn" disabled={blocking} onClick={() => void savePrinter(name || describeSetup(draft, model), draft).then(() => setName(''))} data-testid="printer-save">Save</button>
        </div>
      </div>
      <div>
        {model && check.preset && (
          <fieldset className="section" data-testid="printer-facts">
            <legend>From Bambu Studio</legend>
            <dl className="facts">
              <dt>Profile</dt><dd>{check.preset.name}</dd>
              <dt>Build volume</dt>
              <dd>
                {model.bed.area.length ? `${Math.max(...model.bed.area.map((p) => p[0])) - Math.min(...model.bed.area.map((p) => p[0]))} × ${Math.max(...model.bed.area.map((p) => p[1])) - Math.min(...model.bed.area.map((p) => p[1]))} × ${model.bed.heightMm} mm` : '—'}
              </dd>
              {model.extruders.length > 1 && (
                <>
                  <dt>Nozzle reach</dt>
                  <dd>{model.extruders.map((e) => `${e.name}: x ${Math.min(...e.printableArea.map((p) => p[0]))}–${Math.max(...e.printableArea.map((p) => p[0]))}, height ${e.printableHeightMm}`).join('; ')} mm</dd>
                </>
              )}
              <dt>Layer height</dt><dd>{check.preset.layerHeightMm.min}–{check.preset.layerHeightMm.max} mm</dd>
              <dt>Max speed</dt><dd>{check.preset.maxSpeedMmS.x} mm/s (X/Y)</dd>
              <dt>Max acceleration</dt><dd>{check.preset.maxAccelMmS2.extruding} mm/s² printing, {check.preset.maxAccelMmS2.travel} travel</dd>
              <dt>Nozzle sizes</dt><dd>{model.nozzleDiametersMm.join(', ')} mm</dd>
              <dt>Feeder</dt><dd>{model.amsType ?? 'external spool'}</dd>
              {model.nozzleTempMaxC !== null && (
                <>
                  <dt>Nozzle up to</dt><dd>{model.nozzleTempMaxC} °C</dd>
                </>
              )}
              <dt>Mixed nozzle sizes</dt>
              <dd>{model.extruders.length < 2 ? 'single nozzle' : model.mixedNozzleDiameters ? 'listed by Bambu Studio (not yet checked by slicing)' : 'not supported by Bambu Studio'}</dd>
            </dl>
            <p className="hint">Catalog: Bambu Studio profiles {cat.source.profilesVersion}.</p>
          </fieldset>
        )}
        <fieldset className="section">
          <legend>Saved printers</legend>
          {saved.length === 0 && <p className="hint">Nothing saved yet. Common setups:</p>}
          {saved.length === 0 &&
            prioritySetups(cat).map((q) => (
              <div key={q.label} className="list-row">
                <span>{q.label}</span>
                <button type="button" className="btn btn-small" onClick={() => setDraft(q.setup)}>Open</button>
              </div>
            ))}
          {saved.map((s) => (
            <div key={s.id} className="list-row" data-testid="saved-printer">
              <span title={describeSetup(s.setup)}>{s.name}</span>
              <span className="list-actions">
                <button type="button" className="btn btn-small" onClick={() => setDraft(s.setup)}>Open</button>
                <button type="button" className="icon-btn" aria-label={`Delete ${s.name}`} onClick={() => void deleteSavedPrinter(s.id)}><Trash2 size={14} /></button>
              </span>
            </div>
          ))}
        </fieldset>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Filaments tab

function ProductFacts({ p, cat }: { p: FilamentProduct; cat: BambuCatalog }) {
  const printer = useApp((s) => s.project.printing.printer);
  const machine = printer ? checkSetup(cat, printer).preset : null;
  const preset = machine ? presetFor(p, machine.name) : undefined;
  const plate = PLATE_TYPES.find((t) => t.name === printer?.bedType);
  const bed = plate ? p.bedTempC[plate.temp] : null;
  return (
    <dl className="facts" data-testid="filament-facts">
      <dt>Type</dt><dd>{p.type} · {p.finish}</dd>
      <dt>Nozzle</dt><dd>{p.nozzleTempC.min}–{p.nozzleTempC.max} °C{preset ? ` (profile ${preset.nozzleTempC} °C)` : ''}</dd>
      <dt>Bed</dt><dd>{plate ? (bed !== null ? `${bed} °C on the ${plate.name}` : `not recommended on the ${plate.name}`) : '—'}</dd>
      <dt>Max flow</dt><dd>{preset ? `${preset.maxVolumetricSpeedMm3S} mm³/s with ${machine!.name}` : 'no profile for this printer'}</dd>
      <dt>Cooling</dt><dd>fan {p.cooling.fanMinPct}–{p.cooling.fanMaxPct} %, off for the first {p.cooling.noFanFirstLayers} layers</dd>
      <dt>Density</dt><dd>{p.densityGcm3} g/cm³</dd>
      <dt>Drying</dt><dd>{p.drying.tempC !== null ? `${p.drying.tempC} °C for ${p.drying.hours} h (AMS drying)` : '—'}</dd>
      <dt>Nozzle hardness</dt><dd>{p.minNozzleHrc >= 40 ? `abrasive: needs ${p.minNozzleHrc}+ HRC (hardened steel)` : 'any'}</dd>
      <dt>AMS</dt><dd>{p.amsCompatible === false ? 'not from the AMS' : 'yes'}</dd>
    </dl>
  );
}

const emptyCustom = (): CustomFilament => ({ densityGcm3: 1.24, nozzleTempC: { min: 190, max: 230 }, bedTempC: 60, maxVolumetricSpeedMm3S: 12 });

function CustomFilamentForm({ onAdd }: { onAdd: (slot: Omit<FilamentSlot, 'id'>, save: boolean) => void }) {
  const [vendor, setVendor] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState('PLA');
  const [colourName, setColourName] = useState('');
  const [hex, setHex] = useState('#E0A030');
  const [c, setC] = useState<CustomFilament>(emptyCustom);
  const [save, setSave] = useState(true);
  return (
    <fieldset className="section" data-testid="custom-filament">
      <legend>Custom filament</legend>
      <label className="field"><span className="field-label">Brand</span><input className="text-input" value={vendor} maxLength={120} onChange={(e) => setVendor(e.target.value)} data-testid="custom-vendor" /></label>
      <label className="field"><span className="field-label">Name</span><input className="text-input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} data-testid="custom-name" /></label>
      <label className="field">
        <span className="field-label">Type</span>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {['PLA', 'PETG', 'PLA-CF', 'PETG-CF', 'TPU', 'ABS', 'ASA'].map((t) => <option key={t}>{t}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Colour</span><span className="swatches"><input type="color" value={hex} onChange={(e) => setHex(e.target.value.toUpperCase())} aria-label="Custom colour" /><input className="text-input" placeholder="Colour name" value={colourName} maxLength={120} onChange={(e) => setColourName(e.target.value)} /></span></label>
      <NumberField label="Density" unit="g/cm³" value={c.densityGcm3} min={0.5} max={5} step={0.01} onCommit={(v) => setC({ ...c, densityGcm3: v })} />
      <NumberField label="Nozzle lowest" unit="°C" value={c.nozzleTempC.min} min={150} max={450} step={5} onCommit={(v) => setC({ ...c, nozzleTempC: { ...c.nozzleTempC, min: v } })} testId="custom-tmin" />
      <NumberField label="Nozzle highest" unit="°C" value={c.nozzleTempC.max} min={150} max={450} step={5} onCommit={(v) => setC({ ...c, nozzleTempC: { ...c.nozzleTempC, max: v } })} />
      <NumberField label="Bed" unit="°C" value={c.bedTempC} min={0} max={150} step={5} onCommit={(v) => setC({ ...c, bedTempC: v })} />
      <NumberField label="Max flow" unit="mm³/s" value={c.maxVolumetricSpeedMm3S} min={0.1} max={100} step={0.5} onCommit={(v) => setC({ ...c, maxVolumetricSpeedMm3S: v })} />
      <label className="check check-row"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Save for other projects</label>
      <div className="button-row">
        <button
          type="button"
          className="btn"
          disabled={!name.trim()}
          data-testid="custom-add"
          onClick={() => onAdd({ vendor: vendor.trim() || 'Other', name: name.trim(), type, productId: null, colourName: colourName.trim() || hex, colourCode: null, hex, custom: c, extruder: 'auto' }, save)}
        >
          Add to project
        </button>
      </div>
    </fieldset>
  );
}

function FilamentsTab({ cat }: { cat: BambuCatalog }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const savedCustom = usePrinting((s) => s.savedFilaments);
  const printer = project.printing.printer;
  const [showAll, setShowAll] = useState(false);
  const compatible = useMemo(() => (printer ? compatibleFilaments(cat, printer) : cat.filaments), [cat, printer]);
  const list = showAll || !printer ? cat.filaments : compatible;
  const [productId, setProductId] = useState<string>(printingDefaults.filament.productId);
  const product = filamentById(cat, productId) ?? list[0];
  const model = printer ? printerById(cat, printer.modelId) : undefined;
  const check = useMemo(() => checkProject(project, results, cat), [project, results, cat]);
  const counts = new Map<string, number>();
  for (const id of project.rootIds) {
    const f = project.nodes[id]?.filamentId ?? project.printing.filaments[0]?.id;
    if (f) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const add = (slot: Omit<FilamentSlot, 'id'>) => runPrinting('Add filament', () => commands.addFilament(docStore, slot));

  return (
    <div className="printing-grid">
      <div>
        <fieldset className="section">
          <legend>Filaments in this project</legend>
          {project.printing.filaments.length === 0 && <p className="hint">No filaments yet. Parts keep their own display colours until you add one; the first filament is used for every part you do not assign.</p>}
          {project.printing.filaments.map((f, i) => (
            <div key={f.id} className="filament-slot" data-testid="filament-slot">
              <div className="list-row">
                <span className="swatch" style={{ background: f.hex }} />
                <span className="slot-name">{i + 1}. {f.name} · {f.colourName}{f.custom ? ' (custom)' : ''}</span>
                <span className="hint">{counts.get(f.id) ?? 0} part{counts.get(f.id) === 1 ? '' : 's'}</span>
                {model && model.extruders.length > 1 && (
                  <select
                    value={String(f.extruder)}
                    aria-label={`Nozzle for ${f.name}`}
                    onChange={(e) => runPrinting('Filament', () => commands.updateFilament(docStore, f.id, { extruder: e.target.value === 'auto' ? 'auto' : Number(e.target.value) }))}
                  >
                    <option value="auto">Any nozzle</option>
                    {model.extruders.map((x) => <option key={x.index} value={x.index}>{x.name}</option>)}
                  </select>
                )}
                <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => runPrinting('Remove filament', () => commands.removeFilament(docStore, f.id))}><Trash2 size={14} /></button>
              </div>
              <Issues list={(check.filaments.get(f.id) ?? []).filter((x) => x.code !== 'filament-custom')} />
            </div>
          ))}
        </fieldset>
        <CustomFilamentForm
          onAdd={(slot, save) => {
            if (add(slot) && save) {
              const { extruder: _e, ...rest } = slot;
              void saveCustomFilament(rest);
            }
          }}
        />
        {savedCustom.length > 0 && (
          <fieldset className="section">
            <legend>Saved custom filaments</legend>
            {savedCustom.map((s) => (
              <div key={s.id} className="list-row">
                <span className="swatch" style={{ background: s.slot.hex }} />
                <span className="slot-name">{s.slot.vendor} {s.slot.name} · {s.slot.colourName}</span>
                <button type="button" className="btn btn-small" onClick={() => add({ ...s.slot, extruder: 'auto' })}>Add</button>
                <button type="button" className="icon-btn" aria-label={`Delete ${s.slot.name}`} onClick={() => void deleteCustomFilament(s.id)}><Trash2 size={14} /></button>
              </div>
            ))}
          </fieldset>
        )}
      </div>
      <div>
        <fieldset className="section">
          <legend>Bambu Lab filaments</legend>
          <label className="field">
            <span className="field-label">Product</span>
            <select value={product?.id ?? ''} onChange={(e) => setProductId(e.target.value)} data-testid="filament-product">
              {list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          </label>
          {printer && (
            <label className="check check-row">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show filaments without a profile for {printer.modelName} {printer.nozzles[0]?.diameterMm} mm ({cat.filaments.length - compatible.length})
            </label>
          )}
          {product && (
            <>
              <ProductFacts p={product} cat={cat} />
              <p className="hint">{product.colours.length} colours. Click one to add it to the project.</p>
              <div className="swatches colour-grid" data-testid="filament-colours">
                {product.colours.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    className="swatch-btn"
                    title={`${c.name} (${c.code})`}
                    aria-label={`${product.name} ${c.name}`}
                    style={{ background: c.hex.length > 1 ? `linear-gradient(135deg, ${c.hex.join(', ')})` : c.hex[0] }}
                    onClick={() => add(slotFor(product, c))}
                  />
                ))}
                {product.colours.length === 0 && <button type="button" className="btn btn-small" onClick={() => add(slotFor(product, null))}>Add without a colour</button>}
              </div>
              {printer && <Issues list={checkFilament(cat, printer, { ...slotFor(product, null), id: 'preview' }).issues} />}
            </>
          )}
        </fieldset>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Plates tab

function PlatesTab({ cat }: { cat: BambuCatalog | null }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const check = useMemo(() => checkProject(project, results, cat), [project, results, cat]);
  const model = project.printing.printer && cat ? printerById(cat, project.printing.printer.modelId) : undefined;
  return (
    <div className="page-narrow">
      <p className="hint">
        Each plate is {check.geometry.widthMm} × {check.geometry.depthMm} mm{project.printing.printer ? ` (${project.printing.printer.modelName})` : ''}. A part is on the plate its middle is on.
      </p>
      {project.printing.plates.map((pl, k) => {
        const parts = [...check.plateOf].filter(([, i]) => i === k).length;
        return (
          <div key={pl.id} className="list-row" data-testid="plate-row">
            <input
              key={`${pl.id}:${pl.name}`}
              className="text-input"
              defaultValue={pl.name}
              maxLength={120}
              aria-label={`Name of plate ${k + 1}`}
              onBlur={(e) => e.target.value.trim() !== pl.name && runPrinting('Plate', () => commands.renamePlate(docStore, pl.id, e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <span className="hint">{parts} part{parts === 1 ? '' : 's'}{model && model.extruders.length > 1 && parts ? ` · ${check.extruders[k]!.map((i) => model.extruders[i]?.name).join(' + ')}` : ''}</span>
            <span className="list-actions">
              <button type="button" className="btn btn-small" onClick={() => showPlate(k)}>Show</button>
              <button type="button" className="icon-btn" aria-label={`Remove plate ${k + 1}`} disabled={project.printing.plates.length <= 1} onClick={() => void removePlate(k)}><Trash2 size={14} /></button>
            </span>
          </div>
        );
      })}
      <div className="button-row">
        <button type="button" className="btn" onClick={addPlate} data-testid="plate-add">Add plate</button>
        <button type="button" className="btn btn-primary" onClick={() => void arrangeAll()} data-testid="plate-arrange">Arrange for me</button>
      </div>
      <fieldset className="section">
        <legend>Placement</legend>
        {check.placement.length === 0 ? <p className="hint" data-testid="placement-ok">Every part is on a plate and within reach.</p> : <Issues list={check.placement.map((i) => ({ severity: 'error', code: i.code, message: i.message }))} testId="placement-issues" />}
      </fieldset>
    </div>
  );
}

// ---------------------------------------------------------------- dialog

export function PrintingDialog() {
  const simple = useSimple();
  const tab = usePrinting((s) => s.dialog);
  const cat = usePrinting((s) => s.catalog);
  const err = usePrinting((s) => s.catalogError);
  useEffect(() => {
    if (!tab) return;
    void loadCatalog();
    void refreshLibrary();
  }, [tab]);
  // Escape closes the dialog wherever focus is (buttons that become disabled drop focus).
  const open = !!tab;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') usePrinting.setState({ dialog: null });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!tab) return null;
  const close = () => usePrinting.setState({ dialog: null });
  if (simple) return <SimplePrinting close={close} />;
  const tabs = [
    ['printer', 'Printer'],
    ['filaments', 'Filaments'],
    ['plates', 'Plates'],
    ['optimise', 'Optimise'],
  ] as const;
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal modal-wide" role="dialog" aria-label="Printer and filaments" data-testid="printing-dialog" onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}>
        <div className="modal-head">
          <h2><Printer size={18} /> Printing</h2>
          <div className="segmented studio-tabs" role="tablist" aria-label="Printing settings">
            {tabs.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => usePrinting.setState({ dialog: k })} data-testid={`printing-tab-${k}`}>{label}</button>
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}><X size={18} /></button>
        </div>
        {err && <Problem severity="error" message={`The list of printers did not load. Reload the page to try again.\nDetails: ${err}`} />}
        {!cat && !err && tab !== 'plates' && <p className="hint">Loading the printers…</p>}
        {cat && tab === 'printer' && <PrinterTab cat={cat} />}
        {cat && tab === 'filaments' && <FilamentsTab cat={cat} />}
        {tab === 'plates' && <PlatesTab cat={cat} />}
        {cat && tab === 'optimise' && <OptimiseTab cat={cat} />}
      </div>
    </div>
  );
}
