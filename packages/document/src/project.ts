import { newId } from '@charm-studio/core';
import { isGluedMount, modelingDefaults, printingDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type PrintingSettings } from './printing';
import { primitiveDefs } from './primitives';
import { identityTransform } from './transform';
import { fixedPrintPart } from './types';
import type { NodeId, PrimitiveKind, PrimitiveNode, Project, SceneNode } from './types';

/**
 * 2: adds the 'profile' node kind (imported outlines). 3: adds 'stamp', 'cutter' and 'handle'.
 * 4: text nodes and stamp backing shapes. 5: printer, filaments and plates (`printing`).
 * The other steps are named at the migrations in `serialize.ts`.
 */
export const CURRENT_SCHEMA_VERSION = 35;

export const PALETTE = ['#4f8cff', '#f2994a', '#27ae60', '#eb5757', '#9b51e0', '#2d9cdb', '#f2c94c', '#6fcf97'];
export const HOLE_COLOR = '#8a94a6';

export const UNTITLED = 'Untitled project';

/** What a saved file is called: the project's name, or, when nobody named it, the cookie that is in it. */
export function fileNameFor(p: Project): string {
  if (p.name !== UNTITLED) return p.name;
  const stamps = Object.values(p.nodes).filter((n) => n.kind === 'stamp').map((n) => n.name.replace(/ stamp(?= \d+$|$)/, ''));
  const first = stamps[0]?.trim();
  if (!first) return p.name;
  return `${first[0]!.toUpperCase()}${first.slice(1)}${stamps.length > 1 ? ` and ${stamps.length - 1} more` : ''}`;
}

export function createProject(name = UNTITLED): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    id: newId('p'),
    name,
    units: 'mm',
    nodes: {},
    rootIds: [],
    settings: {
      snapMm: modelingDefaults.defaultSnapMm,
      rotationSnapDeg: modelingDefaults.defaultRotationSnapDeg,
      snapEnabled: true,
      workplane: null,
    },
    printing: newProjectPrinting(),
    createdAt: now,
    modifiedAt: now,
  };
}

/** New projects start on the default printer (printingDefaults) with one plate and no filament list. */
function newProjectPrinting(): PrintingSettings {
  const d = printingDefaults.printer;
  return {
    ...defaultPrintingSettings(),
    printer: { modelId: d.modelId, modelName: d.modelName, bedType: d.bedType, nozzles: [{ diameterMm: d.nozzleMm, material: d.nozzleMaterial, flow: d.flow }] },
  };
}

export function makePrimitiveNode(kind: PrimitiveKind, name: string, color: string): PrimitiveNode {
  return {
    id: newId(),
    kind: 'primitive',
    primitive: kind,
    params: { ...primitiveDefs[kind].defaults },
    name,
    parentId: null,
    transform: identityTransform(),
    visible: true,
    locked: false,
    role: 'solid',
    color,
  };
}

/** One piece of a part that was cut in two (`commands.cutStraight`). */
export const isPiece = (n: SceneNode | undefined): boolean => n?.kind === 'group' && n.cut !== undefined && n.op === 'intersect' && n.childIds.length === 2;

/** The cut pieces a node is inside of, the innermost first. */
export function piecesAround(project: Pick<Project, 'nodes'>, id: NodeId): NodeId[] {
  const out: NodeId[] = [];
  for (let cur = project.nodes[id]?.parentId; cur; cur = project.nodes[cur]?.parentId ?? null) if (isPiece(project.nodes[cur])) out.push(cur);
  return out;
}

/**
 * The outermost cut piece a cookie set is inside of: of its stamp, or of a cutter or handle that follows
 * it. The pieces only fit each other as long as nothing about the set changes.
 */
export function cutPieceOfSet(project: Pick<Project, 'nodes'>, stampId: NodeId): NodeId | null {
  const parts = Object.values(project.nodes).filter((n) => (n.kind === 'cutter' || n.kind === 'handle') && n.stampId === stampId);
  for (const id of [stampId, ...parts.map((n) => n.id)]) {
    const piece = piecesAround(project, id).at(-1);
    if (piece) return piece;
  }
  return null;
}

/** Children list of a node (empty for primitives). */
export function childrenOf(n: SceneNode): readonly NodeId[] {
  return n.kind === 'group' ? n.childIds : [];
}

/** All node ids in the subtree rooted at id, parents before children. */
export function subtreeIds(project: Project, id: NodeId): NodeId[] {
  const out: NodeId[] = [];
  const walk = (cur: NodeId) => {
    const n = project.nodes[cur];
    if (!n) return;
    out.push(cur);
    for (const c of childrenOf(n)) walk(c);
  };
  walk(id);
  return out;
}

/** Grouping a standard part must not make its print settings editable. */
export function hasFixedPrintPart(project: Project, id: NodeId): boolean {
  return subtreeIds(project, id).some(key => {
    const n = project.nodes[key]!;
    return fixedPrintPart(n.kind) || (n.kind === 'primitive' && n.fitStep !== undefined);
  });
}

