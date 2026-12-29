import { useEffect, useRef, useState } from 'react';
import { contourDefaults, photoDefaults, stampDefaults } from '@charm-studio/defaults';
import { pairingCode } from '../ai/pairing';
import { openImport } from '../state/pages';
import { NumberField } from './NumberField';
import { useSimple } from '../state/uiMode';
import { SizePicker } from './StartParts';
import { drawingPng } from '../ai/redrawSvg';
import { readyPhoto, toBase64 } from '../ai/sendPhoto';

type Provider = 'ChatGPT' | 'Claude';
const preference = 'charm.redraw.provider';
function preferred(): Provider {
  try { return localStorage.getItem(preference) === 'ChatGPT' ? 'ChatGPT' : 'Claude'; }
  catch { return 'Claude'; }
}
type Report = { rounds: number; checked: boolean; measured?: boolean; pass: boolean; hard: string[]; soft: string[] };
/** One redrawn cookie. */
type Item = { name: string; raw: Blob; angle: number; saved: string; report: Report | null };
type Busy = { since: number; item: number; items: number; round: number; rounds: number; stage: 'planning' | 'drawing' | 'checking' };
type State = { kind: 'idle' } | ({ kind: 'busy' } & Busy) | { kind: 'done'; items: Item[]; failed: string[]; photoName: string; longestMm: number; basis: 'stamp' | 'bore' }
  | { kind: 'error'; message: string };

/**
 * The last finished redraw, kept while the app is open: previewing one cookie leaves this page, and
 * the others are still here when the user comes back for them.
 */
let kept: Extract<State, { kind: 'done' }> | null = null;

