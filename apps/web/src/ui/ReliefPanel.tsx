/**
 * Relief artwork editor (experimental, hidden behind `?relief`). Converts a picture offline into a
 * versioned relief draft, selects artwork by entity, outline, colour, treatment, size, label or
 * glyph, and edits treatments, exclusion and locks. Every edit goes through the shared revisioned
 * relief command; geometry feedback comes from the kernel's relief preview. The draft is not part
 * of the scene and is never exported, so nothing here changes a manufactured part.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { bounds } from '@charm-studio/contours';
import { toleranceDefaults, contourDefaults, reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { applyRelief, type ReliefArtwork, type ReliefPreview } from '@charm-studio/document';
import type { PrepareResult } from '../editor/artworkTree';
import { PerspectivePicker, type Quad } from './PerspectivePicker';
import { AiLabels } from './AiLabels';
import { ComposePanel } from './ComposePanel';
import { InspectRepair } from './InspectRepair';
import { deleteEntities, transformEntities } from '../editor/compose';
import { SELECTED, useReliefView } from '../editor/reliefView';
import { fondantGuideHtml, fondantSummary, paintFeatures, type MapMode } from '../editor/reliefMaps';
import { docStore, kernel, toast, useApp } from '../state/app';
import {
  assignTreatment, buildReliefTree, fillHoles, mergeEntities, commitRelief, emptySelection, extendTo, flatten, prune, selectGlyph, selectionCommands, selectOnly,
  convertTextToOutlines, selectSameColour, selectSameLabel, selectTooThin, assignTransferFill, reliefClearanceMm, selectSameTreatment, selectSimilarSize, setExcluded, setLocked, toggle, type ArtworkSelection, type ArtworkTreeNode,
} from '../editor/artworkTree';
import { ImagingClient, type SegmentSummary } from '../imaging/client';
import { defaultConversionOptions, type LayerPlan, type LayerRole } from '../imaging/layers';
import { defaultSegmentOptions } from '../imaging/segment';

/** Shared minimum crown width (R23.5 debossing); used by the Too thin warning. */
const minCrownMm = stampDefaults.debossing.minTopWidthMm;

/** Longest side of the included artwork (mm), for enlargement suggestions. */
function draftLongest(a: ReliefArtwork): number {
  const pts = a.entities.filter((e) => !e.excluded).flatMap((e) => e.outer.segments.map((s) => s.start));
  if (!pts.length) return 0;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
}

export const reliefEditorEnabled = () => typeof location !== 'undefined' && new URLSearchParams(location.search).has('relief');


export function ReliefPanel() {
  const project = useApp((s) => s.project);
  const draft = project.relief;
  return (
    <section className="panel relief-panel" aria-label="Relief artwork" data-testid="relief-panel">
      <h2 className="panel-title">Relief artwork · experimental</h2>
      <p className="hint">Draft only: not part of the scene, not exported. Heights are the experimental targets under review; R23.5 remains the manufacturing standard.</p>
      {draft ? <DraftEditor draft={draft} /> : <ConvertPicture />}
    </section>
  );
}

/* --------------------------------------------- conversion --------------------------------------------- */

