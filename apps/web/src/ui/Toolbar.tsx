/** The bars around the workspace: the top bar of each tab and the tool rail (W-16a, W-20a). */
import {
  Box, ChevronDown, CircleHelp, Columns2, Copy, Crosshair, Download, FilePlus, Focus, FolderOpen, Keyboard, Layers2, ListChecks, Moon, Move, PanelLeft, PanelRight,
  PenTool, Plus, Printer, Redo2, Rotate3d, Ruler, Save, Scaling, Settings, Spline, SquareDashedMousePointer, Sun, Trash, Triangle, Undo2,
} from 'lucide-react';
import { isEffectivelyLocked, topLevelSelection } from '@charm-studio/document';
import { openSketchDialog } from '../sketch/SketchDialog';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { keyLabel, useKeyLabels } from '../state/keyBindings';
import { openPage } from '../state/pages';
import { openSettings } from '../state/settingsUi';
import type { ActionId } from '../state/shortcutRegistry';
import { useAppTab, useSimple } from '../state/uiMode';
import { resolveTheme, setPrefs, useWorkspace, type WorkspaceView } from '../state/workspace';
import { AppTabs } from './AppTabs';
import { Btn } from './BarControls';
import { MenuButton } from './ContextMenu';
import { createEntries } from './partMenus';
import { HiddenTools, HiddenViewTools } from './Ribbon';
import { useSystemDark } from './theme';
import { fitClass, useFit } from './useFit';
import { useOpenProject, useWelcome } from './Welcome';

const VIEWS: { view: WorkspaceView; label: string; hint: string; plain: string; action: ActionId; icon: React.ReactNode }[] = [
  { view: '3d', label: '3D', hint: '3D model view', plain: 'See the cutter and stamp', action: 'view3d', icon: <Box size={15} /> },
  { view: '2d', label: '2D', hint: '2D artwork view: edit the stamp artwork piece by piece', plain: 'Change the picture on the stamp', action: 'view2d', icon: <SquareDashedMousePointer size={15} /> },
  { view: 'split', label: 'Split', hint: '2D artwork and 3D model side by side', plain: 'The picture next to the cutter and stamp', action: 'viewSplit', icon: <Columns2 size={15} /> },
];

