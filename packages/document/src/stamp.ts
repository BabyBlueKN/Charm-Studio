/**
 * Cookie stamp set: a stamp made from imported artwork, the silhouette cutter that fits around
 * it, and a detachable handle. Every default comes from @webcad/defaults; every value here is
 * user-editable and validated (nothing is changed silently).
 */
import { cutterDefaults, handleDefaults, stampDefaults } from '@webcad/defaults';
import { validateProfile, type ProfileRegion, type ProfileSource } from './profile';
import { defaultBackingSettings, validateBackingSettings, validateTextSpec, type BackingSettings, type TextSpec } from './text';

export type StampMode = 'deboss' | 'emboss';

export interface StampArtwork {
  /** The detail as it reads on the finished cookie (raised tops, or engraving floors). */
  detail: ProfileRegion[];
  /** The artwork's outer shape; the backing follows it at a clearance. */
  silhouette: ProfileRegion[];
  source: ProfileSource | null;
  /** Text stamps: the text settings the detail was generated from (detail = silhouette = the letters). */
  text: TextSpec | null;
}

export interface RecessSettings {
  enabled: boolean;
  widthMm: number;
  lengthMm: number;
  depthMm: number;
  /** Least backing material around the recess. */
  marginMm: number;
  /** null = automatic placement near the pressing centre; otherwise the user's pose (stamp XY, mm). */
  manual: { x: number; y: number; angleDeg: number } | null;
}

export interface StampSettings {
  mode: StampMode;
  backingMm: number;
  /** Raised detail height (deboss) or engraving depth (emboss). */
  detailMm: number;
  draftDeg: number;
  /** Auto: the fillet takes up to filletMm, reduced locally where neighbours leave no room. */
  filletAuto: boolean;
  filletMm: number;
  backingClearanceMm: number;
  /** Mirror the artwork so the imprint reads correctly (stamp-facing orientation). */
  mirror: boolean;
  minFaceWallMm: number;
  minRemainingMm: number;
  recess: RecessSettings;
  /** Backing shape and sizing (spec §13). */
  backing: BackingSettings;
}

export interface CutterSettings {
  clearanceMm: number;
  heightMm: number;
  baseWallMm: number;
  cuttingEdgeMm: number;
  lipExtensionMm: number;
  lipHeightMm: number;
  lipFlangeMm: number;
  lipFilletMm: number;
}

export interface HandleSettings {
  baseWidthMm: number;
  baseLengthMm: number;
  baseThicknessMm: number;
  stemDiameterMm: number;
  stemHeightMm: number;
  gripDiameterMm: number;
  gripHeightMm: number;
  topRoundMm: number;
}

export function defaultStampSettings(mode: StampMode = 'deboss'): StampSettings {
  const d = stampDefaults.debossing, e = stampDefaults.embossing, r = stampDefaults.handleRecess;
  return {
    mode,
    backingMm: mode === 'deboss' ? d.backingThicknessMm : e.backingThicknessMm,
    detailMm: mode === 'deboss' ? d.detailHeightMm : e.engravingDepthMm,
    draftDeg: mode === 'deboss' ? d.draftDeg : e.draftDeg,
    filletAuto: true,
    filletMm: mode === 'deboss' ? d.rootFillet.maxAutoRadiusMm : e.maxBottomFilletMm,
    backingClearanceMm: stampDefaults.backingEdgeClearanceMm,
    mirror: true,
    minFaceWallMm: e.minFaceWallMm,
    minRemainingMm: e.minRemainingThicknessMm,
    recess: { enabled: r.enabled, widthMm: r.widthMm, lengthMm: r.lengthMm, depthMm: r.depthMm, marginMm: r.minWallMarginMm, manual: null },
    backing: defaultBackingSettings(),
  };
}

export function defaultCutterSettings(): CutterSettings {
  const c = cutterDefaults;
  return {
    clearanceMm: c.clearancePerSideMm,
    heightMm: c.heightMm,
    baseWallMm: c.baseWallMm,
    cuttingEdgeMm: c.cuttingEdgeMm,
    lipExtensionMm: c.lipExtensionMm,
    lipHeightMm: c.lipHeightMm,
    lipFlangeMm: c.lipFlangeMm,
    lipFilletMm: c.lipFilletMm,
  };
}

