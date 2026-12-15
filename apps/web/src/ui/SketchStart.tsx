/** The Sketch tab (W-20a): a start page for the drawing tools that exist today. The full sketch workspace comes later. */
import { useEffect, useRef } from 'react';
import { docStore, useApp } from '../state/app';
import { openSketchDialog } from '../sketch/SketchDialog';
import { goToTab } from './AppTabs';

const WAYS = [
  { id: 'sketch', title: 'Draw a shape', text: 'Draw an outline with exact sizes, then pull it up or spin it round into a solid.', art: (
    <>
      <path className="sk-dough" d="M118 88V46l14-14h24a21 21 0 0 1 14 36l-14 14a21 21 0 0 1-14 6z" /><path className="sk-dough" d="M118 88V46h24a21 21 0 0 1 0 42z" />
      <path className="sk-draw" d="M20 78V36h24a21 21 0 0 1 0 42z" /><g className="sk-dots"><circle cx="20" cy="78" r="3" /><circle cx="20" cy="36" r="3" /><circle cx="44" cy="36" r="3" /><circle cx="44" cy="78" r="3" /></g>
      <path className="wa-arrow" d="M80 57h15m-5-5 5 5-5 5" />
    </>) },
  { id: 'loft', title: 'Blend shapes', text: 'Draw a few outlines at different heights. The solid flows from one to the next (a loft).', art: (
    <>
      <path className="sk-dough" d="M60 84Q80 60 78 26h44q-2 34 18 58a40 12 0 0 1-80 0z" />
      <ellipse className="sk-draw" cx="100" cy="26" rx="22" ry="7" /><ellipse className="sk-draw" cx="100" cy="56" rx="28" ry="9" /><ellipse className="sk-draw" cx="100" cy="84" rx="40" ry="12" />
    </>) },
  { id: 'sweep', title: 'Follow a path', text: 'Draw an outline and a line. The solid follows the line, like a tube or a rail (a sweep).', art: (
    <>
      <path className="sk-tube" d="M44 82C90 88 70 34 110 34s36 22 50 22" /><path className="sk-draw sk-path" d="M44 82C90 88 70 34 110 34s36 22 50 22" />
      <ellipse className="sk-end" cx="44" cy="82" rx="7" ry="13" />
    </>) },
] as const;

/** Keys that still work on this page; the rest would act on a design that is not on screen. */
const keeps = (e: KeyboardEvent): boolean =>
  ['Tab', 'Enter', ' ', 'Escape', '?', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)
  || ((e.ctrlKey || e.metaKey) && ['z', 'y', 's', 'o'].includes(e.key.toLowerCase()))
  // Arrow keys choose a tab, and only there.
  || (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) && e.target instanceof HTMLElement && e.target.getAttribute('role') === 'tab')
  || (e.target instanceof HTMLElement && !!e.target.closest('input, [role="menu"], [role="dialog"], .ctx-menu'));

export function SketchStart() {
  const parts = useApp((s) => s.project.rootIds.length);
  const name = useApp((s) => s.project.name);
  const dialog = useApp((s) => s.sketchDialog);
  const opened = useRef<number | null>(null);

  // What was made is a solid: show it where solids are worked on.
  useEffect(() => {
    if (dialog) {
      opened.current ??= docStore.revision;
      return;
    }
    const before = opened.current;
    opened.current = null;
    if (before !== null && docStore.revision !== before) goToTab('editor');
  }, [dialog]);

  useEffect(() => {
    const guard = (e: KeyboardEvent) => { if (!useApp.getState().sketchDialog && !keeps(e)) e.stopPropagation(); };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  }, []);

  return (
    <section className="welcome" aria-labelledby="sketch-title" data-testid="sketch-start">
      <div className="welcome-in">
        <header>
          <h1 id="sketch-title">What would you like to draw?</h1>
          <p>Draw a flat shape with exact sizes, then turn it into 3D.</p>
        </header>
        <div className="welcome-starts three">
          {WAYS.map((w) => (
            <button key={w.id} type="button" className="welcome-start" data-testid={`sketch-${w.id}`} onClick={() => openSketchDialog(w.id)}>
              <span className="welcome-art"><svg viewBox="0 0 200 110" aria-hidden="true">{w.art}</svg></span>
              <strong>{w.title}</strong>
              <span>{w.text}</span>
            </button>
          ))}
        </div>
        <div className="sketch-notes">
          {parts > 0 && (
            <p data-testid="sketch-design">
              “{name}” stays open, and what you draw is added to it. <button type="button" className="link-btn" onClick={() => goToTab('editor')}>Show it in the 3D Editor</button>
            </p>
          )}
          <p>For now each tool opens in its own window. A full drawing workspace comes later.</p>
        </div>
      </div>
    </section>
  );
}