function ConvertPicture() {
  const client = useRef<ImagingClient | null>(null);
  const [loaded, setLoaded] = useState<{ name: string; width: number; height: number } | null>(null);
  const [turns, setTurns] = useState(0);
  const [mirror, setMirror] = useState(false);
  const [colours, setColours] = useState(defaultSegmentOptions().colours);
  const [background, setBackground] = useState(defaultSegmentOptions().background);
  const [seg, setSeg] = useState<SegmentSummary | null>(null);
  const [plan, setPlan] = useState<Record<number, { role: LayerRole; name: string }>>({});
  const [sizeExplicit,setSizeExplicit] = useState(false);
  const [longest, setLongest] = useState(defaultConversionOptions().longestMm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merge, setMerge] = useState<number[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  // Perspective correction: corners in the oriented picture's pixels, applied before segmentation.
  const [corners, setCorners] = useState<Quad | null>(null);
  const [picking, setPicking] = useState<{ width: number; height: number; rgba: Uint8ClampedArray } | null>(null);

  useEffect(() => () => client.current?.dispose(), []);
  const run = async <T,>(f: () => Promise<T>) => {
    setBusy(true); setError(null);
    try { return await f(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); return null; } finally { setBusy(false); }
  };
  const resegment = (t = turns, m = mirror, c = corners) => run(async () => {
    const s = await client.current!.segment(t, m, { ...defaultSegmentOptions(), colours, background }, c);
    if (s) { setSeg(s); setMerge([]); setPlan(Object.fromEntries(s.palette.map((e) => [e.label, { role: 'primary' as LayerRole, name: '' }]))); }
  });
  useEffect(() => {
    const c = canvas.current;
    if (!c || !seg) return;
    c.width = seg.width; c.height = seg.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(seg.preview), seg.width, seg.height), 0, 0);
  }, [seg]);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    client.current?.dispose();
    client.current = new ImagingClient();
    setSeg(null); setTurns(0); setMirror(false); setCorners(null); setPicking(null);
    void run(async () => {
      const r = await client.current!.load(file);
      if (r) { setLoaded({ name: file.name, ...r }); await client.current!.segment(0, false, { ...defaultSegmentOptions(), colours, background }).then((s) => {
        if (s) { setSeg(s); setPlan(Object.fromEntries(s.palette.map((e) => [e.label, { role: 'primary' as LayerRole, name: '' }]))); }
      }); }
    });
  };
  const convert = () => run(async () => {
    const base = { projectId: docStore.project.id, revision: docStore.revision };
    const layers: LayerPlan[] = Object.entries(plan).map(([label, p]) => ({ label: Number(label), role: p.role, ...(p.name.trim() ? { name: p.name.trim() } : {}) }));
    const r = await client.current!.convert(layers, { ...defaultConversionOptions(), longestMm: longest });
    if (!r) return;
    const errors = r.issues.filter((i) => i.severity === 'error');
    if (!r.artwork || errors.length) { setError(errors.map((i) => i.message).join(' ') || 'Nothing was converted.'); return; }
    const reply = commitRelief(docStore, base, {...r.artwork,sizing:{basis:'stamp',longestMm:longest,explicit:sizeExplicit}});
    if (reply.issues.length) setError(reply.issues.map((i) => i.message).join(' '));
    else toast(`Relief draft created: ${r.artwork.entities.length} features in ${Math.round(r.ms)} ms. Undo removes it.`, 'success');
  });

  return (
    <div className="relief-convert">
      <label className="field">Picture (offline)
        <input type="file" accept="image/png,image/jpeg,image/webp" data-testid="relief-file" onChange={(e) => onFile(e.target.files?.[0])} disabled={busy} />
      </label>
      {loaded && <p className="hint">{loaded.name}: {loaded.width} × {loaded.height} px</p>}
      {loaded && <div className="row">
        <button type="button" disabled={busy || !!picking} onClick={() => { const t = (turns + 1) % 4; setTurns(t); setCorners(null); void resegment(t, mirror, null); }}>Rotate 90°</button>
        <label><input type="checkbox" checked={mirror} disabled={busy || !!picking} onChange={(e) => { setMirror(e.target.checked); setCorners(null); void resegment(turns, e.target.checked, null); }} /> Mirror</label>
        {!picking && <button type="button" disabled={busy} onClick={() => run(async () => { const p = await client.current!.picture(turns, mirror); if (p) setPicking(p); })}>
          {corners ? 'Adjust perspective…' : 'Correct perspective…'}</button>}
        {corners && !picking && <button type="button" disabled={busy} onClick={() => { setCorners(null); void resegment(turns, mirror, null); }}>Remove correction</button>}
      </div>}
      {corners && !picking && <p className="hint" data-testid="perspective-applied">Perspective corrected from four corners; rotating or mirroring removes the correction.</p>}
      {picking && <PerspectivePicker picture={picking} initial={corners} onCancel={() => setPicking(null)}
        onApply={(q) => { setCorners(q); setPicking(null); void resegment(turns, mirror, q); }} />}
      {loaded && <div className="row">
        <label>Colours <input type="number" min={1} max={32} value={colours} onChange={(e) => setColours(Math.max(1, Math.min(32, Number(e.target.value) || 1)))} style={{ width: 52 }} /></label>
        <label>Background <select value={background} onChange={(e) => setBackground(e.target.value as typeof background)}>
          <option value="border">Border colour</option><option value="alpha">Transparency</option><option value="none">None</option>
        </select></label>
        <button type="button" disabled={busy} onClick={() => void resegment()}>Segment</button>
      </div>}
      {seg && <>
        <canvas ref={canvas} aria-label="Colour regions" style={{ width: '100%', imageRendering: 'pixelated', background: 'repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 12px 12px' }} />
        <p className="hint">{seg.palette.length} colours in {Math.round(seg.ms)} ms. Choose what each colour becomes. Shading and highlights are usually Skip.</p>
        <ul className="relief-palette">
          {seg.palette.map((e) => <li key={e.label} className="row">
            <input type="checkbox" aria-label={`Select ${e.hex} for merging`} checked={merge.includes(e.label)} onChange={(x) => setMerge(x.target.checked ? [...merge, e.label] : merge.filter((l) => l !== e.label))} />
            <span className="swatch" style={{ background: e.hex }} title={`${e.hex}, ${e.pixels.toLocaleString()} px`} />
            <select aria-label={`Role of ${e.hex}`} value={plan[e.label]?.role ?? 'primary'} onChange={(x) => setPlan({ ...plan, [e.label]: { ...plan[e.label]!, role: x.target.value as LayerRole } })}>
              <option value="primary">Primary relief</option><option value="transfer">Hollow transfer</option><option value="excluded">Excluded (kept)</option><option value="skip">Skip</option>
            </select>
            <input aria-label={`Name of ${e.hex}`} placeholder="name (optional)" maxLength={64} value={plan[e.label]?.name ?? ''} style={{ width: 90 }}
              onChange={(x) => setPlan({ ...plan, [e.label]: { ...plan[e.label]!, name: x.target.value } })} />
          </li>)}
        </ul>
        {merge.length > 1 && <button type="button" disabled={busy} onClick={() => run(async () => {
          const [into, ...from] = [...merge].sort((a, b) => a - b);
          const s = await client.current!.merge(from, into!);
          if (s) { setSeg(s); setMerge([]); setPlan((p) => Object.fromEntries(Object.entries(p).filter(([l]) => !from.includes(Number(l))))); }
        })}>Merge {merge.length} colours</button>}
        <div className="row">
          <label>Finished stamp longest side <input type="number" min={5} max={300} step={1} value={longest} onChange={(e) => {setSizeExplicit(true);setLongest(Number(e.target.value) || longest);}} style={{ width: 60 }} /> mm</label>
          <button type="button" className="primary" disabled={busy} onClick={() => void convert()} data-testid="relief-convert">Create draft</button>
        </div>
      </>}
      {busy && <p className="hint" role="status">Working…</p>}
      {error && <p className="hint" role="alert" style={{ color: 'var(--danger, #c0392b)' }}>{error}</p>}
    </div>
  );
}

/* --------------------------------------------- draft editing --------------------------------------------- */

type TraceProposal = NonNullable<Awaited<ReturnType<ImagingClient['prepareTrace']>>> & { projectId: string; revision: number };

