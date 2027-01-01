/**
 * The tools of the step Edit, down the left side, in a panel like that of every other step (owner, 2026-12-29): the name of the step, a word on
 * each tool, the rarer groups folded to a line, and what comes next at the foot. "Hide names" makes it one slim column of pictures
 * (owner, 2026-12-24): there the rarer groups are a button that shows their tools beside it, and pointing at a button shows its name. Which groups show, and their order,
 * come from `state/ribbon.ts`; a hidden group is one button at the end. Only tools that exist are here. What changes
 * only the view is one button in the top bar.
 */
import { toggleInside, useInside } from './LookInside';
import {
  AlignCenter, AlignHorizontalSpaceAround, ArrowDownToLine, Box as BoxIcon, ChevronDown, ChevronRight, CircleDashed, Compass, Copy, Crosshair, Eye, FlipHorizontal2, Focus, Gauge, Group,
  LayoutGrid, Maximize, Move, PenTool, Plus, Rotate3d, Ruler, Scaling, SlidersHorizontal, Sparkles, SquareRoundCorner, Sun, Trash, Type, Ungroup, Cuboid, Shapes as ShapesIcon,
  ArrowUpFromDot, PersonStanding, TextCursorInput, ChevronsLeft, ChevronsRight, FolderOpen,
} from 'lucide-react';
import { WayUpPanel, openWayUp } from './WayUpPanel';
import { hasFixedPrintPart, isEffectivelyLocked, topLevelSelection, type PrimitiveKind } from '@charm-studio/document';
import type { RenderMode } from '@charm-studio/render';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { cancelCarry } from '../state/carry';
import { setArtDrag } from '../state/artDrag';
import { useHasStamp, useMakesCookies } from '../state/shownView';
import { startPlacing, useModelText } from '../state/modelText';
import { useKeyLabels } from '../state/keyBindings';
import { openPage } from '../state/pages';
import { NextFromEdit } from './NextStep';
import { EDIT_ABOUT } from './TileRail';
import { RIBBON_GROUPS, setRibbon, useRibbon, type RibbonGroup } from '../state/ribbon';
import { useOnPhone } from '../state/phoneLayout';
import { useWorkspace } from '../state/workspace';
import { goToTab } from './AppTabs';
import { Unfold } from './BarControls';
import { MenuButton } from './ContextMenu';
import { PrimitiveIcon } from './icons';
import { LayoutMenu } from './LayoutMenu';
import { closeAddPanel, openAddPanel } from './Library';
import { lineUpEntries, lookEntries, mirrorEntries, spaceEntries } from './partMenus';
import { HoleIcon } from '../mechanical/HoleIcon';
import { MechanicalTools } from '../mechanical/MechanicalTools';
import { closePose, hasModel, startPose, usePose } from '../pose/pose';
import { useHoles } from '../mechanical/holes';
import { useGizmo } from './Toolbar';
import { BASICS, useOpenProject } from './Welcome';
import { Tap } from './Tap';

const RENDER_MODES: { mode: RenderMode; label: string; hint: string; icon: typeof Gauge }[] = [
  { mode: 'performance', label: 'Fast', hint: 'For slow computers: simple light, coarser curves', icon: Gauge },
  { mode: 'quality', label: 'Smooth', hint: 'The usual one: smooth curves and filament finishes', icon: Sparkles },
  { mode: 'photoreal', label: 'Like a photo', hint: 'Soft shadows. Made when you press its button', icon: Sun },
];

