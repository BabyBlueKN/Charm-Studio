/**
 * Text tool (spec §12): write text, pick a font (bundled or imported) with live previews, format
 * it, curve it, and add it as extruded text or as a text stamp with a cutter. Also edits existing
 * text objects and text stamps. Shaping and outline generation run in the text worker.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Bold, Check, Cookie, Ruler, Spline, Trash2, Type, Upload, X } from 'lucide-react';
import { stampDefaults, textDefaults, setPartDefaults, handleSizes } from '@charm-studio/defaults';
import { commands, defaultCutterSettings, defaultTextSpec, stampSettingsForMount, type BackingSettings, type StampMode, type TextSpec } from '@charm-studio/document';
import type { Issue, Region } from '@charm-studio/contours';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { useBuildAhead } from '../state/buildAhead';
import { forgetKept, keep, keptValue, useKept } from '../state/kept';
import { fonts, type FontEntry } from '../text/fonts';
import { MainButton } from './MainButton';
import { NumberField } from './NumberField';
import { dialogFocus } from './dialogFocus';
import { START_TITLE, StudioTabs } from './StudioTabs';
import { SetParts, type SetPartsValue } from './SetParts';
import { StampTypePicker } from './StampTypePicker';
import { NAMES_LIST, NAMES_SPEC, SeveralNames } from './SeveralNames';
import { readNames } from './nameList';
import { HowMany, ShapePicker } from './TextParts';
import { Section } from './Section';
import { useMakesCookies } from '../state/shownView';
import { useSimple } from '../state/uiMode';
import { warmUp } from '../state/warmUp';
import { mountOf } from './artworkImport';
import { previewStamp, useImpression } from './cookiePreview';
import { plainNotes } from './plainIssues';
import { CookieLegend, CookiePicture, HiddenSettings, LETTER_SIZES, MoreOptions, PlainNotes, SizePicker, YouGet, boundsOfRegions } from './StartParts';
import { useLengths } from '../state/units';
import { onMoreLines } from './moreLines';

type Create = 'text' | StampMode;

/** What the field says before anything is typed. */
export const FIRST_WORDS = 'Bánh quy';

interface Generated {
  regions: Region[];
  notes: Issue[];
  widthMm: number;
  heightMm: number;
  ms: number;
  thinnestMm: number | null;
  grown: boolean;
  suggestCapHeightMm: number | null;
  /** 'layout' = shaped letters before stroke thickening; 'final' = what will be built. */
  stage: 'layout' | 'final';
}

function TextPreview({ g }: { g: Generated }) {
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
export function FontImport({ onImported }: { onImported: (f: FontEntry) => void }) {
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
      <p className="hint">Your fonts stay in this browser and are never copied into project or export files. Check that the font's license allows your use.</p>
    </>
  );
}

/** More fonts than this and the list gets a search box. */
const SEARCH_FROM = 13;

