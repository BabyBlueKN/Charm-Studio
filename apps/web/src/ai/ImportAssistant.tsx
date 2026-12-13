import { useEffect, useRef, useState } from 'react';
import { manufacturingProfile } from '@charm-studio/defaults';
import { docStore } from '../state/app';
import { parseChanges } from './contract';

interface Props {
  stampMm: number;
  boreMm: number;
  extraOutlineMm: number;
  mode: 'deboss' | 'emboss';
  preview: (patch: Record<string,number>) => void;
}

/** A single approved local trace. Only dimensions and the explicit request may leave the editor. */
export function ImportAssistant({ stampMm, boreMm, extraOutlineMm, mode, preview }: Props) {
  const [available, setAvailable] = useState<{ providers: string[]; mcp: boolean }>();
  const [provider,setProvider] = useState('');
  const [model,setModel] = useState('');
  const [prompt,setPrompt] = useState('');
  const [message,setMessage] = useState('');
  const [patch,setPatch] = useState<Record<string,number>>();
  const [busy,setBusy] = useState(false);
  const pairing = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    const clear = () => { active.current?.abort(); setPatch(undefined); };
    const unsubscribe = docStore.subscribe(clear);
    return () => { unsubscribe(); active.current?.abort(); };
  }, []);
  if (location.origin !== 'http://127.0.0.1:4173') return null;
  async function connect() {
    try {
      const r = await fetch('/__charm_status', { cache: 'no-store', redirect: 'error' });
      if (!r.ok) throw new Error();
      const status = await r.json();
      if (!Array.isArray(status.providers) || (!status.mcp && !status.providers.length)) throw new Error();
      setAvailable(status);
      setProvider(status.providers[0] ?? '');
      setMessage('');
    } catch { setMessage('Start the paired companion with npm run mcp to request a proposal.'); }
  }
  async function propose(external: boolean) {
    const abort = new AbortController();
    active.current = abort;
    setBusy(true);
    setPatch(undefined);
    setMessage(external ? 'Waiting for one local proposal…' : 'Requesting a size proposal…');
    try {
      const summary = JSON.stringify({ kind: 'artwork', mode, revision: manufacturingProfile.revision,
        dimensions: { stampMm, boreMm, extraOutlineMm } });
      const response = await fetch(external ? '/__charm_mcp' : '/__charm', {
        method: 'POST', signal: abort.signal, redirect: 'error',
        headers: { Authorization: 'Bearer ' + pairing.current!.value, 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'artwork', summary, ...(external ? {} : { provider, model, prompt }) }),
      });
      if (!response.ok) throw new Error('Proposal unavailable. Check the pairing, model and session.');
      const result = await response.json();
      abort.signal.throwIfAborted();
      if (!result.args) { setMessage(String(result.reply ?? 'No proposal.')); return; }
      const changes = parseChanges('artwork', result.args);
      setPatch(changes);
      setMessage(Object.entries(changes).map(([key,value]) => key + ' = ' + value + ' mm').join(' · '));
    } catch (e) { setMessage(abort.signal.aborted ? 'Cancelled.' : String(e)); }
    finally { setBusy(false); active.current = null; }
  }
  return <details className="section" onToggle={e => {
    if (e.currentTarget.open && !available) void connect();
  }}>
    <summary>Propose size or outline with AI / MCP</summary>
    <p className="hint">The image stays local. Share the current dimensions, mode and profile revision for one proposal.</p>
    {available && <fieldset disabled={busy}>
      <input type="password" autoComplete="off" aria-label="Import pairing code" ref={pairing} />
      {available.mcp && <button className="btn" onClick={() => void propose(true)}>Share import with paired MCP for 45 s</button>}
      {provider && <>
        <select aria-label="Import provider" value={provider} onChange={e => { setProvider(e.target.value); setModel(''); setPatch(undefined); }}>
          {available.providers.map(p => <option key={p}>{p}</option>)}
        </select>
        <input aria-label="Import model" placeholder="Allowed model ID" value={model} onChange={e => { setModel(e.target.value); setPatch(undefined); }} />
        <textarea aria-label="Import request" maxLength={2000} value={prompt} onChange={e => { setPrompt(e.target.value); setPatch(undefined); }} />
        <p className="hint">Sending includes your request. API charges may apply.</p>
        <button className="btn" disabled={!model || !prompt.trim()} onClick={() => void propose(false)}>Request from {provider}</button>
      </>}
    </fieldset>}
    {busy && <button className="btn" onClick={() => active.current?.abort()}>Cancel request</button>}
    <p role="status">{message}</p>
    {patch && <button className="btn" onClick={() => preview(patch)}>Rebuild import preview</button>}
  </details>;
}
