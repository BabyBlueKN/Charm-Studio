/** The bars around the workspace: the top bar and the tool rail, each with a simple and an all-tools form (W-16a). */
import { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Copy,
  Crosshair,
  Download,
  FilePlus,
  FolderOpen,
  Gauge,
  CircleHelp,
  Group,
  Keyboard,
  Maximize,
  Move,
  Redo2,
  Rotate3d,
  Save,
  Scaling,
  Sparkles,
  Trash,
  Undo2,
  Ungroup,
  Focus,
  Plus,
  Printer,
  PenTool,
  Ruler,
  Sun,
  AlignCenter,
  SlidersHorizontal,
  Box,
  Columns2,
  Moon,
  ListChecks,
  PanelLeft,
  PanelRight,
  SquareDashedMousePointer,
} from 'lucide-react';
import { resolveTheme, setPrefs, useWorkspace, type WorkspaceView } from '../state/workspace';
import { setUiMode, useSimple } from '../state/uiMode';
import { useSystemDark } from './theme';
import { STARTS, useOpenProject, useWelcome } from './Welcome';
import type { RenderMode } from '@charm-studio/render';

const RENDER_MODES: { mode: RenderMode; label: string; hint: string }[] = [
  { mode: 'performance', label: 'Performance', hint: 'Fast: simple lighting, coarser curves' },
  { mode: 'quality', label: 'High-quality CAD', hint: 'Default: smooth curves, filament finishes' },
  { mode: 'photoreal', label: 'Photorealistic', hint: 'Soft shadows, ambient occlusion, refines while still' },
];
const RENDER_ICON: Record<RenderMode, React.ReactNode> = { performance: <Gauge size={18} />, quality: <Sparkles size={18} />, photoreal: <Sun size={18} /> };
import { FEATURE_LABELS, type FeatureKind } from '@charm-studio/document';
import { openSketchDialog } from '../sketch/SketchDialog';
import { isEffectivelyLocked, topLevelSelection, type Axis, type AlignMode } from '@charm-studio/document';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { openPage } from '../state/pages';
import { MirrorIcon } from './icons';
import { showMenu } from './ContextMenu';
import { openAddPanel } from './Library';
import { LayoutMenu } from './LayoutMenu';
import { useKeyLabels } from '../state/keyBindings';
import type { ActionId } from '../state/shortcutRegistry';

function Btn(props: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode; testId?: string; label?: string }) {
  return (
    <button
      type="button"
      className={`tb-btn ${props.active ? 'active' : ''}`}
      title={props.title}
      aria-label={props.label ? undefined : props.title}
      aria-pressed={props.active}
      disabled={props.disabled}
      onClick={props.onClick}
      data-testid={props.testId}
    >
      {props.children}
      {props.label && <span className="tb-label">{props.label}</span>}
    </button>
  );
}

function Menu({ label, title, children, testId, side = 'below', className = 'tb-btn' }: { label: React.ReactNode; title: string; children: (close: () => void) => React.ReactNode; testId?: string; side?: 'below' | 'right'; className?: string }) {
  const [pos, setPos] = useState<React.CSSProperties | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = trigger.current!.getBoundingClientRect();
    // Fixed position from the trigger, so a scrolling rail or the window edge never clips the menu.
    if (side === 'right') setPos({ left: r.right + 8, top: Math.max(8, Math.min(r.top, window.innerHeight - 360)) });
    else if (r.left + 260 > window.innerWidth) setPos({ right: Math.max(8, window.innerWidth - r.right), top: r.bottom + 6 });
    else setPos({ left: r.left, top: r.bottom + 6 });
  };
  return (
    <div className="tb-menu" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setPos(null)} onKeyDown={(e) => e.key === 'Escape' && setPos(null)}>
      <button ref={trigger} type="button" className={`${className}${pos ? ' active' : ''}`} title={title} aria-label={typeof label === 'string' || hasText(label) ? undefined : title} aria-haspopup="menu" aria-expanded={!!pos} onClick={toggle} data-testid={testId}>
        {label}
      </button>
      {pos && (
        <div className="tb-dropdown" role="menu" ref={menuItems} style={pos}>
          {children(() => setPos(null))}
        </div>
      )}
    </div>
  );
}

/** Whether a menu trigger shows words (then its visible text is its accessible name). */
function hasText(n: React.ReactNode): boolean {
  if (typeof n === 'string') return n.trim().length > 0;
  if (Array.isArray(n)) return n.some(hasText);
  if (n && typeof n === 'object' && 'props' in n) return hasText((n as { props: { children?: React.ReactNode } }).props.children);
  return false;
}

