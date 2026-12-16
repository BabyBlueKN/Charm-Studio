import { useEffect } from 'react';
import { aabb, type Vec3 } from '@charm-studio/core';
import { commands, isEffectivelyLocked, primitiveDefs, profileSize, type NodeId, type SceneNode } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { NumberField, NumberHint, sliderEnds } from './NumberField';
import { openPanelOnSelect } from './openPanel';
import { fmt } from './expr';
import { PartTools } from './PartTools';
import { CutterSection, HandleSection, Issues, StampSection, TextSection } from './CookieInspector';
import { SetCard } from './SetCard';
import { HistorySection, LoftSection, MeasureSection, SketchSection, SweepSection } from './FeatureInspector';
import { Section } from './Section';
import { ColourRow } from './ColourRow';
import { SimpleInspector } from './SimpleInspector';
import { Cylinder } from 'lucide-react';
import { stampFor } from './stampActions';
import { useSimple } from '../state/uiMode';
import { useWorkspace } from '../state/workspace';
import { openPage } from '../state/pages';
import { ArtworkSelection } from './ArtworkSelection';
import { useLengths } from '../state/units';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

/** Run a command from a button; show its error (e.g. a lock) instead of throwing. */
const act = (fn: () => void) => () => {
  const err = tryCommit(fn);
  if (err) toast(err, 'warning');
};

// For the life of the page: the panel may be closed, and so not on screen, when something is selected.
openPanelOnSelect();

/** Right sidebar: what is selected and what can be changed about it. */
export function Inspector() {
  const simple = useSimple();
  // Something else is selected: start reading at the top, not where the last part was left.
  const part = useApp((s) => s.selection.join());
  const pieces = useWorkspace((s) => s.pieceSel.ids.length > 0);
  const key = `${part} ${simple} ${simple && pieces}`;
  useEffect(() => { document.querySelector('.sidebar-right')?.scrollTo(0, 0); }, [key]);
  return simple ? <SimpleInspector /> : <FullInspector />;
}

/** All tools: every property of the selection. */
function FullInspector() {
  const L = useLengths();
  const selection = useApp((s) => s.selection);
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  if (selection.length === 0) return <ProjectPanel />;
  if (selection.length > 1) {
    const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
    const size = boxes.length ? aabb.size(aabb.unionAll(boxes)) : null;
    return (
      <section className="panel inspector" aria-label="Properties">
        <h2 className="panel-title">{selection.length} objects selected</h2>
        {size && <p className="readout">Combined size: {L.size(size)}</p>}
        <div className="button-row">
          <button type="button" className="btn" onClick={() => void A.groupSelection()}>Join</button>
          <button type="button" className="btn" onClick={() => A.setRole('solid')}>Solid</button>
          <button type="button" className="btn" onClick={() => A.setRole('hole')}>Hole</button>
        </div>
        <ColorRow ids={selection} disabled={selection.some((id) => isEffectivelyLocked(project, id))} />
        {selection.some((id) => project.nodes[id]?.parentId === null) && <FilamentRow ids={selection.filter((id) => project.nodes[id]?.parentId === null)} />}
        {selection.length === 2 && <MeasureSection count={2} />}
        <p className="hint">Use Line up at the top, or right-click the parts, to line them up.</p>
      </section>
    );
  }
  const id = selection[0]!;
  const n = project.nodes[id];
  if (!n) return null;
  return <NodeInspector key={id} node={n} />;
}

