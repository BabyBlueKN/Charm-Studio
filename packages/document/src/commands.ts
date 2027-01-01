import {
  aabb,
  cleanNumber,
  eulerDegFromMat4,
  mat4,
  newId,
  quatFromEulerDeg,
  vec3,
  type Aabb,
  type Vec3,
} from '@charm-studio/core';
import { handlePrintDefaults, fitCoupon, fitTestSteps, fitTestLabel, duoLockBackingMm, type FixedHandleRevision, flatHandle, lockParts, lockPlateDefaults, type LockPartId, handlePlateDefaults, handleSizes, hasHandleSizes, isFixedHandle, isGluedMount, isTwistLock, modelingDefaults, primitiveDefaults, stampDefaults, type ManufacturingStandard } from '@charm-studio/defaults';
import type { Draft } from 'immer';
import { primitiveDefs, validatePrimitiveParams } from './primitives';
import { regionCenter, type Point2, profileBounds, scaleProfile, validateProfile, type ProfileRegion, type ProfileSource } from './profile';
import {
  defaultCutterSettings,
  defaultHandleSettings,
  defaultStampSettings,
  handleRevision,
  handleSize,
  stampHandleSize,
  mountRevision,
  stampSettingsForMount,
  type HandleMount,
  validateCutterSettings,
  validateHandleSettings,
  validateStampArtwork,
  validateStampSettings,
  type CutterSettings,
  type HandleSettings,
  type StampArtwork,
  type StampMode,
  type StampSettings,
} from './stamp';
import { validateTextNotes, validateTextSpec, type BackingSettings, type TextNote, type TextSpec } from './text';
import { IMPORT_SCALE, validateImported, type ImportedPart } from './imported';
import { meshSize, scaledPositions, triangles, trianglesIn } from './mesh';
import { resizedHoles } from './meshHoles';
import { resizedZones, solidZones, zonesIn } from './solidZones';
import { askedSize, askSize, bareFactors, resizedTexts } from './modelText';
import { hasFixedPrintPart, childrenOf, cutPieceOfSet, isEffectivelyLocked, isPiece, makePrimitiveNode, nextColor, PALETTE, piecesAround, rootOf, setPartsOf, sharedCutterOf, subtreeIds, uniqueName } from './project';
import { DocumentStore } from './store';
import { validateDesign, violatesLocks, type CookieDesign, type DesignIssue } from './design';
import { alignOffsets, distributeOffsets, type AlignMode } from './arrange';
import { forgetLost } from './remembers';
import type { FilamentSlot, PrinterSetup } from './printing';
import { printingCommands } from './printingCommands';
import { featureCommands } from './featureCommands';
import { matrixToTransform, parentWorldMatrix, transformToMatrix, worldMatrix } from './transform';
import type {
  PartSupport,
  PartBrim,
  PartSeam,
  PartIroning,
  CutterNode,
  GroupNode,
  MeshNode,
  HandleNode,
  ImportedNode,
  LockPartNode,
  StampNode,
  GroupOp,
  NodeId,
  PrimitiveKind,
  PrimitiveNode,
  PrimitiveParams,
  ProfileNode,
  TextNode,
  Project,
  ProjectSettings,
  Role,
  SceneNode,
  Transform,
  Workplane,
} from './types';
import { brimFixed } from './types';

/** World-space exact bounds of a node, supplied by the kernel. */
export type BoundsProvider = (id: NodeId) => Aabb | undefined;

export type Axis = 0 | 1 | 2;

const fixVec = (v: Vec3): Vec3 => [cleanNumber(v[0]), cleanNumber(v[1]), cleanNumber(v[2])];

/** Locks are enforced here, at the command boundary, so no UI path can bypass them. */
/** A straight cut leaves at least this much on each side. A guard against empty pieces, not a printing limit. */
const MIN_PIECE_MM = 0.1;

/** An opened model with other triangles. What was marked on single ones does not fit the new ones: marks from a file, and anything else that is not known here. */
function withSkin(n: MeshNode, made: Pick<MeshNode, 'positions' | 'indices' | 'paint'> & { colour?: { hex: string; filamentId: string | null } }, solid: NonNullable<MeshNode['solid']>): MeshNode {
  const { paint: _paint, filePrint, ...rest } = structuredClone(n) as MeshNode & { texts?: unknown; holes?: unknown }, { marks: _marks, ...printed } = filePrint ?? {}, ink = (made.colour ?? made.paint?.colours[0])?.filamentId;
  delete rest.texts;
  delete rest.holes;
  // Holes that went into the new skin print solid all round as before.
  if (solid.length) rest.solid = solid; else delete rest.solid;
  if (made.colour) { rest.color = made.colour.hex; delete rest.filamentId; }
  return { ...rest, ...(filePrint && { filePrint: printed }), ...(ink && { filamentId: ink }), positions: made.positions, indices: made.indices, ...(made.paint && { paint: structuredClone(made.paint) }) } as MeshNode;
}
function assertEditable(p: Project, ids: readonly NodeId[]): void {
  for (const id of ids) {
    if (p.nodes[id] && isEffectivelyLocked(p, id)) {
      throw new Error(`"${p.nodes[id]!.name}" is locked. Unlock it, or the group that contains it, to change it.`);
    }
  }
}

const CUT = 'This has been cut in two. Put the pieces back together first.';
/** Refuse a change to a cookie set of which a part is cut: only one of the pieces would change. */
function assertWhole(p: Project, id: NodeId): void {
  const n = p.nodes[id];
  const stampId = n?.kind === 'cutter' || n?.kind === 'handle' ? n.stampId : id;
  if (piecesAround(p, id).length || (stampId && cutPieceOfSet(p, stampId))) throw new Error(CUT);
}
/** Nothing inside a cut piece is added, taken out or rearranged, however deep: the pieces of one cut hold the same. */
function assertOutsidePieces(p: Project, ids: readonly NodeId[]): void {
  if (ids.some((id) => piecesAround(p, id).length)) throw new Error(CUT);
}
/**
 * What goes when this part goes: the cut piece it is the part of (a piece can be cut again), or the node
 * itself. Refused when it is one of several parts in a group that was cut: the others are not asked about.
 */
function wholePiece(p: Project, id: NodeId): NodeId {
  let cur = id;
  for (let up = p.nodes[cur]?.parentId; up && isPiece(p.nodes[up]); up = p.nodes[cur]?.parentId) cur = up;
  assertOutsidePieces(p, [cur]);
  return cur;
}

/** The same node in each other piece of the cuts it is in, the nearest cut first. */
function twinsOf(p: Project, id: NodeId): NodeId[] {
  return piecesAround(p, id).flatMap((piece) => {
    const g = p.nodes[piece] as GroupNode, at = subtreeIds(p, piece).indexOf(id);
    return Object.values(p.nodes)
      .filter((o) => o.kind === 'group' && o.id !== piece && o.cut === g.cut && isPiece(o))
      .map((o) => subtreeIds(p, o.id)[at])
      .filter((t): t is NodeId => !!t && p.nodes[t]!.kind === p.nodes[id]!.kind);
  });
}

/** Drop ids whose ancestor is also in the list, so each selected subtree is changed once. */
export function outermost(p: Project, ids: readonly NodeId[]): NodeId[] {
  const set = new Set(ids.filter((id) => p.nodes[id]));
  return [...set].filter((id) => {
    let cur = p.nodes[id]!.parentId;
    while (cur) {
      if (set.has(cur)) return false;
      cur = p.nodes[cur]?.parentId ?? null;
    }
    return true;
  });
}

function removeFromParent(d: Draft<Project>, id: NodeId): void {
  const n = d.nodes[id];
  if (!n) return;
  if (n.parentId) {
    const p = d.nodes[n.parentId];
    if (p && p.kind === 'group') p.childIds = p.childIds.filter((c) => c !== id);
  } else {
    d.rootIds = d.rootIds.filter((c) => c !== id);
  }
}

/** Translate a node by a world-space delta (converted into its parent frame). */
function translateWorld(d: Draft<Project>, project: Project, id: NodeId, delta: Vec3, frameOf: NodeId = id): void {
  const n = d.nodes[id];
  if (!n) return;
  const inv = mat4.invertRigid(parentWorldMatrix(project, frameOf));
  const local = mat4.transformDirection(inv, delta);
  n.transform.position = fixVec(vec3.add(n.transform.position, local));
}

/** In-plane X direction for a face or workplane normal, kept as close to world X as possible. */
export function faceXDir(normal: Vec3): Vec3 {
  const n = vec3.normalize(normal);
  let x = vec3.sub([1, 0, 0], vec3.scale(n, n[0]));
  if (vec3.length(x) < 1e-6) x = vec3.sub([0, 1, 0], vec3.scale(n, n[1]));
  return vec3.normalize(x);
}

/**
 * Transform that rests an object on a face: local Z along the outward normal, the lowest point of
 * its exact local bounds (after its mirror flags) on the face, and its XY bounds centre on `point`.
 * A mirrored object therefore sits on the face instead of extending into it.
 */
export function restOnFace(point: Vec3, normal: Vec3, localBounds: Aabb, mirror: [boolean, boolean, boolean]): Transform {
  const n = vec3.normalize(normal);
  const base = workplaneTransform({ origin: [0, 0, 0], normal: n, xDir: faceXDir(n) });
  const lo: Vec3 = [0, 0, 0];
  const hi: Vec3 = [0, 0, 0];
  for (let a = 0; a < 3; a++) {
    lo[a] = mirror[a] ? -localBounds.max[a]! : localBounds.min[a]!;
    hi[a] = mirror[a] ? -localBounds.min[a]! : localBounds.max[a]!;
  }
  const anchor: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  const r = transformToMatrix({ position: [0, 0, 0], rotation: base.rotation, mirror: [false, false, false] });
  const position = fixVec(vec3.sub(point, mat4.transformDirection(r, anchor)));
  return { position, rotation: base.rotation, mirror: [...mirror] };
}

/** Placement on the active workplane: local origin on the plane, local Z along its normal. */
export function workplaneTransform(wp: Workplane | null, offset: Vec3 = [0, 0, 0]): Transform {
  if (!wp) return { position: fixVec(offset), rotation: [0, 0, 0], mirror: [false, false, false] };
  const z = vec3.normalize(wp.normal);
  const x = vec3.normalize(wp.xDir);
  const y = vec3.cross(z, x);
  const m = [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, 0, 0, 0, 1];
  const p = vec3.add(wp.origin, vec3.add(vec3.add(vec3.scale(x, offset[0]), vec3.scale(y, offset[1])), vec3.scale(z, offset[2])));
  return { position: fixVec(p), rotation: eulerDegFromMat4(m), mirror: [false, false, false] };
}

export interface CookieSetOptions {
  standard?: ManufacturingStandard;
  name: string;
  artwork: Omit<StampArtwork, 'text'> & { text?: TextSpec | null };
  mode?: StampMode;
  cutter?: boolean;
  /** 'shared': the stamp takes a handle, but uses the one made with another stamp. */
  handle?: boolean | 'shared';
  /** The hole for a handle in the stamp's back. Without it a handle is the flat one, glued on. Follows `handle` when left out. */
  hole?: boolean;
  /** With the hole: false makes it for the R23.3-P1 pin handle instead of the V7.1 twist lock. */
  lock?: boolean;
  /** Diameter of the handle and its hole (whole mm); the standard Ø15 when left out. */
  handleSizeMm?: number;
  offset?: Vec3;
  backing?: Partial<BackingSettings>;
  stampSettings?: Partial<Omit<StampSettings, 'backing'>>;
  cutterSettings?: Partial<CutterSettings>;
  hideStamp?: boolean;
  /** Names for a cutter and handle that serve several stamps; otherwise they are named after the stamp. */
  partNames?: { cutter?: string; handle?: string };
}
export interface CookieSetIds { stampId: NodeId; cutterId: NodeId | null; handleId: NodeId | null }

