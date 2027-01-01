/**
 * Exact solids for cookie-set nodes (stamp, cutter, handle), with the issues and measurements
 * the UI shows. Geometry comes from @charm-studio/contours (2D/3D face construction) and is turned into
 * OCCT solids here.
 */
import type { Hollow } from './cutFaces';
import { isWasmFault } from './fault';
import { isSeatRevision, seatDisplay, seatHollow, seatRemoved, withSeat } from './seat';
import type { MeshData } from '../types';
import { twistLockParts } from './twistLockParts';
import { deserializeShape, makeCompound, type Shape3D } from 'replicad';
import { cutterRevision, duoLock, duoLockCutter, handleSizes, hasHandleSizes, isBalancedMount, isTwistLock, twistLockSpec, charm, closedSpaceAdvice, doughAdvice, type TwistLockRevision } from '@charm-studio/defaults';
import { outerOnlyIssue, bladeIssues, measureBlade, lockFits, placeLocks, type LockOptions, type LockSite, backingMarginMm, balancePoint, placeRecess, recessFits, thinParts, debossStamp, mergeOverlaps, difference, intersection, mapRegions, cookieShapes, cutterBore, cutterContours, recessRing, silhouetteCutter, spaceClosedIssue, stampBacking, stampBackingFit, thinDough, thinDoughWidth, stampContact, widenDough, type Issue, type PolyFace, type Region, type StampParams } from '@charm-studio/contours';
import { sharedCutterOf, stampHandleSize } from '@charm-studio/document';
import { addLockEars, cutLockGrooves } from './duolock';
import type { CutterNode, CutterSettings, HandleSettings, SceneNode, StampNode, StampSettings } from '@charm-studio/document';
import { registerRelief } from './meshFaces';
import { buildPolySolid } from './faceted';
import { buildHandle } from './handle';
import { joined } from './joining';

export interface NodeBuild {
  /** Built now (handles), or on first use from `faces` (stamps, cutters: see makeShape). */
  shape?: Shape3D;
  /** Faceted parts: builds the exact B-rep from `faces` only when something needs it (export, measuring, groups, features). */
  makeShape?: () => Shape3D;
  /** Planar blank faces in shell order. A V7 seat contributes separately to volume and display. */
  faces?: PolyFace[];
  removedVolume?: number;
  /** The V7 seat, which `faces` leaves out. */
  hollow?: Hollow<Shape3D>;
  /** `key` names the tessellation settings, so results that depend only on them can be cached. */
  display?: (tessellate: (s: Shape3D) => MeshData, key: string) => MeshData;
  issues: Issue[];
  /** Measured values for display (mm, degrees, ratios). */
  info: Record<string, number>;
}

/** Errors that make a part unsafe or unbuildable stop the build; the message lists them all. */
export class BuildIssuesError extends Error {
  constructor(public readonly issues: Issue[], public readonly info: Record<string, number> = {}) {
    super(issues.filter((i) => i.severity === 'error').map((i) => i.message).join(' '));
  }
}

