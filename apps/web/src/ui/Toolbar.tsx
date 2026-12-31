/** The bars around the workspace: the top bar of each tab and the tool rail (W-16a, W-20a). */
import {
  Box, ChevronDown, CircleHelp, Columns2, Copy, Download, FilePlus, FolderOpen, Group, Moon, Move,   Plus, Redo2, Rotate3d, Save, Scaling, Scissors, Settings, SquareDashedMousePointer, Stamp, Sun, Trash, Undo2, Ungroup,
} from 'lucide-react';
import { isEffectivelyLocked, topLevelSelection } from '@charm-studio/document';
import * as A from '../state/actions';
import { toast, useApp } from '../state/app';
import { useKeyLabels } from '../state/keyBindings';
import { useLineTools } from './GroupButtons';
import { redoDrawing, undoDrawing, useDrawingSteps } from '../state/drawings';
import { useJoined } from '../state/joined';
import { openPage, usePage } from '../state/pages';
import { openSettings } from '../state/settingsUi';
import type { ActionId } from '../state/shortcutRegistry';
import { inEditor, isBeside, useAppTab, useSimple, useWorkspaceId } from '../state/uiMode';
import { resolveTheme, setPrefs, useWorkspace, type WorkspaceView } from '../state/workspace';
import { chooseGizmo, useSplit } from '../state/split';
import { AppTabs, goToTab } from './AppTabs';
import { Btn } from './BarControls';
import { InsideMenu, useInside } from './LookInside';
import { MenuButton, type MenuEntries } from './ContextMenu';
import { closeAddPanel, openAddPanel } from './Library';
import { EditorBar } from './EditorBar';
import { fileEntries, MORE, MoreMenu, needsMore } from './MoreMenu';
import { useOnPhone } from '../state/phoneLayout';
import { undoFiles, useFilesShown, useFilesUndo } from './filesShown';
import { createEntries } from './partMenus';
import { useSystemDark } from './theme';
import { hasHandlesToResize } from '../state/partSnap';
import { fitClass, useFit } from './useFit';
import { useOpenProject, useWelcome } from './Welcome';

const VIEWS: { view: WorkspaceView; label: string; hint: string; plain: string; action: ActionId; icon: React.ReactNode }[] = [
  { view: '3d', label: '3D', hint: '3D model view', plain: 'See the cutter and stamp', action: 'view3d', icon: <Box size={15} /> },
  { view: '2d', label: '2D', hint: '2D artwork view: edit the stamp artwork piece by piece', plain: 'Change the picture on the stamp', action: 'view2d', icon: <SquareDashedMousePointer size={15} /> },
  { view: 'split', label: 'Split', hint: '2D artwork and 3D model side by side', plain: 'The picture next to the cutter and stamp', action: 'viewSplit', icon: <Columns2 size={15} /> },
];