const mountFor = (o: Pick<CookieSetOptions, 'handle' | 'hole' | 'lock'>): HandleMount => (!(o.hole ?? o.handle !== false) ? 'none' : o.lock === false ? 'pin' : 'lock');
/** The deepest engraving, or 0 when the picture is raised. */
const deepestOf = (n: StampNode): number => (n.settings.mode === 'emboss' ? Math.max(n.settings.detailMm, ...(n.artwork.design?.treatments.map((x) => x.heightMm) ?? [])) : 0);
/** The lock and the cutter's holes for it. */
const hasLock = (p: Project, n: SceneNode): boolean => n.kind === 'lockPart' || (n.kind === 'stamp' ? !!n.settings.duoLock : n.kind === 'cutter' && (!!n.settings.keepLockHoles || ((s) => s?.kind === 'stamp' && !!s.settings.duoLock)(n.stampId ? p.nodes[n.stampId] : undefined)));
const isLeftHand = (t: Transform): boolean => t.mirror.filter(Boolean).length % 2 === 1;
/** The lever turns one way only: a mirrored set would not close (review, 2026-12-16). */
const NO_MIRROR = 'A cookie with the lock cannot be mirrored, because the lock turns one way only. Flip the picture in the stamp instead, or turn the lock off first.';
function assertHand(p: Project, id: NodeId, next: Transform): void {
  if (isLeftHand(next) && !isLeftHand(p.nodes[id]!.transform) && subtreeIds(p, id).some((k) => hasLock(p, p.nodes[k]!))) throw new Error(NO_MIRROR);
}
/** The lock on or off. A stamp too thin for its grooves is made thick enough; off leaves the thickness. */
function withDuoLock(s: StampSettings, on: boolean, engravingMm: number): StampSettings {
  const { duoLock: _, ...rest } = s;
  return on ? { ...rest, duoLock: true, backingMm: Math.max(s.backingMm, duoLockBackingMm(engravingMm, s.minRemainingMm)) } : rest;
}
/** The cutter standard that goes with a stamp's; undefined is the current one. */
const cutterFor = (s: ManufacturingStandard) => (isFixedHandle(s) ? undefined : s);

/** The nodes of one cookie set. `used` holds names already given to parts that are not in the project yet. */
function setNodes(p: Project, opts: CookieSetOptions, used: Set<string>): { stamp: StampNode; cutter: CutterNode | null; handle: HandleNode | null } {
  const artwork: StampArtwork = {
    detail: copyRegions(opts.artwork.detail),
    silhouette: copyRegions(opts.artwork.silhouette),
    source: opts.artwork.source ? { ...opts.artwork.source } : null,
    text: opts.artwork.text ? structuredClone(opts.artwork.text) : null,
    ...(opts.artwork.drawing ? { drawing: structuredClone(opts.artwork.drawing) } : {}),
  };
  const err = validateStampArtwork(artwork);
  if (err) throw new Error(err);
  const base = opts.name.trim().slice(0, 100) || 'Cookie';
  const mount = mountFor(opts);
  const revision = opts.standard ?? mountRevision(mount);
  const settings = stampSettingsForMount(opts.mode ?? 'deboss', mount, revision, opts.handleSizeMm);
  if (opts.stampSettings) Object.assign(settings, opts.stampSettings);
  if (opts.backing) settings.backing = { ...settings.backing, ...opts.backing };
  const serr = validateStampSettings(settings);
  if (serr) throw new Error(serr);
  const cutter = { ...defaultCutterSettings(opts.standard && cutterFor(opts.standard)), ...opts.cutterSettings };
  const cerr = validateCutterSettings(cutter);
  if (cerr) throw new Error(cerr);
  const handle = defaultHandleSettings(handleRevision(mount !== 'none', revision), opts.handleSizeMm);
  // Side-by-side layout from the artwork footprint plus every outward allowance (exact sizes come from the kernel).
  const b = profileBounds(artwork.silhouette, 1);
  const w = b.max[0] - b.min[0];
  const stampHalf = w / 2 + settings.backingClearanceMm + settings.detailMm;
  const cutterHalf = stampHalf + cutter.clearanceMm + cutter.baseWallMm + cutter.lipExtensionMm;
  const gap = 10;
  const at = (dx: number) => {
    const o = opts.offset ?? [0, 0, 0];
    return workplaneTransform(p.settings.workplane, [o[0] + dx, o[1], o[2]]);
  };
  const common = (name: string, color: string, t: Transform) => ({ id: newId(), name, parentId: null, transform: t, visible: true, locked: false, role: 'solid' as const, color });
  const name = (n: string) => {
    let u = uniqueName(p, n);
    for (let k = 2; used.has(u); k++) u = uniqueName(p, `${n} ${k}`);
    used.add(u);
    return u;
  };
  const stamp: StampNode = { ...common(name(`${base} stamp`), nextColor(p), at(0)), kind: 'stamp', artwork, settings, ...(opts.hideStamp ? { visible: false } : {}) };
  const cutterNode: CutterNode | null = opts.cutter === false ? null : { ...common(name(opts.partNames?.cutter ?? `${base} cutter`), '#f2994a', at(stampHalf + gap + cutterHalf)), kind: 'cutter', stampId: stamp.id, settings: cutter };
  const handleNode: HandleNode | null = opts.handle === false || opts.handle === 'shared' ? null : { ...common(name(opts.partNames?.handle ?? `${base} handle`), '#27ae60', at(-(stampHalf + gap + (handle.style === 'fin' ? handle.baseWidthMm : handle.gripDiameterMm) / 2))), kind: 'handle', settings: handle, stampId: stamp.id };
  return { stamp, cutter: cutterNode, handle: handleNode };
}

function addSets(store: DocumentStore, sets: readonly CookieSetOptions[], label: string): CookieSetIds[] {
  const p = store.project;
  const used = new Set<string>();
  let y = 0;
  const made = sets.map((opts, i) => {
    // Rows below each other; parts that still touch are moved to free places after they are built.
    const b = profileBounds(opts.artwork.silhouette, 1);
    const depth = Math.max(b.max[1] - b.min[1], opts.backing?.sizing === 'manual' ? (opts.backing.heightMm ?? 0) : 0) + 30;
    if (i > 0) y -= depth;
    const o = opts.offset ?? [0, 0, 0];
    return setNodes(p, { ...opts, offset: [o[0], o[1] + y, o[2]] }, used);
  });
  store.transact(label, (d) => {
    for (const set of made) for (const n of [set.stamp, set.cutter, set.handle]) {
      if (!n) continue;
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    }
  });
  return made.map((m) => ({ stampId: m.stamp.id, cutterId: m.cutter?.id ?? null, handleId: m.handle?.id ?? null }));
}

/** The axis of a cylinder in the world (its local +Z, turned and mirrored like the part). */
function cylinderAxis(p: Project, id: NodeId): Vec3 {
  return vec3.normalize(mat4.transformDirection(worldMatrix(p, id), [0, 0, 1]));
}

/**
 * Why this part cannot become a teardrop hole (W-62c), in plain words; null when it can. Only a
 * round cylinder that is a hole and lies flat, the way it prints, has a crown that needs support.
 */
export function teardropProblem(p: Project, id: NodeId): string | null {
  const n = p.nodes[id];
  if (!n) return 'The object no longer exists.';
  if (n.kind !== 'primitive' || n.primitive !== 'cylinder') return 'Only a round hole (a cylinder) can become a teardrop hole.';
  if (n.role !== 'hole') return 'Make the cylinder a hole first: only a hole becomes a teardrop hole.';
  if (hasFixedPrintPart(p, rootOf(p, id))) return 'Cookie parts keep the shape the standard sets, so their holes stay as they are.';
  if (piecesAround(p, id).length) return CUT;
  if (Math.abs(n.params.width! - n.params.depth!) > 1e-9) return 'This hole is oval (its two diameters differ). Only a round hole can become a teardrop.';
  if (n.features?.length) return 'Remove the extra shaping on this hole first: it was made for the round shape.';
  const tol = (modelingDefaults.overhang.levelToleranceDeg * Math.PI) / 180;
  const up = Math.abs(cylinderAxis(p, id)[2]);
  if (up >= Math.cos(tol)) return 'This hole stands upright, so it already prints without support.';
  if (up > Math.sin(tol)) return 'This hole is tilted. Turn it to lie flat first: a teardrop is for a hole lying on its side.';
  return null;
}

/**
 * Where the teardrop of a flat cylinder hole goes: along the same axis, with the circle's centre on
 * the cylinder's middle and the point straight up in the world, in the frame of the parent.
 */
function teardropTransform(p: Project, id: NodeId, radius: number, length: number): Transform {
  const w = worldMatrix(p, id);
  const x = cylinderAxis(p, id);
  const centre = mat4.transformPoint(w, [0, 0, length / 2]);
  // Up, made exactly square to the axis (the axis may lean by the level tolerance).
  const z = vec3.normalize(vec3.sub([0, 0, 1], vec3.scale(x, x[2])));
  const y = vec3.cross(z, x);
  const o = vec3.sub(centre, vec3.scale(z, radius));
  const world = [x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, o[0], o[1], o[2], 1];
  return matrixToTransform(mat4.multiply(mat4.invertRigid(parentWorldMatrix(p, id)), world));
}

/**
 * A part of the editor, itself first and then all that is in it, in a new size. Nothing when it cannot have exactly that one: a round tube
 * cannot be stretched to one side, and what is turned inside a group not either.
 */
export function resizedPart(project: Project, part: readonly SceneNode[], f: Vec3): SceneNode[] | undefined {
  const root = part[0]!, even = Math.abs(f[0] - f[1]) < 1e-9 * f[0] && Math.abs(f[0] - f[2]) < 1e-9 * f[0], store = new DocumentStore({ ...project, rootIds: [root.id], nodes: Object.fromEntries(part.map((n) => [n.id, { ...n, locked: false }])) });
  try {
    for (const n of part) {
      if (n !== root) {
        if (!even && n.transform.rotation.some((v) => v !== 0)) return undefined;
        store.transact('Place', (d) => { d.nodes[n.id]!.transform.position = n.transform.position.map((v, i) => cleanNumber(v * f[i]!, 9)) as Vec3; });
      }
      if (n.kind === 'group') continue;
      commands.resize(store, n.id, f);
      const now = store.project.nodes[n.id]!;
      if (n.kind === 'primitive' && now.kind === 'primitive') {
        const size = primitiveDefs[n.primitive].size, a = size(n.params), b = size(now.params);
        if (a.some((v, i) => Math.abs(v * f[i]! - b[i]!) > 1e-6 * Math.max(1, b[i]!))) return undefined;
      }
    }
  } catch { return undefined; }
  return part.map((n) => ({ ...store.project.nodes[n.id]!, locked: n.locked }));
}