/** Builder parameters for a stamp; `art` adds its per-detail heights (schema 14 designs). */
export function stampParams(s: StampSettings, art?: { detailHeights?: number[] }): StampParams {
  return {
    ...(art?.detailHeights ? { detailHeights: art.detailHeights } : {}),
    mode: s.mode,
    backingMm: s.backingMm,
    detailMm: s.detailMm,
    draftDeg: s.draftDeg,
    filletMm: s.filletMm,
    ...(s.evenFoot ? { evenFoot: true } : {}),
    ...(s.roundFoot ? { roundFoot: true } : {}),
    backingClearanceMm: s.backingClearanceMm,
    mirror: s.mirror,
    minFaceWallMm: s.minFaceWallMm,
    minRemainingMm: s.minRemainingMm,
    recess: s.recess.enabled && !isTwistLock(s.standard)
      ? {
          widthMm: s.recess.widthMm,
          lengthMm: s.recess.lengthMm,
          depthMm: s.recess.depthMm,
          marginMm: s.recess.marginMm,
          straightMm: s.recess.straightMm,
          chamferDeg: s.recess.chamferDeg,
          pin: s.recess.pin.enabled ? { chamferMm: s.standard === charm.revision ? charm.pinChamferMm : 0, rootDiameterMm: s.recess.pin.rootDiameterMm, tipDiameterMm: s.recess.pin.tipDiameterMm } : null,
        }
      : null,
    // V6.1 and V7 handles always sit on the pressing balance point and lock horizontally: a saved manual pose is ignored.
    recessPose: s.recess.manual && !isBalancedMount(s.standard) ? { center: [s.recess.manual.x, s.recess.manual.y], angleDeg: s.recess.manual.angleDeg } : null,
    // V6.1 and V7 grow the backing for their mount, centred on the balance point. V6.0 is left as released.
    mount: s.recess.enabled && isBalancedMount(s.standard) ? twistLockMount(s) : null,
    ...(s.standard === 'legacy' ? { openPlate: true } : {}),
    backingShape: s.backing.shape === 'auto' ? null : { ...s.backing, custom: s.backing.custom },
  };
}

function twistLockMount(s: StampSettings) {
  const t = twistLockSpec(s.standard as TwistLockRevision, stampHandleSize(s));
  return { circular: true, widthMm: t.diameter, lengthMm: t.diameter, depthMm: t.depth, marginMm: s.recess.marginMm };
}

const solidOf = (faceSets: { faces: Parameters<typeof buildPolySolid>[0] }[]): Shape3D => {
  const solids: Shape3D[] = [];
  try {
    for (const f of faceSets) solids.push(buildPolySolid(f.faces));
    return solids.length === 1 ? solids[0]! : makeCompound(solids) as Shape3D;
  } catch (error) {
    for (const solid of solids) solid.delete();
    throw error;
  }
};

/** Cutter dimensions the locks have to suit. */
const lockCutter = (c: CutterSettings) => ({ clearanceMm: c.clearanceMm, wallMm: c.baseWallMm, lipExtensionMm: c.lipExtensionMm, lipHeightMm: c.lipHeightMm, lipFlangeMm: c.lipFlangeMm });

/**
 * Where a stamp's two locks go. From the stamp alone, for the standard cutter, so that the stamp and its
 * cutter always agree; a cutter with other sizes is checked against the same places.
 */
function stampLocks(n: StampNode, backing: Region[], p: StampParams): { sites: readonly LockSite[]; handle: LockOptions['handle'] } {
  const center = balancePoint(n.artwork.detail, backing, p);
  // A hole takes the handle of its own revision (Ø30 for V6.1); a flat back takes the flat handle.
  const { standard, recess } = n.settings;
  const size = recess.enabled && isTwistLock(standard) ? twistLockSpec(standard, stampHandleSize(n.settings)).diameter : hasHandleSizes(standard) ? stampHandleSize(n.settings) : undefined;
  const handle = center ? { center, diameterMm: size ?? handleSizes.standard } : null;
  const r = placeLocks(backing, { handle });
  if (!r.sites) throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: r.reason }]);
  return { sites: r.sites, handle };
}
const lockIssue = <T>(work: () => T, info: Record<string, number>): T => {
  try {
    return work();
  } catch (e) {
    throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: e instanceof Error ? e.message : String(e) }], info);
  }
};

/** Said when the picture shows separate cookies: they share one plate, so one cutter cuts them as one. */
function separateNote({ artwork, settings }: StampNode): Issue[] {
  if (settings.backing.shape !== 'auto' || (artwork.text && !artwork.design)) return [];
  const n = cookieShapes(artwork.silhouette).length;
  return n < 2 ? [] : [{ severity: 'info', code: 'separate-cookies', message: `The picture has ${n} separate outlines, each large enough for a cookie of its own. They share one plate and one cutter.` }];
}

