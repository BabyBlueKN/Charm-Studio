import { useEffect, useRef } from 'react';
import { aabb } from '@charm-studio/core';
import { commands, cutPieceOfSet, isEffectivelyLocked, isPiece, primitiveDefs, profileSize, teardropProblem, type NodeId, type SceneNode, type StampNode } from '@charm-studio/document';
import type { GizmoMode } from '@charm-studio/render';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { slotOf } from '../printing/printing';
import { MeshSize } from './MeshSize';
import { NumberField, NumberHint, sliderEnds } from './NumberField';
import { openPanelOnSelect } from './openPanel';
import { PartHead } from './PartHead';
import { PartTools } from './PartTools';
import { FitTest } from './FitTest';
import { CutterSection, HandleSection, Issues, StampSection, TextSection } from './CookieInspector';
import { SetCard } from './SetCard';
import { HistorySection, LoftSection, MeasureSection, SketchSection, SweepSection } from './FeatureInspector';
import { HelperNote } from './HelperNote';
import { ImportedSize } from './ImportedSize';
import { Section, unfold } from './Section';
import { ColourRow } from './ColourRow';
import { FilamentChoice, MeshColours } from './FilamentChoice';
import { SimpleInspector } from './SimpleInspector';
import { Cylinder } from 'lucide-react';
import { stampFor } from './stampActions';
import { useSimple } from '../state/uiMode';
import { livePieces, useWorkspace } from '../state/workspace';
import { openPage } from '../state/pages';
import { useFace } from '../state/face';
import { useModelText } from '../state/modelText';
import { ModelTextPanel, TextsOnPart } from './ModelTextPanel';
import { HolePanel, HolesOnPart } from '../mechanical/HolePanel';
import { useHoles } from '../mechanical/holes';
import { PosePanel } from '../pose/PosePanel';
import { usePose } from '../pose/pose';
import { MechFields } from '../mechanical/MechFields';
import { ArtworkSelection, PieceHead } from './ArtworkSelection';
import { ChangeDrawing } from '../sketch/ChangeDrawing';
import { DesignPieces } from './DesignPieces';
import { FacePanel } from './FacePanel';
import { JoinModel } from './JoinModel';
import { modelIn } from '../state/joinModel';
import { canBeHole, panelFor } from './panelFor';
import { PlacementSections } from './Placement';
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
  const pieces = useWorkspace((s) => s.pieceSel.ids.join());
  const face = useFace((s) => s.face);
  const writing = useModelText((s) => s.draft?.id);
  const boring = useHoles((s) => (s.draft ? s.nodeId : null));
  const posing = usePose((s) => !!s.step);
  const key = `${part} ${simple} ${pieces} ${!!face} ${writing} ${boring} ${posing}`;
  useEffect(() => { document.querySelector('.props')?.scrollTo(0, 0); }, [key]);
  if (posing) return <PosePanel />;
  if (writing) return <ModelTextPanel />;
  if (boring) return <HolePanel />;
  return <>{simple ? <SimpleInspector /> : <FullInspector />}<TextsOnPart /><HolesOnPart /><FitTest /></>;
}

/** All tools: every property of the selection. */
function FullInspector() {
  const L = useLengths();
  const selection = useApp((s) => s.selection);
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const face = useFace((s) => s.face);
  if (selection.length === 0) return null;
  const nodes = selection.map((id) => project.nodes[id]).filter((n): n is SceneNode => !!n);
  const kind = panelFor({ parts: nodes, pieces: livePieces(nodes[0]?.kind === 'stamp' ? nodes[0] : null, pieceSel).length, faceOf: face?.project === project ? face.id : null });
  if (selection.length > 1) {
    const boxes = current ? selection.map((id) => results.get(id)?.bounds).filter((b): b is NonNullable<typeof b> => !!b) : [];
    const size = boxes.length ? aabb.size(aabb.unionAll(boxes)) : null;
    return (
      <section className="panel inspector" aria-label="Properties">
        <h2 className="panel-title">{selection.length} objects selected</h2>
        {size && <p className="readout">Combined size: {L.size(size)}</p>}
        <div className="button-row">
          {!modelIn(project, selection) && <button type="button" className="btn" onClick={() => void A.groupSelection()}>Join</button>}
          {canBeHole(nodes) && <button type="button" className="btn" onClick={() => A.setRole('solid')}>Solid</button>}
          {canBeHole(nodes) && <button type="button" className="btn" onClick={() => A.setRole('hole')}>Hole</button>}
        </div>
        <JoinModel ids={selection} disabled={selection.some((id) => isEffectivelyLocked(project, id))} />
        <ColorRow ids={selection} disabled={selection.some((id) => isEffectivelyLocked(project, id))} />
        {selection.some((id) => project.nodes[id]?.parentId === null) && <FilamentRow ids={selection.filter((id) => project.nodes[id]?.parentId === null)} disabled={selection.some((id) => isEffectivelyLocked(project, id))} />}
        {selection.length === 2 && <MeasureSection count={2} />}
        <p className="hint">Use Line up on the left, or right-click the parts, to line them up.</p>
      </section>
    );
  }
  const id = selection[0]!;
  const n = project.nodes[id];
  if (!n) return null;
  if (kind === 'pieces' && n.kind === 'stamp') return <PiecesInspector key={id} n={n} />;
  if (kind === 'face') return <FacePanel key={id} n={n} face={face!} />;
  return <NodeInspector key={id} node={n} />;
}