/** Outlines for the tools lucide has no clear sign for. */
const Sign = ({ children }: { children: React.ReactNode }) => (
  <svg className="lucide" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const BEVEL = <Sign><path d="M4 20V10l6-6h10" /><path d="M20 4v16H4" strokeOpacity="0.45" /></Sign>;
const HOLLOW = <Sign><path d="M4 4v16h16V4" /><path d="M8 4v12h8V4" /><path d="M4 4h4M16 4h4" /></Sign>;
const ROW = <Sign><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="9.5" y="9" width="5" height="6" rx="1" /><rect x="17" y="9" width="5" height="6" rx="1" /></Sign>;

function Tool({ icon, word, title, why, onClick, on, testId, keys, className = '', drag, onDropped }: { /** A shape that can also be dragged into the view. */ drag?: { kind: PrimitiveKind; word: string }; onDropped?: () => void; icon: React.ReactNode; word: string; title: string; /** Why it cannot be used now; nothing when it can. */ why?: string | false; onClick: (e: React.MouseEvent) => void; on?: boolean; testId: string; /** Its key, beside the name in the slim column. */ keys?: string; className?: string }) {
  return (
    <button type="button" className={`rb-btn${className}${on ? ' on' : ''}`} title={why ? `${title}. ${why}` : title} aria-pressed={on} disabled={!!why} data-testid={testId} onClick={onClick}
      {...(drag && {
        draggable: true,
        onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData('application/x-charm-studio-primitive', drag.kind); setArtDrag({ label: drag.word, outlines: [], primitive: drag.kind }); e.dataTransfer.effectAllowed = 'copy'; },
        onDragEnd: () => { setArtDrag(null); onDropped?.(); },
      })}>
      {icon}<span data-keys={keys}>{word}</span>
    </button>
  );
}

