import { useEffect, useRef, useState } from 'react';
import { contourDefaults, stampDefaults } from '@charm-studio/defaults';
import { pairingCode } from '../ai/pairing';
import { openImport } from '../state/pages';

/**
 * Redraw with ChatGPT: a photo of a real cookie plus a sentence ("the bear on the bottom left,
 * smaller tie") becomes flat line art in the house style (docs/ARTWORK_STYLE.md) at the printable
 * minimums of the standard, then opens in the picture import like a chosen file. Runs on the local
 * companion (`npm run mcp`), which uses the user's own Codex sign-in.
 */
type State = { kind: 'idle' } | { kind: 'busy'; since: number } | { kind: 'done'; raw: Blob; saved: string } | { kind: 'error'; message: string };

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
  const [available, setAvailable] = useState<boolean | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [request, setRequest] = useState('');
  const [longestMm, setLongestMm] = useState<number>(stampDefaults.nominalLongestMm);
  const [basis, setBasis] = useState<'stamp' | 'bore'>('stamp');
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [angle, setAngle] = useState(0);
  const [view, setView] = useState<{ url: string; blob: Blob } | null>(null);
  const [, tick] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/__charm_status').then((r) => (r.ok ? r.json() : null)).then((s) => setAvailable(!!s?.redraw && !!pairingCode()), () => setAvailable(false));
    return () => abort.current?.abort();
  }, []);
  // The straightened drawing, redone when the rotation changes.
  useEffect(() => {
    if (state.kind !== 'done') { setView(null); return; }
    let live = true, url = '';
    rotatePng(state.raw, angle).then((blob) => {
      if (!live) return;
      url = URL.createObjectURL(blob);
      setView({ url, blob });
    }, () => live && setState({ kind: 'error', message: 'Could not read the redrawn picture.' }));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [state, angle]);
  useEffect(() => {
    if (state.kind !== 'busy') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [state.kind]);

  if (available === null) return null;
  if (!available) {
    return <p className="hint" data-testid="redraw-unavailable">Redraw with ChatGPT needs the local companion: run <code>npm run mcp</code> and sign in to Codex.</p>;
  }

  const run = async () => {
    if (!photo || !request.trim()) return;
    const type = photo.type;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(type)) { setState({ kind: 'error', message: 'Use a PNG, JPG or WebP photo.' }); return; }
    const image = await new Promise<string>((done, fail) => {
      const r = new FileReader();
      r.onload = () => done(String(r.result).split(',')[1] ?? '');
      r.onerror = () => fail(r.error);
      r.readAsDataURL(photo);
    });
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setState({ kind: 'busy', since: Date.now() });
    try {
      const r = await fetch('/__charm_redraw', {
        method: 'POST', signal: ctrl.signal,
        headers: { Authorization: 'Bearer ' + pairingCode(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ image, type, request, longestMm, minLineMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || typeof data.image !== 'string') throw new Error(data.reason || (r.status === 403 ? 'Not paired: restart npm run mcp.' : 'The redraw failed.'));
      const bytes = Uint8Array.from(atob(data.image), (c) => c.charCodeAt(0));
      setAngle(typeof data.angle === 'number' && Number.isFinite(data.angle) ? data.angle : 0);
      setState({ kind: 'done', raw: new Blob([bytes], { type: 'image/png' }), saved: data.saved ?? '' });
    } catch (e) {
      if (ctrl.signal.aborted) { setState({ kind: 'idle' }); return; }
      setState({ kind: 'error', message: e instanceof Error ? e.message : 'The redraw failed.' });
    }
  };

  const use = () => {
    if (state.kind !== 'done' || !view) return;
    const name = (photo?.name.replace(/\.[^.]+$/, '') || 'redraw') + ' redraw';
    openImport({ file: new File([view.blob], name + '.png', { type: 'image/png' }), longestMm, basis, name });
  };

  const busy = state.kind === 'busy';
  return (
    <div className="redraw" data-testid="redraw">
      <p className="hint">Redraw a photo of a real cookie as flat line art in your house style, then import it. Uses your ChatGPT sign-in through Codex; about 1 to 2 minutes.</p>
      <label className="field"><span className="field-label">Photo</span><input type="file" accept="image/png,image/jpeg,image/webp" data-testid="redraw-photo" disabled={busy}
        onChange={(e) => { setPhoto(e.target.files?.[0] ?? null); setState({ kind: 'idle' }); }} /></label>
      <label className="field"><span className="field-label">What to make</span><textarea rows={2} maxLength={600} data-testid="redraw-request" disabled={busy} value={request}
        placeholder="The brown bear on the bottom left, smaller tie" onChange={(e) => setRequest(e.target.value)} /></label>
      <label className="field"><span className="field-label">Size (mm)</span><input type="number" min={10} max={400} step={1} data-testid="redraw-size" disabled={busy} value={longestMm}
          onChange={(e) => setLongestMm(Number(e.target.value))} /></label>
      <label className="field"><span className="field-label">Size applies to</span><select data-testid="redraw-basis" disabled={busy} value={basis} onChange={(e) => setBasis(e.target.value as 'stamp' | 'bore')}>
          <option value="stamp">Stamp footprint</option>
          <option value="bore">Cutter inside</option>
        </select></label>
      <div className="redraw-actions">
        {busy
          ? <><span role="status" data-testid="redraw-status">Redrawing… {Math.round((Date.now() - state.since) / 1000)} s</span>
            <button type="button" className="btn" onClick={() => abort.current?.abort()}>Cancel</button></>
          : <button type="button" className="btn" data-testid="redraw-run" disabled={!photo || !request.trim() || !(longestMm >= 10 && longestMm <= 400)} onClick={run}>
            {state.kind === 'done' ? 'Redraw again' : 'Redraw with ChatGPT'}</button>}
      </div>
      {state.kind === 'error' && <p role="alert" data-testid="redraw-error">{state.message}</p>}
      {state.kind === 'done' && <>
        {view && <img className="redraw-result" src={view.url} alt="Redrawn line art" data-testid="redraw-result" />}
        <label className="field"><span className="field-label">Rotation (° clockwise)</span><input type="number" min={-90} max={90} step={0.5} data-testid="redraw-angle" value={angle}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v) <= 90) setAngle(v); }} /></label>
        {state.saved && <p className="hint">Saved as {state.saved}</p>}
        <button type="button" className="btn btn-primary" data-testid="redraw-use" disabled={!view} onClick={use}>Preview the cookie set</button>
        <p className="hint">The import preview shows the exact stamp and cutter at full size, and marks anything it had to change to meet the standard. Nothing is built until you add the set there.</p>
      </>}
    </div>
  );
}
