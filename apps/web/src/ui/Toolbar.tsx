/** The bars around the workspace: the top bar of each tab and the tool rail (W-16a, W-20a). */
import {
  Box, ChevronDown, CircleHelp, Columns2, Copy, Download, FilePlus, FolderOpen, Group, Keyboard, ListTree, Moon, Move, PanelRight,
  Plus, Printer, Redo2, Rotate3d, Save, Scaling, Scissors, Settings, SquareDashedMousePointer, Stamp, Sun, Trash, Triangle, Undo2, Ungroup,
} from 'lucide-react';
import { isEffectivelyLocked, topLevelSelection } from '@charm-studio/document';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { keyLabel, useKeyLabels } from '../state/keyBindings';
import { useLineTools } from './GroupButtons';
import { redoDrawing, undoDrawing, useDrawingSteps } from '../state/drawings';
import { redoOne, undoOne, useCan } from '../state/oneUndo';
import { openPage, usePage } from '../state/pages';
import { dotSteps, hollowed, modelInView, dropAt, redoModel, saveParts, undoModel, useModel } from '../split/model';
import { openSettings } from '../state/settingsUi';
import type { ActionId } from '../state/shortcutRegistry';
import { isBeside, useAppTab, useSimple, useWorkspaceId } from '../state/uiMode';
import { useHasStamp } from '../state/shownView';
import { resolveTheme, setPrefs, useWorkspace, type WorkspaceView } from '../state/workspace';
import { chooseGizmo, useSplit } from '../state/split';
import { AppTabs, goToTab } from './AppTabs';
import { Btn } from './BarControls';
import { MenuButton } from './ContextMenu';
import { closeAddPanel, openAddPanel } from './Library';
import { createEntries, solidEntries } from './partMenus';
import { ViewTools } from './ToolPanel';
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
function ViewSwitch() {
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

const Gear = () => <Btn title="Settings" onClick={() => openSettings()} testId="open-settings"><Settings /></Btn>;
/** Light or dark in one click, in every tab. "Automatic" is in the settings. */
function ThemeSwitch() {
  const dark = resolveTheme(useWorkspace((s) => s.theme), useSystemDark()) === 'dark';
  return <Btn title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'} onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })} testId="theme-toggle" active={dark}>{dark ? <Sun /> : <Moon />}</Btn>;
}

export function Toolbar() {
  const beside = isBeside(useAppTab()), simple = useSimple();
  return beside ? <PrintToolbar /> : simple ? <SimpleToolbar /> : <FullToolbar />;
}

/**
 * The Cookie Cutter tab's bar: words on the buttons, and one main action, which changes with the
 * design. Where it does not fit, the pictures go first, then New, Open and Save share one button.
 */
function SimpleToolbar() {
  const { tip } = useKeyLabels();
  // With a 3D model in view, Undo, Redo and the main button are about the model.
  const place = useAppTab(), inView = useModel(modelInView), model = inView && place === 'splitter', idle = useModel((s) => !s.busy), several = useModel((s) => s.now.parts.length > 1), changed = useModel((s) => s.now.cuts.length > 0 || hollowed(s) || s.lay.on);
  // While drawing dots the steps are those of the dots.
  const dots = useModel((s) => !!s.dots), back = useModel((s) => s.handSteps?.back ?? (s.dots ? dotSteps(s).back : !!s.plan?.back?.length || s.past.length > 0)), forth = useModel((s) => s.handSteps?.forth ?? (s.dots ? dotSteps(s).forth : !!s.plan?.forth?.length || s.future.length > 0));
  const oneBack = useCan('undo'), oneForth = useCan('redo');
  const dropped = useModel((s) => dropAt(s, 'undo')), drops = useModel((s) => dropAt(s, 'redo'));
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const welcome = useWelcome(), drawing = usePage() === 'draw';
  const shows = place === 'cookie', splitter = place === 'splitter';
  const [input] = useOpenProject('open-input');
  const [ref, step] = useFit<HTMLElement>(6, `${empty} ${welcome} ${drawing} ${shows} ${model} ${several} ${changed}`);
  const newTitle = tip('Start a new project', 'newProject'), openTitle = tip('Open one of your designs, or a file', 'open'), saveTitle = tip('Save the project as a file', 'save');
  return (
    <header className={`toolbar simple${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      <div className="tb-group">
        {step < 2 ? (
          <>
            <Btn title={newTitle} label="New" onClick={() => A.newProject()} testId="new-project"><FilePlus /></Btn>
            <Btn title={openTitle} label="My designs" onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
            {!model && <Btn title={saveTitle} label="Save" onClick={() => void A.saveProject()} testId="save"><Save /></Btn>}
          </>
        ) : (
          <MenuButton title="New, open or save a project" menu="File" label={<>File <ChevronDown /></>} testId="project-menu" entries={() => [
            { label: 'New', hint: 'This design stays open in its tab', icon: FilePlus, keys: keyLabel('newProject'), testId: 'new-project', run: () => A.newProject() },
            { label: 'My designs', hint: 'Open one again, or a file', icon: FolderOpen, keys: keyLabel('open'), testId: 'open', run: () => openPage('designs') },
            !model && { label: 'Save', hint: 'As a file, to keep a copy or move it', icon: Save, keys: keyLabel('save'), testId: 'save', run: () => void A.saveProject() },
          ]} />
        )}
        {input}
      </div>
      <div className="tb-group">
        {model ? <>
          <Btn title={tip(!back && oneBack ? 'Undo the last change in Edit' : back ? (dots ? 'Undo the last change to the dots' : dropped ? 'Bring the deleted part back' : 'Undo the last cut') : 'Nothing to undo', 'undo')} onClick={undoOne} disabled={!(oneBack ?? back) || !idle} testId="undo"><Undo2 /></Btn>
          <Btn title={tip(!forth && oneForth ? 'Do it again in Edit' : forth ? (dots ? 'Redo the change to the dots' : drops ? 'Delete the part again' : 'Make the cut again') : 'Nothing to redo', 'redo')} onClick={redoOne} disabled={!(oneForth ?? forth) || !idle} testId="redo"><Redo2 /></Btn>
        </> : drawing ? <DrawingSteps /> : <>
          <Btn title={tip(canUndo ? `Undo: ${undoLabel ?? ''}` : 'Nothing to undo', 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 /></Btn>
          <Btn title={tip(canRedo ? `Redo: ${redoLabel ?? ''}` : 'Nothing to redo', 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 /></Btn>
        </>}
      </div>
      <div className="tb-spacer" />
      {/* Switching views changes nothing where no design is shown. */}
      {!welcome && !drawing && shows && <ViewSwitch />}
      <div className="tb-spacer" />
      {!splitter && <MenuButton className={`btn tb-main${empty && !welcome && !drawing ? ' btn-primary' : ''}`} title="Make a cookie cutter, or add something to this project" menu="Create" testId="new-menu" label={<><Plus aria-hidden /> <span>Create</span></>} entries={createEntries} />}
      {model && changed && (
        <button type="button" className="btn btn-primary tb-main" title={several ? 'One STL file for each part, in a ZIP' : 'One STL file'} data-testid="save-parts" disabled={!idle} onClick={() => void saveParts()}>
          <Download aria-hidden /> {several ? 'Save the parts' : 'Save the model'}
        </button>
      )}
      {!empty && !model && (
        <button type="button" className="btn btn-primary tb-main" title="Choose your printer and save a file for it" data-testid="export-menu" onClick={() => openPage('export')}>
          <Download aria-hidden /> Save for printing
        </button>
      )}
      <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
      <ThemeSwitch />
      <Gear />
    </header>
  );
}

/** The bar over the Print page and the Inventory: their one main button is on the page. Undo and Redo are of what is being printed. */
function PrintToolbar() {
  const print = useAppTab() === 'print';
  const { tip } = useKeyLabels();
  const inView = useModel(modelInView), model = useWorkspaceId() === 'splitter' && inView, idle = useModel((s) => !s.busy);
  const back = useModel((s) => !!s.plan?.back?.length || s.past.length > 0), forth = useModel((s) => !!s.plan?.forth?.length || s.future.length > 0), canUndo = useApp((s) => s.canUndo), canRedo = useApp((s) => s.canRedo);
  const [ref, step] = useFit<HTMLElement>(6, 'print');
  return (
    <header className={`toolbar simple${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      {print && <div className="tb-group">
        <Btn title={tip('Undo the last change', 'undo')} onClick={model ? undoModel : A.undo} disabled={model ? !back || !idle : !canUndo} testId="undo"><Undo2 /></Btn>
        <Btn title={tip('Redo it', 'redo')} onClick={model ? redoModel : A.redo} disabled={model ? !forth || !idle : !canRedo} testId="redo"><Redo2 /></Btn>
      </div>}
      <div className="tb-spacer" />
      <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
      <ThemeSwitch />
      <Gear />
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

/** The bar of the 3D Editor; its modelling tools are down the left side. */
function FullToolbar() {
  const { tip } = useKeyLabels();
  const editor = useAppTab() === 'editor', drawing = usePage() === 'draw';
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const oneBack = useCan('undo'), oneForth = useCan('redo');
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const has = useApp((s) => s.selection.length > 0);
  const [input, openFile] = useOpenProject('open-input');
  const leftOpen = useWorkspace((s) => s.leftOpen);
  const stamp = useHasStamp();
  const rightOpen = useWorkspace((s) => s.rightOpen);
  const [ref, step] = useFit<HTMLElement>(6, `${editor} ${stamp}`);

  return (
    <header className={`toolbar${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      <div className="tb-group">
        <Btn title={tip('New project', 'newProject')} onClick={() => A.newProject()} testId="new-project"><FilePlus /></Btn>
        <Btn title={tip('My designs: open one, or a file', 'open')} onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
        <Btn title={tip('Save project', 'save')} onClick={() => void A.saveProject()} testId="save"><Save /></Btn>
        {input}
      </div>
      <div className="tb-group">
        {drawing ? <DrawingSteps /> : <>
          <Btn title={tip(`Undo ${canUndo ? undoLabel ?? '' : ''}`, 'undo')} onClick={undoOne} disabled={!(oneBack ?? canUndo)} testId="undo"><Undo2 /></Btn>
          <Btn title={tip(`Redo ${canRedo ? redoLabel ?? '' : ''}`, 'redo')} onClick={redoOne} disabled={!(oneForth ?? canRedo)} testId="redo"><Redo2 /></Btn>
        </>}
      </div>
      <div className="tb-spacer" />
      {/* Without a stamp there is no picture to edit, so 3D is the only view. */}
      {editor && stamp && <ViewSwitch />}
      <div className="tb-spacer" />
      {editor && (
        <div className="tb-group tb-panels">
          <ViewTools />
          {/* In a narrow window these are in the Layouts menu. */}
          <Btn title={tip(leftOpen ? 'Hide the object list' : 'Show the object list', 'toggleLeft')} onClick={() => setPrefs({ leftOpen: !leftOpen })} active={leftOpen} testId="toggle-left"><ListTree /></Btn>
          <Btn title={tip(rightOpen ? 'Hide the properties panel' : 'Show the properties panel', 'toggleRight')} onClick={() => setPrefs({ rightOpen: !rightOpen })} active={rightOpen} testId="toggle-right"><PanelRight /></Btn>
        </div>
      )}
      <MenuButton className="btn tb-new" title="Open a 3D file, or make something new" menu="Create" testId="new-menu" label={<><Plus size={16} aria-hidden /> <span>Create</span></>} entries={() => solidEntries(openFile)} />
      <MenuButton title="Export" menu="Export" className="tb-btn tb-cta" label={<><Download size={16} /> <span>Export</span></>} testId="export-menu" entries={() => {
        const why = !has && 'Click a part first';
        return [
          { heading: 'For printing' },
          { label: 'Print page', hint: 'Colours, quality and plates in one place', icon: Printer, testId: 'export-print', run: () => goToTab('print') },
          { label: 'Bambu Studio project…', hint: 'Parts placed on plates, ready to slice there', icon: Printer, testId: 'export-bambu', run: () => openPage('export') },
          'separator',
          { heading: 'Shapes only' },
          { label: 'STL: everything you see', hint: 'For any slicer. Fine triangles, within 0.005 mm', icon: Triangle, testId: 'export-stl', run: () => void A.exportStl(false) },
          { label: 'STL: only the selected parts', why, icon: Triangle, testId: 'export-stl-some', run: () => void A.exportStl(true) },
          { label: 'STEP: everything you see', hint: 'For other CAD programs. Exact shapes', icon: Box, testId: 'export-step', run: () => void A.exportStep(false) },
          { label: 'STEP: only the selected parts', why, icon: Box, testId: 'export-step-some', run: () => void A.exportStep(true) },
        ];
      }} />
      <Btn title="Printer, filaments and plates" onClick={() => openPage('printing')} testId="open-printing"><Printer /></Btn>
      <ThemeSwitch />
      <Btn title={tip('Help and keyboard shortcuts', 'help')} onClick={() => useApp.setState({ helpOpen: true })} testId="help"><Keyboard /></Btn>
      <Gear />
    </header>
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