export function FontPicker({ list, value, sample, onPick, onRemoved }: { /** The words shown in each font. */ sample: string; list: FontEntry[]; value: string; onPick: (f: FontEntry) => void; onRemoved: (id: string) => void }) {
  const [q, setQ] = useState('');
  const shown = list.filter((f) => f.name.toLowerCase().includes(q.trim().toLowerCase()));
  // One stop for the Tab key; the arrow keys move through the fonts.
  const stop = shown.some((f) => f.id === value) ? value : shown[0]?.id;
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if ((e.target as HTMLElement).getAttribute('role') !== 'option') return;
    const at = shown.findIndex((f) => f.id === stop);
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'ArrowDown' ? at + 2 : e.key === 'ArrowUp' ? at - 2 : e.key === 'Home' ? 0 : e.key === 'End' ? shown.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const f = shown[to];
    if (!f) return;
    onPick(f);
    (e.currentTarget.children[to] as HTMLElement).focus();
  };
  return (
    <div className="font-picker">
      {list.length >= SEARCH_FROM && <input className="text-input" type="search" placeholder="Search fonts" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} aria-label="Search fonts" data-testid="font-search" />}
      {shown.length > 0 && <ul className="font-list" role="listbox" aria-label="Fonts" onKeyDown={onKey}>
        {shown.map((f) => (
          <li key={f.id} role="option" tabIndex={f.id === stop ? 0 : -1} aria-selected={f.id === value} className={f.id === value ? 'on' : ''} data-testid={`font-${f.id}`} onClick={() => onPick(f)}>
            <span className="font-sample" style={fonts().previewStyle(f.id)}>{sample || f.name}</span>
            <span className="font-meta" title={f.license}>
              <span>{f.name}</span>
              {f.id === value && <Check size={14} aria-hidden />}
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
    </div>
  );
}

export function TextEditorDialog() {
  const target = useApp((s) => s.textEditor);
  if (!target) return null;
  return <TextEditor key={target.id ?? 'new'} id={target.id} />;
}

function TextEditor({ id }: { id: string | null }) {
  const L = useLengths();
  const simple = useSimple();
  const node = id ? docStore.project.nodes[id] : undefined;
  const initial: TextSpec = node?.kind === 'text' ? node.text : node?.kind === 'stamp' && node.artwork.text ? node.artwork.text : defaultTextSpec(FIRST_WORDS);
  // In the 3D Editor text is 3D letters, unless the design is a cookie.
  const cookies = useMakesCookies();
  // Words for something new stay while another page is open; those of a part are in the design.
  const [page] = useState(id ? null : cookies ? 'text' : 'letters'), slot = (name: string) => page && `${page}.${name}`;
  const [t, setT] = useKept<TextSpec>(slot('words'), () => {
    const first = structuredClone(initial);
    // The usual font has fine lines. For a new cookie they are made thicker at once, as on the phone: nobody has to put right what they did not choose.
    if (page === 'text') first.thicken.enabled = true;
    return first;
  });
  const [list, setList] = useState<FontEntry[]>([]);
  const [g, setG] = useState<Generated | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [create, setCreate] = useKept<Create>(slot('create'), () => (cookies ? 'deboss' : 'text'));
  const [extrudeMm, setExtrudeMm] = useKept<number>(slot('height'), () => (node?.kind === 'text' ? node.heightMm : stampDefaults.debossing.detailHeightMm));
  const [shape, setShape] = useKept<BackingSettings['shape']>(slot('shape'), () => 'pill');
  const [withCutter, setWithCutter] = useKept(slot('cutter'), () => true);
  const [withHole, setWithHole] = useKept<boolean>(slot('hole'), () => setPartDefaults.hole);
  const [withHandle, setWithHandle] = useKept<boolean>(slot('handle'), () => setPartDefaults.handle);
  const [withLock, setWithLock] = useKept<boolean>(slot('lock'), () => setPartDefaults.lock);
  const [handleSize, setHandleSize] = useKept<number>(slot('handleSize'), () => handleSizes.standard);
  const [several, setSeveral] = useKept(slot('several'), () => false);
  const close = () => useApp.setState({ textEditor: null });
  /** Made, or not wanted. */
  const done = () => {
    if (page) forgetKept(page);
    close();
  };
  /** The word on this page comes first in the list; the other names typed there before are still in it. */
  const toSeveral = () => {
    const own = t.content === initial.content ? [] : readNames(t.content).names, before = readNames(keptValue<string>(NAMES_LIST) ?? '').names.slice(1);
    keep(NAMES_LIST, [...new Set([...own, ...before])].join('\n'));
    forgetKept(NAMES_SPEC);
    setSeveral(true);
  };
  const set = <K extends keyof TextSpec>(k: K, v: TextSpec[K]) => setT((o) => ({ ...o, [k]: v }));
  const addFont = (f: FontEntry) => {
    setList((l) => [...l.filter((x) => x.id !== f.id), f]);
    setT((o) => ({ ...o, fontId: f.id, fontName: f.name }));
  };
  const setCurve = (patch: Partial<TextSpec['curve']>) => setT((o) => ({ ...o, curve: { ...o.curve, ...patch } }));
  const setThicken = (patch: Partial<TextSpec['thicken']>) => setT((o) => ({ ...o, thicken: { ...o.thicken, ...patch } }));

  useEffect(() => {
    void fonts().list().then(setList);
    warmUp();
  }, []);

  // Regenerate (debounced) on every change; the worker answers only the latest request. A drawing of the text before can still come
  // in while this one waits its turn: it is left out, or it would count as the drawing of what is typed now.
  useEffect(() => {
    let wanted = true;
    setBusy(true);
    const h = setTimeout(() => {
      fonts().generate(
        t.fontId,
        t,
        (r) => {
          if (!wanted) return;
          setG(r);
          setErr(null);
          if (r.stage === 'final') setBusy(false);
        },
        (e) => {
          if (!wanted) return;
          setG(null);
          setErr(e instanceof Error ? e.message : String(e));
          setBusy(false);
        },
      );
    }, 120);
    return () => {
      wanted = false;
      clearTimeout(h);
    };
  }, [t]);

  const hasLetters = !!g && g.regions.length > 0;
  const blocking = !!g?.notes.some((n) => n.severity === 'error');

  /** The set that the button adds. */
  const setOf = (name: string, made: Generated) => ({ name, mode: create as StampMode, artwork: { detail: made.regions, silhouette: made.regions, source: null, text: t }, cutter: withCutter, hole: withHole, handle: withHandle, lock: withLock, handleSizeMm: handleSize, backing: { shape } });
  // Built while the words are looked at.
  const next = !id && create !== 'text' && !busy && g?.stage === 'final' && hasLetters && !blocking ? g : null;
  useBuildAhead(next && setOf('Next', next), [next, create, withCutter, withHole, withHandle, withLock, handleSize, shape]);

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
        A.roomForSet();
        const ids = commands.addCookieSet(docStore, setOf(name, g));
        A.setSelection([ids.stampId]);
      }
      done();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const c = t.curve;
  // The cookie these letters make: the words on the dough, inside the cutter.
  const isStamp = id ? node?.kind === 'stamp' : create !== 'text';
  const nodeSettings = node?.kind === 'stamp' ? node.settings : null;
  const stampSettings = useMemo(() => {
    if (nodeSettings) return nodeSettings;
    const d = stampSettingsForMount(create === 'emboss' ? 'emboss' : 'deboss', mountOf(withHole, withLock), undefined, handleSize);
    return { ...d, backing: { ...d.backing, shape } };
  }, [nodeSettings, create, withHole, withLock, handleSize, shape]);
  const letters = isStamp && g?.stage === 'final' ? g.regions : null;
  const transform = node?.kind === 'stamp' ? previewStamp(docStore.project, node).transform : undefined;
  const cookieArt = useMemo(() => (letters ? { detail: letters, silhouette: letters, transform } : null), [letters, transform]);
  // The letters themselves until their cookie is known, and when it cannot be made.
  const drawn = useMemo(() => (isStamp && g ? { detail: g.regions, silhouette: [], transform } : null), [isStamp, g, transform]);
  const impression = useImpression(cookieArt, stampSettings, drawn, true);
  const edge = impression.now ? boundsOfRegions(impression.outline) : null;
  // The same measure as "Cookie size" on the other pages: the stamp, without the room around it in the cutter.
  const gap = 2 * defaultCutterSettings().clearanceMm;
  const cookieSize = edge ? L.size([edge.x1 - edge.x0 - gap, edge.y1 - edge.y0 - gap], 0) : null;
  const plain = defaultTextSpec('');
  const hiddenChanged = t.boldMm !== 0 || t.italic || t.curve.mode !== 'none' || t.lineSpacing !== plain.lineSpacing || t.letterSpacingMm !== plain.letterSpacingMm || t.kerning !== plain.kerning
    || t.thicken.minStrokeMm !== plain.thicken.minStrokeMm || t.thicken.minGapMm !== plain.thicken.minGapMm || (!id && create === 'text');
  const notes = g?.stage === 'final' ? plainNotes(g.notes, { of: 'text', thickened: g.grown }) : [];
  const wideMm = edge && !id ? edge.x1 - edge.x0 - gap : 0, large = !busy && wideMm > textDefaults.largeCookieMm;
  const lines = large && c.mode === 'none' ? onMoreLines(t.content, (textDefaults.largeCookieMm / wideMm) * textDefaults.largeCookieRoom) : null;
  const sample = t.content.split('\n')[0]!.trim().slice(0, 24);
  const canList = !id && create !== 'text';
  const stage = () => (
    <div className="cookie-stage">
      {!hasLetters || !g ? <p className="hint picture-wait">{simple || isStamp ? (busy ? 'Drawing your cookie…' : 'Type a name to see your cookie') : busy ? 'Drawing your letters…' : 'Type something to see your letters'}</p>
        : isStamp ? <CookiePicture outline={impression.outline} art={impression.pressed} cutter={id ? false : withCutter} label={`Cookie that says ${t.content}`} testId="text-preview" />
          : <TextPreview g={g} />}
    </div>
  );
  const words = () => (
    <>
      {canList && <HowMany several={false} onOne={() => undefined} onSeveral={toSeveral} />}
      <label className="stack-field big-text">
        <span>What should it say?</span>
        <textarea
          className="text-input text-content"
          rows={Math.min(4, t.content.split('\n').length)}
          value={t.content}
          maxLength={textDefaults.limits.maxChars}
          onChange={(e) => set('content', e.target.value)}
          onFocus={(e) => { if (!id && t.content === initial.content) e.currentTarget.select(); }}
          data-testid="text-content"
          autoFocus
        />
      </label>
    </>
  );
  const fontPicker = () => (
    <FontPicker list={list} value={t.fontId} sample={sample} onPick={(f) => setT((o) => ({ ...o, fontId: f.id, fontName: f.name }))} onRemoved={(rid) => setList((l) => l.filter((x) => x.id !== rid))} />
  );
  const setParts = (v: SetPartsValue) => { setWithCutter(v.cutter); setWithHole(v.hole); setWithHandle(v.handle); setWithLock(v.lock); setHandleSize(v.sizeMm); };
  const simpleBody = () => (
    <div className="import-body">
      <div className="import-preview">
        {stage()}
        {isStamp && <CookieLegend cutter={!id && withCutter} />}
        <HiddenSettings show={hiddenChanged} />
        <div className="stage-notes">
          {err && <div className="alert alert-error" role="alert" data-testid="text-error">These letters could not be made. Try another font or fewer letters.<details className="note-details"><summary>Details</summary>{err}</details></div>}
          <PlainNotes testId="text-notes" notes={notes} details={(g?.notes ?? []).map((n) => L.text(n.message))}
            action={() => <button type="button" className="btn" onClick={() => setThicken({ enabled: true })} data-testid="text-fix-thin">Make them thicker</button>} />
          {large && <p className="hint" data-testid="text-large">This cookie will be {L.len(wideMm, 0)} wide. {lines ? <button type="button" className="link-btn" onClick={() => set('content', lines)} data-testid="text-more-lines">Put the words on more lines</button> : 'Smaller letters make a smaller cookie.'}</p>}
          {t.thicken.enabled && g?.grown && !busy && <p className="hint">Very fine letters may fill in a little. <button type="button" className="link-btn" onClick={() => setThicken({ enabled: false })} data-testid="text-unthicken">Use the letters as they were</button></p>}
        </div>
        <SizePicker label="Letter size" note={cookieSize ? <span data-testid="text-cookie-size">Cookie about {cookieSize}</span> : 'the cookie fits around it'} sizes={LETTER_SIZES} value={t.capHeightMm} min={0.5} max={500} step={0.5} onChange={(v) => set('capHeightMm', v)} testId="text-cap" />
      </div>
      <div className="import-controls">
        {words()}
        <h3 className="start-step">Font</h3>
        {fontPicker()}
        {canList && (
          <>
            <h3 className="start-step">Cookie shape</h3>
            <ShapePicker value={shape} onChange={setShape} testId="text-backing-shape" />
          </>
        )}
        <MoreOptions what="Curved text, spacing and slanted letters">
          {!id && create !== 'text' && (
            <>
              <StampTypePicker value={create} onChange={setCreate} testId="text-create" />
              <SetParts prefix="text" value={{ cutter: withCutter, hole: withHole, handle: withHandle, lock: withLock, sizeMm: handleSize }} onChange={setParts} />
            </>
          )}
          <FontImport onImported={addFont} />
        </MoreOptions>
      </div>
    </div>
  );

  const styleNow = [t.boldMm ? `${L.len(t.boldMm)} bolder` : '', t.italic ? 'slanted' : ''].filter(Boolean).join(', ') || 'As the font is drawn';
  const curveNow = c.mode === 'none' ? 'Straight line' : c.mode === 'arc' ? 'On an arc' : c.mode === 'circle' ? 'Around a circle' : 'Around an ellipse';
  const fullBody = () => (
    <div className="import-body text-tools">
      <div className="import-preview">
        {stage()}
        <div className="stage-line">
          {isStamp && <CookieLegend cutter={!id && withCutter} />}
          {g && (
            <p className="readout" data-testid="text-summary">
              {hasLetters ? `Letters ${L.size([g.widthMm, g.heightMm], 2)}` : 'No visible letters'} · capitals {L.len(t.capHeightMm, 2)} · {t.fontName}
              {busy ? (g.stage === 'layout' ? (t.thicken.enabled ? ' · thickening thin strokes…' : ' · checking strokes…') : ' · updating…') : ` · ${Math.round(g.ms)} ms`}
            </p>
          )}
        </div>
        {err && <div className="alert alert-error" role="alert" data-testid="text-error">{err}</div>}
        {!!g?.notes.length && (
          <div className={`finding finding-${g.notes.some((n) => n.severity === 'error') ? 'error' : g.notes.some((n) => n.severity === 'warning') ? 'warning' : 'info'}`}>
            <ul data-testid="text-issues">{g.notes.map((i, k) => <li key={k}>{L.text(i.message)}</li>)}</ul>
            {g.stage === 'final' && g.thinnestMm !== null && (
              <div className="finding-fixes" data-testid="text-alternatives">
                {!t.thicken.enabled && <button type="button" className="btn" onClick={() => setThicken({ enabled: true })} title="Keeps the size; fine script letters may fill in a little" data-testid="text-fix-thin">Thicken the thin strokes</button>}
                {/* No exact size is promised: the thinnest point is often a sharp corner, which stays sharp at any size. */}
                <span>{t.thicken.enabled ? 'Try a bolder font or larger letters' : 'or try a bolder font or larger letters'}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="import-controls tool-sections">
        {words()}
        {!id && cookies && (
          <Section id="text-make" title="What to make" kind="parts">
            <label className="field">
              <span className="field-label">Make</span>
              <select className="make-select" value={create} onChange={(e) => setCreate(e.target.value as Create)} data-testid="text-create">
                <option value="deboss">Text stamp: debossing</option>
                <option value="emboss">Text stamp: embossing</option>
                <option value="text">3D text (extruded letters)</option>
              </select>
            </label>
            {create === 'text' ? (
              <NumberField label="Extrude" value={extrudeMm} unit="mm" min={0.1} max={1000} step={0.5} testId="text-extrude" onCommit={setExtrudeMm} />
            ) : (
              <>
                <SetParts prefix="text" cutterLabel="Cookie cutter around the text" value={{ cutter: withCutter, hole: withHole, handle: withHandle, lock: withLock, sizeMm: handleSize }} onChange={setParts} />
                <h4 className="choice-title">Backing shape</h4>
                <ShapePicker value={shape} onChange={setShape} testId="text-backing-shape" label="Backing shape" />
                <p className="hint">Sized to the text automatically. You can change the shape and size after adding.</p>
              </>
            )}
          </Section>
        )}
        {(id ? node?.kind === 'text' : !cookies) && (
          <Section id="text-solid" title="Solid" kind="shape">
            <NumberField label="Extrude" value={extrudeMm} unit="mm" min={0.1} max={1000} step={0.5} testId="text-extrude" onCommit={setExtrudeMm} />
          </Section>
        )}
        <Section id="text-font" title="Font" kind="picture" icon={Type}>
          {fontPicker()}
          <FontImport onImported={addFont} />
        </Section>
        <Section id="text-size" title="Size and spacing" kind="size" icon={Ruler}>
          <NumberField label="Capital height" value={t.capHeightMm} unit="mm" min={0.5} max={500} step={0.5} testId="text-cap" onCommit={(v) => set('capHeightMm', v)} />
          <NumberField label="Letter spacing" value={t.letterSpacingMm} unit="mm" min={-50} max={200} step={0.1} testId="text-spacing" onCommit={(v) => set('letterSpacingMm', v)} />
          <NumberField label="Line spacing" value={t.lineSpacing} unit="×" min={0.3} max={10} step={0.1} onCommit={(v) => set('lineSpacing', v)} />
          <label className="check">
            <input type="checkbox" checked={t.kerning} onChange={(e) => set('kerning', e.target.checked)} /> Kerning
          </label>
          <div className="segmented" role="radiogroup" aria-label="Alignment">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} type="button" role="radio" aria-checked={t.align === a} className={t.align === a ? 'on' : ''} onClick={() => set('align', a)}>
                {a === 'left' ? 'Left' : a === 'center' ? 'Center' : 'Right'}
              </button>
            ))}
          </div>
        </Section>
        <Section id="text-style" title="Style" kind="colour" icon={Bold} defaultOpen={false} hint={styleNow}>
          <NumberField label="Bold (outline growth)" value={t.boldMm} unit="mm" min={0} max={10} step={0.05} testId="text-bold" onCommit={(v) => set('boldMm', v)} />
          <label className="check">
            <input type="checkbox" checked={t.italic} onChange={(e) => set('italic', e.target.checked)} data-testid="text-italic" /> Slant
          </label>
          {t.italic && <NumberField label="Slant angle" value={t.italicDeg} unit="deg" min={-45} max={45} step={1} onCommit={(v) => set('italicDeg', v)} />}
        </Section>
        <Section id="text-curve" title="Curve" kind="turn" icon={Spline} defaultOpen={false} hint={curveNow}>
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
        </Section>
        <Section id="text-print" title="Printability" defaultOpen={false} hint={`Strokes from ${L.len(t.thicken.minStrokeMm)}, gaps from ${L.len(t.thicken.minGapMm)}`}>
          <div className="xyz">
            <NumberField label="Minimum stroke" value={t.thicken.minStrokeMm} unit="mm" min={0.1} max={10} step={0.1} testId="text-min-stroke" onCommit={(v) => setThicken({ minStrokeMm: v })} />
            <NumberField label="Minimum gap" value={t.thicken.minGapMm} unit="mm" min={0} max={10} step={0.1} onCommit={(v) => setThicken({ minGapMm: v })} />
          </div>
          <label className="check">
            <input type="checkbox" checked={t.thicken.enabled} onChange={(e) => setThicken({ enabled: e.target.checked })} data-testid="text-thicken" /> Thicken strokes thinner than the minimum
          </label>
          <p className="hint">Thickening adds material only where a stroke is too thin, keeps letters and counters apart, and is separate from Bold.</p>
        </Section>
      </div>
    </div>
  );

  if (several && !id) {
    return (
      <SeveralNames
        start={{ text: t, mode: create === 'emboss' ? 'emboss' : 'deboss', shape, cutter: withCutter, hole: withHole, handle: withHandle, lock: withLock, sizeMm: handleSize }}
        first={t.content === initial.content ? '' : t.content}
        onClose={close}
        onDone={done}
        onOne={(s) => {
          setT(s.text);
          setCreate(s.mode);
          setShape(s.shape);
          setWithCutter(s.cutter);
          setWithHole(s.hole);
          setWithHandle(s.handle);
          setWithLock(s.lock);
          setHandleSize(s.sizeMm);
          setSeveral(false);
        }}
      />
    );
  }

  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className={`modal modal-wide${simple ? ' simple' : ''}`} role="dialog" aria-label={id ? 'Edit text' : simple ? START_TITLE : 'Add text'} data-testid="text-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); }}>
        <div className="modal-head">
          <h2>{id || !cookies ? <Type size={18} /> : <Cookie size={18} />} {id ? (simple ? 'Change the words' : `Edit text · ${node?.name ?? ''}`) : simple ? START_TITLE : cookies ? 'Cookie Cutter Studio' : 'Add text'}</h2>
          {!id && cookies && <StudioTabs active="name" />}
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={close}><X size={18} /></button>
        </div>
        {simple ? simpleBody() : fullBody()}
        <div className="modal-actions">
          {simple && !id && create !== 'text' && <YouGet cutter={withCutter} hole={withHole} handle={withHandle} lock={withLock} />}
          <button type="button" className="btn" onClick={done}>Cancel</button>
          <MainButton ready={!!g && !busy && g.stage === 'final' && !blocking && hasLetters} waiting={busy} onPress={apply} testId="text-apply">
            {simple
              ? id ? 'Save changes' : create === 'text' ? 'Make the letters' : withCutter ? 'Make my cookie cutter' : 'Make my stamp'
              : id ? 'Apply' : create === 'text' ? 'Add text' : 'Add text stamp'}
          </MainButton>
        </div>
      </div>
    </div>
  );
}
