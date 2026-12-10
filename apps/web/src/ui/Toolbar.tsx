import { useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Copy,
  Crosshair,
  Download,
  FilePlus,
  FolderOpen,
  Gauge,
  ImagePlus,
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
  Type,
  Printer,
  PenTool,
  Ruler,
  Wrench,
  Sun,
} from 'lucide-react';
import type { RenderMode } from '@webcad/render';

const RENDER_MODES: { mode: RenderMode; label: string; hint: string }[] = [
  { mode: 'performance', label: 'Performance', hint: 'Fast: simple lighting, coarser curves' },
  { mode: 'quality', label: 'High-quality CAD', hint: 'Default: smooth curves, filament finishes' },
  { mode: 'photoreal', label: 'Photorealistic', hint: 'Soft shadows, ambient occlusion, refines while still' },
];
const RENDER_ICON: Record<RenderMode, React.ReactNode> = { performance: <Gauge size={18} />, quality: <Sparkles size={18} />, photoreal: <Sun size={18} /> };
import { FEATURE_LABELS, type FeatureKind } from '@webcad/document';
import { openSketchDialog } from '../sketch/SketchDialog';
import { isEffectivelyLocked, topLevelSelection, type Axis, type AlignMode } from '@webcad/document';
import { useApp } from '../state/app';
import * as A from '../state/actions';
import { usePrinting } from '../printing/printing';
import { MirrorIcon } from './icons';

