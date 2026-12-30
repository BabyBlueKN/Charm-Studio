import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { post, useHelper, stayConnected } from './pairing';
import type { Turn } from './FloatingChat';
import { StartHelper } from './AssistantSettings';
import { chatContext } from './chatContext';
import type { WorkspaceId } from '../state/uiMode';
import type { WorkspaceView } from '../state/workspace';
import { useSplit } from '../state/split';
import { openSettings } from '../state/settingsUi';
import { useModel, partNamed, selectedPart } from '../split/model';
import { answer, modelNow } from '../split/link';
import { KernelClient, type KernelSnapshot } from '@charm-studio/kernel/browser';
import { docStore, useApp } from '../state/app';
import { context, draftEdit } from './tools';
import { designContext, draftDesignEdit } from './designCommands';
import { linesIn } from '../state/ungroup';
import { useWorkspace } from '../state/workspace';
import { useShapeLibrary } from '../state/shapeLibrary';
import { textRegions } from '../state/artworkSources';
import { draftCookie } from './makeCookie';
import { draftModelEdit, modelContext } from './modelCommands';
import { MODEL_TOOL } from './modelContract';
import { addedTextSpec } from '../state/artworkSources';
import { boundsOf } from '../state/app';
import { handPlaced } from '../state/placement';
import { COOKIE_TOOL } from './cookieContract';
import { setSelection } from '../state/actions';
import { useJoined } from '../state/joined';
import { EDITOR_NAME } from '../state/uiMode';