function NodeInspector({ node: n }: { node: SceneNode }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  const kernelStatus = useApp((s) => s.kernelStatus);
  // Stale results (from before the latest edit, or from a failed evaluation) are never shown as
  // exact measurements.
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  // A child of a locked group is locked too (enforced again in the commands).
  const locked = isEffectivelyLocked(project, n.id);
  const t = n.transform;
  const setPos = (axis: number) => (v: number) =>
    tryCommit(() => {
      const p: Vec3 = [...t.position];
      p[axis] = v;
      commands.setTransform(docStore, n.id, { position: p });
    });
  const setRot = (axis: number) => (v: number) =>
    tryCommit(() => {
      const r: Vec3 = [...t.rotation];
      r[axis] = v;
      commands.setTransform(docStore, n.id, { rotation: r });
    });
  const size = result?.bounds ? aabb.size(result.bounds) : null;
  // A cookie set's parts: everyday settings first, placement and appearance folded.
  const part = n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle';

  return (
    <section className="panel inspector" aria-label="Properties">
      <h2 className="panel-title">
        {n.kind === 'primitive'
          ? primitiveDefs[n.primitive].label
          : n.kind === 'profile'
            ? 'Imported outline'
            : n.kind === 'stamp'
              ? n.settings.mode === 'emboss' ? 'Embossing stamp' : 'Debossing stamp'
              : n.kind === 'cutter'
                ? 'Cookie cutter'
                : n.kind === 'handle'
                  ? 'Stamp handle'
                  : n.kind === 'text'
                    ? '3D text'
                  : n.kind === 'sketch'
                    ? n.operation.kind === 'revolve' ? 'Revolved sketch' : 'Extruded sketch'
                  : n.kind === 'loft'
                    ? 'Loft'
                  : n.kind === 'sweep'
                    ? 'Sweep'
                  : n.kind === 'lockPart'
                    ? 'Lock part'
                  : n.op === 'intersect' ? 'Intersection group' : 'Group'}
        {locked && <span className="tag">{n.locked ? 'locked' : 'locked by group'}</span>}
      </h2>
      <label className="field">
        <span className="field-label">Name</span>
        <input
          className="text-input"
          defaultValue={n.name}
          key={n.name}
          disabled={locked}
          onBlur={(e) => commands.rename(docStore, n.id, e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      </label>

      {(n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle') && <SetCard n={n} result={result} locked={locked} />}

      {/* Solid or hole matters for modelling; a cookie set's parts are always solid parts. */}
      {n.kind !== 'stamp' && n.kind !== 'cutter' && n.kind !== 'handle' && <div className="segmented" role="radiogroup" aria-label="Role">
        <button type="button" role="radio" aria-checked={n.role === 'solid'} className={n.role === 'solid' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setRole(docStore, [n.id], 'solid'))}>Solid</button>
        <button type="button" role="radio" aria-checked={n.role === 'hole'} className={n.role === 'hole' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setRole(docStore, [n.id], 'hole'))}>Hole</button>
      </div>}

      {n.kind === 'stamp' && <ArtworkSelection />}
      <Issues result={result} stamp={stampFor(n, project.nodes)} />
      {n.kind === 'stamp' && <StampSection n={n} result={result} locked={locked} />}
      {n.kind === 'cutter' && <CutterSection n={n} result={result} locked={locked} />}
      {/* Region list and the design assistant: occasional tools, after the settings. */}
      {!locked && (n.kind === 'stamp' || n.kind === 'cutter') && <PartTools key={n.id} node={n} />}
      {n.kind === 'handle' && <HandleSection n={n} locked={locked} />}
      {n.kind === 'text' && <TextSection n={n} locked={locked} />}
      {n.kind === 'sketch' && <SketchSection n={n} locked={locked} />}
      {n.kind === 'loft' && <LoftSection n={n} locked={locked} />}
      {n.kind === 'sweep' && <SweepSection n={n} locked={locked} />}
      <HistorySection n={n} locked={locked} />

      {n.kind === 'primitive' && (
        <Section kind="size" title="Dimensions">
          {primitiveDefs[n.primitive].params.map((d) => (
            <NumberField
              key={d.key}
              label={d.label}
              value={n.params[d.key]!}
              unit={d.unit}
              min={d.min}
              max={d.max}
              step={d.unit === 'count' ? 1 : 0.5}
              integer={d.integer}
              slider={sliderEnds(d.min, d.max, n.params[d.key]!)}
              disabled={locked}
              testId={`param-${d.key}`}
              onCommit={(v) => tryCommit(() => commands.setParams(docStore, n.id, { [d.key]: v }))}
            />
          ))}
        </Section>
      )}

      {n.kind === 'profile' && (
        <Section kind="size" title="Outline">
          {(() => {
            const fs = profileSize(n.regions, n.height);
            // Footprint fields scale both axes together so the artwork keeps its proportions.
            const setFoot = (axis: 0 | 1) => (v: number) =>
              tryCommit(() => {
                const f = v / fs[axis];
                commands.resize(docStore, n.id, [f, f, 1]);
              });
            return (
              <div className="xyz">
                <NumberField label="Width" value={fs[0]} unit="mm" min={0.1} disabled={locked} testId="profile-width" step={1} onCommit={setFoot(0)} />
                <NumberField label="Depth" value={fs[1]} unit="mm" min={0.1} disabled={locked} testId="profile-depth" step={1} onCommit={setFoot(1)} />
              </div>
            );
          })()}
          <NumberField
            label="Height"
            value={n.height}
            unit="mm"
            min={0.01}
            max={1000}
            step={0.5}
            slider={[0.5, 50]}
            disabled={locked}
            testId="profile-height"
            onCommit={(v) => tryCommit(() => commands.setProfileHeight(docStore, n.id, v))}
          />
          <p className="hint">
            {n.regions.length} region{n.regions.length === 1 ? '' : 's'}, {n.regions.reduce((k, g) => k + g.holes.length, 0)} hole(s)
            {n.source ? ` · from ${n.source.fileName}` : ''}. Width and depth keep the proportions; the resize gizmo can stretch one axis.
          </p>
        </Section>
      )}

      {n.kind === 'group' && (
        <Section kind="shape" title="Boolean">
          <div className="segmented">
            <button type="button" className={n.op === 'union' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setGroupOp(docStore, n.id, 'union'))}>Union</button>
            <button type="button" className={n.op === 'intersect' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setGroupOp(docStore, n.id, 'intersect'))}>Intersect</button>
          </div>
          <p className="hint">Solids are combined, then holes are subtracted. Children stay editable in the object list.</p>
          <button type="button" className="btn" disabled={locked} onClick={A.ungroupSelection}>Split up</button>
        </Section>
      )}

      <Section kind="position" title={`Position${n.parentId ? ' (in group)' : ''}`} id={part ? 'part-position' : 'Position'} defaultOpen={!part} hint={part ? `${L.num(t.position[0]!)}, ${L.num(t.position[1]!)}, ${L.len(t.position[2]!)}` : undefined}>
        <div className="xyz axes">
          {[0, 1, 2].map((a) => (
            <NumberField key={a} label={'XYZ'[a]!} value={t.position[a]!} disabled={locked} testId={`pos-${'xyz'[a]}`} step={1} onCommit={setPos(a)} />
          ))}
        </div>
      </Section>
      <Section kind="turn" title="Rotation" id={part ? 'part-rotation' : 'Rotation'} defaultOpen={!part}>
        <div className="xyz axes">
          {[0, 1, 2].map((a) => (
            <NumberField key={a} label={'XYZ'[a]!} value={t.rotation[a]!} unit="deg" disabled={locked} step={15} slider={[-180, 180]} testId={`rot-${'xyz'[a]}`} onCommit={setRot(a)} />
          ))}
        </div>
        <div className="mirror-flags">
          <span>Mirrored</span>
          {[0, 1, 2].map((a) => (
            <label key={a} className="check">
              <input
                type="checkbox"
                checked={t.mirror[a]}
                disabled={locked}
                onChange={(e) => {
                  const m: [boolean, boolean, boolean] = [...t.mirror];
                  m[a] = e.target.checked;
                  act(() => commands.setTransform(docStore, n.id, { mirror: m }))();
                }}
              />
              {'XYZ'[a]}
            </label>
          ))}
        </div>
      </Section>

      <Section kind="size" title="Measured (exact B-rep)" id={part ? 'part-measured' : 'Measured (exact B-rep)'} defaultOpen={!part}>
        {size ? (
          <>
            <p className="readout" data-testid="measured-size">{L.size(size)}</p>
            <p className="readout">Min Z {L.len(result!.bounds!.min[2])} · Volume {result?.volume != null ? fmt(result.volume / 1000, 3) : '—'} cm³</p>
          </>
        ) : (
          <p className="readout dim">{kernelStatus === 'error' ? 'Exact geometry unavailable (kernel error)' : 'Computing…'}</p>
        )}
      </Section>

      {n.parentId === null && <MeasureSection count={1} />}
      <ColorRow ids={[n.id]} disabled={locked} fold={part} />
      {n.parentId === null && <FilamentRow ids={[n.id]} disabled={locked} fold={part} />}
      <NumberHint />
    </section>
  );
}

