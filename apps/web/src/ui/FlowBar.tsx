/**
 * The cookie-cutter flow bar (W-13): Start · Artwork · Cutter and handle · Check · Export. Each
 * step shows its state from the document and takes the user to the place where that step is done,
 * so making a set never needs a hunt through menus. See `state/flow.ts` for the rules. In simple
 * mode it reads as progress in plain words: what is done, where you are and what comes next.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { CHECK_WORDS, checkSummary } from '../state/wording';
import { AlertTriangle, Check, ChevronRight, CircleAlert, ClipboardCheck, Cookie, Heart, Image, Layers, Loader, Minus, Printer, Scissors, type LucideIcon } from 'lucide-react';
import { handleRevision } from '@charm-studio/document';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { cookieFlow, type FlowIssue, type FlowState, type FlowStepId } from '../state/flow';
import { showStamp } from '../state/artwork';
import { closePages, openPage, usePage } from '../state/pages';
import { useCloseLines, useThinLines } from '../state/thinLines';
import { CLOSE_LINES } from './plainIssues';
import { useAppTab, useSimple } from '../state/uiMode';
import { setPrefs, useWorkspace } from '../state/workspace';
import { handleNote } from './handleWords';
import { goToTab } from './AppTabs';
import { useFit } from './useFit';
import './tiles.css';

function Mark({ state, n }: { state: FlowState; n: number }) {
  if (state === 'done') return <Check size={12} strokeWidth={3} aria-hidden="true" />;
  if (state === 'warn') return <AlertTriangle size={12} aria-hidden="true" />;
  if (state === 'error') return <CircleAlert size={12} aria-hidden="true" />;
  if (state === 'busy') return <Loader size={12} className="spin" aria-hidden="true" />;
  if (state === 'off') return <Minus size={12} aria-hidden="true" />;
  return <span aria-hidden="true">{n}</span>;
}

const STATE_WORDS: Record<FlowState, string> = { todo: 'to do', done: 'done', warn: 'has warnings', error: 'has errors', off: 'left out', busy: 'building' };

const PLAIN_LABELS: Record<FlowStepId, string> = { start: 'Choose a cookie', artwork: 'Picture', cutter: 'Cutter', check: 'Check', export: 'Save for printing' };

/** As tiles (W-82): the short name and the picture of each step. Save for printing stays the button at the top right. */
const TILES: Partial<Record<FlowStepId, { name: string; icon: LucideIcon }>> = { start: { name: 'Cookie', icon: Cookie }, artwork: { name: 'Picture', icon: Image }, cutter: { name: 'Cutter', icon: Heart }, check: { name: 'Check', icon: ClipboardCheck } };

/** What the check found, in plain words. */
export const problemWords = (errors: number, warnings: number): string => checkSummary({ building: false, errors, warnings });

/** The small line under a step in simple mode. */
function plainHint(id: FlowStepId, state: FlowState, errors: number, warnings: number, set: boolean, next: boolean, /** Its page is open: nobody has to be sent there. */ there: boolean): string {
  if (state === 'busy') return 'Working…';
  if (state === 'off') return 'Not in this set';
  if (id === 'check' && set) return problemWords(errors, warnings);
  if (state === 'error') return 'Needs a fix';
  if (state === 'done' || state === 'warn') return 'Done';
  if (there) return '';
  if (!set) return id === 'start' ? 'Start here' : '';
  return errors ? 'Fix first' : next ? 'Next step' : '';
}

