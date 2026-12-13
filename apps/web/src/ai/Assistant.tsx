import { useEffect, useRef, useState } from 'react';
import { KernelClient, type KernelSnapshot } from '@charm-studio/kernel/browser';
import { docStore, useApp } from '../state/app';
import { context, draftEdit } from './tools';

type Draft = ReturnType<typeof draftEdit>;
export function Assistant({ id, region }: { id: string; region?: number }) {
  const [provider, setProvider] = useState('OpenAI');
  const [model, setModel] = useState('');
  const [prompt, setPrompt] = useState('');
  const [status, setStatus] = useState('');
  const [usage, setUsage] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [evidence, setEvidence] = useState('');
  const [reviewModel, setReviewModel] = useState('');
  const reviewer = provider === 'Claude' ? 'OpenAI' : 'Claude';
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const pairing = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  const project = useApp((s) => s.project);
  const selected = context(project, id, region);
  useEffect(() => {
    const unsubscribe = docStore.subscribe(() => {
      active.current?.abort();
      setDraft(undefined);
      setStatus('Document changed. Previous proposals cleared.');
    });
    return () => { unsubscribe(); active.current?.abort(); };
  }, []);
  function apply(change: Draft) {
    try {
      change.commit();
      setStatus('Applied. Use Undo to revert this edit.');
    } catch (e) { setStatus(String(e)); }
    setDraft(undefined);
  }
  async function request(external = false, review = false) {
    const abort = new AbortController();
    active.current = abort;
    const rev = docStore.revision;
    setBusy(true);
    setStatus(review ? 'Requesting a read-only review…' : external ? 'Sharing dimensions for 45 seconds. Waiting for one proposal…' : 'Requesting a proposal…');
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
        body: JSON.stringify(review ? { review, provider: reviewer, model: reviewModel, prompt: 'Review this draft', kind: selected.kind, summary: evidence } : { ...(external ? {} : { prompt, model, provider }), kind: selected.kind, summary: JSON.stringify(selected) }),
      });
      if (!r.ok) throw new Error(({ 400: 'Check model allowlist and input.', 403: 'Check pairing code and local origin.', 408: 'Session expired.', 409: 'Another selection is being shared.',
        429: 'Rate or session limit reached.' } as Record<number, string>)[r.status] ?? 'Provider or companion unavailable.');
      const result = await r.json();
      abort.signal.throwIfAborted();
      if (!external) setUsage(result.usage.input + ' input · ' + result.usage.output + ' output tokens · ' + result.remaining + ' requests left');
      if (!result.args) { setStatus(result.reply); return; }
      if (review) throw new Error('Reviewer cannot edit');
      const proposal = draftEdit(docStore, rev, id, result.args, region);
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
      if (region === undefined && !external && live && !warnings.length) apply(proposal);
      else {
        const measured = results.get(id)!;
        if (!external) setEvidence(JSON.stringify({ selected, changes: proposal.patch, draftBounds: measured.bounds,
          volumeMm3: measured.volume, measurements: measured.info, warnings: warnings.slice(0, 5).map((w) => w.code) }));
        setDraft(proposal);
        setStatus(['Draft rebuilt. Review dimensions before applying.', ...warnings.map((w) => w.message)].join(' '));
      }
    } catch (e) { setStatus(abort.signal.aborted ? (docStore.revision !== rev ? 'Document changed. Request a new proposal once geometry is ready.' : 'Cancelled.') : String(e)); }
    finally { worker?.dispose(); active.current = null; setBusy(false); }
  }
  return <details style={{ resize: 'vertical', overflow: 'auto', minHeight: 30 }}>
    <summary>Charm design assistant</summary>
    <p className="hint">Sends your request and the selected {selected.kind} dimensions, mode and standard to {provider}. No artwork, name or project file is included. API charges may apply.</p>
    <p className="readout">{selected.standard} · {Object.entries(selected.dimensions).map(([k,v]) => k + ' ' + Number(v.toFixed(6))).join(' · ')}</p>
    <fieldset disabled={busy} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
      <select aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value); setModel(''); setDraft(undefined); setStatus(''); }}>
        <option>OpenAI</option><option>Claude</option>
      </select>
      <input aria-label="Model" placeholder="Allowed model ID" value={model} onChange={(e) => setModel(e.target.value)} />
      <input aria-label="Local pairing code" placeholder="Local pairing code" type="password" autoComplete="off" ref={pairing} />
      <textarea aria-label="Request" placeholder="Describe a dimension change" maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      {region !== undefined ? <p className="hint">Region {region + 1} · Review required. Overlapping details can merge.</p> : <label><input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} /> Live edit · automatically apply if no warnings</label>}
      <button className="btn" disabled={!model || !prompt.trim()} onClick={() => void request()}>Send to {provider}</button>
      {new URLSearchParams(location.search).has('mcp') &&
        <button className="btn" onClick={() => void request(true)}>Share dimensions with local MCP · 45 s</button>}
    </fieldset>
    {busy && <button className="btn" onClick={() => active.current?.abort()}>Cancel</button>}
    <p role="status">{status}</p><small>{usage}</small>
    {draft && !busy && <>
      {Object.entries(draft.patch).map(([field, value]) => <p key={field}>{field} {draft.before.dimensions[field]} → {value}</p>)}
      {evidence && <>
        <p className="hint">Send the dimensions, proposed changes, measured draft bounds, volume and issue codes to {reviewer} for a read-only second opinion. API charges may apply.</p>
        <input aria-label="Reviewer model" value={reviewModel} onChange={(e) => setReviewModel(e.target.value)} placeholder={reviewer + ' model ID'} />
        <button className="btn" disabled={!reviewModel} onClick={() => void request(false, true)}>Review with {reviewer}</button>
      </>}
      <button className="btn" onClick={() => apply(draft)}>Apply</button>
      <button className="btn" onClick={() => { setDraft(undefined); setStatus('Rejected.'); }}>Reject</button>
    </>}
  </details>;
}