export function buildStampNode(n: StampNode, lazy = false, cache?: Parameters<typeof debossStamp>[3]): NodeBuild {
  const p = stampParams(n.settings, n.artwork);
  if (cache) {
    const shared = JSON.stringify([n.settings, n.artwork.silhouette]);
    if (cache.shared !== shared) {
      cache.shared = shared;
      // Reassemble every face on a shared change. Keep the original 2D draft
      // memo: its keys already include the outline, profile and neighbours,
      // and converting an import to pieces can reorder the silhouette.
      delete cache.body;
      delete cache.relief;
      delete cache.stepped;
    }
  }
  const r = debossStamp(n.artwork.detail, n.artwork.silhouette, p, cache);
  cache?.relief?.forEach(registerRelief);
  const apart = separateNote(n);
  if (apart.length) r.issues = [...r.issues.filter((i) => i.code !== 'backing-bridged'), ...apart];
  const info: Record<string, number> = {
    widthMm: r.sizeMm.width,
    depthMm: r.sizeMm.depth,
    heightMm: r.sizeMm.height,
    draftReduced: r.reducedDraft.length,
    openingsClosed: stampBackingFit(n.artwork.detail, n.artwork.silhouette, p).openings,
  };
  if (n.settings.standard !== 'legacy' && p.mode === 'emboss') {
    const { depthMm, widthThresholdMm } = charm.delicateEngraving;
    const available = p.backingMm - (n.settings.recess.enabled ? n.settings.recess.depthMm : 0) - n.settings.minRemainingMm;
    const trial = Math.floor(100 * Math.min(depthMm, available) + 1e-8) / 100;
    if (trial >= 0.1 && trial < p.detailMm && thinParts(mergeOverlaps(n.artwork.detail), widthThresholdMm).length) {
      info.delicateDepthMm = trial;
      r.issues.push({ severity: 'warning', code: 'delicate-engraving',
        message: `Artwork has features below ${widthThresholdMm} mm. Try a ${trial} mm engraving and check release on a sample. The current depth has been kept.` });
    }
  }
  if (p.backingShape) {
    // The smallest backing of this shape that holds the design (for "too small" options and the inspector).
    const fit = stampBackingFit(n.artwork.detail, n.artwork.silhouette, { ...p, backingShape: { ...p.backingShape, sizing: 'auto' }, recess: null });
    info.backingMinWidthMm = fit.minWidthMm ?? fit.widthMm;
    info.backingMinHeightMm = fit.minHeightMm ?? fit.heightMm;
  }
  if (r.issues.some((i) => i.severity === 'error')) throw new BuildIssuesError(r.issues, info);
  if (n.settings.duoLock) {
    const { sites } = stampLocks(n, stampBacking(n.artwork.detail, n.artwork.silhouette, p), p);
    const one = r.solids.length === 1 ? r.solids[0]! : null;
    if (!one) throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: 'The lock needs a stamp in one piece. Choose a stamp shape that holds all the parts together, or turn the lock off.' }], info);
    const engravingMm = p.mode === 'emboss' ? (p.detailHeights?.length ? Math.max(...p.detailHeights) : p.detailMm) : 0;
    r.solids = [{ ...one, faces: lockIssue(() => cutLockGrooves(one.faces, sites, { backingMm: p.backingMm, engravingMm, minRemainingMm: n.settings.minRemainingMm }), info) }];
    r.minRemainingMm = Math.min(r.minRemainingMm ?? Infinity, p.backingMm - duoLock.groove.depth - engravingMm);
  }
  if (r.minRemainingMm !== undefined) info.minRemainingMm = r.minRemainingMm;
  if (r.recess) {
    info.recessX = r.recess.center[0];
    info.recessY = r.recess.center[1];
    info.recessAngleDeg = r.recess.angleDeg;
    // Distance from the recess to the backing edge is at least the margin by construction.
    const ring = recessRing(r.recess, n.settings.recess.widthMm, n.settings.recess.lengthMm);
    info.recessWidthMm = Math.hypot(ring[1]![0] - ring[0]![0], ring[1]![1] - ring[0]![1]);
  }
  if (isTwistLock(n.settings.standard) && n.settings.recess.enabled) {
    const t = twistLockSpec(n.settings.standard, stampHandleSize(n.settings));
    const backing = stampBacking(n.artwork.detail, n.artwork.silhouette, p);
    const spec = twistLockMount(n.settings);
    const balanced = isBalancedMount(t.revision);
    const center = balanced ? balancePoint(n.artwork.detail, backing, p) : null;
    if (center) [info.balanceX, info.balanceY] = center;
    // V6.1: on the pressing balance point, never searched away from it, and never turned: at 0° the
    // locked grip lies along the artwork's X axis (horizontal). V6.0 keeps its released placement.
    const pose = balanced ? (center ? { center, angleDeg: 0 } : null) : (p.recessPose ?? placeRecess(backing, backing, spec));
    const deepest = p.detailHeights?.length ? Math.max(...p.detailHeights) : p.detailMm;
    const remaining = p.backingMm - t.depth - (p.mode === 'emboss' ? deepest : 0);
    const clear = (spec.widthMm + 2 * spec.marginMm).toFixed(2);
    if (!pose || !recessFits(backing, pose, spec)) {
      throw new BuildIssuesError([{ severity: 'error', code: 'v6-fit',
        message: balanced
          ? `The ${t.revision} handle must sit on the stamp's pressing balance point${center ? ` (${center[0].toFixed(1)}, ${center[1].toFixed(1)} mm)` : ''}, and a clear Ø${clear} mm area does not fit there. Enlarge the backing or let it fit the design; the handle is never moved off the balance point.`
          : `V6 needs a clear Ø${clear} mm area on the backing for the handle in both orientations. Move or disable the recess, or enlarge the backing.` }], info);
    }
    if (remaining < n.settings.minRemainingMm - 1e-6) {
      const what = p.mode === 'emboss' ? 'under the engravings above the handle recess' : 'under the handle recess';
      throw new BuildIssuesError([{ severity: 'error', code: 'v6-remaining',
        message: `Only ${Math.max(0, remaining).toFixed(2)} mm would remain ${what}; at least ${n.settings.minRemainingMm} mm must remain. Increase the backing${p.mode === 'emboss' ? ' or reduce the engraving depth' : ''}.` }], info);
    }
    const [x,y] = pose.center;
    Object.assign(info, { recessX: x, recessY: y, recessAngleDeg: pose.angleDeg, recessWidthMm: t.opening, minRemainingMm: Math.min(remaining, n.settings.duoLock ? r.minRemainingMm ?? Infinity : Infinity) });
    const seatRev = t.revision;
    if (isSeatRevision(seatRev) && r.solids.length === 1 && remaining > 0) {
      const faces = r.solids[0]!.faces;
      const makeShape = () => withSeat(seatRev, t.diameter, x, y, seat => buildPolySolid(faces, seat));
      if (!lazy) return { shape: makeShape(), issues: r.issues, info };
      return {
        makeShape, faces, issues: r.issues, info,
        removedVolume: seatRemoved(seatRev, t.diameter),
        hollow: { make: () => seatHollow(seatRev, t.diameter, x, y), open: [{ n: [0, 0, -1], d: 0 }] },
        display: (tessellate, key) => seatDisplay(seatRev, t.diameter, faces, x, y, tessellate, key),
      };
    }
    const tool = (deserializeShape(twistLockParts(t.revision).tool) as Shape3D).rotate(pose.angleDeg).translate([x,y,0]);
    try {
      const blank = solidOf(r.solids);
      try {
        return { shape: joined(blank, tool, 'cut'), issues: r.issues, info };
      } finally {
        blank.delete();
      }
    } finally {
      tool.delete();
    }
  }
  return { makeShape: () => solidOf(r.solids), faces: r.solids.flatMap((x) => x.faces), issues: r.issues, info };
}

