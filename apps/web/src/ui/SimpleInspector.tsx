/**
 * The properties panel in simple mode (W-16c): what is selected, what it looks like, and the few
 * things people change about it. Everything else stays in "All tools"; a setting that was changed
 * there is named here in one line, so nothing that matters is hidden (docs/design/FRIENDLY_UI.md).
 */
import { LockChoices } from './LockChoices';
import { isGluedMount, takesPlateHandle } from '@charm-studio/defaults';
import { useState, type ReactNode } from 'react';
import { aabb } from '@charm-studio/core';
import { StampTypePicker } from './StampTypePicker';
import { commands, cutPieceOfSet, isEffectivelyLocked, isPiece, primitiveDefs, profileSize, setPartsOf, sharedCutterOf, sharedHandleOf, type NodeId, type SceneNode, type StampNode } from '@charm-studio/document';
import { Cookie, Copy, Download, Image, PenLine, Plus, Ruler, Trash2, Type } from 'lucide-react';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { editDesign, resizeDesign, setPieceHeight } from '../state/design';
import { openPage } from '../state/pages';
import { useSplit } from '../state/split';
import { showAllTools } from '../state/tabs';
import { useAppTab } from '../state/uiMode';
import { livePieces, useWorkspace } from '../state/workspace';
import { ArtworkSelection } from './ArtworkSelection';
import { ColourRow } from './ColourRow';
import { ColourOrFilament } from './FilamentChoice';
import { CutPanel } from './CutPanel';
import { Issues } from './CookieInspector';
import { ThinNotice } from './DesignPieces';
import { HistorySection } from './FeatureInspector';
import { openAddPanel } from './Library';
import { NumberField, NumberHint, sliderEnds } from './NumberField';
import { PartHead } from './PartHead';
import { partPicture } from './PartPicture';
import { Section } from './Section';
import { HANDLE_OWN, HANDLES_WHERE, handleNote, holeNote } from './handleWords';
import { HandleChoices } from './HandleChoice';
import { changeSetParts, partsValue } from './setPartsChange';
import { artworkLongest, changedSettings, pictureDepth, plainKind, plainPurpose } from './simpleParts';
import { editPicture, stampFor } from './stampActions';
import { fmt } from './expr';
import { useLengths } from '../state/units';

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
  if (selection.length > 1) return <Several ids={selection} />;
  const n = selection.length ? project.nodes[selection[0]!] : undefined;
  if (!n) return <Nothing />;
  // Pieces of the picture are the selection: their panel takes over until the user goes back.
  if (!splitter && n.kind === 'stamp' && livePieces(n, pieceSel).length) return <ArtworkSelection />;
  if (cutting) return <Cut key={n.id} n={n} />;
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
    <div className="simple-setting">
      <button type="button" className="btn" disabled={disabled} data-testid="part-uncut" onClick={() => A.putBackTogether(piece)}>Put it back together</button>
      <p className="hint">The whole part comes back, and its other pieces go.</p>
    </div>
  );
}

function Panel({ label, children }: { label: string; children: ReactNode }) {
  return <section className="panel inspector simple" aria-label={label}>{children}</section>;
}

/* ---------------------------------------------------------------- nothing selected */

