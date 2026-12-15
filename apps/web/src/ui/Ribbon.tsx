/**
 * The ribbon of the 3D Editor (W-20a): the modeller's tools in named, coloured groups. Which groups
 * show, and their order, come from `state/ribbon.ts`. Groups that do not fit fold into one button
 * with their name, those the tool rail also has first. Only tools that exist are here; everything
 * that is hidden or folded stays in the rail, the menus and on its keys.
 */
import {
  AlignCenter, AlignHorizontalSpaceAround, ArrowDownToLine, Box as BoxIcon, ChevronDown, CircleDashed, Compass, Copy, Crosshair, Eye, FlipHorizontal2, Focus, Gauge, Group,
  LayoutGrid, Maximize, Ruler, SlidersHorizontal, Sparkles, SquareRoundCorner, Sun, Type, Ungroup, Cuboid, Shapes as ShapesIcon,
} from 'lucide-react';
import { isEffectivelyLocked, topLevelSelection, type AlignMode, type Axis, type PrimitiveKind } from '@charm-studio/document';
import type { RenderMode } from '@charm-studio/render';
import * as A from '../state/actions';
import { useApp } from '../state/app';
import { clickToCarry, solidItem } from '../state/carry';
import { useKeyLabels } from '../state/keyBindings';
import { openPage } from '../state/pages';
import { RIBBON_GROUPS, useRibbon, type RibbonGroup } from '../state/ribbon';
import { setPrefs } from '../state/workspace';
import { Menu } from './BarControls';
import { MirrorIcon, PrimitiveIcon } from './icons';
import { LayoutMenu } from './LayoutMenu';
import { openAddPanel } from './Library';
import { useFit } from './useFit';

const RENDER_MODES: { mode: RenderMode; label: string; hint: string; icon: React.ReactNode }[] = [
  { mode: 'performance', label: 'Performance', hint: 'Fast: simple lighting, coarser curves', icon: <Gauge /> },
  { mode: 'quality', label: 'High-quality CAD', hint: 'Default: smooth curves, filament finishes', icon: <Sparkles /> },
  { mode: 'photoreal', label: 'Photorealistic', hint: 'Soft shadows, ambient occlusion, refines while still', icon: <Sun /> },
];

