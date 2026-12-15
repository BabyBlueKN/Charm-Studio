import { useEffect, useRef, useState } from 'react';
import { contourDefaults, stampDefaults } from '@charm-studio/defaults';
import { pairingCode } from '../ai/pairing';
import { openImport } from '../state/pages';
import { useSimple } from '../state/uiMode';
import { SizePicker } from './StartParts';

/**
 * Redraw with ChatGPT: a photo of a real cookie plus a sentence ("the bear on the bottom left,
 * smaller tie") becomes flat line art in the house style (docs/ARTWORK_STYLE.md) at the printable
 * minimums of the standard, then opens in the picture import like a chosen file. Runs on the local
 * companion (`npm run mcp`), which uses the user's own Codex sign-in. What it needs, where the photo
 * goes, how long it takes and how many tries it makes are always on the page, in both modes.
 */
type Report = { rounds: number; checked: boolean; pass: boolean; hard: string[]; soft: string[] };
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
const base64 = (f: File) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result).split(',')[1] ?? '');
  r.onerror = () => fail(r.error);
  r.readAsDataURL(f);
});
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
  const [available, setAvailable] = useState<boolean | null>(null);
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
    fetch('/__charm_status').then((r) => (r.ok ? r.json() : null)).then((s) => setAvailable(!!s?.redraw && !!pairingCode()), () => setAvailable(false));
    return () => abort.current?.abort();
  }, []);
  useEffect(() => {
    if (state.kind !== 'busy') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [state.kind]);

  if (available === null) return null;
  if (!available) {
    return (
      <div className="redraw" data-testid="redraw-unavailable">
        <p>This needs the Charm Studio helper, a small program that is not running on this computer right now.</p>
        <p className="hint">To start it, run <code>npm run mcp</code> in the Charm Studio folder and sign in to Codex with your ChatGPT account. Then reload this page. A drawing works without it.</p>
      </div>
    );
  }

  const run = async () => {
    if (!photo || !request.trim()) return;
    if (!PHOTO_TYPES.includes(photo.type) || (reference && !PHOTO_TYPES.includes(reference.type))) { setState({ kind: 'error', message: 'Use PNG, JPG or WebP photos.' }); return; }
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    const since = Date.now();
    kept = null;
    setState({ kind: 'busy', since, item: 0, items: 0, round: 0, rounds: 3, stage: 'planning' });
    let job: string | null = null;
    try {
      const r = await post({ action: 'start', image: await base64(photo), type: photo.type, ...(reference ? { reference: await base64(reference), referenceType: reference.type } : {}),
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
  const progress = (b: Busy) => b.stage === 'planning' ? 'Finding the cookies to make'
    : `${b.items > 1 ? `Cookie ${b.item} of ${b.items}, round` : 'Round'} ${b.round} of ${b.rounds}: ${b.stage === 'checking' ? 'checking against the photo' : b.round > 1 ? 'redrawing with fixes' : 'drawing'}`;
  const referenceField = (
    <label className="stack-field"><span>A printed stamp to match, if you have one</span><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="redraw-reference" disabled={busy}
      onChange={(e) => setReference(e.target.files?.[0] ?? null)} /></label>
  );
  return (
    <div className="redraw" data-testid="redraw">
      <p>Pick a photo and say which cookie you want. You see the drawing before anything is made.</p>
      <p className="hint">Your photo goes to ChatGPT with your own ChatGPT sign-in (through Codex) and uses your ChatGPT allowance. It takes a few minutes for each cookie. Each drawing is checked against the photo and measured, and redrawn if something is wrong, up to 3 rounds.</p>
      <label className="stack-field"><span>Your photo</span><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="redraw-photo" disabled={busy}
        onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
      <label className="stack-field"><span>Which cookie do you want?</span><textarea rows={2} maxLength={600} data-testid="redraw-request" disabled={busy} value={request}
        placeholder="The brown bear on the bottom left, with a smaller tie. Or: the sleigh and the plaque, as two cutters" onChange={(e) => setRequest(e.target.value)} /></label>
      {simple
        ? <SizePicker label="Cookie size" note={basis === 'bore' ? 'inside the cutter' : 'longest side'} value={longestMm} min={10} max={400} disabled={busy} onChange={setLongestMm} testId="redraw-size" />
        : <label className="field"><span className="field-label">Size (mm)</span><input type="number" min={10} max={400} step={1} data-testid="redraw-size" disabled={busy} value={longestMm}
          onChange={(e) => setLongestMm(Number(e.target.value))} /></label>}
      {!simple && (
        <label className="field"><span className="field-label">Size applies to</span><select data-testid="redraw-basis" disabled={busy} value={basis} onChange={(e) => setBasis(e.target.value as 'stamp' | 'bore')}>
          <option value="stamp">Stamp footprint</option>
          <option value="bore">Cutter inside</option>
        </select></label>
      )}
      {(!simple || reference) ? referenceField : <details className="more-options disclosure"><summary>More options</summary>{referenceField}</details>}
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
        <p className="hint">Next you see the finished cookie and cutter at their real size, with anything we had to change so it prints. Nothing is made until you press the button there.{state.items.length > 1 ? ' The other cookies stay here for when you come back.' : ''}</p>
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
        {!r.checked ? <p className="hint">The check did not run, so please compare the drawing with the photo yourself.</p>
          : r.pass ? <p className="hint">Checked against the photo: every part present, nothing extra, separate parts apart{r.rounds > 1 ? ` (after ${r.rounds} rounds)` : ''}.</p>
            : <><p role="alert">Still not right after {r.rounds} rounds:</p><ul>{r.hard.map((h, i) => <li key={i}>{h}</li>)}</ul></>}
        {r.soft.length > 0 && <details><summary>Style notes ({r.soft.length})</summary><ul>{r.soft.map((h, i) => <li key={i}>{h}</li>)}</ul></details>}
      </div>}
      {item.saved && <p className="hint">Saved as {item.saved}</p>}
      <button type="button" className="btn btn-primary" data-testid={id('redraw-use')} disabled={!view} onClick={() => view && onUse(view.blob)}>Use {several && item.name ? item.name : 'this drawing'}</button>
    </div>
  );
}