/** 3D, 2D or both. */
export function ViewSwitch() {
  const simple = useSimple();
  const { tip } = useKeyLabels();
  const view = useWorkspace((s) => s.view);
  return (
    <div className="view-switch" role="radiogroup" aria-label="Workspace view" data-testid="view-switch">
      {VIEWS.map((v) => (
        <button key={v.view} type="button" role="radio" aria-checked={view === v.view} className={view === v.view ? 'on' : ''} title={tip(simple ? v.plain : v.hint, v.action)} data-testid={`view-${v.view}`} onClick={() => setPrefs({ view: v.view })}>
          {v.icon} <span>{simple && v.view === 'split' ? 'Both' : v.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The same views under More, where the bar has no room for them. */
const viewEntries = (): MenuEntries => VIEWS.map((v) => ({ label: v.view === 'split' ? 'Both' : v.label, hint: v.plain, icon: { '3d': Box, '2d': SquareDashedMousePointer, split: Columns2 }[v.view], checked: useWorkspace.getState().view === v.view, testId: `more-view-${v.view}`, run: () => setPrefs({ view: v.view }) }));

export const Gear = () => <Btn title="Settings" onClick={() => openSettings()} testId="open-settings"><Settings /></Btn>;
/** Light or dark in one click, in every tab. "Automatic" is in the settings. */
export function ThemeSwitch() {
  const dark = resolveTheme(useWorkspace((s) => s.theme), useSystemDark()) === 'dark';
  return <Btn title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'} onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })} testId="theme-toggle" active={dark}>{dark ? <Sun /> : <Moon />}</Btn>;
}

/** Help, the theme and the settings, at the end of every bar that has room for them; else they are under More. */
export function HelpAndSettings() {
  const { tip } = useKeyLabels();
  return <>
    <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
    <ThemeSwitch />
    <Gear />
  </>;
}

export function Toolbar() {
  const tab = useAppTab(), space = useWorkspaceId(), joined = useJoined();
  // One tab for everything (W-82): one bar too, in every tile.
  if (joined && !inEditor(space) && (tab === 'print' || !isBeside(tab))) return <EditorBar cookie />;
  return tab === 'print' && inEditor(space) ? <EditorBar /> : isBeside(tab) ? <PrintToolbar /> : inEditor(tab) || tab === 'sketch' ? <EditorBar /> : <SimpleToolbar />;
}

/**
 * The Cookie Cutter tab's bar: words on the buttons, and one main action, which changes with the
 * design. Where it does not fit, the pictures go first, then New, Open and Save share one button.
 */
const NOTHING = 'Nothing to save yet. Choose a cookie first.';
function SimpleToolbar() {
  const { tip } = useKeyLabels();
  const place = useAppTab();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const welcome = useWelcome(), page = usePage(), drawing = page === 'draw';
  // A page lies over the design: how the design is shown is of no use there, and the page that saves has the button itself.
  const shows = place === 'cookie' && !page, saving = page === 'export';
  const [input] = useOpenProject('open-input');
  const [ref, step] = useFit<HTMLElement>(MORE.views, `${empty} ${welcome} ${drawing} ${shows} ${saving}`), phone = useOnPhone();
  const newTitle = tip('Start a new project', 'newProject'), openTitle = tip('Open one of your designs, or a file', 'open'), saveTitle = tip('Save the project as a file', 'save');
  return (
    <header className={`toolbar simple${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs few={step >= MORE.tabs} />
      <div className="tb-group tb-file">
        {step < 2 ? (
          <>
            <Btn title={newTitle} label="New" onClick={() => A.newProject()} testId="new-project"><FilePlus /></Btn>
            <Btn title={openTitle} label="My designs" onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
            <Btn title={empty ? NOTHING : saveTitle} label="Save" onClick={() => (empty ? toast(NOTHING, 'info', 6000) : void A.saveProject())} off={empty} testId="save"><Save /></Btn>
          </>
        ) : step < MORE.some && (
          <MenuButton title="New, open or save a project" menu="File" label={<>File <ChevronDown /></>} testId="project-menu" entries={fileEntries} />
        )}
        {input}
      </div>
      <div className="tb-group">
        {drawing ? <DrawingSteps /> : <>
          <Btn title={tip(canUndo ? `Undo: ${undoLabel ?? ''}` : 'Nothing to undo', 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 /></Btn>
          <Btn title={tip(canRedo ? `Redo: ${redoLabel ?? ''}` : 'Nothing to redo', 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 /></Btn>
        </>}
      </div>
      <div className="tb-spacer" />
      {/* Switching views changes nothing where no design is shown. */}
      {!welcome && !drawing && shows && step < MORE.views && <ViewSwitch />}
      <div className="tb-spacer" />
      <MenuButton className={`btn tb-main${empty && !welcome && !drawing ? ' btn-primary' : ''}`} title="Make a cookie cutter, or add something to this project" menu="Create" testId="new-menu" label={<><Plus aria-hidden /> <span>Create</span></>} entries={createEntries} />
      {!empty && !saving && (
        <button type="button" className="btn btn-primary tb-main" title="Choose your printer and save a file for it" data-testid="export-menu" onClick={() => openPage('export')}>
          <Download aria-hidden /> Save<span className={step < MORE.main ? undefined : 'sr-only'}> for printing</span>
        </button>
      )}
      <MoreMenu step={step} file={fileEntries} views={!welcome && !drawing && shows ? viewEntries : undefined} />
      {!needsMore(step, phone) && <HelpAndSettings />}
    </header>
  );
}

/** The bar over the Print page of the Cookie Cutter, the Inventory and the Printers: their one main button is on the page. Undo and Redo are of what is being printed. */
function PrintToolbar() {
  const print = useAppTab() === 'print';
  const { tip } = useKeyLabels();
  const files = useFilesShown(), arranged = useFilesUndo(), canUndo = useApp((s) => s.canUndo), canRedo = useApp((s) => s.canRedo);
  // View comes once a model is on the plate: the bar then has to fit anew.
  const inside = useInside((s) => s.ready);
  const [ref, step] = useFit<HTMLElement>(MORE.views, `print ${print && inside}`), phone = useOnPhone();
  return (
    <header className={`toolbar simple${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs few={step >= MORE.tabs} />
      {print && step < MORE.some && <InsideMenu />}
      {print && <div className="tb-group">
        <Btn title={tip(files ? 'Arrange them as before' : 'Undo the last change', 'undo')} onClick={files ? undoFiles : A.undo} disabled={files ? !arranged : !canUndo} testId="undo"><Undo2 /></Btn>
        <Btn title={tip('Redo it', 'redo')} onClick={A.redo} disabled={files || !canRedo} testId="redo"><Redo2 /></Btn>
      </div>}
      <div className="tb-spacer" />
      <MoreMenu step={step} inside={print} />
      {!needsMore(step, phone) && <HelpAndSettings />}
    </header>
  );
}

/** Undo and Redo of the drawing page. */
function DrawingSteps() {
  const { tip } = useKeyLabels();
  const { back, forth } = useDrawingSteps();
  return (
    <>
      <Btn title={tip(back ? 'Undo the last step of the drawing' : 'Nothing to undo', 'undo')} onClick={undoDrawing} disabled={!back} testId="undo"><Undo2 /></Btn>
      <Btn title={tip(forth ? 'Do it again' : 'Nothing to redo', 'redo')} onClick={redoDrawing} disabled={!forth} testId="redo"><Redo2 /></Btn>
    </>
  );
}

/** The gizmo tools both rails share: which one is on, and whether the selection can be changed at all. */
export function useGizmo() {
  const has = useApp((s) => s.selection.length > 0);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const canEdit = useApp((s) => s.selection.some((id) => s.project.nodes[id] && !isEffectivelyLocked(s.project, id)));
  const resizable = useApp((s) => {
    const roots = topLevelSelection(s.project, s.selection);
    return roots.length === 1 && hasHandlesToResize(s.project.nodes[roots[0]!]) && !isEffectivelyLocked(s.project, roots[0]!);
  });
  // The 3D view shows the Move arrows when Resize does not apply; the buttons say so too.
  const mode = gizmoMode === 'scale' && has && !resizable ? 'translate' : gizmoMode;
  return { canEdit, mode, noResize: has && !resizable, use: chooseGizmo };
}

const PICK = 'Click a part first';

/** For the lines of a picture: in the Cookie Cutter, beside Copy and Delete (owner, 2026-12-24). */
function LineTools() {
  const { group, ungroup } = useLineTools(), { tip } = useKeyLabels();
  return <>
    <Btn title={group.run ? tip(group.why, 'group') : group.why} label="Group" onClick={() => group.run?.()} disabled={!group.run} testId="tool-group"><Group /></Btn>
    <Btn title={ungroup.run ? tip(ungroup.why, 'ungroup') : ungroup.why} label="Ungroup" onClick={() => ungroup.run?.()} disabled={!ungroup.run} testId="tool-ungroup"><Ungroup /></Btn>
  </>;
}

/** The tools down the left side of the Cookie Cutter and 3D Splitter workspaces, with words. The 3D Editor has `ToolPanel`. */
export function ToolRail() {
  const splitter = useAppTab() === 'splitter';
  const { tip } = useKeyLabels();
  const { canEdit, mode, noResize, use } = useGizmo();
  const addOpen = useWorkspace((s) => s.addOpen);
  const cutting = useSplit((s) => s.cutting) && splitter;
  return (
    <nav className="tool-rail simple" role="toolbar" aria-orientation="vertical" aria-label="Tools" data-testid="tool-rail">
      {splitter
        ? <Btn title="Cut a part in two, straight through" label="Cut" onClick={() => useSplit.setState({ cutting: true })} active={cutting} testId="tool-cut"><Scissors /></Btn>
        : <Btn title="Add a cookie, a shape, words or a picture" label="Add" onClick={() => (addOpen ? closeAddPanel() : openAddPanel())} active={addOpen} testId="add-panel-open"><Plus /></Btn>}
      <span className="rail-sep" />
      <Btn title={tip('Move: drag the arrows', 'move')} label="Move" onClick={() => use('translate')} active={!cutting && mode === 'translate'} testId="tool-move"><Move /></Btn>
      <Btn title={tip('Turn: drag the rings', 'rotate')} label="Turn" onClick={() => use('rotate')} active={!cutting && mode === 'rotate'} testId="tool-turn"><Rotate3d /></Btn>
      {!splitter && <Btn title={noResize ? 'Change the size of this part in the panel on the right' : tip('Resize: drag the handles', 'resize')} label="Resize" onClick={() => use('scale')} active={mode === 'scale'} disabled={noResize} testId="tool-resize"><Scaling /></Btn>}
      <span className="rail-sep" />
      <Btn title={canEdit ? tip('Make a copy', 'duplicate') : PICK} label="Copy" onClick={A.duplicateSelection} disabled={!canEdit} testId="tool-copy"><Copy /></Btn>
      <Btn title={canEdit ? tip('Delete. Undo brings it back', 'delete') : PICK} label="Delete" onClick={A.deleteSelection} disabled={!canEdit} testId="delete"><Trash /></Btn>
      {!splitter && <>
        <span className="rail-sep" />
        <LineTools />
        <span className="rail-sep" />
        <Btn title="Print many handles at once, to glue to your stamps" label="Handles" onClick={() => goToTab('handles')} testId="tab-handles"><Stamp /></Btn>
      </>}
    </nav>
  );
}