/** `tiles`: a column at the left, as the other tiles of the joined workspace, in place of the bar. */
export function FlowBar({ tiles = false, inert = false }: { tiles?: boolean; inert?: boolean }) {
  const simple = useSimple() || tiles, place = useAppTab();
  // All tools, or the cut, open on this cookie.
  const more = !tiles ? null : place === 'editor' || place === 'sketch' ? 'All tools' : place === 'splitter' ? 'Split' : null;
  // The Print page is the last step of the Cookie Cutter (W-82); the other steps lead back from it.
  const printing = place === 'print';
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
  const empty = project.rootIds.length === 0;
  const [checking, setChecking] = useState(false);
  const host = useRef<HTMLElement>(null), note = useRef<HTMLDivElement>(null);
  const thin = useThinLines();
  /** With few tools, the step Picture put the drawing beside the 3D view: the step Cutter takes it away again. */
  const beside = useRef(false);
  useEffect(() => { if (view !== 'split') beside.current = false; }, [view]);
  const flow = useMemo(() => cookieFlow(project, selection, results, current, thin), [project, selection, results, current, thin]);

  // The check list closes on a click elsewhere or Escape.
  useEffect(() => {
    if (!checking) return;
    // The strip gives its room back, so what is being pressed would move away: only after the click.
    const press = tiles ? 'click' : 'pointerdown', close = () => setChecking(false);
    const away = (e: Event) => { if ([host, note].some((r) => r.current?.contains(e.target as Node))) return; if (tiles) setTimeout(close); else close(); };
    // Escape closes the list and nothing else: it is taken before the shortcuts that clear a selection.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setChecking(false);
      host.current?.querySelector<HTMLElement>('[data-testid="flow-check"]')?.focus();
    };
    window.addEventListener(press, away, true);
    window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener(press, away, true); window.removeEventListener('keydown', esc, true); };
  }, [checking, tiles]);

  const { stamp, cutterId, handleIds, ready, loose } = flow;
  const close = useCloseLines(checking && simple ? stamp : null);
  const onParts = selection.some((id) => id === cutterId || handleIds.includes(id));
  // My designs lies over every step and is none of them.
  const aside = opened === 'designs' && !checking;
  const at: FlowStepId | null = ((printing || more) && !checking) || aside ? null : page ?? (checking ? 'check' : !stamp ? null : onParts ? 'cutter' : view !== '3d' || selection.includes(stamp.id) ? 'artwork' : null);

  const errors = flow.issues.filter((i) => i.severity === 'error').length;
  const warnings = flow.issues.length - errors;
  // Simple mode always says where you are: with nothing made yet, that is the first step.
  const here = at ?? (simple && !ready && !printing && !more && !aside ? 'start' : null);
  const next: FlowStepId | null = !simple || !ready || !current ? null : errors ? 'check' : tiles ? null : 'export';

  const go = (id: FlowStepId) => {
    if (printing || more || place === 'handles') goToTab('cookie');
    if (id !== 'check') setChecking(false);
    if (id === 'start') {
      if (loose) goToTab('handles');
      else openPage('studio');
      return;
    }
    if (id === 'export') {
      openPage('export');
      return;
    }
    if (id === 'check') {
      closePages();
      setChecking((c) => !c);
      return;
    }
    if (!stamp) return;
    closePages();
    if (id === 'artwork') {
      // The 2D editor must be on screen; the pieces being edited and their keys stay as they are.
      if (view === '3d') { setPrefs({ view: 'split' }); beside.current = simple; }
      showStamp(stamp.id);
    } else {
      // The 3D view must be on screen. Choosing the cutter is choosing an object: keys go to objects.
      const part = cutterId ?? handleIds[0];
      if (!part) return;
      if (view === '2d') setPrefs({ view: 'split' });
      else if (beside.current) setPrefs({ view: '3d' });
      A.setSelection([part]);
    }
  };
  // An issue leads to the part and to the view where it is put right: artwork problems to the 2D
  // editor, everything else to the part framed in 3D.
  // Where the steps do not fit, the small words after them go first; a screen reader still hears them.
  const [row, tight] = useFit<HTMLOListElement>(1, flow.steps.map((s) => s.state).join() + next + here + errors + warnings);
  const show = (i: FlowIssue) => {
    setChecking(false);
    if (project.nodes[i.nodeId]?.kind === 'stamp') {
      if (view === '3d') setPrefs({ view: 'split' });
      showStamp(i.nodeId);
    } else {
      if (view === '2d') setPrefs({ view: 'split' });
      A.setSelection([i.nodeId]);
      A.fitSelection();
    }
  };

  // Beside the tiles it has a strip of its own over the tools, so that it covers none of them.
  const list = checking && simple && (
    <div className={`flow-check${tiles ? ' flow-note' : ''}`} ref={note} role="region" aria-label="Check results" data-testid="flow-check-list">
      {!current ? (
        <p className="hint">{CHECK_WORDS.working}</p>
      ) : flow.issues.length === 0 ? (
        <p className="hint">{loose ? `${problemWords(0, 0)}.` : CHECK_WORDS.clean}</p>
      ) : (
        <ul>
          {flow.issues.map((i, k) => (
            <li key={k} className={`flow-plain is-${i.severity}`}>
              {i.severity === 'error' ? <CircleAlert aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}
              <div>
                <strong>{i.name}</strong>
                <span>{i.severity === 'error' ? CHECK_WORDS.error : CHECK_WORDS.warning}</span>
                <details><summary>Details</summary><p>{i.message}</p></details>
              </div>
              <button type="button" className="btn" onClick={() => show(i)}>Show me</button>
            </li>
          ))}
        </ul>
      )}
      {current && close && <p className="hint" data-testid="flow-close-lines">{CLOSE_LINES}</p>}
      {stamp && handleIds.length > 0 && <p className="hint">{handleNote(handleRevision(stamp.settings.recess.enabled, stamp.settings.standard))}</p>}
    </div>
  );
  return <>
    <nav className={tiles ? 'tiles flow-tiles' : `flowbar${simple ? ' simple' : ''}`} aria-label="Cookie cutter steps" data-testid="flowbar" ref={host} inert={inert}>
      <ol ref={row} className={tight ? 'tight' : undefined}>
        {flow.steps.filter((s) => !tiles || TILES[s.id]).map((s, i) => {
          // With several sets and none chosen, the picture and the cutter are not of one set to go to.
          const idle = s.id === 'artwork' ? !stamp : s.id === 'cutter' ? !cutterId && !handleIds.length : s.id === 'check' ? !ready : s.id === 'export' && simple && empty;
          const on = here === s.id;
          const tile = tiles ? TILES[s.id] : undefined, Icon = tile?.icon;
          const hint = simple ? plainHint(s.id, s.state, errors, warnings, ready, next === s.id, page === s.id) : s.hint;
          return (
            <li key={s.id} className={s.state === 'done' ? 'done' : undefined}>
              {i > 0 && !simple && <ChevronRight size={14} className="flow-sep" aria-hidden="true" />}
              <button
                type="button"
                className={`${tiles ? 'tile' : 'flow-step'} is-${s.state}${on ? ' on' : ''}${next === s.id && !on ? ' next' : ''}`}
                data-testid={`flow-${s.id}`}
                data-state={s.state}
                aria-current={on ? 'step' : undefined}
                aria-expanded={s.id === 'check' ? checking : undefined}
                disabled={idle}
                title={tiles ? hint || undefined : simple ? undefined : s.hint || undefined}
                onClick={() => go(s.id)}
              >
                {Icon && <Icon aria-hidden="true" />}
                {(!tiles || (s.state !== 'todo' && s.state !== 'off')) && <span className="flow-mark"><Mark state={s.state} n={i + 1} /></span>}
                <span className="flow-label">{loose && s.id === 'start' ? s.label : tile?.name ?? (simple ? PLAIN_LABELS[s.id] : s.label)}</span>
                {/* The state is a colour and an icon on screen; in words for a screen reader. */}
                <span className="flow-sr">{simple ? (hint ? ', ' : '') : `, ${STATE_WORDS[s.state]}${hint ? ', ' : ''}`}</span>
                {/* The tick already says done: no room is spent on the word. */}
                {hint && <span className={tiles || (simple && hint === 'Done' && s.state === 'done') ? 'flow-sr' : 'flow-hint'}>{hint}</span>}
              </button>
            </li>
          );
        })}
        {more && <li><button type="button" className="tile on" aria-current="step" data-testid="flow-more">{more === 'Split' ? <Scissors aria-hidden="true" /> : <Layers aria-hidden="true" />}<span className="flow-label">{more}</span></button></li>}
        {simple && (
          <li>
            <button type="button" className={`${tiles ? 'tile' : 'flow-step'}${printing ? ' on is-todo' : ''}`} data-testid="flow-print" aria-current={printing ? 'step' : undefined} title="Colors, quality and plates in one place" onClick={() => { setChecking(false); goToTab('print'); }}>
              {tiles ? <Printer aria-hidden="true" /> : <span className="flow-mark"><Mark state="todo" n={flow.steps.length + 1} /></span>}
              <span className="flow-label">Print</span>
            </button>
          </li>
        )}
      </ol>
      <span className="sr-only" role="status">{checking ? current ? problemWords(errors, warnings) : CHECK_WORDS.working_sr : null}</span>
      {!tiles && list}
      {checking && !simple && (
        <div className="flow-check" role="region" aria-label="Check results" data-testid="flow-check-list">
          {!current ? (
            <p className="hint">{CHECK_WORDS.building}</p>
          ) : flow.issues.length === 0 ? (
            <p className="hint">No problems found{stamp ? ` in the stamp${cutterId ? ', the cutter' : ''}${handleIds.length ? ' or the handle' : ''}` : ''}. This checks the geometry; a sliced file is still the proof for printing.</p>
          ) : (
            <ul>
              {flow.issues.map((i, k) => (
                <li key={k}>
                  <button type="button" className={`flow-issue is-${i.severity}`} onClick={() => show(i)} title={project.nodes[i.nodeId]?.kind === 'stamp' ? 'Open the artwork of this stamp' : 'Select and show this part'}>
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
    {tiles && list}
  </>;
}
