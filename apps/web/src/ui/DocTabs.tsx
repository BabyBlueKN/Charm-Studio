/** The open designs of this workspace, as tabs (W-61). Going to another one keeps this one as it is, with its undo steps. */
import { useEffect, useRef, useState } from 'react';
import { Ellipsis, Pencil, Plus, X } from 'lucide-react';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { hasDrawing, leaveDrawing } from '../state/drawings';
import { isCookieTab, useJoined } from '../state/joined';
import { closePages, usePage } from '../state/pages';
import { closeOthers, closeWithModel, isModel, tabOfModel, useShared } from '../state/sharedModel';
import { closeTab, goToPlace, openIn, rowOfTabs, showTab, stepsOfTab, useTabs, type DocTab } from '../state/tabs';
import { APP_TABS, inEditor, sameTab, useAppTab, useSimple, useWorkspaceId } from '../state/uiMode';
import { closeModel, leaveModel, showModel, useModel } from '../split/model';
import { openSheet, useSheet } from '../print/sheet';
import { bringModel, goToTab, printFromEdit, showOpenModel } from './AppTabs';
import { CookieView, EditView, PrintView } from './EditorBar';
import { MenuButton, showMenu, type MenuEntries } from './ContextMenu';
import { hideFiles, useFilesShown } from './filesShown';
import { PrintHalves } from './PrintPlace';
import { modelToPrint } from './TileRail';
import { useWelcome } from './Welcome';

/** What was in an emptied design can still come back with Undo or Redo. */
const canGoBack = (key: number): boolean => { const steps = stepsOfTab(key); return !!steps && steps.undo.length + steps.redo.length > 0; };

