/**
 * Cookie stamp set: a stamp made from imported artwork, the silhouette cutter that fits around
 * it, and a detachable handle. Every default comes from @charm-studio/defaults; every value here is
 * user-editable and validated (nothing is changed silently).
 */
import { isBalancedMount, fixedHandleSpec, flatHandle, handleSizes, hasHandleSizes, isHandleSize, isFixedHandle, isTwistLock, twistLockSpec, twistLock, charm, cutterDefaults, cutterRevision, type CutterStandard, legacyCutterDefaults, type ManufacturingStandard, handleDefaults, stampDefaults } from '@charm-studio/defaults';
import { validateProfile, type ProfileRegion, type ProfileSource } from './profile';
import { validateDesign, type CookieDesign } from './design';
import type { CookieDrawing } from './remembers';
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
  /**
   * Schema 14: the editable object model (entities, treatments, per-object heights). When present
   * it is the source the detail is regenerated from; `detail` and `silhouette` stay the last
   * generated outlines so older readers and exports keep working.
   */
  design?: CookieDesign;
  /** Schema 14: height of each detail region (mm), aligned with `detail`. Absent: all use settings.detailMm. */
  detailHeights?: number[];
  /** Schema 29: the drawing a drawn cookie was made from, to change it later. Nothing is built from it. */
  drawing?: CookieDrawing;
}

export interface RecessSettings {
  enabled: boolean;
  widthMm: number;
  lengthMm: number;
  depthMm: number;
  /** Least backing material around the recess. */
  marginMm: number;
  /** Walls rise straight this far from the rear face, then lean in at chamferDeg (0 = vertical walls). */
  straightMm: number;
  chamferDeg: number;
  /** Tapered locating pin in the centre, from the ceiling to flush with the rear face. */
  pin: { enabled: boolean; rootDiameterMm: number; tipDiameterMm: number };
  /** null = automatic placement near the pressing centre; otherwise the user's pose (stamp XY, mm). */
  manual: { x: number; y: number; angleDeg: number } | null;
}

export interface StampSettings {
  standard: ManufacturingStandard;
  mode: StampMode;
  backingMm: number;
  /** Raised detail height (deboss) or engraving depth (emboss). */
  detailMm: number;
  draftDeg: number;
  /** Auto: the fillet takes up to filletMm, reduced locally where neighbours leave no room. */
  filletAuto: boolean;
  filletMm: number;
  /** The feet of the lines run evenly through corners and tight curves. Absent in designs made before W-64, which stay as they were. */
  evenFoot?: boolean;
  /** Where a line has little room, the rounding at its foot is smaller instead of cut off. Absent in earlier designs, which stay as they were. */
  roundFoot?: boolean;
  backingClearanceMm: number;
  /** Mirror the artwork so the imprint reads correctly (stamp-facing orientation). */
  mirror: boolean;
  minFaceWallMm: number;
  minRemainingMm: number;
  recess: RecessSettings;
  /** Backing shape and sizing (spec §13). */
  backing: BackingSettings;
  /** The grooves for the two locks that hold it in its cutter. Absent: none. */
  duoLock?: boolean;
}

export interface CutterSettings {
  standard: CutterStandard;
  clearanceMm: number;
  heightMm: number;
  baseWallMm: number;
  cuttingEdgeMm: number;
  lipExtensionMm: number;
  lipHeightMm: number;
  lipFlangeMm: number;
  lipFilletMm: number;
  /** The two lock holes stay although the stamp has no lock. Absent: they follow the stamp. */
  keepLockHoles?: boolean;
}

export type HandleStyle = 'fin' | 'knob';

