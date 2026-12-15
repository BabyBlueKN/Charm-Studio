import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { KernelClient, type KernelSnapshot } from '@charm-studio/kernel/browser';
import { docStore, useApp } from '../state/app';
import { context, draftEdit } from './tools';
import { designContext, draftDesignEdit } from './designCommands';
import { useWorkspace } from '../state/workspace';
import { useShapeLibrary } from '../state/shapeLibrary';
import { textRegions } from '../state/artworkSources';

type DimensionDraft = ReturnType<typeof draftEdit>;
type DesignDraft = Awaited<ReturnType<typeof draftDesignEdit>>;
type Draft = DimensionDraft | DesignDraft;
const isDesignDraft = (d: Draft): d is DesignDraft => 'lines' in d;
/**
 * What the user typed survives the panel remounting (a selection or document change can rebuild the
 * inspector, notably while the kernel re-evaluates); kept for the session only.
 */
/**
 * Pairing with the local MCP companion, kept in this browser: `npm run mcp` opens the app with the
 * code after "#charm-pair=" (never sent to the server); it is stored here and removed from the address.
 */
const PAIR_KEY = 'charm.mcp.pairing', CONNECT_KEY = 'charm.mcp.connected';
const store = (() => { try { return window.localStorage; } catch { return null; } })();
if (typeof location !== 'undefined') {
  const m = /^#charm-pair=([A-Za-z0-9_-]{32,128})$/.exec(location.hash);
  if (m) {
    store?.setItem(PAIR_KEY, m[1]!);
    history.replaceState(null, '', location.pathname + location.search);
  }
}
const typed = { model: '', prompt: '', reviewModel: '' };
const typedListeners = new Set<() => void>();
const subscribeTyped = (f: () => void) => { typedListeners.add(f); return () => { typedListeners.delete(f); }; };
/**
 * An external store, not component state: a panel instance that started rendering before the user
 * typed (a remount racing a keystroke on a slow machine) re-reads the value when it commits instead
 * of showing an empty field.
 */
