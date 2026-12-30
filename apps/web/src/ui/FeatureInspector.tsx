/**
 * Inspector sections for Phase 8: sketch-based objects, the feature history (edit, suppress,
 * reorder, delete) and exact measurement.
 */
import { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, History, Trash2 } from 'lucide-react';
import {
  commands,
  EDGE_SELECTOR_HINTS,
  HOLE_LABELS,
  EDGE_SELECTOR_LABELS,
  edgeSelectorsFor,
  FEATURE_LABELS,
  hasFixedPrintPart,
  rootOf,
  type EdgeSelector,
  type Feature,
  type LoftNode,
  type SceneNode,
  type SketchNode,
  type SweepNode,
} from '@charm-studio/document';
import type { PropertiesResult } from '@charm-studio/kernel/browser';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { openSketchDialog } from '../sketch/SketchDialog';
import { useSimple } from '../state/uiMode';
import { openHole } from '../mechanical/holes';
import { NumberField } from './NumberField';
import { Section } from './Section';
import { fmt } from './expr';
import { useLengths } from '../state/units';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const act = (fn: () => void) => () => {
  const err = tryCommit(fn);
  if (err) toast(err, 'warning');
};

export function SketchSection({ n, locked }: { n: SketchNode; locked: boolean }) {
  const op = n.operation;
  const set = (patch: Record<string, number | boolean>) => tryCommit(() => commands.updateSketchNode(docStore, n.id, { operation: { ...op, ...patch } as SketchNode['operation'] }, 'Edit sketch operation'));
  return (
    <Section title="Sketch" kind="shape">
      <p className="readout">{n.sketch.entities.length} lines and curves · {n.sketch.constraints.length} rules</p>
      {op.kind === 'extrude' ? (
        <>
          <NumberField label="How high" value={op.depthMm} min={0.001} max={10000} disabled={locked} testId="sketch-depth" onCommit={(v) => set({ depthMm: v })} />
          <NumberField label="Slanted sides" value={op.draftDeg} unit="deg" min={-44.9} max={44.9} step={0.5} disabled={locked} testId="sketch-draft" onCommit={(v) => set({ draftDeg: v })} />
          <label className="check">
            <input type="checkbox" checked={op.symmetric} disabled={locked} onChange={(e) => set({ symmetric: e.target.checked })} />
            Half up, half down
          </label>
        </>
      ) : (
        <NumberField label="How far round" value={op.angleDeg} unit="deg" min={0.1} max={360} disabled={locked} testId="sketch-angle" onCommit={(v) => set({ angleDeg: v })} />
      )}
      <button type="button" className="btn" disabled={locked} data-testid="edit-sketch" onClick={() => openSketchDialog('sketch', n.id)}>Change the drawing…</button>
    </Section>
  );
}

export function LoftSection({ n, locked }: { n: LoftNode; locked: boolean }) {
  const L = useLengths();
  return (
    <Section title="Loft" kind="shape">
      <p className="readout">{n.sections.length} sections, Z {L.num(n.sections[0]!.zMm)} to {L.len(n.sections[n.sections.length - 1]!.zMm)}</p>
      <label className="check">
        <input type="checkbox" checked={n.ruled} disabled={locked} onChange={(e) => act(() => commands.updateLoft(docStore, n.id, { ruled: e.target.checked }))()} />
        Straight sides (ruled)
      </label>
      <button type="button" className="btn" disabled={locked} onClick={() => openSketchDialog('loft', n.id)}>Edit sections…</button>
    </Section>
  );
}

export function SweepSection({ n, locked }: { n: SweepNode; locked: boolean }) {
  return (
    <Section title="Sweep" kind="shape">
      <p className="readout">Profile: {n.profile.entities.length} curves · Path: {n.path.entities.length} segments</p>
      <button type="button" className="btn" disabled={locked} onClick={() => openSketchDialog('sweep', n.id)}>Edit profile and path…</button>
    </Section>
  );
}