function DraftReview({ result, tree }: { result: ReliefPreview; tree: ArtworkTreeNode }) {
  const rows = result.draftReview ?? [];
  const [page,setPage] = useState(0);
  const start = page*25;
  if (!rows.length) return result.otherRootGapMm === undefined ? null : <p data-testid="draft-review">Nominal draft · Closest gap between separate roots {result.otherRootGapMm.toFixed(4)} mm.</p>;
  const labels = new Map(tree.children.map(f => [f.key,f.label]));
  const gap = result.otherRootGapMm !== undefined && <p>Closest gap between separate roots {result.otherRootGapMm.toFixed(4)} mm.</p>;
  const runs = result.draftRuns;
  if (!runs) {
    const min = rows.reduce((m,r) => Math.min(m,r.actualDeg), Infinity);
    const max = rows.reduce((m,r) => Math.max(m,r.actualDeg), 0);
    return <div data-testid="draft-review">
      <p role="status">Review required · {rows.length} wall facets differ from nominal · {min.toPrecision(4)}° to {max.toPrecision(4)}°.</p>{gap}
    </div>;
  }
  const reduced = runs.filter(r => r.kind === 'reduced'), over = runs.filter(r => r.kind === 'over');
  const decisions = reduced.filter(r => r.decision);
  const sorted = [...decisions, ...reduced.filter(r => !r.decision), ...over]
    .sort((a,b) => Number(b.decision)-Number(a.decision) || (a.kind === b.kind ? (a.kind === 'reduced' ? a.minDeg-b.minDeg : b.maxDeg-a.maxDeg) : a.kind === 'reduced' ? -1 : 1));
  const minDeg = reduced.reduce((m,r) => Math.min(m,r.minDeg), Infinity);
  const maxDeg = over.reduce((m,r) => Math.max(m,r.maxDeg), 0);
  const slits = reduced.filter(r => r.cause.startsWith('Intended opening'));
  const facets = (n: number) => `${n} facet${n === 1 ? '' : 's'}`;
  return <div data-testid="draft-review">
    <p role="status">Review required · {reduced.length} reduced-draft run{reduced.length === 1 ? '' : 's'} ({facets(reduced.reduce((n,r)=>n+r.faces,0))}{reduced.length ? `, lowest ${minDeg.toPrecision(3)}°` : ''})
      {over.length > 0 && <> · {over.length} over-draft run{over.length === 1 ? '' : 's'} (up to {maxDeg.toPrecision(4)}°, wider root than nominal)</>}.</p>
    {decisions.length > 0 && <p className="draft-decisions" data-testid="draft-decisions">{decisions.length} run{decisions.length === 1 ? '' : 's'} fall below {reliefTargets.reviewDecisionBelowDeg}° and need a design decision before export (R23.5 §2.4): keep the artwork and accept near-vertical walls there, or change the artwork. The threshold is provisional until the owner approves it.</p>}
    {gap}
    {slits.length > 0 && <p className="hint" data-testid="draft-slits">{slits.length} run{slits.length === 1 ? ' is' : 's are'} an opening that would close. <strong>Clean outlines…</strong> can close such slits instead and keep full 5° walls; choose per design.</p>}
    <p className="hint">Very shallow walls may not release. Internal channels, minimum printable widths and slicing still need verification. Local gaps are measured root to root, within about 1 mm.</p>
    <details><summary>Inspect wall runs</summary>
      <button type="button" disabled={!page} onClick={() => setPage(page-1)}>Previous</button>
      <button type="button" disabled={start+25>=sorted.length} onClick={() => setPage(page+1)}>Next</button>
      <ol start={start+1}>{sorted.slice(start,start+25).map(r => <li key={r.entityId+'-'+r.fromFace}>
        {r.decision && <strong>Decision needed · </strong>}{labels.get(r.entityId) ?? r.entityId} · {r.kind === 'reduced' ? 'reduced' : 'over-draft'} · {facets(r.faces)} · {r.minDeg.toPrecision(3)}°–{r.maxDeg.toPrecision(3)}° · X {r.at[0].toFixed(2)}, Y {r.at[1].toFixed(2)} mm · {r.cause}
        {r.kind === 'reduced' && <> · local gap {r.localGapMm === undefined ? 'over 1 mm' : `${r.localGapMm.toFixed(3)} mm`}</>}
      </li>)}</ol>
    </details>
  </div>;
}

function TraceReview({ proposal, original, pressMm, cancel, accept }: {
  proposal: TraceProposal; original: ReliefArtwork; pressMm: number; cancel: () => void; accept: () => void;
}) {
  const [before, setBefore] = useState(false);
  const shown = before ? original : proposal.artwork;
  const tree = useMemo(() => buildReliefTree(shown), [shown]);
  const result = useReliefPreview(proposal.artwork,pressMm,true);
  const checked = result && result !== 'pending' ? result : null;
  const box = checked?.backing && bounds([{outer:checked.backing,holes:[]}]);
  const measured = box && Math.max(box.max[0]-box.min[0],box.max[1]-box.min[1]);
  const matches = measured && proposal.artwork.sizing && Math.abs(measured-proposal.artwork.sizing.longestMm) <= toleranceDefaults.criticalLinearMm;
  const marks = (checked?.draftRuns ?? checked?.draftReview)?.map(r => r.at) ?? [];
  return <div data-testid="trace-proposal">
    <h3>Review size and clearance</h3>
    <p>Resize the trace to a finished stamp of {proposal.artwork.sizing?.longestMm} mm. Trace tolerance {contourDefaults.simplifyMm} mm. Transfer outlines are inset where their drafted walls need clearance. Only the proposal has been recalculated.</p>
    <label><input type="checkbox" checked={before} onChange={e=>setBefore(e.target.checked)} /> Show original</label>
    <ReliefView tree={tree} draft={shown} mode="treatment" selected={[]} corners={before ? [] : marks} onPick={()=>setBefore(!before)} />
    <details open><summary>{proposal.changes.length} outline changes</summary>
      {proposal.changes.map(c => <p className="hint" key={c.id}>{tree.children.find(e=>e.key===c.id)?.label ?? c.id} · {c.inset ? 'inset' : 'simplified'} · {c.before.toFixed(2)} → {c.after.toFixed(2)} mm²</p>)}
    </details>
    {!checked ? <p role="status">Checking proposed solid…</p> : checked.issues.length ?
      <p role="alert">{checked.issues.map(i=>i.message).join(' ')}</p> : <>
        <p data-testid="finished-measure">Finished backing {measured?.toFixed(4)} mm</p>
        {!matches && <p role="alert">The measured backing misses the requested size. Review the target or outline.</p>}
        <p data-testid="proposed-solid">{checked.contacts.length} features · {checked.volumeMm3?.toFixed(2)} mm³ · preview only</p>
        <DraftReview result={checked} tree={tree} />
      </>}
    <button type="button" onClick={cancel}>Discard proposal</button>
    <button type="button" disabled={before || !matches || !checked?.volumeMm3 || !!checked.issues.length} onClick={accept}>Apply to draft</button>
  </div>;
}

