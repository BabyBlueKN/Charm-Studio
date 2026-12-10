/** Inspector sections for cookie-set parts: stamp, cutter (with its cross-section) and handle. */
import { draftProfile } from '@webcad/contours';
import { commands, type CutterNode, type CutterSettings, type HandleNode, type HandleSettings, type StampNode, type StampSettings } from '@webcad/document';
import type { NodeResult } from '@webcad/kernel';
import { docStore, useApp } from '../state/app';
import * as A from '../state/actions';
import { NumberField } from './NumberField';
import { fmt } from './expr';

const tryCommit = (fn: () => void): string | void => {
  try {
    fn();
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
};

export function Issues({ result }: { result: NodeResult | undefined }) {
  if (!result?.issues?.length) return null;
  return (
    <div data-testid="part-issues">
      {result.issues.map((i, k) => (
        <p key={k} className={`issue issue-${i.severity}`}>{i.message}</p>
      ))}
    </div>
  );
}

export function StampSection({ n, result, locked }: { n: StampNode; result: NodeResult | undefined; locked: boolean }) {
  const s = n.settings;
  const set = (patch: Partial<StampSettings>) => tryCommit(() => commands.setStampSettings(docStore, n.id, patch));
  const setRecess = (patch: Partial<StampSettings['recess']>) => set({ recess: { ...s.recess, ...patch } });
  const field = (label: string, key: 'backingMm' | 'detailMm' | 'draftDeg' | 'filletMm' | 'backingClearanceMm' | 'minFaceWallMm' | 'minRemainingMm', unit = 'mm', step = 0.1) => (
    <NumberField label={label} value={s[key]} unit={unit} min={0} step={step} disabled={locked} testId={`stamp-${key}`} onCommit={(v) => set({ [key]: v })} />
  );
  const info = result?.info;
  const emboss = s.mode === 'emboss';
  return (
    <>
      <fieldset className="section">
        <legend>Stamp</legend>
        <div className="segmented" role="radiogroup" aria-label="Stamp type">
          <button type="button" role="radio" aria-checked={!emboss} className={!emboss ? 'on' : ''} disabled={locked} data-testid="stamp-mode-deboss" onClick={() => void set({ mode: 'deboss' })}>Debossing</button>
          <button type="button" role="radio" aria-checked={emboss} className={emboss ? 'on' : ''} disabled={locked} data-testid="stamp-mode-emboss" onClick={() => void set({ mode: 'emboss' })}>Embossing</button>
        </div>
        {field('Backing', 'backingMm')}
        {field(emboss ? 'Engraving depth' : 'Raised height', 'detailMm')}
        {field('Draft per side', 'draftDeg', 'deg', 0.5)}
        <label className="check">
          <input type="checkbox" checked={s.filletAuto} disabled={locked} onChange={(e) => void set({ filletAuto: e.target.checked })} /> {emboss ? 'Floor fillet' : 'Root fillet'}: automatic
        </label>
        {field(s.filletAuto ? 'Fillet up to' : 'Fillet radius', 'filletMm', 'mm', 0.1)}
        {field('Backing edge clearance', 'backingClearanceMm', 'mm', 0.5)}
        {emboss && field('Wall between engravings', 'minFaceWallMm')}
        {emboss && field('Minimum remaining', 'minRemainingMm')}
        <label className="check">
          <input type="checkbox" checked={s.mirror} disabled={locked} onChange={(e) => void set({ mirror: e.target.checked })} data-testid="stamp-mirror" /> Mirror so the imprint reads correctly
        </label>
        {info && (
          <p className="readout" data-testid="stamp-info">
            Stamp {fmt(info.widthMm!)} × {fmt(info.depthMm!)} × {fmt(info.heightMm!)} mm
            {info.minRemainingMm !== undefined && <> · {fmt(info.minRemainingMm)} mm left under the engravings</>}
          </p>
        )}
        <p className="hint">
          {n.artwork.detail.length} detail region{n.artwork.detail.length === 1 ? '' : 's'}
          {n.artwork.source ? ` · from ${n.artwork.source.fileName}` : ''}. The {emboss ? 'engraving floors are' : 'raised tops are'} the artwork exactly; the draft{s.filletMm > 0 ? ' and fillet' : ''} widen{s.filletMm > 0 ? '' : 's'} it toward the {emboss ? 'stamp face' : 'backing'}.
        </p>
      </fieldset>
      <fieldset className="section">
        <legend>Handle recess</legend>
        <label className="check">
          <input type="checkbox" checked={s.recess.enabled} disabled={locked} onChange={(e) => void setRecess({ enabled: e.target.checked })} data-testid="recess-enabled" /> Recess for the detachable handle
        </label>
        {s.recess.enabled && (
          <>
            <div className="xyz">
              <NumberField label="Width" value={s.recess.widthMm} min={1} step={0.1} disabled={locked} onCommit={(v) => setRecess({ widthMm: v })} />
              <NumberField label="Length" value={s.recess.lengthMm} min={1} step={0.1} disabled={locked} onCommit={(v) => setRecess({ lengthMm: v })} />
              <NumberField label="Depth" value={s.recess.depthMm} min={0.1} step={0.1} disabled={locked} testId="recess-depth" onCommit={(v) => setRecess({ depthMm: v })} />
            </div>
            <NumberField label="Margin to edge" value={s.recess.marginMm} min={0} step={0.5} disabled={locked} onCommit={(v) => setRecess({ marginMm: v })} />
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
              Place automatically near the pressing centre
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
                  At {fmt(info.recessX)}, {fmt(info.recessY!)} mm, turned {fmt(info.recessAngleDeg!)}°
                </p>
              )
            )}
          </>
        )}
      </fieldset>
    </>
  );
}