export function DocTabs() {
  const space = useWorkspaceId(), place = useAppTab(), simple = useSimple(), joined = useJoined();
  const all = useTabs((s) => s.tabs), active = useTabs((s) => s.active);
  const name = useApp((s) => s.project.name), dirty = useApp((s) => s.dirty);
  const [renaming, setRenaming] = useState(false);
  // A finger has no right button, and not every browser takes a long press for one: the tab in front gets a button for its menu.
  const [finger] = useState(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const welcome = useWelcome(), drawing = usePage() === 'draw';
  // A 3D model is open beside the designs of the 3D Editor. With its design from the tile Edit it is one entry: the design while that is on screen.
  const opened = useModel((s) => s.phase !== 'none'), modelName = useModel((s) => s.name), inView = useModel((s) => s.inView);
  useShared((s) => s.links);
  const pair = opened ? tabOfModel() : null, modelOn = opened && inView && space === 'splitter', paired = space === 'editor' && pair !== null && pair === active;
  const model = opened && (joined || inEditor(space)) && !paired;
  // Under a model lies an empty design, which is nothing to go to; nor is one that was left empty in 3D Imagine.
  const row = rowOfTabs(all, space).filter((t) => (t.key !== pair || paired) && !(t.empty && !t.spaces.includes('editor') && !t.spaces.includes('cookie') && (modelOn || t.key !== active)) && !((joined || inEditor(space)) && t.empty && t.key !== active && !hasDrawing(t.key) && !canGoBack(t.key)));
  const host = useRef<HTMLUListElement>(null);
  useEffect(() => { host.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [active, row.length, modelOn]);

  /** On the Print page another design is printed, and it stays the Print page. */
  const printing = place === 'print', files = useFilesShown(), someFiles = useSheet((s) => s.files.length > 0);
  const show = (key: number) => {
    if (key === active) leaveDrawing();
    closePages();
    hideFiles();
    // The design under the files is there already.
    if (files && key === active && !modelOn) return;
    if (space !== 'cookie') leaveModel();
    // A tab is a design, so its place in this workspace makes way for it.
    if (!printing) goToTab(space);
    // The page then is about the design, as it is in the tile Edit.
    else if (space === 'splitter') { goToPlace('editor'); goToPlace('print'); }
    // A 3D model that was only in Edit so far comes to the tile that is open.
    void showTab(key).then(() => {
      if (useTabs.getState().active !== key) return;
      if (printing) { if (inEditor(space) && isModel()) void printFromEdit(); } else if (space === 'splitter' && isModel()) void bringModel('splitter', null);
    });
  };
  /** Both go, or the other one would come up in its place. */
  const closeModelToo = async () => {
    await closeModel();
    if (pair !== null && useModel.getState().phase === 'none') void closeTab(pair);
  };
  const rename = (key: number) => {
    void showTab(key).then(() => { if (useTabs.getState().active === key) setRenaming(true); });
  };
  const labelOf = (t: DocTab) => (t.empty ? 'New design' : t.name);
  const entriesOf = (t: DocTab): MenuEntries => {
    const others = row.filter((x) => x.key !== t.key);
    return [
      { label: 'Change the name', icon: Pencil, testId: 'doc-menu-rename', run: () => rename(t.key) },
      'separator',
      ...(joined && isCookieTab(t) ? ([['editor', 'Show all tools'], ['splitter', 'Cut it into pieces']] as const).map(([to, label]) => ({ label, testId: `doc-menu-${to}`, why: t.empty && 'Nothing in it yet', run: () => { closePages(); void showTab(t.key).then(() => { if (useTabs.getState().active === t.key) openIn(to); }); } })) : []),
      ...APP_TABS.filter((w) => !joined && !sameTab(w.id, space)).map((w) => ({ label: w.id === 'splitter' ? `Split it in ${w.label}` : w.id === 'cookie' ? `Open in the ${w.label}` : `Open in ${w.label}`, testId: `doc-menu-${w.id}`, why: t.empty && 'Nothing in it yet', run: () => { closePages(); void showTab(t.key).then(() => { if (useTabs.getState().active === t.key) openIn(w.id); }); } })),
      'separator',
      { label: 'Close', hint: 'It stays in My designs', icon: X, testId: 'doc-menu-close', run: () => void closeWithModel(t.key) },
      (others.length > 0 || model) && { label: 'Close the others', testId: 'doc-menu-others', run: () => void closeOthers(t.key, others.map((o) => o.key)) },
    ];
  };
  const menu = (e: React.MouseEvent, t: DocTab) => {
    e.preventDefault();
    showMenu(e.clientX, e.clientY, labelOf(t), entriesOf(t));
  };

  const modelMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    showMenu(e.clientX, e.clientY, modelName, [
      space === 'splitter' && { label: 'Change its shape in Edit', testId: 'model-menu-editor', run: () => { closePages(); showModel(); goToTab('editor'); } },
      space === 'splitter' && 'separator',
      { label: 'Close', hint: 'It stays in Your 3D models', icon: X, testId: 'model-menu-close', run: () => void closeModelToo() },
    ]);
  };

  return (
    <nav className="doc-tabs" aria-label="Open designs" data-testid="doc-tabs">
      <ul ref={host}>
        {row.map((t) => {
          const on = t.key === active && !modelOn && !files;
          return (
            <li key={t.key} className={`doc-tab${on ? ' on' : ''}`} data-testid="doc-tab" onContextMenu={(e) => menu(e, t)} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); void closeWithModel(t.key); } }}>
              {on && renaming ? (
                <input className="project-name" aria-label="Project name" autoFocus defaultValue={name} onFocus={(e) => e.target.select()}
                  onBlur={(e) => { A.renameProject(e.target.value); setRenaming(false); }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') { e.currentTarget.value = name; e.currentTarget.blur(); }
                  }} />
              ) : (
                <button type="button" className="doc-name" aria-current={on ? 'page' : undefined} title={on ? `${labelOf(t)}: double-click to change the name` : labelOf(t)} data-testid="doc-name"
                  onClick={() => { if (!on || (place !== space && !printing)) show(t.key); else { leaveDrawing(); closePages(); } }} onDoubleClick={() => rename(t.key)}
                  onKeyDown={(e) => { if (e.key === 'F2') { e.preventDefault(); e.stopPropagation(); rename(t.key); } }}>
                  {labelOf(t)}
                </button>
              )}
              {on && !simple && dirty && <span className="dirty-dot" title="Changed since it was last saved as a file. It is kept in My designs." />}
              {on && !renaming && finger && <MenuButton className="doc-btn" words={false} label={<Ellipsis aria-hidden />} title={`More for ${labelOf(t)}`} menu={labelOf(t)} testId="doc-more" entries={() => entriesOf(t)} />}
              {on && !paired && !renaming && !finger && <button type="button" className="doc-btn" aria-label="Change the name" title="Change the name" data-testid="doc-rename" onClick={() => rename(t.key)}><Pencil aria-hidden /></button>}
              {(row.length > 1 || !t.empty) && <button type="button" className="doc-btn" aria-label={`Close ${labelOf(t)}`} title="Close. It stays in My designs" data-testid="doc-close" onClick={() => void closeWithModel(t.key)}><X aria-hidden /></button>}
            </li>
          );
        })}
        {model && (
          <li className={`doc-tab${modelOn && !files ? ' on' : ''}`} data-testid="model-tab" onContextMenu={modelMenu} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); void closeModelToo(); } }}>
            <button type="button" className="doc-name" aria-current={modelOn && !files ? 'page' : undefined} title={`${modelName} (3D model)`} onClick={() => { hideFiles(); if (space === 'cookie') goToTab('splitter'); if (!printing) void showOpenModel(); else if (!modelOn) modelToPrint(); }}>{modelName}</button>
            <button type="button" className="doc-btn" aria-label={`Close ${modelName}`} title="Close. It stays in Your 3D models" data-testid="model-close" onClick={() => void closeModelToo()}><X aria-hidden /></button>
          </li>
        )}
        {printing && (files || someFiles) && (
          <li className={`doc-tab${files ? ' on' : ''}`} data-testid="files-tab">
            <button type="button" className="doc-name" aria-current={files ? 'page' : undefined} title="Files from this computer, printed together" onClick={() => openSheet(true)}>Several files</button>
          </li>
        )}
      </ul>
      <button type="button" className="doc-btn doc-new" aria-label="New design" title="Start a new design in a tab of its own" data-testid="doc-new" onClick={() => { if (!inEditor(space) || printing) goToTab(space); A.newProject(); }}><Plus aria-hidden /></button>
      {place === 'editor' && <EditView />}
      {joined && place === 'cookie' && !welcome && !drawing && <CookieView />}
      {printing && (joined || inEditor(space)) && <PrintView />}
      <PrintHalves />
    </nav>
  );
}
