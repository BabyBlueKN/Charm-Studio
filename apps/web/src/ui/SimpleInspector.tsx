/**
 * The properties panel in simple mode (W-16c): what is selected, what it looks like, and the few
 * things people change about it. Everything else stays in "All tools"; a setting that was changed
 * there is named here in one line, so nothing that matters is hidden (docs/design/FRIENDLY_UI.md).
 */
import { handleSizes, isGluedMount, takesPlateHandle } from '@charm-studio/defaults';
import { useMemo, type ReactNode } from 'react';
import { StampTypePicker } from './StampTypePicker';
import { commands, cutPieceOfSet, isEffectivelyLocked, isPiece, primitiveDefs, profileSize, setPartsOf, sharedCutterOf, sharedHandleOf, type CutterNode, type NodeId, type SceneNode, type StampNode } from '@charm-studio/document';
import { Copy, PenLine, Ruler, Trash2 } from 'lucide-react';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { editDesign, setPieceHeight } from '../state/design';
import { designOf } from '../state/designOf';
import { slotOf } from '../printing/printing';
import { openPage } from '../state/pages';
import { useSplit } from '../state/split';
import { showAllTools } from '../state/tabs';
import { useAppTab } from '../state/uiMode';
import { livePieces, useWorkspace } from '../state/workspace';
import { panelFor } from './panelFor';
import { TextFields } from './TextFields';
import { ArtworkSelection, LineSettings } from './ArtworkSelection';
import { ColourRow } from './ColourRow';
import { ColourOrFilament } from './FilamentChoice';
import { CutPanel } from './CutPanel';
import { CutterSection, HandleSection, Issues, StampSection } from './CookieInspector';
import { PRINT_EXTRAS_HELP, PrintExtras } from './PrintExtras';
import { PartTools } from './PartTools';
import { PlacementSections } from './Placement';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { DesignPieces, ThinNotice } from './DesignPieces';
import { HistorySection } from './FeatureInspector';
import { NUMBER_HELP, NumberField, sliderEnds } from './NumberField';
import { HelpMark, helpLines } from './HelpMark';
import { JoinModel } from './JoinModel';
import { FitTest } from './FitTest';
import { HelperNote } from './HelperNote';
import { SaveShapeButton } from './MyShapes';
import { PartHead } from './PartHead';
import { PictureLooks } from './PictureLooks';
import { ImportedSize } from './ImportedSize';
import { MeshSize } from './MeshSize';
import { Section } from './Section';
import { ChangeDrawing } from '../sketch/ChangeDrawing';
import { Taper } from './Taper';
import { HANDLE_OWN, HANDLES_WHERE, handleNote, handleShort, holeNote } from './handleWords';
import { HandleSize, HandleTypeSelect, sizeNote } from './HandleChoice';
import { changeSetParts, partsValue } from './setPartsChange';
import { changedSettings, pictureDepth } from './simpleParts';
import { editPicture, stampFor } from './stampActions';
import { MechFields } from '../mechanical/MechFields';
import { fmt } from './expr';
import { useLengths } from '../state/units';
import { useCookieSize } from './cookieSize';
import { DoughSection } from './Dough';
import { Tap } from './Tap';
import { WordsBackwards } from './WordsBackwards';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};
const warn = (error: string | void) => { if (error) toast(error, 'warning'); };

export function SimpleInspector() {
  const selection = useApp((s) => s.selection);
  const project = useApp((s) => s.project);
  const pieceSel = useWorkspace((s) => s.pieceSel);
  const splitter = useAppTab() === 'splitter';
  const cutting = useSplit((s) => s.cutting) && splitter;
  const parts = selection.flatMap((id) => project.nodes[id] ?? []);
  const n = parts[0];
  const kind = panelFor({ parts, pieces: livePieces(n?.kind === 'stamp' ? n : null, pieceSel).length, splitter, cutting });
  if (kind === 'several') return <Several ids={selection} />;
  if (!n) return <NothingChosen />;
  // Pieces of the picture are the selection: their panel takes over until the user goes back.
  if (kind === 'pieces') return <ArtworkSelection />;
  if (kind === 'cut') return <Cut key={n.id} n={n} />;
  return n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle' ? <CookiePart key={n.id} n={n} /> : <OtherPart key={n.id} n={n} />;
}

