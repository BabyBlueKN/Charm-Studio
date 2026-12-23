import { useEffect, useMemo, useRef, useState } from 'react';
import { Cookie, Type } from 'lucide-react';
import { setPartDefaults, studioDefaults } from '@charm-studio/defaults';
import { commands } from '@charm-studio/document';
import { docStore, toast, useApp, viewportRef } from '../state/app';
import * as A from '../state/actions';
import { libraryShapes, libraryUrl, type LibraryShape } from '../state/cookieLibrary';
import { NOT_TESTED } from '../state/wording';
import { Problem } from '../ui/Problem';
import { flowIssues } from '../state/flow';
import { exportBambu, savesShapesOnly, usePrinting } from '../printing/printing';
import { EXPORT_QUALITIES } from '../printing/exportQuality';
import { useCookieOutline } from '../ui/cookiePreview';
import { COOKIE_SIZES, CookiePicture } from '../ui/StartParts';
import { ViewportPanel } from '../ui/ViewportPanel';
import { RecoveryDialog, Toasts } from '../ui/Overlays';
import { prepare } from './prepare';
import './phone.css';

const preference = 'charm-studio:computer-layout';
const [min, max] = studioDefaults.shapeLongestRangeMm;

export function usePhone() {
  const [query] = useState(() => window.matchMedia('(width < 768px)'));
  const [small, setSmall] = useState(query.matches);
  const [computer, setComputer] = useState(() => {
    try { return localStorage.getItem(preference) === 'yes'; } catch { return false; }
  });
  useEffect(() => {
    const resize = () => setSmall(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, [query]);
  return small && !computer ? () => {
    setComputer(true);
    try { localStorage.setItem(preference, 'yes'); } catch { /* This visit only. */ }
  } : null;
}

type Draft = NonNullable<Awaited<ReturnType<typeof prepare>>>;

function fitCookie() {
  A.fitAll();
  // The display cookie sits beside the parts, outside the bounds used by Fit All.
  const view = viewportRef.current;
  if (view && useApp.getState().cookiePreview) {
    const camera = view.cameraView();
    view.setCameraView({ ...camera, half: camera.half * 1.45 });
  }
}

export function Phone({ computer }: { computer: () => void }) {
  const [shape, setShape] = useState<LibraryShape | null>(null);
  const [typing, setTyping] = useState(false);
  const [words, setWords] = useState('');
  const [number, setNumber] = useState(String(studioDefaults.stampFootprintMm));
  const mm = Number(number);
  const valid = mm >= min && mm <= max;
  const name = shape?.name ?? words.trim();
  const choice = useMemo(() => ({ shape, name, mm }), [shape, name, mm]);
  const [preview, setPreview] = useState<{ choice: typeof choice; draft?: Draft; error?: string }>();
  const [built, setBuilt] = useState<{ draft: Draft; project: typeof docStore.project }>();
  const [saving, setSaving] = useState(false);
  const check = useRef<HTMLElement>(null);
  const save = useRef<HTMLElement>(null);
  const project = useApp(s => s.project);
  const quality = usePrinting(s => s.exportQuality);
  const shapesOnly = quality === 'shapes' || savesShapesOnly(project, quality);
  const results = useApp(s => s.results);
  const current = useApp(s => s.resultsProject === s.project);
  const draft = preview?.choice === choice ? preview.draft : undefined;
  const outline = useCookieOutline(draft?.artwork ?? null, draft?.settings ?? null);
  const shown = !!draft && built?.draft === draft && built.project.id === project.id &&
    built.project.rootIds.length === project.rootIds.length && built.project.rootIds.every(id => project.nodes[id]);
  const issues = shown && current ? flowIssues(project, results, project.rootIds) : [];
  const parts = project.rootIds.filter(id => project.nodes[id]?.visible && project.nodes[id]?.role === 'solid');
  const ready = shown && current && parts.length > 0 && parts.every(id => results.get(id)?.bounds && !results.get(id)?.error);

  useEffect(() => {
    // Touch gestures also fire editor picks. Keep this view read-only until it unmounts.
    const view = viewportRef.current;
    if (!shown || !view) return;
    view.onPick = view.onBoxSelect = () => undefined;
  }, [shown]);

  useEffect(() => {
    if (!choice.name || !valid) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void prepare(choice, controller.signal).then(result => {
        if (!controller.signal.aborted && result) setPreview({ choice, draft: result });
      }).catch(() => {
        if (!controller.signal.aborted) setPreview({ choice, error: 'This cookie did not fit. Try a larger size or a shorter name.' });
      });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [choice, valid]);

  // The plate layout can move newly made parts after the first kernel result.
  useEffect(() => {
    if (shown && current) fitCookie();
  }, [shown, current, project]);

  function build() {
    if (!draft) return;
    A.newProject();
    A.renameProject(name);
    try {
      commands.addCookieSet(docStore, { name, artwork: draft.artwork, backing: { shape: draft.settings.backing.shape }, ...setPartDefaults });
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Try another size.', 'error');
      return;
    }
    setBuilt({ draft, project: docStore.project });
    requestAnimationFrame(() => check.current?.scrollIntoView());
  }

  return <div className="phone" data-testid="phone">
    <header><Cookie aria-hidden /><h1>{name || 'Cookie Cutter'}</h1>
      <button disabled={!ready} onClick={() => save.current?.scrollIntoView()}>Save</button>
    </header>
    <main>
      <section><h2>Choose a cookie</h2>
        <div className="phone-row">
          {libraryShapes.map(s => <button key={s.id} aria-pressed={shape === s} onClick={() => { setShape(s); setTyping(false); }}>
            <img src={libraryUrl(s.id)} alt="" />{s.name}
          </button>)}
          <button aria-pressed={typing} onClick={() => { setShape(null); setTyping(true); }}><Type aria-hidden />Type a name</button>
        </div>
        {typing && <label>Name<input value={words} placeholder="Mia" maxLength={40} onChange={e => setWords(e.target.value)} /></label>}
        <p>To turn a photo into a cookie, use a computer.</p>
      </section>
      <section><h2>Picture</h2>
        <div className="phone-picture" role="status">
          {draft ? <CookiePicture art={draft.artwork.detail} outline={outline ?? []} label={name + ' cookie'} />
            : !name ? 'Your cookie will appear here.' : !valid ? 'Check the size below.' :
              preview?.choice === choice ? preview.error : 'Drawing your cookie…'}
        </div>
      </section>
      <section><h2>Cutter size</h2>
        <label>Longest side (mm)<input type="number" inputMode="decimal" min={min} max={max} step="any" value={number} onChange={e => setNumber(e.target.value)} /></label>
        {!valid && <p role="alert">Choose a size from {min} to {max} mm.</p>}
        <input type="range" aria-label="Cookie size in millimetres" min={min} max={max} value={mm} onChange={e => setNumber(e.target.value)} />
        <div className="phone-row">{COOKIE_SIZES.map(s => <button key={s.id} aria-pressed={mm === s.mm} onClick={() => setNumber(String(s.mm))}>{s.label}<br />{s.mm} mm</button>)}</div>
        <button className="phone-primary" disabled={!draft || saving} onClick={() => shown ? check.current?.scrollIntoView() : build()}>See in 3D</button>
      </section>
      <section ref={check}><h2>Check</h2>
        {shown ? <>
          <div className="phone-view"><ViewportPanel /></div>
          <p>Drag with one finger to turn. Use two to move or pinch to zoom.</p>
          <button onClick={fitCookie}>Show everything</button>
          <p role="status">{!current ? 'Checking your parts…' : ready ? 'Look over your cutter and stamp before saving.' : 'Try another size before saving.'}</p>
          {issues.map((i, k) => <Problem key={k} message={i.message} severity={i.severity} />)}
        </> : <p>Choose a size and tap See in 3D to check your cookie.</p>}
      </section>
      <section ref={save}><h2>Save for printing</h2>
        <p>{NOT_TESTED.hold}</p>
        <p>{shapesOnly ? 'The file holds the shapes only, with no print settings. Choose your printer and filament in Bambu Studio.'
          : `The 3MF file has ${EXPORT_QUALITIES.find(q => q.id === quality)!.name} print settings for your printer. It has not been sliced: open it in Bambu Studio and check the layers before printing.`}</p>
        <button className="phone-primary" disabled={!ready || saving} onClick={() => { setSaving(true); void exportBambu().finally(() => setSaving(false)); }}>{shapesOnly ? 'Save shapes' : 'Save 3MF'}</button>
        <button disabled={!ready || saving} onClick={() => { setSaving(true); void A.exportStl(false).finally(() => setSaving(false)); }}>Save STL</button>
      </section>
      <footer>Drawing tools, the 3D Editor and Splitter need a bigger screen.
        <button onClick={computer}>Use the computer layout</button>
      </footer>
    </main>
    <Toasts /><RecoveryDialog />
  </div>;
}