function ColorRow({ ids, disabled, fold = false }: { ids: NodeId[]; disabled?: boolean; fold?: boolean }) {
  return (
    <Section kind="colour" title="Colour" id={fold ? 'part-colour' : 'Colour'} defaultOpen={!fold}>
      <ColourRow ids={ids} disabled={disabled} />
    </Section>
  );
}

/** Filament a top-level part prints with (spec §14.2); its colour is shown in the viewport. */
function FilamentRow({ ids, disabled, fold = false }: { ids: NodeId[]; disabled?: boolean; fold?: boolean }) {
  const project = useApp((s) => s.project);
  const slots = project.printing.filaments;
  const values = new Set(ids.map((id) => project.nodes[id]?.filamentId ?? ''));
  const value = values.size === 1 ? [...values][0]! : 'mixed';
  return (
    <Section kind="colour" icon={Cylinder} title="Filament" id={fold ? 'part-filament' : 'Filament'} defaultOpen={!fold}>
      {slots.length === 0 ? (
        <p className="hint">
          No filaments in this project yet.{' '}
          <button type="button" className="link-btn" onClick={() => openPage('printing', 'filaments')}>Add filaments…</button>
        </p>
      ) : (
        <label className="field">
          <span className="field-label">Prints with</span>
          <select value={value} disabled={disabled} data-testid="node-filament" onChange={(e) => act(() => commands.assignFilament(docStore, ids, e.target.value || null))()}>
            {value === 'mixed' && <option value="mixed" disabled>Several</option>}
            <option value="">First filament ({slots[0]!.name.replace('Bambu ', '')} {slots[0]!.colourName})</option>
            {slots.map((f, i) => (
              <option key={f.id} value={f.id}>{i + 1}. {f.name.replace('Bambu ', '')} · {f.colourName}</option>
            ))}
          </select>
        </label>
      )}
    </Section>
  );
}