/** The 3D Splitter with its Cut tool on: the cut first, and nothing else to choose. */
function Cut({ n }: { n: SceneNode }) {
  const locked = useApp((s) => isEffectivelyLocked(s.project, n.id));
  return (
    <Panel label="Properties">
      <Head n={n} locked={locked} />
      {locked && <Locked n={n} />}
      <CutPanel n={n} locked={locked} />
      {isPiece(n) && <PutBack piece={n.id} disabled={locked} />}
    </Panel>
  );
}

/** Undo a cut later on, from one of its pieces. */
function PutBack({ piece, disabled }: { piece: NodeId; disabled: boolean }) {
  return (
    <div className="simple-line">
      <button type="button" className="btn" disabled={disabled} data-testid="part-uncut" onClick={() => A.putBackTogether(piece)}>Put it back together</button>
      <HelpMark name="What does putting it back do?">The whole part comes back, and its other pieces go.</HelpMark>
    </div>
  );
}

function Panel({ label, children }: { label: string; children: ReactNode }) {
  return <section className="panel inspector simple" aria-label={label}>{children}</section>;
}

/* ---------------------------------------------------------------- several selected */

function Several({ ids }: { ids: readonly NodeId[] }) {
  const project = useApp((s) => s.project);
  const locked = ids.some((id) => isEffectivelyLocked(project, id));
  return (
    <Panel label="Properties">
      <h2 className="simple-title">{ids.length} parts selected <HelpMark name="What can be done with several parts?">Move or turn them together, or click one part to change it.</HelpMark></h2>
      <div className="simple-pair">
        <button type="button" className="btn" disabled={locked} onClick={() => A.duplicateSelection()}><Copy aria-hidden /> Copy</button>
        <button type="button" className="btn" disabled={locked} onClick={() => A.deleteSelection()}><Trash2 aria-hidden /> Delete</button>
      </div>
      <JoinModel ids={ids} disabled={locked} />
      <Colour ids={ids} />
      {locked && <p className="hint">One of them is locked. Unlock it in the list of parts to change it.</p>}
    </Panel>
  );
}

/* ---------------------------------------------------------------- the top of every part */

const Head = ({ n, locked }: { n: SceneNode; locked: boolean }) => <><PartHead n={n} locked={locked} small /><HelperNote node={n} /></>;

function Locked({ n }: { n: SceneNode }) {
  return (
    <div className="notice issue issue-info">
      <p>{n.locked ? 'This part is locked.' : 'This part is in a locked group.'}</p>
      {n.locked && <button type="button" className="btn btn-small" data-testid="part-unlock" onClick={() => commands.setLocked(docStore, [n.id], false)}>Unlock</button>}
    </div>
  );
}