/** Stamps with a lock that have no cutter of their own and use this one, though it was made for another stamp. */
export function borrowedLocks(nodes: Record<string, SceneNode>, cutterId: string): string[] {
  return Object.values(nodes).filter((s) => s.kind === 'stamp' && s.settings.duoLock && sharedCutterOf({ nodes }, s.id) === cutterId).map((s) => s.id);
}

// Sizing already made the exact cutter. Keep just the latest one until the
// next build, which takes ownership (lock ears can change its faces and size).
let measured: { key: string; cutter: ReturnType<typeof silhouetteCutter> } | undefined;

export function measureCutter(backing: Region[], settings: CutterSettings) {
  const cutter = silhouetteCutter(backing, settings);
  measured = { key: JSON.stringify([backing, settings]), cutter };
  return cutter;
}

export function buildCutterNode(n: CutterNode, nodes: Record<string, SceneNode>): NodeBuild {
  const st = n.stampId ? nodes[n.stampId] : undefined;
  if (!st || st.kind !== 'stamp') throw new Error('This cutter has no stamp to fit: its stamp was deleted.');
  const backing = stampBacking(st.artwork.detail, st.artwork.silhouette, stampParams(st.settings, st.artwork));
  const previous = measured;
  measured = undefined;
  const r = previous?.key === JSON.stringify([backing, n.settings]) ? previous.cutter : silhouetteCutter(backing, n.settings);
  // On the finished faces, before the ears of the lock are added.
  const thinBlade = bladeIssues(measureBlade(r.solids, n.settings), n.settings.cuttingEdgeMm, n.settings.standard === cutterRevision);
  if (st.settings.duoLock || n.settings.keepLockHoles) {
    const { sites, handle } = stampLocks(st, backing, stampParams(st.settings, st.artwork));
    const one = r.solids.length === 1 ? r.solids[0]! : null, size = lockCutter(n.settings);
    const least = duoLockCutter.reachMm + duoLockCutter.doughMm;
    if (n.settings.heightMm < least) throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: `The lock needs a cutter at least ${least} mm tall, or it would touch the dough. This one is ${n.settings.heightMm} mm. Make the cutter taller, or turn the lock and its holes off.` }]);
    if (borrowedLocks(nodes, n.id).length) throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: 'Another stamp with a lock also uses this cutter, and its lock would not line up. Turn the lock off in one of them, or give that stamp a cookie cutter of its own.' }]);
    if (!one || n.settings.standard !== cutterRevision || !sites.every((s) => lockFits(backing, s, { ...size, handle })))
      throw new BuildIssuesError([{ severity: 'error', code: 'lock-fit', message: 'The lock holes do not fit this cutter. Use the standard cutter sizes, or turn the lock and its holes off.' }]);
    r.solids = [{ ...one, faces: lockIssue(() => addLockEars(one.faces, sites, r.inner, { wallMm: size.wallMm, lipHeightMm: size.lipHeightMm }), {}) }];
    // The ears stick out of the rim.
    const xs = r.solids[0]!.faces.flatMap((f) => f.outer.map((q) => q[0])), ys = r.solids[0]!.faces.flatMap((f) => f.outer.map((q) => q[1]));
    const span = (v: number[]) => v.reduce((m, x) => Math.max(m, x), -Infinity) - v.reduce((m, x) => Math.min(m, x), Infinity);
    Object.assign(r.sizeMm, { width: span(xs), depth: span(ys) });
  }
  // The stamp plate closed the neck before the cutter was drawn round it.
  const { closedMm2, closed, openings } = stampBackingFit(st.artwork.detail, st.artwork.silhouette, stampParams(st.settings, st.artwork));
  const covered = closedMm2 >= closedSpaceAdvice.warnMm2 ? [{
    ...spaceClosedIssue(closedMm2, n.settings.cuttingEdgeMm, false, closed),
    message: "The stamp covers an open space, so the cutter leaves it filled. Try a bigger cookie.",
  }] : [];
  r.issues = [...thinBlade, ...(openings ? [outerOnlyIssue()] : []), ...covered, ...r.issues, ...separateNote(st)];
  const cookie = r.inner;
  const thin = thinDough(cookie);
  if (thin.length) r.issues.push({ severity: 'warning', code: 'thin-dough', message: `${thin.length} part${thin.length === 1 ? '' : 's'} of the cookie ${thin.length === 1 ? 'is' : 'are'} narrower than ${doughAdvice.minWidthMm} mm (narrowest about ${thinDoughWidth(cookie).toFixed(1)} mm); the dough may tear there.` });
  return {
    makeShape: () => solidOf(r.solids),
    faces: r.solids.flatMap((x) => x.faces),
    issues: r.issues,
    info: { widthMm: r.sizeMm.width, depthMm: r.sizeMm.depth, heightMm: r.sizeMm.height, clearanceMm: r.clearanceMeasuredMm },
  };
}