/** Menu entries are plain buttons; give them menu item roles (radio items keep theirs). */
function menuItems(el: HTMLDivElement | null): void {
  el?.querySelectorAll('button:not([role])').forEach((b) => b.setAttribute('role', 'menuitem'));
}

const VIEWS: { view: WorkspaceView; label: string; hint: string; plain: string; action: ActionId; icon: React.ReactNode }[] = [
  { view: '3d', label: '3D', hint: '3D model view', plain: 'See the cutter and stamp', action: 'view3d', icon: <Box size={15} /> },
  { view: '2d', label: '2D', hint: '2D artwork view: edit the stamp artwork piece by piece', plain: 'Change the picture on the stamp', action: 'view2d', icon: <SquareDashedMousePointer size={15} /> },
  { view: 'split', label: 'Split', hint: '2D artwork and 3D model side by side', plain: 'The picture next to the cutter and stamp', action: 'viewSplit', icon: <Columns2 size={15} /> },
];

const AXES: Axis[] = [0, 1, 2];
const MODES: AlignMode[] = ['min', 'center', 'max'];

/** Simple or all tools. Going back to simple also ends what only all tools can end. */
function ModeSwitch() {
  const simple = useSimple();
  return (
    <button type="button" role="switch" aria-checked={!simple} className="mode-switch" data-testid="mode-switch"
      title={simple ? 'Show every modelling tool and setting. Your design stays the same.' : 'Show only what you need for a cookie cutter. Your design stays the same.'}
      onClick={() => {
        if (!simple) {
          useApp.setState({ tool: 'select', detailOpen: false });
          if (useApp.getState().renderMode === 'photoreal') A.setRenderMode('quality');
        }
        setUiMode(simple ? 'full' : 'simple');
      }}>
      <span className="switch-track" aria-hidden="true" /> All tools
    </button>
  );
}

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

export function Toolbar() {
  return useSimple() ? <SimpleToolbar /> : <FullToolbar />;
}