type CleanProposal = PrepareResult & { ms: number; projectId: string; revision: number; keys: string[] };

/**
 * Clean outlines proposal: computed in the imaging worker against a captured revision and shown
 * before anything changes. Toggle original/proposal, see each changed feature (area added and
 * removed, holes closed, split pieces with their new IDs), the tolerances and the strict kernel
 * check of the proposal. Apply commits one revision against the captured base; a stale proposal is
 * refused. A slit drawn on purpose is the user's to keep: discard, or clean fewer features.
 */
function CleanReview({ proposal, original, pressMm, cancel, accept }: {
  proposal: CleanProposal; original: ReliefArtwork; pressMm: number; cancel: () => void; accept: () => void;
}) {
  const [before, setBefore] = useState(false);
  const shown = before ? original : proposal.artwork;
  const tree = useMemo(() => buildReliefTree(shown), [shown]);
  const labels = useMemo(() => new Map(buildReliefTree(original).children.map((f) => [f.key, f.label])), [original]);
  const result = useReliefPreview(proposal.artwork, pressMm, false);
  const checked = result && result !== 'pending' ? result : null;
  const spots = proposal.changes.flatMap((c) => c.spots);
  const o = proposal.options;
  const f = (x: number) => x.toFixed(x < 0.1 ? 3 : 2);
  return <div data-testid="clean-proposal">
    <h3>Review outline clean-up</h3>
    <p>Removes tracing specks narrower than {f(2 * o.cleanMm)} mm, closes slits and gaps inside a feature narrower than {f(o.gapMm)} mm
      (two drafted walls plus the root gap) and drops points within {f(o.simplifyMm)} mm. Gaps between separate features are not touched.
      Nothing has changed yet.</p>
    <p className="hint">If a slit or opening is drawn on purpose, keep it: discard this proposal or clean fewer features. Cleaning does not replace the engine's local draft analysis.</p>
    <label className="row"><input type="checkbox" checked={before} onChange={(e) => setBefore(e.target.checked)} /> Show original</label>
    <ReliefView tree={tree} draft={shown} mode="treatment" selected={[]} corners={[]} spots={spots} onPick={() => setBefore(!before)} />
    <p role="status" data-testid="clean-summary">{proposal.changes.length} of {proposal.keys.length} features change · {f(proposal.changedMm2)} mm² changed
      · {proposal.points[0]} → {proposal.points[1]} points{proposal.split.length ? ` · ${proposal.split.length} split` : ''}.</p>
    <details open={proposal.changes.length <= 12}><summary>Changes per feature</summary>
      <ul className="clean-changes">{proposal.changes.map((c) => <li key={c.id}>
        <strong>{labels.get(c.id) ?? c.id}</strong> · +{f(c.addedMm2)} / −{f(c.removedMm2)} mm² ({f(c.beforeMm2)} → {f(c.afterMm2)} mm²)
        {c.holesAfter < c.holesBefore ? ` · ${c.holesBefore - c.holesAfter} hole${c.holesBefore - c.holesAfter > 1 ? 's' : ''} closed` : ''}
        {c.pieces.length > 1 ? ` · splits into ${c.pieces.length} pieces (new: ${c.pieces.slice(1).join(', ')})` : ''}
      </li>)}</ul>
    </details>
    {!checked ? <p role="status">Checking the proposed solid…</p> : checked.issues.length
      ? <p data-testid="clean-verdict">Engine check of the proposal: {[...new Set(checked.issues.map((i) => i.message))].join(' ')}</p>
      : <p data-testid="clean-verdict">Engine check of the proposal: relief solid valid · volume {checked.volumeMm3?.toFixed(0)} mm³.</p>}
    <div className="row">
      <button type="button" onClick={cancel}>Discard</button>
      <button type="button" className="primary" data-testid="apply-clean" disabled={!checked || before || !proposal.changes.length} onClick={accept}>Apply clean-up</button>
    </div>
  </div>;
}

