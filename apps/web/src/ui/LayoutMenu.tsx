/** Layouts, in the View menu (W-12, W-20a): show or hide the panels, switch between arrangements, save the present one, delete. */
import { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Check, LayoutDashboard, X } from 'lucide-react';
import { applyLayout, arrangementOf, BUILT_IN_LAYOUTS, deleteLayout, LAYOUT_NAME_MAX, matchesLayout, refuseLayoutName, saveLayout, useLayouts, type SavedLayout } from '../state/layouts';
import { setPrefs, useWorkspace } from '../state/workspace';
import { useKeyLabels } from '../state/keyBindings';
import { useHasStamp } from '../state/shownView';

const PANELS = [{ key: 'leftOpen', label: 'Object list' }, { key: 'rightOpen', label: 'Properties' }, { key: 'stepsOpen', label: 'Cookie cutter steps' }] as const;

/** `done`: a layout was chosen, so the View menu it is in folds too, or it would lie over the list of parts. */
export function LayoutMenu({ done }: { done: () => void }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const saved = useLayouts((s) => s.saved);
  const now = useWorkspace(useShallow(arrangementOf));
  const { key } = useKeyLabels();
  // The cookie cutter steps and the layout for artwork are offered with a stamp; where the steps are on already they can be hidden.
  const stamp = useHasStamp(), panels = PANELS.filter((p) => p.key !== 'stepsOpen' || stamp || now.stepsOpen);

  const close = (refocus = true) => {
    setPos(null);
    setName('');
    setError(null);
    if (refocus) trigger.current?.focus();
  };
  const toggle = () => {
    if (pos) return close();
    const r = trigger.current!.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 268)), top: r.bottom + 6 });
  };
  const chosen = (l: SavedLayout) => {
    applyLayout(l);
    // The keyboard goes on at the button of the View menu.
    trigger.current?.closest('.tb-dropdown')?.parentElement?.querySelector('button')?.focus();
    close(false);
    done();
  };
  const replaces = saved.some((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  const row = (l: SavedLayout, keys?: string) => {
    const on = matchesLayout(now, l);
    return (
      <button type="button" className="menu-btn menu-row" aria-pressed={on} data-testid={`layout-${l.name}`} onClick={() => chosen(l)}>
        <span className="layout-tick">{on && <Check size={14} aria-hidden />}</span>
        <span className="layout-name">{l.name}</span>
        {keys && <kbd>{keys}</kbd>}
      </button>
    );
  };

  return (
    <div className="tb-menu" onBlur={(e) => pos && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && close(false)}
      onKeyDown={(e) => {
        if (!pos) return;
        // Keys typed here are for the menu and the name field, not the model.
        e.stopPropagation();
        if (e.key === 'Escape') close();
      }}>
      <button ref={trigger} type="button" className={`rb-btn${pos ? ' active' : ''}`} title="Layouts: panels, widths and view" aria-haspopup="dialog" aria-expanded={!!pos} data-testid="layouts" onClick={toggle}>
        <LayoutDashboard /><span>Layouts</span>
      </button>
      {pos && (
        <>
          <div className="layout-away" onPointerDown={() => close(false)} />
          <div className="tb-dropdown layout-menu" role="dialog" aria-label="Layouts" style={pos} ref={popup} data-testid="layout-menu">
            <div className="menu-head">Panels</div>
            <ul>
              {panels.map((p) => (
                <li key={p.key}>
                  <button type="button" className="menu-btn menu-row" aria-pressed={now[p.key]} data-testid={`panel-${p.key}`} onClick={() => setPrefs({ [p.key]: !now[p.key] })}>
                    <span className="layout-tick">{now[p.key] && <Check size={14} aria-hidden />}</span> {p.label}
                  </button>
                </li>
              ))}
            </ul>
            <div className="menu-sep" />
            <div className="menu-head">Layouts</div>
            <ul>
              <li>{row(BUILT_IN_LAYOUTS[0]!, key('layoutDefault'))}</li>
              {stamp && <li>{row(BUILT_IN_LAYOUTS[1]!, key('layoutArtwork'))}</li>}
              {saved.map((l) => (
                <li key={l.name}>
                  {row(l)}
                  <button type="button" className="icon-btn" title={`Delete the layout ${l.name}`} aria-label={`Delete the layout ${l.name}`} data-testid={`layout-delete-${l.name}`}
                    onClick={() => { deleteLayout(l.name); popup.current?.querySelector<HTMLElement>('button')?.focus(); }}><X size={14} /></button>
                </li>
              ))}
            </ul>
            <div className="menu-sep" />
            <form onSubmit={(e) => {
              e.preventDefault();
              const no = refuseLayoutName(name);
              if (no) return setError(no);
              saveLayout(name);
              setName('');
              setError(null);
            }}>
              <label htmlFor="layout-name">Save the present layout as</label>
              <div className="layout-save">
                <input id="layout-name" className="text-input" value={name} maxLength={LAYOUT_NAME_MAX} autoComplete="off" aria-invalid={!!error} aria-describedby={error ? 'layout-error' : undefined}
                  data-testid="layout-name" onChange={(e) => { setName(e.target.value); setError(null); }} />
                <button type="submit" className="btn" data-testid="layout-save">{replaces ? 'Replace' : 'Save'}</button>
              </div>
              {error && <p id="layout-error" className="field-message" role="alert">{error}</p>}
            </form>
          </div>
        </>
      )}
    </div>
  );
}