type DimensionDraft = ReturnType<typeof draftEdit>;
type DesignDraft = Awaited<ReturnType<typeof draftDesignEdit>> | Awaited<ReturnType<typeof draftCookie>> | Awaited<ReturnType<typeof draftModelEdit>>;
type Draft = DimensionDraft | DesignDraft;
const isDesignDraft = (d: Draft): d is DesignDraft => 'lines' in d;
/**
 * What the user typed survives the panel remounting (a selection or document change can rebuild the
 * inspector, notably while the kernel re-evaluates); kept for the session only.
 */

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
export function Assistant({ id, designId = '', region, workspace, view, split, turns, append }: {
  id: string; designId?: string; region?: number; workspace: WorkspaceId; view: WorkspaceView; split: boolean;
  turns: Turn[]; append: (turn: Turn) => void;
}) {
  const connection = useHelper();
  const { live, agent, checking } = connection;
  const connected = !!id && connection.mcp && connection.connected && connection.paired;
  const [provider, setProvider] = useState(connection.providers[0] ?? '');
  useEffect(() => { setProvider(connection.providers[0] ?? ''); }, [connection.providers]);
  const [message, setMessage] = useState('');
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { if (log.current) log.current.scrollTop = log.current.scrollHeight; }, [turns]);
  const selection = useApp(s => s.selection);
  const splitName = useModel(s => {
    const part = selectedPart(s);
    return part ? s.name + ', ' + partNamed(s, part) : s.name;
  });
  const [model, setModel] = useTyped('model');
  const [prompt, setPrompt] = useTyped('prompt');
  const [status, setStatus] = useState('');
  const [usage, setUsage] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [evidence, setEvidence] = useState('');
  const [reviewModel, setReviewModel] = useTyped('reviewModel');
  const reviewer = provider === 'Claude' ? 'OpenAI' : 'Claude';
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [retry, setRetry] = useState(0);
  // Read when a proposal arrives, not when its share began (a share can wait for minutes).
  const now = useRef({ connected, live });
  now.current = { connected, live };
  const active = useRef<AbortController | null>(null);
  const project = useApp((s) => s.project);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const node = project.nodes[id];
  // Every stamp gets piece edits (delete, heights, move, solid, add shapes, ...). A picture stamp is
  // offered the pieces it would split into, and applying an edit splits it in the same undo step.
  const designMode = region === undefined && project.nodes[designId]?.kind === 'stamp';
  const library = useShapeLibrary((s) => s.shapes);
  const pieces = useMemo(() => {
    if (!designMode || !connection.available) return null;
    try { return designContext(project, designId, pieceSel.stampId === designId ? pieceSel.ids : [], library); } catch { return null; }
  }, [designMode, connection.available, project, designId, pieceSel, library]);
  const selected = id ? context(project, id, region) : undefined;
  // The API-key and paired-app paths keep their own rule: piece edits only for a selected stamp that
  // already has editable pieces; otherwise they share dimensions, as before.
  const apiPieces = pieces && designId === id && node?.kind === 'stamp' && node.artwork.design ? pieces : null;
  const kind = apiPieces ? 'design' : selected?.kind;
  // In Cookie Cutter the chat can also start a new cookie set.
  const creating = workspace === 'cookie' && !split;
  // In the 3D Editor the chat can add and change any top-level part.
  const modelling = workspace === 'editor' && !split;
  useEffect(() => {
    const unsubscribe = docStore.subscribe(() => {
      active.current?.abort();
      setDraft(undefined);
      setStatus(previous => previous ? 'The design changed. Ask again for a new draft.' : '');
    });
    return () => { unsubscribe(); active.current?.abort(); };
  }, []);
  useEffect(() => {
    if (!connected || busy || sharing || draft || active.current) return;
    void request(true, false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, busy, sharing, draft, retry, project]);
  useEffect(() => {
    if (!connected && sharing) active.current?.abort();
  }, [connected, sharing]);
  function apply(change: Draft) {
    try {
      const made = change.commit();
      if (made && 'stampId' in made) setSelection([made.stampId]);
      if (made && 'placed' in made) for (const placedId of made.placed) handPlaced.add(placedId);
      // Selecting what was made remounts this panel, so the confirmation goes into the conversation.
      const selects = !!made && ('stampId' in made || ('selection' in made && made.selection.length > 0));
      if (made && 'selection' in made && made.selection.length) setSelection(made.selection);
      if (selects) append({ by: 'Charm', text: 'Applied. Use Undo to revert this edit.' });
      else setStatus('Applied. Use Undo to revert this edit.');
    } catch (e) { setStatus(String(e)); }
    setDraft(undefined);
  }
  async function request(external = false, review = false, hold = false, chat = false) {
    if (chat && sharing) { active.current?.abort(); setSharing(false); }
    const abort = new AbortController();
    active.current = abort;
    const rev = docStore.revision;
    // A held share waits for minutes: the panel stays usable (and can disconnect) until a proposal arrives.
    if (hold) setSharing(true);
    else setBusy(true);
    setStatus(chat ? 'Waiting for ' + agent + '...' : review ? 'Requesting a read-only review…' : hold ? 'Connected. Ask Claude or Codex for an edit; it reads the current design.' : external ? 'Sharing dimensions for 45 seconds. Waiting for one proposal…' : 'Requesting a proposal…');
    if (!review) {
      setDraft(undefined);
      setEvidence('');
    }
    setUsage('');
    let worker: KernelClient | undefined;
    try {
      const snapshot = useModel.getState();
      const app = useApp.getState();
      const ids = [...new Set([...(id && pieceSel.ids.length ? [id] : selection), ...(pieces ? [designId] : [])])];
      const splitState = split ? {
        model: snapshot.name, selected: snapshot.selected, canCut: !!snapshot.health?.ready,
        cuts: snapshot.now.cuts.length, turned: snapshot.lay.on, pegs: snapshot.pegs.on, choice: snapshot.choice?.part,
        parts: snapshot.now.parts.map(p => ({ key: p.key, name: partNamed(snapshot, p),
          sizeMm: p.max.map((v, i) => v - p.min[i]!), hidden: snapshot.hidden.includes(p.key) })),
      } : undefined;
      const r = await post(chat ? '/__charm_chat' : external ? '/__charm_mcp' : '/__charm', chat ? {
        message: message.trim(), agent, history: turns.slice(-10), kind: selected?.kind, design: !!pieces, create: creating, model: modelling, split,
        context: { ...(workspace === 'splitter' && !split && { cut: useSplit.getState() }), ...chatContext(workspace, view, document.querySelector('.flowbar [aria-current=step]')?.getAttribute('data-testid')?.slice(5),
          project, ids, pieceSel.ids, key => app.resultsProject === project ? app.results.get(key)?.bounds : undefined, region, splitState),
          ...(modelling && { model: modelContext(project, selection, key => app.resultsProject === project ? app.results.get(key)?.bounds ?? undefined : undefined) }) },
      } : review ? { review, provider: reviewer, model: reviewModel, prompt: 'Review this draft', kind, summary: evidence }
        : { ...(external ? (hold ? { hold: true } : {}) : { prompt, model, provider }), kind, summary: JSON.stringify(apiPieces ?? selected) }, abort.signal);
      if (chat && !r.ok) throw new Error(r.status === 429 ? 'Another chat is busy. Try again shortly.' : r.status === 413 ? 'Choose fewer pieces and try again.' : 'Could not get an answer. Check your sign-in in Settings and try again.');
      if (!r.ok) throw new Error(({ 400: 'Check model allowlist and input.', 403: 'Check pairing code and local origin.', 408: 'Session expired.', 409: 'Another selection is being shared.',
        429: 'Rate or session limit reached.' } as Record<number, string>)[r.status] ?? 'Provider or companion unavailable.');
      const result = await r.json();
      abort.signal.throwIfAborted();
      if (hold) { setSharing(false); setBusy(true); }
      if (chat) {
        append({ by: agent, text: result.reply });
        setStatus('');
        if (!result.tool) return;
        if (split) {
          const current = useModel.getState();
          if (result.tool !== 'splitter_step' || modelNow(current) !== modelNow(snapshot) || current.now !== snapshot.now ||
              current.selected !== snapshot.selected || current.choice !== snapshot.choice || current.busy) throw new Error('The model changed. Ask again.');
          const outcome = await answer(result.tool, result.args);
          append({ by: 'Charm', text: outcome.ok ? `Step sent to ${EDITOR_NAME}. Check the model or use Undo.` : outcome.text });
          return;
        }
        if (!((id && result.tool === 'set_dimensions') || (pieces && result.tool === 'edit_design') || (creating && result.tool === COOKIE_TOOL) || (modelling && result.tool === MODEL_TOOL)) || !result.args) throw new Error('This edit is unavailable.');
      }
      if (!chat && !external) setUsage(result.usage.input + ' input · ' + result.usage.output + ' output tokens · ' + result.remaining + ' requests left');
      if (!result.args) { setStatus(result.reply); return; }
      if (review) throw new Error('Reviewer cannot edit');
      const designing = chat ? !!pieces && result.tool === 'edit_design' : !!apiPieces;
      if (chat && result.tool === COOKIE_TOOL) setStatus('Making the cookie…');
      if (chat && result.tool === MODEL_TOOL) setStatus('Preparing the change…');
      const cookie = chat && result.tool === COOKIE_TOOL ? await draftCookie(docStore, rev, result.args, textRegions)
        : chat && result.tool === MODEL_TOOL ? await draftModelEdit(docStore, rev, result.args, boundsOf,
          async (text, cap) => ({ regions: await textRegions(text, cap), spec: addedTextSpec(text, cap) })) : null;
      const target = cookie ? cookie.target : designing ? designId : id;
      const proposal: Draft = cookie ?? (designing ? await draftDesignEdit(docStore, rev, designId, result.args, library, textRegions, linesIn) : draftEdit(docStore, rev, id, result.args, region));
      setStatus('Checking the new shape and sizes…');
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
      if (failed || (target && !results.get(target)?.bounds)) throw new Error(failed?.error || 'Draft has no measured bounds');
      const warnings = nodes.flatMap((n) => n.issues ?? []).filter((x) => x.severity !== 'info');
      active.current = null;
      if (region === undefined && (!external || now.current.connected) && now.current.live && !warnings.length) apply(proposal);
      else {
        const measured = results.get(target ?? '') ?? { bounds: null, volume: null, info: null };
        if (!chat && !external) setEvidence(JSON.stringify({ selected: apiPieces ? { designSize: apiPieces.designSize, pieces: apiPieces.pieces.length } : selected, changes: isDesignDraft(proposal) ? proposal.lines : proposal.patch, draftBounds: measured.bounds,
          volumeMm3: measured.volume, measurements: measured.info, warnings: warnings.slice(0, 5).map((w) => w.code) }));
        setDraft(proposal);
        setStatus(['Draft rebuilt. Review dimensions before applying.', ...warnings.map((w) => w.message)].join(' '));
      }
    } catch (e) {
      if (active.current !== abort) return;
      const message = String(e);
      if (hold && /pairing code/.test(message)) stayConnected(false);
      setStatus(abort.signal.aborted ? (docStore.revision !== rev ? 'Document changed. Request a new proposal once geometry is ready.' : 'Cancelled.') : message);
      // Expiry and a share still closing are routine while connected: share again shortly.
      if (hold && !abort.signal.aborted) setTimeout(() => setRetry((k) => k + 1), /Session expired/.test(message) ? 0 : 2000);
    }
    finally { worker?.dispose(); if (active.current === abort || !active.current) { active.current = null; setBusy(false); setSharing(false); } }
  }
  const sees = split ? splitName : (id ? node?.name : selection.map(key => project.nodes[key]?.name).filter(Boolean).join(', '));
  const joined = useJoined(), shownView = workspace === 'splitter' ? '3D' : view === 'split' ? 'split' : view.toUpperCase();
  if (!connection.available) return <div className="chat-start">{checking ? 'Checking this computer...' : <StartHelper />}</div>;
  return <>
    <p className="hint">Sees: {sees || (workspace === 'cookie' ? (joined ? 'the cookie' : 'Cookie Cutter') : EDITOR_NAME)}, {shownView} view</p>
    {pieces && <p className="hint">{pieces.pieces.length} {pieces.pieces.length === 1 ? 'piece' : 'pieces'}
      {pieces.designSize && ' · ' + pieces.designSize.join(' × ') + ' mm'} · {pieces.pieces.filter(p => p.selected).length} selected</p>}
    {connection.chat && <>
      <div ref={log} role="log" aria-label="Conversation" className="chat-log">
        {turns.map((t,i) => <p key={i} className={t.by === 'You' ? 'mine' : ''}><strong>{t.by}</strong>{' '}{t.text}</p>)}
      </div>
      {agent && connection.paired ? <form className="chat-compose" onSubmit={e => {
        e.preventDefault();
        if (busy || !message.trim()) return;
        append({ by: 'You', text: message.trim() });
        void request(false, false, false, true);
        setMessage('');
      }}>
        <textarea className="text-input" aria-label="Message" rows={3} maxLength={2000} disabled={busy || !!draft}
          placeholder="What would you like to do?" value={message} onChange={e => setMessage(e.target.value)} />
        <button className="btn btn-primary" disabled={busy || !message.trim() || !!draft}>Send to {agent}</button>
        <small><span role="status">Connected to {agent}.</span> Sending shares this chat and design details. No pictures.{split && ' Steps run right away. Use Undo to take one back.'}</small>
      </form> : <p>{checking ? 'Checking your sign-in...' : 'To chat, sign in to Codex or Claude Code on this computer and choose Check again in Settings.'}</p>}
      <button className="link-btn" onClick={() => openSettings('assistant')}>Claude and Codex settings</button>
    </>}
    {sharing && <p className="hint" data-testid="assistant-connected">Connected and waiting for an edit from Claude or Codex</p>}
    {selected && <fieldset disabled={busy}>
      {connection.mcp && !connected && !draft && <button className="btn" onClick={() => void request(true)}>Share {apiPieces ? 'design' : 'dimensions'} with paired apps for 45 seconds</button>}
      {provider && <>
      <p className="hint">{apiPieces ? <>Sends your request and a list of the design's pieces (position, size, holes, height), its size and the standard to {provider}. API charges may apply.</> : <>Sends your request and the selected {selected.kind} dimensions, mode and standard to {provider}. API charges may apply.</>}</p>
      <select aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value); setModel(''); setDraft(undefined); setStatus(''); }}>
        {connection.providers.map(name => <option key={name}>{name}</option>)}
      </select>
      <input aria-label="Model" placeholder="Allowed model ID" value={model} onChange={(e) => setModel(e.target.value)} />
      <textarea aria-label="Request" placeholder={apiPieces ? 'Describe an edit, e.g. make the selected buttons solid' : 'Describe a dimension change'} maxLength={2000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      {region !== undefined ? <p className="hint">Region {region + 1} · Review required. Overlapping details can merge.</p> : <label><input type="checkbox" checked={live} onChange={(e) => useHelper.setState({ live: e.target.checked })} /> Live edit · automatically apply if no warnings</label>}
      <button className="btn" disabled={!model || !prompt.trim()} onClick={() => void request()}>Send to {provider}</button>
      </>}
    </fieldset>}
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
      <div className="button-row">
        <button className="btn btn-primary" onClick={() => apply(draft)}>Apply</button>
        <button className="btn" onClick={() => { setDraft(undefined); setStatus('Rejected.'); }}>Reject</button>
      </div>
    </>}
  </>;
}