/** The tools of one group. `done` closes the popover when the group is folded. */
function GroupTools({ id, done }: { id: RibbonGroup | 'view'; done: () => void }) {
  const { tip, key } = useKeyLabels();
  const inside = useInside();
  const editable = useApp((s) => s.selection.filter((i) => s.project.nodes[i] && !isEffectivelyLocked(s.project, i)).length);
  const one = useApp((s) => {
    const roots = topLevelSelection(s.project, s.selection);
    return roots.length === 1 && !isEffectivelyLocked(s.project, roots[0]!);
  });
  const tool = useApp((s) => s.tool);
  const placing = useModelText((s) => s.placing);
  const renderMode = useApp((s) => s.renderMode);
  const detailOpen = useApp((s) => s.detailOpen);
  const cookies = useMakesCookies();
  const any = editable < 1 && 'Select an object first';
  const fixed = useApp(s => {
    const node = s.project.nodes[topLevelSelection(s.project, s.selection)[0]!];
    return node && hasFixedPrintPart(s.project, node.id);
  });
  const single = !one && 'Select one object first';
  const two = editable < 2 && 'Select two or more objects first';
  const run = (f: () => unknown) => () => { void f(); done(); };

  switch (id) {
    case 'shapes':
      return (
        <>
          {BASICS.map((s) => <Tool key={s.kind} icon={<PrimitiveIcon kind={s.kind} size={20} />} word={s.word} title={`Add a ${s.word.toLowerCase()} in a free place, or drag it to where it should go`} testId={`rb-${s.kind}`} drag={s} onDropped={done} onClick={() => { cancelCarry(); void A.addNear(s.kind); done(); }} />)}
          <Tool icon={<Type />} word="Text" title={cookies ? 'Add text: 3D letters or a text stamp' : 'Add text: 3D letters'} testId="rb-text" onClick={run(() => openPage('text'))} />
          <Tool icon={<TextCursorInput />} word="Text on model" title="Text on model: raised or sunken letters on the surface of a part. Press this, then click the place" on={placing} testId="rb-text-on" onClick={run(startPlacing)} />
          <Tool icon={<PenTool />} word="Sketch" title="Draw a flat shape with exact sizes, then turn it into 3D" testId="tab-sketch" onClick={run(() => goToTab('sketch'))} />
        </>
      );
    case 'combine':
      return (
        <>
          <Tool icon={<Group />} word="Join" title={tip('Join into one group; holes are cut out', 'group')} why={two} testId="rb-group" onClick={run(A.groupSelection)} />
          <Tool icon={<Ungroup />} word="Split up" title={tip('Split the group into its parts', 'ungroup')} why={any} testId="rb-ungroup" onClick={run(A.ungroupSelection)} />
          <Tool icon={<Cuboid />} word="Solid" title={tip('Make it solid', 'solid')} why={any} testId="rb-solid" onClick={run(() => A.setRole('solid'))} />
          <Tool icon={<BoxIcon className="rb-dashed" />} word="Hole" title={tip('Make it a hole: joined with a solid, it is cut out', 'hole')} why={any} testId="rb-hole" onClick={run(() => A.setRole('hole'))} />
        </>
      );
    case 'copies':
      return (
        <>
          <Tool icon={<Copy />} word="Copy" title={tip('Make a copy', 'duplicate')} why={any} testId="rb-copy" onClick={run(A.duplicateSelection)} />
          <MenuButton className="rb-btn" title={any ? `Mirror. ${any}` : 'Mirror'} menu="Mirror" disabled={!!any} testId="rb-mirror" label={<><FlipHorizontal2 /><span>Mirror</span></>} entries={() => mirrorEntries(run)} />
          <Tool icon={ROW} word="In a row" title="Repeat the object in a straight line" why={single} testId="rb-row" onClick={run(() => A.addFeature('linearPattern'))} />
          <Tool icon={<CircleDashed />} word="In a ring" title="Repeat the object around a center" why={single} testId="rb-ring" onClick={run(() => A.addFeature('circularPattern'))} />
        </>
      );
    case 'edges':
      return (
        <>
          <Tool icon={<SquareRoundCorner />} word="Round" title="Round the edges (fillet)" why={single} testId="rb-fillet" onClick={run(() => A.addFeature('fillet'))} />
          <Tool icon={BEVEL} word="Bevel" title="Cut the edges off at an angle (chamfer)" why={single} testId="rb-chamfer" onClick={run(() => A.addFeature('chamfer'))} />
          <Tool icon={HOLLOW} word="Hollow" title="Hollow it out and keep walls (shell)" why={single} testId="rb-shell" onClick={run(() => A.addFeature('shell'))} />
        </>
      );
    case 'mechanical':
      return <MechanicalTools done={done} />;
    case 'arrange':
      return (
        <>
          <MenuButton className="rb-btn" title={two ? `Line up objects. ${two}` : 'Line up objects'} menu="Line up" disabled={!!two} testId="rb-align" label={<><AlignCenter /><span>Line up</span></>} entries={() => lineUpEntries(run)} />
          <MenuButton className="rb-btn" title={editable < 3 ? 'Space objects evenly. Select three or more objects first' : 'Space objects evenly'} menu="Space evenly" disabled={editable < 3} testId="rb-space" label={<><AlignHorizontalSpaceAround /><span>Space</span></>} entries={() => spaceEntries(run)} />
          <Tool icon={<ArrowDownToLine />} word="To plate" title={tip('Drop onto the build plate', 'drop')} why={any} testId="rb-drop" onClick={run(A.dropSelection)} />
          <Tool icon={<ArrowUpFromDot />} word="Way up" title="Get ready to print" why={single || (fixed && "Cookie parts keep their standard position and supports")} testId="rb-way-up" onClick={run(openWayUp)} />
          <Tool icon={<Focus />} word="On a face" title={tip('Put the object on a face: press this, then click the face', 'placeOnFace')} why={single} on={tool === 'placeOnFace'} testId="rb-face" onClick={run(() => A.setTool(tool === 'placeOnFace' ? 'select' : 'placeOnFace'))} />
          <Tool icon={<Crosshair />} word="Surface" title={tip('Build on another surface: press this, then click the surface', 'workplane')} on={tool === 'workplane'} testId="rb-workplane" onClick={run(() => A.setTool(tool === 'workplane' ? 'select' : 'workplane'))} />
        </>
      );
    case 'measure':
      return <Tool icon={<Ruler />} word="Distance" title={tip('Measure: click two faces for the exact distance and angle', 'measure')} keys={key('measure')} on={tool === 'measure'} testId="rb-measure" onClick={run(A.toggleMeasure)} />;
    case 'view': {
      const mode = RENDER_MODES.find((m) => m.mode === renderMode)!;
      return (
        <>
          {inside.ready && <Tool icon={<Eye />} word="Look inside" title="Look inside" testId="look-inside" on={inside.open} onClick={run(toggleInside)} />}
          <Tool icon={<Maximize />} word="Show all" title={tip('Show everything', 'fitAll')} testId="rb-fit" onClick={run(A.fitAll)} />
          <MenuButton className="rb-btn" title="Look from a side" menu="Look from" testId="view-menu" label={<><Compass /><span>Look from</span></>} entries={lookEntries} />
          <MenuButton className="rb-btn" title={`Picture quality: ${mode.label}`} menu="Picture quality" testId="render-mode" label={<><mode.icon /><span>Quality</span></>}
            entries={() => RENDER_MODES.map((m) => ({ label: m.label, hint: m.hint, icon: m.icon, checked: renderMode === m.mode, testId: `render-${m.mode}`, run: run(() => A.setRenderMode(m.mode)) }))} />
          <Tool icon={<SlidersHorizontal />} word="Details" title="What the view shows: sizes, grid, arrows" on={detailOpen} testId="detail-level" onClick={run(() => useApp.setState((s) => ({ detailOpen: !s.detailOpen })))} />
          <LayoutMenu done={done} />
        </>
      );
    }
  }
}