const post = (body: unknown, signal?: AbortSignal) => fetch('/__charm_redraw', {
  method: 'POST', signal, headers: { Authorization: 'Bearer ' + pairingCode(), 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
/** Claude's drawing is kept and measured by the helper. When that fails the drawing is still there, and says it was not checked. */
async function finishDrawing(job: string, raw: Blob, signal: AbortSignal): Promise<Item> {
  const unchecked: Report = { rounds: 1, checked: false, pass: false, hard: [], soft: [] };
  const kept = await toBase64(raw).then((image) => post({ action: 'finish', job, image }, signal)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  signal.throwIfAborted();
  return { name: '', raw, angle: 0, saved: typeof kept?.saved === 'string' ? kept.saved : '', report: kept?.report ?? unchecked };
}
const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * The drawing turned clockwise by `deg` on white, the canvas grown to fit. The model draws in the
 * photo's orientation and reports this angle, so straightening never re-poses the artwork.
 */
export async function rotatePng(blob: Blob, deg: number): Promise<Blob> {
  if (!deg) return blob;
  const img = await createImageBitmap(blob);
  const r = (deg * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  const w = Math.ceil(img.width * c + img.height * s), h = Math.ceil(img.width * s + img.height * c);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.rotate(r);
  g.drawImage(img, -img.width / 2, -img.height / 2);
  img.close();
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('Rotation failed'))), 'image/png'));
}

export function RedrawPhoto() {
  const simple = useSimple();
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [choice, setChoice] = useState(preferred);
  const [photo, setPhoto] = useState<File | null>(null);
  const [reference, setReference] = useState<File | null>(null);
  const [request, setRequest] = useState('');
  const [longestMm, setLongestMm] = useState<number>(kept?.longestMm ?? stampDefaults.nominalLongestMm);
  const [basis, setBasis] = useState<'stamp' | 'bore'>(kept?.basis ?? 'stamp');
  const [state, setStateRaw] = useState<State>(kept ?? { kind: 'idle' });
  const setState = (s: State) => { if (s.kind === 'done') kept = s; setStateRaw(s); };
  const [, tick] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/__charm_status').then((r) => (r.ok ? r.json() : null)).then((s) => {
      const list = s?.redrawProviders ?? ['ChatGPT'];
      setProviders(s?.redraw && pairingCode() && Array.isArray(list)
        ? (['ChatGPT', 'Claude'] as const).filter(p => list.includes(p)) : []);
    }, () => setProviders([]));
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    if (state.kind !== 'busy') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [state.kind]);

  if (providers === null) return null;
  const provider = providers.includes(choice) ? choice : providers[0];
  if (!provider) {
    return (
      <div className="redraw" data-testid="redraw-unavailable">
        <p>No photo helper found.</p>
        <details><summary aria-label="How to set up photo redraw">?</summary>
          Install Codex or Claude Code on this computer and sign in. Then run <code>npm run mcp</code> in the Charm Studio folder and reload.
        </details>
      </div>
    );
  }

  const claude = provider === 'Claude';
  const extra = claude ? null : reference;
  const run = async () => {
    if (!photo || !request.trim()) return;
    if (!PHOTO_TYPES.includes(photo.type) || (extra && !PHOTO_TYPES.includes(extra.type))) { setState({ kind: 'error', message: 'Use PNG, JPG or WebP photos.' }); return; }
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    const since = Date.now();
    kept = null;
    setState({ kind: 'busy', since, item: 0, items: 0, round: 0, rounds: claude ? 1 : photoDefaults.rounds, stage: 'planning' });
    let job: string | null = null;
    try {
      const ready = await readyPhoto(photo), stamp = extra && await readyPhoto(extra);
      ctrl.signal.throwIfAborted();
      const r = await post({ action: 'start', provider, ...ready, ...(stamp ? { reference: stamp.image, referenceType: stamp.type } : {}),
        request, longestMm, minLineMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm }, ctrl.signal);
      const started = await r.json().catch(() => ({}));
      if (!r.ok || typeof started.job !== 'string') throw new Error(started.reason || (r.status === 403 ? 'Not paired: restart npm run mcp.' : 'The redraw could not start.'));
      job = started.job;
      // Plan the items, then for each: redraw, check, and redraw with fixes. Minutes, so poll.
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 1500));
        if (ctrl.signal.aborted) throw new DOMException('aborted', 'AbortError');
        const s = await (await post({ action: 'status', job }, ctrl.signal)).json();
        if (s.state === 'running') { setState({ kind: 'busy', since, item: s.item, items: s.items, round: s.round, rounds: s.rounds, stage: s.stage }); continue; }
        if (claude && s.state === 'done') {
          const item = await finishDrawing(job!, await drawingPng(s.svg), ctrl.signal);
          setState({ kind: 'done', items: [item], failed: [],
            photoName: photo.name.replace(/\.[^.]+$/, '') || 'redraw', longestMm, basis });
          return;
        }
        if (s.state === 'error' || !Array.isArray(s.items)) throw new Error(s.reason || 'The redraw failed.');
        const items: Item[] = s.items.map((it: { name: string; image: string; angle: number; saved: string; report: Report }) => ({
          name: it.name, raw: new Blob([Uint8Array.from(atob(it.image), (c) => c.charCodeAt(0))], { type: 'image/png' }),
          angle: Number.isFinite(it.angle) ? it.angle : 0, saved: it.saved ?? '', report: it.report ?? null,
        }));
        setState({ kind: 'done', items, failed: s.failed ?? [], photoName: photo.name.replace(/\.[^.]+$/, '') || 'redraw', longestMm, basis });
        return;
      }
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (job) void post({ action: 'cancel', job });
        setState({ kind: 'idle' });
        return;
      }
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'The redraw failed.' });
    }
  };

  const busy = state.kind === 'busy';
  const progress = (b: Busy) => claude ? 'Drawing' : b.stage === 'planning' ? 'Finding the cookies to make'
    : `${b.items > 1 ? `Cookie ${b.item} of ${b.items}, round` : 'Round'} ${b.round} of ${b.rounds}: ${b.stage === 'checking' ? 'checking against the photo' : b.round > 1 ? 'redrawing with fixes' : 'drawing'}`;
  const referenceField = (
    <label className="stack-field"><span>A printed stamp to match, if you have one</span><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="redraw-reference" disabled={busy}
      onChange={(e) => setReference(e.target.files?.[0] ?? null)} /></label>
  );
  return (
    <div className="redraw" data-testid="redraw">
      {providers.length > 1 && <label className="field"><span className="field-label">Draw with</span>
        <select data-testid="redraw-provider" disabled={busy} value={provider} onChange={e => {
          const next = e.target.value === 'Claude' ? 'Claude' : 'ChatGPT';
          setChoice(next);
          try { localStorage.setItem(preference, next); } catch { /* Keep the choice for this page. */ }
        }}>{providers.map(p => <option key={p}>{p}</option>)}</select>
      </label>}
      <p>{extra ? 'Both photos go' : 'Your photo goes'} to {provider} with your own {provider} sign-in. Each drawing uses some of your {provider} allowance.</p>
      {claude && <p className="hint" data-testid="redraw-untried">Drawings by Claude have not been tried with a real photo yet.</p>}
      <details><summary aria-label="How photo redraw works">?</summary>
        {claude ? 'Claude Code reads one photo and writes one line drawing. It is measured for lines that are too close together. Check it against your photo before you use it.'
          : <>ChatGPT uses your Codex sign-in. It takes a few minutes for each cookie. Each drawing is checked and measured, with up to {photoDefaults.rounds} rounds.</>}
      </details>
      <label className="stack-field"><span>Your photo</span><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="redraw-photo" disabled={busy}
        onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
      <label className="stack-field"><span>Which cookie do you want?</span><textarea rows={2} maxLength={photoDefaults.request} data-testid="redraw-request" disabled={busy} value={request}
        placeholder="The bear on the left, with a smaller tie" onChange={(e) => setRequest(e.target.value)} /></label>
      {simple
        ? <SizePicker label="Cookie size" note={basis === 'bore' ? 'inside the cutter' : 'longest side'} value={longestMm} min={10} max={400} disabled={busy} onChange={setLongestMm} testId="redraw-size" />
        : <NumberField label="Size" value={longestMm} min={10} max={400} disabled={busy} testId="redraw-size" onCommit={setLongestMm} />}
      {!simple && (
        <label className="field"><span className="field-label">Size applies to</span><select data-testid="redraw-basis" disabled={busy} value={basis} onChange={(e) => setBasis(e.target.value as 'stamp' | 'bore')}>
          <option value="stamp">Stamp footprint</option>
          <option value="bore">Cutter inside</option>
        </select></label>
      )}
      {!claude && ((!simple || reference) ? referenceField : <details className="more-options disclosure"><summary>More options</summary>{referenceField}</details>)}
      <div className="redraw-actions">
        {state.kind === 'busy'
          ? <><span role="status" data-testid="redraw-status">{progress(state)}… {Math.round((Date.now() - state.since) / 1000)} s</span>
            <button type="button" className="btn" onClick={() => abort.current?.abort()}>Cancel</button></>
          : <button type="button" className={`btn${state.kind === 'done' ? '' : ' btn-primary'}`} data-testid="redraw-run" disabled={!photo || !request.trim() || !(longestMm >= 10 && longestMm <= 400)} onClick={run}>
            {state.kind === 'done' ? 'Draw it again' : 'Draw my cookie'}</button>}
      </div>
      {state.kind === 'error' && <p role="alert" data-testid="redraw-error">{state.message}</p>}
      {state.kind === 'done' && <>
        {state.failed.map((f, i) => <p role="alert" key={i}>{f}</p>)}
        {state.items.map((it, i) => <RedrawResult key={i} index={i} item={it} several={state.items.length > 1}
          onAngle={(a) => { const items = state.items.slice(); items[i] = { ...it, angle: a }; setState({ ...state, items }); }}
          onUse={(blob) => {
            const name = (it.name || state.photoName) + ' redraw';
            openImport({ file: new File([blob], name + '.png', { type: 'image/png' }), longestMm: state.longestMm, basis: state.basis, name });
          }} />)}
        <p className="hint">Check the size and shape on the next page.</p>
      </>}
    </div>
  );
}

