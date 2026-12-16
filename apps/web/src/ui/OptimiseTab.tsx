/**
 * Print optimisation (spec §15): choose a strategy and see exactly which Bambu Studio settings
 * each part and height range will get. The plan is recomputed from the document, so it follows
 * every change of geometry, printer, nozzle and strategy.
 */
import { useMemo } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { commands, type OptimisationSettings } from '@charm-studio/document';
import { FEATURE_LABELS, STRATEGIES, type PlanObject, type PlanRange, type Settings } from '@charm-studio/printopt';
import { docStore, useApp } from '../state/app';
import { planFor, runPrinting } from '../printing/printing';
import { NumberField } from './NumberField';
import { Problem } from './Problem';

const fmtMm = (x: number) => `${Math.round(x * 1000) / 1000}`;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Short summary of the settings that differ in a range or object. */
function settingsText(s: Settings): string {
  const out: string[] = [];
  const ow = first(s.outer_wall_speed);
  if (ow) out.push(`outer wall ${ow} mm/s`);
  const lw = first(s.outer_wall_line_width);
  if (lw) out.push(`line ${lw} mm`);
  if (s.slice_closing_radius) out.push(`gap closing ${first(s.slice_closing_radius)} mm`);
  return out.join(', ');
}

function RangeRow({ r }: { r: PlanRange }) {
  return (
    <tr className={`plan-${r.cls}`}>
      <td>{fmtMm(r.minZ)}–{fmtMm(r.maxZ)} mm</td>
      <td>{FEATURE_LABELS[r.kind]}</td>
      <td>{r.cls === 'precision' ? 'Precision' : r.cls === 'dimensional' ? 'Fit' : 'Fast'}</td>
      <td>{r.layers} × {fmtMm(r.layerHeightMm)} mm</td>
      <td>{settingsText(r.settings)}</td>
    </tr>
  );
}

function ObjectPlan({ o }: { o: PlanObject }) {
  return (
    <div className="plan-object" data-testid="plan-object">
      <div className="plan-object-head">
        <strong>{o.name}</strong>
        <span className="hint">
          {fmtMm(o.heightMm)} mm tall · {o.ranges.length ? `${o.ranges.length} height ranges` : `${fmtMm(o.layerHeightMm)} mm layers`}
          {settingsText(o.settings) ? ` · ${settingsText(o.settings)}` : ''}
        </span>
      </div>
      {o.note && <p className="hint">{o.note}</p>}
      {o.ranges.length > 0 && (
        <table className="plan-table">
          <thead>
            <tr>
              <th>Height</th>
              <th>Feature</th>
              <th>Region</th>
              <th>Layers</th>
              <th>Changed settings</th>
            </tr>
          </thead>
          <tbody>
            {[...o.ranges].reverse().map((r) => (
              <RangeRow key={`${r.minZ}-${r.maxZ}`} r={r} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function OptimiseTab({ cat }: { cat: BambuCatalog }) {
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  const plan = useMemo(() => planFor(project, results, cat), [project, results, cat]);
  const o = project.printing.optimisation;
  const failed = useMemo(
    () => project.rootIds.filter((id) => { const n = project.nodes[id]; return n && n.visible && n.role === 'solid' && results.get(id)?.error; }).map((id) => project.nodes[id]!.name),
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
  return (
    <div className="printing-grid">
      <div>
        <h3 className="section-title">Strategy</h3>
        <div role="radiogroup" aria-label="Print strategy">
          {STRATEGIES.map((s) => (
            <label key={s.kind} className={`strategy ${o.strategy === s.kind ? 'on' : ''}`} data-testid={`strategy-${s.kind}`}>
              <input type="radio" name="strategy" checked={o.strategy === s.kind} onChange={() => choose(s.kind)} />
              <span>
                <strong>{s.name}</strong>
                {s.kind === 'intelligent' ? ' (default)' : ''}
                <span className="hint block">{s.description}</span>
              </span>
            </label>
          ))}
        </div>
        {o.strategy === 'custom' && o.custom && (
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
              {Object.keys(p.globalSettings).length ? `, with ${Object.entries(p.globalSettings).map(([k, v]) => `${k} ${first(v)}`).join(', ')}` : ''}.
            </p>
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
              <ObjectPlan key={ob.id} o={ob} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