function DraftEditor({ draft }: { draft: ReliefArtwork }) {
  const tree = useMemo(() => buildReliefTree(draft), [draft]);
  const sel = useReliefView((s) => s.selection);
  const setSel = (selection: ArtworkSelection) => useReliefView.setState({ selection });
  const show3d = useReliefView((s) => s.show3d);
  // Selections follow the document: keys that no longer exist (undo, removal) drop out.
  const live = prune(tree, sel);
  const [treatment, setTreatment] = useState(draft.treatments[0]?.id ?? '');
  const [bridge, setBridge] = useState(0.6);
  const [move, setMove] = useState({ dxMm: 0, dyMm: 0, rotateDeg: 0, scale: 1 });
  // Transfer fill colour: the chosen colour, or else the anchor feature's traced colour.
  const [fillChoice, setFillChoice] = useState<{ anchor: string | null; colour: string }>();
  // Reinforcement runs the shared thickening engine in a worker; the edit is committed against the
  // revision captured when it started, so a document changed meanwhile refuses it as stale.
  const worker = useRef<ImagingClient | null>(null);
  useEffect(() => () => worker.current?.dispose(), []);
  const [proposal,setProposal] = useState<TraceProposal>();
  const [requestedSize,setRequestedSize] = useState<{draft:ReliefArtwork;mm:number}>();
  const sizeChange = requestedSize?.draft === draft ? requestedSize.mm : undefined;
  const targetMm = sizeChange ?? draft.sizing?.longestMm ?? stampDefaults.nominalLongestMm;
  const [preparing,setPreparing] = useState(false);
  const [review,setReview] = useState(false);
  const prepare = async () => {
    const { project,revision } = docStore;
    setPreparing(true);
    try {
      worker.current ??= new ImagingClient();
      const result = await worker.current.prepareTrace(draft,targetMm,sizeChange !== undefined || !!draft.sizing?.explicit);
      if (result && docStore.project.id === project.id && docStore.revision === revision)
        setProposal({...result,projectId:project.id,revision});
    } catch (err) { toast(err instanceof Error ? err.message : String(err),'error'); }
    finally { setPreparing(false); }
  };
  const [cleanProposal, setCleanProposal] = useState<CleanProposal>();
  const [cleaning, setCleaning] = useState(false);
  const proposeClean = async () => {
    const base = { projectId: docStore.project.id, revision: docStore.revision }, keys = [...live.keys];
    setCleaning(true);
    try {
      worker.current ??= new ImagingClient();
      const r = await worker.current.prepareOutlines(draft, keys, { cleanMm: reliefTargets.traceCleanMm, gapMm: reliefClearanceMm(draft, contourDefaults.minGapMm), simplifyMm: contourDefaults.simplifyMm });
      if (!r) return;
      if (docStore.project.id !== base.projectId || docStore.revision !== base.revision) { toast('The design changed while the clean-up was computed; run it again.', 'info'); return; }
      if (!r.changes.length) { toast('Nothing to clean in the selected features.', 'info'); return; }
      setCleanProposal({ ...r, ...base, keys });
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setCleaning(false); }
  };
  const [reinforcing, setReinforcing] = useState(false);
  const reinforce = async () => {
    const base = { projectId: docStore.project.id, revision: docStore.revision };
    setReinforcing(true);
    try {
      worker.current ??= new ImagingClient();
      const r = await worker.current.reinforce(draft, [...live.keys], { minWidthMm: minCrownMm, minGapMm: reliefClearanceMm(draft, contourDefaults.minGapMm), stepMm: contourDefaults.thickenStepMm, longestMm: draftLongest(draft) });
      if (!r) return;
      const reply = commitRelief(docStore, base, r.artwork);
      if (reply.issues.length) toast(reply.issues.map((i) => i.message).join(' '), 'error');
      else toast(`Reinforced to ${minCrownMm} mm crowns, keeping ${reliefClearanceMm(draft, contourDefaults.minGapMm).toFixed(2)} mm gaps: ${r.addedAreaMm2.toFixed(2)} mm² added in ${(r.ms / 1000).toFixed(1)} s.`
        + (r.remainingThinMm2 > 0.005 ? ` ${r.remainingThinMm2.toFixed(2)} mm² stays thinner where a gap or counter is kept open.` : ''), 'success', 8000);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setReinforcing(false); }
  };
  const [inspection, setInspection] = useState<{ draft: ReliefArtwork; id: string }>();
  const single = live.keys.length === 1 ? draft.entities.find(e => !e.excluded && e.id === live.keys[0]) : undefined;
  const isolated = inspection?.draft === draft && inspection.id === single?.id ? single : undefined;
  useEffect(() => { if (!isolated && inspection) setInspection(undefined); }, [isolated, inspection]);
  const checked = useMemo(() => isolated ? { ...draft, entities: [isolated] } : draft, [draft, isolated]);
  const active = new Set(checked.entities.filter(e => !e.excluded).map(e => e.treatmentId));
  const tallest = Math.max(0, ...draft.treatments.map(t => !active.has(t.id) || t.mode === 'recessed' ? 0 : t.heightMm));
  const [requested, setPress] = useState<number>();
  const press = requested === undefined
    ? (tallest > reliefTargets.travelMm ? reliefTargets.travelMm : tallest / 2)
    : Math.min(requested,tallest);
  const preview = useReliefPreview(checked, press, review);
  // The viewport keeps the last mesh while a newer preview is computed; it is cleared with the draft.
  // Only whole-design results reach the viewport; a single-feature check stays in the panel.
  useEffect(() => { if (preview && preview !== 'pending' && !isolated) useReliefView.setState({ preview }); }, [preview, isolated]);
  useEffect(() => () => useReliefView.setState({ preview: null, selection: emptySelection }), []);
  const commands = selectionCommands(tree, live, false);
  const [map, setMap] = useState<MapMode>('treatment');
  const saveGuide = () => {
    // Capacities only from the latest whole-design preview of this exact draft revision.
    const whole = useReliefView.getState().preview;
    const current = whole && whole.projectId === docStore.project.id && whole.revision === docStore.revision ? whole : null;
    const labels = new Map(flatten(tree).filter((n) => n.kind === 'feature').map((n) => [n.key, n.label]));
    const html = fondantGuideHtml({ title: docStore.project.name, draft, summary: fondantSummary(draft, labels, current), date: new Date().toISOString().slice(0, 10), travelMm: press });
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${docStore.project.name.replace(/[^\w.-]+/g, '-') || 'design'}-fondant-guide.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const byId = useMemo(() => new Map(flatten(tree).map((n) => [n.key, n])), [tree]);

  const edit = (f: () => ReliefArtwork, label: string) => {
    try {
      const reply = commitRelief(docStore, { projectId: docStore.project.id, revision: docStore.revision }, f());
      if (reply.issues.length) toast(reply.issues.map((i) => i.message).join(' '), 'error');
      else toast(label, 'success', 2000);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const click = (key: string, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) =>
    setSel(e.shiftKey ? extendTo(tree, live, key) : e.ctrlKey || e.metaKey ? toggle(live, key) : selectOnly(key));
  const ref = live.anchor ?? live.keys[0];
  const enabled = (id: string) => commands.find((c) => c.id === id);
  const btn = (id: string, label: string, run: () => void) => {
    const c = enabled(id);
    return <button type="button" disabled={!c?.enabled || (id === 'reinforce' && reinforcing) || (id === 'prepare' && cleaning)} title={c?.reason} onClick={run}>{label}</button>;
  };

  if (cleanProposal && cleanProposal.projectId === docStore.project.id && cleanProposal.revision === docStore.revision)
    return <CleanReview proposal={cleanProposal} original={draft} pressMm={press} cancel={() => setCleanProposal(undefined)}
      accept={() => {
        const p = cleanProposal;
        const reply = commitRelief(docStore, { projectId: p.projectId, revision: p.revision }, p.artwork);
        setCleanProposal(undefined);
        if (reply.issues.length) toast(reply.issues.map((i) => i.message).join(' '), 'error');
        else toast(`Outlines cleaned: ${p.changedMm2.toFixed(2)} mm² changed in ${p.changes.length} features. Undo restores the traced outlines.`, 'success', 6000);
      }} />;
  if (proposal && proposal.projectId === docStore.project.id && proposal.revision === docStore.revision)
    return <TraceReview proposal={proposal} original={draft} pressMm={press} cancel={()=>setProposal(undefined)}
      accept={()=>{
        const result = commitRelief(docStore,proposal,proposal.artwork);
        if (result.issues.length) toast(result.issues.map(i=>i.message).join(' '),'error');
        else { setReview(true); setProposal(undefined); }
      }} />;
  return (
    <div className="relief-editor" onKeyDown={(e) => { if (e.key === 'Escape') setSel(emptySelection); }}>
      <div className="row" role="radiogroup" aria-label="Map">
        {(['treatment', 'height', 'fondant'] as const).map((m) => <label key={m} className="row"><input type="radio" name="relief-map" checked={map === m} onChange={() => setMap(m)} />
          {{ treatment: 'Treatment', height: 'Height', fondant: 'Fondant' }[m]}</label>)}
        {map === 'fondant' && <button type="button" onClick={saveGuide}>Save fondant guide</button>}
      </div>
      <ReliefView corners={preview && preview !== 'pending' ? preview.issues.flatMap(i => i.corners ?? []) : []} tree={tree} draft={draft} selected={live.keys} mode={map} onPick={click} />
      <p className="hint">{draft.entities.length} features · {live.keys.length} selected. Click, Shift-click for a range, Ctrl/⌘-click to add. Esc clears.</p>
      {ref && <div className="row wrap" aria-label="Select similar">
        <button type="button" onClick={() => setSel(selectSameColour(tree, ref))}>Same colour</button>
        <button type="button" onClick={() => setSel(selectSameTreatment(tree, ref))}>Same treatment</button>
        <button type="button" onClick={() => setSel(selectSimilarSize(tree, ref))}>Similar size</button>
        <button type="button" onClick={() => setSel(selectSameLabel(tree, ref))}>Same name</button>
        <button type="button" onClick={() => setSel(selectGlyph(tree, ref))}>Whole glyph</button>
      </div>}
      <div className="row wrap" aria-label="Find problems">
        <button type="button" title={`Select included features narrower than the ${minCrownMm} mm minimum crown everywhere`}
          onClick={() => { const s = selectTooThin(draft, minCrownMm); setSel(s); toast(s.keys.length ? `${s.keys.length} features are thinner than ${minCrownMm} mm everywhere.` : `No feature is thinner than ${minCrownMm} mm everywhere.`, 'info'); }}>Too thin</button>
      </div>
      <InspectRepair draft={draft} preview={preview && preview !== 'pending' && !isolated ? preview : undefined} minCrownMm={minCrownMm} select={setSel} />
      <AiLabels draft={draft} />
      <ComposePanel draft={draft} selected={live.keys} />
      {live.keys.length > 0 && <div className="row wrap" aria-label="Edit selection">
        <select aria-label="Treatment" value={treatment} onChange={(e) => setTreatment(e.target.value)}>
          {draft.treatments.map((t) => <option key={t.id} value={t.id}>{t.mode} {t.heightMm} mm, {t.draftDeg}°{t.mode === 'hollow' ? `, rim ${t.crownMm} mm` : ''}{t.transfer ? `, fill ${t.transfer.colour}` : ''}</option>)}
        </select>
        {btn('assignTreatment', 'Apply', () => edit(() => assignTreatment(draft, live.keys, treatment), 'Treatment applied'))}
        {btn('exclude', 'Exclude', () => edit(() => setExcluded(draft, live.keys, true), 'Excluded'))}
        {btn('restore', 'Restore', () => edit(() => setExcluded(draft, live.keys, false), 'Restored'))}
        {(() => {
          const anchor = live.anchor ?? live.keys[0] ?? null;
          const traced = (anchor && byId.get(anchor)?.source?.colour) || '#f2994a';
          const fill = fillChoice?.anchor === anchor ? fillChoice.colour : traced;
          return <>
            <input type="color" aria-label="Transfer fill colour" value={fill} onChange={(e) => setFillChoice({ anchor, colour: e.target.value })} />
            {btn('transferFill', 'Make transfer', () => edit(() => assignTransferFill(draft, live.keys, fill).artwork, `Transfer cavity, fill ${fill}`))}
          </>;
        })()}
        {btn('fillHoles', 'Fill holes', () => edit(() => fillHoles(draft, live.keys), 'Holes filled'))}
        {(() => {
          // The merged feature keeps the anchor's identity, name and colour; the button says which.
          const keep = live.anchor && live.keys.includes(live.anchor) ? live.anchor : live.keys[0] ?? '';
          const c = enabled('merge');
          return <button type="button" disabled={!c?.enabled} title={c?.reason ?? 'The merged feature keeps this feature\'s name, colour and treatment'}
            onClick={() => edit(() => mergeEntities(draft, live.keys, bridge, keep), `Merged into ${byId.get(keep)?.label ?? keep}`)}>
            {live.keys.length > 1 ? `Merge into ${byId.get(keep)?.label ?? 'anchor'}` : 'Merge'}</button>;
        })()}
        <label title="Merge closes gaps up to this width between the selected features">bridging <input type="number" aria-label="Merge bridges gaps up to (mm)" min={0} max={5} step={0.1} value={bridge}
          onChange={(e) => setBridge(Math.max(0, Math.min(5, Number(e.target.value) || 0)))} style={{ width: 48 }} /> mm</label>
        {btn('reinforce', reinforcing ? 'Reinforcing…' : 'Reinforce', () => void reinforce())}
        {btn('prepare', cleaning ? 'Computing clean-up…' : 'Clean outlines…', () => void proposeClean())}
        <span className="row" role="group" aria-label="Move, rotate and scale">
          {([['dxMm', 'Move X (mm)', 0.5], ['dyMm', 'Move Y (mm)', 0.5], ['rotateDeg', 'Rotate (degrees)', 5], ['scale', 'Scale', 0.05]] as const).map(([k, l, step]) =>
            <input key={k} type="number" aria-label={l} title={l} step={step} value={move[k]} style={{ width: 50 }} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) setMove({ ...move, [k]: n }); }} />)}
          {btn('transform', 'Transform', () => edit(() => transformEntities(draft, live.keys, move), 'Moved'))}
        </span>
        {btn('delete', 'Delete', () => edit(() => deleteEntities(draft, live.keys), 'Deleted; Undo restores'))}
        {btn('convertText', 'Convert to outlines', () => edit(() => convertTextToOutlines(draft, live.keys), 'Converted to plain outlines; the text can no longer be edited. Undo restores it'))}
        {btn('lock', 'Lock', () => edit(() => setLocked(draft, live.keys, true), 'Locked'))}
        {btn('unlock', 'Unlock', () => edit(() => setLocked(draft, live.keys, false), 'Unlocked'))}
      </div>}
      {!isolated && <label>Finished stamp target (mm) <input type="number" min={5} max={300} step={0.1} value={targetMm}
        onChange={e=>setRequestedSize({draft,mm:Number(e.target.value)})} /></label>}
      {!isolated && <button type="button" disabled={preparing || reinforcing} onClick={()=>void prepare()}>Review size and clearance</button>}
      <label><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)} /> Inspect local draft changes</label>
      <TreeList tree={tree} selected={live.keys} onPick={click} />
      <h3 className="panel-subtitle">Pressing check (geometric)</h3>
      <label className="field row"><input type="checkbox" checked={show3d} onChange={(e) => useReliefView.setState({ show3d: e.target.checked })} />
        Show the preview solid in the 3D viewport (beside the scene; click a feature to select it)</label>
      {isolated ? <>
        <p role="status">Checking {byId.get(isolated.id)?.label ?? isolated.id} alone. Neighbour clearance and whole-design contact are unchecked.</p>
        <button type="button" onClick={() => setInspection(undefined)}>Check whole design</button>
      </> : single && <button type="button" onClick={() => setInspection({draft, id: single.id})}>Check feature alone</button>}
      <label className="field">Press travel {Math.min(press, tallest).toFixed(2)} mm of {tallest.toFixed(2)}
        <input type="range" min={0} max={tallest} step={0.05} value={Math.min(press, tallest)} onChange={(e) => setPress(Number(e.target.value))} aria-label="Press travel" />
      </label>
      <p className="hint">Nominal plane intersection with each raised crown, from first contact to backing contact. Not a dough, adhesion or transfer model.</p>
      {preview === 'pending' ? <p className="hint" role="status">Checking geometry…</p> : preview && <>
        {preview.issues.length ? <ul className="relief-issues" role="alert">{preview.issues.map((i, n) => <li key={n}>
          {i.entityId && byId.get(i.entityId) ? <button type="button" className="link" onClick={() => setSel(selectOnly(i.entityId!))}>{byId.get(i.entityId)!.label}</button> : null} {i.message}
        </li>)}</ul> : <p className="hint">{preview.draftReview?.length ? 'Solid for review only' : isolated ? 'Individual feature valid' : 'Relief solid valid'} · volume {preview.volumeMm3?.toFixed(0)} mm³.</p>}
        <DraftReview result={preview} tree={tree} />
        {preview.contacts.length > 0 && <table className="relief-contacts"><thead><tr><th>Feature</th><th>Penetration</th></tr></thead><tbody>
          {preview.contacts.map((c) => <tr key={c.entityId} className={live.keys.includes(c.entityId) ? 'selected' : ''} onClick={(e) => click(c.entityId, e)}>
            <td>{byId.get(c.entityId)?.label ?? c.entityId}</td><td>{c.penetrationMm.toFixed(2)} mm</td></tr>)}
        </tbody></table>}
        {preview.contacts.map(({ entityId, transfer }) => transfer && <p className="hint" key={entityId}>
          {byId.get(entityId)?.label ?? entityId} · Capacity {transfer.capacityMm3.toFixed(2)} mm³ ·
          Contact at {transfer.contactTravelMm.toFixed(2)} mm · {transfer.signedOverlapMm < 0 ? 'Gap' : 'Overlap'} {Math.abs(transfer.signedOverlapMm).toFixed(2)} mm
        </p>)}
      </>}
      <button type="button" onClick={() => {
        if (!confirm('Remove the relief draft? Undo restores it.')) return;
        const r = applyRelief(docStore, { version: 1, op: 'clear', projectId: docStore.project.id, revision: docStore.revision });
        if (r.issues.length) toast(r.issues.map((i) => i.message).join(' '), 'error');
      }}>Remove draft</button>
    </div>
  );
}