function ProjectName() {
  const projectName = useApp((s) => s.project.name);
  return (
    <input
      className="project-name"
      aria-label="Project name"
      title="Project name: click to change it"
      defaultValue={projectName}
      key={projectName}
      onBlur={(e) => A.renameProject(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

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

export function Toolbar() {
  return useSimple() ? <SimpleToolbar /> : <FullToolbar />;
}

/**
 * The Cookie Cutter tab's bar: words on the buttons, and one main action, which changes with the
 * design. Where it does not fit, the pictures go first, then New, Open and Save share one button.
 */
function SimpleToolbar() {
  const { tip } = useKeyLabels();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const welcome = useWelcome();
  const handles = useAppTab() === 'handles';
  const [input] = useOpenProject('open-input');
  const [ref, step] = useFit<HTMLElement>(3, `${empty} ${welcome} ${handles}`);
  const newTitle = tip('Start a new project', 'newProject'), openTitle = tip('Open one of your designs, or a file', 'open'), saveTitle = tip('Save the project as a file', 'save');
  return (
    <header className={`toolbar simple${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      <div className="brand"><ProjectName /></div>
      <div className="tb-group">
        {step < 2 ? (
          <>
            <Btn title={newTitle} label="New" onClick={A.newProject} testId="new-project"><FilePlus /></Btn>
            <Btn title={openTitle} label="My designs" onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
            <Btn title={saveTitle} label="Save" onClick={() => void A.saveProject()} testId="save"><Save /></Btn>
          </>
        ) : (
          <MenuButton title="New, open or save a project" menu="File" label={<>File <ChevronDown /></>} testId="project-menu" entries={() => [
            { label: 'New', hint: 'This design stays in My designs', icon: FilePlus, keys: keyLabel('newProject'), testId: 'new-project', run: () => void A.newProject() },
            { label: 'My designs', hint: 'Open one again, or a file', icon: FolderOpen, keys: keyLabel('open'), testId: 'open', run: () => openPage('designs') },
            { label: 'Save', hint: 'As a file, to keep a copy or move it', icon: Save, keys: keyLabel('save'), testId: 'save', run: () => void A.saveProject() },
          ]} />
        )}
        {input}
      </div>
      <div className="tb-group">
        <Btn title={tip(canUndo ? `Undo: ${undoLabel ?? ''}` : 'Nothing to undo', 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 /></Btn>
        <Btn title={tip(canRedo ? `Redo: ${redoLabel ?? ''}` : 'Nothing to redo', 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 /></Btn>
      </div>
      <div className="tb-spacer" />
      {/* Switching views changes nothing where no design is shown. */}
      {!welcome && !handles && <ViewSwitch />}
      <div className="tb-spacer" />
      <MenuButton className={`btn tb-main${empty && !welcome ? ' btn-primary' : ''}`} title="Make a cookie cutter, or add something to this project" menu="Create" testId="new-menu" label={<><Plus aria-hidden /> Create</>} entries={createEntries} />
      {!empty && (
        <button type="button" className="btn btn-primary tb-main" title="Choose your printer and save a file for it" data-testid="export-menu" onClick={() => openPage('export')}>
          <Download aria-hidden /> Save for printing
        </button>
      )}
      <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
      <Gear />
    </header>
  );
}

/** The bar of the Sketch and 3D Editor tabs; the modelling tools are in the ribbon below it. */
function FullToolbar() {
  const { tip } = useKeyLabels();
  const editor = useAppTab() === 'editor';
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const has = useApp((s) => s.selection.length > 0);
  const dirty = useApp((s) => s.dirty);
  const [input] = useOpenProject('open-input');
  const leftOpen = useWorkspace((s) => s.leftOpen);
  const flowOpen = useWorkspace((s) => s.flowOpen);
  const rightOpen = useWorkspace((s) => s.rightOpen);
  const theme = useWorkspace((s) => s.theme);
  const dark = resolveTheme(theme, useSystemDark()) === 'dark';
  const [ref, step] = useFit<HTMLElement>(3, `${editor} ${dirty}`);

  return (
    <header className={`toolbar${fitClass(step)}`} role="toolbar" aria-label="Main toolbar" ref={ref}>
      <span className="brand-mark" aria-hidden="true" />
      <AppTabs />
      <div className="brand">
        <ProjectName />
        {dirty && <span className="dirty-dot" title="Unsaved changes (autosaved locally)" />}
      </div>
      <div className="tb-group">
        <Btn title={tip('New project', 'newProject')} onClick={A.newProject} testId="new-project"><FilePlus /></Btn>
        <Btn title={tip('My designs: open one, or a file', 'open')} onClick={() => openPage('designs')} testId="open"><FolderOpen /></Btn>
        <Btn title={tip('Save project', 'save')} onClick={() => void A.saveProject()} testId="save"><Save /></Btn>
        {input}
      </div>
      <div className="tb-group">
        <Btn title={tip(`Undo ${undoLabel ?? ''}`, 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 /></Btn>
        <Btn title={tip(`Redo ${redoLabel ?? ''}`, 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 /></Btn>
      </div>
      <div className="tb-spacer" />
      {editor && <ViewSwitch />}
      <div className="tb-spacer" />
      {editor && (
        <div className="tb-group tb-panels">
          <HiddenViewTools />
          {/* In a narrow window these are in the Layouts menu. */}
          <Btn title={tip(leftOpen ? 'Hide the left panel' : 'Show the left panel (create and objects)', 'toggleLeft')} onClick={() => setPrefs({ leftOpen: !leftOpen })} active={leftOpen} testId="toggle-left"><PanelLeft /></Btn>
          <Btn title={flowOpen ? 'Hide the cookie cutter steps' : 'Show the cookie cutter steps (Start, Artwork, Cutter, Check, Export)'} onClick={() => setPrefs({ flowOpen: !flowOpen })} active={flowOpen} testId="toggle-flow"><ListChecks /></Btn>
          <Btn title={tip(rightOpen ? 'Hide the properties panel' : 'Show the properties panel', 'toggleRight')} onClick={() => setPrefs({ rightOpen: !rightOpen })} active={rightOpen} testId="toggle-right"><PanelRight /></Btn>
        </div>
      )}
      <MenuButton className="btn tb-new" title="Make a cookie cutter, or add something to this project" menu="Create" testId="new-menu" label={<><Plus size={16} aria-hidden /> Create</>} entries={createEntries} />
      <MenuButton title="Export" menu="Export" className="tb-btn tb-cta" label={<><Download size={16} /> <span>Export</span></>} testId="export-menu" entries={() => {
        const why = !has && 'Click a part first';
        return [
          { heading: 'For printing' },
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
      <Btn title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'} onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })} testId="theme-toggle" active={dark}>{dark ? <Sun /> : <Moon />}</Btn>
      <Btn title={tip('Help and keyboard shortcuts', 'help')} onClick={() => useApp.setState({ helpOpen: true })} testId="help"><Keyboard /></Btn>
      <Gear />
    </header>
  );
}

/** Modelling tools, in a rail down the left side. */
export function ToolRail() {
  const simple = useSimple();
  const { tip } = useKeyLabels();
  const selection = useApp((s) => s.selection);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const tool = useApp((s) => s.tool);
  const has = selection.length > 0;
  const editable = useApp((s) => s.selection.filter((id) => s.project.nodes[id] && !isEffectivelyLocked(s.project, id)).length);
  const canEdit = editable > 0;
  const resizable = useApp((s) => {
    const roots = topLevelSelection(s.project, s.selection);
    return roots.length === 1 && s.project.nodes[roots[0]!]?.kind === 'primitive' && !isEffectivelyLocked(s.project, roots[0]!);
  });
  // The viewport shows the Move gizmo when Resize does not apply; the buttons say so too.
  const effectiveMode = gizmoMode === 'scale' && has && !resizable ? 'translate' : gizmoMode;
  if (simple) {
    const pick = 'Click a part first';
    return (
      <nav className="tool-rail simple" role="toolbar" aria-orientation="vertical" aria-label="Tools" data-testid="tool-rail">
        <Btn title={tip('Move: drag the arrows', 'move')} label="Move" onClick={() => useApp.setState({ gizmoMode: 'translate', tool: 'select' })} active={effectiveMode === 'translate'} testId="tool-move"><Move /></Btn>
        <Btn title={tip('Turn: drag the rings', 'rotate')} label="Turn" onClick={() => useApp.setState({ gizmoMode: 'rotate', tool: 'select' })} active={effectiveMode === 'rotate'} testId="tool-turn"><Rotate3d /></Btn>
        <Btn title={has && !resizable ? 'Change the size of this part in the panel on the right' : tip('Resize: drag the handles', 'resize')} label="Resize" onClick={() => useApp.setState({ gizmoMode: 'scale', tool: 'select' })} active={effectiveMode === 'scale'} disabled={has && !resizable} testId="tool-resize"><Scaling /></Btn>
        <span className="rail-sep" />
        <Btn title={canEdit ? tip('Make a copy', 'duplicate') : pick} label="Copy" onClick={A.duplicateSelection} disabled={!canEdit} testId="tool-copy"><Copy /></Btn>
        <Btn title={canEdit ? tip('Delete. Undo brings it back', 'delete') : pick} label="Delete" onClick={A.deleteSelection} disabled={!canEdit} testId="delete"><Trash /></Btn>
      </nav>
    );
  }
  return (
    <nav className="tool-rail" role="toolbar" aria-orientation="vertical" aria-label="Modelling tools" data-testid="tool-rail">
      <Btn title={tip('Move', 'move')} onClick={() => useApp.setState({ gizmoMode: 'translate', tool: 'select' })} active={effectiveMode === 'translate'}><Move size={18} /></Btn>
      <Btn title={tip('Rotate', 'rotate')} onClick={() => useApp.setState({ gizmoMode: 'rotate', tool: 'select' })} active={effectiveMode === 'rotate'}><Rotate3d size={18} /></Btn>
      <Btn
        title={`${tip('Resize', 'resize')} — ${resizable ? "changes the object's dimensions" : 'select a single unlocked shape; groups cannot be resized yet'}`}
        onClick={() => useApp.setState({ gizmoMode: 'scale', tool: 'select' })}
        active={effectiveMode === 'scale'}
        disabled={has && !resizable}
      >
        <Scaling size={18} />
      </Btn>
      <span className="rail-sep" />
      <Btn title={tip('Copy', 'duplicate')} onClick={A.duplicateSelection} disabled={!canEdit}><Copy size={18} /></Btn>
      <Btn title={tip('Delete', 'delete')} onClick={A.deleteSelection} disabled={!canEdit} testId="delete"><Trash size={18} /></Btn>
      <span className="rail-sep" />
      <HiddenTools />
      <MenuButton title="Build a part from a sketch" menu="Build from a sketch" side="right" className="tb-btn has-flyout" words={false} label={<PenTool size={18} />} testId="build-menu" entries={() => [
        { heading: 'Build from a sketch' },
        { label: 'New sketch…', hint: 'Draw an outline, then pull it up or spin it round', icon: PenTool, testId: 'new-sketch', run: () => openSketchDialog('sketch') },
        { label: 'Loft…', hint: 'Join outlines at different heights', icon: Layers2, testId: 'new-loft', run: () => openSketchDialog('loft') },
        { label: 'Sweep…', hint: 'Pull an outline along a path', icon: Spline, testId: 'new-sweep', run: () => openSketchDialog('sweep') },
      ]} />
      <span className="rail-sep" />
      <Btn title={`${tip('Measure', 'measure')} — click two faces for the exact distance and angle`} onClick={A.toggleMeasure} active={tool === 'measure'} testId="measure-tool"><Ruler size={18} /></Btn>
      <Btn title={`${tip('Workplane', 'workplane')} — click a face to model on it`} onClick={() => A.setTool(tool === 'workplane' ? 'select' : 'workplane')} active={tool === 'workplane'}><Crosshair size={18} /></Btn>
      <Btn title={`${tip('Place on face', 'placeOnFace')} — move the selected object onto a face`} onClick={() => A.setTool(tool === 'placeOnFace' ? 'select' : 'placeOnFace')} active={tool === 'placeOnFace'} disabled={!canEdit}><Focus size={18} /></Btn>
    </nav>
  );
}