function Nothing() {
  const splitter = useAppTab() === 'splitter';
  const project = useApp((s) => s.project);
  const stamps = Object.values(project.nodes).filter((n): n is StampNode => n.kind === 'stamp');
  if (!project.rootIds.length) {
    return (
      <Panel label="Properties">
        <h2 className="simple-title">Start with a cookie</h2>
        <p className="simple-lead">Pick a shape, use a picture or type some words. You get a cutter and a stamp.</p>
        <div className="simple-stack">
          <button type="button" className="btn btn-primary btn-main" data-testid="next-shape" onClick={() => openPage('studio')}><Cookie aria-hidden /> Pick a shape</button>
          <button type="button" className="btn" data-testid="next-picture" onClick={() => openPage('picture')}><Image aria-hidden /> Use a picture</button>
          <button type="button" className="btn" data-testid="next-words" onClick={() => openPage('text')}><Type aria-hidden /> Type some words</button>
        </div>
      </Panel>
    );
  }
  return (
    <Panel label="Properties">
      <h2 className="simple-title">Click a part to change it</h2>
      <p className="simple-lead">Click it in the 3D view or in the list above. What you can change about it shows here.</p>
      <h3 className="simple-sub">Or</h3>
      <div className="simple-stack">
        {!splitter && stamps.length === 1 && <button type="button" className="btn" data-testid="next-edit" onClick={() => editPicture(stamps[0]!.id)}><PenLine aria-hidden /> Edit the picture</button>}
        {!splitter && <button type="button" className="btn" data-testid="next-add" onClick={openAddPanel}><Plus aria-hidden /> Add something</button>}
        <button type="button" className="btn" data-testid="next-save" onClick={() => openPage('export')}><Download aria-hidden /> Save for printing</button>
      </div>
    </Panel>
  );
}

/* ---------------------------------------------------------------- several selected */

function Several({ ids }: { ids: readonly NodeId[] }) {
  const project = useApp((s) => s.project);
  const locked = ids.some((id) => isEffectivelyLocked(project, id));
  return (
    <Panel label="Properties">
      <h2 className="simple-title">{ids.length} parts selected</h2>
      <p className="simple-lead">Move or turn them together, or click one part to change it.</p>
      <div className="simple-pair">
        <button type="button" className="btn" disabled={locked} onClick={() => A.duplicateSelection()}><Copy aria-hidden /> Copy</button>
        <button type="button" className="btn" disabled={locked} onClick={() => A.deleteSelection()}><Trash2 aria-hidden /> Delete</button>
      </div>
      <Colour ids={ids} />
      {locked && <p className="hint">One of them is locked. Unlock it in the list above to change it.</p>}
    </Panel>
  );
}

/* ---------------------------------------------------------------- the top of every part */

const Head = ({ n, locked }: { n: SceneNode; locked: boolean }) => <PartHead n={n} locked={locked} kind={plainKind(n)} purpose={plainPurpose(n)} />;

function Locked({ n }: { n: SceneNode }) {
  return (
    <div className="notice issue issue-info">
      <p>{n.locked ? 'This part is locked, so it cannot change by accident.' : 'This part is in a locked group.'}</p>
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
      Also changed: {list.join(', ')}. <button type="button" className="link-btn" onClick={showAllTools}>See in all tools</button>
    </p>
  );
}

/** The colour on screen; folded, because it changes nothing about the cookie. */
function Colour({ ids }: { ids: readonly NodeId[] }) {
  const locked = useApp((s) => ids.some((id) => isEffectivelyLocked(s.project, id)));
  // A part inside a group is printed with the group's filament.
  const whole = useApp((s) => ids.every((id) => s.project.nodes[id]?.parentId === null));
  return <Section kind="colour" title="Colour" id="simple-colour" defaultOpen={false}>{whole ? <ColourOrFilament ids={ids} disabled={locked} /> : <ColourRow ids={ids} disabled={locked} />}</Section>;
}