/** Chosen pieces of a picture: only what is about them. The stamp's own settings are one step back. */
function PiecesInspector({ n }: { n: StampNode }) {
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  const locked = useApp((s) => isEffectivelyLocked(s.project, n.id));
  const sel = useWorkspace((s) => s.pieceSel);
  return (
    <section className="panel inspector simple" aria-label="Properties" data-testid="piece-panel">
      <PieceHead stamp={n} d={n.artwork.design!} ids={livePieces(n, sel)} />
      <Issues result={result} stamp={n} only="problems" />
      <ArtworkSelection />
      <DesignPieces n={n} locked={locked} />
      <NumberHint />
    </section>
  );
}

/** A round hole lying on its side has a flat crown that needs support; a teardrop top prints without (W-62c). */
function TeardropButton({ id, locked }: { id: NodeId; locked: boolean }) {
  const why = useApp((s) => teardropProblem(s.project, id));
  const what = 'Give the hole a pointed top, so it prints lying down without support. The diameter and length stay the same: the point only takes away a little more above the circle.';
  return (
    <>
      <button type="button" className="btn" disabled={locked || !!why} title={why ? `${what} ${why}` : what} data-testid="teardrop-hole" onClick={act(() => commands.teardropHole(docStore, id))}>
        Make it a teardrop hole
      </button>
      {why && <p className="hint" data-testid="teardrop-why">{why}</p>}
    </>
  );
}

/** Of size, place, turn, measure and colour one is open at a time: what is worked on, with the values of the others on their lines. */
const ONE = 'part';
/** Move, Rotate or Resize was pressed: its numbers open. */
const OF_TOOL: Readonly<Record<GizmoMode, string>> = { translate: 'Position', rotate: 'Rotation', scale: 'Dimensions' };

