/**
 * Text tool (spec §12): write text, pick a font (bundled or imported) with live previews, format
 * it, curve it, and add it as extruded text or as a text stamp with a cutter. Also edits existing
 * text objects and text stamps. Shaping and outline generation run in the text worker.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Cookie, Trash2, Type, Upload, X } from 'lucide-react';
import { stampDefaults, textDefaults } from '@charm-studio/defaults';
import { BACKING_SHAPE_NAMES, commands, defaultCutterSettings, defaultTextSpec, stampSettingsForMount, type BackingSettings, type StampMode, type TextSpec } from '@charm-studio/document';
import type { Issue, Region } from '@charm-studio/contours';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { fonts, type FontEntry } from '../text/fonts';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { dialogFocus } from './dialogFocus';
import { START_TITLE, StudioTabs } from './StudioTabs';
import { SetParts } from './SetParts';
import { useSimple } from '../state/uiMode';
import { mountOf } from './artworkImport';
import { useCookieOutline } from './cookiePreview';
import { plainNotes } from './plainIssues';
import { CookieLegend, CookiePicture, HiddenSettings, LETTER_SIZES, MoreOptions, PlainNotes, SizePicker, YouGet, boundsOfRegions } from './StartParts';

type Create = 'text' | StampMode;

interface Generated {
  regions: Region[];
  notes: Issue[];
  widthMm: number;
  heightMm: number;
  ms: number;
  thinnestMm: number | null;
  suggestCapHeightMm: number | null;
  /** 'layout' = shaped letters before stroke thickening; 'final' = what will be built. */
  stage: 'layout' | 'final';
}

function TextPreview({ g, family, empty }: { g: Generated | null; family: string; empty: string }) {
  if (!g || !g.regions.length) return <p className="hint text-preview-empty" style={{ fontFamily: family }}>{empty}</p>;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of g.regions)
    for (const [x, y] of r.outer) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  const pad = Math.max(maxX - minX, maxY - minY) * 0.04 + 0.5;
  const d = g.regions
    .flatMap((r) => [r.outer, ...r.holes])
    .map((ring) => ring.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)},${(-y).toFixed(3)}`).join('') + 'Z')
    .join('');
  return (
    <svg className="text-preview" viewBox={`${minX - pad} ${-maxY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`} role="img" aria-label="Text outline preview" data-testid="text-preview">
      <path d={d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** Pick an own font file. The note about where it is kept and its licence is always with the button. */
function FontImport({ onImported }: { onImported: (f: FontEntry) => void }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = async (file: File) => {
    setBusy(true);
    try {
      const { entry, report } = await fonts().import(file);
      onImported(entry);
      toast(
        report.vietnameseGaps.length
          ? `${entry.name} added. It cannot draw ${report.vietnameseGaps.length} Vietnamese letter${report.vietnameseGaps.length === 1 ? '' : 's'} (for example ${report.vietnameseGaps.slice(0, 5).join(' ')}).`
          : `${entry.name} added; it covers every Vietnamese letter.`,
        report.vietnameseGaps.length ? 'warning' : 'success',
        7000,
      );
    } catch (e) {
      toast(`Font import: ${e instanceof Error ? e.message : String(e)}`, 'error', 7000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <input ref={fileRef} type="file" accept=".ttf,.otf,font/ttf,font/otf" hidden data-testid="font-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
      <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()} data-testid="font-import">
        <Upload size={14} /> {busy ? 'Reading font…' : 'Add your own font (TTF or OTF)'}
      </button>
      <p className="hint">Your fonts stay in this browser and are never copied into project or export files. Check that the font's licence allows your use.</p>
    </>
  );
}

function FontPicker({ list, value, sample, onPick, onImported, onRemoved }: { /** Simple mode: the words shown in each font. */ sample?: string;  list: FontEntry[]; value: string; onPick: (f: FontEntry) => void; onImported: (f: FontEntry) => void; onRemoved: (id: string) => void }) {
  const [q, setQ] = useState('');
  const simple = sample !== undefined;
  const shown = list.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="font-picker">
      {(!simple || list.length > 8) && <input className="text-input" type="search" placeholder="Search fonts" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Search fonts" data-testid="font-search" />}
      {shown.length > 0 && <ul className="font-list" role="listbox" aria-label="Fonts">
        {shown.map((f) => (
          <li key={f.id} role="option" aria-selected={f.id === value} className={f.id === value ? 'on' : ''} data-testid={`font-${f.id}`} onClick={() => onPick(f)}>
            <span className="font-sample" style={{ fontFamily: `${fonts().previewFamily(f.id)}, sans-serif` }}>{simple ? sample || f.name : `${f.name} · Bánh quy`}</span>
            <span className="font-meta" title={f.license}>
              {simple ? f.name : f.source === 'bundled' ? (f.id === textDefaults.defaultFontId ? 'default' : 'bundled') : 'imported'}
              {simple && f.id === value && <Check size={16} aria-hidden />}
              {f.source === 'user' && (
                <button
                  type="button"
                  className="icon-btn tiny"
                  aria-label={`Remove ${f.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void fonts().remove(f.id).then(() => onRemoved(f.id));
                  }}
                >
                  <Trash2 size={12} />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>}
      {/* Outside the listbox: a listbox may only contain options. */}
      {shown.length === 0 && <p className="hint font-list-empty">{q ? `No font matches “${q}”.` : 'Loading fonts…'}</p>}
      {!simple && <FontImport onImported={onImported} />}
    </div>
  );
}