export function CutterSection({ n, result, locked }: { n: CutterNode; result: NodeResult | undefined; locked: boolean }) {
  const project = useApp((s) => s.project);
  const s = n.settings;
  const set = (key: keyof CutterSettings) => (v: number) => tryCommit(() => commands.setCutterSettings(docStore, n.id, { [key]: v }));
  const stamp = n.stampId ? project.nodes[n.stampId] : undefined;
  const f = (label: string, key: keyof CutterSettings, step = 0.5) => (
    <NumberField label={label} value={s[key]} min={0} step={step} disabled={locked} testId={`cutter-${key}`} onCommit={set(key)} />
  );
  return (
    <fieldset className="section">
      <legend>Cutter</legend>
      <p className="hint">
        Fits around{' '}
        {stamp ? (
          <button type="button" className="link-btn" onClick={() => A.setSelection([stamp.id])}>{stamp.name}</button>
        ) : (
          'a stamp that was deleted'
        )}
        . The inner wall is vertical; the outside tapers to the cutting edge.
      </p>
      <CutterSectionView s={s} />
      {f('Clearance per side', 'clearanceMm', 0.1)}
      {f('Height', 'heightMm', 1)}
      <div className="xyz">
        {f('Wall at base', 'baseWallMm', 0.1)}
        {f('Cutting edge', 'cuttingEdgeMm', 0.1)}
      </div>
      <div className="xyz">
        {f('Lip extension', 'lipExtensionMm')}
        {f('Lip height', 'lipHeightMm')}
      </div>
      <div className="xyz">
        {f('Lip flange', 'lipFlangeMm', 0.1)}
        {f('Lip fillet', 'lipFilletMm', 0.1)}
      </div>
      {result?.info?.clearanceMm !== undefined && (
        <p className="readout" data-testid="cutter-clearance-measured">Measured clearance to the stamp: {fmt(result.info.clearanceMm, 3)} mm</p>
      )}
    </fieldset>
  );
}

/**
 * Cross-section through the cutter wall (spec §10.2), drawn from the same profile the solid is
 * built from, with every dimension labelled. The stamp edge is on the left.
 */
export function CutterSectionView({ s }: { s: CutterSettings }) {
  const H = s.heightMm, zf = s.lipFlangeMm;
  const lipW = s.baseWallMm + s.lipExtensionMm;
  const draftDeg = (Math.atan2(s.baseWallMm - s.cuttingEdgeMm, H - s.lipHeightMm) * 180) / Math.PI;
  let levels: { z: number; s: number }[];
  try {
    levels = draftProfile(H - zf, draftDeg, s.lipFilletMm, 0.02);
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
      <path d={d} fill="#f2994a" fillOpacity={0.35} stroke="#c46a1c" strokeWidth={1.2} />
      {label(X(s.cuttingEdgeMm / 2), Y(H) - 4, `edge ${fmt(s.cuttingEdgeMm)}`, 'middle')}
      {label(X(s.baseWallMm) + 4, Y(s.lipHeightMm) - 2, `wall ${fmt(s.baseWallMm)} at ${fmt(s.lipHeightMm)}`)}
      {label(X(lipW) + 3, Y(zf / 2) + 3, `lip ${fmt(lipW)}`)}
      {label(X(-s.clearanceMm / 2), Y(0) + 12, `${fmt(s.clearanceMm)}`, 'middle')}
      {label(X(lipW / 2) + 2, Y(H / 2), `${fmt(H)} high`)}
    </svg>
  );
}

export function HandleSection({ n, locked }: { n: HandleNode; locked: boolean }) {
  const s = n.settings;
  const f = (label: string, key: keyof HandleSettings, step = 0.5) => (
    <NumberField label={label} value={s[key]} min={0} step={step} disabled={locked} testId={`handle-${key}`} onCommit={(v) => tryCommit(() => commands.setHandleSettings(docStore, n.id, { [key]: v }))} />
  );
  return (
    <>
      <fieldset className="section">
        <legend>Mounting base</legend>
        <div className="xyz">
          {f('Width', 'baseWidthMm', 0.1)}
          {f('Length', 'baseLengthMm', 0.1)}
          {f('Thickness', 'baseThicknessMm', 0.1)}
        </div>
      </fieldset>
      <fieldset className="section">
        <legend>Body</legend>
        <div className="xyz">
          {f('Stem Ø', 'stemDiameterMm')}
          {f('Stem height', 'stemHeightMm')}
        </div>
        <div className="xyz">
          {f('Grip Ø', 'gripDiameterMm')}
          {f('Grip height', 'gripHeightMm')}
        </div>
        {f('Top rounding', 'topRoundMm')}
        <p className="hint">The stem widens to the grip at 45°, so the handle prints standing on its base without supports.</p>
      </fieldset>
    </>
  );
}