function FeatureFields({ n, f, locked }: { n: SceneNode; f: Feature; locked: boolean }) {
  const set = (patch: Partial<Feature>) => tryCommit(() => commands.updateFeature(docStore, n.id, f.id, patch));
  const tid = (k: string) => `feat-${f.kind}-${k}`;
  // Cookie parts keep the standard's shape and print position: no overhang chamfer for them.
  const cookie = useApp((s) => !!s.project.nodes[n.id] && hasFixedPrintPart(s.project, rootOf(s.project, n.id)));
  switch (f.kind) {
    case 'fillet':
    case 'chamfer': {
      const choices = edgeSelectorsFor(f.kind).filter((c) => c !== 'overhang' || !cookie || f.edges === 'overhang');
      return (
        <>
          {f.kind === 'fillet' ? (
            <NumberField label="Radius" value={f.radiusMm} min={0.001} max={1000} step={0.25} disabled={locked} testId={tid('size')} onCommit={(v) => set({ radiusMm: v } as Partial<Feature>)} />
          ) : (
            <NumberField label="Distance" value={f.distanceMm} min={0.001} max={1000} step={0.25} disabled={locked} testId={tid('size')} onCommit={(v) => set({ distanceMm: v } as Partial<Feature>)} />
          )}
          <label className="field">
            <span className="field-label">Edges</span>
            <select value={f.edges} disabled={locked} data-testid={tid('edges')} title={EDGE_SELECTOR_HINTS[f.edges]} onChange={(e) => act(() => commands.updateFeature(docStore, n.id, f.id, { edges: e.target.value as EdgeSelector } as Partial<Feature>))()}>
              {choices.map((c) => <option key={c} value={c} title={EDGE_SELECTOR_HINTS[c]}>{EDGE_SELECTOR_LABELS[c]}</option>)}
            </select>
          </label>
          {f.edges === 'overhang' && <p className="hint" data-testid={tid('overhang-hint')}>{EDGE_SELECTOR_HINTS.overhang}</p>}
        </>
      );
    }
    case 'shell':
      return (
        <>
          <NumberField label="Wall" value={f.thicknessMm} min={0.001} max={1000} step={0.2} disabled={locked} testId={tid('wall')} onCommit={(v) => set({ thicknessMm: v } as Partial<Feature>)} />
          <label className="field">
            <span className="field-label">Open face</span>
            <select value={f.open} disabled={locked} data-testid={tid('open')} onChange={(e) => act(() => commands.updateFeature(docStore, n.id, f.id, { open: e.target.value } as Partial<Feature>))()}>
              <option value="top">Top (a cup)</option>
              <option value="bottom">Bottom</option>
              <option value="none">None (closed hollow)</option>
            </select>
          </label>
          {f.open === 'none' && <p className="hint">A closed hollow traps air and unsupported material inside; slicers may fill it.</p>}
        </>
      );
    case 'linearPattern':
      return (
        <>
          <NumberField label="Count" value={f.count} unit="count" min={2} max={200} integer step={1} disabled={locked} testId={tid('count')} onCommit={(v) => set({ count: v } as Partial<Feature>)} />
          <NumberField label="Spacing" value={f.spacingMm} disabled={locked} testId={tid('spacing')} onCommit={(v) => (v === 0 ? 'Spacing cannot be 0' : set({ spacingMm: v } as Partial<Feature>))} />
          <label className="field">
            <span className="field-label">Direction</span>
            <select value={f.axis} disabled={locked} onChange={(e) => act(() => commands.updateFeature(docStore, n.id, f.id, { axis: e.target.value } as Partial<Feature>))()}>
              <option value="x">X</option>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
          </label>
        </>
      );
    case 'hardware':
      return <button type="button" className="btn btn-small" disabled={locked} data-testid={tid('open')} onClick={() => openHole(n.id, f.id)}>Change this hole</button>;
    case 'circularPattern':
      return (
        <>
          <NumberField label="Count" value={f.count} unit="count" min={2} max={200} integer step={1} disabled={locked} testId={tid('count')} onCommit={(v) => set({ count: v } as Partial<Feature>)} />
          <NumberField label="Angle" value={f.angleDeg} unit="deg" min={0.1} max={360} disabled={locked} testId={tid('angle')} onCommit={(v) => set({ angleDeg: v } as Partial<Feature>)} />
          <div className="xyz">
            <NumberField label="Centre X" value={f.centreX} disabled={locked} onCommit={(v) => set({ centreX: v } as Partial<Feature>)} />
            <NumberField label="Centre Y" value={f.centreY} disabled={locked} onCommit={(v) => set({ centreY: v } as Partial<Feature>)} />
          </div>
          <p className="hint">Copies turn about the vertical axis through the centre, in the object’s own coordinates. 360° spreads them evenly.</p>
        </>
      );
  }
}

