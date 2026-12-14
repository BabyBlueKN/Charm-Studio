/**
 * Add text and shapes to any relief draft (traced picture, SVG, text or shape-derived). Letters
 * come from the shared typography engine in the text worker, shapes from the shared contours
 * shapes. Additions are new features: approved artwork is never resized, and locked features stay
 * as they are. Each addition is one undoable, revisioned relief edit.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { COOKIE_SHAPES, type CookieShape, type Region } from '@charm-studio/contours';
import { contourDefaults, stampDefaults, textDefaults } from '@charm-studio/defaults';
import type { ReliefArtwork, TextSpec } from '@charm-studio/document';
import { defaultTextStyle, type CurveMode, type TextArtwork, type TextSettings } from '@charm-studio/typography';
import { additionWarnings, addShape, addText, draftCentre, placed, placedRun, replaceTextRun, shapeRegions, textRun, type Added, type Placement } from '../editor/compose';
import { commitRelief } from '../editor/artworkTree';
import { useReliefView } from '../editor/reliefView';
import { fonts, type FontEntry } from '../text/fonts';
import { docStore, toast } from '../state/app';

const num = (v: string, lo: number, hi: number, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};

export function ComposePanel({ draft, selected = [] }: { draft: ReliefArtwork; selected?: readonly string[] }) {
  const [kind, setKind] = useState<'text' | 'shape'>('text');
  // Editing: the selection is (part of) exactly one editable text run.
  const runIds = new Set(draft.entities.filter((e) => selected.includes(e.id)).map((e) => e.text?.runId ?? ''));
  const runId = runIds.size === 1 && !runIds.has('') ? [...runIds][0]! : undefined;
  const run = useMemo(() => (runId ? textRun(draft, runId) : []), [draft, runId]);
  const meta = run[0]?.text;
  const [addNew, setAddNew] = useState(false);
  const editing = meta && !addNew ? meta : undefined;
  useEffect(() => { setAddNew(false); }, [runId]);
  const others = useMemo(() => (runId ? { ...draft, entities: draft.entities.filter((e) => e.text?.runId !== runId) } : draft), [draft, runId]);
  const warnEdit = useCallback((regions: Region[]) => (meta ? additionWarnings(others, placedRun(regions, meta), run[0]!.treatmentId,
    stampDefaults.debossing.minTopWidthMm, contourDefaults.minGapMm) : []), [others, meta, run]);
  const raised = draft.treatments.find((t) => t.mode === 'raised' && !t.transfer) ?? draft.treatments[0];
  const [treatment, setTreatment] = useState(raised?.id ?? '');
  const treatmentId = draft.treatments.some((t) => t.id === treatment) ? treatment : raised?.id ?? '';
  const [dx, setDx] = useState(0), [dy, setDy] = useState(0), [rot, setRot] = useState(0);
  const centre = useMemo(() => draftCentre(draft), [draft]);
  const at: Placement = { centre: [centre[0] + dx, centre[1] + dy], rotateDeg: rot };
  // Manufacturing pre-check of the candidate at its placement (the kernel check remains the authority).
  const warn = useCallback((regions: Region[]) => additionWarnings(draft, placed(regions, { centre: [centre[0] + dx, centre[1] + dy], rotateDeg: rot }), treatmentId,
    stampDefaults.debossing.minTopWidthMm, contourDefaults.minGapMm), [draft, centre, dx, dy, rot, treatmentId]);

  const commit = (r: Added, label: string) => {
    const reply = commitRelief(docStore, { projectId: docStore.project.id, revision: docStore.revision }, r.artwork);
    if (reply.issues.length) { toast(reply.issues.map((i) => i.message).join(' '), 'error'); return; }
    useReliefView.setState({ selection: { keys: r.ids, anchor: r.ids[0] ?? null } });
    toast(label, 'success', 4000);
  };

  return (
    <details className="compose" data-testid="compose">
      <summary>Add text or shape</summary>
      <div className="row" role="radiogroup" aria-label="Add">
        <label className="row"><input type="radio" name="compose-kind" checked={kind === 'text'} onChange={() => setKind('text')} />Text</label>
        <label className="row"><input type="radio" name="compose-kind" checked={kind === 'shape'} onChange={() => setKind('shape')} />Shape</label>
      </div>
      {kind === 'text' && meta && <p className="hint" data-testid="text-edit-mode">{editing
        ? <>Editing the selected text. It keeps its place; use Transform to move it. <button type="button" className="link" onClick={() => setAddNew(true)}>Add new text instead</button></>
        : <>Adding new text. <button type="button" className="link" onClick={() => setAddNew(false)}>Edit the selected text</button></>}</p>}
      {kind === 'text' && editing ? <TextForm key={runId} initial={editing.spec} action="Update text" warn={warnEdit} onAdd={(t, n, spec) => {
        try {
          if (run.some((e) => e.locked)) throw new Error('Part of this text is locked; unlock it first');
          commit(replaceTextRun(draft, runId!, t, spec), `Updated the text to "${n}" (${t.widthMm.toFixed(1)} × ${t.heightMm.toFixed(1)} mm). Undo restores the previous text`);
        } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
      }} />
        : kind === 'text' ? <TextForm key="new" action="Add text" warn={warn} onAdd={(t, n, spec) => { try { commit(addText(draft, t, at, treatmentId, spec), `Added "${n}" (${t.widthMm.toFixed(1)} × ${t.heightMm.toFixed(1)} mm)`); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } }} />
        : <ShapeForm warn={warn} onAdd={(o) => { try { commit(addShape(draft, o, at, treatmentId), `Added ${o.label.toLowerCase()} (${o.widthMm} × ${o.heightMm} mm)`); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } }} />}
      {!(kind === 'text' && editing) && <fieldset className="row wrap">
        <legend>Placement (from the design centre)</legend>
        <label>X <input type="number" aria-label="Offset X (mm)" step={0.5} value={dx} onChange={(e) => setDx(num(e.target.value, -200, 200, dx))} style={{ width: 56 }} /> mm</label>
        <label>Y <input type="number" aria-label="Offset Y (mm)" step={0.5} value={dy} onChange={(e) => setDy(num(e.target.value, -200, 200, dy))} style={{ width: 56 }} /> mm</label>
        <label>Rotate <input type="number" aria-label="Rotation (degrees)" step={5} value={rot} onChange={(e) => setRot(num(e.target.value, -360, 360, rot))} style={{ width: 56 }} />°</label>
        <select aria-label="Treatment for new artwork" value={treatmentId} onChange={(e) => setTreatment(e.target.value)}>
          {draft.treatments.map((t) => <option key={t.id} value={t.id}>{t.mode} {t.heightMm} mm{t.transfer ? `, fill ${t.transfer.colour}` : ''}</option>)}
        </select>
      </fieldset>}
    </details>
  );
}

function TextForm({ onAdd, warn, initial, action }: {
  onAdd: (t: TextArtwork, content: string, spec: TextSpec) => void; warn: (r: Region[]) => string[]; initial?: TextSpec; action: string;
}) {
  const base = initial ?? { ...defaultTextStyle(), content: '', fontId: textDefaults.defaultFontId as string, fontName: '',
    thicken: { enabled: false, minStrokeMm: stampDefaults.debossing.minTopWidthMm, minGapMm: contourDefaults.minGapMm } };
  const [list, setList] = useState<FontEntry[]>([]);
  const [fontId, setFontId] = useState<string>(base.fontId);
  const [content, setContent] = useState(base.content);
  const [cap, setCap] = useState(initial ? base.capHeightMm : 6);
  const [spacing, setSpacing] = useState(base.letterSpacingMm);
  const [kerning, setKerning] = useState(base.kerning);
  const [bold, setBold] = useState(base.boldMm);
  const [curve, setCurve] = useState<CurveMode>(base.curve.mode);
  const [radius, setRadius] = useState<number>(base.curve.radiusMm ?? textDefaults.curveRadiusMm);
  const [thicken, setThicken] = useState(base.thicken.enabled);
  const [result, setResult] = useState<{ key: string; art: TextArtwork & { stage: 'layout' | 'final' } } | { key: string; error: string }>();
  const [gaps, setGaps] = useState<string[]>([]);
  useEffect(() => { void fonts().list().then(setList).catch(() => setList([])); }, []);
  useEffect(() => { void fonts().ensure(fontId).then((r) => setGaps(r.vietnameseGaps)).catch(() => setGaps([])); }, [fontId]);

  // Settings the form does not expose (line spacing, alignment, italic…) keep their stored values.
  const style = useMemo(() => { const { content: _c, fontId: _f, fontName: _n, thicken: _t, ...rest } = base; return rest; }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const settings = useMemo<TextSettings>(() => ({
    ...style, content, capHeightMm: cap, letterSpacingMm: spacing, kerning, boldMm: bold,
    curve: { ...style.curve, mode: curve, radiusMm: radius },
    thicken: { enabled: thicken, minStrokeMm: stampDefaults.debossing.minTopWidthMm, minGapMm: contourDefaults.minGapMm },
  }), [style, content, cap, spacing, kerning, bold, curve, radius, thicken]);
  const fontName = list.find((f) => f.id === fontId)?.name ?? (fontId === base.fontId ? base.fontName : fontId);
  const key = JSON.stringify([fontId, settings]);
  useEffect(() => {
    if (!content.trim()) return;
    const t = setTimeout(() => fonts().generate(fontId, settings, (art) => setResult({ key, art }), (e) => setResult({ key, error: e instanceof Error ? e.message : String(e) })), 200);
    return () => clearTimeout(t);
  }, [key, fontId, settings, content]);
  const current = result?.key === key && content.trim() ? result : undefined;
  const art = current && 'art' in current ? current.art : undefined;
  const warnings = useMemo(() => (art?.stage === 'final' ? warn(art.regions) : []), [art, warn]);

  return <>
    <label className="field">Text
      <textarea aria-label="Text to add" rows={2} maxLength={200} value={content} onChange={(e) => setContent(e.target.value)} placeholder="e.g. Bé Na" />
    </label>
    <div className="row wrap">
      <select aria-label="Font" value={fontId} onChange={(e) => setFontId(e.target.value)}>
        {list.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      <label className="file-button">Import font…<input type="file" accept=".ttf,.otf,font/ttf,font/otf" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void fonts().import(f).then(({ entry }) => { setList((l) => [...l.filter((x) => x.id !== entry.id), entry]); setFontId(entry.id); toast(`Imported ${entry.name}; kept in this browser only.`, 'success'); })
          .catch((x) => toast(x instanceof Error ? x.message : String(x), 'error'));
      }} /></label>
    </div>
    <p className="font-preview" aria-hidden="true" style={{ fontFamily: `${fonts().previewFamily(fontId)}, sans-serif` }}>{content || 'Chúc mừng sinh nhật'}</p>
    {gaps.length > 0 && <p className="hint">This font has no letters for {gaps.length} Vietnamese characters (for example {gaps.slice(0, 5).join(' ')}); they would be left out.</p>}
    <div className="row wrap">
      <label>Letter height <input type="number" aria-label="Capital letter height (mm)" min={1} max={100} step={0.5} value={cap} onChange={(e) => setCap(num(e.target.value, 1, 100, cap))} style={{ width: 52 }} /> mm</label>
      <label>Tracking <input type="number" aria-label="Letter spacing (mm)" min={-5} max={20} step={0.1} value={spacing} onChange={(e) => setSpacing(num(e.target.value, -5, 20, spacing))} style={{ width: 52 }} /> mm</label>
      <label className="row"><input type="checkbox" checked={kerning} onChange={(e) => setKerning(e.target.checked)} />Kerning</label>
      <label>Bold <input type="number" aria-label="Boldness (mm)" min={0} max={2} step={0.05} value={bold} onChange={(e) => setBold(num(e.target.value, 0, 2, bold))} style={{ width: 52 }} /> mm</label>
      <select aria-label="Curve" value={curve} onChange={(e) => setCurve(e.target.value as CurveMode)}>
        <option value="none">Straight</option><option value="arc">Arc</option><option value="circle">Circle</option>
      </select>
      {curve !== 'none' && <label>radius <input type="number" aria-label="Curve radius (mm)" min={5} max={500} step={1} value={radius} onChange={(e) => setRadius(num(e.target.value, 5, 500, radius))} style={{ width: 52 }} /> mm</label>}
      <label className="row" title={`Thicken strokes thinner than ${stampDefaults.debossing.minTopWidthMm} mm (may fill small counters on script fonts)`}>
        <input type="checkbox" checked={thicken} onChange={(e) => setThicken(e.target.checked)} />Reinforce thin strokes</label>
    </div>
    <p className="hint" role="status">
      {!content.trim() ? 'Type the text to add.'
        : current && 'error' in current ? current.error
        : art ? `${art.widthMm.toFixed(1)} × ${art.heightMm.toFixed(1)} mm, ${art.regions.length} pieces${art.stage === 'layout' ? ' · checking strokes…' : ''}.`
        : 'Shaping…'}
    </p>
    {art?.stage === 'final' && art.notes.filter((n) => n.code !== 'text-thin-strokes').length > 0 && <ul className="hint">{art.notes.filter((n) => n.code !== 'text-thin-strokes').map((n, i) => <li key={i}>{n.message}</li>)}</ul>}
    <Warnings list={warnings} />
    <button type="button" disabled={!art || art.stage !== 'final' || !art.regions.length} onClick={() => art && onAdd(art, content.trim().slice(0, 40), { ...settings, fontId, fontName })}>{action}</button>
  </>;
}

function ShapeForm({ onAdd, warn }: { onAdd: (o: { shape: CookieShape; label: string; widthMm: number; heightMm: number; strokeMm: number }) => void; warn: (r: Region[]) => string[] }) {
  const [shape, setShape] = useState<CookieShape>('heart');
  const info = COOKIE_SHAPES.find((s) => s.id === shape)!;
  const [w, setW] = useState(10);
  const [stroke, setStroke] = useState(0);
  const h = Math.round((w / info.aspect) * 10) / 10;
  const warnings = useMemo(() => {
    try { return warn(shapeRegions({ shape, label: info.label, widthMm: w, heightMm: h, strokeMm: stroke })); } catch (e) { return [e instanceof Error ? e.message : String(e)]; }
  }, [warn, shape, info.label, w, h, stroke]);
  return <>
    <div className="row wrap">
      <select aria-label="Shape type" value={shape} onChange={(e) => setShape(e.target.value as CookieShape)}>
        {COOKIE_SHAPES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      </select>
      <label>Width <input type="number" aria-label="Shape width (mm)" min={1} max={200} step={0.5} value={w} onChange={(e) => setW(num(e.target.value, 1, 200, w))} style={{ width: 52 }} /> mm</label>
      <span className="hint">height {h} mm</span>
      <label>Outline <input type="number" aria-label="Outline width (mm, 0 = filled)" min={0} max={20} step={0.1} value={stroke} onChange={(e) => setStroke(num(e.target.value, 0, 20, stroke))} style={{ width: 52 }} /> mm</label>
    </div>
    <Warnings list={warnings} />
    <button type="button" onClick={() => onAdd({ shape, label: info.label, widthMm: w, heightMm: h, strokeMm: stroke })}>Add shape</button>
  </>;
}

function Warnings({ list }: { list: string[] }) {
  if (!list.length) return <p className="hint compose-ok" data-testid="compose-warnings">No spacing or stroke warnings at this size and place.</p>;
  return <ul className="compose-warnings" data-testid="compose-warnings" aria-label="Manufacturing warnings">{list.map((m) => <li key={m}>{m}</li>)}</ul>;
}
