import { newId } from '@charm-studio/core';
import { manufacturingProfile, modelingDefaults, printingDefaults } from '@charm-studio/defaults';
import { defaultPrintingSettings, type PrintingSettings } from './printing';
import { primitiveDefs } from './primitives';
import { identityTransform } from './transform';
import type { NodeId, PrimitiveKind, PrimitiveNode, Project, SceneNode } from './types';

/**
 * 2: adds the 'profile' node kind (imported outlines). 3: adds 'stamp', 'cutter' and 'handle'.
 * 4: text nodes and stamp backing shapes. 5: printer, filaments and plates (`printing`).
 */
export const CURRENT_SCHEMA_VERSION = 16;

export const PALETTE = ['#4f8cff', '#f2994a', '#27ae60', '#eb5757', '#9b51e0', '#2d9cdb', '#f2c94c', '#6fcf97'];
export const HOLE_COLOR = '#8a94a6';

export function installedManufacturing() {
  const { revision, sourceCommit, profileVersion } = manufacturingProfile;
  return { revision, sourceCommit, profileVersion };
}

export function createProject(name = 'Untitled project'): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    manufacturing: installedManufacturing(),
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

/** A node is effectively locked/hidden if it or any ancestor is. */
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
