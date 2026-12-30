/**
 * Several names at once (W-32): one name per line becomes one stamp each, all with the same font,
 * letters and cookie shape. Stamps of one fixed shape share one cutter, and all stamps share one
 * handle. Everything is added in one undo step.
 */
import { HelpMark } from './HelpMark';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Cookie, X } from 'lucide-react';
import { isGluedMount } from '@charm-studio/defaults';
import { commands, defaultCutterSettings, handleRevision, mountRevision, stampSettingsForMount, type BackingSettings, type StampMode, type StampNode, type TextSpec } from '@charm-studio/document';
import type { Region } from '@charm-studio/contours';
import type { TextArtwork } from '@charm-studio/typography';
import { docStore, kernel, toast } from '../state/app';
import { useKept } from '../state/kept';
import * as A from '../state/actions';
import { useLengths } from '../state/units';
import { fonts, type FontEntry } from '../text/fonts';
import { handleLine } from './handleWords';
import { dialogFocus } from './dialogFocus';
import { MainButton } from './MainButton';
import { mountOf } from './artworkImport';
import { plainNotes } from './plainIssues';
import { SetParts } from './SetParts';
import { StampTypePicker } from './StampTypePicker';
import { START_TITLE, StudioTabs } from './StudioTabs';
import { CookieLegend, CookiePicture, LETTER_SIZES, PlainNotes, SizePicker } from './StartParts';
import { FontImport, FontPicker } from './TextEditor';
import { HowMany, ShapePicker } from './TextParts';
import { MAX_NAMES, MAX_NAME_LETTERS, readNames } from './nameList';

export interface NamesStart { text: TextSpec; mode: StampMode; shape: BackingSettings['shape']; cutter: boolean; hole: boolean; handle: boolean; lock: boolean; sizeMm: number }

/** Kept with the page for one name (`state/kept.ts`). */
export const NAMES_LIST = 'text.names.list', NAMES_SPEC = 'text.names.spec';