/** The top bar for everyone: words on the buttons, and one main action, which changes with the design. */
function SimpleToolbar() {
  const { tip } = useKeyLabels();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const empty = useApp((s) => s.project.rootIds.length === 0);
  const welcome = useWelcome();
  const [input, openProject] = useOpenProject('open-input');
  return (
    <header className="toolbar simple" role="toolbar" aria-label="Main toolbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <ProjectName />
      </div>
      <div className="tb-group">
        <Btn title={tip('Start a new project', 'newProject')} label="New" onClick={A.newProject} testId="new-project"><FilePlus /></Btn>
        <Btn title={tip('Open a project you saved', 'open')} label="Open" onClick={openProject} testId="open"><FolderOpen /></Btn>
        <Btn title={tip('Save the project as a file', 'save')} label="Save" onClick={() => void A.saveProject()} testId="save"><Save /></Btn>
        {input}
      </div>
      <div className="tb-group">
        <Btn title={tip(canUndo ? `Undo: ${undoLabel ?? ''}` : 'Nothing to undo', 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 /></Btn>
        <Btn title={tip(canRedo ? `Redo: ${redoLabel ?? ''}` : 'Nothing to redo', 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 /></Btn>
      </div>
      <div className="tb-spacer" />
      {/* Switching views changes nothing on the welcome screen. */}
      {!welcome && <ViewSwitch />}
      <div className="tb-spacer" />
      <Btn title={tip('Help', 'help')} label="Help" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><CircleHelp /></Btn>
      <ModeSwitch />
      <button type="button" className={`btn tb-main${empty && !welcome ? ' btn-primary' : ''}`} data-testid="new-menu" aria-haspopup="menu" title="Make a cookie cutter, or add something to this project"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          showMenu(r.left, r.bottom + 4, 'Create', [
            ...STARTS.map((s) => ({ label: s.title, testId: s.id === 'shape' ? 'open-studio' : s.id === 'name' ? 'add-text' : `create-${s.id}`, run: s.run })),
            'separator',
            { label: 'Add something to this project', testId: 'new-shape', run: openAddPanel },
          ]);
        }}>
        <Plus aria-hidden /> Create
      </button>
      {!empty && (
        <button type="button" className="btn btn-primary tb-main" title="Choose your printer and save a file for it" data-testid="export-menu" onClick={() => openPage('export')}>
          <Download aria-hidden /> Save for printing
        </button>
      )}
    </header>
  );
}

function FullToolbar() {
  const { tip } = useKeyLabels();
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const has = useApp((s) => s.selection.length > 0);
  const renderMode = useApp((s) => s.renderMode);
  const detailOpen = useApp((s) => s.detailOpen);
  const dirty = useApp((s) => s.dirty);
  const [input, openProject] = useOpenProject('open-input');
  const leftOpen = useWorkspace((s) => s.leftOpen);
  const flowOpen = useWorkspace((s) => s.flowOpen);
  const rightOpen = useWorkspace((s) => s.rightOpen);
  const theme = useWorkspace((s) => s.theme);
  const dark = resolveTheme(theme, useSystemDark()) === 'dark';

  return (
    <header className="toolbar" role="toolbar" aria-label="Main toolbar">
      <Btn title={tip(leftOpen ? 'Hide the left panel' : 'Show the left panel (create and objects)', 'toggleLeft')} onClick={() => setPrefs({ leftOpen: !leftOpen })} active={leftOpen} testId="toggle-left"><PanelLeft size={17} /></Btn>
      <Btn title={flowOpen ? 'Hide the cookie cutter steps' : 'Show the cookie cutter steps (Start, Artwork, Cutter, Check, Export)'} onClick={() => setPrefs({ flowOpen: !flowOpen })} active={flowOpen} testId="toggle-flow"><ListChecks size={17} /></Btn>
      <div className="brand">
        <span className="brand-mark" aria-hidden="true" />
        <ProjectName />
        {dirty && <span className="dirty-dot" title="Unsaved changes (autosaved locally)" />}
      </div>

      <div className="tb-group">
        <Btn title={tip('New project', 'newProject')} onClick={A.newProject}><FilePlus size={17} /></Btn>
        <Btn title={tip('Open project…', 'open')} onClick={openProject} testId="open"><FolderOpen size={17} /></Btn>
        <Btn title={tip('Save project', 'save')} onClick={() => void A.saveProject()} testId="save"><Save size={17} /></Btn>
        {input}
      </div>

      <div className="tb-group">
        <Btn title={tip(`Undo ${undoLabel ?? ''}`, 'undo')} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 size={17} /></Btn>
        <Btn title={tip(`Redo ${redoLabel ?? ''}`, 'redo')} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 size={17} /></Btn>
      </div>

      <div className="tb-spacer" />

      <div className="tb-group tb-create">
        <button type="button" className="btn btn-primary tb-new" data-testid="new-menu" aria-haspopup="menu" title="Create a cookie cutter, text or a shape"
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            showMenu(r.left, r.bottom + 4, 'Create', [
              { label: 'Cookie cutter… (shape, picture or name)', testId: 'open-studio', run: () => openPage('studio') },
              { label: 'Text… (3D letters or a text stamp)', testId: 'add-text', run: () => openPage('text') },
              { label: 'Shape or stamp artwork…', testId: 'new-shape', run: openAddPanel },
            ]);
          }}>
          <Plus size={16} aria-hidden /> Create
        </button>
      </div>

      <div className="tb-spacer" />

      <ViewSwitch />

      <div className="tb-group">
        <LayoutMenu />
        <Menu title="View" label={<Maximize size={17} />}>
          {(close) => (
            <>
              <button type="button" className="menu-btn" onClick={() => { A.fitAll(); close(); }}>{tip('Fit all', 'fitAll')}</button>
              <button type="button" className="menu-btn" onClick={() => { A.fitSelection(); close(); }}>{tip('Fit selection', 'fit')}</button>
              <div className="menu-sep" />
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([0, 0, 1]); close(); }}>{tip('Top', 'viewTop')}</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([0, -1, 0]); close(); }}>{tip('Front', 'viewFront')}</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([1, 0, 0]); close(); }}>{tip('Right', 'viewRight')}</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([1, -1.4, 1]); close(); }}>{tip('Isometric', 'viewIso')}</button>
            </>
          )}
        </Menu>
        <Menu title={`Rendering: ${RENDER_MODES.find((m) => m.mode === renderMode)!.label}`} label={RENDER_ICON[renderMode]} testId="render-mode">
          {(close) => (
            <>
              {RENDER_MODES.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  role="menuitemradio"
                  aria-checked={renderMode === m.mode}
                  className={`menu-btn${renderMode === m.mode ? ' active' : ''}`}
                  title={m.hint}
                  data-testid={`render-${m.mode}`}
                  onClick={() => { A.setRenderMode(m.mode); close(); }}
                >
                  {RENDER_ICON[m.mode]} {m.label}
                </button>
              ))}
            </>
          )}
        </Menu>
        <Btn title="Detail level: what the view shows (dimensions, grid, arrows…)" onClick={() => useApp.setState((s) => ({ detailOpen: !s.detailOpen }))} testId="detail-level" active={detailOpen}><SlidersHorizontal size={17} /></Btn>
        <Btn title="Printer, filaments and plates" onClick={() => openPage('printing')} testId="open-printing" label="Printer"><Printer size={17} /></Btn>
        <Btn title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'} onClick={() => setPrefs({ theme: dark ? 'light' : 'dark' })} testId="theme-toggle" active={dark}>{dark ? <Sun size={17} /> : <Moon size={17} />}</Btn>
        <Btn title={tip('Help and keyboard shortcuts', 'help')} onClick={() => useApp.setState({ helpOpen: true })} testId="help"><Keyboard size={17} /></Btn>
        <ModeSwitch />
        <Menu title="Export" className="tb-btn tb-cta" label={<><Download size={16} /> <span>Export</span></>} testId="export-menu">
          {(close) => (
            <>
              <button type="button" className="menu-btn" data-testid="export-bambu" onClick={() => { openPage('export'); close(); }}>Bambu Studio project (.3mf)…</button>
              <div className="menu-sep" />
              <button type="button" className="menu-btn" data-testid="export-stl" onClick={() => { void A.exportStl(false); close(); }}>STL — all visible solids</button>
              <button type="button" className="menu-btn" disabled={!has} onClick={() => { void A.exportStl(true); close(); }}>STL — selection</button>
              <button type="button" className="menu-btn" data-testid="export-step" onClick={() => { void A.exportStep(false); close(); }}>STEP — all visible solids</button>
              <button type="button" className="menu-btn" disabled={!has} onClick={() => { void A.exportStep(true); close(); }}>STEP — selection</button>
              <div className="menu-note">STL uses a manufacturing tessellation (≤ 0.005 mm chordal deviation). STEP is exact.</div>
            </>
          )}
        </Menu>
      </div>
      <Btn title={tip(rightOpen ? 'Hide the properties panel' : 'Show the properties panel', 'toggleRight')} onClick={() => setPrefs({ rightOpen: !rightOpen })} active={rightOpen} testId="toggle-right"><PanelRight size={17} /></Btn>
    </header>
  );
}

