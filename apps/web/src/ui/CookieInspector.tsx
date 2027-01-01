/** Inspector sections for cookie-set parts: stamp, cutter (with its cross-section) and handle. */
import { useState } from 'react';
import { cutterDefaults, fixedHandleSpec, flatHandle, isBalancedMount, isFixedHandle, isGluedMount, isTwistLock, twistLockSpec, charm, cutterRevision, type ManufacturingStandard } from '@charm-studio/defaults';
import { defaultCutterSettings, defaultHandleSettings, handleSize, stampHandleSize, defaultStampSettings } from '@charm-studio/document';
import { cutterProfile, designArtwork } from '@charm-studio/contours';
import { BACKING_SHAPE_NAMES, commands, type BackingSettings, type CutterNode, type CutterSettings, type HandleNode, type HandleSettings, type StampNode, type StampSettings, type TextNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel';
import { docStore, toast, useApp } from '../state/app';
import { canWidenCookie, widenCookie } from '../state/artwork';
import { canMakeSeparate, makeSeparateCookies } from '../state/cookiesApart';
import { editDesign, setPieceHeight } from '../state/design';
import { linkedGroups } from '../state/pieceNotes';
import { mayHaveWayOut, partNotices, type NoticeFix } from './partNotices';
import { neededThickness } from './simpleParts';
import { changeSetParts } from './setPartsChange';
import { HelpMark, helpLines } from './HelpMark';
import { WayOutButton } from './WayOutButton';
import { NumberField } from './NumberField';
import { fmt } from './expr';
import { PictureLooks } from './PictureLooks';
import { Section } from './Section';
import { SetOptions } from './SetCard';
import { DesignPieces } from './DesignPieces';
import { TextFields } from './TextFields';
import { lengths, useLengths } from '../state/units';
import { WordsBackwards } from './WordsBackwards';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

/** What each fix button does: one undo step, on the stamp the note is about. */
export function applyFix(fix: NoticeFix, stamp: StampNode | null, pieces?: number[][]): void {
  if (fix === 'undo') return void docStore.undo();
  if (!stamp) return;
  if (fix === 'widen') return void widenCookie(stamp.id);
  if (fix === 'apart') return makeSeparateCookies(stamp.id);
  const s = stamp.settings;
  const error = fix === 'no-handle' ? changeSetParts(stamp, { hole: false }) : fix === 'no-lock' ? changeSetParts(stamp, { duoLock: false })
    : fix === 'thicker' ? tryCommit(() => commands.setStampSettings(docStore, stamp.id, { backingMm: neededThickness(stamp) }))
      : fix === 'fit-stamp' ? tryCommit(() => commands.setStampSettings(docStore, stamp.id, { backing: { ...s.backing, sizing: 'auto' } }))
        : (() => {
            const design = stamp.artwork.design;
            if (!design || !pieces?.length || docStore.project.nodes[stamp.id] !== stamp) return;
            const { entityOf, detailHeights } = designArtwork(design), depths = new Map<string, number>();
            for (const i of pieces.flat()) { const id = entityOf[i]; if (id) depths.set(id, Math.max(depths.get(id) ?? 0, detailHeights[i]!)); }
            const locked = new Set(design.entities.filter(e => e.locked).map(e => e.id));
            // One locked piece does not hold up the others.
            const free = linkedGroups(pieces.map(g => g.map(i => entityOf[i]!))).filter(ids => ids.every(id => depths.has(id) && !locked.has(id)));
            if (!free.length) return 'Unlock the pieces first.';
            const r = editDesign(stamp, 'Give these pieces the same depth', d => { for (const ids of free) setPieceHeight(d, ids, Math.max(...ids.map(id => depths.get(id)!))); });
            return r.ok ? undefined : r.message;
          })();
  if (error) toast(error, 'warning');
}

function fixLabel(fix: NoticeFix, stamp: StampNode | null, pieces?: number[][]): string | null {
  if (fix === 'undo') return 'Undo';
  if (!stamp || stamp.locked) return null;
  if (fix === 'no-handle') return 'Leave the hole out';
  if (fix === 'no-lock') return 'Turn the lock off';
  if (fix === 'widen') return canWidenCookie(stamp) ? 'Make it wider' : null;
  if (fix === 'apart') return canMakeSeparate(docStore.project, stamp) ? 'Make separate cookies' : null;
  if (fix === 'fit-stamp') return stamp.settings.backing.sizing === 'manual' ? 'Make the stamp fit' : null;
  if (fix === 'thicker') return neededThickness(stamp) > stamp.settings.backingMm ? `Make the stamp ${lengths().len(neededThickness(stamp))} thick` : null;
  return stamp.artwork.design && pieces?.some((g) => g.length >= 2) ? (pieces.length > 1 ? 'Give each the depth of its neighbor' : 'Give them the same depth') : null;
}

/** Notes about a part in plain words; the engine's own sentence and numbers are under "Details". */
export function Issues({ result, stamp = null, only, short = false }: { result: NodeResult | undefined; stamp?: StampNode | null; only?: 'problems' | 'notes'; /** Notes in one sentence, with the rest behind "?". */ short?: boolean }) {
  const L = useLengths();
  const list = partNotices(result).filter((n) => !only || (n.severity === 'info') === (only === 'notes'));
  if (!list.length) return null;
  return (
    <div className="notices" data-testid={only === 'notes' ? 'part-notes' : 'part-issues'}>
      {list.map((n, k) => {
        const goal = mayHaveWayOut(n), label = n.fix && fixLabel(n.fix, stamp, n.pieces), said = L.text(n.text), one = short && n.severity === 'info' ? said.match(/^.*?\.(?= |$)/)?.[0] : null, first = one && (one !== said || n.detail) ? one : null;
        return (
          <div key={`${k}:${n.text}`} className={`notice issue issue-${n.severity}`}>
            <p>{first ?? said}{first && <> <HelpMark name="What does this note mean?">{helpLines(said.slice(first.length).trim(), n.detail && L.text(n.detail))}</HelpMark></>}</p>
            {stamp && goal && <WayOutButton stamp={stamp} goal={goal} />}
            {label && <button type="button" className="btn btn-small" data-testid={`notice-fix-${n.fix}`} onClick={() => applyFix(n.fix!, stamp, n.pieces)}>{label}</button>}
            {n.detail && !first && <details><summary>Details</summary><p>{L.text(n.detail)}</p></details>}
          </div>
        );
      })}
    </div>
  );
}

function StandardSelector({ n, locked }: { n: StampNode | CutterNode | HandleNode; locked: boolean }) {
  const [message, setMessage] = useState('');
  const current = n.settings.standard;
  const target: ManufacturingStandard = current === 'legacy' ? charm.revision : 'legacy';
  const cutter = defaultCutterSettings(current === cutterRevision ? 'legacy' : cutterRevision);
  const targetLabel = n.kind === 'cutter' ? cutter.standard : target;
  const handle = defaultHandleSettings(target);
  const stamp = defaultStampSettings('deboss', target);
  const changes = n.kind === 'stamp' ? {
    standard: target, minRemainingMm: Math.max(stamp.minRemainingMm, n.settings.minRemainingMm),
    recess: { ...stamp.recess, manual: n.settings.recess.manual, enabled: n.settings.recess.enabled },
  } : n.kind === 'handle' ? handle : cutter;
  const apply = () => {
    const error = tryCommit(() => {
      if (n.kind === 'stamp' && 'recess' in changes) commands.setStampSettings(docStore, n.id, changes);
      else if (n.kind === 'handle') commands.setHandleSettings(docStore, n.id, handle);
      else commands.setCutterSettings(docStore, n.id, cutter);
    });
    setMessage(error || '');
  };
  return <details>
    <summary>Part standard · {current}</summary>
    <p className="hint">Replace this {n.kind === 'stamp' ? 'recess and minimum backing limit' : n.kind} only. Check mating parts separately. Dimensions in mm, angles in degrees.</p>
    <table className="plan-table"><thead><tr><th>Setting</th><th>Now</th><th>{targetLabel}</th></tr></thead>
      <tbody>{diffRows(n.settings, changes)}</tbody>
    </table>
    {n.kind !== 'cutter' && <p className="hint">R23.3-P1 adds a pin tip chamfer and a grip through-hole to the fin. Fit trials required.</p>}
    <button type="button" className="btn" disabled={locked} onClick={apply}>Apply {targetLabel} to this part</button>
    {message && <p role="alert">{message}</p>}
  </details>;
}

function diffRows(before: object, after: object, prefix = ''): React.ReactNode {
  return Object.entries(after).map(([k, v]) => {
    const old = Reflect.get(before, k);
    if (Object.is(old, v)) return null;
    const label = prefix + k.replace(/([A-Z])/g, ' $1').toLowerCase();
    if (v && typeof v === 'object' && old) return diffRows(old, v, label + ' ');
    return <tr key={label}><th>{label}</th><td>{String(old)}</td><td>{String(v)}</td></tr>;
  });
}

/** `rest`: the panel of the Cookie Cutter, which has the everyday settings above and these open below them. `hole`: its kind and size, when they stand here. */
export function StampSection({ n, result, locked, rest = false, hole }: { hole?: React.ReactNode; n: StampNode; result: NodeResult | undefined; locked: boolean; rest?: boolean }) {
  const L = useLengths();
  const s = n.settings;
  const set = (patch: Partial<StampSettings>) => tryCommit(() => commands.setStampSettings(docStore, n.id, patch));
  const setRecess = (patch: Partial<StampSettings['recess']>) => set({ recess: { ...s.recess, ...patch } });
  const field = (label: string, key: 'backingMm' | 'detailMm' | 'draftDeg' | 'filletMm' | 'backingClearanceMm' | 'minFaceWallMm' | 'minRemainingMm', unit = 'mm', step = 0.1, slider?: [number, number]) => (
    <NumberField label={label} value={s[key]} unit={unit} min={0} step={step} slider={slider} disabled={locked} testId={`stamp-${key}`} onCommit={(v) => set({ [key]: v })} />
  );
  const info = result?.info;
  const emboss = s.mode === 'emboss';
  const shapeNote = rest ? `The lines get wider toward their foot by the taper and the rounding; ${emboss ? 'their floor is' : 'their tops are'} as drawn.` : `${n.artwork.detail.length} detail region${n.artwork.detail.length === 1 ? '' : 's'}${n.artwork.source ? ` · from ${n.artwork.source.fileName}` : ''}. The ${emboss ? 'engraving floors are' : 'raised tops are'} the artwork exactly; the draft${s.filletMm > 0 ? ' and fillet' : ''} widen${s.filletMm > 0 ? '' : 's'} it toward the ${emboss ? 'stamp face' : 'backing'}.`;
  const lockNote = isTwistLock(s.standard) && <>{s.standard} {twistLockSpec(s.standard, stampHandleSize(s)).name} · Ø{L.size([twistLockSpec(s.standard, stampHandleSize(s)).opening, twistLockSpec(s.standard, stampHandleSize(s)).depth])} recess · {twistLockSpec(s.standard, stampHandleSize(s)).boss ? `Ø${L.len(twistLockSpec(s.standard, stampHandleSize(s)).boss)} tapered boss` : 'two ramped tabs, no boss'}. {isGluedMount(s.standard) ? 'Fit chosen by print test; glue the handle in. A full set has not been printed yet.' : 'Geometry only. Hold printing for coupon fit testing.'}</>;
  const PLACE = "The handle always sits on the pressing balance point so the stamp presses evenly, and locks with its grip along the artwork's horizontal axis. Turn it the other way for the optional vertical lock. The stamp grows around it when needed.";
  // Everyday settings first; the stamp's technical settings (standard, draft, fillets, clearances,
  // backing shape, handle recess) fold away below, each with its current value in the title.
  return (
    <>
      {!rest && <>
      <Section kind="size" title="Stamp" id="stamp-main">
        <PictureLooks key={n.id} stamp={n} locked={locked} />
        <div className="segmented" role="radiogroup" aria-label="Stamp type">
          <button type="button" role="radio" aria-checked={!emboss} className={!emboss ? 'on' : ''} disabled={locked} data-testid="stamp-mode-deboss" title="Debossing stamp: the artwork stands up and presses into the dough" onClick={() => void set({ mode: 'deboss' })}>Raised</button>
          <button type="button" role="radio" aria-checked={emboss} className={emboss ? 'on' : ''} disabled={locked} data-testid="stamp-mode-emboss" title="Embossing stamp: the artwork is cut into the face and stands up on the cookie" onClick={() => void set({ mode: 'emboss' })}>Engraved</button>
        </div>
        {n.artwork.design ? <p className="hint">Edit each piece in the parts list.</p> : field(emboss ? 'Engraving depth' : 'Raised height', 'detailMm', 'mm', 0.1, [0.5, 6])}
        {field('Backing', 'backingMm', 'mm', 0.1, [2, 12])}
        {emboss && info?.delicateDepthMm !== undefined && (
          <button className="btn" disabled={locked} onClick={() => void set({ detailMm: info.delicateDepthMm })}>
            Use {L.len(info.delicateDepthMm)} depth for delicate strokes
          </button>
        )}
        <label className="check" title="Mirror so the imprint reads correctly">
          <input type="checkbox" aria-description="Mirror so the imprint reads correctly" checked={s.mirror} disabled={locked} onChange={(e) => void set({ mirror: e.target.checked })} data-testid="stamp-mirror" /> Flip picture
        </label>
        <WordsBackwards on={n.id} />
      </Section>
      <SetOptions stamp={n} locked={locked} />
      <Issues result={result} stamp={n} />
      <DesignPieces n={n} locked={locked} />
      </>}
      <Section kind="shape" title={rest ? 'Edges and rounding' : 'Shape details'} id="stamp-advanced" defaultOpen={rest} help={rest ? shapeNote : undefined} hint={rest ? s.standard : `${s.standard} · draft ${fmt(s.draftDeg)}°`}>
        <StandardSelector key={n.id} n={n} locked={locked} />
        {!rest && field('Draft per side', 'draftDeg', 'deg', 0.5)}
        <label className="check">
          <input type="checkbox" checked={s.filletAuto} disabled={locked} onChange={(e) => void set({ filletAuto: e.target.checked })} /> {rest ? 'Rounding at the foot' : emboss ? 'Floor fillet' : 'Root fillet'}: automatic
        </label>
        {field(rest ? (s.filletAuto ? 'Rounding up to' : 'Rounding') : s.filletAuto ? 'Fillet up to' : 'Fillet radius', 'filletMm', 'mm', 0.1)}
        {field(rest ? 'Edge around picture' : 'Backing edge clearance', 'backingClearanceMm', 'mm', 0.5)}
        {emboss && field(rest ? 'Thinnest wall' : 'Wall between engravings', 'minFaceWallMm')}
        {emboss && field(rest ? 'Thinnest floor' : 'Minimum remaining', 'minRemainingMm')}
        {!rest && <p className="hint">{shapeNote}</p>}
      </Section>
      <BackingSection n={n} result={result} locked={locked} open={rest} />
      {(!rest || s.recess.enabled || hole) && <Section kind="parts" title={rest ? 'Hole for the handle' : 'Handle recess'} id="stamp-recess" defaultOpen={rest} help={rest ? <>{lockNote} {isBalancedMount(s.standard) && PLACE}</> : undefined} hint={s.recess.enabled ? (isTwistLock(s.standard) ? twistLockSpec(s.standard, stampHandleSize(s)).name : 'on') : 'off'}>
        {hole}
        {!rest && <label className="check">
          <input type="checkbox" checked={s.recess.enabled} disabled={locked} onChange={(e) => { const error = changeSetParts(n, { hole: e.target.checked }); if (error) toast(error, 'warning'); }} data-testid="recess-enabled" /> Recess for the handle
        </label>}
        {s.recess.enabled && (
          <>
            <NumberField label="Margin to edge" value={s.recess.marginMm} min={0} step={0.5} disabled={locked} onCommit={(v) => setRecess({ marginMm: v })} />
            {isTwistLock(s.standard) ? (
              rest ? null : <p className="hint">{lockNote}</p>
            ) : <>
            <div className="xyz">
              <NumberField label="Width" value={s.recess.widthMm} min={1} step={0.1} disabled={locked} onCommit={(v) => setRecess({ widthMm: v })} />
              <NumberField label="Length" value={s.recess.lengthMm} min={1} step={0.1} disabled={locked} onCommit={(v) => setRecess({ lengthMm: v })} />
              <NumberField label="Depth" value={s.recess.depthMm} min={0.1} step={0.1} disabled={locked} testId="recess-depth" onCommit={(v) => setRecess({ depthMm: v })} />
            </div>
            <NumberField label="Wall chamfer" value={s.recess.chamferDeg} unit="deg" min={0} step={1} disabled={locked} testId="recess-chamfer" onCommit={(v) => setRecess({ chamferDeg: v })} />
            {s.recess.chamferDeg > 0 && <NumberField label="Straight part" value={s.recess.straightMm} min={0} step={0.1} disabled={locked} testId="recess-straight" onCommit={(v) => setRecess({ straightMm: v })} />}
            <label className="check">
              <input type="checkbox" checked={s.recess.pin.enabled} disabled={locked} data-testid="recess-pin" onChange={(e) => void setRecess({ pin: { ...s.recess.pin, enabled: e.target.checked } })} /> Locating pin in the center
            </label>
            {s.recess.pin.enabled && (
              <>
                <NumberField label="Pin Ø at the ceiling" value={s.recess.pin.rootDiameterMm} min={0.4} step={0.01} disabled={locked} onCommit={(v) => setRecess({ pin: { ...s.recess.pin, rootDiameterMm: v } })} />
                <NumberField label="Pin Ø at the back" value={s.recess.pin.tipDiameterMm} min={0.4} step={0.01} disabled={locked} onCommit={(v) => setRecess({ pin: { ...s.recess.pin, tipDiameterMm: v } })} />
              </>
            )}
            </>}
            {isBalancedMount(s.standard) ? (
              <>
                {!rest && info?.recessX !== undefined && (
                  <p className="readout" data-testid="recess-info">
                    On the pressing balance point at {L.num(info.recessX)}, {L.len(info.recessY!)} · locks horizontal, or vertical as an option
                  </p>
                )}
                {!rest && <p className="hint">{PLACE}</p>}
              </>
            ) : <>
              <label className="check">
                <input
                  type="checkbox"
                  checked={s.recess.manual === null}
                  disabled={locked}
                  data-testid="recess-auto"
                  onChange={(e) =>
                    void setRecess({ manual: e.target.checked ? null : { x: info?.recessX ?? 0, y: info?.recessY ?? 0, angleDeg: info?.recessAngleDeg ?? 0 } })
                  }
                />{' '}
                Place automatically near the pressing center
              </label>
              {s.recess.manual ? (
                <div className="xyz">
                  <NumberField label="X" value={s.recess.manual.x} step={0.5} disabled={locked} testId="recess-x" onCommit={(v) => setRecess({ manual: { ...s.recess.manual!, x: v } })} />
                  <NumberField label="Y" value={s.recess.manual.y} step={0.5} disabled={locked} testId="recess-y" onCommit={(v) => setRecess({ manual: { ...s.recess.manual!, y: v } })} />
                  <NumberField label="Angle" value={s.recess.manual.angleDeg} unit="deg" step={15} disabled={locked} onCommit={(v) => setRecess({ manual: { ...s.recess.manual!, angleDeg: v } })} />
                </div>
              ) : (
                info?.recessX !== undefined && (
                  <p className="readout" data-testid="recess-info">
                    At {L.num(info.recessX)}, {L.len(info.recessY!)}, turned {fmt(info.recessAngleDeg!)}°
                  </p>
                )
              )}
            </>}
          </>
        )}
      </Section>}
    </>
  );
}

export function CutterSection({ n, result, locked, rest = false }: { n: CutterNode; result: NodeResult | undefined; locked: boolean; rest?: boolean }) {
  const L = useLengths();
  const s = n.settings;
  const set = (key: Exclude<keyof CutterSettings, 'standard' | 'keepLockHoles'>) => (v: number) => tryCommit(() => commands.setCutterSettings(docStore, n.id, { [key]: v }));
  const f = (label: string, key: Exclude<keyof CutterSettings, 'standard' | 'keepLockHoles'>, step = 0.5, slider?: [number, number]) => (
    <NumberField label={label} value={s[key]} min={0} step={step} slider={slider} disabled={locked} testId={`cutter-${key}`} onCommit={set(key)} />
  );
  return (
    <>
    {s.cuttingEdgeMm < cutterDefaults.cuttingEdgeMm && <p role="alert" className="notice issue issue-warning">This cutting edge is thinner than the {L.fixed(cutterDefaults.cuttingEdgeMm, 2)} {L.unit} standard.</p>}
    {!rest && <Section kind="size" title="Cutter" id="cutter-main">
      {f('Height', 'heightMm', 1, [5, 40])}
      {f('Clearance per side', 'clearanceMm', 0.1)}
      {result?.info?.clearanceMm !== undefined && (
        <p className="readout" data-testid="cutter-clearance-measured">Measured clearance to the stamp: {L.len(result.info.clearanceMm, 3)}</p>
      )}
    </Section>}
    <Section kind="shape" title={rest ? 'Wall and rim' : 'Wall and lip'} id="cutter-advanced" defaultOpen={rest} help={rest ? 'The inner wall is vertical; the outside tapers to the cutting edge.' : undefined} hint={`${s.standard} · edge ${L.len(s.cuttingEdgeMm)}`}>
      <StandardSelector key={n.id} n={n} locked={locked} />
      {!rest && <p className="hint">The inner wall is vertical; the outside tapers to the cutting edge.</p>}
      <CutterSectionView s={s} />
      <div className="xyz">
        {!rest && f('Wall at base', 'baseWallMm', 0.1)}
        {f('Cutting edge', 'cuttingEdgeMm', 0.1)}
      </div>
      <div className="xyz">
        {f(rest ? 'Rim sticks out' : 'Lip extension', 'lipExtensionMm')}
        {f(rest ? 'Rim slopes up to' : 'Lip height', 'lipHeightMm')}
      </div>
      <div className="xyz">
        {f(rest ? 'Rim thickness' : 'Lip flange', 'lipFlangeMm', 0.1)}
        {s.standard === 'legacy' && f(rest ? 'Rim rounding' : 'Lip fillet', 'lipFilletMm', 0.1)}
      </div>
    </Section>
    </>
  );
}

/**
 * Cross-section through the cutter wall (spec §10.2), drawn from the same profile the solid is
 * built from, with every dimension labelled. The stamp edge is on the left.
 */
export function CutterSectionView({ s }: { s: CutterSettings }) {
  const L = useLengths();
  const H = s.heightMm, zf = s.lipFlangeMm;
  const lipW = s.baseWallMm + s.lipExtensionMm;

  let levels: { z: number; s: number }[];
  try {
    levels = cutterProfile(s);
  } catch {
    return null;
  }
  // Profile in (r, z): r = distance outward from the inner wall.
  const outer = levels.map((l) => [s.cuttingEdgeMm + l.s, l.z + zf] as const);
  const pts: (readonly [number, number])[] = [[0, 0], [0, H], ...outer, [lipW, zf], [lipW, 0]];
  const W = s.clearanceMm + lipW + 9, Hs = H + 4;
  const k = Math.min(250 / W, 260 / Hs);
  const X = (r: number) => (r + s.clearanceMm + 5) * k;
  const Y = (z: number) => (H + 2 - z) * k;
  const d = pts.map(([r, z], i) => `${i ? 'L' : 'M'}${X(r).toFixed(1)},${Y(z).toFixed(1)}`).join(' ') + 'Z';
  const label = (x: number, y: number, t: string, anchor: 'start' | 'middle' | 'end' = 'start') => (
    <text x={x} y={y} fontSize={10} textAnchor={anchor} fill="currentColor">{t}</text>
  );
  return (
    <svg className="cutter-section" viewBox={`0 0 ${(W * k).toFixed(0)} ${(Hs * k).toFixed(0)}`} width="100%" role="img" aria-label="Cutter cross-section" data-testid="cutter-section">
      <line x1={X(-s.clearanceMm)} y1={Y(0)} x2={X(-s.clearanceMm)} y2={Y(H * 0.6)} stroke="currentColor" strokeDasharray="3 3" opacity={0.6} />
      {label(X(-s.clearanceMm) - 3, Y(H * 0.6) - 4, 'stamp edge', 'end')}
      <path d={d} className="cutter-profile" />
      {label(X(s.cuttingEdgeMm / 2), Y(H) - 4, `edge ${L.num(s.cuttingEdgeMm)}`, 'middle')}
      {label(X(s.baseWallMm) + 4, Y(s.lipHeightMm) - 2, `wall ${L.num(s.baseWallMm)} at ${L.num(s.lipHeightMm)}`)}
      {label(X(lipW) + 3, Y(zf / 2) + 3, `lip ${L.num(lipW)}`)}
      {label(X(-s.clearanceMm / 2), Y(0) + 12, L.num(s.clearanceMm), 'middle')}
      {label(X(lipW / 2) + 2, Y(H / 2), `${L.num(H)} high`)}
    </svg>
  );
}

export function HandleSection({ n, locked }: { n: HandleNode; locked: boolean }) {
  const L = useLengths();
  const s = n.settings;
  if (isFixedHandle(s.standard)) {
    const t = fixedHandleSpec(s.standard, handleSize(s));
    const flat = s.standard === flatHandle.revision;
    return (
    <Section kind="parts" title={`${t.revision} ${t.name}`}>
      <p>Fixed Ø{L.fixed(t.diameter, 2)} {L.unit} base · {L.len(t.height)} grip · Ø{L.len(t.hole)} opening</p>
      {flat ? <p className="hint">Print upright in PLA Tough+. For a stamp with no recess: glue it onto the back, on the pressing balance point. It stands as high as the recessed handle. Not printed yet.</p> : <p className="hint">Print upright in PLA Tough+. Insert diagonally and turn 45° to engage{t.name === 'WedgeLock' ? ': it tightens until it stops' : ''}. {isGluedMount(s.standard) ? 'Glue it in: friction alone wears loose. Fit chosen by print test; a full set has not been printed yet.' : 'Reverse to release. Geometry only. Hold printing for coupon fit testing.'}</p>}
    </Section>
    );
  }
  const commit = (patch: Partial<HandleSettings>) => tryCommit(() => commands.setHandleSettings(docStore, n.id, patch));
  type NumKey = { [K in keyof HandleSettings]: HandleSettings[K] extends number ? K : never }[keyof HandleSettings];
  const f = (label: string, key: NumKey, step = 0.5, unit = 'mm') => (
    <NumberField label={label} value={s[key]} unit={unit} min={0} step={step} disabled={locked} testId={`handle-${key}`} onCommit={(v) => commit({ [key]: v })} />
  );
  const fin = (label: string, key: keyof HandleSettings['fin'], step = 0.1) => (
    <NumberField label={label} value={s.fin[key]} min={0} step={step} disabled={locked} testId={`handle-fin-${key}`} onCommit={(v) => commit({ fin: { ...s.fin, [key]: v } })} />
  );
  const hole = (label: string, key: Exclude<keyof HandleSettings['pinHole'], 'enabled'>) => (
    <NumberField label={label} value={s.pinHole[key]} min={0} step={0.01} disabled={locked} testId={`handle-hole-${key}`} onCommit={(v) => commit({ pinHole: { ...s.pinHole, [key]: v } })} />
  );
  return (
    <>
      <Section kind="parts" title="Style">
        <StandardSelector key={n.id} n={n} locked={locked} />
        <div className="segmented" role="radiogroup" aria-label="Handle style">
          {(['fin', 'knob'] as const).map((st) => (
            <button key={st} type="button" role="radio" aria-checked={s.style === st} className={s.style === st ? 'on' : ''} disabled={locked} data-testid={`handle-style-${st}`} onClick={() => void commit({ style: st })}>
              {st === 'fin' ? 'Fin' : 'Round knob'}
            </button>
          ))}
        </div>
        <p className="hint">{s.style === 'fin' ? 'A flat grip as deep as the base. Print on its side and inspect bridges before use.' : 'A round stem that widens to the grip at 45°, so it prints standing on its base without supports.'}</p>
      </Section>
      <Section kind="size" title="Mounting base">
        {f('Width', 'baseWidthMm', 0.1)}
        {f('Length', 'baseLengthMm', 0.1)}
        {f('Thickness', 'baseThicknessMm', 0.1)}
        {f('Chamfer angle', 'baseChamferDeg', 1, 'deg')}
        {s.baseChamferDeg > 0 && f('Straight part', 'baseStraightMm', 0.1)}
        <label className="check">
          <input type="checkbox" checked={s.pinHole.enabled} disabled={locked} data-testid="handle-hole-enabled" onChange={(e) => void commit({ pinHole: { ...s.pinHole, enabled: e.target.checked } })} /> Hole for the socket's locating pin
        </label>
        {s.pinHole.enabled && (
          <>
            {s.standard === charm.revision && <div className="segmented">{charm.socketTrialsMm.map((d) =>
              <button type="button" key={d} disabled={locked} onClick={() => void commit({ pinHole: { ...s.pinHole, diameterMm: d, bottomDiameterMm: d, entranceChamferMm: 0 } })}>Ø{L.fixed(d, 2)}</button>)}</div>}
            {hole('Hole Ø', 'diameterMm')}
            {hole('Hole Ø at the bottom', 'bottomDiameterMm')}
            {hole('Hole depth', 'depthMm')}
            {hole('Entrance chamfer', 'entranceChamferMm')}
          </>
        )}
      </Section>
      {s.style === 'fin' ? (
        <Section kind="shape" title="Fin">
          {fin('Thickness at the root', 'rootThicknessMm')}
          {fin('Thickness at the top', 'topThicknessMm')}
          {fin('Height', 'heightMm', 0.5)}
          {fin('Root fillet', 'rootFilletMm')}
          {fin('Top rounding', 'topRoundMm')}
        </Section>
      ) : (
        <Section kind="shape" title="Knob">
          {f('Stem Ø', 'stemDiameterMm')}
          {f('Stem height', 'stemHeightMm')}
          {f('Grip Ø', 'gripDiameterMm')}
          {f('Grip height', 'gripHeightMm')}
          {f('Top rounding', 'topRoundMm')}
        </Section>
      )}
    </>
  );
}

/** Backing shape and size (spec §13). The design is never scaled or cut to fit the backing. */
function BackingSection({ n, result, locked, open }: { n: StampNode; result: NodeResult | undefined; locked: boolean; open: boolean }) {
  const L = useLengths();
  const project = useApp((s) => s.project);
  const b = n.settings.backing;
  const set = (patch: Partial<BackingSettings>) => tryCommit(() => commands.setStampSettings(docStore, n.id, { backing: { ...b, ...patch } }));
  const info = result?.info;
  const profiles = Object.values(project.nodes).filter((x) => x.kind === 'profile');
  const tooSmall = result?.issues?.some((i) => i.code === 'backing-too-small');
  const minW = info?.backingMinWidthMm, minH = info?.backingMinHeightMm;
  const up = (v: number) => Math.ceil(v * 10) / 10;
  // `open` is the panel of the Cookie Cutter, which says it in everyday words.
  const plate = open ? 'stamp' : 'backing';
  const about = b.shape === 'auto' ? `The ${plate} follows the outside of the design; separate parts are joined into one piece.` : `The design keeps its size and stays centered; it is never cut or scaled to fit the ${plate}.`;
  const nameOf = (k: BackingSettings['shape']) => (open && k === 'auto' ? 'Follow the picture' : open && k === 'custom' ? 'Your own shape' : BACKING_SHAPE_NAMES[k]);
  const shapes = (Object.keys(BACKING_SHAPE_NAMES) as BackingSettings['shape'][]).filter((k) => k !== 'custom' || profiles.length > 0 || b.shape === 'custom');
  return (
    <Section kind="shape" title={open ? 'Stamp shape' : 'Backing shape'} id="stamp-backing" defaultOpen={open} help={open ? about : undefined} hint={nameOf(b.shape)}>
      <label className="field">
        <span className="field-label">Shape</span>
        <select
          value={b.shape}
          disabled={locked}
          data-testid="backing-shape"
          onChange={(e) => {
            const shape = e.target.value as BackingSettings['shape'];
            if (shape === 'custom' && !b.custom) {
              const p = profiles[0];
              if (p && p.kind === 'profile') return void set({ shape, custom: p.regions, sizing: 'auto' });
            }
            void set({ shape });
          }}
        >
          {shapes.map((k) => (
            <option key={k} value={k}>{nameOf(k)}</option>
          ))}
        </select>
      </label>
      {b.shape === 'custom' && profiles.length > 0 && (
        <label className="field">
          <span className="field-label">{open ? 'Shape from' : 'Outline from'}</span>
          <select
            defaultValue=""
            disabled={locked}
            onChange={(e) => {
              const p = project.nodes[e.target.value];
              if (p && p.kind === 'profile') void set({ custom: p.regions });
            }}
          >
            <option value="" disabled>{open ? 'Choose a shape of yours…' : 'Choose an imported outline…'}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </label>
      )}
      {b.shape !== 'auto' && (
        <>
          <div className="segmented" role="radiogroup" aria-label={open ? 'Stamp size' : 'Backing size'}>
            <button type="button" role="radio" aria-checked={b.sizing === 'auto'} className={b.sizing === 'auto' ? 'on' : ''} disabled={locked} data-testid="backing-auto" onClick={() => void set({ sizing: 'auto' })}>Fit the design</button>
            <button
              type="button"
              role="radio"
              aria-checked={b.sizing === 'manual'}
              className={b.sizing === 'manual' ? 'on' : ''}
              disabled={locked}
              data-testid="backing-manual"
              onClick={() => void set({ sizing: 'manual', widthMm: up(info?.widthMm ?? b.widthMm), heightMm: up(info?.depthMm ?? b.heightMm) })}
            >
              Manual size
            </button>
          </div>
          {b.sizing === 'manual' && (
            <div className="xyz">
              <NumberField label="Width" value={b.widthMm} unit="mm" min={1} max={2000} step={1} disabled={locked} testId="backing-width" onCommit={(v) => set({ widthMm: v, ...(b.shape === 'square' || b.shape === 'circle' ? { heightMm: v } : {}) })} />
              {b.shape !== 'square' && b.shape !== 'circle' && b.shape !== 'custom' && (
                <NumberField label="Height" value={b.heightMm} unit="mm" min={1} max={2000} step={1} disabled={locked} testId="backing-height" onCommit={(v) => set({ heightMm: v })} />
              )}
            </div>
          )}
          {b.shape === 'roundedRect' && <NumberField label="Corner radius" value={b.cornerRadiusMm} unit="mm" min={0} max={500} step={0.5} disabled={locked} onCommit={(v) => set({ cornerRadiusMm: v })} />}
          {b.shape === 'star' && (
            <div className="xyz">
              <NumberField label="Points" value={b.starPoints} unit="count" min={3} max={24} integer step={1} disabled={locked} onCommit={(v) => set({ starPoints: v })} />
              <NumberField label="Inner ratio" value={b.starInnerRatio} unit="×" min={0.1} max={0.95} step={0.05} disabled={locked} onCommit={(v) => set({ starInnerRatio: v })} />
            </div>
          )}
          {tooSmall && minW !== undefined && minH !== undefined && (
            <div className="import-alternatives" data-testid="backing-too-small">
              <div className="alt">
                <span>Smallest {BACKING_SHAPE_NAMES[b.shape].toLowerCase()} that holds the design: {L.size([up(minW), up(minH)])}.</span>
                <button type="button" className="btn" disabled={locked} data-testid="backing-use-min" onClick={() => void set({ sizing: 'manual', widthMm: up(minW), heightMm: up(minH) })}>Use it</button>
              </div>
              <div className="alt">
                <span>Or let the {open ? 'stamp' : 'backing'} follow the design size.</span>
                <button type="button" className="btn" disabled={locked} onClick={() => void set({ sizing: 'auto' })}>Fit automatically</button>
              </div>
            </div>
          )}
          {!tooSmall && minW !== undefined && minH !== undefined && b.sizing === 'manual' && (
            <p className="hint">The design needs at least {L.size([up(minW), up(minH)])} of this shape (plus room for the {open ? 'handle' : 'handle recess'}).</p>
          )}
        </>
      )}
      {!open && <p className="hint">{about}</p>}
    </Section>
  );
}

/** 3D text: the letters come from the text settings; curves and bold are on the text page. */
export function TextSection({ n, locked }: { n: TextNode; locked: boolean }) {
  return (
    <Section kind="picture" title="Text">
      <TextFields n={n} locked={locked} />
      <NumberField label="Extrude" value={n.heightMm} unit="mm" min={0.1} max={1000} step={0.5} slider={[0.5, 50]} disabled={locked} testId="text-height" onCommit={(v) => tryCommit(() => commands.setTextHeight(docStore, n.id, v))} />
      <p className="hint">The outlines are stored in the project, so it opens and exports even on a computer without this font.</p>
    </Section>
  );
}