export interface HandleSettings {
  standard: ManufacturingStandard;
  /** 'fin': flat grip printed on its side (V3, default). 'knob': round stem and grip (1.0). */
  style: HandleStyle;
  baseWidthMm: number;
  baseLengthMm: number;
  baseThicknessMm: number;
  /** Base: straight part next to the body; the rest, toward the mounting face, is chamfered at baseChamferDeg (0 = square edges). */
  baseStraightMm: number;
  baseChamferDeg: number;
  /** Tapered hole for the socket's locating pin, in the centre of the mounting face. */
  pinHole: { enabled: boolean; diameterMm: number; bottomDiameterMm: number; depthMm: number; entranceChamferMm: number };
  /** Fin body (style 'fin'). */
  fin: { rootThicknessMm: number; topThicknessMm: number; heightMm: number; rootFilletMm: number; topRoundMm: number };
  /** Knob body (style 'knob'). */
  stemDiameterMm: number;
  stemHeightMm: number;
  gripDiameterMm: number;
  gripHeightMm: number;
  topRoundMm: number;
}

/** `sizeMm`: the handle's diameter, for the revisions made in several sizes. */
export function defaultStampSettings(mode: StampMode = 'deboss', standard: ManufacturingStandard = charm.revision, sizeMm?: number): StampSettings {
  if (isTwistLock(standard)) {
    const t = twistLockSpec(standard, sizeMm);
    const s = defaultStampSettings(mode, charm.revision);
    if (mode === 'emboss') s.backingMm = Math.max(s.backingMm, s.detailMm + t.depth + s.minRemainingMm);
    const r = s.recess;
    return { ...s, standard, recess: { ...r, widthMm: t.opening, lengthMm: t.opening,
      depthMm: t.depth, straightMm: t.depth, pin: { ...r.pin, enabled: false } } };
  }
  const d = stampDefaults.debossing, e = stampDefaults.embossing, r = standard === 'legacy' ? stampDefaults.handleRecess : charm.recess;
  return {
    standard, mode,
    backingMm: mode === 'deboss' ? d.backingThicknessMm : e.backingThicknessMm,
    detailMm: mode === 'deboss' ? d.detailHeightMm : e.engravingDepthMm,
    draftDeg: mode === 'deboss' ? d.draftDeg : e.draftDeg,
    filletAuto: true,
    filletMm: mode === 'deboss' ? d.rootFillet.maxAutoRadiusMm : e.maxBottomFilletMm,
    evenFoot: true,
    roundFoot: true,
    backingClearanceMm: stampDefaults.backingEdgeClearanceMm,
    mirror: true,
    minFaceWallMm: e.minFaceWallMm,
    minRemainingMm: standard === 'legacy' ? e.minRemainingThicknessMm : charm.minimumBackingMm,
    recess: { enabled: r.enabled, widthMm: r.widthMm, lengthMm: r.lengthMm, depthMm: r.depthMm, marginMm: r.minWallMarginMm, straightMm: r.straightMm, chamferDeg: r.chamferDeg, pin: { ...r.pin }, manual: null },
    backing: defaultBackingSettings(),
  };
}