const ICONS: Record<RibbonGroup, React.ReactNode> = { shapes: <ShapesIcon />, combine: <Group />, copies: <Copy />, edges: <SquareRoundCorner />, mechanical: <HoleIcon type="counterbored" />, arrange: <LayoutGrid />, measure: <Ruler /> };
const labelOf = (id: RibbonGroup) => RIBBON_GROUPS.find((g) => g.id === id)!.label;

/** What changes only the view, as one button in the top bar. */
export function ViewTools() {
  return (
    <Unfold className="tb-btn rb-in-bar" title="View: show the tools" testId="rb-fold-view" label={<><Eye /><span>View <ChevronDown aria-hidden="true" /></span></>}>
      {(close) => <div className="rb-pop rg-view"><GroupTools id="view" done={close} /></div>}
    </Unfold>
  );
}

/** Move, turn, resize, delete: always first, whatever is hidden. */
function ChangeTools() {
  const { tip, key } = useKeyLabels();
  const { canEdit, mode, noResize, use } = useGizmo();
  const posing = usePose((s) => !!s.step), model = useApp((s) => hasModel(s.project)), stamp = useHasStamp();
  // One tool at a time: another one ends Pose.
  const lit = (m: typeof mode): boolean => mode === m && !posing, choose = (m: typeof mode) => () => { closePose(); use(m); };
  return (
    <section className="rb-group rg-change" aria-label="Change">
      <div className="rb-tools">
        <Tool icon={<Move />} word="Move" title={tip('Move', 'move')} keys={key('move')} on={lit('translate')} testId="tool-move" onClick={choose('translate')} />
        <Tool icon={<Rotate3d />} word="Rotate" title={tip('Rotate', 'rotate')} keys={key('rotate')} on={lit('rotate')} testId="tool-turn" onClick={choose('rotate')} />
        <Tool icon={<Scaling />} word="Resize" title={tip('Resize', 'resize')} keys={key('resize')} why={noResize && 'Select a single unlocked shape. Groups cannot be resized yet; the size of an opened part is in the panel on the right'} on={lit('scale')} testId="tool-resize" onClick={choose('scale')} />
        {!stamp && <Tool icon={<PersonStanding />} word="Pose" title="Pose: bend a leg, lift an arm, turn a head" why={!model && 'Open a 3D model first'} on={posing} testId="tool-pose" onClick={startPose} />}
        <Tool icon={<Trash />} word="Delete" title={tip('Delete', 'delete')} keys={key('delete')} why={!canEdit && 'Select an object first'} testId="delete" onClick={A.deleteSelection} />
      </div>
    </section>
  );
}

/** Something new, or a 3D file from this computer: always at the top. */
function StartTools() {
  const addOpen = useWorkspace((s) => s.addOpen), stamp = useHasStamp();
  const [input, openFile] = useOpenProject('rail-open-input');
  return (
    <div className="tp-start">
      <button type="button" className={`btn tp-add${addOpen ? ' on' : ''}`} aria-expanded={addOpen} title={stamp ? 'Add a shape, a cookie or stamp artwork' : 'Add a shape'} data-testid="add-panel-open" onClick={() => (addOpen ? closeAddPanel() : openAddPanel())}><Plus aria-hidden /> Add</button>
      <button type="button" className="btn tp-add" title="Open a 3D file from this computer: STL, OBJ, GLB, 3MF or STEP" data-testid="rail-open" onClick={openFile}><FolderOpen aria-hidden /> Open</button>
      {input}
    </div>
  );
}

function NamesButton({ on }: { on: boolean }) {
  return <Tool className=" tp-names" icon={on ? <ChevronsLeft /> : <ChevronsRight />} word={on ? 'Hide names' : 'Show names'} title={on ? 'Make the tools one slim column' : 'Show a name beside every tool'} testId="rb-names" onClick={() => setRibbon({ names: !on })} />;
}

/** Tools that change a part, so without one none of them can be used. */
const NEEDS_PART: readonly RibbonGroup[] = ['combine', 'copies', 'edges'];