/** What was changed in All tools, in one line with the way back to it. */
function Changed({ n }: { n: SceneNode }) {
  const L = useLengths();
  const list = changedSettings(n, L.len);
  if (!list.length) return null;
  return (
    <p className="simple-changed" data-testid="part-changed">
      Also changed{n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle' ? ' below' : ''}: {list.join(', ')}. {n.kind === 'stamp' || n.kind === 'cutter' || n.kind === 'handle' ? null : <button type="button" className="link-btn" onClick={showAllTools}>See in all tools</button>}
    </p>
  );
}

/** What it has now: the colour, and the name of its filament. */
function ColourNow({ ids }: { ids: readonly NodeId[] }) {
  const colours = useApp((s) => [...new Set(ids.map((id) => s.project.nodes[id]?.color ?? ''))].join(' ')), names = useApp((s) => [...new Set(ids.map((id) => slotOf(s.project, id)?.colourName ?? ''))].join(', '));
  return <span className="colour-now">{names}{colours.split(' ').map((c) => <i key={c} style={{ background: c }} />)}</span>;
}

/** The colour on screen; folded, because it changes nothing about the cookie. */
function Colour({ ids }: { ids: readonly NodeId[] }) {
  const locked = useApp((s) => ids.some((id) => isEffectivelyLocked(s.project, id)));
  // A part inside a group is printed with the group's filament.
  const whole = useApp((s) => ids.every((id) => s.project.nodes[id]?.parentId === null));
  return <Section kind="colour" title="Color" id="simple-colour" defaultOpen={false} hint={<ColourNow ids={ids} />}>{whole ? <ColourOrFilament ids={ids} disabled={locked} /> : <ColourRow ids={ids} disabled={locked} />}</Section>;
}

/** The end of the panel for other parts: where everything else is. */
const Foot = () => <button type="button" className="link-btn simple-foot" data-testid="part-all-tools" onClick={showAllTools}>Show all tools</button>;

/**
 * Every other setting of a stamp, cutter or handle, so nothing needs "Show all tools" (owner,
 * 2026-12-20): the same groups as the full panel, open below the everyday settings, reached by
 * scrolling and not behind a button (owner, 2026-12-24).
 */
function AllSettings({ n, stamp, result, locked }: { stamp: StampNode | null; n: Extract<SceneNode, { kind: 'stamp' | 'cutter' | 'handle' }>; result: NodeResult | undefined; locked: boolean }) {
  const hole = useHole(n.kind === 'stamp' ? n : null, locked), setLocked = useApp((s) => !stamp || isEffectivelyLocked(s.project, stamp.id));
  return (
    <div className="simple-all" data-testid="part-all-settings">
      {n.kind === 'stamp' && <StampSection n={n} result={result} locked={locked} rest hole={hole} />}
      {n.kind !== 'stamp' && stamp && <HoleSection stamp={stamp} locked={setLocked} />}
      {n.kind === 'cutter' && <CutterSection n={n} result={result} locked={locked} rest />}
      {n.kind === 'handle' && <HandleSection n={n} locked={locked} />}
      <Section kind="more" title="Printing" id="all-print" help={PRINT_EXTRAS_HELP}><PrintExtras node={n} disabled={locked} short /></Section>
      <PlacementSections n={n} result={result} locked={locked} fold={false} plain />
      {!locked && n.kind !== 'handle' && <PartTools key={n.id} node={n} plain />}
      {n.kind === 'stamp' && <Section kind="picture" title="Pieces, one by one" id="all-pieces" defaultOpen={false}><DesignPieces n={n} locked={locked} /></Section>}
    </div>
  );
}

/* ---------------------------------------------------------------- stamp, cutter, handle */

function CookiePart({ n }: { n: Extract<SceneNode, { kind: 'stamp' | 'cutter' | 'handle' }> }) {
  const project = useApp((s) => s.project);
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  const locked = isEffectivelyLocked(project, n.id);
  const linked = stampFor(n, project.nodes);
  // An older handle has no link of its own; its set is the one that counts it as a part.
  const stamp = linked ?? Object.values(project.nodes).find((s): s is StampNode => s.kind === 'stamp' && setPartsOf(project, s.id).handleIds.includes(n.id)) ?? null;
  const words = n.kind === 'stamp' && !!n.artwork.text;
  const stampLocked = !stamp || isEffectivelyLocked(project, stamp.id);
  const piece = stamp && cutPieceOfSet(project, stamp.id);
  if (piece) {
    return (
      <Panel label="Properties">
        <Head n={n} locked={locked} />
        <p className="simple-lead" data-testid="part-cut">This cookie has been cut in two. Put it back together to change it.</p>
        <PutBack piece={piece} disabled={false} />
        <Colour ids={[n.id]} />
        <Foot />
      </Panel>
    );
  }
  const picture = n.kind === 'stamp' && (
    <Section kind="picture" title={words ? 'Text' : 'Stamp lines'} id="simple-picture">
      {words && <TextFields n={n} locked={locked} />}
      <ChangeDrawing stamp={n} disabled={locked} />
      <StampType n={n} locked={locked} row />
      <Depth stamp={n} locked={locked} />
      {(!words || n.artwork.design) && <StampLines stamp={n} locked={locked} />}
      <Taper stamp={n} locked={locked} />
      <FlipPicture n={n} locked={locked} />
    </Section>
  );
  return (
    <Panel label="Properties">
      <Head n={n} locked={locked} />
      {locked && <Locked n={n} />}
      {words && picture}
      {n.kind === 'handle' && <HandleNote standard={n.settings.standard} />}
      {n.kind !== 'handle' && (stamp || n.kind === 'cutter') && (
        <Section kind="size" title="Size" id="simple-size" help={NUMBER_HELP}>
          {stamp && <CookieSize key={stamp.id} stamp={stamp} locked={stampLocked} />}
          {n.kind === 'cutter' ? <CutterSizes n={n} locked={locked} /> : stamp && <StampGap stamp={stamp} />}
          {stamp && n.kind === 'cutter' && <><SetButtons stamp={stamp} /><ChangeDrawing stamp={stamp} disabled={stampLocked} /></>}
        </Section>
      )}
      {/* Under the sliders that cause them: these come and go after a change and must not push a slider away from the pointer. */}
      <Issues result={result} stamp={stamp} only="problems" />
      {n.kind === 'stamp' && <ThinNotice n={n} locked={locked} simple />}
      {!words && picture}
      {n.kind === 'cutter' && !stamp && <p className="hint">Its stamp was deleted, so this cutter keeps the shape it had.</p>}
      {stamp && <SetRows stamp={stamp} locked={stampLocked} />}
      {stamp && n.kind !== 'handle' && <DoughSection key={`dough-${stamp.id}`} stamp={stamp} locked={stampLocked} />}
      <Changed n={n} />
      <HistorySection n={n} locked={locked} />
      <Issues result={result} stamp={stamp} only="notes" short />
      {n.kind === 'stamp' && <Section kind="shape" title="Stamp" id="simple-stamp"><StampThickness n={n} locked={locked} /></Section>}
      {/* Below the everyday settings: it changes nothing about the cookie. */}
      <Colour ids={[n.id]} />
      <AllSettings n={n} stamp={stamp} result={result} locked={locked} />
      {(stamp || n.kind === 'handle') && (
        <Section kind="more" title="Use it again" id="simple-again">
          {n.kind === 'stamp' && <PictureLooks key={n.id} stamp={n} locked={locked} />}
          {stamp && <SaveShapeButton stampId={stamp.id} />}
          <FitTest make />
        </Section>
      )}
    </Panel>
  );
}

/** Nothing chosen: the settings of the whole set, when there is one set. */
function NothingChosen() {
  const stamps = useApp((s) => Object.values(s.project.nodes).filter((x) => x.kind === 'stamp').map((x) => x.id).join(' '));
  const project = useApp((s) => s.project), splitter = useAppTab() === 'splitter';
  const stamp = stamps && !stamps.includes(' ') ? project.nodes[stamps] : undefined;
  if (stamp?.kind !== 'stamp' || splitter || cutPieceOfSet(project, stamp.id)) return <p className="hint pick-hint"><Tap>Click a part to change it.</Tap></p>;
  const locked = isEffectivelyLocked(project, stamp.id), cutter = project.nodes[setPartsOf(project, stamp.id).cutterIds[0] ?? ''];
  return (
    <Panel label="Settings of the set">
      <Section kind="size" title="Size" id="simple-size">
        <CookieSize key={stamp.id} stamp={stamp} locked={locked} />
        {cutter?.kind === 'cutter' && <CutterSizes n={cutter} locked={isEffectivelyLocked(project, cutter.id)} />}
        <SetButtons stamp={stamp} />
      </Section>
      <SetRows stamp={stamp} locked={locked} />
      <HoleSection stamp={stamp} locked={locked} />
    </Panel>
  );
}

/** What to do with the whole cookie. */
const SetButtons = ({ stamp }: { stamp: StampNode }) => (
  <div className="simple-pair">
    <button type="button" className="btn" data-testid="set-edit-artwork" onClick={() => editPicture(stamp.id)}><PenLine aria-hidden /> Edit picture</button>
    <button type="button" className="btn" data-testid="set-more-sizes" onClick={() => openPage('sizes', stamp.id)}><Ruler aria-hidden /> More sizes</button>
  </div>
);

const setCutter = (n: CutterNode, patch: Parameters<typeof commands.setCutterSettings>[2]) => tryCommit(() => commands.setCutterSettings(docStore, n.id, patch));
const CutterGap = ({ n, label, locked }: { n: CutterNode; label: string; locked: boolean }) => <NumberField label={label} description="The room between the stamp and the cutter, on every side." value={n.settings.clearanceMm} min={0} step={0.1} disabled={locked} testId="cutter-clearanceMm" onCommit={(v) => setCutter(n, { clearanceMm: v })} />;
const CutterSizes = ({ n, locked }: { n: CutterNode; locked: boolean }) => (
  <>
    <CutterHeight n={n} locked={locked} />
    <div className="field-pair">
      <NumberField label="Wall" value={n.settings.baseWallMm} min={0} step={0.1} disabled={locked} testId="cutter-baseWallMm" onCommit={(v) => setCutter(n, { baseWallMm: v })} />
      <CutterGap n={n} label="Gap" locked={locked} />
    </div>
  </>
);
/** The gap belongs to the cutter; it is how loose the stamp sits in it. */
function StampGap({ stamp }: { stamp: StampNode }) {
  const project = useApp((s) => s.project), cutter = project.nodes[setPartsOf(project, stamp.id).cutterIds[0] ?? ''];
  return cutter?.kind === 'cutter' ? <CutterGap n={cutter} label="Gap to cutter" locked={isEffectivelyLocked(project, cutter.id)} /> : null;
}

/** Line thickness, smooth lines and the inside, for the whole picture. */
function StampLines({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const d = useMemo(() => designOf(stamp), [stamp]), ids = useMemo(() => d.entities.filter((e) => !e.excluded && !e.locked).map((e) => e.id), [d]);
  return ids.length ? <LineSettings stamp={stamp} d={d} ids={ids} disabled={locked} plain /> : null;
}

/** The cookie's longest side, as the stamp comes out. */
function CookieSize({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const L = useLengths();
  const { mm: size, measuring, fixed, resize } = useCookieSize(stamp);
  const hasCutter = useApp((s) => partsValue(s.project, stamp).cutter);
  return (
    <div className="simple-setting">
      {measuring
        ? <p className="simple-fact"><span>Cookie size</span><b data-testid="cookie-size-measuring">Measuring…</b></p>
        : fixed
        ? <p className="simple-fact"><span>Cookie size <HelpMark what="Cookie size">{fixed === 'words' ? 'The size follows your letters. Change the letter size to change it.' : 'This stamp has a shape of its own, set in all tools.'}</HelpMark></span><b data-testid="cookie-size-fixed">{L.len(size, 1)}</b></p>
        : <NumberField label="Cookie size" description={hasCutter ? "This is the longer way across. The cutter changes with it." : "This is the longer way across."} value={size} min={5} slider={[30, 150]} disabled={locked} testId="cookie-size" onCommit={resize} />}
    </div>
  );
}

/** How deep the picture goes into the dough. Pieces with different depths are never evened out by accident. */
export function Depth({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const L = useLengths();
  const { min, max } = pictureDepth(stamp);
  const label = stamp.settings.mode === 'emboss' ? 'Height' : 'Depth';
  const description = stamp.settings.mode === 'emboss' ? 'How far the picture stands out on the cookie.' : 'How deep the picture presses into the dough.';
  if (max - min > 1e-9) {
    return (
      <div className="simple-setting">
        <p className="simple-fact"><span>{label} <HelpMark what={label}>{description} Some pieces are deeper than others. Click a piece in the picture to change its depth.</HelpMark></span><b>{L.num(min)} to {L.len(max)}</b></p>
      </div>
    );
  }
  const set = (v: number) => {
    const d = stamp.artwork.design;
    if (!d) return tryCommit(() => commands.setStampSettings(docStore, stamp.id, { detailMm: v }));
    const ids = d.entities.filter((e) => !e.locked).map((e) => e.id);
    const r = editDesign(stamp, `Picture ${fmt(v)} mm deep`, (x) => setPieceHeight(x, ids, v));
    return r.ok ? undefined : r.message;
  };
  return <NumberField label={label} description={description} value={max} min={0.1} step={0.5} slider={[0.5, 6]} disabled={locked} testId="picture-depth" onCommit={set} />;
}

type OfStamp = { n: StampNode; locked: boolean };
const setStamp = (n: StampNode, patch: Parameters<typeof commands.setStampSettings>[2]) => tryCommit(() => commands.setStampSettings(docStore, n.id, patch));

/** The choices for a stamp, one by one: the phone page (W-27) shows the same ones in another order. */
export const StampType = ({ n, locked, row }: OfStamp & { row?: boolean }) => <StampTypePicker {...(row && { row })} value={n.settings.mode} disabled={locked} testId="stamp-mode" onChange={(mode) => warn(setStamp(n, { mode }))} />;
export const StampThickness = ({ n, locked }: OfStamp) => <NumberField label="Stamp thickness" value={n.settings.backingMm} min={0} step={0.5} slider={[2, 12]} disabled={locked} testId="stamp-backingMm" onCommit={(v) => setStamp(n, { backingMm: v })} />;
export const FlipPicture = ({ n, locked }: OfStamp) => <>
  <label className="check">
    <input type="checkbox" aria-description="Flip the picture on the stamp, so the cookie reads the right way round" checked={n.settings.mirror} disabled={locked} data-testid="stamp-mirror" onChange={(e) => warn(setStamp(n, { mirror: e.target.checked }))} /> Flip picture
    <HelpMark what="Flip picture">Flips the picture on the stamp, so the cookie reads the right way round.</HelpMark>
  </label>
  <WordsBackwards on={n.id} />
</>;
export const CutterHeight = ({ n, locked }: { n: CutterNode; locked: boolean }) => <NumberField label="Cutter height" value={n.settings.heightMm} min={0} slider={[5, 40]} disabled={locked} testId="cutter-heightMm" onCommit={(v) => tryCommit(() => commands.setCutterSettings(docStore, n.id, { heightMm: v }))} />;

function HandleNote({ standard }: { standard: string }) {
  return <p className="handle-short" data-testid="handle-note">{handleShort(standard)} <HelpMark name="How does this handle go on?">{handleNote(standard)}</HelpMark></p>;
}

/** Which handle, and how large. */
function HandleKind({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const value = partsValue(useApp((s) => s.project), stamp), change = (v: Parameters<typeof changeSetParts>[1]) => warn(changeSetParts(stamp, v));
  const type = !value.hole ? 'flat' : value.lock ? 'twist' : 'pin';
  return (
    <div className="handle-line">
      <HandleTypeSelect short value={type} disabled={locked} testId="set-handle-type" onChange={(id) => change(id === 'flat' ? { hole: false } : { hole: true, lock: id === 'twist' })} />
      {type !== 'pin' && <HandleSize value={value.sizeMm} disabled={locked} testId="set-handle-size" onChange={(sizeMm) => change({ sizeMm })} />}
    </div>
  );
}
/** The same for a set without a handle of its own: then they are those of the hole, further down. Null where the handle is in the set. */
function useHole(stamp: StampNode | null, locked: boolean): ReactNode {
  const value = useApp((s) => s.project), v = stamp && partsValue(value, stamp);
  return stamp && v && !v.handle ? <><HandleKind stamp={stamp} locked={locked} />{!v.hole && <p className="hint" data-testid="set-no-hole">No hole now, so the size is not used.</p>}</> : null;
}
function HoleSection({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const hole = useHole(stamp, locked);
  return hole && <Section kind="parts" title="Hole for the handle" id="set-hole">{hole}</Section>;
}

/** The parts of the set: the cutter, the handle, the hole and the lock on and off, and which handle when it has one. */
function SetRows({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const project = useApp((s) => s.project);
  const value = partsValue(project, stamp), change = (v: Parameters<typeof changeSetParts>[1]) => warn(changeSetParts(stamp, v));
  const sharedCutter = sharedCutterOf(project, stamp.id), sharedHandle = sharedHandleOf(project, stamp.id);
  const shared = [sharedCutter && 'cutter', sharedHandle && 'handle'].filter(Boolean).join(' and ');
  const type = !value.hole ? 'flat' : value.lock ? 'twist' : 'pin', untried = type !== 'pin' && sizeNote(value.sizeMm);
  const row = (label: string, id: string, on: boolean, set: (on: boolean) => void) => (
    <label className="check" key={id}>
      <input type="checkbox" checked={on} disabled={locked} data-testid={`set-${id}`} onChange={(e) => set(e.target.checked)} /> <span>{label}</span>
    </label>
  );
  return (
    <Section kind="parts" title="Parts in this set" id="set-parts" help={helpLines(
      `Hole for the handle: ${holeNote(value.hole, isGluedMount(stamp.settings.standard))}`,
      'Lock: two small locks hold the stamp in its cutter. Make their parts on the Handles page, under Locks. Not yet tested in print. Off, the stamp sits loose in the cutter.',
      'Keep lock holes: for this same cookie, if you give its stamp the lock later. Another picture needs its lock holes in other places.',
      !value.handle && !sharedHandle && (!value.hole || takesPlateHandle(stamp.settings.standard) ? HANDLES_WHERE : HANDLE_OWN))}>
      <div className="simple-set" data-testid="set-card">
        <div className="set-switch-grid">
          {row('Cutter', 'with-cutter', value.cutter, (cutter) => change({ cutter }))}
          {row(value.hole ? 'Handle' : 'Flat handle', 'with-handle', value.handle, (handle) => change({ handle }))}
          {row('Hole for the handle', 'with-hole', value.hole, (hole) => change({ hole }))}
          {row('Lock', 'with-duolock', value.duoLock, (duoLock) => change({ duoLock }))}
          {!value.duoLock && value.cutter && row('Keep lock holes', 'keep-lock-holes', value.keepLockHoles, (keepLockHoles) => change({ keepLockHoles }))}
        </div>
        {value.handle && <HandleKind stamp={stamp} locked={locked} />}
        {untried && <p className="hint" data-testid="set-size-note">Only {handleSizes.standard} mm is print-tested. <HelpMark name="What does print-tested mean?">{untried}</HelpMark></p>}
        {value.duoLock && <p className="hint">Lock not print-tested yet.</p>}
        {shared && <p className="hint" data-testid="set-shared">Same {shared} as your other cookies.</p>}
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------- everything else */

function OtherPart({ n }: { n: SceneNode }) {
  const L = useLengths();
  const locked = useApp((s) => isEffectivelyLocked(s.project, n.id));
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  return (
    <Panel label="Properties">
      <Head n={n} locked={locked} />
      {locked && <Locked n={n} />}
      <Issues result={result} only="problems" />
      {n.kind === 'text' && <Section kind="picture" title="Text" id="simple-words"><TextFields n={n} locked={locked} /></Section>}
      <Section kind="size" title={n.kind === 'mesh' ? `Size, ${L.unit}` : 'Size'} id="simple-size">
        {n.kind === 'primitive' && primitiveDefs[n.primitive].params.map((d) => (
          <NumberField key={d.key} label={d.label} value={n.params[d.key]!} unit={d.unit} min={d.min} max={d.max} step={d.unit === 'count' ? 1 : 0.5} integer={d.integer} slider={sliderEnds(d.min, d.max, n.params[d.key]!)} disabled={locked} testId={`param-${d.key}`}
            onCommit={(v) => tryCommit(() => commands.setParams(docStore, n.id, { [d.key]: v }))} />
        ))}
        {n.kind === 'mechanical' && <MechFields n={n} locked={locked} />}
        {n.kind === 'mesh' && <MeshSize n={n} locked={locked} />}
        {n.kind === 'imported' && <ImportedSize n={n} result={result} locked={locked} />}
        {n.kind === 'profile' && (() => {
          const [w, d] = profileSize(n.regions, n.height);
          const foot = (from: number) => (v: number) => tryCommit(() => commands.resize(docStore, n.id, [v / from, v / from, 1]));
          return (
            <>
              <NumberField label="Width" value={w} min={0.1} slider={sliderEnds(1, undefined, w)} disabled={locked} testId="profile-width" onCommit={foot(w)} />
              <NumberField label="Depth" value={d} min={0.1} slider={sliderEnds(1, undefined, d)} disabled={locked} testId="profile-depth" onCommit={foot(d)} />
              <NumberField label="Height" value={n.height} min={0.01} max={1000} step={0.5} slider={[0.5, 50]} disabled={locked} testId="profile-height" onCommit={(v) => tryCommit(() => commands.setProfileHeight(docStore, n.id, v))} />
            </>
          );
        })()}
        {n.kind === 'text' && <NumberField label="Height" value={n.heightMm} min={0.1} max={1000} step={0.5} slider={[0.5, 50]} disabled={locked} testId="text-height" onCommit={(v) => tryCommit(() => commands.setTextHeight(docStore, n.id, v))} />}
      </Section>
      <Section kind="shape" title="Solid or cut-out" id="simple-role" defaultOpen={n.role === 'hole'}>
        <div className="segmented" role="radiogroup" aria-label="Solid or cut-out">
          {(['solid', 'hole'] as const).map((r) => (
            <button key={r} type="button" role="radio" aria-checked={n.role === r} className={n.role === r ? 'on' : ''} disabled={locked} onClick={() => warn(tryCommit(() => commands.setRole(docStore, [n.id], r)))}>{r === 'solid' ? 'Solid' : 'Cut-out'}</button>
          ))}
        </div>
      </Section>
      {isPiece(n) ? <PutBack piece={n.id} disabled={locked} />
        : n.kind === 'group' && <button type="button" className="btn" disabled={locked} onClick={A.ungroupSelection}>Take them apart</button>}
      {(n.kind === 'sketch' || n.kind === 'loft' || n.kind === 'sweep') && <p className="hint">This part was drawn in all tools. Its drawing can be changed there.</p>}
      <Issues result={result} only="notes" />
      <Changed n={n} />
      <HistorySection n={n} locked={locked} />
      <Colour ids={[n.id]} />
      <Foot />
    </Panel>
  );
}