export function defaultHandleSettings(): HandleSettings {
  const h = handleDefaults;
  return { baseWidthMm: h.base.widthMm, baseLengthMm: h.base.lengthMm, baseThicknessMm: h.base.thicknessMm, ...h.body };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function range(label: string, v: unknown, min: number, max: number, minExclusive = false): string | null {
  if (!num(v)) return `${label} must be a number`;
  if (minExclusive ? v <= min : v < min) return `${label} must be ${minExclusive ? 'more than' : 'at least'} ${min} mm`.replace(' mm', label.endsWith('angle') ? '°' : ' mm');
  if (v > max) return `${label} must be at most ${max}${label.endsWith('angle') ? '°' : ' mm'}`;
  return null;
}
const first = (...e: (string | null)[]) => e.find((x) => x) ?? null;

export function validateStampSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Stamp settings are missing';
  const v = s as Record<string, unknown>;
  if (v.mode !== 'deboss' && v.mode !== 'emboss') return 'Stamp mode must be debossing or embossing';
  if (typeof v.filletAuto !== 'boolean' || typeof v.mirror !== 'boolean') return 'Stamp settings are invalid';
  const err = first(
    range('Backing thickness', v.backingMm, 0.4, 50),
    range(v.mode === 'deboss' ? 'Raised detail height' : 'Engraving depth', v.detailMm, 0.1, 30),
    range('Draft angle', v.draftDeg, 0, 30),
    range('Fillet radius', v.filletMm, 0, 5),
    range('Backing edge clearance', v.backingClearanceMm, 0, 50),
    range('Wall between engravings', v.minFaceWallMm, 0, 10),
    range('Minimum remaining thickness', v.minRemainingMm, 0.1, 50),
  );
  if (err) return err;
  if (v.mode === 'emboss' && (v.detailMm as number) >= (v.backingMm as number)) return 'The engraving must be shallower than the backing';
  const r = v.recess as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null || typeof r.enabled !== 'boolean') return 'Handle recess settings are invalid';
  const re = first(range('Recess width', r.widthMm, 1, 200), range('Recess length', r.lengthMm, 1, 200), range('Recess depth', r.depthMm, 0.1, 50, false), range('Recess margin', r.marginMm, 0, 50));
  if (re) return re;
  if ((r.depthMm as number) >= (v.backingMm as number)) return 'The handle recess must be shallower than the backing';
  const m = r.manual as Record<string, unknown> | null;
  if (m !== null && !(typeof m === 'object' && num(m.x) && num(m.y) && num(m.angleDeg) && Math.abs(m.x) < 10_000 && Math.abs(m.y) < 10_000)) return 'The recess position is invalid';
  return validateBackingSettings(v.backing, (rs) => validateProfile(rs, 1));
}

export function validateCutterSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Cutter settings are missing';
  const v = s as Record<string, number>;
  const err = first(
    range('Clearance', v.clearanceMm, 0, 20),
    range('Cutter height', v.heightMm, 2, 200),
    range('Main wall', v.baseWallMm, 0.2, 30),
    range('Cutting edge', v.cuttingEdgeMm, 0.1, 30, false),
    range('Lip extension', v.lipExtensionMm, 0, 50),
    range('Lip height', v.lipHeightMm, 0.2, 50),
    range('Lip flange', v.lipFlangeMm, 0.1, 50),
    range('Lip fillet', v.lipFilletMm, 0, 20),
  );
  if (err) return err;
  if (v.baseWallMm! < v.cuttingEdgeMm!) return 'The main wall must be at least as thick as the cutting edge';
  if (v.lipFlangeMm! >= v.lipHeightMm!) return 'The lip flange must be thinner than the lip height';
  if (v.lipHeightMm! >= v.heightMm!) return 'The lip must be lower than the cutter';
  return null;
}

export function validateHandleSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Handle settings are missing';
  const v = s as Record<string, number>;
  const err = first(
    range('Base width', v.baseWidthMm, 1, 200),
    range('Base length', v.baseLengthMm, 1, 200),
    range('Base thickness', v.baseThicknessMm, 0.2, 50),
    range('Stem diameter', v.stemDiameterMm, 1, 200),
    range('Stem height', v.stemHeightMm, 0.5, 300),
    range('Grip diameter', v.gripDiameterMm, 1, 300),
    range('Grip height', v.gripHeightMm, 0.5, 300),
    range('Top rounding', v.topRoundMm, 0, 100),
  );
  if (err) return err;
  if (v.stemDiameterMm! > Math.min(v.baseWidthMm!, v.baseLengthMm!)) return 'The handle stem must not be wider than its base';
  if (v.gripDiameterMm! < v.stemDiameterMm!) return 'The handle grip must be at least as wide as the stem';
  if (v.topRoundMm! >= Math.min(v.gripHeightMm!, v.gripDiameterMm! / 2)) return 'The grip top rounding must be smaller than the grip height and radius';
  return null;
}

export function validateStampArtwork(a: unknown): string | null {
  if (typeof a !== 'object' || a === null) return 'Stamp artwork is missing';
  const v = a as Record<string, unknown>;
  // Heights are not part of the artwork: validate the outlines with a nominal height.
  const e = validateProfile(v.detail, 1) ?? validateProfile(v.silhouette, 1);
  if (e) return e;
  const src = v.source as Record<string, unknown> | null;
  if (src !== null && !(typeof src === 'object' && (src.kind === 'png' || src.kind === 'svg') && typeof src.fileName === 'string' && src.fileName.length <= 260)) return 'Stamp artwork source is invalid';
  if (v.text !== null) return validateTextSpec(v.text);
  return null;
}