/** Modelling tools, in a rail down the left side. */
export function ToolRail() {
  const simple = useSimple();
  const { key, tip } = useKeyLabels();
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
  const featureTarget = useApp((s) => {
    const roots = topLevelSelection(s.project, s.selection);
    return roots.length === 1 && !isEffectivelyLocked(s.project, roots[0]!);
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
      <Btn title={tip('Duplicate', 'duplicate')} onClick={A.duplicateSelection} disabled={!canEdit}><Copy size={18} /></Btn>
      <Btn title={tip('Delete', 'delete')} onClick={A.deleteSelection} disabled={!canEdit} testId="delete"><Trash size={18} /></Btn>
      <span className="rail-sep" />
      <Menu title="Combine: group, ungroup, solid or hole" side="right" className="tb-btn has-flyout" label={<Group size={18} />} testId="combine-menu">
        {(close) => (
          <div className="rail-flyout">
            <div className="menu-head">Combine</div>
            <button type="button" className="menu-btn menu-row" disabled={editable < 2} data-testid="group" onClick={() => { void A.groupSelection(); close(); }}><Group size={15} /> Group <small>holes are subtracted</small>{key('group') && <kbd>{key('group')}</kbd>}</button>
            <button type="button" className="menu-btn menu-row" disabled={!canEdit} data-testid="ungroup" onClick={() => { A.ungroupSelection(); close(); }}><Ungroup size={15} /> Ungroup {key('ungroup') && <kbd>{key('ungroup')}</kbd>}</button>
            <div className="menu-sep" />
            <button type="button" className="menu-btn menu-row" disabled={!canEdit} data-testid="solid" onClick={() => { A.setRole('solid'); close(); }}><span className="swatch swatch-solid" /> Make solid {key('solid') && <kbd>{key('solid')}</kbd>}</button>
            <button type="button" className="menu-btn menu-row" disabled={!canEdit} data-testid="hole" onClick={() => { A.setRole('hole'); close(); }}><span className="swatch swatch-hole" /> Make hole {key('hole') && <kbd>{key('hole')}</kbd>}</button>
          </div>
        )}
      </Menu>
      <Menu title="Arrange: align, distribute, mirror, drop to plate" side="right" className="tb-btn has-flyout" label={<AlignCenter size={18} />} testId="align-menu">
        {(close) => (
          <div className="align-grid">
            {AXES.map((ax) => (
              <div key={ax} className="align-row">
                <span className="align-axis">{'XYZ'[ax]}</span>
                {MODES.map((m) => (
                  <button key={m} type="button" className="menu-btn" disabled={editable < 2} onClick={() => { void A.alignSelection(ax, m); close(); }}>
                    {m === 'min' ? 'Min' : m === 'center' ? 'Centre' : 'Max'}
                  </button>
                ))}
                <button type="button" className="menu-btn" disabled={editable < 3} onClick={() => { void A.distributeSelection(ax); close(); }}>Distribute</button>
              </div>
            ))}
            <div className="menu-sep" />
            <div className="menu-note">To a reference object (select it last):</div>
            {AXES.map((ax) => (
              <div key={`k${ax}`} className="align-row">
                <span className="align-axis">{'XYZ'[ax]}</span>
                {MODES.map((m) => (
                  <button key={m} type="button" className="menu-btn" disabled={editable < 2} onClick={() => { void A.alignToKey(ax, m); close(); }}>
                    {m === 'min' ? 'Min' : m === 'center' ? 'Centre' : 'Max'}
                  </button>
                ))}
              </div>
            ))}
            <div className="menu-sep" />
            <div className="align-row">
              <span className="menu-note">Mirror</span>
              {AXES.map((ax) => (
                <button key={`m${ax}`} type="button" className="menu-btn" title={`Mirror across ${'XYZ'[ax]}`} disabled={!canEdit} onClick={() => { void A.mirrorSelection(ax); close(); }}>
                  <MirrorIcon axis={'XYZ'[ax] as 'X' | 'Y' | 'Z'} /> {'XYZ'[ax]}
                </button>
              ))}
            </div>
            <div className="menu-sep" />
            <button type="button" className="menu-btn menu-row" disabled={!canEdit} data-testid="drop" onClick={() => { void A.dropSelection(); close(); }}><ArrowDownToLine size={15} /> Drop to build plate {key('drop') && <kbd>{key('drop')}</kbd>}</button>
          </div>
        )}
      </Menu>
      <Menu title="Build: sketch, loft, sweep, fillet, chamfer, shell, patterns" side="right" className="tb-btn has-flyout" label={<PenTool size={18} />} testId="build-menu">
        {(close) => (
          <div className="rail-flyout">
            <div className="menu-head">Sketch</div>
            <button type="button" className="menu-btn menu-row" data-testid="new-sketch" onClick={() => { openSketchDialog('sketch'); close(); }}>New sketch (extrude or revolve)…</button>
            <button type="button" className="menu-btn menu-row" data-testid="new-loft" onClick={() => { openSketchDialog('loft'); close(); }}>Loft through sections…</button>
            <button type="button" className="menu-btn menu-row" data-testid="new-sweep" onClick={() => { openSketchDialog('sweep'); close(); }}>Sweep along a path…</button>
            <div className="menu-note">Sketches sit on the current workplane.</div>
            <div className="menu-sep" />
            <div className="menu-head">Modify the selected object</div>
            {(['fillet', 'chamfer', 'shell', 'linearPattern', 'circularPattern'] as FeatureKind[]).map((k) => (
              <button key={k} type="button" className="menu-btn menu-row" disabled={!featureTarget} data-testid={`add-${k}`} onClick={() => { A.addFeature(k); close(); }}>{FEATURE_LABELS[k]}</button>
            ))}
            <div className="menu-note">{featureTarget ? 'Adds a step to the object’s feature history; edit it in the properties panel.' : 'Select one unlocked object first.'}</div>
          </div>
        )}
      </Menu>
      <span className="rail-sep" />
      <Btn title={`${tip('Measure', 'measure')} — click two faces for the exact distance and angle`} onClick={A.toggleMeasure} active={tool === 'measure'} testId="measure-tool"><Ruler size={18} /></Btn>
      <Btn title={`${tip('Workplane', 'workplane')} — click a face to model on it`} onClick={() => A.setTool(tool === 'workplane' ? 'select' : 'workplane')} active={tool === 'workplane'}><Crosshair size={18} /></Btn>
      <Btn title={`${tip('Place on face', 'placeOnFace')} — move the selected object onto a face`} onClick={() => A.setTool(tool === 'placeOnFace' ? 'select' : 'placeOnFace')} active={tool === 'placeOnFace'} disabled={!canEdit}><Focus size={18} /></Btn>
    </nav>
  );
}
