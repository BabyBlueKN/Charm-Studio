/**
 * Relief artwork editor (experimental, hidden behind `?relief`). Converts a picture offline into a
 * versioned relief draft, selects artwork by entity, outline, colour, treatment, size, label or
 * glyph, and edits treatments, exclusion and locks. Every edit goes through the shared revisioned
 * relief command; geometry feedback comes from the kernel's relief preview. The draft is not part
 * of the scene and is never exported, so nothing here changes a manufactured part.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { contourDefaults, reliefTargets, stampDefaults } from '@charm-studio/defaults';
import { applyRelief, type ReliefArtwork, type ReliefPreview } from '@charm-studio/document';
import { docStore, kernel, toast, useApp } from '../state/app';
import {
  assignTreatment, buildReliefTree, fillHoles, mergeEntities, commitRelief, emptySelection, extendTo, flatten, prune, selectGlyph, selectionCommands, selectOnly,
  selectSameColour, selectSameLabel, selectTooThin, selectSameTreatment, selectSimilarSize, setExcluded, setLocked, toggle, type ArtworkSelection, type ArtworkTreeNode,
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

const MODE_FILL: Record<string, string> = { raised: '#4f8cff', hollow: '#f2994a', recessed: '#9b51e0' };
/** Selection outline: distinct from every treatment fill and from the excluded grey. */
const SELECTED = '#d6336c';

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
  const [longest, setLongest] = useState(defaultConversionOptions().longestMm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [merge, setMerge] = useState<number[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => () => client.current?.dispose(), []);
  const run = async <T,>(f: () => Promise<T>) => {
    setBusy(true); setError(null);
    try { return await f(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); return null; } finally { setBusy(false); }
  };
  const resegment = (t = turns, m = mirror) => run(async () => {
    const s = await client.current!.segment(t, m, { ...defaultSegmentOptions(), colours, background });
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
    setSeg(null); setTurns(0); setMirror(false);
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
    const reply = commitRelief(docStore, base, r.artwork);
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
        <button type="button" disabled={busy} onClick={() => { const t = (turns + 1) % 4; setTurns(t); void resegment(t, mirror); }}>Rotate 90°</button>
        <label><input type="checkbox" checked={mirror} disabled={busy} onChange={(e) => { setMirror(e.target.checked); void resegment(turns, e.target.checked); }} /> Mirror</label>
      </div>}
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
          <label>Longest side <input type="number" min={5} max={300} step={1} value={longest} onChange={(e) => setLongest(Number(e.target.value) || longest)} style={{ width: 60 }} /> mm</label>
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
  if (!rows.length) return null;
  const labels = new Map(tree.children.map(f => [f.key,f.label]));
  const min = rows.reduce((m,r) => Math.min(m,r.actualDeg), Infinity);
  const max = rows.reduce((m,r) => Math.max(m,r.actualDeg), 0);
  return <div data-testid="draft-review">
    <p role="status">Review required · {rows.length} wall facets differ from nominal · {min.toPrecision(4)}° to {max.toPrecision(4)}°.</p>
    {result.otherRootGapMm !== undefined && <p>Closest gap between separate roots {result.otherRootGapMm.toFixed(4)} mm.</p>}
    <p className="hint">Very shallow walls may not release. Internal channels, minimum printable widths and slicing still need verification.</p>
    <details><summary>Inspect wall angles</summary>
      <button type="button" disabled={!page} onClick={() => setPage(page-1)}>Previous</button>
      <button type="button" disabled={start+25>=rows.length} onClick={() => setPage(page+1)}>Next</button>
      <ol start={start+1}>{rows.slice(start,start+25).map(r => <li key={r.entityId+'-'+r.face}>
        {labels.get(r.entityId) ?? r.entityId} · face {r.face+1} · X {r.at[0].toFixed(3)}, Y {r.at[1].toFixed(3)} mm · {r.actualDeg.toPrecision(6)}° (target {r.nominalDeg}°) · {r.reason}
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
  const marks = checked?.draftReview?.map(r => r.at) ?? [];
  return <div data-testid="trace-proposal">
    <h3>Review trace cleanup</h3>
    <p>Trace tolerance {contourDefaults.simplifyMm} mm. Transfer outlines are inset where their drafted walls need clearance. Only the proposal has been recalculated.</p>
    <label><input type="checkbox" checked={before} onChange={e=>setBefore(e.target.checked)} /> Show original</label>
    <ReliefView tree={tree} draft={shown} selected={[]} corners={before ? [] : marks} onPick={()=>setBefore(!before)} />
    <details open><summary>{proposal.changes.length} outline changes</summary>
      {proposal.changes.map(c => <p className="hint" key={c.id}>{tree.children.find(e=>e.key===c.id)?.label ?? c.id} · {c.inset ? 'inset' : 'simplified'} · {c.before.toFixed(2)} → {c.after.toFixed(2)} mm²</p>)}
    </details>
    {!checked ? <p role="status">Checking proposed solid…</p> : checked.issues.length ?
      <p role="alert">{checked.issues.map(i=>i.message).join(' ')}</p> : <>
        <p data-testid="proposed-solid">{checked.contacts.length} features · {checked.volumeMm3?.toFixed(2)} mm³ · preview only</p>
        <DraftReview result={checked} tree={tree} />
      </>}
    <button type="button" onClick={cancel}>Discard proposal</button>
    <button type="button" disabled={before || !checked?.volumeMm3 || !!checked.issues.length} onClick={accept}>Apply to draft</button>
  </div>;
}

function DraftEditor({ draft }: { draft: ReliefArtwork }) {
  const tree = useMemo(() => buildReliefTree(draft), [draft]);
  const [sel, setSel] = useState<ArtworkSelection>(emptySelection);
  // Selections follow the document: keys that no longer exist (undo, removal) drop out.
  const live = prune(tree, sel);
  const [treatment, setTreatment] = useState(draft.treatments[0]?.id ?? '');
  const [bridge, setBridge] = useState(0.6);
  const [inspection, setInspection] = useState<{ draft: ReliefArtwork; id: string }>();
  const single = live.keys.length === 1 ? draft.entities.find(e => !e.excluded && e.id === live.keys[0]) : undefined;
  const isolated = inspection?.draft === draft && inspection.id === single?.id ? single : undefined;
  useEffect(() => { if (!isolated && inspection) setInspection(undefined); }, [isolated, inspection]);
  const checked = useMemo(() => isolated ? { ...draft, entities: [isolated] } : draft, [draft, isolated]);
  const active = new Set(checked.entities.filter(e => !e.excluded).map(e => e.treatmentId));
  // Reinforcement runs the shared thickening engine in a worker; the edit is committed against the
  // revision captured when it started, so a document changed meanwhile refuses it as stale.
  const worker = useRef<ImagingClient | null>(null);
  useEffect(() => () => worker.current?.dispose(), []);
  const [proposal,setProposal] = useState<TraceProposal>();
  const [preparing,setPreparing] = useState(false);
  const [review,setReview] = useState(false);
  const prepare = async () => {
    const { project,revision } = docStore;
    setPreparing(true);
    try {
      worker.current ??= new ImagingClient();
      const result = await worker.current.prepareTrace(draft);
      if (result && docStore.project.id === project.id && docStore.revision === revision)
        setProposal({...result,projectId:project.id,revision});
    } catch (err) { toast(err instanceof Error ? err.message : String(err),'error'); }
    finally { setPreparing(false); }
  };
  const [reinforcing, setReinforcing] = useState(false);
  const reinforce = async () => {
    const base = { projectId: docStore.project.id, revision: docStore.revision };
    setReinforcing(true);
    try {
      worker.current ??= new ImagingClient();
      const r = await worker.current.reinforce(draft, [...live.keys], { minWidthMm: minCrownMm, minGapMm: contourDefaults.minGapMm, stepMm: contourDefaults.thickenStepMm, longestMm: draftLongest(draft) });
      if (!r) return;
      const reply = commitRelief(docStore, base, r.artwork);
      if (reply.issues.length) toast(reply.issues.map((i) => i.message).join(' '), 'error');
      else toast(`Reinforced to ${minCrownMm} mm crowns: ${r.addedAreaMm2.toFixed(2)} mm² added in ${(r.ms / 1000).toFixed(1)} s.`
        + (r.remainingThinMm2 > 0.005 ? ` ${r.remainingThinMm2.toFixed(2)} mm² stays thinner where a gap or counter is kept open.` : ''), 'success', 8000);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
    finally { setReinforcing(false); }
  };
  const tallest = Math.max(0, ...draft.treatments.map(t => !active.has(t.id) || t.mode === 'recessed' ? 0 : t.heightMm));
  const [requested, setPress] = useState<number>();
  const press = requested === undefined
    ? (tallest > reliefTargets.travelMm ? reliefTargets.travelMm : tallest / 2)
    : Math.min(requested,tallest);
  const preview = useReliefPreview(checked, press, review);
  const commands = selectionCommands(tree, live, false);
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
    return <button type="button" disabled={!c?.enabled || (id === 'reinforce' && reinforcing)} title={c?.reason} onClick={run}>{label}</button>;
  };

  if (proposal && proposal.projectId === docStore.project.id && proposal.revision === docStore.revision)
    return <TraceReview proposal={proposal} original={draft} pressMm={press} cancel={()=>setProposal(undefined)}
      accept={()=>{
        const result = commitRelief(docStore,proposal,proposal.artwork);
        if (result.issues.length) toast(result.issues.map(i=>i.message).join(' '),'error');
        else { setReview(true); setProposal(undefined); }
      }} />;
  return (
    <div className="relief-editor" onKeyDown={(e) => { if (e.key === 'Escape') setSel(emptySelection); }}>
      <ReliefView corners={preview && preview !== 'pending' ? preview.issues.flatMap(i => i.corners ?? []) : []} tree={tree} draft={draft} selected={live.keys} onPick={click} />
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
      {live.keys.length > 0 && <div className="row wrap" aria-label="Edit selection">
        <select aria-label="Treatment" value={treatment} onChange={(e) => setTreatment(e.target.value)}>
          {draft.treatments.map((t) => <option key={t.id} value={t.id}>{t.mode} {t.heightMm} mm, {t.draftDeg}°{t.mode === 'hollow' ? `, rim ${t.crownMm} mm` : ''}{t.transfer ? `, fill ${t.transfer.colour}` : ''}</option>)}
        </select>
        {btn('assignTreatment', 'Apply', () => edit(() => assignTreatment(draft, live.keys, treatment), 'Treatment applied'))}
        {btn('exclude', 'Exclude', () => edit(() => setExcluded(draft, live.keys, true), 'Excluded'))}
        {btn('restore', 'Restore', () => edit(() => setExcluded(draft, live.keys, false), 'Restored'))}
        {btn('fillHoles', 'Fill holes', () => edit(() => fillHoles(draft, live.keys), 'Holes filled'))}
        {btn('merge', 'Merge', () => edit(() => mergeEntities(draft, live.keys, bridge), 'Merged'))}
        <label title="Merge closes gaps up to this width between the selected features">bridging <input type="number" aria-label="Merge bridges gaps up to (mm)" min={0} max={5} step={0.1} value={bridge}
          onChange={(e) => setBridge(Math.max(0, Math.min(5, Number(e.target.value) || 0)))} style={{ width: 48 }} /> mm</label>
        {btn('reinforce', reinforcing ? 'Reinforcing…' : 'Reinforce', () => void reinforce())}
        {btn('lock', 'Lock', () => edit(() => setLocked(draft, live.keys, true), 'Locked'))}
        {btn('unlock', 'Unlock', () => edit(() => setLocked(draft, live.keys, false), 'Unlocked'))}
      </div>}
      {!isolated && <button type="button" disabled={preparing || reinforcing} onClick={()=>void prepare()}>Review trace cleanup</button>}
      <label><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)} /> Inspect local draft changes</label>
      <TreeList tree={tree} selected={live.keys} onPick={click} />
      <h3 className="panel-subtitle">Pressing check (geometric)</h3>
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
function ReliefView({ corners, tree, draft, selected, onPick }: { corners: [number, number][]; tree: ArtworkTreeNode; draft: ReliefArtwork; selected: readonly string[]; onPick: (k: string, e: MouseEvent) => void }) {
  const modes = new Map(draft.treatments.map((t) => [t.id, t.mode]));
  const { min, max } = tree.bounds, pad = Math.max(1, (max[0] - min[0]) * 0.03);
  const path = (id: string) => {
    const e = draft.entities.find((x) => x.id === id)!;
    return [e.outer, ...e.holes].map((c) => 'M' + c.segments.map((s) => `${s.start[0]},${s.start[1]}`).join('L') + 'Z').join('');
  };
  return (<>
    <svg width="100%" height="220" viewBox={`${min[0] - pad} ${-max[1] - pad} ${max[0] - min[0] + 2 * pad} ${max[1] - min[1] + 2 * pad}`} aria-label="Relief artwork, readable side" role="img">
      <g transform="scale(1,-1)">
        {tree.children.map((f) => {
          const on = selected.includes(f.key) || f.children.some((c) => selected.includes(c.key) || c.children.some((s) => selected.includes(s.key)));
          return <path key={f.key} data-entity={f.key} d={path(f.key)} fillRule="evenodd" vectorEffect="non-scaling-stroke"
            fill={f.excluded ? 'none' : MODE_FILL[modes.get(f.treatmentId!) ?? 'raised']} fillOpacity={0.75}
            stroke={on ? SELECTED : f.excluded ? '#8a94a6' : 'none'} strokeWidth={on ? 2.5 : 1} strokeDasharray={f.excluded ? '3 2' : undefined}
            style={{ cursor: 'pointer' }} onClick={(e) => onPick(f.key, e)}><title>{f.label}</title></path>;
        })}
        {corners.length > 0 && <path data-testid="draft-conflicts" pointerEvents="none" stroke="#c42121" strokeWidth={2}
          vectorEffect="non-scaling-stroke" fill="none" d={corners.map(([x,y]) => {
            const r = pad / 3;
            return `M${x-r} ${y}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0`;
          }).join(' ')} />}
      </g>
    </svg>
    <ul className="relief-legend" aria-label="Legend">
      <li><span className="swatch" style={{ background: MODE_FILL.raised }} /> Raised</li>
      <li><span className="swatch" style={{ background: MODE_FILL.hollow }} /> Hollow transfer</li>
      <li><span className="swatch" style={{ background: MODE_FILL.recessed }} /> Recessed</li>
      <li><span className="swatch" style={{ border: '1px dashed #8a94a6' }} /> Excluded</li>
      <li><span className="swatch" style={{ border: `2px solid ${SELECTED}` }} /> Selected</li>
    </ul>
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