/** One redrawn cookie: the straightened drawing, its rotation, the check report and Preview. */
function RedrawResult({ item, index, several, onAngle, onUse }: { item: Item; index: number; several: boolean; onAngle: (deg: number) => void; onUse: (blob: Blob) => void }) {
  const [view, setView] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true, url = '';
    rotatePng(item.raw, item.angle).then((blob) => {
      if (!live) return;
      url = URL.createObjectURL(blob);
      setView({ url, blob });
    }, () => live && setError(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [item.raw, item.angle]);
  const r = item.report;
  const id = (t: string) => (index ? `${t}-${index + 1}` : t);
  return (
    <div className="redraw-item" data-testid={id('redraw-item')}>
      {several && <h4>{item.name || `Cookie ${index + 1}`}</h4>}
      {error && <p role="alert">Could not read the redrawn picture.</p>}
      {view && <img className="redraw-result" src={view.url} alt={`Redrawn line art${item.name ? ': ' + item.name : ''}`} data-testid={id('redraw-result')} />}
      <label className="field"><span className="field-label">Turn it (degrees to the right)</span><input type="number" min={-90} max={90} step={0.5} data-testid={id('redraw-angle')} value={item.angle}
        onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v) <= 90) onAngle(v); }} /></label>
      {r && <div className="redraw-report" data-testid={id('redraw-report')}>
        {r.measured ? (r.pass
          ? <p className="hint">Only the gaps between the lines were judged. They are wide enough to print.{r.soft.length > 0 && ' Look at the style notes too.'} Please compare the drawing with the photo yourself.</p>
          : <><p role="alert">Not right yet. You can draw it again:</p><ul>{r.hard.map((h, i) => <li key={i}>{h}</li>)}</ul></>)
          : !r.checked ? <p className="hint">The check did not run, so please compare the drawing with the photo yourself.</p>
          : r.pass ? <p className="hint">Checked against the photo: every part present, nothing extra, separate parts apart{r.rounds > 1 ? ` (after ${r.rounds} rounds)` : ''}.</p>
            : <><p role="alert">Still not right after {r.rounds} rounds:</p><ul>{r.hard.map((h, i) => <li key={i}>{h}</li>)}</ul></>}
        {r.soft.length > 0 && <details><summary>Style notes ({r.soft.length})</summary><ul>{r.soft.map((h, i) => <li key={i}>{h}</li>)}</ul></details>}
      </div>}
      {item.saved && <p className="hint">Saved as {item.saved}</p>}
      <button type="button" className="btn btn-primary" data-testid={id('redraw-use')} disabled={!view} onClick={() => view && onUse(view.blob)}>Use {several && item.name ? item.name : 'this drawing'}</button>
    </div>
  );
}