/** Latest-wins relief preview from the kernel, rejected unless project and revision still match. */
function useReliefPreview(draft: ReliefArtwork, pressMm: number, reviewLocalDraft: boolean): ReliefPreview | 'pending' | null {
  const project = useApp(s => s.project);
  const [response, publish] = useState<{ draft: ReliefArtwork; pressMm: number; reviewLocalDraft: boolean; value: ReliefPreview }>();
  useEffect(() => {
    let live = true;
    const setResult = (value: ReliefPreview) => publish({ draft, pressMm, reviewLocalDraft, value });
    const projectId = docStore.project.id, revision = docStore.revision;
    const t = setTimeout(() => {
      kernel.reliefPreview({ projectId, revision, artwork: draft, pressMm, reviewLocalDraft }).then((r) => {
        if (!live || r.projectId !== docStore.project.id || r.revision !== docStore.revision || r.issues.some((i) => i.code === 'stale')) return;
        setResult(r);
      }, (e: unknown) => { if (live) setResult({ projectId, revision, contacts: [], issues: [{ code: 'geometry', message: e instanceof Error ? e.message : String(e) }] }); });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [draft, pressMm, project, reviewLocalDraft]);
  return response?.draft === draft && response.reviewLocalDraft === reviewLocalDraft && response.pressMm === pressMm && response.value.revision === docStore.revision
    && response.value.projectId === docStore.project.id ? response.value : 'pending';
}

/** Readable 2D view (Y up). Features are filled by treatment mode; excluded ones are dashed outlines. */
function ReliefView({ corners, spots = [], tree, draft, selected, mode, onPick }: { corners: [number, number][]; spots?: [number, number][]; tree: ArtworkTreeNode; draft: ReliefArtwork; selected: readonly string[]; mode: MapMode; onPick: (k: string, e: MouseEvent) => void }) {
  const { paint, legend } = useMemo(() => paintFeatures(draft, mode), [draft, mode]);
  const { min, max } = tree.bounds, pad = Math.max(1, (max[0] - min[0]) * 0.03);
  const path = (id: string) => {
    const e = draft.entities.find((x) => x.id === id)!;
    return [e.outer, ...e.holes].map((c) => 'M' + c.segments.map((s) => `${s.start[0]},${s.start[1]}`).join('L') + 'Z').join('');
  };
  const name = { treatment: 'treatments', height: 'relief heights', fondant: 'Fondant Transfer Map' }[mode];
  return (<>
    <svg width="100%" height="220" viewBox={`${min[0] - pad} ${-max[1] - pad} ${max[0] - min[0] + 2 * pad} ${max[1] - min[1] + 2 * pad}`} aria-label={`Relief artwork, readable side: ${name}`} role="img">
      <g transform="scale(1,-1)">
        {tree.children.map((f) => {
          const on = selected.includes(f.key) || f.children.some((c) => selected.includes(c.key) || c.children.some((s) => selected.includes(s.key)));
          const p = paint.get(f.key);
          return <path key={f.key} data-entity={f.key} d={path(f.key)} fillRule="evenodd" vectorEffect="non-scaling-stroke"
            fill={!p ? 'none' : p.fill} fillOpacity={p?.fillOpacity ?? 0}
            stroke={on ? SELECTED : !p ? '#8a94a6' : p.outline ?? 'none'} strokeWidth={on ? 2.5 : 1} strokeDasharray={!p ? '3 2' : undefined}
            style={{ cursor: 'pointer' }} onClick={(e) => onPick(f.key, e)}><title>{f.label}{p ? ` · ${p.detail}` : ' · excluded'}</title></path>;
        })}
        {corners.length > 0 && <path data-testid="draft-conflicts" pointerEvents="none" stroke="#c42121" strokeWidth={2}
          vectorEffect="non-scaling-stroke" fill="none" d={corners.map(([x,y]) => {
            const r = pad / 3;
            return `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
          }).join(' ')} />}
        {spots.length > 0 && <path data-testid="clean-spots" pointerEvents="none" stroke="#b45309" strokeWidth={2} strokeDasharray="2 1"
          vectorEffect="non-scaling-stroke" fill="none" d={spots.map(([x, y]) => {
            const r = pad / 2.5;
            return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
          }).join(' ')} />}
      </g>
    </svg>
    <ul className="relief-legend" aria-label="Legend">
      {legend.map((l) => <li key={l.label}><span className="swatch" style={l.outline ? { border: '1px solid #1d2330' } : { background: l.swatch, border: '1px solid rgba(0,0,0,0.25)' }} /> {l.label}</li>)}
      <li><span className="swatch" style={{ border: '1px dashed #8a94a6' }} /> Excluded</li>
      <li><span className="swatch" style={{ border: `2px solid ${SELECTED}` }} /> Selected</li>
      {spots.length > 0 && <li><span className="swatch" style={{ border: '2px dashed #b45309', borderRadius: '50%' }} /> Outline changes</li>}
    </ul>
    {mode === 'height' && <p className="hint">Crown height above the backing per feature; hollow features show their rim, with the cavity floor at the backing.</p>}
    {mode === 'fondant' && <p className="hint">Fondant colour of each transfer cavity; lines without fondant are outlined. A decorating plan, not a prediction of fill or transfer.</p>}
  </>);
}

function TreeList({ tree, selected, onPick }: { tree: ArtworkTreeNode; selected: readonly string[]; onPick: (k: string, e: MouseEvent) => void }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const item = (n: ArtworkTreeNode, depth: number) => {
    // Very long segment lists stay collapsed; select those segments in the view instead.
    const expandable = n.children.length > 0 && n.children.length <= 500;
    const isOpen = open.has(n.key);
    return <li key={n.key} role="treeitem" aria-selected={selected.includes(n.key)} aria-expanded={expandable ? isOpen : undefined}>
      <div className={`tree-row${selected.includes(n.key) ? ' selected' : ''}`} style={{ paddingLeft: depth * 12 }}>
        {expandable ? <button type="button" className="link" aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={() => setOpen((s) => { const t = new Set(s); if (t.has(n.key)) t.delete(n.key); else t.add(n.key); return t; })}>{isOpen ? '▾' : '▸'}</button> : <span style={{ width: 12, display: 'inline-block' }} />}
        <button type="button" className="link" data-entity={n.key} onClick={(e) => onPick(n.key, e)}>
          {n.source?.colour && <span className="swatch" style={{ backgroundColor: n.source.colour, width: 10, height: 10 }} />} {n.label}
          {n.excluded ? ' · excluded' : ''}{n.locked ? ' · locked' : ''}{n.kind === 'feature' ? ` · ${n.areaMm2.toFixed(1)} mm²` : ''}
        </button>
      </div>
      {expandable && isOpen && <ul role="group">{n.children.map((c) => item(c, depth + 1))}</ul>}
    </li>;
  };
  return <ul className="relief-tree" role="tree" aria-label="Relief artwork tree" aria-multiselectable="true">{tree.children.map((n) => item(n, 0))}</ul>;
}
