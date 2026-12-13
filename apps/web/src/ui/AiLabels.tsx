/**
 * AI feature labelling for the relief draft (experimental). Runs only through the local companion
 * (preview server on 127.0.0.1:4173 with the pairing code); provider keys never reach the browser.
 * The reply is a proposal: each row is reviewed, low-confidence rows and rows that would fill holes
 * start unchecked (filling needs its own confirmation), and accepted
 * rows become one undoable revisioned relief edit. A document change discards the proposal.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReliefArtwork } from '@charm-studio/document';
import { LABEL_ROLES, type LabelProposal, type LabelRole, type LabelRow } from '../ai/labelContract';
import { applyLabelRows, fillLoss, labelSummary, numberedMapSvg, rowBlocked } from '../editor/aiLabels';
import { commitRelief, selectOnly } from '../editor/artworkTree';
import { useReliefView } from '../editor/reliefView';
import { docStore, toast } from '../state/app';

const ROLE_TEXT: Record<LabelRole, string> = { primary: 'Primary relief', transfer: 'Fondant transfer', exclude: 'Exclude', keep: 'Keep as is' };

async function svgToPng(svg: string, width: number, height: number): Promise<string> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

interface Pending { proposal: LabelProposal; base: { projectId: string; revision: number }; draft: ReliefArtwork; accepted: Set<number>; roles: Map<number, LabelRole>; fills: Set<number> }

export function AiLabels({ draft }: { draft: ReliefArtwork }) {
  const local = location.origin === 'http://127.0.0.1:4173';
  const [providers, setProviders] = useState<string[] | null>(null);
  const [mcp, setMcp] = useState(false);
  const [checking, setChecking] = useState(false);
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [prompt, setPrompt] = useState('');
  const [picture, setPicture] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [usage, setUsage] = useState('');
  const [pending, setPending] = useState<Pending>();
  const pairing = useRef<HTMLInputElement>(null);
  const active = useRef<AbortController | null>(null);

  // The proposal belongs to one document revision; any other change (including undo) discards it.
  const held = useRef<Pending | undefined>(undefined);
  const hold = (p: Pending | undefined) => { held.current = p; setPending(p); };
  useEffect(() => {
    const off = docStore.subscribe(() => {
      if (held.current && docStore.revision !== held.current.base.revision) {
        hold(undefined);
        setStatus('Design changed. The proposal was discarded.');
      }
    });
    return () => { off(); active.current?.abort(); };
  }, []);

  async function check() {
    if (!local) return;
    setChecking(true);
    try {
      const r = await fetch('/__charm_status', { redirect: 'error', cache: 'no-store' });
      if (!r.ok) throw new Error();
      const s = await r.json();
      if (!Array.isArray(s.providers)) throw new Error();
      setProviders(s.providers);
      setMcp(s.mcp === true);
      setProvider(s.providers[0] ?? '');
    } catch { setProviders(null); setMcp(false); }
    finally { setChecking(false); }
  }

  async function send(external = false) {
    const abort = new AbortController();
    active.current = abort;
    const base = { projectId: docStore.project.id, revision: docStore.revision };
    setBusy(true);
    hold(undefined);
    setUsage('');
    try {
      const summary = labelSummary(draft);
      let image: string | undefined;
      if (picture) {
        const map = numberedMapSvg(draft);
        image = await svgToPng(map.svg, map.width, map.height);
      }
      setStatus(external ? 'Shared for 3 minutes. Ask Claude or Codex to inspect the relief draft and label its features…' : `Waiting for ${provider}…`);
      const r = await fetch(external ? '/__charm_mcp_label' : '/__charm_label', {
        method: 'POST', signal: abort.signal, redirect: 'error',
        headers: { Authorization: 'Bearer ' + pairing.current!.value, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(external ? {} : { provider, model, ...(prompt.trim() ? { prompt: prompt.trim() } : {}) }), summary, count: draft.entities.length, ...(image ? { picture: image } : {}) }),
      });
      if (!r.ok) throw new Error(({ 400: 'Check the model allowlist and input.', 403: 'Check the pairing code and local origin.', 408: 'Sharing ended without a proposal.',
        409: 'Another draft is being shared.', 413: 'The request is too large.',
        429: 'Rate or session limit reached.' } as Record<number, string>)[r.status] ?? 'Provider or companion unavailable, or the reply was not a valid labelling.');
      const result = await r.json();
      abort.signal.throwIfAborted();
      if (result.usage) setUsage(`${result.usage.input} input · ${result.usage.output} output tokens · ${result.remaining} requests left`);
      if (docStore.revision !== base.revision) throw new Error('Design changed while waiting. Request again.');
      if (!result.proposal) { setStatus(String(result.reply ?? 'No labels proposed.')); return; }
      const proposal = result.proposal as LabelProposal;
      // Low-confidence rows and rows that would erase artwork (filling holes) start unchecked.
      const accepted = new Set(proposal.rows.filter((row) => row.confidence !== 'low' && !rowBlocked(draft, row) && !fillLoss(draft, row)).map((row) => row.feature));
      hold({ proposal, base, draft, accepted, roles: new Map(proposal.rows.map((row) => [row.feature, row.role])), fills: new Set() });
      setStatus(`Proposal for ${proposal.rows.length} of ${draft.entities.length} features. Review the rows, then apply. Low-confidence rows and rows that fill holes start unchecked.`);
    } catch (e) {
      setStatus(abort.signal.aborted ? 'Cancelled.' : e instanceof Error ? e.message : String(e));
    } finally { active.current = null; setBusy(false); }
  }

  function apply(p: Pending) {
    try {
      const rows = checkedRows(p);
      if (!rows.length) { setStatus('No rows are checked.'); return; }
      const next = applyLabelRows(p.draft, rows, p.fills);
      held.current = undefined; // our own commit must not read as an outside change
      const reply = commitRelief(docStore, p.base, next);
      if (reply.issues.length) { held.current = p; toast(reply.issues.map((i) => i.message).join(' '), 'error'); return; }
      setPending(undefined);
      setStatus(`Applied ${rows.length} rows as one edit. Undo reverts it.`);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  }

  const select = (feature: number) => {
    const id = draft.entities[feature - 1]?.id;
    if (id) useReliefView.setState({ selection: selectOnly(id) });
  };
  /** Select the inner outlines a transfer row would fill, so they show in the 2D view. */
  const showHoles = (holeIds: string[]) => useReliefView.setState({ selection: { keys: holeIds, anchor: holeIds[0] ?? null } });
  const unconfirmed = pending ? checkedRows(pending).filter((row) => fillLoss(pending.draft, row) && !pending.fills.has(row.feature)).map((row) => row.feature) : [];

  return <details className="ai-labels" onToggle={(e) => { if (e.currentTarget.open && !providers && !checking) void check(); }}>
    <summary>AI labels · experimental</summary>
    {checking ? <p role="status">Checking the local companion…</p> : !providers ? <>
      <p className="hint">AI labelling runs only through the local companion: start the preview with your provider keys as described in docs/CHARM_ASSISTANT.md, then open this project at http://127.0.0.1:4173/?relief.</p>
      {local && <button type="button" onClick={() => void check()}>Check again</button>}
    </> : !providers.length && !mcp ? <p className="hint">The companion has no MCP client token or provider key. Start it with <code>npm run mcp</code> to use your Claude or Codex app, or add a provider key and model allowlist.</p> : <>
      <fieldset disabled={busy} style={{ display: 'grid', gap: 6, minWidth: 0 }}>
        <input aria-label="Local pairing code" placeholder="Local pairing code" type="password" autoComplete="off" ref={pairing} />
        <label className="row"><input type="checkbox" checked={picture} onChange={(e) => setPicture(e.target.checked)} /> Include a numbered map picture of the traced features</label>
        {mcp && <>
          <p className="hint">Your paired Claude or Codex app reads each feature's number, traced colour, size, position, nesting and current treatment{picture ? ', and a picture of the traced features in their colours with their numbers' : ''} for up to 3 minutes. Not the original photo. It runs on your own plan; no API key is used.</p>
          <button type="button" onClick={() => void send(true)}>Share draft with local MCP · 3 min</button>
        </>}
        {providers.length > 0 && <>
        <select aria-label="Label provider" value={provider} onChange={(e) => { setProvider(e.target.value); setModel(''); }}>
          {providers.map((p) => <option key={p}>{p}</option>)}
        </select>
        <input aria-label="Label model" placeholder="Allowed model ID" value={model} onChange={(e) => setModel(e.target.value)} />
        <textarea aria-label="Labelling notes" placeholder="Optional notes, e.g. keep the stitching" maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        <p className="hint">Sends each feature's number, traced colour, size, position, nesting and current treatment{picture ? ', and a picture of the traced features in their colours with their numbers' : ''}{prompt.trim() ? ', and your notes' : ''} to {provider}. Not the original photo. API charges may apply.</p>
        <button type="button" disabled={!model || !provider} onClick={() => void send()}>Ask {provider} for labels</button>
        </>}
      </fieldset>
      {busy && <button type="button" onClick={() => active.current?.abort()}>Cancel</button>}
    </>}
    <p role="status">{status}</p><small>{usage}</small>
    {pending && !busy && <>
      {pending.proposal.notes && <p className="hint">Model notes: {pending.proposal.notes}</p>}
      <ul className="ai-label-rows" aria-label="Proposed labels">{pending.proposal.rows.map((row) => {
        const blocked = rowBlocked(pending.draft, row);
        const role = pending.roles.get(row.feature) ?? row.role;
        const loss = fillLoss(pending.draft, { ...row, role });
        const colour = pending.draft.entities[row.feature - 1]?.source?.colour;
        return <li key={row.feature} className={row.confidence === 'low' ? 'uncertain' : ''}>
          <div className="row">
            <input type="checkbox" aria-label={`Use row ${row.feature}`} disabled={!!blocked} title={blocked ?? undefined} checked={pending.accepted.has(row.feature)}
              onChange={(e) => hold({ ...pending, accepted: new Set(e.target.checked ? [...pending.accepted, row.feature] : [...pending.accepted].filter((f) => f !== row.feature)) })} />
            <button type="button" className="link" onClick={() => select(row.feature)} title="Select this feature">#{row.feature}</button>
            {colour && <span className="swatch" style={{ background: colour }} aria-hidden="true" />}
            <strong>{row.label}</strong>
          </div>
          <select aria-label={`Treatment for row ${row.feature}`} value={pending.roles.get(row.feature)} disabled={!!blocked}
            onChange={(e) => hold({ ...pending, roles: new Map(pending.roles).set(row.feature, e.target.value as LabelRole) })}>
            {LABEL_ROLES.map((r) => <option key={r} value={r}>{ROLE_TEXT[r]}</option>)}
          </select>
          <p className="hint">{row.confidence} confidence · {blocked ? `${blocked}. ` : ''}{row.reason}</p>
          {loss && !blocked && <div className="fill-loss" data-testid={`fill-loss-${row.feature}`}>
            <p className="hint">A transfer cavity must be one solid outline: this fills {loss.holes} hole{loss.holes > 1 ? 's' : ''} ({loss.areaMm2.toFixed(1)} mm²) inside the feature, and the artwork drawn by {loss.holes > 1 ? 'them' : 'it'} disappears. <button type="button" className="link" onClick={() => showHoles(loss.holeIds)}>Show the holes</button></p>
            <label className="row"><input type="checkbox" aria-label={`Fill the holes of row ${row.feature}`} checked={pending.fills.has(row.feature)}
              onChange={(e) => { const fills = new Set(pending.fills); if (e.target.checked) fills.add(row.feature); else fills.delete(row.feature); hold({ ...pending, fills }); }} /> Fill {loss.holes} hole{loss.holes > 1 ? 's' : ''}</label>
          </div>}
        </li>;
      })}</ul>
      <div className="row">
        <button type="button" disabled={unconfirmed.length > 0} title={unconfirmed.length ? `Confirm or uncheck the hole filling of row ${unconfirmed.join(', ')}` : undefined} onClick={() => apply(pending)}>Apply {pending.accepted.size} checked rows</button>
        <button type="button" onClick={() => { hold(undefined); setStatus('Proposal discarded.'); }}>Discard</button>
      </div>
      {unconfirmed.length > 0 && <p className="hint" role="status">Row {unconfirmed.join(', ')} would fill holes: confirm the filling or uncheck the row.</p>}
      <p className="hint">Names and treatments are suggestions from the model. The pressing check below rebuilds the geometry after you apply.</p>
    </>}
  </details>;
}

/** The checked rows with any treatment the user changed. */
function checkedRows(p: Pending): LabelRow[] {
  return p.proposal.rows.filter((row) => p.accepted.has(row.feature)).map((row) => ({ ...row, role: p.roles.get(row.feature) ?? row.role }));
}