function useTyped(k: keyof typeof typed) {
  const v = useSyncExternalStore(subscribeTyped, () => typed[k]);
  return [v, (x: string) => { typed[k] = x; for (const f of typedListeners) f(); }] as const;
}
export function Assistant({ id, region }: { id: string; region?: number }) {
  const [connection, setConnection] = useState<{ mcp: boolean; providers: string[] }>();
  const [provider, setProvider] = useState('');
  const [checking, setChecking] = useState(false);
  const local = location.origin === 'http://127.0.0.1:4173';
  async function checkConnection() {
    if (!local) return;
    setChecking(true);
    try {
      const response = await fetch('/__charm_status', { redirect: 'error', cache: 'no-store' });
      if (!response.ok) throw new Error();
      const available = await response.json();
      if (!Array.isArray(available.providers)) throw new Error();
      setConnection(available);
      setProvider(available.providers[0] ?? '');
    } catch {
      setConnection(undefined);
    } finally {
      setChecking(false);
    }
  }
  const [model, setModel] = useTyped('model');
  const [prompt, setPrompt] = useTyped('prompt');
  const [status, setStatus] = useState('');
  const [usage, setUsage] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [evidence, setEvidence] = useState('');
  const [reviewModel, setReviewModel] = useTyped('reviewModel');
  const reviewer = provider === 'Claude' ? 'OpenAI' : 'Claude';
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  // Stay connected: keep the current design shared with the local MCP client, re-shared after every
  // change, proposal or expiry, so Claude or Codex can always read it and send an edit.
  const [connected, setConnectedState] = useState(() => store?.getItem(CONNECT_KEY) === '1' && !!store?.getItem(PAIR_KEY));
  // The choice is remembered, so a paired browser reconnects by itself next time.
  const setConnected = (on: boolean) => { setConnectedState(on); if (on) store?.setItem(CONNECT_KEY, '1'); else store?.removeItem(CONNECT_KEY); };
  const [sharing, setSharing] = useState(false);
  const [retry, setRetry] = useState(0);
  // Read when a proposal arrives, not when its share began (a share can wait for minutes).
  const now = useRef({ connected, live });
  now.current = { connected, live };
  const pairing = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const project = useApp((s) => s.project);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const node = project.nodes[id];
  // A stamp with editable pieces gets piece edits (delete, heights, move, solid, add shapes, ...).
  const designMode = region === undefined && node?.kind === 'stamp' && !!node.artwork.design;
  const library = useShapeLibrary((s) => s.shapes);
  const pieces = designMode ? designContext(project, id, pieceSel.stampId === id ? pieceSel.ids : [], library) : null;
  const selected = context(project, id, region);
  const kind = pieces ? 'design' : selected.kind;
  useEffect(() => {
    const unsubscribe = docStore.subscribe(() => {
      active.current?.abort();
      setDraft(undefined);
      setStatus('Document changed. Previous proposals cleared.');
    });
    return () => { unsubscribe(); active.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!connected || busy || sharing || draft || active.current) return;
    void request(true, false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, busy, sharing, draft, retry, project]);
  // A different piece selection changes what "this" means to the client: share again with it.
  useEffect(() => {
    if (connected && sharing) active.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieceSel]);
  useEffect(() => () => { active.current?.abort(); }, []);
  function apply(change: Draft) {
    try {
      change.commit();
      setStatus('Applied. Use Undo to revert this edit.');
    } catch (e) { setStatus(String(e)); }
    setDraft(undefined);
  }
  async function request(external = false, review = false, hold = false) {
    const abort = new AbortController();
    active.current = abort;
    const rev = docStore.revision;
    // A held share waits for minutes: the panel stays usable (and can disconnect) until a proposal arrives.
    if (hold) setSharing(true);
    else setBusy(true);
    setStatus(review ? 'Requesting a read-only review…' : hold ? 'Connected. Ask Claude or Codex for an edit; it reads the current design.' : external ? 'Sharing dimensions for 45 seconds. Waiting for one proposal…' : 'Requesting a proposal…');
    if (!review) {
      setDraft(undefined);
      setEvidence('');
    }
    setUsage('');
    let worker: KernelClient | undefined;
    try {
      const r = await fetch(external ? '/__charm_mcp' : '/__charm', {
        method: 'POST', signal: abort.signal, redirect: 'error',
        headers: { Authorization: 'Bearer ' + pairing.current!.value, 'Content-Type': 'application/json' },
        body: JSON.stringify(review ? { review, provider: reviewer, model: reviewModel, prompt: 'Review this draft', kind, summary: evidence } : { ...(external ? (hold ? { hold: true } : {}) : { prompt, model, provider }), kind, summary: JSON.stringify(pieces ?? selected) }),
      });
      if (!r.ok) throw new Error(({ 400: 'Check model allowlist and input.', 403: 'Check pairing code and local origin.', 408: 'Session expired.', 409: 'Another selection is being shared.',
        429: 'Rate or session limit reached.' } as Record<number, string>)[r.status] ?? 'Provider or companion unavailable.');
      const result = await r.json();
      abort.signal.throwIfAborted();
      if (hold) { setSharing(false); setBusy(true); }
      if (!external) setUsage(result.usage.input + ' input · ' + result.usage.output + ' output tokens · ' + result.remaining + ' requests left');
      if (!result.args) { setStatus(result.reply); return; }
      if (review) throw new Error('Reviewer cannot edit');
      const proposal: Draft = pieces ? await draftDesignEdit(docStore, rev, id, result.args, library, textRegions) : draftEdit(docStore, rev, id, result.args, region);
      setStatus('Checking the draft in OpenCASCADE…');
      worker = new KernelClient();
      const validation = new Promise<KernelSnapshot>((resolve, reject) => {
        abort.signal.addEventListener('abort', () => reject(new Error('Cancelled')), { once: true });
        worker!.onResult = resolve;
        worker!.update(proposal.project, 'performance');
        void worker!.whenIdle().then((ok) => { if (!ok) reject(new Error('Draft evaluation failed')); });
      });
      const { results } = await validation;
      abort.signal.throwIfAborted();
      const nodes = [...results.values()];
      const failed = nodes.find((n) => n.error);
      if (failed || !results.get(id)?.bounds) throw new Error(failed?.error || 'Draft has no measured bounds');
      const warnings = nodes.flatMap((n) => n.issues ?? []).filter((x) => x.severity !== 'info');
      active.current = null;
      if (region === undefined && (!external || now.current.connected) && now.current.live && !warnings.length) apply(proposal);
      else {
        const measured = results.get(id)!;
        if (!external) setEvidence(JSON.stringify({ selected: pieces ? { designSize: pieces.designSize, pieces: pieces.pieces.length } : selected, changes: isDesignDraft(proposal) ? proposal.lines : proposal.patch, draftBounds: measured.bounds,
          volumeMm3: measured.volume, measurements: measured.info, warnings: warnings.slice(0, 5).map((w) => w.code) }));
        setDraft(proposal);
        setStatus(['Draft rebuilt. Review dimensions before applying.', ...warnings.map((w) => w.message)].join(' '));
      }
    } catch (e) {
      const message = String(e);
      if (hold && /pairing code/.test(message)) setConnected(false);
      setStatus(abort.signal.aborted ? (docStore.revision !== rev ? 'Document changed. Request a new proposal once geometry is ready.' : 'Cancelled.') : message);
      // Expiry and a share still closing are routine while connected: share again shortly.
      if (hold && !abort.signal.aborted) setTimeout(() => setRetry((k) => k + 1), /Session expired/.test(message) ? 0 : 2000);
    }
    finally { worker?.dispose(); if (active.current === abort) active.current = null; setBusy(false); setSharing(false); }
  }
  return <details onToggle={e => {
    if (e.currentTarget.open && !connection && !checking) void checkConnection();
  }} style={{ resize: 'vertical', overflow: 'auto', minHeight: 30 }}>
    <summary>Charm design assistant</summary>
    <p className="hint">Claude &amp; Codex · Local MCP</p>
    {checking ? <p role="status">Checking local companion...</p> : !connection ? <>
      <p className="hint">Run <code>npm run mcp</code> in a private terminal from the Charm Studio folder. Use the client settings printed there to configure Claude or Codex.</p>
      {local ? <button className="btn" onClick={() => void checkConnection()}>Check again</button> :
        <p className="hint">Save this project and open it in the companion window. Each address has separate browser storage.</p>}
    </> : <>
    <p className="readout">{pieces ? `${selected.standard} · ${pieces.pieces.length} pieces${pieces.designSize ? ` · ${pieces.designSize[0]} × ${pieces.designSize[1]} mm` : ''}${pieces.pieces.some((p) => 'selected' in p) ? ` · ${pieces.pieces.filter((p) => 'selected' in p).length} selected` : ''}`
      : `${selected.standard} · ${Object.entries(selected.dimensions).map(([k,v]) => k + ' ' + Number(v.toFixed(6))).join(' · ')}`}</p>
    {connection.mcp && <label className="hint" style={{ display: 'block' }}><input type="checkbox" data-testid="assistant-connect" checked={connected}
      onChange={(e) => {
        if (e.target.checked && !pairing.current?.value) { setStatus('Enter the local pairing code first.'); return; }
        setConnected(e.target.checked);
        if (!e.target.checked) active.current?.abort();
      }} /> Stay connected · keeps the current design shared with Claude or Codex, re-shared after every change</label>}
    {connection.mcp && connected && region === undefined && <label className="hint" style={{ display: 'block' }}><input type="checkbox" data-testid="assistant-auto-apply" checked={live} onChange={(e) => setLive(e.target.checked)} /> Apply proposals automatically when they have no warnings (Undo reverts each one)</label>}
    {sharing && <p className="hint" data-testid="assistant-connected">Connected · waiting for an edit from Claude or Codex</p>}
    <fieldset disabled={busy} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
      <input aria-label="Local pairing code" placeholder="Local pairing code" type="password" autoComplete="off" ref={pairing}
        defaultValue={store?.getItem(PAIR_KEY) ?? ''} onChange={(e) => { if (/^[A-Za-z0-9_-]{32,128}$/.test(e.target.value)) store?.setItem(PAIR_KEY, e.target.value); }} />
      {connection.mcp ? <>
        <p className="hint">MCP bridge ready. Any paired client can read the displayed {pieces ? 'design' : 'dimensions'}, mode and standard. Ask Claude or Codex to inspect it and propose an edit. You decide whether to apply it.</p>
        {!connected && <button className="btn" onClick={() => void request(true)}>Share {pieces ? 'design' : 'dimensions'} with local MCP · 45 s</button>}
      </> : <p className="hint">Restart with <code>npm run mcp</code> to enable sharing.</p>}
      {provider && <>
      <p className="hint">{pieces ? <>Sends your request and a list of the design's pieces (position, size, holes, height), its size and the standard to {provider}. API charges may apply.</> : <>Sends your request and the selected {selected.kind} dimensions, mode and standard to {provider}. API charges may apply.</>}</p>
      <select aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value); setModel(''); setDraft(undefined); setStatus(''); }}>
        {connection.providers.map(name => <option key={name}>{name}</option>)}
      </select>
      <input aria-label="Model" placeholder="Allowed model ID" value={model} onChange={(e) => setModel(e.target.value)} />
      <textarea aria-label="Request" placeholder={pieces ? 'Describe an edit, e.g. make the selected buttons solid' : 'Describe a dimension change'} maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      {region !== undefined ? <p className="hint">Region {region + 1} · Review required. Overlapping details can merge.</p> : <label><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live edit · automatically apply if no warnings</label>}
      <button className="btn" disabled={!model || !prompt.trim()} onClick={() => void request()}>Send to {provider}</button>
      </>}
    </fieldset>
    {busy && <button className="btn" onClick={() => active.current?.abort()}>Cancel</button>}
    <p role="status">{status}</p><small>{usage}</small>
    {draft && !busy && <>
      {isDesignDraft(draft) ? <ol className="assistant-ops" data-testid="assistant-ops">{draft.lines.map((l, i) => <li key={i}>{l}</li>)}</ol>
        : Object.entries(draft.patch).map(([field, value]) => <p key={field}>{field} {draft.before.dimensions[field]} → {value}</p>)}
      {evidence && connection.providers.includes(reviewer) && <>
        <p className="hint">Send the dimensions, proposed changes, measured draft bounds, volume and issue codes to {reviewer} for a read-only second opinion. API charges may apply.</p>
        <input aria-label="Reviewer model" value={reviewModel} onChange={(e) => setReviewModel(e.target.value)} placeholder={reviewer + ' model ID'} />
        <button className="btn" disabled={!reviewModel} onClick={() => void request(false, true)}>Review with {reviewer}</button>
      </>}
      <button className="btn" onClick={() => apply(draft)}>Apply</button>
      <button className="btn" onClick={() => { setDraft(undefined); setStatus('Rejected.'); }}>Reject</button>
    </>}
    </>}
  </details>;
}