/** The same steps in plain words, for simple mode. */
const PLAIN_FEATURES: Record<Feature['kind'], string> = { fillet: 'Rounded edges', chamfer: 'Slanted edges', shell: 'Hollow inside', linearPattern: 'Copies in a row', circularPattern: 'Copies in a circle', hardware: 'Hole for a screw' };

/** The object's feature history, applied top to bottom. Shown in both modes once there is one. */
export function HistorySection({ n, locked }: { n: SceneNode; locked: boolean }) {
  const list = n.features ?? [];
  const simple = useSimple();
  if (!list.length) return null;
  const name = (f: Feature) => (f.kind === 'hardware' ? `${HOLE_LABELS[f.type]} ${f.size}` : simple ? PLAIN_FEATURES[f.kind] : FEATURE_LABELS[f.kind]);
  return (
    <Section title={simple ? 'Extra shaping' : 'Feature history'} id="feature-history-section" kind="shape" icon={History}>
      <ol className="feature-list" data-testid="feature-history">
        {list.map((f, i) => (
          <li key={f.id} className={`feature-item ${f.suppressed ? 'suppressed' : ''}`} data-testid={`feature-${i}`}>
            <div className="feature-head">
              <span className="grow">{i + 1}. {name(f)}{f.suppressed ? (simple ? ' (off)' : ' (suppressed)') : ''}</span>
              <button type="button" className="icon-btn tiny" title={f.suppressed ? 'Turn on' : simple ? 'Turn off' : 'Suppress (keep but do not apply)'} aria-label={f.suppressed ? `Turn on ${name(f)}` : `${simple ? 'Turn off' : 'Suppress'} ${name(f)}`} disabled={locked} data-testid={`feature-${i}-suppress`} onClick={act(() => commands.updateFeature(docStore, n.id, f.id, { suppressed: !f.suppressed }))}>
                {f.suppressed ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
              <button type="button" className="icon-btn tiny" aria-label="Move earlier" disabled={locked || i === 0} data-testid={`feature-${i}-up`} onClick={act(() => commands.moveFeature(docStore, n.id, f.id, -1))}><ArrowUp size={14} /></button>
              <button type="button" className="icon-btn tiny" aria-label="Move later" disabled={locked || i === list.length - 1} onClick={act(() => commands.moveFeature(docStore, n.id, f.id, 1))}><ArrowDown size={14} /></button>
              <button type="button" className="icon-btn tiny" aria-label={`Delete ${name(f)}`} disabled={locked} data-testid={`feature-${i}-delete`} onClick={act(() => commands.removeFeature(docStore, n.id, f.id))}><Trash2 size={14} /></button>
            </div>
            {!f.suppressed && <FeatureFields n={n} f={f} locked={locked} />}
          </li>
        ))}
      </ol>
      {!simple && <p className="hint">Features apply in order to this object’s own shape. Edges are chosen by rule, so they follow changes to earlier steps.</p>}
    </Section>
  );
}

/** Exact volume, area, centre of mass, and the distance between two objects. */
export function MeasureSection({ count }: { count: number }) {
  const L = useLengths();
  const [res, setRes] = useState<PropertiesResult | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    setRes(await A.measureSelection());
    setBusy(false);
  };
  return (
    <Section title="Exact measurement" kind="size" defaultOpen={false}>
      <button type="button" className="btn" disabled={busy || count < 1 || count > 2} onClick={() => void run()} data-testid="measure-objects">
        {count === 2 ? 'Measure both and the gap' : 'Volume, area and centre of mass'}
      </button>
      {res && (
        <div data-testid="measure-result">
          {res.objects.map((o, i) => (
            <p key={o.id} className="readout">
              {res.objects.length > 1 ? `${i + 1}: ` : ''}Volume {fmt(o.volume / 1000, 4)} cm³ · Area {fmt(o.area, 3)} mm² · Centre of mass {L.num(o.centreOfMass[0])}, {L.num(o.centreOfMass[1])}, {L.len(o.centreOfMass[2])}
            </p>
          ))}
          {res.distance && <p className="readout" data-testid="measure-gap">Minimum distance between them: <strong>{L.len(res.distance.mm)}</strong>{res.distance.mm === 0 ? ' (touching or overlapping)' : ''}</p>}
        </div>
      )}
    </Section>
  );
}