/** The end of the panel: how numbers can be typed, and where everything else is. */
function Foot({ numbers = false }: { numbers?: boolean }) {
  return (
    <div className="simple-foot">
      {numbers && <NumberHint />}
      <p className="hint">Every other setting is in all tools. <button type="button" className="link-btn" data-testid="part-all-tools" onClick={showAllTools}>Show all tools</button></p>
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
  const stampLocked = !stamp || isEffectivelyLocked(project, stamp.id);
  const piece = stamp && cutPieceOfSet(project, stamp.id);
  if (piece) {
    return (
      <Panel label="Properties">
        <Head n={n} locked={locked} />
        <p className="simple-lead" data-testid="part-cut">A part of this cookie has been cut in two. Its picture, size and parts can change again when the pieces are back together.</p>
        <PutBack piece={piece} disabled={false} />
        <Colour ids={[n.id]} />
        <Foot />
      </Panel>
    );
  }
  return (
    <Panel label="Properties">
      <Head n={n} locked={locked} />
      {locked && <Locked n={n} />}
      {stamp && (
        <Section kind="picture" title="Picture" id="simple-picture">
          <div className="simple-stack">
            <button type="button" className={`btn btn-main${n.kind === 'stamp' ? ' btn-primary' : ''}`} data-testid="set-edit-artwork" onClick={() => editPicture(stamp.id)}><PenLine aria-hidden /> Edit the picture</button>
            {n.kind === 'stamp' && (n.artwork.text
              ? <button type="button" className="btn" disabled={locked} data-testid="stamp-edit-text" onClick={() => openPage('text', n.id)}><Type aria-hidden /> Change the words</button>
              : <button type="button" className="btn" disabled={locked} data-testid="stamp-replace-artwork" title="Put another picture on this stamp. The cutter and the handle stay." onClick={() => openPage('picture', n.id)}><Image aria-hidden /> Use another picture</button>)}
          </div>
          {n.kind === 'stamp' && <Depth stamp={n} locked={locked} />}
        </Section>
      )}
      {n.kind !== 'handle' && (stamp || n.kind === 'cutter') && (
        <Section kind="size" title="Size" id="simple-size">
          {stamp && <CookieSize key={stamp.id} stamp={stamp} locked={stampLocked} />}
          {stamp && <button type="button" className="btn" data-testid="set-more-sizes" title="Make this cookie small, medium or large as well. This one stays as it is." onClick={() => openPage('sizes', stamp.id)}><Ruler aria-hidden /> Make more sizes</button>}
          {n.kind === 'cutter' && <NumberField label="Cutter height" value={n.settings.heightMm} min={0} slider={[5, 40]} disabled={locked} testId="cutter-heightMm" onCommit={(v) => tryCommit(() => commands.setCutterSettings(docStore, n.id, { heightMm: v }))} />}
        </Section>
      )}
      {/* Under the sliders that cause them: these come and go after a change and must not push a slider away from the pointer. */}
      <Issues result={result} stamp={stamp} only="problems" />
      {n.kind === 'stamp' && <ThinNotice n={n} locked={locked} simple />}
      {n.kind === 'cutter' && !stamp && <p className="hint">Its stamp was deleted, so this cutter keeps the shape it had.</p>}
      {stamp && <SetRows stamp={stamp} selected={n.id} locked={stampLocked} />}
      {n.kind === 'handle' && <HandleNote standard={n.settings.standard} />}
      <Issues result={result} stamp={stamp} only="notes" />
      <Changed n={n} />
      <HistorySection n={n} locked={locked} />
      <Colour ids={[n.id]} />
      {n.kind === 'stamp' && <Section title="More options" id="simple-more" defaultOpen={false}><StampMore n={n} locked={locked} /></Section>}
      <Foot numbers={n.kind !== 'handle'} />
    </Panel>
  );
}

/**
 * The cookie's longest side, as the stamp comes out. The stamp adds a little around the picture;
 * that part stays the same when the size changes, so the typed size is the size you get.
 */
function CookieSize({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const L = useLengths();
  const info = useApp((s) => (s.resultsProject === s.project ? s.results.get(stamp.id)?.info : undefined));
  const own = artworkLongest(stamp);
  const hasCutter = useApp((s) => partsValue(s.project, stamp).cutter);
  // The last built size, kept while the next one is being built so the number never blinks.
  const [built, setBuilt] = useState<{ around: number; w: number; d: number } | null>(null);
  if (info?.widthMm !== undefined && info.depthMm !== undefined && (built?.w !== info.widthMm || built.d !== info.depthMm || Math.abs(built.around - (Math.max(info.widthMm, info.depthMm) - own)) > 1e-9)) {
    setBuilt({ w: info.widthMm, d: info.depthMm, around: Math.max(info.widthMm, info.depthMm) - own });
  }
  // Before the first build the part around the picture is not known: a number shown or typed now would be wrong.
  const measuring = useApp((s) => s.resultsProject !== s.project) && !built;
  const around = built?.around ?? 0;
  const size = Math.round((own + around) * 100) / 100;
  // Words get their size from the letters, and a stamp with a shape of its own from that shape.
  const fixed = stamp.artwork.text && !stamp.artwork.design ? 'words' : stamp.settings.backing.shape !== 'auto' && !stamp.artwork.design ? 'shape' : null;
  const resize = (v: number) => {
    const k = (v - around) / own;
    if (!(k > 0) || !Number.isFinite(k)) return 'Type a bigger size';
    if (!stamp.artwork.design) return tryCommit(() => commands.resize(docStore, stamp.id, [k, k, 1]));
    const r = editDesign(stamp, `Cookie size ${fmt(v)} mm`, (d) => resizeDesign(d, v - around));
    return r.ok ? undefined : r.message;
  };
  return (
    <div className="simple-setting">
      {measuring
        ? <p className="simple-fact"><span>Cookie size</span><b data-testid="cookie-size-measuring">Measuring…</b></p>
        : fixed
        ? <p className="simple-fact"><span>Cookie size</span><b data-testid="cookie-size-fixed">{L.len(size, 1)}</b></p>
        : <NumberField label="Cookie size" value={size} min={5} slider={[30, 150]} disabled={locked} testId="cookie-size" onCommit={resize} />}
      <p className="hint">
        {built && <span data-testid="stamp-info">{L.size([built.w, built.d], 1)}. </span>}
        {fixed === 'words' ? 'The size follows your letters: use Change the words.' : fixed === 'shape' ? 'This stamp has a shape of its own, set in all tools.' : `This is the longer way across.${hasCutter ? ' The cutter changes with it.' : ''}`}
      </p>
    </div>
  );
}

/** How deep the picture goes into the dough. Pieces with different depths are never evened out by accident. */
function Depth({ stamp, locked }: { stamp: StampNode; locked: boolean }) {
  const L = useLengths();
  const { min, max } = pictureDepth(stamp);
  const label = stamp.settings.mode === 'emboss' ? 'How far the picture stands out' : 'How deep the picture presses';
  if (max - min > 1e-9) {
    return (
      <div className="simple-setting">
        <p className="simple-fact"><span>{label}</span><b>{L.num(min)} to {L.len(max)}</b></p>
        <p className="hint">Some pieces are deeper than others. Click a piece in the picture to change its depth.</p>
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
  return <NumberField label={label} value={max} min={0.1} step={0.5} slider={[0.5, 6]} disabled={locked} testId="picture-depth" onCommit={set} />;
}

function StampMore({ n, locked }: { n: StampNode; locked: boolean }) {
  const s = n.settings;
  const set = (patch: Parameters<typeof commands.setStampSettings>[2]) => tryCommit(() => commands.setStampSettings(docStore, n.id, patch));
  return (
    <>
      <StampTypePicker value={s.mode} disabled={locked} testId="stamp-mode" onChange={(mode) => warn(set({ mode }))} />
      <NumberField label="Stamp thickness" value={s.backingMm} min={0} step={0.5} slider={[2, 12]} disabled={locked} testId="stamp-backingMm" onCommit={(v) => set({ backingMm: v })} />
      <label className="check">
        <input type="checkbox" checked={s.mirror} disabled={locked} data-testid="stamp-mirror" onChange={(e) => warn(set({ mirror: e.target.checked }))} /> Flip the picture on the stamp, so the cookie reads the right way round
      </label>
    </>
  );
}

function HandleNote({ standard }: { standard: string }) {
  return <p className="hint" data-testid="handle-note">{handleNote(standard)}</p>;
}

/** The parts of the set: pick one to change it, or switch the cutter and the handle on and off. */
function SetRows({ stamp, selected, locked }: { stamp: StampNode; selected: NodeId; locked: boolean }) {
  const project = useApp((s) => s.project);
  const value = partsValue(project, stamp);
  const { cutterIds, handleIds } = setPartsOf(project, stamp.id);
  const sharedCutter = sharedCutterOf(project, stamp.id), sharedHandle = sharedHandleOf(project, stamp.id);
  const shared = [sharedCutter && 'cutter', sharedHandle && 'handle'].filter(Boolean).join(' and ');
  const row = (kind: 'cutter' | 'handle' | 'stamp', label: string, id: NodeId | undefined, on: boolean) => {
    const node = id ? project.nodes[id] : undefined;
    const inner = <><span className="part-thumb small">{node ? partPicture(node, project.nodes, 28) : null}</span><span className="part-words">{label}</span></>;
    return (
      <li key={kind} className={node && node.id === selected ? 'on' : ''}>
        {node
          ? <button type="button" className="part-pick" aria-current={node.id === selected ? 'true' : undefined} data-testid={`set-pick-${kind}`} onClick={() => A.setSelection([node.id])}>{inner}</button>
          : <span className="part-pick off">{inner}</span>}
        {kind !== 'stamp' && (
          <input type="checkbox" role="switch" className="switch" checked={on} disabled={locked} aria-label={`${label} in this set`} data-testid={`set-with-${kind}`}
            onChange={(e) => warn(changeSetParts(stamp, { [kind]: e.target.checked }))} />
        )}
      </li>
    );
  };
  return (
    <Section kind="parts" title="Parts in this set" id="set-parts">
      <div className="simple-set" data-testid="set-card">
      <ul className="part-list rows">
        {row('stamp', 'Stamp', stamp.id, true)}
        {row('cutter', 'Cookie cutter', cutterIds[0], value.cutter)}
        {row('handle', value.hole ? 'Handle' : 'Flat handle', handleIds[0] ?? sharedHandle ?? undefined, value.handle)}
      </ul>
      {shared && <p className="hint" data-testid="set-shared">This stamp uses the same {shared} as your other cookies.</p>}
      <HandleChoices value={value} prefix="set" disabled={locked} holeNote={holeNote(value.hole, isGluedMount(stamp.settings.standard))} onChange={(v) => warn(changeSetParts(stamp, v))} />
      <LockChoices value={value} prefix="set" disabled={locked} onChange={(v) => warn(changeSetParts(stamp, v))} />
      {!value.handle && !sharedHandle && <p className="hint" data-testid="set-handles-where">{!value.hole || takesPlateHandle(stamp.settings.standard) ? HANDLES_WHERE : HANDLE_OWN}</p>}
      </div>
    </Section>
  );
}

/* ---------------------------------------------------------------- everything else */

function OtherPart({ n }: { n: SceneNode }) {
  const L = useLengths();
  const locked = useApp((s) => isEffectivelyLocked(s.project, n.id));
  const result = useApp((s) => (s.resultsProject === s.project ? s.results.get(n.id) : undefined));
  const size = result?.bounds ? aabb.size(result.bounds) : null;
  return (
    <Panel label="Properties">
      <Head n={n} locked={locked} />
      {locked && <Locked n={n} />}
      <Issues result={result} only="problems" />
      {n.kind === 'text' && <button type="button" className="btn btn-primary btn-main" disabled={locked} data-testid="text-edit" onClick={() => openPage('text', n.id)}><Type aria-hidden /> Change the words</button>}
      <Section kind="size" title="Size" id="simple-size">
        {n.kind === 'primitive' && primitiveDefs[n.primitive].params.map((d) => (
          <NumberField key={d.key} label={d.label} value={n.params[d.key]!} unit={d.unit} min={d.min} max={d.max} step={d.unit === 'count' ? 1 : 0.5} integer={d.integer} slider={sliderEnds(d.min, d.max, n.params[d.key]!)} disabled={locked} testId={`param-${d.key}`}
            onCommit={(v) => tryCommit(() => commands.setParams(docStore, n.id, { [d.key]: v }))} />
        ))}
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
        {size && <p className="simple-fact"><span>Size</span><b data-testid="part-size">{L.size(size, 1)}</b></p>}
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
      <Foot numbers={n.kind === 'primitive' || n.kind === 'profile' || n.kind === 'text'} />
    </Panel>
  );
}