export function TextEditorDialog() {
  const target = useApp((s) => s.textEditor);
  if (!target) return null;
  return <TextEditor key={target.id ?? 'new'} id={target.id} />;
}

function TextEditor({ id }: { id: string | null }) {
  const simple = useSimple();
  const node = id ? docStore.project.nodes[id] : undefined;
  const initial: TextSpec = node?.kind === 'text' ? node.text : node?.kind === 'stamp' && node.artwork.text ? node.artwork.text : defaultTextSpec('Bánh quy');
  const [t, setT] = useState<TextSpec>(() => structuredClone(initial));
  const [list, setList] = useState<FontEntry[]>([]);
  const [g, setG] = useState<Generated | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useState<Create>('deboss');
  const [extrudeMm, setExtrudeMm] = useState<number>(node?.kind === 'text' ? node.heightMm : stampDefaults.debossing.detailHeightMm);
  const [shape, setShape] = useState<BackingSettings['shape']>('pill');
  const [withCutter, setWithCutter] = useState(true);
  const [withHandle, setWithHandle] = useState(true);
  const [withLock, setWithLock] = useState(true);
  const close = () => useApp.setState({ textEditor: null });
  const set = <K extends keyof TextSpec>(k: K, v: TextSpec[K]) => setT((o) => ({ ...o, [k]: v }));
  const addFont = (f: FontEntry) => {
    setList((l) => [...l.filter((x) => x.id !== f.id), f]);
    setT((o) => ({ ...o, fontId: f.id, fontName: f.name }));
  };
  const setCurve = (patch: Partial<TextSpec['curve']>) => setT((o) => ({ ...o, curve: { ...o.curve, ...patch } }));
  const setThicken = (patch: Partial<TextSpec['thicken']>) => setT((o) => ({ ...o, thicken: { ...o.thicken, ...patch } }));

  useEffect(() => {
    void fonts().list().then(setList);
  }, []);

  // Regenerate (debounced) on every change; the worker answers only the latest request.
  useEffect(() => {
    setBusy(true);
    const h = setTimeout(() => {
      fonts().generate(
        t.fontId,
        t,
        (r) => {
          setG(r);
          setErr(null);
          if (r.stage === 'final') setBusy(false);
        },
        (e) => {
          setG(null);
          setErr(e instanceof Error ? e.message : String(e));
          setBusy(false);
        },
      );
    }, 120);
    return () => clearTimeout(h);
  }, [t]);

  const family = useMemo(() => `${fonts().previewFamily(t.fontId)}, sans-serif`, [t.fontId]);
  const hasLetters = !!g && g.regions.length > 0;
  const blocking = !!g?.notes.some((n) => n.severity === 'error');

  const apply = () => {
    if (!g) return;
    const notes = g.notes.map((n) => ({ severity: n.severity, code: n.code, message: n.message }));
    try {
      if (id) {
        commands.setText(docStore, id, { text: t, regions: g.regions, notes });
        if (node?.kind === 'text' && extrudeMm !== node.heightMm) commands.setTextHeight(docStore, id, extrudeMm);
      } else if (create === 'text') {
        const nid = commands.addText(docStore, { text: t, regions: g.regions, notes, heightMm: extrudeMm });
        A.setSelection([nid]);
      } else {
        const name = t.content.split('\n')[0]!.trim().slice(0, 40) || 'Text';
        const ids = commands.addCookieSet(docStore, { name, mode: create, artwork: { detail: g.regions, silhouette: g.regions, source: null, text: t }, cutter: withCutter, handle: withHandle, backing: { shape } });
        A.setSelection([ids.stampId]);
      }
      close();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const c = t.curve;
  // The cookie these letters make: the words on the dough, inside the cutter.
  const isStamp = id ? node?.kind === 'stamp' : create !== 'text';
  const nodeSettings = node?.kind === 'stamp' ? node.settings : null;
  // `apply` adds text sets with the twist lock, so that is what is drawn and what the footer says.
  const stampSettings = useMemo(() => {
    if (nodeSettings) return nodeSettings;
    const d = stampSettingsForMount(create === 'emboss' ? 'emboss' : 'deboss', mountOf(withHandle, true));
    return { ...d, backing: { ...d.backing, shape } };
  }, [nodeSettings, create, withHandle, shape]);
  const letters = simple && isStamp && g?.stage === 'final' ? g.regions : null;
  const cookieArt = useMemo(() => (letters ? { detail: letters, silhouette: letters } : null), [letters]);
  const outline = useCookieOutline(cookieArt, stampSettings);
  const edge = outline && boundsOfRegions(outline);
  // The same measure as "Cookie size" on the other pages: the stamp, without the room around it in the cutter.
  const gap = 2 * defaultCutterSettings().clearanceMm;
  const cookieSize = edge ? `${Math.round(edge.x1 - edge.x0 - gap)} × ${Math.round(edge.y1 - edge.y0 - gap)} mm` : null;
  const plain = defaultTextSpec('');
  const hiddenChanged = t.boldMm !== 0 || t.italic || t.curve.mode !== 'none' || t.lineSpacing !== plain.lineSpacing || t.letterSpacingMm !== plain.letterSpacingMm || t.kerning !== plain.kerning
    || t.thicken.minStrokeMm !== plain.thicken.minStrokeMm || t.thicken.minGapMm !== plain.thicken.minGapMm || (!id && create === 'text');
  const notes = g?.stage === 'final' ? plainNotes(g.notes, { of: 'text', thickened: t.thicken.enabled }) : [];
  const simpleBody = () => (
    <div className="import-body">
      <div className="import-preview">
        <div className="cookie-stage">
          {!hasLetters || !g ? <p className="hint picture-wait">{busy ? 'Drawing your cookie…' : 'Type a name to see your cookie'}</p>
            : isStamp ? <CookiePicture outline={outline ?? []} art={g.regions} cutter={id ? false : withCutter} label={`Cookie that says ${t.content}`} testId="text-preview" />
              : <TextPreview g={g} family={family} empty="" />}
        </div>
        {isStamp && <CookieLegend cutter={!id && withCutter} />}
        <HiddenSettings show={hiddenChanged} />
        <SizePicker label="Letter size" note={cookieSize ? <span data-testid="text-cookie-size">Cookie about {cookieSize}</span> : 'the cookie fits around it'} sizes={LETTER_SIZES} value={t.capHeightMm} min={0.5} max={500} step={0.5} onChange={(v) => set('capHeightMm', v)} testId="text-cap" />
      </div>
      <div className="import-controls">
        <label className="stack-field big-text">
          <span>What should it say?</span>
          <textarea
            className="text-input text-content"
            rows={2}
            value={t.content}
            maxLength={textDefaults.limits.maxChars}
            onChange={(e) => set('content', e.target.value)}
            onFocus={(e) => { if (!id && t.content === initial.content) e.currentTarget.select(); }}
            data-testid="text-content"
            autoFocus
          />
        </label>
        {err && <div className="alert alert-error" role="alert" data-testid="text-error">These letters could not be made. Try another font or fewer letters.<details className="note-details"><summary>Details</summary>{err}</details></div>}
        <h3 className="start-step">Pick a font</h3>
        <FontPicker
          list={list}
          value={t.fontId}
          sample={t.content.split('\n')[0]!.trim().slice(0, 24)}
          onPick={(f) => setT((o) => ({ ...o, fontId: f.id, fontName: f.name }))}
          onImported={addFont}
          onRemoved={(rid) => setList((l) => l.filter((x) => x.id !== rid))}
        />
        <PlainNotes testId="text-notes" notes={notes} details={(g?.notes ?? []).map((n) => n.message)}
          action={() => <button type="button" className="btn" onClick={() => setThicken({ enabled: true })} data-testid="text-fix-thin">Make them thicker</button>} />
        {t.thicken.enabled && !busy && <p className="hint">Very fine letters may fill in a little. <button type="button" className="link-btn" onClick={() => setThicken({ enabled: false })} data-testid="text-unthicken">Use the letters as they were</button></p>}
        <MoreOptions what="Curved text, spacing and slanted letters">
          {!id && create !== 'text' && (
            <>
              <label className="stack-field">
                <span>Cookie shape</span>
                <select value={shape} onChange={(e) => setShape(e.target.value as BackingSettings['shape'])} data-testid="text-backing-shape">
                  {(Object.keys(BACKING_SHAPE_NAMES) as BackingSettings['shape'][]).filter((k) => k !== 'custom').map((k) => (
                    <option key={k} value={k}>{k === 'auto' ? 'Follows the letters' : k === 'pill' ? 'Rounded bar' : BACKING_SHAPE_NAMES[k]}</option>
                  ))}
                </select>
              </label>
              <label className="stack-field">
                <span>How the stamp works</span>
                <select value={create} onChange={(e) => setCreate(e.target.value as Create)} data-testid="text-create">
                  <option value="deboss">Presses the words into the dough</option>
                  <option value="emboss">Makes the words stand out</option>
                </select>
              </label>
              <SetParts prefix="text" value={{ cutter: withCutter, handle: withHandle, lock: withLock }} onChange={(v) => { setWithCutter(v.cutter); setWithHandle(v.handle); setWithLock(v.lock); }} />
            </>
          )}
          <FontImport onImported={addFont} />
        </MoreOptions>
      </div>
    </div>
  );

  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className={`modal modal-wide${simple ? ' simple' : ''}`} role="dialog" aria-label={id ? 'Edit text' : simple ? START_TITLE : 'Add text'} data-testid="text-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
        <div className="modal-head">
          <h2>{id ? <Type size={18} /> : <Cookie size={18} />} {id ? (simple ? 'Change the words' : `Edit text · ${node?.name ?? ''}`) : simple ? START_TITLE : 'Cookie Cutter Studio'}</h2>
          {!id && <StudioTabs active="name" />}
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        {simple ? simpleBody() : <div className="import-body">
          <div className="import-preview">
            <textarea
              className="text-input text-content"
              rows={3}
              value={t.content}
              maxLength={textDefaults.limits.maxChars}
              onChange={(e) => set('content', e.target.value)}
              aria-label="Text"
              data-testid="text-content"
              style={{ fontFamily: family }}
              autoFocus
            />
            <div className="import-pane text-pane">
              <TextPreview g={g} family={family} empty={busy ? 'Shaping…' : 'Type some text'} />
            </div>
            {err && <div className="alert alert-error" role="alert" data-testid="text-error">{err}</div>}
            {g && (
              <p className="readout" data-testid="text-summary">
                {hasLetters ? `${fmt(g.widthMm, 2)} × ${fmt(g.heightMm, 2)} mm ink` : 'No visible letters'} · capitals {fmt(t.capHeightMm, 2)} mm · {t.fontName}
                {busy ? (g.stage === 'layout' ? (t.thicken.enabled ? ' · thickening thin strokes…' : ' · checking strokes…') : ' · updating…') : ` · ${Math.round(g.ms)} ms`}
              </p>
            )}
            <ul className="import-issues" data-testid="text-issues">
              {g?.notes.map((i, k) => (
                <li key={k} className={`issue issue-${i.severity}`}>{i.message}</li>
              ))}
            </ul>
            {g?.stage === 'final' && g.thinnestMm !== null && (
              <div className="import-alternatives" data-testid="text-alternatives">
                <p className="hint">Options:</p>
                {g.suggestCapHeightMm !== null && g.suggestCapHeightMm <= 500 && (
                  <div className="alt">
                    <span>Make the capitals {fmt(g.suggestCapHeightMm)} mm tall, so the thinnest stroke reaches {fmt(t.thicken.minStrokeMm)} mm.</span>
                    <button type="button" className="btn" data-testid="text-use-cap" onClick={() => set('capHeightMm', g.suggestCapHeightMm!)}>Use {fmt(g.suggestCapHeightMm)} mm</button>
                  </div>
                )}
                <div className="alt">
                  <span>Add Bold, or choose a font with heavier strokes.</span>
                </div>
                {!t.thicken.enabled && (
                  <div className="alt">
                    <span>Thicken only the thin strokes (keeps the size; can fill in fine script letters).</span>
                    <button type="button" className="btn" onClick={() => setThicken({ enabled: true })}>Thicken</button>
                  </div>
                )}
                <div className="alt">
                  <span>Or keep the letters as drawn.</span>
                </div>
              </div>
            )}
          </div>

          <div className="import-controls">
            {!id && (
              <fieldset className="section">
                <legend>Create</legend>
                <label className="field">
                  <span className="field-label">Make</span>
                  <select value={create} onChange={(e) => setCreate(e.target.value as Create)} data-testid="text-create">
                    <option value="deboss">Text stamp: debossing</option>
                    <option value="emboss">Text stamp: embossing</option>
                    <option value="text">3D text (extruded letters)</option>
                  </select>
                </label>
                {create === 'text' ? (
                  <NumberField label="Extrude" value={extrudeMm} unit="mm" min={0.1} max={1000} step={0.5} testId="text-extrude" onCommit={setExtrudeMm} />
                ) : (
                  <>
                    <label className="field">
                      <span className="field-label">Backing shape</span>
                      <select value={shape} onChange={(e) => setShape(e.target.value as BackingSettings['shape'])} data-testid="text-backing-shape">
                        {(Object.keys(BACKING_SHAPE_NAMES) as BackingSettings['shape'][]).filter((k) => k !== 'custom').map((k) => (
                          <option key={k} value={k}>{BACKING_SHAPE_NAMES[k]}</option>
                        ))}
                      </select>
                    </label>
                    <SetParts prefix="text" cutterLabel="Cookie cutter around the text" value={{ cutter: withCutter, handle: withHandle, lock: withLock }} onChange={(v) => { setWithCutter(v.cutter); setWithHandle(v.handle); setWithLock(v.lock); }} />
                    <p className="hint">The backing is sized to the text automatically; shape, size and sizing can be changed after adding.</p>
                  </>
                )}
              </fieldset>
            )}
            {id && node?.kind === 'text' && (
              <fieldset className="section">
                <legend>Solid</legend>
                <NumberField label="Extrude" value={extrudeMm} unit="mm" min={0.1} max={1000} step={0.5} testId="text-extrude" onCommit={setExtrudeMm} />
              </fieldset>
            )}
            <fieldset className="section">
              <legend>Font</legend>
              <FontPicker
                list={list}
                value={t.fontId}
                onPick={(f) => setT((o) => ({ ...o, fontId: f.id, fontName: f.name }))}
                onImported={addFont}
                onRemoved={(rid) => setList((l) => l.filter((x) => x.id !== rid))}
              />
            </fieldset>
            <fieldset className="section">
              <legend>Size and spacing</legend>
              <NumberField label="Capital height" value={t.capHeightMm} unit="mm" min={0.5} max={500} step={0.5} testId="text-cap" onCommit={(v) => set('capHeightMm', v)} />
              <NumberField label="Letter spacing" value={t.letterSpacingMm} unit="mm" min={-50} max={200} step={0.1} testId="text-spacing" onCommit={(v) => set('letterSpacingMm', v)} />
              <NumberField label="Line spacing" value={t.lineSpacing} unit="×" min={0.3} max={10} step={0.1} onCommit={(v) => set('lineSpacing', v)} />
              <label className="check">
                <input type="checkbox" checked={t.kerning} onChange={(e) => set('kerning', e.target.checked)} /> Kerning
              </label>
              <div className="segmented" role="radiogroup" aria-label="Alignment">
                {(['left', 'center', 'right'] as const).map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={t.align === a} className={t.align === a ? 'on' : ''} onClick={() => set('align', a)}>
                    {a === 'left' ? 'Left' : a === 'center' ? 'Centre' : 'Right'}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset className="section">
              <legend>Style</legend>
              <NumberField label="Bold (outline growth)" value={t.boldMm} unit="mm" min={0} max={10} step={0.05} testId="text-bold" onCommit={(v) => set('boldMm', v)} />
              <label className="check">
                <input type="checkbox" checked={t.italic} onChange={(e) => set('italic', e.target.checked)} data-testid="text-italic" /> Slant
              </label>
              {t.italic && <NumberField label="Slant angle" value={t.italicDeg} unit="deg" min={-45} max={45} step={1} onCommit={(v) => set('italicDeg', v)} />}
            </fieldset>
            <fieldset className="section">
              <legend>Curve</legend>
              <div className="segmented" role="radiogroup" aria-label="Curve">
                {(['none', 'arc', 'circle', 'ellipse'] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={c.mode === m} className={c.mode === m ? 'on' : ''} data-testid={`curve-${m}`} onClick={() => setCurve({ mode: m })}>
                    {m === 'none' ? 'Straight' : m === 'arc' ? 'Arc' : m === 'circle' ? 'Circle' : 'Ellipse'}
                  </button>
                ))}
              </div>
              {c.mode !== 'none' && (
                <>
                  <div className="segmented" role="radiogroup" aria-label="Curve direction">
                    <button type="button" role="radio" aria-checked={c.direction === 'up'} className={c.direction === 'up' ? 'on' : ''} onClick={() => setCurve({ direction: 'up' })}>Bend up (top of a circle)</button>
                    <button type="button" role="radio" aria-checked={c.direction === 'down'} className={c.direction === 'down' ? 'on' : ''} onClick={() => setCurve({ direction: 'down' })}>Bend down</button>
                  </div>
                  {c.mode === 'arc' && (
                    <label className="field">
                      <span className="field-label">Set the arc by</span>
                      <select value={c.by} onChange={(e) => setCurve({ by: e.target.value as 'radius' | 'angle' })}>
                        <option value="radius">Radius</option>
                        <option value="angle">Angle the text spans</option>
                      </select>
                    </label>
                  )}
                  {(c.mode === 'circle' || (c.mode === 'arc' && c.by === 'radius')) && (
                    <NumberField label="Baseline radius" value={c.radiusMm} unit="mm" min={1} max={5000} step={1} testId="curve-radius" onCommit={(v) => setCurve({ radiusMm: v })} />
                  )}
                  {c.mode === 'arc' && c.by === 'angle' && <NumberField label="Angle" value={c.angleDeg} unit="deg" min={1} max={360} step={5} onCommit={(v) => setCurve({ angleDeg: v })} />}
                  {c.mode === 'ellipse' && (
                    <div className="xyz">
                      <NumberField label="Radius X" value={c.rxMm} unit="mm" min={1} max={5000} step={1} onCommit={(v) => setCurve({ rxMm: v })} />
                      <NumberField label="Radius Y" value={c.ryMm} unit="mm" min={1} max={5000} step={1} onCommit={(v) => setCurve({ ryMm: v })} />
                    </div>
                  )}
                </>
              )}
            </fieldset>
            <fieldset className="section">
              <legend>Printability</legend>
              <div className="xyz">
                <NumberField label="Minimum stroke" value={t.thicken.minStrokeMm} unit="mm" min={0.1} max={10} step={0.1} testId="text-min-stroke" onCommit={(v) => setThicken({ minStrokeMm: v })} />
                <NumberField label="Minimum gap" value={t.thicken.minGapMm} unit="mm" min={0} max={10} step={0.1} onCommit={(v) => setThicken({ minGapMm: v })} />
              </div>
              <label className="check">
                <input type="checkbox" checked={t.thicken.enabled} onChange={(e) => setThicken({ enabled: e.target.checked })} data-testid="text-thicken" /> Thicken strokes thinner than the minimum
              </label>
              <p className="hint">Thickening adds material only where a stroke is too thin, keeps letters and counters apart, and is separate from Bold.</p>
            </fieldset>
          </div>
        </div>}
        <div className="modal-actions">
          {simple && !id && create !== 'text' && <YouGet cutter={withCutter} handle={withHandle} lock />}
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!g || busy || g.stage !== 'final' || blocking || !hasLetters} onClick={apply} data-testid="text-apply">
            {simple
              ? id ? 'Save changes' : create === 'text' ? 'Make the letters' : withCutter ? 'Make my cookie cutter' : 'Make my stamp'
              : id ? 'Apply' : create === 'text' ? 'Add text' : 'Add text stamp'}
          </button>
        </div>
      </div>
    </div>
  );
}