function Btn(props: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode; testId?: string; label?: string }) {
  return (
    <button
      type="button"
      className={`tb-btn ${props.active ? 'active' : ''}`}
      title={props.title}
      aria-label={props.title}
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

function Menu({ label, title, children, testId }: { label: React.ReactNode; title: string; children: (close: () => void) => React.ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="tb-menu" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button type="button" className="tb-btn" title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid={testId}>
        {label}
      </button>
      {open && (
        <div className="tb-dropdown" role="menu" ref={menuItems}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Menu entries are plain buttons; give them menu item roles (radio items keep theirs). */
function menuItems(el: HTMLDivElement | null): void {
  el?.querySelectorAll('button:not([role])').forEach((b) => b.setAttribute('role', 'menuitem'));
}

const AXES: Axis[] = [0, 1, 2];
const MODES: AlignMode[] = ['min', 'center', 'max'];

export function Toolbar() {
  const canUndo = useApp((s) => s.canUndo);
  const canRedo = useApp((s) => s.canRedo);
  const undoLabel = useApp((s) => s.undoLabel);
  const redoLabel = useApp((s) => s.redoLabel);
  const selection = useApp((s) => s.selection);
  const gizmoMode = useApp((s) => s.gizmoMode);
  const tool = useApp((s) => s.tool);
  const renderMode = useApp((s) => s.renderMode);
  const projectName = useApp((s) => s.project.name);
  const dirty = useApp((s) => s.dirty);
  const fileInput = useRef<HTMLInputElement>(null);
  const has = selection.length > 0;
  // Editing controls follow the same rule as the commands: locked objects (or children of locked
  // groups) cannot be changed.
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

  return (
    <header className="toolbar" role="toolbar" aria-label="Main toolbar">
      <div className="brand" title="Web CAD">
        <span className="brand-mark" />
        <input
          className="project-name"
          aria-label="Project name"
          defaultValue={projectName}
          key={projectName}
          onBlur={(e) => A.renameProject(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
        {dirty && <span className="dirty-dot" title="Unsaved changes (autosaved locally)" />}
      </div>

      <div className="tb-group">
        <Btn title="New project" onClick={A.newProject}><FilePlus size={18} /></Btn>
        <Btn title="Open project… (Ctrl+O)" onClick={() => fileInput.current?.click()} testId="open"><FolderOpen size={18} /></Btn>
        <Btn title="Save project (Ctrl+S)" onClick={() => void A.saveProject()} testId="save"><Save size={18} /></Btn>
        <input
          ref={fileInput}
          type="file"
          accept=".wcad,application/json"
          hidden
          data-testid="open-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void A.openProjectFile(f);
            e.target.value = '';
          }}
        />
      </div>

      <div className="tb-group">
        <Btn title={`Undo ${undoLabel ?? ''} (Ctrl+Z)`} onClick={A.undo} disabled={!canUndo} testId="undo"><Undo2 size={18} /></Btn>
        <Btn title={`Redo ${redoLabel ?? ''} (Ctrl+Y)`} onClick={A.redo} disabled={!canRedo} testId="redo"><Redo2 size={18} /></Btn>
      </div>

      <div className="tb-group">
        <Btn title="Move (M)" onClick={() => useApp.setState({ gizmoMode: 'translate', tool: 'select' })} active={effectiveMode === 'translate'}><Move size={18} /></Btn>
        <Btn title="Rotate (R)" onClick={() => useApp.setState({ gizmoMode: 'rotate', tool: 'select' })} active={effectiveMode === 'rotate'}><Rotate3d size={18} /></Btn>
        <Btn
          title={resizable ? "Resize (E) — changes the object's dimensions" : 'Resize (E) — select a single unlocked shape; groups cannot be resized yet'}
          onClick={() => useApp.setState({ gizmoMode: 'scale', tool: 'select' })}
          active={effectiveMode === 'scale'}
          disabled={has && !resizable}
        >
          <Scaling size={18} />
        </Btn>
      </div>

      <div className="tb-group">
        <Btn title="Group (Ctrl+G) — holes are subtracted" onClick={() => void A.groupSelection()} disabled={editable < 2} testId="group" label="Group"><Group size={18} /></Btn>
        <Btn title="Ungroup (Ctrl+Shift+G)" onClick={A.ungroupSelection} disabled={!canEdit}><Ungroup size={18} /></Btn>
        <Btn title="Make solid (S)" onClick={() => A.setRole('solid')} disabled={!canEdit} testId="solid" label="Solid"><span className="swatch swatch-solid" /></Btn>
        <Btn title="Make hole (H)" onClick={() => A.setRole('hole')} disabled={!canEdit} testId="hole" label="Hole"><span className="swatch swatch-hole" /></Btn>
      </div>

      <div className="tb-group">
        <Menu title="Align" label={<span className="tb-text">Align ▾</span>} testId="align-menu">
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
            </div>
          )}
        </Menu>
        <Btn title="Mirror across X" onClick={() => void A.mirrorSelection(0)} disabled={!canEdit}><MirrorIcon axis="X" /></Btn>
        <Btn title="Mirror across Y" onClick={() => void A.mirrorSelection(1)} disabled={!canEdit}><MirrorIcon axis="Y" /></Btn>
        <Btn title="Mirror across Z" onClick={() => void A.mirrorSelection(2)} disabled={!canEdit}><MirrorIcon axis="Z" /></Btn>
        <Btn title="Drop to build plate (D)" onClick={() => void A.dropSelection()} disabled={!canEdit} testId="drop"><ArrowDownToLine size={18} /></Btn>
        <Btn title="Duplicate (Ctrl+D)" onClick={A.duplicateSelection} disabled={!canEdit}><Copy size={18} /></Btn>
        <Btn title="Delete (Del)" onClick={A.deleteSelection} disabled={!canEdit} testId="delete"><Trash size={18} /></Btn>
      </div>

      <div className="tb-group">
        <Menu title="Sketch, loft and sweep" label={<span className="tb-text"><PenTool size={16} /> Sketch ▾</span>} testId="sketch-menu">
          {(close) => (
            <>
              <button type="button" className="menu-btn" data-testid="new-sketch" onClick={() => { openSketchDialog('sketch'); close(); }}>New sketch (extrude or revolve)…</button>
              <button type="button" className="menu-btn" data-testid="new-loft" onClick={() => { openSketchDialog('loft'); close(); }}>Loft through sections…</button>
              <button type="button" className="menu-btn" data-testid="new-sweep" onClick={() => { openSketchDialog('sweep'); close(); }}>Sweep along a path…</button>
              <div className="menu-note">Sketches sit on the current workplane.</div>
            </>
          )}
        </Menu>
        <Menu title="Modify the selected object" label={<span className="tb-text"><Wrench size={16} /> Modify ▾</span>} testId="modify-menu">
          {(close) => (
            <>
              {(['fillet', 'chamfer', 'shell', 'linearPattern', 'circularPattern'] as FeatureKind[]).map((k) => (
                <button key={k} type="button" className="menu-btn" disabled={!featureTarget} data-testid={`add-${k}`} onClick={() => { A.addFeature(k); close(); }}>{FEATURE_LABELS[k]}</button>
              ))}
              <div className="menu-note">{featureTarget ? 'Adds a step to the object’s feature history; edit it in the properties panel.' : 'Select one unlocked object first.'}</div>
            </>
          )}
        </Menu>
        <Btn title="Measure — click two faces for the exact distance and angle" onClick={() => { A.setTool(tool === 'measure' ? 'select' : 'measure'); useApp.setState({ measure: { a: null, b: null } }); }} active={tool === 'measure'} testId="measure-tool"><Ruler size={18} /></Btn>
      </div>

      <div className="tb-group">
        <Btn title="Workplane (W) — click a face to model on it" onClick={() => A.setTool(tool === 'workplane' ? 'select' : 'workplane')} active={tool === 'workplane'}><Crosshair size={18} /></Btn>
        <Btn title="Place on face — move the selected object onto a face" onClick={() => A.setTool(tool === 'placeOnFace' ? 'select' : 'placeOnFace')} active={tool === 'placeOnFace'} disabled={!canEdit}><Focus size={18} /></Btn>
      </div>

      <div className="tb-spacer" />

      <div className="tb-group">
        <Menu title="View" label={<span className="tb-text"><Maximize size={16} /> View ▾</span>}>
          {(close) => (
            <>
              <button type="button" className="menu-btn" onClick={() => { A.fitAll(); close(); }}>Fit all (Home)</button>
              <button type="button" className="menu-btn" onClick={() => { A.fitSelection(); close(); }}>Fit selection (F)</button>
              <div className="menu-sep" />
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([0, 0, 1]); close(); }}>Top</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([0, -1, 0]); close(); }}>Front</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([1, 0, 0]); close(); }}>Right</button>
              <button type="button" className="menu-btn" onClick={() => { A.viewFrom([1, -1.4, 1]); close(); }}>Isometric</button>
            </>
          )}
        </Menu>
        <Menu title={`Rendering: ${RENDER_MODES.find((m) => m.mode === renderMode)!.label}`} label={<span className="tb-text">{RENDER_ICON[renderMode]} ▾</span>} testId="render-mode">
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
      </div>

      <div className="tb-group">
        <Menu title="Export" label={<span className="tb-text tb-primary"><Download size={16} /> Export ▾</span>} testId="export-menu">
          {(close) => (
            <>
              <button type="button" className="menu-btn" data-testid="export-stl" onClick={() => { void A.exportStl(false); close(); }}>STL — all visible solids</button>
              <button type="button" className="menu-btn" disabled={!has} onClick={() => { void A.exportStl(true); close(); }}>STL — selection</button>
              <button type="button" className="menu-btn" data-testid="export-step" onClick={() => { void A.exportStep(false); close(); }}>STEP — all visible solids</button>
              <button type="button" className="menu-btn" disabled={!has} onClick={() => { void A.exportStep(true); close(); }}>STEP — selection</button>
              <button type="button" className="menu-btn" data-testid="export-bambu" onClick={() => { usePrinting.setState({ exportOpen: true }); close(); }}>Bambu Studio project (.3mf)…</button>
              <div className="menu-note">STL uses a manufacturing tessellation (≤ 0.005 mm chordal deviation). STEP is exact.</div>
            </>
          )}
        </Menu>
        <Btn title="Add text: 3D letters or a text stamp" onClick={() => useApp.setState({ textEditor: { id: null } })} testId="add-text" label="Text"><Type size={18} /></Btn>
        <Btn title="Printer, filaments and plates" onClick={() => usePrinting.setState({ dialog: 'printer' })} testId="open-printing" label="Printer"><Printer size={18} /></Btn>
        <Btn title="Import artwork (PNG or SVG) as an outline" onClick={() => useApp.setState({ importOpen: true })} testId="import-artwork" label="Import"><ImagePlus size={18} /></Btn>
        <Btn title="Help and keyboard shortcuts (?)" onClick={() => useApp.setState({ helpOpen: true })} testId="help"><Keyboard size={18} /></Btn>
      </div>
    </header>
  );
}