/** Whether every stamp and cutter among these parts can be made, as well as its standard asks; nothing is kept. */
export function canMake(nodes: Record<string, SceneNode>): boolean {
  try {
    for (const n of Object.values(nodes)) {
      if (n.kind === 'stamp') buildStampNode(n, true);
      else if (n.kind === 'cutter' && buildCutterNode(n, nodes).issues.some((i) => i.severity === 'error')) return false;
    }
    return true;
  } catch (e) {
    if (isWasmFault(e)) throw e;
    return false;
  }
}

export function buildHandleNode(s: HandleSettings): NodeBuild {
  return { shape: buildHandle(s), issues: [], info: {} };
}

/** Cookie preview outlines (reading orientation): the dough cut by the cutter, and the part of it the stamp leaves at full height. */
export interface CookiePreviewRegions {
  /** The cookie's outline: the cutter's inside edge. */
  outline: Region[];
  /** Outer contours requested by the picture page. */
  cutter?: { edge: Region[]; lip: Region[] };
  /** Areas left at full dough height (debossing: outside the pressed artwork; embossing: the artwork). */
  top: Region[];
  /** Parts of the cookie so narrow that the dough may tear (advice). */
  thin: Region[];
  /** Open space of the cookie behind a neck with no room for a wall that is not cut out. With the cutter asked for, also the space over which it is solid at its cutting edge. Absent when there is none. */
  lost?: Region[];
}

