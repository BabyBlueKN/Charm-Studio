/**
 * Print optimisation (spec §15): choose a strategy and see exactly which Bambu Studio settings
 * each part and height range will get. The plan is recomputed from the document, so it follows
 * every change of geometry, printer, nozzle and strategy.
 */
import { useMemo, type ReactNode } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { commands, hasFileCode, type NodeId, type OptimisationSettings, type Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { FEATURE_LABELS, fileInUse, printSetting, settingValueText, STRATEGIES, type PlanObject, type PlanRange, type PrintPlan, type Settings } from '@charm-studio/printopt';
import { docStore, useApp } from '../state/app';
import { faultyParts } from '../state/faults';
import { comesInto } from '../state/sharedModel';
import { planFor, runPrinting } from '../printing/printing';
import { NumberField } from './NumberField';
import { Problem } from './Problem';

const fmtMm = (x: number) => `${Math.round(x * 1000) / 1000}`;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Short summary of the settings that differ in a range or object. */
function settingsText(s: Settings, all = false): string {
  // From a file: every setting by its plain name.
  if (all) return Object.entries(s).map(([k, v]) => { const p = printSetting(k); return p ? `${p.label.toLowerCase()} ${p.kind === 'filament' ? (v === '0' ? 'as the part' : first(v)) : settingValueText(k, v)}` : ''; }).filter(Boolean).join(', ');
  const out: string[] = [];
  const ow = first(s.outer_wall_speed);
  if (ow) out.push(`outer wall ${ow} mm/s`);
  const lw = first(s.outer_wall_line_width);
  if (lw) out.push(`line ${lw} mm`);
  if (s.slice_closing_radius) out.push(`gap closing ${first(s.slice_closing_radius)} mm`);
  return out.join(', ');
}

function RangeRow({ r, file }: { r: PlanRange; file: boolean }) {
  return (
    <tr className={`plan-${r.cls}`}>
      <td>{fmtMm(r.minZ)}–{fmtMm(r.maxZ)} mm</td>
      {!file && <><td>{FEATURE_LABELS[r.kind]}</td><td>{r.cls === 'precision' ? 'Precision' : r.cls === 'dimensional' ? 'Fit' : 'Fast'}</td></>}
      <td>{r.layers} × {fmtMm(r.layerHeightMm)} mm</td>
      <td>{settingsText(r.settings, file)}</td>
    </tr>
  );
}

const NO_RESULTS: Map<NodeId, NodeResult> = new Map();
/** What a file brought for all parts. */
function PlanOfFile({ plan, open = false }: { plan: PrintPlan; open?: boolean }) {
  return (
    <>
      {plan.fromFile && (
        <details className="disclosure" data-testid="plan-file-settings" open={open || undefined}><summary>Settings for the whole print ({Object.keys(plan.globalSettings).length})</summary>
          <p className="hint">{settingsText(plan.globalSettings, true)}.</p></details>
      )}
      {plan.fromFile?.warnings.map((w) => <Problem key={w} severity="warning" message={w} />)}
    </>
  );
}

function ObjectPlan({ o, file }: { o: PlanObject; file: boolean }) {
  const own = settingsText({ ...o.settings, ...o.partSettings }, file);
  return (
    <div className="plan-object" data-testid="plan-object">
      <div className="plan-object-head">
        <strong>{o.name}</strong>
        <span className="hint">
          {fmtMm(o.heightMm)} mm tall · {o.ranges.length ? `${o.ranges.length} height range${o.ranges.length === 1 ? '' : 's'}` : `${fmtMm(o.layerHeightMm)} mm layers`}
          {own && ` · ${own}`}
        </span>
      </div>
      {o.note && <p className="hint">{o.note}</p>}
      {o.ranges.length > 0 && (
        <table className="plan-table">
          <thead>
            <tr>
              <th>Height</th>
              {!file && <><th>Feature</th><th>Region</th></>}
              <th>Layers</th>
              <th>Changed settings</th>
            </tr>
          </thead>
          <tbody>
            {[...o.ranges].reverse().map((r) => (
              <RangeRow key={`${r.minZ}-${r.maxZ}`} r={r} file={file} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** What the settings of the file would do for a 3D model on its own Print page. Only when they are chosen does that page change. */
export function FileOfModel({ cat, of, onUse, children }: { cat: BambuCatalog; of: Project; onUse: () => void; children?: ReactNode }) {
  // Only while the model still goes into the design that the settings belong to.
  const can = useMemo(() => comesInto(of), [of]), file = of.printing.fromFile!, plan = useMemo(() => planFor({ ...of, printing: { ...of.printing, fromFile: { ...of.printing.fromFile!, use: true } } }, NO_RESULTS, cat), [of, cat]);
  return (
    <div className="printing-grid">
      <div>
        <h3 className="section-title">Strategy</h3>
        <div role="radiogroup" aria-label="Print strategy">
          <label className="strategy on" data-testid="strategy-page">
            <input type="radio" name="strategy" checked readOnly />
            <span><strong>As chosen in Print</strong><span className="hint block">The printer, the quality and the plates of the page you came from.</span></span>
          </label>
          <label className="strategy" data-testid="strategy-file">
            <input type="radio" name="strategy" checked={false} disabled={!can} onChange={onUse} />
            <span><strong>As in {file.name}</strong><span className="hint block">The print settings that came with the file you opened, with its printer and its plates.</span>
              {!can && <span className="hint block" data-testid="file-cannot">Not for this model: it was changed after opening, so they do not fit its parts any more. To use them, open the file again.</span>}</span>
          </label>
        </div>
        {can && children}
      </div>
      <div>
        <h3 className="section-title">In {file.name}</h3>
        {plan && !plan.ok && <Problem severity="error" message={plan.error} testId="plan-error" />}
        {plan?.ok && <PlanOfFile plan={plan.plan} open />}
      </div>
    </div>
  );
}

export function OptimiseTab({ cat }: { cat: BambuCatalog }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  const plan = useMemo(() => planFor(project, results, cat), [project, results, cat]);
  const o = project.printing.optimisation;
  const file = project.printing.fromFile, inUse = !!fileInUse(project);
  const failed = useMemo(
    () => faultyParts(project, results).map((n) => n.name),
    [project, results],
  );
  const set = (next: OptimisationSettings): void => void runPrinting('Print strategy', () => commands.setOptimisation(docStore, next));
  const p = plan && plan.ok ? plan.plan : null;
  const limits = p?.machinePreset.layerHeightMm;
  const choose = (kind: OptimisationSettings['strategy']) => {
    if (kind === 'custom' && !o.custom) {
      set({ strategy: 'custom', custom: { structuralLayerMm: p?.structuralLayerMm ?? 0.1, precisionLayerMm: p?.precisionLayerMm ?? 0.06 } });
    } else set({ ...o, strategy: kind });
  };
  const takeFile = (use: boolean) => void runPrinting('Settings from the file', () => commands.setFileSettings(docStore, use));
  return (
    <div className="printing-grid">
      <div>
        <h3 className="section-title">Strategy</h3>
        <div role="radiogroup" aria-label="Print strategy">
          {file && (
            <label className={`strategy ${file.use ? 'on' : ''}`} data-testid="strategy-file">
              <input type="radio" name="strategy" checked={file.use} onChange={() => takeFile(true)} />
              <span>
                <strong>As in {file.name}</strong>
                <span className="hint block">The print settings that came with the file you opened. Choose another strategy to stop using them; you can come back.</span>
              </span>
            </label>
          )}
          {STRATEGIES.map((s) => (
            <label key={s.kind} className={`strategy ${!file?.use && o.strategy === s.kind ? 'on' : ''}`} data-testid={`strategy-${s.kind}`}>
              <input type="radio" name="strategy" checked={!file?.use && o.strategy === s.kind} onChange={() => choose(s.kind)} />
              <span>
                <strong>{s.name}</strong>
                {s.kind === 'intelligent' ? ' (default)' : ''}
                <span className="hint block">{s.description}</span>
              </span>
            </label>
          ))}
        </div>
        {file?.use && !inUse && <Problem severity="warning" message="The settings from the file are not used, because this design now holds cookie parts, which keep their own." />}
        {file && hasFileCode(file) && (
          <fieldset className="section" data-testid="file-code-kept">
            <legend>Code from the file</legend>
            <p className="hint">You turned on code from {file.name}. It goes into the file you save while its settings are used.</p>
            <button type="button" className="btn" onClick={() => void runPrinting('Code from the file', () => commands.dropFileCode(docStore))} data-testid="drop-file-code">Leave the code out</button>
          </fieldset>
        )}
        {!file?.use && o.strategy === 'custom' && o.custom && (
          <fieldset className="section">
            <legend>Custom layer heights</legend>
            <NumberField
              label="Structural layers"
              alwaysMm
              value={o.custom.structuralLayerMm}
              min={limits?.min}
              max={limits?.max}
              step={0.01}
              onCommit={(v) => set({ strategy: 'custom', custom: { ...o.custom!, structuralLayerMm: v } })}
              testId="custom-structural"
            />
            <NumberField
              label="Precision layers"
              alwaysMm
              value={o.custom.precisionLayerMm}
              min={limits?.min}
              max={limits?.max}
              step={0.01}
              onCommit={(v) => set({ strategy: 'custom', custom: { ...o.custom!, precisionLayerMm: v } })}
              testId="custom-precision"
            />
            {limits && <p className="hint">This printer and nozzle print {limits.min}–{limits.max} mm layers.</p>}
          </fieldset>
        )}
        {p?.nozzle && (
          <fieldset className="section" data-testid="nozzle-plan">
            <legend>Nozzles</legend>
            <table className="plan-table">
              <thead>
                <tr>
                  <th>Part</th>
                  <th>Wanted</th>
                  <th>Used</th>
                </tr>
              </thead>
              <tbody>
                {p.nozzle.desired.map((d) => (
                  <tr key={d.feature}>
                    <td>{d.feature}</td>
                    <td>{d.nozzleMm} mm</td>
                    <td>{project.printing.printer!.nozzles[0]!.diameterMm} mm</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Problem severity="warning" message={p.nozzle.message} />
            <ul className="hint">
              {p.nozzle.alternatives.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </fieldset>
        )}
      </div>
      <div>
        <h3 className="section-title">Plan</h3>
        {!project.printing.printer && <p className="hint">Choose a printer to see the plan.</p>}
        {plan && !plan.ok && (
          <Problem severity="error" message={plan.error} testId="plan-error" />
        )}
        {p && (
          <div data-testid="plan">
            <p className="hint">
              Bambu Studio profile <strong>{p.process.name}</strong>
              {inUse ? '' : Object.keys(p.globalSettings).length ? `, with ${Object.entries(p.globalSettings).map(([k, v]) => `${k} ${first(v)}`).join(', ')}` : ''}.
            </p>
            <PlanOfFile plan={p} />
            {p.notes.map((n) => (
              <p key={n} className="hint">
                {n}
              </p>
            ))}
            {!current && <p className="hint" data-testid="plan-waiting">Updating while your parts are being built…</p>}
            {current && failed.length > 0 && (
              <div className="issue issue-warning" data-testid="plan-skipped">
                Left out of the plan until their problem is fixed: {failed.join(', ')}.
              </div>
            )}
            {current && p.objects.length === 0 && <p className="hint">No printable parts yet.</p>}
            {p.objects.map((ob) => (
              <ObjectPlan key={ob.id} o={ob} file={!!p.fromFile} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
