/**
 * Help and keyboard shortcuts (W-12): every shortcut by group, searchable, with the user's own
 * keys. Opened with `?` and from the top bar. A modal dialog: Tab stays inside, Escape closes it.
 * In simple mode it is a short guide instead (W-16a); the whole list is one click away.
 */
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useApp } from '../state/app';
import { useJoined } from '../state/joined';
import { showAllTools } from '../state/tabs';
import { useSimple, EDITOR_NAME } from '../state/uiMode';
import { resetAllKeys, resetKey, setKey, useKeyBindings } from '../state/keyBindings';
import {
  actionOf, alsoUsedBy, chordLabel, chordOf, conflictOf, CONTEXT_LABELS, GESTURES, keysFor, refuseChord, SHORTCUTS,
  type ActionId, type KeyOverrides, type ShortcutAction,
} from '../state/shortcutRegistry';
import { LearnButton } from '../lessons/LearnPanel';
import { goToTab } from './AppTabs';
import { dialogFocus, trapTab } from './dialogFocus';
import { useOnPhone } from '../state/phoneLayout';

export function ShortcutsPanel() {
  const open = useApp((s) => s.helpOpen);
  // The whole list is about keys, which a phone does not have.
  const simple = useSimple(), small = useOnPhone();
  return !open ? null : simple || small ? <Guide /> : <Panel />;
}

const STEPS = [
  ['Choose a cookie', 'Press Create. Pick a shape, use a picture or a photo, or write a name.'],
  ['Make it yours', 'Choose the stamp or cutter. Its size and parts appear beside the list.'],
  ['Check it', 'Press Check in the steps at the top. It lists anything that needs a fix.'],
  ['Print it', 'Press Save for printing, then open the file in the app of your 3D printer.'],
] as const;
const FINGERS = [
  ['Look around', 'One finger'],
  ['Closer or further', 'Two fingers apart or together'],
  ['Slide the view', 'Two fingers'],
  ['Choose a part', 'Tap it'],
] as const;
/** The steps are the tiles at the left (W-82). */
const JOINED_STEPS = [
  STEPS[0],
  STEPS[1],
  ['Check it', 'Press the tile Check. It lists anything that needs a fix.'],
  STEPS[3],
] as const;
const MOUSE = [
  ['Look around', 'Drag with the right button'],
  ['Slide the view', 'Drag with the wheel pressed'],
  ['Closer or further', 'Turn the wheel'],
  ['Choose a part', 'Click it'],
] as const;
const HANDY: readonly [string, ActionId][] = [['Undo', 'undo'], ['Redo', 'redo'], ['Save', 'save'], ['Copy a part', 'duplicate'], ['Delete a part', 'delete'], ['Show everything', 'fitAll']];

/** Help for a first-time user: the way to a printed cutter, the mouse, and a few keys. */
function Guide() {
  const overrides = useKeyBindings((s) => s.overrides), joined = useJoined();
  const close = () => useApp.setState({ helpOpen: false });
  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal shortcuts-panel help-guide" role="dialog" aria-modal="true" aria-labelledby="help-title" data-testid="shortcuts-panel" onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') close(); else trapTab(e, e.currentTarget); }}>
        <div className="modal-head">
          <h2 id="help-title">Help</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}><X size={18} /></button>
        </div>
        <LearnButton />
        <h3 className="panel-title">From idea to cookie</h3>
        <ol className="help-steps">{(joined ? JOINED_STEPS : STEPS).map(([t, d]) => <li key={t}><strong>{t}</strong><span>{d}</span></li>)}</ol>
        {/* On a phone instead of the mouse and the keys (phone/small.css). */}
        <section className="help-fingers">
          <h3 className="panel-title">With your fingers</h3>
          <dl className="help-list">{FINGERS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </section>
        <div className="help-columns">
          <section>
            <h3 className="panel-title">With the mouse</h3>
            <dl className="help-list">{MOUSE.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
          </section>
          <section>
            <h3 className="panel-title">Handy keys</h3>
            <dl className="help-list help-keys">{HANDY.map(([t, id]) => <div key={id}><dt>{t}</dt><dd>{keysFor(overrides, id).length ? <kbd>{chordLabel(keysFor(overrides, id)[0]!)}</kbd> : 'No key'}</dd></div>)}</dl>
          </section>
        </div>
        <p className="hint help-keyboard">In the parts list, use the up and down arrows to choose a part. Press Enter to change it or Tab to reach its buttons. Escape takes you back.</p>
        <p className="hint">Feel free to try things: Undo takes back your last steps. <button type="button" className="link-btn" data-testid="help-all" onClick={() => (joined ? showAllTools() : goToTab('editor'))}>{joined ? 'See and change every key' : `See and change every key in ${EDITOR_NAME}`}</button></p>
      </div>
    </div>
  );
}