export const commands = {
  addFitTest(store: DocumentStore, setup?: { printer: PrinterSetup; filament: FilamentSlot }): void {
    if (store.project.rootIds.length) throw new Error('Start the test in a new design.');
    const plane = store.project.settings.workplane;
    const { width, depth, height, pitch } = fitCoupon;
    const handle: HandleNode = {
      id: newId(), name: 'Handle', kind: 'handle', settings: defaultHandleSettings('V7.1'),
      parentId: null, visible: true, locked: false, role: 'solid', color: '#27ae60',
      transform: workplaneTransform(plane, [0, -pitch, 0]),
    };
    const rings = fitTestSteps.map((step, i) => {
      const ring = makePrimitiveNode('box', 'Ring ' + fitTestLabel(step) + ' mm', '#4b92cf');
      ring.params = { width, depth, height };
      ring.fitStep = step;
      ring.locked = true;
      ring.transform = workplaneTransform(plane, [(i - 2) * pitch, 0, 0]);
      return ring;
    });
    store.transact('Make a fit test', d => {
      d.name = 'Handle fit test';
      if (setup) {
        d.printing.printer = setup.printer;
        d.printing.filaments = [setup.filament];
      }
      d.printing.optimisation.strategy = 'custom';
      d.printing.optimisation.custom = {
        structuralLayerMm: handlePrintDefaults.normalLayerMm,
        precisionLayerMm: handlePrintDefaults.fineLayerMm,
      };
      for (const n of [handle, ...rings]) {
        d.nodes[n.id] = n;
        d.rootIds.push(n.id);
      }
    });
  },

  ...printingCommands,
  ...featureCommands,

  /**
   * Add a primitive. `transform` places it exactly (e.g. onto a picked face) in one undo step;
   * otherwise it goes on the active workplane at `offset`.
   */
  addPrimitive(store: DocumentStore, kind: PrimitiveKind, opts: { offset?: Vec3; params?: PrimitiveParams; transform?: Transform } = {}): NodeId {
    const p = store.project;
    const node = makePrimitiveNode(kind, uniqueName(p, primitiveDefs[kind].label), nextColor(p));
    if (opts.params) node.params = { ...node.params, ...opts.params };
    const err = validatePrimitiveParams(kind, node.params);
    if (err) throw new Error(err);
    node.transform = opts.transform
      ? { position: fixVec(opts.transform.position), rotation: fixVec(opts.transform.rotation), mirror: [...opts.transform.mirror] }
      : workplaneTransform(p.settings.workplane, opts.offset);
    store.transact(`Add ${primitiveDefs[kind].label}`, (d) => {
      d.nodes[node.id] = node;
      d.rootIds.push(node.id);
    });
    return node.id;
  },

  /**
   * Add an imported outline as an extruded profile, in one undo step. Regions are in millimetres in
   * the profile's own XY plane (validated; nothing is changed silently).
   */
  addProfile(store: DocumentStore, opts: { name: string; regions: ProfileRegion[]; height: number; source?: ProfileSource | null; offset?: Vec3; transform?: Transform; color?: string }): NodeId {
    const err = validateProfile(opts.regions, opts.height);
    if (err) throw new Error(err);
    const p = store.project;
    const node: ProfileNode = {
      id: newId(),
      kind: 'profile',
      name: uniqueName(p, opts.name.trim().slice(0, 120) || 'Outline'),
      parentId: null,
      transform: opts.transform
        ? { position: fixVec(opts.transform.position), rotation: fixVec(opts.transform.rotation), mirror: [...opts.transform.mirror] }
        : workplaneTransform(p.settings.workplane, opts.offset),
      visible: true,
      locked: false,
      role: 'solid',
      color: opts.color ?? nextColor(p),
      regions: opts.regions.map((g) => ({ outer: g.outer.map((q) => [q[0], q[1]]), holes: g.holes.map((h) => h.map((q) => [q[0], q[1]])) })),
      height: opts.height,
      source: opts.source ?? null,
    };
    store.transact(`Add ${node.name}`, (d) => {
      d.nodes[node.id] = node;
      d.rootIds.push(node.id);
    });
    return node.id;
  },

  /** Add the solids of an opened STEP file, all in one undo step. Returns their ids in the file's order. */
  addImported(store: DocumentStore, parts: readonly ImportedPart[], label = 'Open 3D file'): NodeId[] {
    if (!parts.length) throw new Error('There is no solid part in this file.');
    const p = store.project, used = new Set(Object.values(p.nodes).map((n) => n.name));
    const count = Object.keys(p.nodes).length;
    const nodes = parts.map((part, i): ImportedNode => {
      const base = part.name.trim().slice(0, 120) || 'Part';
      let name = base;
      for (let k = 2; used.has(name); k++) name = `${base} ${k}`;
      used.add(name);
      const node: ImportedNode = {
        id: newId(), kind: 'imported', name, parentId: null, transform: { position: fixVec(part.position), rotation: [0, 0, 0], mirror: [false, false, false] },
        visible: true, locked: false, role: 'solid', color: PALETTE[(count + i) % PALETTE.length]!, shape: part.shape, scale: 1, source: { ...part.source },
      };
      const err = validateImported(node);
      if (err) throw new Error(err);
      return node;
    });
    store.transact(label, (d) => {
      for (const n of nodes) {
        d.nodes[n.id] = n;
        d.rootIds.push(n.id);
      }
    });
    return nodes.map((n) => n.id);
  },

  /**
   * Add a text object (extruded letters). `regions` are the outlines generated from `text` by the
   * typography engine; both are stored so the text stays editable.
   */
  addText(store: DocumentStore, opts: { name?: string; text: TextSpec; regions: ProfileRegion[]; notes?: TextNote[]; heightMm?: number; offset?: Vec3; transform?: Transform; color?: string }): NodeId {
    const notes = opts.notes ?? [];
    const heightMm = opts.heightMm ?? stampDefaults.debossing.detailHeightMm;
    const err = validateTextSpec(opts.text) ?? (opts.regions.length ? validateProfile(opts.regions, heightMm) : null) ?? validateTextNotes(notes) ?? (heightMm > 0 && heightMm <= 1000 ? null : 'Text height must be between 0 and 1000 mm');
    if (err) throw new Error(err);
    const p = store.project;
    const label = opts.name?.trim() || opts.text.content.split('\n')[0]!.trim().slice(0, 40) || 'Text';
    const node: TextNode = {
      id: newId(),
      kind: 'text',
      name: uniqueName(p, label),
      parentId: null,
      transform: opts.transform
        ? { position: fixVec(opts.transform.position), rotation: fixVec(opts.transform.rotation), mirror: [...opts.transform.mirror] }
        : workplaneTransform(p.settings.workplane, opts.offset),
      visible: true,
      locked: false,
      role: 'solid',
      color: opts.color ?? nextColor(p),
      text: structuredClone(opts.text),
      regions: copyRegions(opts.regions),
      heightMm,
      notes: structuredClone(notes),
    };
    store.transact(`Add ${node.name}`, (d) => {
      d.nodes[node.id] = node;
      d.rootIds.push(node.id);
    });
    return node.id;
  },

  /**
   * Replace the text settings and the outlines generated from them (text objects and text
   * stamps), in one undo step. Throws (state unchanged) when invalid; a stamp needs letters.
   */
  setText(store: DocumentStore, id: NodeId, next: { text: TextSpec; regions: ProfileRegion[]; notes?: TextNote[] }, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || !(n.kind === 'text' || (n.kind === 'stamp' && n.artwork.text))) throw new Error('Not a text object');
    if (n.kind === 'stamp') assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    const notes = next.notes ?? [];
    const err = validateTextSpec(next.text) ?? validateTextNotes(notes);
    if (err) throw new Error(err);
    if (n.kind === 'stamp' && !next.regions.length) throw new Error('A text stamp needs at least one visible letter.');
    if (next.regions.length) {
      const e = validateProfile(next.regions, 1);
      if (e) throw new Error(e);
    }
    const text = structuredClone(next.text), regions = copyRegions(next.regions);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'text') {
        dn.text = text;
        dn.regions = regions;
        dn.notes = structuredClone(notes);
      } else if (dn && dn.kind === 'stamp') {
        // New outlines: per-detail heights and any design no longer describe them.
        const { detailHeights: _h, design: _d, ...rest } = dn.artwork;
        dn.artwork = { ...rest, text, detail: regions, silhouette: copyRegions(regions) };
      }
    }, coalesceKey ? { coalesceKey } : {});
  },

  /**
   * Replace a stamp's artwork with other outlines (another picture) in one undo step. The stamp
   * keeps its identity, position and settings, so its cutter (which follows the stamp's outline)
   * and every size the user set stay. The old editable design, per-piece heights and text belong
   * to the old artwork and go with it, as does the drawing of a drawn cookie unless `next` has one. Throws and changes nothing when the artwork is invalid or
   * the stamp is locked.
   */
  replaceStampArtwork(store: DocumentStore, id: NodeId, next: Pick<StampArtwork, 'detail' | 'silhouette' | 'source' | 'detailHeights' | 'drawing'>, label?: string): void {
    const n = store.project.nodes[id];
    if (n?.kind !== 'stamp') throw new Error('Not a stamp');
    assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    if (violatesLocks(n.artwork.design, undefined)) throw new Error('Unlock protected artwork in a separate edit first.');
    const artwork: StampArtwork = {
      detail: copyRegions(next.detail),
      silhouette: copyRegions(next.silhouette),
      source: next.source ? { ...next.source } : null,
      text: null,
      ...(next.detailHeights ? { detailHeights: [...next.detailHeights] } : {}),
      ...(next.drawing ? { drawing: structuredClone(next.drawing) } : {}),
    };
    const err = validateStampArtwork(artwork);
    if (err) throw new Error(err);
    store.transact(label ?? `Replace artwork of ${n.name}`, (draft) => {
      const stamp = draft.nodes[id];
      if (stamp?.kind === 'stamp') stamp.artwork = artwork;
    });
  },

  /** Translate in readable artwork space. The manufacturing mirror is applied later by the kernel. */
  moveStampRegion(store: DocumentStore, id: NodeId, index: number, x: number, y: number): void {
    const n = store.project.nodes[id];
    if (n?.kind !== 'stamp' || n.artwork.text) throw new Error('Select an imported stamp');
    if (n.artwork.design) throw new Error('This stamp has an editable design: move the artwork in the design instead');
    assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    const region = n.artwork.detail[index];
    if (!Number.isSafeInteger(index) || !region) throw new Error('Unknown artwork region');
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Invalid region coordinates');
    const [cx, cy] = regionCenter(region);
    const dx = x - cx, dy = y - cy;
    if (!dx && !dy) return;
    const shift = (ring: Point2[]): Point2[] => ring.map(([a, b]) => [a + dx, b + dy]);
    const moved = { outer: shift(region.outer), holes: region.holes.map(shift) };
    const error = validateProfile([moved], 1);
    if (error) throw new Error(error);
    store.transact(`Move artwork region ${index + 1}`, (draft) => {
      const stamp = draft.nodes[id];
      if (stamp?.kind === 'stamp') stamp.artwork.detail[index] = moved;
    });
  },

  /** Change a text object's extrusion height. */
  setTextHeight(store: DocumentStore, id: NodeId, heightMm: number, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'text') throw new Error('Not a text object');
    assertEditable(store.project, [id]);
    if (!(heightMm > 0 && heightMm <= 1000)) throw new Error('Text height must be between 0 and 1000 mm');
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'text') dn.heightMm = heightMm;
    }, coalesceKey ? { coalesceKey } : {});
  },

  /**
   * Add a cookie set from artwork in one undo step: the stamp, and (by default) its silhouette
   * cutter and a handle, placed side by side on the active workplane. Returns the new ids.
   */
  addCookieSet(
    store: DocumentStore,
    opts: CookieSetOptions,
  ): CookieSetIds {
    const base = opts.name.trim().slice(0, 100) || 'Cookie';
    return addSets(store, [opts], `Add ${base} cookie set`)[0]!;
  },

  /**
   * Add several cookie sets in one undo step (a list of names). With `share`, all stamps have the
   * same shape and the same handle mount, so one cutter and one handle are made, with the first. A
   * handle that is glued in is never shared: each stamp gets its own.
   */
  addCookieSets(store: DocumentStore, sets: readonly CookieSetOptions[], share: { cutter?: boolean; handle?: boolean } = {}): CookieSetIds[] {
    if (!sets.length) throw new Error('Add at least one name');
    if (share.cutter && sets.some((s) => s.backing?.sizing !== 'manual' || !s.backing.shape || s.backing.shape === 'auto' || ['shape', 'widthMm', 'heightMm'].some((k) => s.backing![k as 'shape'] !== sets[0]!.backing![k as 'shape'])))
      throw new Error('One cutter fits several stamps only when they all have the same shape and size');
    const made = sets.map((s, i) => (i === 0 ? s : { ...s, ...(share.cutter ? { cutter: false } : {}), ...(share.handle && s.handle !== false && !isGluedMount(handleRevision(mountFor(s) !== 'none', s.standard ?? mountRevision(mountFor(s)))) ? { handle: 'shared' as const } : {}) }));
    return addSets(store, made, `Add ${sets.length} cookie${sets.length === 1 ? '' : 's'}`);
  },

  /**
   * Add handles on their own, to print many at once and glue into or onto stamps made earlier: any
   * mix of designs and sizes, each at its place (`at`, mm on the workplane). `plates` names the plates they
   * need, on `printer`; `projectName` names the design after them. One undo step.
   */
  addHandles(store: DocumentStore, handles: readonly { revision: FixedHandleRevision; sizeMm?: number; at: readonly [number, number] }[], opts: { plates?: number; projectName?: string; printer?: PrinterSetup | null } = {}): NodeId[] {
    const { maxCount } = handlePlateDefaults;
    if (!handles.length || handles.length > maxCount) throw new Error(`Choose between 1 and ${maxCount} handles`);
    const p = store.project;
    const used = new Set(Object.values(p.nodes).map((n) => n.name)), next = new Map<string, number>();
    const made = handles.map((h): HandleNode => {
      const settings = defaultHandleSettings(h.revision, h.sizeMm);
      const err = validateHandleSettings(settings);
      if (err) throw new Error(err);
      const size = handleSize(settings);
      const base = `${h.revision === flatHandle.revision ? 'Flat handle' : 'Handle'}${size === undefined || size === handleSizes.standard ? '' : ` ${size} mm,`}`;
      let k = next.get(base) ?? 1;
      while (used.has(`${base} ${k}`)) k++;
      next.set(base, k + 1);
      return { id: newId(), name: `${base} ${k}`, parentId: null, visible: true, locked: false, role: 'solid', color: '#27ae60', kind: 'handle', settings, transform: workplaneTransform(p.settings.workplane, [h.at[0], h.at[1], 0]) };
    });
    store.transact(`Add ${made.length} handle${made.length === 1 ? '' : 's'}`, (d) => {
      if (opts.projectName) d.name = opts.projectName;
      if (opts.printer) d.printing.printer = structuredClone(opts.printer);
      for (let k = d.printing.plates.length; k < (opts.plates ?? 1); k++) d.printing.plates.push({ id: newId('pl'), name: `Plate ${k + 1}` });
      for (const n of made) {
        d.nodes[n.id] = n;
        d.rootIds.push(n.id);
      }
    });
    return made.map((n) => n.id);
  },

  /** Add loose lock parts, to print apart from the sets (see `addHandles` for `at` and the options). One undo step. */
  addLockParts(store: DocumentStore, parts: readonly { part: LockPartId; at: readonly [number, number] }[], opts: { plates?: number; projectName?: string; printer?: PrinterSetup | null } = {}): NodeId[] {
    const most = lockPlateDefaults.maxSets * lockParts.reduce((n, x) => n + x.count, 0);
    if (!parts.length || parts.length > most) throw new Error(`Choose locks for 1 to ${lockPlateDefaults.maxSets} stamps`);
    const p = store.project;
    const used = new Set(Object.values(p.nodes).map((n) => n.name)), next = new Map<LockPartId, number>();
    const made = parts.map(({ part, at }): LockPartNode => {
      const spec = lockParts.find((x) => x.id === part);
      if (!spec) throw new Error('Unknown lock part');
      let k = next.get(part) ?? 1;
      while (used.has(`${spec.name} ${k}`)) k++;
      next.set(part, k + 1);
      return { id: newId(), name: `${spec.name} ${k}`, parentId: null, visible: true, locked: false, role: 'solid', color: '#f2c94c', kind: 'lockPart', part, transform: workplaneTransform(p.settings.workplane, [at[0], at[1], 0]) };
    });
    store.transact(`Add ${made.length} lock parts`, (d) => {
      if (opts.projectName) d.name = opts.projectName;
      if (opts.printer) d.printing.printer = structuredClone(opts.printer);
      for (let k = d.printing.plates.length; k < (opts.plates ?? 1); k++) d.printing.plates.push({ id: newId('pl'), name: `Plate ${k + 1}` });
      for (const n of made) {
        d.nodes[n.id] = n;
        d.rootIds.push(n.id);
      }
    });
    return made.map((n) => n.id);
  },

  /**
   * Add the same cookie in other sizes, in one undo step: for each size a stamp with the artwork
   * made for it and the first stamp's settings, and a cutter with the first cutter's settings. The
   * cutter follows its own stamp, so walls, edge and clearances stay as they are. A handle does not
   * depend on the cookie's size: the new stamps use the one the first stamp has, unless it is glued in;
   * then each gets a copy. Returns the new stamps.
   */
  addSetSizes(store: DocumentStore, stampId: NodeId, sizes: readonly { name: string; artwork: StampArtwork; settings?: Partial<StampSettings> }[]): NodeId[] {
    const p = store.project;
    const from = p.nodes[stampId];
    if (from?.kind !== 'stamp') throw new Error('Not a stamp');
    assertWhole(p, stampId);
    if (!sizes.length) throw new Error('Choose at least one size');
    if (from.parentId) assertEditable(p, [from.parentId]);
    const { cutterIds, handleIds } = setPartsOf(p, stampId);
    const cutter = p.nodes[cutterIds[0] ?? sharedCutterOf(p, stampId) ?? ''];
    const own = p.nodes[handleIds[0] ?? ''];
    const glued = own?.kind === 'handle' && isGluedMount(own.settings.standard) ? own : undefined;
    const used = new Set(Object.values(p.nodes).map((n) => n.name));
    const named = (want: string) => {
      let name = want;
      for (let k = 2; used.has(name); k++) name = `${want} ${k}`;
      used.add(name);
      return name;
    };
    const b0 = profileBounds(from.artwork.silhouette, 1);
    let y = from.transform.position[1], below = (b0.max[1] - b0.min[1]) / 2;
    const added: SceneNode[] = [], stamps: NodeId[] = [];
    for (const s of sizes) {
      const artwork = structuredClone(s.artwork), settings = { ...structuredClone(from.settings), ...structuredClone(s.settings ?? {}) };
      const err = validateStampArtwork(artwork) ?? validateStampSettings(settings);
      if (err) throw new Error(err);
      const base = s.name.trim().slice(0, 100) || 'Cookie';
      // Rows below each other; parts that still touch are moved to free places after they are built.
      const b = profileBounds(artwork.silhouette, 1);
      const half = Math.max(b.max[1] - b.min[1], settings.backing.sizing === 'manual' ? settings.backing.heightMm : 0) / 2;
      const width = Math.max(b.max[0] - b.min[0], settings.backing.sizing === 'manual' ? settings.backing.widthMm : 0);
      y -= below + half + 30;
      below = half;
      const at = (dx: number): Transform => ({ ...structuredClone(from.transform), position: [from.transform.position[0] + dx, y, from.transform.position[2]] });
      const stamp: StampNode = { ...structuredClone(from), id: newId(), name: named(`${base} stamp`), locked: false, transform: at(0), artwork, settings };
      added.push(stamp);
      stamps.push(stamp.id);
      if (cutter?.kind === 'cutter') {
        added.push({ ...structuredClone(cutter), id: newId(), name: named(`${base} cutter`), parentId: from.parentId, locked: false, stampId: stamp.id, transform: at(width + 30) });
      }
      if (glued) {
        added.push({ ...structuredClone(glued), id: newId(), name: named(`${base} handle`), parentId: from.parentId, locked: false, stampId: stamp.id, transform: at(-(width / 2 + 20)) });
      }
    }
    store.transact(`Add ${sizes.length} size${sizes.length === 1 ? '' : 's'} of ${from.name.replace(/\s*stamp$/i, '') || 'Cookie'}`, (d) => {
      // An older handle is known only while its stamp is the only one: it gets its link now.
      for (const id of handleIds) {
        const h = d.nodes[id];
        if (h?.kind === 'handle') h.stampId ??= stampId;
      }
      const parent = from.parentId ? d.nodes[from.parentId] : undefined;
      for (const n of added) {
        d.nodes[n.id] = n as Draft<SceneNode>;
        if (parent?.kind === 'group') parent.childIds.push(n.id);
        else d.rootIds.push(n.id);
      }
    });
    return stamps;
  },

  /**
   * Add or remove a set's cutter, its handle and the hole for a handle, or switch that hole between
   * the V7.1 WedgeLock twist lock and the R23.3-P1 pin, in one undo step. The hole and the handle are
   * separate (owner, 2026-12-16): a stamp can have the hole and no handle, and a handle for a stamp
   * without a hole is the flat one. A handle that is there follows the hole. Every other stamp setting
   * the user chose is kept, except that a stamp too thin for the hole is made thick enough; the hole
   * switched off and on is the same hole. `sizeMm` is the diameter of the handle and its hole; a
   * stamp of a kind that comes in one size only takes the current twist lock with it. New parts are put
   * beside the stamp. `duoLock` gives the stamp the grooves for its two locks, and the cutter follows with its
   * holes; `keepLockHoles` leaves the holes in the cutter when the stamp has no lock. A saved set that keeps its lock keeps its own revision. Returns the set's parts afterwards.
   */
  setSetParts(store: DocumentStore, stampId: NodeId, want: { cutter?: boolean; hole?: boolean; handle?: boolean; lock?: boolean; sizeMm?: number; duoLock?: boolean; keepLockHoles?: boolean }): { cutterIds: NodeId[]; handleIds: NodeId[] } {
    const p = store.project;
    const stamp = p.nodes[stampId];
    if (!stamp || stamp.kind !== 'stamp') throw new Error('Not a stamp');
    assertWhole(p, stampId);
    const now = setPartsOf(p, stampId);
    const old = stamp.settings;
    const hasCutter = now.cutterIds.length > 0, hasHandle = now.handleIds.length > 0;
    const cutterOn = want.cutter ?? hasCutter;
    const handleOn = want.handle ?? hasHandle;
    const holeOn = want.hole ?? old.recess.enabled;
    const isLock = isTwistLock(old.standard);
    const oldSize = stampHandleSize(old) ?? handleSizes.standard;
    const resized = want.sizeMm !== undefined && want.sizeMm !== oldSize;
    const size = want.sizeMm ?? oldSize;
    const lockOn = want.lock ?? (resized ? true : isLock);
    if (resized && holeOn && !lockOn) throw new Error('The push-on handle comes in one size');
    // Other parts coming and going leave the stamp, and the revision it was made to, exactly as it is.
    const changed = holeOn !== old.recess.enabled || (holeOn && lockOn !== isLock) || resized;
    let settings = old;
    if (changed) {
      const mount: HandleMount = !holeOn ? 'none' : lockOn ? 'lock' : 'pin';
      const revision = resized && !hasHandleSizes(old.standard) ? mountRevision('lock') : mount === 'none' || lockOn === isLock ? old.standard : mountRevision(mount);
      const fresh = stampSettingsForMount(old.mode, mount, revision, size);
      settings = { ...old, standard: revision, recess: revision === old.standard ? { ...old.recess, enabled: holeOn, ...(resized ? { widthMm: size, lengthMm: size } : {}) } : { ...fresh.recess, marginMm: old.recess.marginMm }, minRemainingMm: Math.max(old.minRemainingMm, holeOn ? fresh.minRemainingMm : 0) };
      if (holeOn) {
        // The hole needs its depth and a floor over it, and an engraved stamp needs both above the engraving.
        settings.backingMm = Math.max(old.backingMm, Math.round((deepestOf(stamp) + settings.recess.depthMm + settings.minRemainingMm) * 1e6) / 1e6);
      }
    }
    const duoLock = want.duoLock ?? !!old.duoLock;
    if (duoLock !== !!old.duoLock) settings = withDuoLock(settings, duoLock, deepestOf(stamp));
    const turnsOn = (duoLock && !old.duoLock) || want.keepLockHoles;
    if (turnsOn && [stampId, ...now.cutterIds].some((id) => isLeftHand(p.nodes[id]!.transform))) throw new Error(NO_MIRROR);
    // The places of the lock follow this stamp's own picture: in another cookie's cutter they would not line up.
    if (duoLock && !old.duoLock && !cutterOn && sharedCutterOf(p, stampId)) throw new Error('This stamp uses the cutter of another cookie, where its lock would not line up. Give it a cookie cutter of its own first.');
    const serr = validateStampSettings(settings);
    if (serr) throw new Error(serr);
    // Only cutters that stay: a new one gets the choice below.
    const holes = cutterOn && want.keepLockHoles !== undefined ? now.cutterIds.filter((id) => { const c = p.nodes[id]; return c?.kind === 'cutter' && !!c.settings.keepLockHoles !== want.keepLockHoles; }) : [];
    const handleStandard = handleRevision(holeOn, settings.standard);
    const handleSettings = defaultHandleSettings(handleStandard, stampHandleSize(settings));
    const removeIds = [...(cutterOn ? [] : now.cutterIds), ...(handleOn ? [] : now.handleIds)];
    // A handle that stays while the hole or the lock changes becomes the kind that fits.
    const retune = changed && handleOn ? now.handleIds.filter((id) => { const h = p.nodes[id]; return h?.kind === 'handle' && (h.settings.standard !== handleStandard || handleSize(h.settings) !== handleSize(handleSettings)); }) : [];
    assertEditable(p, [stampId, ...removeIds, ...retune, ...holes]);
    const addCutter = cutterOn && !hasCutter;
    // Asked for by name, so also for a stamp that uses another set's handle until now.
    const addHandle = handleOn && !hasHandle;
    const settingsChanged = (changed || duoLock !== !!old.duoLock) && JSON.stringify(settings) !== JSON.stringify(old);
    if (!holes.length && !removeIds.length && !retune.length && !addCutter && !addHandle && !settingsChanged) return now;

    const b = profileBounds(stamp.artwork.silhouette, 1);
    const stampHalf = (b.max[0] - b.min[0]) / 2 + settings.backingClearanceMm + settings.detailMm;
    const gap = 10;
    const beside = (dx: number): Transform => ({ ...stamp.transform, position: [stamp.transform.position[0] + dx, stamp.transform.position[1], stamp.transform.position[2]] });
    const base = stamp.name.replace(/\s*stamp$/i, '') || 'Cookie';
    const common = (name: string, color: string, t: Transform) => ({ id: newId(), name: uniqueName(p, name), parentId: stamp.parentId, transform: t, visible: true, locked: false, role: 'solid' as const, color });
    const added: SceneNode[] = [];
    if (addCutter) {
      const cutter: CutterSettings = { ...defaultCutterSettings(cutterFor(settings.standard)), ...(want.keepLockHoles ? { keepLockHoles: true } : {}) };
      const cutterHalf = stampHalf + cutter.clearanceMm + cutter.baseWallMm + cutter.lipExtensionMm;
      added.push({ ...common(`${base} cutter`, '#f2994a', beside(stampHalf + gap + cutterHalf)), kind: 'cutter', stampId, settings: cutter });
    }
    if (addHandle) {
      const half = (handleSettings.style === 'fin' ? handleSettings.baseWidthMm : handleSettings.gripDiameterMm) / 2;
      added.push({ ...common(`${base} handle`, '#27ae60', beside(-(stampHalf + gap + half))), kind: 'handle', settings: handleSettings, stampId });
    }
    const what = [duoLock !== !!old.duoLock && (duoLock ? 'lock' : 'no lock'), holes.length > 0 && (want.keepLockHoles ? 'keep the lock holes' : 'lock holes follow the stamp'), addCutter && 'add cutter', addHandle && 'add handle', now.cutterIds.some((id) => removeIds.includes(id)) && 'remove cutter', now.handleIds.some((id) => removeIds.includes(id)) && 'remove handle',
      changed && (holeOn !== old.recess.enabled ? (holeOn ? 'hole for the handle' : 'no hole for the handle') : resized ? `handle ${size} mm` : lockOn ? 'twist lock on' : 'twist lock off')].filter(Boolean).join(', ');
    store.transact(`${stamp.name}: ${what || 'handle recess'}`, (d) => {
      const ds = d.nodes[stampId];
      if (ds?.kind === 'stamp') ds.settings = settings;
      for (const id of removeIds) {
        removeFromParent(d, id);
        delete d.nodes[id];
      }
      for (const id of retune) {
        const h = d.nodes[id];
        if (h?.kind === 'handle') { h.settings = structuredClone(handleSettings); h.stampId = stampId; }
      }
      for (const id of holes) {
        const c = d.nodes[id];
        if (c?.kind !== 'cutter') continue;
        if (want.keepLockHoles) c.settings.keepLockHoles = true;
        else delete c.settings.keepLockHoles;
      }
      for (const n of added) {
        d.nodes[n.id] = n;
        if (n.parentId) {
          const parent = d.nodes[n.parentId];
          if (parent?.kind === 'group') parent.childIds.push(n.id);
        } else d.rootIds.push(n.id);
      }
    });
    return setPartsOf(store.project, stampId);
  },

  /**
   * Change stamp settings (validated; state unchanged on error). Switching between debossing and
   * embossing updates the backing, depth and fillet that still hold the other mode's defaults;
   * values the user changed are kept.
   */
  setStampSettings(store: DocumentStore, id: NodeId, patch: Partial<StampSettings>, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'stamp') throw new Error('Not a stamp');
    assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    let next: StampSettings = { ...n.settings, ...patch, recess: { ...n.settings.recess, ...(patch.recess ?? {}) }, backing: { ...n.settings.backing, ...(patch.backing ?? {}) } };
    if (patch.mode && patch.mode !== n.settings.mode) {
      const defaults = (mode: StampMode) => (n.settings.recess.enabled ? defaultStampSettings(mode, n.settings.standard) : stampSettingsForMount(mode, 'none', n.settings.standard));
      const from = defaults(n.settings.mode), to = defaults(patch.mode);
      for (const k of ['backingMm', 'detailMm', 'draftDeg', 'filletMm'] as const) if (n.settings[k] === from[k] && !(k in patch)) next = { ...next, [k]: to[k] };
      if (next.duoLock) next = withDuoLock(next, true, next.mode === 'emboss' ? deepestOf({ ...n, settings: next }) : 0);
    }
    const err = validateStampSettings(next);
    if (err) throw new Error(err);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'stamp') dn.settings = next;
    }, coalesceKey ? { coalesceKey } : {});
  },

  /**
   * Replace a stamp's editable design in one undo step (null removes it, keeping the current
   * outlines). Manual tools, AI and MCP all go through here. `generated` are the outlines built from
   * the design (contours `designArtwork`): they replace the stamp's detail, silhouette and per-detail
   * heights in the same step, so every consumer of the outlines follows the design. Returns issues
   * instead of throwing; nothing changes when any is returned. `expectRevision` rejects stale edits.
   */
  setStampDesign(store: DocumentStore, id: NodeId, design: CookieDesign | null, opts: { label?: string; expectRevision?: number; coalesceKey?: string; amendLast?: boolean; generated?: { detail: ProfileRegion[]; silhouette: ProfileRegion[]; detailHeights: number[] } } = {}): DesignIssue[] {
    if (opts.expectRevision !== undefined && opts.expectRevision !== store.revision) return [{ code: 'stale', message: 'The project changed since this edit was prepared.' }];
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'stamp') return [{ code: 'invalid', message: 'Not a stamp.' }];
    if (isEffectivelyLocked(store.project, id)) return [{ code: 'locked', message: `${n.name} is locked.` }];
    if (cutPieceOfSet(store.project, id)) return [{ code: 'locked', message: CUT }];
    if (design) {
      const issues = validateDesign(design);
      if (issues.length) return issues;
    }
    if (violatesLocks(n.artwork.design, design ?? undefined)) return [{ code: 'locked', message: 'Unlock protected artwork in a separate edit first.' }];
    const gen = opts.generated;
    if (design && !gen) return [{ code: 'invalid', message: 'Generate the outlines from the design before applying it.' }];
    if (gen) {
      const err = validateStampArtwork({ ...n.artwork, detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights, design: design ?? undefined });
      if (err) return [{ code: 'geometry', message: err }];
    }
    const next = design ? structuredClone(design) : undefined;
    if (next) forgetLost(next);
    store.transact(opts.label ?? (design ? `Edit ${n.name} artwork` : `Remove ${n.name} design`), (d) => {
      const dn = d.nodes[id];
      if (dn?.kind !== 'stamp') return;
      if (next) dn.artwork.design = next;
      else delete dn.artwork.design;
      if (gen) {
        dn.artwork.detail = copyRegions(gen.detail);
        dn.artwork.silhouette = copyRegions(gen.silhouette);
        dn.artwork.detailHeights = [...gen.detailHeights];
      }
    }, opts.amendLast ? { amendLast: true } : opts.coalesceKey ? { coalesceKey: opts.coalesceKey } : {});
    return [];
  },

  setCutterSettings(store: DocumentStore, id: NodeId, patch: Partial<CutterSettings>, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'cutter') throw new Error('Not a cutter');
    assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    const next = { ...n.settings, ...patch };
    const err = validateCutterSettings(next);
    if (err) throw new Error(err);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'cutter') dn.settings = next;
    }, coalesceKey ? { coalesceKey } : {});
  },

  setHandleSettings(store: DocumentStore, id: NodeId, patch: Partial<HandleSettings>, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'handle') throw new Error('Not a handle');
    assertWhole(store.project, id);
    assertEditable(store.project, [id]);
    const next = { ...n.settings, ...patch };
    const err = validateHandleSettings(next);
    if (err) throw new Error(err);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'handle') dn.settings = next;
    }, coalesceKey ? { coalesceKey } : {});
  },

  /** Change a profile's extrusion height. */
  setProfileHeight(store: DocumentStore, id: NodeId, height: number, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'profile') throw new Error('Not an outline');
    assertEditable(store.project, [id]);
    const err = validateProfile(n.regions, height);
    if (err) throw new Error(err);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'profile') dn.height = height;
    }, coalesceKey ? { coalesceKey } : {});
  },

  /** Update primitive parameters. Throws with a readable message if invalid (state unchanged). */
  setParams(store: DocumentStore, id: NodeId, patch: PrimitiveParams, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n || n.kind !== 'primitive') throw new Error('Not a primitive');
    if (n.fitStep !== undefined) throw new Error('Fit rings have a fixed size.');
    assertEditable(store.project, [id]);
    const next = { ...n.params, ...patch };
    const err = validatePrimitiveParams(n.primitive, next);
    if (err) throw new Error(err);
    store.transact(`Edit ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (dn && dn.kind === 'primitive') Object.assign(dn.params, patch);
    }, coalesceKey ? { coalesceKey } : {});
  },

  /** Resize a primitive by per-axis factors (gizmo scale or size fields). */
  resize(store: DocumentStore, id: NodeId, factors: Vec3): void {
    const n = store.project.nodes[id];
    if (n?.kind === 'stamp' || n?.kind === 'cutter' || n?.kind === 'handle') assertWhole(store.project, id);
    if (n && n.kind === 'profile') {
      assertEditable(store.project, [id]);
      const f = factors.map((x) => Math.abs(x)) as Vec3;
      const regions = f[0] === 1 && f[1] === 1 ? n.regions : scaleProfile(n.regions, f);
      const height = f[2] === 1 ? n.height : cleanNumber(n.height * f[2], 9);
      const err = validateProfile(regions, height);
      if (err) throw new Error(err);
      store.transact(`Resize ${n.name}`, (d) => {
        const dn = d.nodes[id];
        if (dn && dn.kind === 'profile') {
          if (regions !== n.regions) dn.regions = regions;
          dn.height = height;
        }
      });
      return;
    }
    if (n?.kind === 'imported') {
      assertEditable(store.project, [id]);
      const [x, y, z] = factors.map((v) => Math.abs(v)) as Vec3;
      // One factor for all directions: stretched, a round hole would no longer be an exact circle.
      if (Math.abs(x - y) > 1e-9 * x || Math.abs(x - z) > 1e-9 * x) throw new Error('This part keeps its proportions: width, depth and height change together.');
      const scale = cleanNumber(n.scale * x, 12);
      if (!(scale >= IMPORT_SCALE.min && scale <= IMPORT_SCALE.max)) throw new Error('This size is too far from the size in the file.');
      if (scale === n.scale) return;
      store.transact(`Resize ${n.name}`, (d) => {
        const dn = d.nodes[id];
        if (dn?.kind === 'imported') dn.scale = scale;
      });
      return;
    }
    if (n?.kind === 'mesh') {
      assertEditable(store.project, [id]);
      const whole = factors.map((v) => Math.abs(v)) as Vec3;
      if (whole.every((v) => v === 1)) return;
      const f = (n.texts ? bareFactors(n, whole) : whole) as Vec3, positions = scaledPositions(n, f), was = n.texts?.plain.was, texts = n.texts && resizedTexts(n, f, { positions, indices: n.indices }, was && resizedPart(store.project, was, f)), holes = n.holes && resizedHoles(n, f, { positions, indices: n.indices });
      store.transact(`Resize ${n.name}`, (d) => {
        const dn = d.nodes[id];
        if (dn?.kind !== 'mesh') return;
        dn.positions = positions;
        if (texts) dn.texts = texts; else delete dn.texts;
        if (holes) dn.holes = holes; else delete dn.holes;
        if (n.solid) dn.solid = resizedZones(n.solid, f);
      });
      if (texts?.stretched) { const before = askedSize(n.texts); askSize(texts, whole.map((k, d) => (k === 1 ? before?.[d] ?? null : meshSize(n)[d]! * k))); }
      return;
    }
    if (n && n.kind === 'text') throw new Error('Change the letter height to resize text; the outlines are regenerated from the font.');
    if (n && n.kind === 'stamp' && (n.artwork.text || n.settings.backing.shape !== 'auto'))
      throw new Error(n.settings.backing.shape !== 'auto' ? 'Set the backing size in the inspector (Manual size); the design keeps its size.' : 'Change the letter height to resize a text stamp.');
    if (n && n.kind === 'stamp') {
      assertEditable(store.project, [id]);
      const f = factors.map((x) => Math.abs(x)) as Vec3;
      if (f[2] !== 1 && f[0] === 1 && f[1] === 1) throw new Error('A stamp\'s height comes from its backing and detail settings. Change them in the inspector.');
      if (f[0] === 1 && f[1] === 1) return;
      // Scale detail and silhouette about the same centre (the silhouette's), so they stay aligned.
      const b = profileBounds(n.artwork.silhouette, 1);
      const cx = (b.min[0] + b.max[0]) / 2, cy = (b.min[1] + b.max[1]) / 2;
      const m = (q: [number, number]): [number, number] => [cx + (q[0] - cx) * f[0], cy + (q[1] - cy) * f[1]];
      const sc = (rs: ProfileRegion[]) => rs.map((g) => ({ outer: g.outer.map(m), holes: g.holes.map((h) => h.map(m)) }));
      const artwork: StampArtwork = { ...n.artwork, detail: sc(n.artwork.detail), silhouette: sc(n.artwork.silhouette) };
      const err = validateStampArtwork(artwork);
      if (err) throw new Error(err);
      store.transact(`Resize ${n.name}`, (d) => {
        const dn = d.nodes[id];
        if (dn && dn.kind === 'stamp') dn.artwork = artwork;
      });
      return;
    }
    if (n && (n.kind === 'cutter' || n.kind === 'handle'))
      throw new Error(n.kind === 'cutter' ? 'A cutter follows its stamp: resize the stamp instead.' : 'Change the handle\'s sizes in the inspector.');
    if (!n || n.kind !== 'primitive') throw new Error('Only primitives and outlines can be resized in this version');
    if (n.fitStep !== undefined) throw new Error('Fit rings have a fixed size.');
    const next = primitiveDefs[n.primitive].resize(n.params, factors);
    // Only recomputed values lose float noise; untouched parameters are kept bit for bit.
    const patch: PrimitiveParams = {};
    for (const k of Object.keys(next)) if (next[k] !== n.params[k]) patch[k] = cleanNumber(next[k]!, 9);
    if (Object.keys(patch).length) commands.setParams(store, id, patch);
  },

  setSupport(store: DocumentStore, id: NodeId, support: PartSupport): void {
    const n = store.project.nodes[id];
    if (!n || hasFixedPrintPart(store.project, id) || (n.support ?? 'off') === support) return;
    assertEditable(store.project, [id]);
    store.transact('Change print supports', d => { d.nodes[id]!.support = support; });
  },

  /** Brim and seam for the slicer (Orca research items 1 and 3). `null` leaves it to the slicer. */
  setPrintExtras(store: DocumentStore, id: NodeId, extras: { brim?: PartBrim | null; seam?: PartSeam | null; ironing?: PartIroning | null }): void {
    const n = store.project.nodes[id];
    if (!n) return;
    if (extras.brim && brimFixed(n.kind)) throw Error('Handles print with no brim, as the standard sets.');
    const brim = extras.brim === undefined ? n.brim : extras.brim ?? undefined;
    const seam = extras.seam === undefined ? n.seam : extras.seam ?? undefined;
    const ironing = extras.ironing === undefined ? n.ironing : extras.ironing ?? undefined;
    if (brim === n.brim && seam === n.seam && ironing === n.ironing) return;
    assertEditable(store.project, [id]);
    store.transact('Change print extras', d => {
      const m = d.nodes[id]!;
      if (brim) m.brim = brim; else delete m.brim;
      if (seam) m.seam = seam; else delete m.seam;
      if (ironing) m.ironing = ironing; else delete m.ironing;
    });
  },

  setTransform(store: DocumentStore, id: NodeId, t: Partial<Transform>, coalesceKey?: string): void {
    const n = store.project.nodes[id];
    if (!n) return;
    assertEditable(store.project, [id]);
    if (t.mirror) assertHand(store.project, id, { ...n.transform, mirror: t.mirror });
    store.transact(`Move ${n.name}`, (d) => {
      const dn = d.nodes[id];
      if (!dn) return;
      if (t.position) dn.transform.position = fixVec(t.position);
      if (t.rotation) dn.transform.rotation = fixVec(t.rotation);
      if (t.mirror) dn.transform.mirror = [...t.mirror];
    }, coalesceKey ? { coalesceKey } : {});
  },

  /** Set several transforms in one undo step (multi-object gizmo drags). */
  setTransforms(store: DocumentStore, updates: ReadonlyArray<{ id: NodeId; transform: Transform }>, label = 'Transform'): void {
    assertEditable(store.project, updates.map((u) => u.id));
    for (const u of updates) if (store.project.nodes[u.id]) assertHand(store.project, u.id, u.transform);
    store.transact(label, (d) => {
      for (const u of updates) {
        const dn = d.nodes[u.id];
        if (!dn) continue;
        dn.transform.position = fixVec(u.transform.position);
        dn.transform.rotation = fixVec(u.transform.rotation);
        dn.transform.mirror = [...u.transform.mirror];
      }
    });
  },

  rename(store: DocumentStore, id: NodeId, name: string): void {
    const trimmed = name.trim().slice(0, 120);
    if (!trimmed) return;
    store.transact('Rename', (d) => {
      const n = d.nodes[id];
      if (n) n.name = trimmed;
    });
  },

  setVisible(store: DocumentStore, ids: readonly NodeId[], visible: boolean): void {
    store.transact(visible ? 'Show' : 'Hide', (d) => {
      for (const id of ids) {
        const n = d.nodes[id];
        if (n) n.visible = visible;
      }
    });
  },

  setLocked(store: DocumentStore, ids: readonly NodeId[], locked: boolean): void {
    store.transact(locked ? 'Lock' : 'Unlock', (d) => {
      for (const id of ids) {
        const n = d.nodes[id];
        if (n) n.locked = locked;
      }
    });
  },

  /**
   * Turn a round cylinder hole lying flat into a teardrop hole (W-62c), in one undo step. The diameter
   * and length stay exactly the same, and so do the axis and the middle; only the point above the
   * circle is cut away as well, so the top of the hole slopes at the point angle instead of being flat.
   */
  teardropHole(store: DocumentStore, id: NodeId): void {
    const p = store.project;
    assertEditable(p, [id]);
    const why = teardropProblem(p, id);
    if (why) throw new Error(why);
    const n = p.nodes[id] as PrimitiveNode;
    const params: PrimitiveParams = { diameter: n.params.width!, length: n.params.height!, tipAngle: primitiveDefaults.teardrop.tipAngle };
    const err = validatePrimitiveParams('teardrop', params);
    if (err) throw new Error(err);
    const transform = teardropTransform(p, id, params.diameter! / 2, params.length!);
    // A name the app gave the cylinder follows the shape; a name the user chose stays.
    const name = /^Cylinder( \d+)?$/.test(n.name) ? uniqueName(p, primitiveDefs.teardrop.label) : n.name;
    store.transact('Make teardrop hole', (d) => {
      const m = d.nodes[id];
      if (!m || m.kind !== 'primitive') return;
      m.primitive = 'teardrop';
      m.params = params;
      m.transform = transform;
      m.name = name;
    });
  },

  setRole(store: DocumentStore, ids: readonly NodeId[], role: Role): void {
    assertEditable(store.project, ids);
    store.transact(role === 'hole' ? 'Make hole' : 'Make solid', (d) => {
      for (const id of ids) {
        const n = d.nodes[id];
        if (n) n.role = role;
      }
    });
  },

  setColor(store: DocumentStore, ids: readonly NodeId[], color: string): void {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new Error('Color must be #RRGGBB');
    assertEditable(store.project, ids);
    store.transact('Color', (d) => {
      for (const id of ids) {
        const n = d.nodes[id];
        if (n) n.color = color;
      }
    });
  },

  setGroupOp(store: DocumentStore, id: NodeId, op: GroupOp): void {
    if (isPiece(store.project.nodes[id])) throw new Error(CUT);
    assertEditable(store.project, [id]);
    store.transact(op === 'intersect' ? 'Intersect' : 'Union', (d) => {
      const n = d.nodes[id];
      if (n && n.kind === 'group') n.op = op;
    });
  },

  /**
   * Delete objects and everything inside them. A cutter cannot exist without the stamp whose
   * backing it follows, so deleting a stamp also deletes its cutters, in the same undo step
   * (they used to stay behind with the error "its stamp was deleted"). Returns those cutters.
   */
  delete(store: DocumentStore, ids: readonly NodeId[]): NodeId[] {
    const p = store.project;
    // Without its part, or without the side it keeps, a cut piece is nothing: it goes as a whole.
    let roots = outermost(p, ids.filter((id) => p.nodes[id]).map((id) => wholePiece(p, id)));
    assertEditable(p, roots);
    const all = new Set<NodeId>();
    for (const id of roots) for (const s of subtreeIds(p, id)) all.add(s);
    if (all.size === 0) return [];
    // Another piece of a cut stamp is the same stamp: what followed the one that goes follows that one now.
    const heirs = new Map<NodeId, NodeId>();
    for (const n of Object.values(p.nodes)) {
      if ((n.kind !== 'cutter' && n.kind !== 'handle') || all.has(n.id) || !n.stampId || !all.has(n.stampId)) continue;
      const heir = twinsOf(p, n.stampId).find((t) => !all.has(t));
      if (heir) heirs.set(n.id, heir);
    }
    const followers = Object.values(p.nodes)
      .filter((n) => n.kind === 'cutter' && !all.has(n.id) && n.stampId && all.has(n.stampId) && !heirs.has(n.id))
      .map((n) => n.id);
    const lockedFollower = followers.find((id) => p.nodes[id]!.locked);
    if (lockedFollower) throw new Error(`"${p.nodes[lockedFollower]!.name}" follows this stamp and is locked. Unlock it, or delete it first.`);
    if (followers.length) {
      roots = outermost(p, [...roots, ...followers.map((id) => wholePiece(p, id))]);
      assertEditable(p, roots);
      for (const root of roots) for (const id of subtreeIds(p, root)) all.add(id);
    }
    // Deleting a group would also delete anything locked inside it.
    const lockedInside = [...all].find((id) => p.nodes[id]?.locked);
    if (lockedInside) throw new Error(`"${p.nodes[lockedInside]!.name}" is locked. Unlock it before deleting the group that contains it.`);
    store.transact(roots.length > 1 ? `Delete ${roots.length} objects` : 'Delete', (d) => {
      for (const id of roots) removeFromParent(d, id);
      for (const id of all) delete d.nodes[id];
      for (const [id, heir] of heirs) {
        const n = d.nodes[id];
        if (n?.kind === 'cutter' || n?.kind === 'handle') n.stampId = heir;
      }
    });
    return followers;
  },

  /** Duplicate subtrees; returns new root ids. Copies are offset unless offset is [0,0,0]. */
  duplicate(store: DocumentStore, ids: readonly NodeId[], offset: Vec3 = [modelingDefaults.duplicateOffsetMm, modelingDefaults.duplicateOffsetMm, 0]): NodeId[] {
    const p = store.project;
    ids = outermost(p, ids);
    // A copy is inserted next to its source, so the source's parent group changes too.
    assertEditable(p, ids.map((id) => p.nodes[id]?.parentId).filter((x): x is NodeId => !!x));
    assertOutsidePieces(p, ids);
    /** Pieces copied together belong together; they are not pieces of the first part. */
    const cuts = new Map<string, string>();
    const created: NodeId[] = [];
    const copies: SceneNode[] = [];
    const copyOf = new Map<NodeId, NodeId>();
    const parentInsert: Array<{ parentId: NodeId | null; afterId: NodeId; id: NodeId }> = [];
    const copySubtree = (id: NodeId, parentId: NodeId | null): NodeId => {
      const src = p.nodes[id]!;
      const nid = newId();
      const copy: SceneNode = structuredClone(src) as SceneNode;
      copy.id = nid;
      copy.parentId = parentId;
      if (copy.kind === 'group') {
        copy.childIds = (src as GroupNode).childIds.map((c) => copySubtree(c, nid));
        if (copy.cut) {
          if (!cuts.has(copy.cut)) cuts.set(copy.cut, newId());
          copy.cut = cuts.get(copy.cut)!;
        }
      }
      copies.push(copy);
      copyOf.set(id, nid);
      return nid;
    };
    const names = new Set(Object.values(p.nodes).map((n) => n.name));
    for (const id of ids) {
      const src = p.nodes[id];
      if (!src) continue;
      const nid = copySubtree(id, src.parentId);
      const root = copies.find((c) => c.id === nid)!;
      // Keep the suffix within the project loader's 200-character name limit (PR 13, Codex).
      let name: string;
      let i = 1;
      do {
        const suffix = i === 1 ? ' copy' : ' copy ' + i;
        name = src.name.slice(0, 200 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix;
        i++;
      } while (names.has(name));
      names.add(name);
      root.name = name;
      created.push(nid);
      parentInsert.push({ parentId: src.parentId, afterId: id, id: nid });
    }
    // A copied cutter or handle follows the stamp copied with it. Copied on its own it stays with its
    // stamp. An older handle has no link and is known only as long as its stamp is the only one, so
    // the copy ends that: both handles get their link now.
    const copied = new Map(copies.map((c) => [c.id, c]));
    const older: { handleId: NodeId; stampId: NodeId }[] = [];
    for (const [from, to] of copyOf) {
      const c = copied.get(to)!;
      if ((c.kind === 'cutter' || c.kind === 'handle') && c.stampId) c.stampId = copyOf.get(c.stampId) ?? c.stampId;
      if (c.kind !== 'stamp') continue;
      for (const handleId of setPartsOf(p, from).handleIds) {
        const h = p.nodes[handleId];
        if (h?.kind !== 'handle' || h.stampId) continue;
        older.push({ handleId, stampId: from });
        const twin = copied.get(copyOf.get(handleId) ?? '');
        if (twin?.kind === 'handle') twin.stampId = to;
      }
    }
    store.transact('Duplicate', (d) => {
      for (const c of copies) d.nodes[c.id] = c as Draft<SceneNode>;
      for (const { handleId, stampId } of older) {
        const h = d.nodes[handleId];
        if (h?.kind === 'handle') h.stampId = stampId;
      }
      for (const ins of parentInsert) {
        const list = ins.parentId ? (d.nodes[ins.parentId] as Draft<GroupNode>).childIds : d.rootIds;
        const idx = list.indexOf(ins.afterId);
        list.splice(idx + 1, 0, ins.id);
        // The copy is not in `p` yet: convert the world offset through the source's parent frame.
        translateWorld(d, p, ins.id, offset, ins.afterId);
      }
    });
    return created;
  },

  /**
   * Group sibling nodes. Children keep their world placement; the group origin is placed at the
   * bottom-centre of their combined bounds (in the parent frame when bounds are available).
   */
  group(store: DocumentStore, ids: readonly NodeId[], bounds?: BoundsProvider, op: GroupOp = 'union'): NodeId {
    const p = store.project;
    const valid = ids.filter((id) => p.nodes[id]);
    if (valid.length < 1) throw new Error('Select objects to group');
    if (valid.some(id => p.nodes[id]?.kind === 'mesh')) throw new Error('An opened 3D model cannot be put in a group. Use Join with the model chosen.');
    const parentId = p.nodes[valid[0]!]!.parentId;
    if (valid.some((id) => p.nodes[id]!.parentId !== parentId)) throw new Error('Grouped objects must share the same parent');
    assertEditable(p, parentId ? [...valid, parentId] : valid);
    assertOutsidePieces(p, valid);
    const siblings = parentId ? (p.nodes[parentId] as GroupNode).childIds : p.rootIds;
    const ordered = siblings.filter((s) => valid.includes(s));
    let origin: Vec3 = [0, 0, 0];
    // Place the origin on the group's material (solids), not on holes that stick out of it.
    const solidIds = ordered.filter((id) => p.nodes[id]!.role === 'solid');
    const basis = solidIds.length > 0 ? solidIds : ordered;
    const boxes = basis.map((id) => bounds?.(id)).filter((b): b is Aabb => !!b);
    if (boxes.length === basis.length && boxes.length > 0) {
      const u = aabb.unionAll(boxes);
      const c = aabb.center(u);
      const worldOrigin: Vec3 = [c[0], c[1], u.min[2]];
      const inv = mat4.invertRigid(parentId ? worldMatrix(p, parentId) : mat4.identity());
      origin = fixVec(mat4.transformPoint(inv, worldOrigin));
    } else {
      const ps = ordered.map((id) => p.nodes[id]!.transform.position);
      origin = fixVec(vec3.scale(ps.reduce((a, b) => vec3.add(a, b), [0, 0, 0] as Vec3), 1 / ps.length));
    }
    const gid = newId();
    const group: GroupNode = {
      id: gid,
      kind: 'group',
      op,
      childIds: ordered,
      name: uniqueName(p, 'Group'),
      parentId,
      transform: { position: origin, rotation: [0, 0, 0], mirror: [false, false, false] },
      visible: true,
      locked: false,
      role: 'solid',
      color: p.nodes[ordered[0]!]!.color,
    };
    store.transact('Group', (d) => {
      const list = parentId ? (d.nodes[parentId] as Draft<GroupNode>).childIds : d.rootIds;
      const firstIdx = list.indexOf(ordered[0]!);
      const remaining = list.filter((x) => !ordered.includes(x));
      remaining.splice(Math.min(firstIdx, remaining.length), 0, gid);
      if (parentId) (d.nodes[parentId] as Draft<GroupNode>).childIds = remaining;
      else d.rootIds = remaining;
      d.nodes[gid] = group as Draft<GroupNode>;
      for (const id of ordered) {
        const n = d.nodes[id]!;
        n.parentId = gid;
        n.transform.position = fixVec(vec3.sub(n.transform.position, origin));
      }
    });
    return gid;
  },

  /**
   * An opened model that was joined with other parts, or had them cut out of it (`joinShapes`): it gets the new skin, and the other parts go. One
   * undo step brings all of it back. It stands where it stood, `made` is in its own frame. `colour`: without paint, what is left has this one.
   */
  joinModel(store: DocumentStore, id: NodeId, others: readonly NodeId[], made: Pick<MeshNode, 'positions' | 'indices' | 'paint'> & { colour?: { hex: string; filamentId: string | null } }, label = 'Join'): void {
    const p = store.project, n = p.nodes[id], gone = others.filter((o) => o !== id && p.nodes[o]);
    if (n?.kind !== 'mesh' || !gone.length) throw new Error('Choose an opened 3D model and another part.');
    if ([id, ...gone].some((o) => p.nodes[o]!.parentId !== null)) throw new Error('Choose parts that are not inside a group.');
    const all = gone.flatMap((g) => subtreeIds(p, g));
    if (all.some((o) => ['stamp', 'cutter', 'handle'].includes(p.nodes[o]!.kind))) throw new Error('Parts of a cookie set cannot be joined with a 3D model.');
    assertEditable(p, [id, ...all]);
    assertOutsidePieces(p, [id, ...gone]);
    const count = trianglesIn(made), solid = zonesIn([id, ...gone].flatMap((o) => solidZones(p, o, () => ({ ...triangles(made), stands: transformToMatrix(n.transform) }))), n);
    if (made.paint && (made.paint.of.length !== count || made.paint.colours.length > 16)) throw new Error('The colors do not fit the new shape.');
    store.transact(label, (d) => {
      d.nodes[id] = withSkin(n, made, solid) as Draft<MeshNode>;
      for (const o of all) delete d.nodes[o];
      d.rootIds = d.rootIds.filter((r) => !gone.includes(r));
    });
  },

  /** An opened 3D model gets another skin, as room was made in it for another part. Its name and place stay, and so does the other part. */
  reshapeModel(store: DocumentStore, id: NodeId, made: Pick<MeshNode, 'positions' | 'indices' | 'paint'>, label: string): void {
    const p = store.project, n = p.nodes[id];
    if (n?.kind !== 'mesh') throw new Error('Choose an opened 3D model.');
    assertEditable(p, [id]);
    assertOutsidePieces(p, [id]);
    if (made.paint && (made.paint.of.length !== trianglesIn(made) || made.paint.colours.length > 16)) throw new Error('The colors do not fit the new shape.');
    const solid = zonesIn(solidZones(p, id, () => ({ ...triangles(made), stands: transformToMatrix(n.transform) })), n);
    store.transact(label, (d) => { d.nodes[id] = withSkin(n, made, solid) as Draft<MeshNode>; });
  },

  /**
   * Cut a top-level part in two along a flat plane across a world axis, in one undo step. Each piece is
   * the part itself (the second a copy of it) kept only on its side of the plane, so the cut is exact and
   * `ungroup` puts the part back together. Of a cut into top and bottom, the top comes down to where the
   * part stood. `box` is the part's exact bounds. Returns the lower piece first.
   */
  cutStraight(store: DocumentStore, id: NodeId, axis: Axis, at: number, box: Aabb): [NodeId, NodeId] {
    const p = store.project, src = p.nodes[id];
    if (!src || src.parentId !== null) throw new Error('Choose a part that is not inside a group');
    assertEditable(p, [id]);
    if (src.kind === 'mesh') throw new Error('An opened 3D model is cut in the tile Split.');
    if (src.role !== 'solid') throw new Error('A cut-out has nothing to cut. Choose a solid part.');
    if (!(at > box.min[axis] + MIN_PIECE_MM && at < box.max[axis] - MIN_PIECE_MM)) throw new Error('The cut is at the very edge of the part. Move it further in.');
    const copyOf = new Map(subtreeIds(p, id).map((k) => [k, newId()]));
    const copies = [...copyOf].map(([from, to]) => {
      const c = structuredClone(p.nodes[from]!) as SceneNode;
      c.id = to;
      c.parentId = c.parentId === null ? null : copyOf.get(c.parentId) ?? c.parentId;
      if (c.kind === 'group') c.childIds = c.childIds.map((k) => copyOf.get(k)!);
      if ((c.kind === 'cutter' || c.kind === 'handle') && c.stampId) c.stampId = copyOf.get(c.stampId) ?? c.stampId;
      return c;
    });
    const cut = newId(), base = src.name.slice(0, 160), names = new Set(Object.values(p.nodes).map((n) => n.name));
    const pieces = ([0, 1] as const).map((k) => {
      const min = [...box.min] as Vec3, max = [...box.max] as Vec3;
      if (k === 0) max[axis] = at; else min[axis] = at;
      const origin = fixVec([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]]);
      // The keeping box goes past the part everywhere but at the cut.
      for (const a of [0, 1, 2] as const) {
        if (a !== axis || k === 0) min[a] -= 1;
        if (a !== axis || k === 1) max[a] += 1;
      }
      let name = `${base} part ${k + 1}`;
      for (let i = 2; names.has(name); i++) name = `${base} part ${k + 1} (${i})`;
      names.add(name);
      const keep = makePrimitiveNode('box', `${name}: kept side`, src.color);
      keep.params = { width: max[0] - min[0], depth: max[1] - min[1], height: max[2] - min[2] };
      const group: GroupNode = {
        id: newId(), kind: 'group', op: 'intersect', cut, childIds: [k === 0 ? id : copyOf.get(id)!, keep.id], name, parentId: null,
        transform: { position: origin, rotation: [0, 0, 0], mirror: [false, false, false] }, visible: true, locked: false, role: 'solid',
        color: k === 0 ? src.color : nextColor(p), ...(src.filamentId ? { filamentId: src.filamentId } : {}),
      };
      keep.parentId = group.id;
      keep.transform.position = fixVec(vec3.sub([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]], origin));
      if (axis === 2) group.transform.position = fixVec([origin[0], origin[1], box.min[2]]);
      return { group, keep, origin };
    });
    store.transact('Cut', (d) => {
      for (const c of copies) d.nodes[c.id] = c as Draft<SceneNode>;
      pieces.forEach(({ group, keep, origin }) => {
        d.nodes[group.id] = group as Draft<GroupNode>;
        d.nodes[keep.id] = keep;
        const part = d.nodes[group.childIds[0]!]!;
        part.parentId = group.id;
        part.transform.position = fixVec(vec3.sub(part.transform.position, origin));
      });
      d.rootIds.splice(d.rootIds.indexOf(id), 1, pieces[0]!.group.id, pieces[1]!.group.id);
    });
    return [pieces[0]!.group.id, pieces[1]!.group.id];
  },

  /** Dissolve groups; children keep their world placement. Returns the released child ids. */
  ungroup(store: DocumentStore, ids: readonly NodeId[]): NodeId[] {
    const p = store.project;
    const released: NodeId[] = [];
    const groupIds = ids.filter((id) => p.nodes[id]?.kind === 'group');
    if (groupIds.length === 0) return [];
    assertEditable(p, groupIds);
    assertOutsidePieces(p, groupIds);
    // A cut part comes back whole where the chosen piece is; its other pieces go.
    const twins = new Map<NodeId, NodeId>();
    const gone = new Set<NodeId>();
    for (const gid of groupIds) {
      if (!isPiece(p.nodes[gid]) || gone.has(gid)) continue;
      const { cut } = p.nodes[gid] as GroupNode;
      const others = Object.values(p.nodes).filter((n) => n.kind === 'group' && n.id !== gid && n.cut === cut && isPiece(n)).map((n) => wholePiece(p, n.id));
      for (const id of subtreeIds(p, gid)) for (const t of twinsOf(p, id)) twins.set(t, id);
      for (const o of others) if (o !== gid) gone.add(o);
    }
    assertEditable(p, [...gone]);
    const lockedInside = [...gone].flatMap((id) => subtreeIds(p, id)).find((id) => p.nodes[id]!.locked);
    if (lockedInside) throw new Error(`"${p.nodes[lockedInside]!.name}" is locked. Unlock it first.`);
    store.transact('Ungroup', (d) => {
      for (const id of gone) {
        removeFromParent(d, id);
        for (const k of subtreeIds(p, id)) delete d.nodes[k];
      }
      for (const gid of groupIds) {
        const g = d.nodes[gid];
        if (g?.kind !== 'group' || !isPiece(p.nodes[gid])) continue;
        delete d.nodes[g.childIds[1]!];
        g.childIds = [g.childIds[0]!];
      }
      for (const n of Object.values(d.nodes)) if ((n.kind === 'cutter' || n.kind === 'handle') && n.stampId && !d.nodes[n.stampId]) n.stampId = twins.get(n.stampId) ?? n.stampId;
      // Read the *current* draft for every group: dissolving an outer group first changes the
      // parent and transform of a nested selected group (review finding: nested ungroup threw).
      for (const gid of groupIds) {
        const g = d.nodes[gid];
        if (!g || g.kind !== 'group') continue;
        const gTransform: Transform = { position: [...g.transform.position], rotation: [...g.transform.rotation], mirror: [...g.transform.mirror] };
        const gm = transformToMatrix(gTransform);
        const childIds = [...g.childIds];
        const list = g.parentId ? (d.nodes[g.parentId] as Draft<GroupNode>).childIds : d.rootIds;
        const idx = list.indexOf(gid);
        list.splice(idx, 1, ...childIds);
        for (const c of childIds) {
          const cn = d.nodes[c]!;
          const ct: Transform = { position: [...cn.transform.position], rotation: [...cn.transform.rotation], mirror: [...cn.transform.mirror] };
          const composed = matrixToTransform(mat4.multiply(gm, transformToMatrix(ct)));
          // Preserve the child's own mirror flags when the group is not mirrored.
          if (!gTransform.mirror.some(Boolean)) {
            const rq = mat4.multiply(gm, mat4.compose([0, 0, 0], quatFromEulerDeg(ct.rotation)));
            composed.rotation = eulerDegFromMat4(rq);
            composed.mirror = [...ct.mirror];
          }
          cn.transform = composed;
          cn.parentId = g.parentId;
          // Holes inside a dissolved group keep their role; the group role is not inherited.
          released.push(c);
        }
        delete d.nodes[gid];
      }
    });
    return released.filter((id) => store.project.nodes[id]);
  },

  /** Mirror nodes across a world axis plane through the centre of their combined bounds. */
  mirror(store: DocumentStore, ids: readonly NodeId[], axis: Axis, bounds: BoundsProvider): void {
    const p = store.project;
    // A selected group already carries its children: reflect each subtree once.
    const valid = outermost(p, ids);
    assertEditable(p, valid);
    if (valid.some((id) => !isLeftHand(p.nodes[id]!.transform) && subtreeIds(p, id).some((k) => hasLock(p, p.nodes[k]!)))) throw new Error(NO_MIRROR);
    const boxes = valid.map((id) => bounds(id)).filter((b): b is Aabb => !!b);
    if (boxes.length === 0) return;
    const centre = aabb.center(aabb.unionAll(boxes))[axis];
    const s: Vec3 = [axis === 0 ? -1 : 1, axis === 1 ? -1 : 1, axis === 2 ? -1 : 1];
    store.transact('Mirror', (d) => {
      for (const id of valid) {
        const src = p.nodes[id]!;
        const pm = parentWorldMatrix(p, id);
        const world = mat4.multiply(pm, transformToMatrix(src.transform));
        // Reflection about plane x_axis = centre: S·(x - c) + c
        const refl = mat4.compose([axis === 0 ? 2 * centre : 0, axis === 1 ? 2 * centre : 0, axis === 2 ? 2 * centre : 0], [0, 0, 0, 1], s);
        const newWorld = mat4.multiply(refl, world);
        const local = mat4.multiply(mat4.invertRigid(pm), newWorld);
        const n = d.nodes[id]!;
        n.transform = matrixToTransform(local);
      }
    });
  },

  /** Align nodes along an axis to the selection bounds or to a key (reference) node. */
  align(store: DocumentStore, ids: readonly NodeId[], axis: Axis, mode: AlignMode, bounds: BoundsProvider, keyId?: NodeId): void {
    const p = store.project;
    const roots = outermost(p, ids);
    if (keyId) {
      // The reference must stay put: it may not sit inside a group that is being moved.
      const carrier = roots.find((r) => r !== keyId && subtreeIds(p, r).includes(keyId));
      if (carrier) throw new Error(`The reference object "${p.nodes[keyId]?.name}" is inside the selected group "${p.nodes[carrier]?.name}", so aligning would move it too. Select the reference outside that group.`);
    }
    assertEditable(p, roots.filter((id) => id !== keyId));
    const items = roots.map((id) => ({ id, b: bounds(id) })).filter((x): x is { id: NodeId; b: Aabb } => !!x.b && !!p.nodes[x.id]);
    if (items.length === 0) return;
    const keyBox = keyId ? bounds(keyId) : undefined;
    const moves = alignOffsets(items.map((i) => i.b), axis, mode, keyBox ? [keyBox] : undefined);
    store.transact(`Align ${'XYZ'[axis]} ${mode}`, (d) => {
      items.forEach(({ id }, i) => {
        if (id === keyId) return;
        const delta: [number, number, number] = [0, 0, 0];
        delta[axis] = moves[i]!;
        translateWorld(d, p, id, delta);
      });
    });
  },

  /** Distribute 3+ nodes so the gaps between their bounds are equal along an axis. */
  distribute(store: DocumentStore, ids: readonly NodeId[], axis: Axis, bounds: BoundsProvider): void {
    const p = store.project;
    const items = outermost(p, ids)
      .map((id) => ({ id, b: bounds(id) }))
      .filter((x): x is { id: NodeId; b: Aabb } => !!x.b && !!p.nodes[x.id]);
    if (items.length < 3) throw new Error('Select at least three objects to distribute');
    assertEditable(p, items.map((i) => i.id));
    const moves = distributeOffsets(items.map((i) => i.b), axis);
    store.transact(`Distribute ${'XYZ'[axis]}`, (d) => {
      items.forEach(({ id }, i) => {
        const delta: [number, number, number] = [0, 0, 0];
        delta[axis] = moves[i]!;
        translateWorld(d, p, id, delta);
      });
    });
  },

  /** Move nodes so their lowest point rests on Z = 0. */
  dropToPlate(store: DocumentStore, ids: readonly NodeId[], bounds: BoundsProvider): void {
    const p = store.project;
    const roots = outermost(p, ids);
    assertEditable(p, roots);
    const items = roots.map((id) => ({ id, b: bounds(id) })).filter((x): x is { id: NodeId; b: Aabb } => !!x.b);
    store.transact('Drop to build plate', (d) => {
      for (const { id, b } of items) translateWorld(d, p, id, [0, 0, -b.min[2]]);
    });
  },

  /** Move a node to a new parent/position in the tree, keeping its world placement. */
  reparent(store: DocumentStore, id: NodeId, newParentId: NodeId | null, index?: number): void {
    const p = store.project;
    const n = p.nodes[id];
    if (!n) return;
    if (newParentId) {
      const np = p.nodes[newParentId];
      if (!np || np.kind !== 'group') throw new Error('Target is not a group');
      if (subtreeIds(p, id).includes(newParentId)) throw new Error('Cannot move a group into itself');
      if (isPiece(np) || piecesAround(p, newParentId).length) throw new Error('Nothing can be put into a piece of a cut part.');
    }
    assertOutsidePieces(p, [id]);
    // Moving out of or into a locked group changes that group's geometry.
    assertEditable(p, newParentId ? [id, newParentId] : [id]);
    const world = worldMatrix(p, id);
    const newParentWorld = newParentId ? worldMatrix(p, newParentId) : mat4.identity();
    const local = matrixToTransform(mat4.multiply(mat4.invertRigid(newParentWorld), world));
    store.transact('Move in tree', (d) => {
      removeFromParent(d, id);
      const list = newParentId ? (d.nodes[newParentId] as Draft<GroupNode>).childIds : d.rootIds;
      list.splice(index === undefined ? list.length : Math.max(0, Math.min(index, list.length)), 0, id);
      const dn = d.nodes[id]!;
      dn.parentId = newParentId;
      dn.transform = local;
    });
  },

  /**
   * View preferences (snap increment, snap on/off) saved with the project but not part of the
   * undo history, like other CAD tools. Use setWorkplane for the workplane, which is undoable.
   */
  setSettings(store: DocumentStore, patch: Partial<Omit<ProjectSettings, 'workplane'>>): void {
    store.transact('Settings', (d) => {
      Object.assign(d.settings, patch);
    }, { untracked: true });
  },

  /** Set or clear the active workplane (one undo step). */
  setWorkplane(store: DocumentStore, wp: Workplane | null): void {
    store.transact(wp ? 'Set workplane' : 'Reset workplane', (d) => {
      d.settings.workplane = wp ? { origin: fixVec(wp.origin), normal: [...wp.normal], xDir: [...wp.xDir] } : null;
    });
  },

  setProjectName(store: DocumentStore, name: string): void {
    const t = name.trim().slice(0, 120);
    if (!t) return;
    store.transact('Rename project', (d) => {
      d.name = t;
    });
  },
};

/** Selection helpers used by UI and tests. */
export function topLevelSelection(project: Project, ids: readonly NodeId[]): NodeId[] {
  return [...new Set(ids.map((id) => rootOf(project, id)))];
}

export { childrenOf };

function copyRegions(rs: readonly ProfileRegion[]): ProfileRegion[] {
  return rs.map((g) => ({ outer: g.outer.map((q) => [q[0], q[1]]), holes: g.holes.map((h) => h.map((q) => [q[0], q[1]])) }));
}
