/**
 * The cookie-cutter flow bar (W-13): Start · Artwork · Cutter and handle · Check · Export. Each
 * step shows its state from the document and takes the user to the place where that step is done,
 * so making a set never needs a hunt through menus. See `state/flow.ts` for the rules.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronRight, CircleAlert, Loader, Minus } from 'lucide-react';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { cookieFlow, type FlowIssue, type FlowState, type FlowStepId } from '../state/flow';
import { showStamp } from '../state/artwork';
import { closePages, openPage, usePage } from '../state/pages';
import { setPrefs, useWorkspace } from '../state/workspace';

function Mark({ state, n }: { state: FlowState; n: number }) {
  if (state === 'done') return <Check size={12} strokeWidth={3} aria-hidden="true" />;
  if (state === 'warn') return <AlertTriangle size={12} aria-hidden="true" />;
  if (state === 'error') return <CircleAlert size={12} aria-hidden="true" />;
  if (state === 'busy') return <Loader size={12} className="spin" aria-hidden="true" />;
  if (state === 'off') return <Minus size={12} aria-hidden="true" />;
  return <span aria-hidden="true">{n}</span>;
}

const STATE_WORDS: Record<FlowState, string> = { todo: 'to do', done: 'done', warn: 'has warnings', error: 'has errors', off: 'left out', busy: 'building' };

export function FlowBar() {
  const project = useApp((s) => s.project);
  const selection = useApp((s) => s.selection);
  const results = useApp((s) => s.results);
  const current = useApp((s) => s.resultsProject === s.project);
  // An open page is a step too: making something new is Start, editing an existing text is Artwork.
  const opened = usePage();
  // Changing what an existing set shows (its text or its picture) is the Artwork step.
  const editingText = useApp((s) => !!s.textEditor?.id || !!s.importTarget);
  const page: FlowStepId | null = !opened ? null : opened === 'export' || opened === 'printing' ? 'export' : editingText ? 'artwork' : 'start';
  const view = useWorkspace((s) => s.view);
  const [checking, setChecking] = useState(false);
  const host = useRef<HTMLElement>(null);
  const flow = useMemo(() => cookieFlow(project, selection, results, current), [project, selection, results, current]);

  // The check list closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!checking) return;
    const away = (e: PointerEvent) => { if (!host.current?.contains(e.target as Node)) setChecking(false); };
    // Escape closes the list and nothing else: it is taken before the shortcuts that clear a selection.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setChecking(false);
      host.current?.querySelector<HTMLElement>('[data-testid="flow-check"]')?.focus();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [checking]);

  const { stamp, cutterId, handleIds } = flow;
  const onParts = selection.some((id) => id === cutterId || handleIds.includes(id));
  const at: FlowStepId | null = page ?? (checking ? 'check' : !stamp ? null : onParts ? 'cutter' : view !== '3d' || selection.includes(stamp.id) ? 'artwork' : null);

  const go = (id: FlowStepId) => {
    if (id !== 'check') setChecking(false);
    if (id === 'start') {
      openPage('studio');
      return;
    }
    if (id === 'export') {
      openPage('export');
      return;
    }
    if (!stamp) return;
    closePages();
    if (id === 'artwork') {
      // The 2D editor must be on screen; the pieces being edited and their keys stay as they are.
      if (view === '3d') setPrefs({ view: 'split' });
      showStamp(stamp.id);
    } else if (id === 'cutter') {
      // The 3D view must be on screen. Choosing the cutter is choosing an object: keys go to objects.
      const part = cutterId ?? handleIds[0];
      if (!part) return;
      if (view === '2d') setPrefs({ view: 'split' });
      A.setSelection([part]);
    } else {
      setChecking((c) => !c);
    }
  };
  // An issue leads to the part and to the view where it is put right: artwork problems to the 2D
  // editor, everything else to the part framed in 3D.
  const show = (i: FlowIssue) => {
    setChecking(false);
    if (stamp && i.nodeId === stamp.id) {
      if (view === '3d') setPrefs({ view: 'split' });
      showStamp(stamp.id);
    } else {
      if (view === '2d') setPrefs({ view: 'split' });
      A.setSelection([i.nodeId]);
      A.fitSelection();
    }
  };

  return (
    <nav className="flowbar" aria-label="Cookie cutter steps" data-testid="flowbar" ref={host}>
      <ol>
        {flow.steps.map((s, i) => {
          const idle = (!stamp && s.id !== 'start' && s.id !== 'export') || (s.id === 'cutter' && !cutterId && !handleIds.length);
          return (
            <li key={s.id}>
              {i > 0 && <ChevronRight size={14} className="flow-sep" aria-hidden="true" />}
              <button
                type="button"
                className={`flow-step is-${s.state}${at === s.id ? ' on' : ''}`}
                data-testid={`flow-${s.id}`}
                data-state={s.state}
                aria-current={at === s.id ? 'step' : undefined}
                aria-expanded={s.id === 'check' ? checking : undefined}
                disabled={idle}
                title={s.hint || undefined}
                onClick={() => go(s.id)}
              >
                <span className="flow-mark"><Mark state={s.state} n={i + 1} /></span>
                <span className="flow-label">{s.label}</span>
                {/* The state is a colour and an icon on screen; in words for a screen reader. */}
                <span className="flow-sr">, {STATE_WORDS[s.state]}{s.hint ? ', ' : ''}</span>
                {s.hint && <span className="flow-hint">{s.hint}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      {checking && (
        <div className="flow-check" role="region" aria-label="Check results" data-testid="flow-check-list">
          {!current ? (
            <p className="hint">The geometry is still being built.</p>
          ) : flow.issues.length === 0 ? (
            <p className="hint">No problems found in the stamp{cutterId ? ', the cutter' : ''}{handleIds.length ? ' or the handle' : ''}. This checks the geometry; a sliced file is still the proof for printing.</p>
          ) : (
            <ul>
              {flow.issues.map((i, k) => (
                <li key={k}>
                  <button type="button" className={`flow-issue is-${i.severity}`} onClick={() => show(i)} title={stamp && i.nodeId === stamp.id ? 'Open the artwork of this stamp' : 'Select and show this part'}>
                    {i.severity === 'error' ? <CircleAlert size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
                    <strong>{i.name}</strong>
                    <span>{i.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </nav>
  );
}