export function siblingsOf(project: Project, id: NodeId): readonly NodeId[] {
  const n = project.nodes[id];
  if (!n) return [];
  if (!n.parentId) return project.rootIds;
  const p = project.nodes[n.parentId];
  return p && p.kind === 'group' ? p.childIds : [];
}

/** Top-level ancestor of a node. */
export function rootOf(project: Project, id: NodeId): NodeId {
  let cur = id;
  for (;;) {
    const p = project.nodes[cur]?.parentId;
    if (!p) return cur;
    cur = p;
  }
}

/** A node shows when it and all groups it is in do. */
export function isEffectivelyVisible(project: Project, id: NodeId): boolean {
  for (let cur: NodeId | null = id; cur;) {
    const n: SceneNode | undefined = project.nodes[cur];
    if (!n) break;
    if (!n.visible) return false;
    cur = n.parentId;
  }
  return true;
}

/** A node is effectively locked if it or any ancestor is. */
export function isEffectivelyLocked(project: Project, id: NodeId): boolean {
  let cur: NodeId | null = id;
  while (cur) {
    const n: SceneNode | undefined = project.nodes[cur];
    if (!n) return false;
    if (n.locked) return true;
    cur = n.parentId;
  }
  return false;
}

export function uniqueName(project: Project, base: string): string {
  const names = new Set(Object.values(project.nodes).map((n) => n.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base} ${i}`;
    if (!names.has(candidate)) return candidate;
  }
}

export function nextColor(project: Project): string {
  return PALETTE[Object.keys(project.nodes).length % PALETTE.length]!;
}

/**
 * The parts of a cookie set: the cutters that follow the stamp, and its handles. A handle made
 * since 2026-12-15 names its stamp. An older one carries no reference: beside the only stamp at
 * its level it belongs to that set; beside several stamps nobody can say whose it is. A glued handle
 * always names its stamp when it has one: without a name it is from a plate of handles and is nobody's.
 */
export function setPartsOf(project: Pick<Project, 'nodes'>, stampId: NodeId): { cutterIds: NodeId[]; handleIds: NodeId[] } {
  const stamp = project.nodes[stampId];
  if (!stamp || stamp.kind !== 'stamp') return { cutterIds: [], handleIds: [] };
  const nodes = Object.values(project.nodes);
  const cutterIds = nodes.filter((n) => n.kind === 'cutter' && n.stampId === stampId).map((n) => n.id);
  const linked = nodes.filter((n) => n.kind === 'handle' && n.stampId === stampId).map((n) => n.id);
  if (linked.length) return { cutterIds, handleIds: linked };
  const alone = nodes.filter((n) => n.kind === 'stamp' && n.parentId === stamp.parentId).length === 1;
  const handleIds = alone ? nodes.filter((n) => n.kind === 'handle' && !n.stampId && !isGluedMount(n.settings.standard) && n.parentId === stamp.parentId).map((n) => n.id) : [];
  return { cutterIds, handleIds };
}

/**
 * The set whose cutter also fits this stamp: it has no cutter of its own, and a stamp that does has
 * the same fixed shape and size. Shapes that follow the design are never shared. Null otherwise.
 */
export function sharedCutterOf(project: Pick<Project, 'nodes'>, stampId: NodeId): NodeId | null {
  const stamp = project.nodes[stampId];
  if (!stamp || stamp.kind !== 'stamp' || setPartsOf(project, stampId).cutterIds.length) return null;
  const b = stamp.settings.backing;
  if (b.sizing !== 'manual' || b.shape === 'auto') return null;
  const same = JSON.stringify(b);
  for (const n of Object.values(project.nodes)) {
    if (n.kind !== 'cutter' || !n.stampId) continue;
    const o = project.nodes[n.stampId];
    if (o?.kind === 'stamp' && JSON.stringify(o.settings.backing) === same) return n.id;
  }
  return null;
}

/**
 * The handle a stamp borrows: it has the place for one but none of its own, and another set's handle
 * is made to the same standard (several names that share one handle). Null when it has its own, when
 * it takes none, when no handle in the project fits it, or when its handle is glued in.
 */
export function sharedHandleOf(project: Project, stampId: NodeId): NodeId | null {
  const stamp = project.nodes[stampId];
  if (!stamp || stamp.kind !== 'stamp' || !stamp.settings.recess.enabled || isGluedMount(stamp.settings.standard) || setPartsOf(project, stampId).handleIds.length) return null;
  return Object.values(project.nodes).find((n) => n.kind === 'handle' && !!n.stampId && n.settings.standard === stamp.settings.standard)?.id ?? null;
}

/** A fit card belongs to the receiver design, independent of selection or tab name. */
export function hasFitRings(project: Project): boolean {
  return project.rootIds.some(id => {
    const n = project.nodes[id];
    return n?.kind === 'primitive' && n.fitStep !== undefined;
  });
}