interface Ready { of: object; size: { widthMm: number; heightMm: number } | null; outlines: Region[][] }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function SeveralNames({ start, first, onOne, onClose, onDone }: { start: NamesStart; /** Words already typed on the page for one name. */ first: string; onOne: (s: NamesStart) => void; onClose: () => void; /** Made, or not wanted: nothing typed here is kept. */ onDone: () => void }) {
  const L = useLengths();
  const [typed, setTyped] = useKept(NAMES_LIST, () => readNames(first).names.join('\n'));
  const [spec, setSpec] = useKept(NAMES_SPEC, () => start);
  const [list, setList] = useState<FontEntry[]>([]);
  /** Finished letters by text settings, so changing one name draws only that name. */
  const drawn = useRef(new Map<string, TextArtwork>());
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState<{ key: string; why: string } | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);
  const [sizeError, setSizeError] = useState<{ of: object; why: string } | null>(null);
  const { names, repeated, tooMany, tooLong } = useMemo(() => readNames(typed), [typed]);
  const setText = (patch: Partial<TextSpec>) => setSpec((s) => ({ ...s, text: { ...s.text, ...patch } }));
  const addFont = (f: FontEntry) => {
    setList((l) => [...l.filter((x) => x.id !== f.id), f]);
    setText({ fontId: f.id, fontName: f.name });
  };

  useEffect(() => {
    void fonts().list().then(setList);
  }, []);

  const wanted = useMemo(() => names.map((name) => {
    const text: TextSpec = { ...spec.text, content: name };
    return { name, text, key: JSON.stringify(text) };
  }), [names, spec.text]);

  // Draw the names one after the other, a moment after the last change.
  useEffect(() => {
    let live = true;
    setFailed(null);
    const h = setTimeout(() => void (async () => {
      for (const w of wanted) {
        if (!live) return;
        if (drawn.current.has(w.key)) continue;
        try {
          const r = await fonts().outlines(w.text.fontId, w.text);
          if (drawn.current.size > 300) drawn.current.clear();
          drawn.current.set(w.key, r);
        } catch (e) {
          if (live) setFailed({ key: w.key, why: errorText(e) });
          return;
        }
        if (live) redraw((n) => n + 1);
      }
    })(), 250);
    return () => { live = false; clearTimeout(h); };
  }, [wanted]);

  const letters = wanted.map((w) => drawn.current.get(w.key));
  const doneCount = letters.filter(Boolean).length;
  const allDrawn = wanted.length > 0 && doneCount === wanted.length;
  const blank = wanted.filter((_, i) => letters[i] && !letters[i]!.regions.length).map((w) => w.name);
  const sharedCutter = spec.cutter && spec.shape !== 'auto';

  const settings = useMemo(() => {
    const d = stampSettingsForMount(spec.mode, mountOf(spec.hole, spec.lock), undefined, spec.sizeMm);
    return { ...d, backing: { ...d.backing, shape: spec.shape } };
  }, [spec.mode, spec.hole, spec.lock, spec.sizeMm, spec.shape]);
  // One object per complete set of inputs: results are only used for the inputs they were made from.
  const round = useMemo(() => ({ wanted, settings }), [wanted, settings]);
  const canSize = allDrawn && !blank.length;
  useEffect(() => {
    if (!canSize) return;
    let live = true;
    void (async () => {
      try {
        const arts = round.wanted.map((w) => ({ detail: drawn.current.get(w.key)!.regions, silhouette: drawn.current.get(w.key)!.regions }));
        const size = round.settings.backing.shape === 'auto' ? null : await kernel.sharedShapeSize(arts, round.settings);
        const s = size ? { ...round.settings, backing: { ...round.settings.backing, sizing: 'manual' as const, ...size } } : round.settings;
        const outlines = await Promise.all(arts.map((a) => kernel.cookiePreview({ kind: 'stamp', artwork: { ...a, source: null, text: null }, settings: s } as unknown as StampNode, defaultCutterSettings()).then((r) => r.outline)));
        if (live) setReady({ of: round, size, outlines });
      } catch (e) {
        if (live) setSizeError({ of: round, why: errorText(e) });
      }
    })();
    return () => { live = false; };
  }, [canSize, round]);

  const made = ready?.of === round ? ready : null;
  const problem = failed && wanted.some((w) => w.key === failed.key) ? failed.why : sizeError?.of === round ? sizeError.why : null;
  const issues = allDrawn ? letters.flatMap((l) => l!.notes) : [];
  const notes = plainNotes(issues, { of: 'text', thickened: letters.some((l) => l?.grown) });
  const details = allDrawn ? letters.flatMap((l, i) => l!.notes.map((n) => `${wanted[i]!.name}: ${L.text(n.message)}`)) : [];
  const blocking = issues.some((n) => n.severity === 'error') || blank.length > 0;
  const waiting = wanted.length > 0 && !made && !problem && !blocking;

  const n = names.length;
  // A glued handle stays in its stamp, so each stamp gets one; the push-on handle serves them all.
  const sharedHandle = !isGluedMount(handleRevision(spec.hole, mountRevision(mountOf(spec.hole, spec.lock))));
  const apply = () => {
    if (!made) return;
    try {
      const backing: Partial<BackingSettings> = { shape: spec.shape, ...(made.size ? { sizing: 'manual' as const, ...made.size } : {}) };
      A.roomForSet();
      const ids = commands.addCookieSets(docStore, wanted.map((w) => {
        const { regions } = drawn.current.get(w.key)!;
        return { name: w.name, mode: spec.mode, artwork: { detail: regions, silhouette: regions, source: null, text: w.text }, cutter: spec.cutter, hole: spec.hole, handle: spec.handle, lock: spec.lock, handleSizeMm: spec.sizeMm, backing, partNames: n > 1 ? { ...(sharedCutter ? { cutter: 'Cutter for all names' } : {}), ...(sharedHandle ? { handle: 'Handle for all names' } : {}) } : {} };
      }), { cutter: sharedCutter, handle: sharedHandle });
      A.setSelection([ids[0]!.stampId]);
      onDone();
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  const stamps = `${n} stamp${n === 1 ? '' : 's'}`;
  const parts = [stamps, spec.cutter && (sharedCutter || n === 1 ? 'one cutter' : `${n} cutters`), spec.handle && (sharedHandle || n === 1 ? 'one handle' : `${n} handles`)].filter(Boolean) as string[];
  const youGet = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];

  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal modal-wide simple" role="dialog" aria-label="Make several names" data-testid="names-dialog" onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') onClose(); }}>
        <div className="modal-head">
          <h2><Cookie size={18} /> {START_TITLE}</h2>
          <StudioTabs active="name" />
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="import-body">
          <div className="import-preview">
            <div className="names-stage" data-testid="names-preview" role="group" aria-label="Your cookies" tabIndex={0}>
              {n === 0 ? <p className="hint picture-wait">Type a few names to see your cookies</p> : (
                <ul className={`names-grid${n <= 8 ? ' few' : ''}`}>
                  {wanted.map((w, i) => (
                    <li key={w.key} className={blank.includes(w.name) ? 'bad' : ''}>
                      {made && letters[i]
                        ? <CookiePicture outline={made.outlines[i]!} art={letters[i]!.regions} cutter={false} label={`Cookie that says ${w.name}`} testId={`names-cookie-${i}`} />
                        : <span className="names-wait" aria-hidden />}
                      <span>{w.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <p className="names-status" role="status" data-testid="names-status">
              {waiting ? (allDrawn ? 'Finding one size for all names…' : `Drawing your cookies: ${doneCount} of ${n} ready`)
                : made?.size ? `Every cookie is about ${L.size([made.size.widthMm, made.size.heightMm], 0)}` : '\u00a0'}
            </p>
            <CookieLegend cutter={false} />
            <div className="stage-notes">
              <PlainNotes testId="names-notes" notes={notes} details={details}
                action={() => <button type="button" className="btn" onClick={() => setText({ thicken: { ...spec.text.thicken, enabled: true } })} data-testid="names-fix-thin">Make them thicker</button>} />
            </div>
            <SizePicker label="Letter size" note="the same for every name" sizes={LETTER_SIZES} value={spec.text.capHeightMm} min={0.5} max={500} step={0.5} onChange={(v) => setText({ capHeightMm: v })} testId="names-cap" />
          </div>
          <div className="import-controls">
            <HowMany several onOne={() => onOne({ ...spec, text: { ...spec.text, content: names[0] ?? start.text.content } })} onSeveral={() => undefined} />
            <label className="stack-field big-text">
              <span>One name on each line <HelpMark name="How do I add names?">You can also paste a list with commas.</HelpMark></span>
              <textarea className="text-input text-content names-list" rows={4} value={typed} maxLength={4000} placeholder={'Mia\nLeo\nAnna'} onChange={(e) => setTyped(e.target.value)} data-testid="names-list" autoFocus />
            </label>
            {repeated.length > 0 && <p className="hint" data-testid="names-repeated">{repeated.join(', ')} {repeated.length === 1 ? 'is' : 'are'} in the list more than once. One stamp is enough, so each is made once.</p>}
            {tooMany > 0 && <div className="alert alert-error" role="alert" data-testid="names-too-many">You can make up to {MAX_NAMES} names at a time. The last {tooMany} {tooMany === 1 ? 'is' : 'are'} left out.</div>}
            {tooLong.length > 0 && <div className="alert alert-error" role="alert" data-testid="names-too-long">{tooLong.length === 1 ? 'One name is' : `${tooLong.length} names are`} longer than {MAX_NAME_LETTERS} letters and left out.</div>}
            {blank.length > 0 && <div className="alert alert-error" role="alert" data-testid="names-blank">This font cannot write {blank.join(', ')}. Pick another font.</div>}
            {problem && <div className="alert alert-error" role="alert" data-testid="names-error">These names could not be made. Try another font, cookie shape or letter size.<details className="note-details"><summary>Details</summary>{problem}</details></div>}
            <h3 className="start-step">Font</h3>
            <FontPicker list={list} value={spec.text.fontId} sample={(names[0] ?? '').slice(0, 24)} onPick={(f) => setText({ fontId: f.id, fontName: f.name })} onRemoved={(id) => setList((l) => l.filter((x) => x.id !== id))} />
            <h3 className="start-step">Cookie shape</h3>
            <ShapePicker value={spec.shape} onChange={(shape) => setSpec((o) => ({ ...o, shape }))} testId="names-shape" />
            {spec.cutter && <p className="hint" data-testid="names-cutter-note">{sharedCutter ? 'All cookies get the same shape and size, so one cutter is enough.' : 'Every name gets its own shape, so each needs its own cutter.'}</p>}
            <details className="more-options disclosure">
              <summary>More options</summary>
              <div className="more-body">
                <StampTypePicker value={spec.mode} onChange={(mode) => setSpec((o) => ({ ...o, mode }))} testId="names-create" />
                <SetParts prefix="names" value={spec} onChange={(v) => setSpec((s) => ({ ...s, ...v }))} />
                <FontImport onImported={addFont} />
              </div>
            </details>
          </div>
        </div>
        <div className="modal-actions">
          <p className="you-get" data-testid="you-get">
            {n > 0 && <span>You get {youGet}{spec.handle && n > 1 && sharedHandle ? ' that fits every stamp' : ''}. You can change everything later.</span>}
            {n > 0 && handleLine(spec) && <small>{handleLine(spec)}</small>}
          </p>
          <button type="button" className="btn" onClick={onDone}>Cancel</button>
          <MainButton ready={!!made && !blocking} waiting={waiting} onPress={apply} testId="names-apply">{n > 1 ? `Make ${n} cookies` : 'Make my cookie'}</MainButton>
        </div>
      </div>
    </div>
  );
}