/** Outlines for the tools lucide has no clear sign for. */
const Sign = ({ children }: { children: React.ReactNode }) => (
  <svg className="lucide" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const BEVEL = <Sign><path d="M4 20V10l6-6h10" /><path d="M20 4v16H4" strokeOpacity="0.45" /></Sign>;
const HOLLOW = <Sign><path d="M4 4v16h16V4" /><path d="M8 4v12h8V4" /><path d="M4 4h4M16 4h4" /></Sign>;
const ROW = <Sign><rect x="2" y="9" width="5" height="6" rx="1" /><rect x="9.5" y="9" width="5" height="6" rx="1" /><rect x="17" y="9" width="5" height="6" rx="1" /></Sign>;

function Tool({ icon, word, title, why, onClick, on, testId }: { icon: React.ReactNode; word: string; title: string; /** Why it cannot be used now; nothing when it can. */ why?: string | false; onClick: (e: React.MouseEvent) => void; on?: boolean; testId: string }) {
  return (
    <button type="button" className={`rb-btn${on ? ' on' : ''}`} title={why ? `${title}. ${why}` : title} aria-pressed={on} disabled={!!why} data-testid={testId} onClick={onClick}>
      {icon}<span>{word}</span>
    </button>
  );
}

const SHAPES: { kind: PrimitiveKind; word: string }[] = [{ kind: 'box', word: 'Box' }, { kind: 'cylinder', word: 'Cylinder' }, { kind: 'sphere', word: 'Ball' }, { kind: 'cone', word: 'Cone' }];
const SIDES: { axis: Axis; name: string; words: [string, string, string] }[] = [
  { axis: 0, name: 'Left and right', words: ['Left', 'Middle', 'Right'] },
  { axis: 1, name: 'Front and back', words: ['Front', 'Middle', 'Back'] },
  { axis: 2, name: 'Up and down', words: ['Bottom', 'Middle', 'Top'] },
];
const MODES: AlignMode[] = ['min', 'center', 'max'];

/** The tools of one group. `done` closes the popover when the group is folded. */
function GroupTools({ id, done }: { id: RibbonGroup; done: () => void }) {
  const { tip } = useKeyLabels();
  const editable = useApp((s) => s.selection.filter((i) => s.project.nodes[i] && !isEffectivelyLocked(s.project, i)).length);
  const one = useApp((s) => {
    const roots = topLevelSelection(s.project, s.selection);
    return roots.length === 1 && !isEffectivelyLocked(s.project, roots[0]!);
  });
  const tool = useApp((s) => s.tool);
  const renderMode = useApp((s) => s.renderMode);
  const detailOpen = useApp((s) => s.detailOpen);
  const any = editable < 1 && 'Select an object first';
  const single = !one && 'Select one object first';
  const two = editable < 2 && 'Select two or more objects first';
  const run = (f: () => unknown) => () => { void f(); done(); };

  switch (id) {
    case 'shapes':
      return (
        <>
          {SHAPES.map((s) => <Tool key={s.kind} icon={<PrimitiveIcon kind={s.kind} size={20} />} word={s.word} title={`Pick up a ${s.word.toLowerCase()}, then click where it should go`} testId={`rb-${s.kind}`} onClick={(e) => { clickToCarry(e, solidItem(s.kind), () => void A.addPrimitive(s.kind)); done(); }} />)}
          <Tool icon={<Type />} word="Text" title="Add text: 3D letters or a text stamp" testId="rb-text" onClick={run(() => openPage('text'))} />
          <Tool icon={<ShapesIcon />} word="More" title="All shapes, and artwork for stamps" testId="rb-more" onClick={run(() => { setPrefs({ leftOpen: true }); openAddPanel(); })} />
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
          <Menu className="rb-btn" title={any ? `Mirror. ${any}` : 'Mirror'} disabled={!!any} testId="rb-mirror" label={<><FlipHorizontal2 /><span>Mirror</span></>}>
            {(close) => SIDES.map((s) => (
              <button key={s.axis} type="button" className="menu-btn" onClick={run(() => { close(); return A.mirrorSelection(s.axis); })}><MirrorIcon axis={'XYZ'[s.axis] as 'X' | 'Y' | 'Z'} /> {s.name}</button>
            ))}
          </Menu>
          <Tool icon={ROW} word="In a row" title="Repeat the object in a straight line" why={single} testId="rb-row" onClick={run(() => A.addFeature('linearPattern'))} />
          <Tool icon={<CircleDashed />} word="In a ring" title="Repeat the object around a centre" why={single} testId="rb-ring" onClick={run(() => A.addFeature('circularPattern'))} />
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
    case 'arrange':
      return (
        <>
          <Menu className="rb-btn" title={two ? `Line up objects. ${two}` : 'Line up objects'} disabled={!!two} testId="rb-align" label={<><AlignCenter /><span>Line up</span></>}>
            {(close) => (
              <div className="rb-align">
                {SIDES.map((s) => (
                  <div key={s.axis} role="group" aria-label={s.name}>
                    <span className="menu-head">{s.name}</span>
                    <div>{MODES.map((m, i) => <button key={m} type="button" className="menu-btn" onClick={run(() => { close(); return A.alignSelection(s.axis, m); })}>{s.words[i]}</button>)}</div>
                  </div>
                ))}
              </div>
            )}
          </Menu>
          <Menu className="rb-btn" title={editable < 3 ? 'Space objects evenly. Select three or more objects first' : 'Space objects evenly'} disabled={editable < 3} testId="rb-space" label={<><AlignHorizontalSpaceAround /><span>Space</span></>}>
            {(close) => SIDES.map((s) => <button key={s.axis} type="button" className="menu-btn" onClick={run(() => { close(); return A.distributeSelection(s.axis); })}>{s.name}</button>)}
          </Menu>
          <Tool icon={<ArrowDownToLine />} word="To plate" title={tip('Drop onto the build plate', 'drop')} why={any} testId="rb-drop" onClick={run(A.dropSelection)} />
          <Tool icon={<Focus />} word="On a face" title={tip('Put the object on a face: press this, then click the face', 'placeOnFace')} why={single} on={tool === 'placeOnFace'} testId="rb-face" onClick={run(() => A.setTool(tool === 'placeOnFace' ? 'select' : 'placeOnFace'))} />
          <Tool icon={<Crosshair />} word="Workplane" title={tip('Build on another surface: press this, then click the surface', 'workplane')} on={tool === 'workplane'} testId="rb-workplane" onClick={run(() => A.setTool(tool === 'workplane' ? 'select' : 'workplane'))} />
        </>
      );
    case 'measure':
      return <Tool icon={<Ruler />} word="Distance" title={tip('Measure: click two faces for the exact distance and angle', 'measure')} on={tool === 'measure'} testId="rb-measure" onClick={run(A.toggleMeasure)} />;
    case 'view': {
      const mode = RENDER_MODES.find((m) => m.mode === renderMode)!;
      return (
        <>
          <Tool icon={<Maximize />} word="Show all" title={tip('Show everything', 'fitAll')} testId="rb-fit" onClick={run(A.fitAll)} />
          <Menu className="rb-btn" title="Look from a side" testId="view-menu" label={<><Compass /><span>Look from</span></>}>
            {(close) => (
              <>
                <button type="button" className="menu-btn" onClick={run(() => { close(); A.fitSelection(); })}>{tip('Fit selection', 'fit')}</button>
                <div className="menu-sep" />
                <button type="button" className="menu-btn" onClick={run(() => { close(); A.viewFrom([0, 0, 1]); })}>{tip('Top', 'viewTop')}</button>
                <button type="button" className="menu-btn" onClick={run(() => { close(); A.viewFrom([0, -1, 0]); })}>{tip('Front', 'viewFront')}</button>
                <button type="button" className="menu-btn" onClick={run(() => { close(); A.viewFrom([1, 0, 0]); })}>{tip('Right', 'viewRight')}</button>
                <button type="button" className="menu-btn" onClick={run(() => { close(); A.viewFrom([1, -1.4, 1]); })}>{tip('Isometric', 'viewIso')}</button>
              </>
            )}
          </Menu>
          <Menu className="rb-btn" title={`Rendering: ${mode.label}`} testId="render-mode" label={<>{mode.icon}<span>Quality</span></>}>
            {(close) => RENDER_MODES.map((m) => (
              <button key={m.mode} type="button" role="menuitemradio" aria-checked={renderMode === m.mode} className={`menu-btn${renderMode === m.mode ? ' active' : ''}`} title={m.hint} data-testid={`render-${m.mode}`} onClick={run(() => { close(); A.setRenderMode(m.mode); })}>
                {m.icon} {m.label}
              </button>
            ))}
          </Menu>
          <Tool icon={<SlidersHorizontal />} word="Details" title="What the view shows: sizes, grid, arrows" on={detailOpen} testId="detail-level" onClick={run(() => useApp.setState((s) => ({ detailOpen: !s.detailOpen })))} />
          <LayoutMenu />
        </>
      );
    }
  }
}

const ICONS: Record<RibbonGroup, React.ReactNode> = { shapes: <ShapesIcon />, combine: <Group />, copies: <Copy />, edges: <SquareRoundCorner />, arrange: <LayoutGrid />, measure: <Ruler />, view: <Eye /> };
/** Folded first to last. Measure is one button already. View has tools that are nowhere else, so it goes last. */
const FOLD: RibbonGroup[] = ['edges', 'combine', 'copies', 'arrange', 'shapes', 'view'];
const labelOf = (id: RibbonGroup) => RIBBON_GROUPS.find((g) => g.id === id)!.label;

function Folded({ id, className }: { id: RibbonGroup; className: string }) {
  return (
    <Menu className={className} title={`${labelOf(id)}: show the tools`} testId={`rb-fold-${id}`} label={<>{ICONS[id]}<span>{labelOf(id)} <ChevronDown aria-hidden="true" /></span></>}>
      {(close) => <div className={`rb-pop rg-${id}`}><GroupTools id={id} done={close} /></div>}
    </Menu>
  );
}

/** The view tools as one button in the top bar, for when their group is hidden: some are nowhere else. */
export function HiddenViewTools() {
  const hidden = useRibbon((s) => s.hidden.includes('view'));
  return hidden ? <Folded id="view" className="tb-btn rb-in-bar" /> : null;
}

export function Ribbon() {
  const order = useRibbon((s) => s.order);
  const hidden = useRibbon((s) => s.hidden);
  const shown = order.filter((id) => !hidden.includes(id));
  const foldable = FOLD.filter((id) => shown.includes(id));
  const [ref, step] = useFit<HTMLDivElement>(foldable.length, shown.join());
  const folded = foldable.slice(0, step);
  return (
    <div className="ribbon" role="toolbar" aria-label="3D tools" data-testid="ribbon" ref={ref}>
      {shown.map((id) => (
        <section key={id} className={`rb-group rg-${id}${folded.includes(id) ? ' folded' : ''}`} aria-label={labelOf(id)} data-testid={`rb-group-${id}`}>
          {folded.includes(id) ? <Folded id={id} className="rb-btn" /> : (
            <>
              <h2>{labelOf(id)}</h2>
              <div className="rb-tools"><GroupTools id={id} done={() => undefined} /></div>
            </>
          )}
        </section>
      ))}
    </div>
  );
}