/** A group as one button; its tools, with their names, come up beside it. */
function GroupButton({ id }: { id: RibbonGroup }) {
  const none = useApp((s) => !s.selection.some((i) => s.project.nodes[i]));
  const inUse = useApp((s) => id === 'arrange' && (s.tool === 'placeOnFace' || s.tool === 'workplane')), boring = useHoles((s) => id === 'mechanical' && !!s.placing);
  return (
    <Unfold className={`rb-btn has-flyout${inUse || boring ? ' on' : ''}`} side="right" title={`${labelOf(id)}: show the tools`} testId={`rb-fold-${id}`} label={<>{ICONS[id]}<span>{labelOf(id)}</span></>}>
      {(close) => (
        <div className={`rb-pop rg-${id}`}>
          <p className="rb-pop-head">{labelOf(id)}{none && NEEDS_PART.includes(id) && <small><Tap>Click a part first</Tap></small>}</p>
          <div className="rb-pop-tools"><GroupTools id={id} done={close} /></div>
        </div>
      )}
    </Unfold>
  );
}

/** Shapes and Measure are used at once, so they are not behind a button. */
const AT_ONCE: readonly RibbonGroup[] = ['shapes', 'measure'];

function SlimTools({ order, hidden }: { order: RibbonGroup[]; hidden: RibbonGroup[] }) {
  return (
    <>
      {order.filter((id) => !hidden.includes(id)).map((id) => (
        <section key={id} className={`rb-group rg-${id}`} aria-label={labelOf(id)} data-testid={`rb-group-${id}`}>
          {AT_ONCE.includes(id) ? <GroupTools id={id} done={() => undefined} /> : <GroupButton id={id} />}
        </section>
      ))}
      {hidden.length > 0 && <section className="rb-group rb-rest" aria-label="More tools">{hidden.map((id) => <GroupButton key={id} id={id} />)}</section>}
    </>
  );
}

function NamedTools({ order, hidden, folded }: { order: RibbonGroup[]; hidden: RibbonGroup[]; folded: RibbonGroup[] }) {
  const fold = (id: RibbonGroup) => setRibbon({ folded: folded.includes(id) ? folded.filter((g) => g !== id) : [...folded, id] });
  return (
    <>
      {order.filter((id) => !hidden.includes(id)).map((id) => {
        const open = !folded.includes(id);
        return (
          <section key={id} className={`rb-group rg-${id}`} aria-label={labelOf(id)} data-testid={`rb-group-${id}`}>
            <h2><button type="button" aria-expanded={open} data-testid={`rb-head-${id}`} onClick={() => fold(id)}>{open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} {labelOf(id)}</button></h2>
            {open && <div className="rb-tools"><GroupTools id={id} done={() => undefined} /></div>}
          </section>
        );
      })}
      {hidden.length > 0 && (
        <div className="rb-hidden">
          {hidden.map((id) => (
            <Unfold key={id} className={`tb-btn has-flyout rg-${id}`} side="right" title={`${labelOf(id)}: show the tools`} testId={`rb-fold-${id}`} label={ICONS[id]}>
              {(close) => <div className={`rb-pop rg-${id}`}><GroupTools id={id} done={close} /></div>}
            </Unfold>
          ))}
        </div>
      )}
    </>
  );
}

/** Whether the tools have their names beside them now. */
export function useToolNames(): boolean {
  const chosen = useRibbon((s) => s.names), stamp = useHasStamp(), phone = useOnPhone();
  // A phone has the room for the column only (`phone/small.css`).
  return !phone && (chosen ?? !stamp);
}

export function ToolPanel() {
  const { order, hidden, folded } = useRibbon(), names = useToolNames();
  return (
    <nav className={`tool-rail ${names ? 'tool-panel' : 'tool-slim'}`} aria-label="3D tools" data-testid="tool-rail">
      {names && <div className="tile-head"><h2>Edit</h2><p>{EDIT_ABOUT}</p></div>}
      <StartTools />
      <WayUpPanel />
      <ChangeTools />
      {names ? <NamedTools order={order} hidden={hidden} folded={folded} /> : <SlimTools order={order} hidden={hidden} />}
      <NamesButton on={names} />
      {names && <NextFromEdit />}
    </nav>
  );
}