const ALL: readonly (ShortcutAction & { id: ActionId })[] = SHORTCUTS;
const GROUPS = [...new Set(ALL.map((a) => a.group))];

/** Every typed word must appear in the label, group, place or keys. */
function matches(query: string, ...texts: string[]): boolean {
  const hay = texts.join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

const keysText = (o: KeyOverrides, id: ActionId) => keysFor(o, id).map(chordLabel).join(' or ');
// The button that was pressed may be gone after a change; the key button of the row always stays.
const focusRow = (id: ActionId) => document.querySelector<HTMLElement>(`[data-testid="key-${id}"]`)?.focus();

/** The action waiting for a key press, and a pressed key that another action already has. */
interface Capture { id: ActionId; clash?: { chord: string; with: ActionId }; refused?: string }

function Panel() {
  const overrides = useKeyBindings((s) => s.overrides);
  const [query, setQuery] = useState('');
  const [capture, setCapture] = useState<Capture | null>(null);
  const [status, setStatus] = useState('');
  const [sure, setSure] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => search.current?.focus(), []);

  const close = () => useApp.setState({ helpOpen: false });

  const assign = (id: ActionId, chord: string) => {
    const lost = conflictOf(overrides, id, chord);
    const elsewhere = alsoUsedBy(overrides, id, chord);
    setKey(id, chord);
    setCapture(null);
    setStatus([
      `${actionOf(id).label}: ${chordLabel(chord)}.`,
      lost && `${actionOf(lost).label} no longer uses it.`,
      ...elsewhere.map((x) => `${CONTEXT_LABELS[actionOf(x).context]}: ${chordLabel(chord)} is “${actionOf(x).label}”.`),
    ].filter(Boolean).join(' '));
    focusRow(id);
  };
  const reset = (id: ActionId) => {
    const lost = actionOf(id).keys.map((c) => conflictOf(overrides, id, c)).filter((x) => x !== null);
    resetKey(id);
    setCapture(null);
    setStatus([`${actionOf(id).label}: default key restored.`, ...lost.map((x) => `${actionOf(x).label} no longer uses it.`)].join(' '));
    focusRow(id);
  };
  const clear = (id: ActionId) => {
    setKey(id, null);
    setCapture(null);
    setStatus(`${actionOf(id).label} has no key.`);
    focusRow(id);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Nothing typed here reaches the model behind.
    e.stopPropagation();
    if (capture && !capture.clash) {
      if (e.key === 'Tab') {
        setCapture(null);
      } else {
        e.preventDefault();
        if (e.key === 'Escape') return setCapture(null);
        const chord = chordOf(e);
        if (!chord) return;
        const { id } = capture;
        const refused = refuseChord(id, chord);
        const taken = conflictOf(overrides, id, chord);
        if (refused) setCapture({ id, refused });
        else if (taken) setCapture({ id, clash: { chord, with: taken } });
        else assign(id, chord);
        return;
      }
    } else if (e.key === 'Escape') {
      if (!capture) return close();
      setCapture(null);
      return focusRow(capture.id);
    }
    trapTab(e, e.currentTarget);
  };

  const groups = GROUPS.map((g) => ({
    g,
    rows: ALL.filter((a) => a.group === g && matches(query, a.label, g, CONTEXT_LABELS[a.context], keysText(overrides, a.id))),
  })).filter((x) => x.rows.length);
  const gestures = GESTURES.filter((x) => matches(query, x.keys, x.label, 'mouse'));
  const changed = Object.keys(overrides).length;

  const row = (a: (typeof ALL)[number]) => {
    const keys = keysFor(overrides, a.id);
    const at = capture?.id === a.id ? capture : null;
    const waiting = !!at && !at.clash;
    const shown = keys.length ? keys.map((c, i) => <span key={c}>{i > 0 && ' or '}<kbd>{chordLabel(c)}</kbd></span>) : <span>No key</span>;
    return (
      <li key={a.id} className="sc-row" data-testid={`shortcut-${a.id}`}>
        <span className="sc-label">{a.label}{a.context !== 'app' && a.group !== CONTEXT_LABELS[a.context] && <small>{CONTEXT_LABELS[a.context]}</small>}</span>
        {a.fixed ? (
          <span className="sc-keys" title="This key cannot be changed">{shown}</span>
        ) : (
          <>
            <button type="button" className={`sc-keys sc-change${waiting ? ' waiting' : ''}`} data-testid={`key-${a.id}`} title={waiting ? undefined : 'Click, then press the new key'}
              aria-label={waiting ? `Press the new key for ${a.label}, or Escape to keep the old one` : `${a.label}: ${keysText(overrides, a.id) || 'No key'}. Change`}
              onClick={() => { setStatus(''); setCapture({ id: a.id }); }}
              onBlur={() => setCapture((c) => (c?.id === a.id && !c.clash ? null : c))}>
              {waiting ? 'Press a key…' : shown}
            </button>
            <span className="sc-tools">
              {overrides[a.id] && <button type="button" className="icon-btn" title="Reset to the default key" aria-label={`Reset ${a.label} to its default key`} data-testid={`key-reset-${a.id}`} onClick={() => reset(a.id)}><RotateCcw size={13} /></button>}
              {keys.length > 0 && <button type="button" className="icon-btn" title="Remove the key" aria-label={`Remove the key from ${a.label}`} data-testid={`key-clear-${a.id}`} onClick={() => clear(a.id)}><X size={13} /></button>}
            </span>
          </>
        )}
        {at?.refused && <p className="sc-note" role="alert">{at.refused}</p>}
        {at?.clash && (
          <div className="sc-note" role="alert" data-testid="key-conflict">
            <span><kbd>{chordLabel(at.clash.chord)}</kbd> is already “{actionOf(at.clash.with).label}”.</span>
            <button type="button" className="btn btn-small" data-testid="key-replace" onClick={() => assign(a.id, at.clash!.chord)}>Use it here instead</button>
            <button type="button" className="btn btn-small" onClick={() => { setCapture(null); focusRow(a.id); }}>Keep as it is</button>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="modal-backdrop" onClick={close}>
      <div ref={dialogFocus} tabIndex={-1} className="modal shortcuts-panel" role="dialog" aria-modal="true" aria-labelledby="help-title" data-testid="shortcuts-panel" onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <div className="modal-head sc-head">
          <h2 id="help-title">Help and keyboard shortcuts</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close (Esc)" onClick={close}><X size={18} /></button>
          <div className="sc-bar">
            <input ref={search} type="search" className="text-input" placeholder="Search by action or key" aria-label="Search shortcuts" value={query} data-testid="shortcuts-search"
              onChange={(e) => { setCapture(null); setQuery(e.target.value); }} />
            <button type="button" className="btn" disabled={!changed} data-testid="keys-reset-all" onBlur={() => setSure(false)}
              onClick={() => {
                if (!sure) return setSure(true);
                resetAllKeys();
                setSure(false);
                setCapture(null);
                setStatus('All keys are back to their defaults.');
                search.current?.focus();
              }}>{sure ? `Reset ${changed} changed?` : 'Reset all'}</button>
          </div>
          <p className="sc-status" role="status" data-testid="shortcuts-status">{status || 'Click a key to change it. Your keys are kept in this browser.'}</p>
        </div>
        {groups.map(({ g, rows }) => (
          <section key={g} aria-label={g}>
            <h3 className="panel-title">{g}</h3>
            <ul className="sc-list">{rows.map(row)}</ul>
          </section>
        ))}
        {gestures.length > 0 && (
          <section aria-label="Mouse and typing">
            <h3 className="panel-title">Mouse and typing</h3>
            <ul className="sc-list">
              {gestures.map((x) => <li key={x.keys} className="sc-row sc-gesture"><span className="sc-label">{x.label}</span><span className="sc-keys">{x.keys}</span></li>)}
            </ul>
          </section>
        )}
        {!groups.length && !gestures.length && <p className="hint" data-testid="shortcuts-none">No shortcut matches “{query}”.</p>}
        {!query.trim() && (
          <section aria-label="Good to know">
            <h3 className="panel-title">Good to know</h3>
            <LearnButton />
            <p className="hint">
              All dimensions are millimetres. Geometry is computed with an exact solid-modelling kernel (OpenCascade); the
              measured sizes in the inspector come from that exact geometry, not from the display mesh. Groups combine their
              solids and subtract their holes, and stay editable.
            </p>
            <p className="hint">
              Sketch, on the left, draws a shape to extrude (with draft) or revolve; its other ways (loft and sweep) build from
              several sketches. Round, Bevel, Hollow, In a row and In a ring are added to the selected object’s feature
              history, which you can edit, suppress and reorder in the properties panel. The ruler tool measures between two
              exact faces. The Quality menu switches between Fast, Smooth and Like a photo; the photo gets sharper while the
              view is still and can be saved as a PNG.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