function ProjectPanel() {
  const settings = useApp((s) => s.project.settings);
  const count = useApp((s) => s.project.rootIds.length);
  return (
    <section className="panel inspector" aria-label="Project">
      <h2 className="panel-title">Project</h2>
      <p className="hint">
        {count === 0
          ? 'Add a shape from the library, or drag one onto the build plate. Right-drag to orbit, middle-drag to pan, scroll to zoom.'
          : 'Select an object to edit its dimensions. Shift-click or drag a box to select several.'}
      </p>
      <Section kind="more" title="Snapping">
        <label className="check">
          <input type="checkbox" checked={settings.snapEnabled} onChange={(e) => commands.setSettings(docStore, { snapEnabled: e.target.checked })} />
          Snap to grid
        </label>
        <NumberField label="Grid step" value={settings.snapMm} min={0.001} max={100} onCommit={(v) => tryCommit(() => commands.setSettings(docStore, { snapMm: v }))} />
        <NumberField label="Rotation step" value={settings.rotationSnapDeg} unit="deg" min={0.1} max={180} onCommit={(v) => tryCommit(() => commands.setSettings(docStore, { rotationSnapDeg: v }))} />
      </Section>
      <Section kind="position" title="Workplane">
        <p className="readout">{settings.workplane ? 'Custom workplane active' : 'Build plate (Z = 0)'}</p>
        {settings.workplane && <button type="button" className="btn" onClick={A.resetWorkplane}>Reset to build plate</button>}
      </Section>
    </section>
  );
}