function NodeInspector({ node: n }: { node: SceneNode }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  // Stale results (from before the latest edit, or from a failed evaluation) are never shown as
  // exact measurements.
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  // A child of a locked group is locked too (enforced again in the commands).
  const locked = isEffectivelyLocked(project, n.id);
  // A cookie set's parts: everyday settings first, placement and appearance folded.
  const part = n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle', one = part ? undefined : ONE, group = one ? { one } : {}, drawn = stampFor(n, project.nodes);

  const mode = useApp((s) => s.gizmoMode), was = useRef(mode);
  useEffect(() => { if (was.current !== mode && one && (mode !== 'scale' || ['primitive', 'mesh', 'imported'].includes(n.kind))) unfold(OF_TOOL[mode]); was.current = mode; }, [mode, one, n.kind]);

  return (
    <section className="panel inspector" aria-label="Properties">
      <PartHead n={n} locked={locked} />

      {(n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle') && <SetCard n={n} result={result} locked={locked} />}

      {/* Solid or hole matters for modelling; a cookie set's parts are always solid parts. */}
      {n.kind !== 'mesh' && n.kind !== 'stamp' && n.kind !== 'cutter' && n.kind !== 'handle' && <div className="segmented" role="radiogroup" aria-label="Role">
        <button type="button" role="radio" aria-checked={n.role === 'solid'} className={n.role === 'solid' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setRole(docStore, [n.id], 'solid'))}>Solid</button>
        <button type="button" role="radio" aria-checked={n.role === 'hole'} className={n.role === 'hole' ? 'on' : ''} disabled={locked} onClick={act(() => commands.setRole(docStore, [n.id], 'hole'))}>Hole</button>
      </div>}

      <HelperNote node={n} />

      {drawn && !cutPieceOfSet(project, drawn.id) && <ChangeDrawing stamp={drawn} disabled={isEffectivelyLocked(project, drawn.id)} />}
      {n.kind !== 'stamp' && <Issues result={result} stamp={stampFor(n, project.nodes)} />}
      {n.kind === 'stamp' && <StampSection n={n} result={result} locked={locked} />}
      {n.kind === 'cutter' && <CutterSection n={n} result={result} locked={locked} />}
      {/* Region list: occasional tools, after the settings. */}
      {!locked && (n.kind === 'stamp' || n.kind === 'cutter') && <PartTools key={n.id} node={n} />}
      {n.kind === 'handle' && <HandleSection n={n} locked={locked} />}
      {n.kind === 'text' && <TextSection n={n} locked={locked} />}
      {n.kind === 'sketch' && <SketchSection n={n} locked={locked} />}
      {n.kind === 'loft' && <LoftSection n={n} locked={locked} />}
      {n.kind === 'sweep' && <SweepSection n={n} locked={locked} />}
      {n.kind === 'mechanical' && <Section kind="size" title="Size"><MechFields n={n} locked={locked} /></Section>}
      {n.kind !== 'mesh' && <HistorySection n={n} locked={locked} />}

      {n.kind === 'primitive' && (
        <Section {...group} kind="size" title="Dimensions">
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
          {n.primitive === 'cylinder' && n.role === 'hole' && <TeardropButton id={n.id} locked={locked} />}
        </Section>
      )}

      {n.kind === 'mesh' && <Section {...group} kind="size" title={`Dimensions, ${L.unit}`} id="Dimensions"><div className="axes"><MeshSize n={n} locked={locked} /></div></Section>}
      {n.kind === 'imported' && <Section {...group} kind="size" title="Size" id="Dimensions"><ImportedSize n={n} result={result} locked={locked} /></Section>}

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
          <button type="button" className="btn" disabled={locked} onClick={A.ungroupSelection}>{isPiece(n) ? 'Put it back together' : 'Split up'}</button>
        </Section>
      )}

      <PlacementSections n={n} result={result} locked={locked} fold={part} one={one} />

      {n.kind !== 'mesh' && n.parentId === null && <MeasureSection count={1} />}
      {n.kind === 'mesh' && n.paint ? <Section {...group} kind="colour" title="Colors in this file" id="file-colours" defaultOpen={false} hint={<span className="colour-now">{n.paint.colours.slice(0, 6).map((c, i) => <i key={i} style={{ background: c.hex }} aria-hidden />)}</span>}>
        <MeshColours key={n.id} node={n} disabled={locked} />
      </Section> : <>
        <ColorRow ids={[n.id]} disabled={locked} fold={part} one={one} />
        {n.parentId === null && <FilamentRow ids={[n.id]} disabled={locked} fold={part} one={one} />}
      </>}
      <NumberHint />
    </section>
  );
}

/** The color it is drawn in: that of its filament, as in the view. */
const Dot = ({ ids }: { ids: NodeId[] }) => <i style={{ background: useApp((s) => slotOf(s.project, ids[0]!)?.hex ?? s.project.nodes[ids[0]!]?.color) }} aria-hidden />;
function ColorRow({ ids, disabled, fold = false, one }: { one?: string | undefined; ids: NodeId[]; disabled?: boolean; fold?: boolean }) {
  return (
    <Section {...(one && { one })} kind="colour" title="Color" id={fold ? 'part-colour' : 'Colour'} defaultOpen={!fold && !one} hint={one && <span className="colour-now"><Dot ids={ids} /></span>}>
      <ColourRow ids={ids} disabled={disabled} />
    </Section>
  );
}

/** Filament a top-level part prints with (spec §14.2); its colour is shown in the viewport. */
function FilamentRow({ ids, disabled, fold = false, one }: { one?: string | undefined; ids: NodeId[]; disabled?: boolean; fold?: boolean }) {
  const project = useApp((s) => s.project);
  const slots = project.printing.filaments;
  const values = new Set(ids.map((id) => project.nodes[id]?.filamentId ?? ''));
  const value = values.size === 1 ? [...values][0]! : 'mixed';
  return (
    <Section {...(one && { one })} kind="colour" icon={Cylinder} title="Filament" id={fold ? 'part-filament' : 'Filament'} defaultOpen={false} hint={value === 'mixed' ? 'Several' : slots.find((f) => f.id === value)?.colourName ?? slots[0]?.colourName ?? 'Not chosen'}>
      <FilamentChoice ids={ids} disabled={disabled} />
      {slots.length === 0 ? (
        <p className="hint">
          <button type="button" className="link-btn" onClick={() => openPage('printing', 'filaments')}>Project print settings</button>
        </p>
      ) : (
        <label className="field">
          <span className="field-label">Project filament</span>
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