/** `withCutter`: also the outer contours of the cutter, which take longer. */
export function cookiePreviewRegions(stamp: StampNode, settings: CutterSettings, withCutter = false): CookiePreviewRegions {
  const p = stampParams(stamp.settings, stamp.artwork);
  // Contact reverses the finished face once. A mirrored part reverses it again.
  const mirrored = stamp.transform?.mirror.filter(Boolean).length % 2 === 1;
  const transfer = (rs: Region[]) => mirrored ? rs : mapRegions(rs, ([x, y]) => [-x, y], true);
  const fit = stampBackingFit(stamp.artwork.detail, stamp.artwork.silhouette, p);
  const { backing, closed } = fit;
  const plan = withCutter ? cutterContours(backing, settings) : { ...cutterBore(backing, settings), edge: null, lip: null, pressed: [] };
  const outline = transfer(plan.inner);
  const art = transfer(stampContact(stamp.artwork.detail, p, fit));
  const top = stamp.settings.mode === 'emboss' ? intersection(outline, art) : difference(outline, art);
  const preview: CookiePreviewRegions = { outline, top, thin: thinDough(outline) };
  if (plan.edge) preview.cutter = { edge: transfer(plan.edge), lip: transfer(plan.lip) };
  const lost = [...closed, ...plan.closed, ...plan.pressed];
  if (lost.length) preview.lost = transfer(lost);
  return preview;
}

/** The shape this stamp's cookie should follow (reading orientation) so that no part of it is too thin to cut. */
export function widenedCookieShape(stamp: StampNode, settings: CutterSettings): Region[] {
  const p = stampParams(stamp.settings, stamp.artwork);
  // Widen in picture coordinates regardless of how the stamp is held.
  const { inner } = cutterBore(stampBacking(stamp.artwork.detail, stamp.artwork.silhouette, p), settings);
  const outline = p.mirror ? mapRegions(inner, ([x, y]) => [-x, y], true) : inner;
  return widenDough(stamp.artwork.silhouette, outline, backingMarginMm(p) + settings.clearanceMm);
}