export function defaultCutterSettings(standard: CutterStandard = cutterRevision): CutterSettings {
  const c = standard === 'legacy' ? legacyCutterDefaults : standard === charm.revision ? charm.cutter : cutterDefaults;
  return {
    standard,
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

/**
 * How a new set's handle attaches to its stamp: the current V7.1 WedgeLock twist lock, the
 * R23.3-P1 push-fit handle with a locating pin (no lock), or 'none': no recess. A handle for such a
 * stamp is the flat one, glued on.
 */
export type HandleMount = 'lock' | 'pin' | 'none';

/** The revision a new set's stamp and handle are built to, by handle mount. */
export function mountRevision(mount: HandleMount): ManufacturingStandard {
  return mount === 'pin' ? charm.revision : twistLock.revision;
}

/** The revision of the handle that goes with a mount of this revision. */
export const handleRevision = (hole: boolean, stamp: ManufacturingStandard): ManufacturingStandard => (hole ? stamp : flatHandle.revision);

/** Stamp settings for a new set: the mount's revision, and no recess (nor the extra room for one) for 'none'. */
export function stampSettingsForMount(mode: StampMode, mount: HandleMount, standard: ManufacturingStandard = mountRevision(mount), sizeMm?: number): StampSettings {
  const s = defaultStampSettings(mode, standard, sizeMm);
  return mount === 'none' ? { ...s, backingMm: defaultStampSettings(mode, charm.revision).backingMm, recess: { ...s.recess, enabled: false } } : s;
}

/**
 * The size of the handle a stamp is made for (its diameter). A stamp without the hole remembers it too, for
 * its flat handle. Undefined where the handle comes in one size.
 */
export const stampHandleSize = (s: StampSettings): number | undefined => (hasHandleSizes(s.standard) ? s.recess.widthMm : undefined);
/** The size of a handle itself; undefined where it comes in one size. */
export const handleSize = (s: HandleSettings): number | undefined => (hasHandleSizes(s.standard) ? s.baseWidthMm : undefined);

export function defaultHandleSettings(standard: ManufacturingStandard = charm.revision, sizeMm?: number): HandleSettings {
  if (isFixedHandle(standard)) {
    const t = fixedHandleSpec(standard, sizeMm);
    const h = defaultHandleSettings(charm.revision);
    return { ...h, standard, baseWidthMm: t.diameter, baseLengthMm: t.diameter,
      baseThicknessMm: t.base, baseStraightMm: t.base,
      fin: { ...h.fin, heightMm: t.height }, pinHole: { ...h.pinHole, enabled: false } };
  }
  const h = standard === 'legacy' ? handleDefaults : charm.handle;
  return {
    standard,
    style: h.style,
    baseWidthMm: h.base.widthMm,
    baseLengthMm: h.base.lengthMm,
    baseThicknessMm: h.base.thicknessMm,
    baseStraightMm: h.base.straightMm,
    baseChamferDeg: h.base.chamferDeg,
    pinHole: { ...h.pinHole },
    fin: { ...h.fin },
    ...h.body,
  };
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function range(label: string, v: unknown, min: number, max: number, minExclusive = false): string | null {
  if (!num(v)) return `${label} must be a number`;
  if (minExclusive ? v <= min : v < min) return `${label} must be ${minExclusive ? 'more than' : 'at least'} ${min} mm`.replace(' mm', label.endsWith('angle') ? '°' : ' mm');
  if (v > max) return `${label} must be at most ${max}${label.endsWith('angle') ? '°' : ' mm'}`;
  return null;
}
const first = (...e: (string | null)[]) => e.find((x) => x) ?? null;

const SIZES = `The handle must be ${handleSizes.min} to ${handleSizes.max} mm wide, in whole millimetres`;

export function validateStampSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Stamp settings are missing';
  if (!('standard' in s) || (s.standard !== 'legacy' && s.standard !== charm.revision && !isTwistLock(s.standard))) return 'Unknown manufacturing standard';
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
  if ([v.evenFoot, v.roundFoot].some((x) => x !== undefined && typeof x !== 'boolean')) return 'Stamp settings are invalid';
  if (v.duoLock !== undefined && typeof v.duoLock !== 'boolean') return 'The lock setting is invalid';
  if (v.mode === 'emboss' && (v.detailMm as number) >= (v.backingMm as number)) return 'The engraving must be shallower than the backing';
  const r = v.recess as Record<string, unknown> | null;
  if (typeof r !== 'object' || r === null || typeof r.enabled !== 'boolean') return 'Handle recess settings are invalid';
  const re = first(range('Recess width', r.widthMm, 1, 200), range('Recess length', r.lengthMm, 1, 200), range('Recess depth', r.depthMm, 0.1, 50, false), range('Recess margin', r.marginMm, 0, 50));
  if (re) return re;
  if (r.enabled && (r.depthMm as number) >= (v.backingMm as number)) return 'The handle recess must be shallower than the backing';
  const rc = first(range('Recess straight wall', r.straightMm, 0, 50), range('Recess chamfer angle', r.chamferDeg, 0, 89));
  if (rc) return rc;
  if ((r.straightMm as number) > (r.depthMm as number)) return 'The straight part of the recess wall cannot be deeper than the recess';
  const inset = recessInsetMm(r as unknown as RecessSettings);
  if (2 * inset >= Math.min(r.widthMm as number, r.lengthMm as number) - 0.2) return 'The recess chamfer is too wide for the recess: make it steeper (a larger angle) or the straight part deeper';
  const pin = r.pin as Record<string, unknown> | null;
  if (typeof pin !== 'object' || pin === null || typeof pin.enabled !== 'boolean') return 'Recess pin settings are invalid';
  const pe = first(range('Pin root diameter', pin.rootDiameterMm, 0.4, 50), range('Pin tip diameter', pin.tipDiameterMm, 0.4, 50));
  if (pe) return pe;
  if (pin.enabled && (pin.rootDiameterMm as number) > Math.min(r.widthMm as number, r.lengthMm as number) - 2 * inset - 1) return 'The recess pin is too wide for the recess ceiling';
  if (isTwistLock(v.standard)) {
    if (hasHandleSizes(v.standard) && !isHandleSize(r.widthMm)) return SIZES;
    const t = twistLockSpec(v.standard, hasHandleSizes(v.standard) ? (r.widthMm as number) : undefined);
    if (r.widthMm !== t.opening || r.lengthMm !== t.opening || r.depthMm !== t.depth || pin.enabled ||
      r.chamferDeg !== 0 || r.straightMm !== t.depth) return `${v.standard} uses a fixed circular mount`;
  }
  if (v.standard === charm.revision || isTwistLock(v.standard)) {
    if ((v.minRemainingMm as number) < charm.minimumBackingMm || (v.backingMm as number) - (r.enabled ? r.depthMm as number : 0) < (v.minRemainingMm as number) - 1e-6)
      return 'Insufficient continuous backing under the recess';
    if (r.enabled && pin.enabled && (r.depthMm as number) <= charm.pinChamferMm) return 'Pin is too short for its chamfer';
  }
  if (v.duoLock && r.enabled && !isBalancedMount(v.standard)) return 'The lock works with the twist-in handle or the flat handle';
  const m = r.manual as Record<string, unknown> | null;
  if (m !== null && !(typeof m === 'object' && num(m.x) && num(m.y) && num(m.angleDeg) && Math.abs(m.x) < 10_000 && Math.abs(m.y) < 10_000)) return 'The recess position is invalid';
  return validateBackingSettings(v.backing, (rs) => validateProfile(rs, 1));
}

export function validateCutterSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Cutter settings are missing';
  if (!('standard' in s) || (s.standard !== 'legacy' && s.standard !== charm.revision && s.standard !== cutterRevision)) return 'Unknown manufacturing standard';
  if ('keepLockHoles' in s && s.keepLockHoles !== undefined && typeof s.keepLockHoles !== 'boolean') return 'The lock holes setting is invalid';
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

/** How far each recess wall leans in from the rear face to the ceiling (mm). */
export function recessInsetMm(r: Pick<RecessSettings, 'depthMm' | 'straightMm' | 'chamferDeg'>): number {
  return r.chamferDeg > 0 ? Math.max(0, r.depthMm - r.straightMm) / Math.tan((r.chamferDeg * Math.PI) / 180) : 0;
}

/** How far each handle base edge is chamfered in at the mounting face (mm). */
export function handleBaseInsetMm(h: Pick<HandleSettings, 'baseThicknessMm' | 'baseStraightMm' | 'baseChamferDeg'>): number {
  return h.baseChamferDeg > 0 ? Math.max(0, h.baseThicknessMm - h.baseStraightMm) / Math.tan((h.baseChamferDeg * Math.PI) / 180) : 0;
}

export function validateHandleSettings(s: unknown): string | null {
  if (typeof s !== 'object' || s === null) return 'Handle settings are missing';
  if (!('standard' in s) || (s.standard !== 'legacy' && s.standard !== charm.revision && !isFixedHandle(s.standard))) return 'Unknown manufacturing standard';
  const o = s as Record<string, unknown>;
  if (isFixedHandle(o.standard)) {
    if (hasHandleSizes(o.standard) && !isHandleSize(o.baseWidthMm)) return SIZES;
    const fixed = defaultHandleSettings(o.standard, hasHandleSizes(o.standard) ? (o.baseWidthMm as number) : undefined);
    const matches = (a: unknown, b: unknown): boolean => typeof b === 'object' && b !== null
      ? Object.entries(b).every(([k,value]) => matches((a as Record<string,unknown>)?.[k],value)) : a === b;
    return matches(s,fixed) ? null : `${o.standard} has fixed dimensions including the stem and grip`;
  }
  if (o.style !== 'fin' && o.style !== 'knob') return 'Handle style must be fin or knob';
  const ph = o.pinHole as Record<string, unknown> | null, fin = o.fin as Record<string, unknown> | null;
  if (typeof ph !== 'object' || ph === null || typeof ph.enabled !== 'boolean') return 'Handle pin hole settings are invalid';
  if (typeof fin !== 'object' || fin === null) return 'Handle fin settings are invalid';
  const v = s as Record<string, number>;
  const e0 = first(
    range('Base straight part', v.baseStraightMm, 0, 50),
    range('Base chamfer angle', v.baseChamferDeg, 0, 89),
    range('Pin hole diameter', ph.diameterMm, 0.4, 50),
    range('Pin hole bottom diameter', ph.bottomDiameterMm, 0.4, 50),
    range('Pin hole depth', ph.depthMm, 0.1, 100),
    range('Pin hole entrance chamfer', ph.entranceChamferMm, 0, 5),
  );
  if (e0) return e0;
  if (v.baseStraightMm! > v.baseThicknessMm!) return 'The straight part of the base cannot be thicker than the base';
  const inset = handleBaseInsetMm(s as HandleSettings);
  if (2 * inset >= Math.min(v.baseWidthMm!, v.baseLengthMm!) - 0.2) return 'The base chamfer is too wide for the base: make it steeper or the straight part thicker';
  if (o.style === 'fin') {
    const f = fin as Record<string, number>;
    const ef = first(
      range('Fin root thickness', f.rootThicknessMm, 0.8, 100),
      range('Fin top thickness', f.topThicknessMm, 0.8, 100),
      range('Fin height', f.heightMm, 1, 300),
      range('Fin root fillet', f.rootFilletMm, 0, 50),
      range('Fin top rounding', f.topRoundMm, 0, 50),
    );
    if (ef) return ef;
    if (o.standard === charm.revision) {
      const bottom = v.baseThicknessMm! + (f.heightMm! - charm.gripHoleMm) / 2;
      if (bottom <= v.baseThicknessMm! + Math.max(f.rootFilletMm!, f.topRoundMm!) || (ph.enabled && bottom <= (ph.depthMm as number)))
        return 'Fin is too short for the grip hole to clear the socket and fillets';
      if (ph.enabled && (ph.depthMm as number) > v.baseThicknessMm! && Math.max(ph.diameterMm as number, ph.bottomDiameterMm as number) >= Math.min(f.rootThicknessMm!, f.topThicknessMm!))
        return 'The pin socket must leave material on both sides of the fin';
    }
    if (Math.max(f.rootThicknessMm!, f.topThicknessMm!) + 2 * f.rootFilletMm! > v.baseWidthMm!) return 'The fin and its root fillet must fit on the base';
    if (f.topRoundMm! >= Math.min(f.topThicknessMm!, f.heightMm!) / 2) return 'The fin top rounding must be smaller than half the fin top thickness';
    if (f.rootFilletMm! >= f.heightMm! / 2) return 'The fin root fillet must be smaller than half the fin height';
    if (ph.enabled && (ph.diameterMm as number) + 2 * (ph.entranceChamferMm as number) >= Math.min(f.rootThicknessMm!, f.topThicknessMm!) + 2 * f.rootFilletMm! && (ph.depthMm as number) > v.baseThicknessMm!)
      return 'The pin hole is wider than the fin it goes into: make it shallower than the base or the fin thicker';
  }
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
  if (v.detailHeights !== undefined) {
    const h = v.detailHeights, d = v.detail as unknown[];
    if (!Array.isArray(h) || h.length !== d.length || !h.every((x) => typeof x === 'number' && Number.isFinite(x) && x > 0 && x <= 50)) return 'Stamp detail heights are invalid';
  }
  if (v.design !== undefined) {
    const issue = validateDesign(v.design)[0];
    if (issue) return `Stamp design: ${issue.message}`;
  }
  if (v.text !== null) return validateTextSpec(v.text);
  return null;
}
