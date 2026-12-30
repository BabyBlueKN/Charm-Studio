import { newId } from '@charm-studio/core';
import { featureDefaults } from '@charm-studio/defaults';
import { emptySketch, type SketchData } from '@charm-studio/sketch';
import { hasFixedPrintPart, isEffectivelyLocked, nextColor, rootOf, uniqueName } from './project';
import { mechName, validateMechanical, type MechanicalPart } from './mechParts';
import { chosen, firstChoice } from './mechanical';
import { OVERHANG_COOKIE, validateFeature, validateLoftSections, validateSketchData, validateSketchOperation, type Feature, type LoftSection, type SketchOperation } from './features';
import type { DocumentStore } from './store';
import type { LoftNode, MechanicalNode, NodeId, SceneNode, SketchNode, SweepNode, Transform } from './types';

type NewFeature = Feature extends infer F ? (F extends Feature ? Omit<F, 'id' | 'suppressed'> & { suppressed?: boolean } : never) : never;

function base(store: DocumentStore, name: string, transform: Transform) {
  const p = store.project;
  return { id: newId(), name: uniqueName(p, name), parentId: null, transform, visible: true, locked: false, role: 'solid' as const, color: nextColor(p) };
}

function check(err: string | null): void {
  if (err) throw new Error(err);
}

/** The overhang chamfer is for parts made in Charm, never for a part of a cookie set. */
function checkOverhang(store: DocumentStore, id: NodeId, f: Feature): void {
  if (f.kind === 'chamfer' && f.edges === 'overhang' && hasFixedPrintPart(store.project, rootOf(store.project, id))) throw new Error(OVERHANG_COOKIE);
}

function node(store: DocumentStore, id: NodeId): SceneNode {
  const n = store.project.nodes[id];
  if (!n) throw new Error('The object no longer exists.');
  return n;
}

/** Feature defaults for a new feature of a kind. */
export function defaultFeature(kind: Feature['kind']): NewFeature {
  switch (kind) {
    case 'fillet':
      return { kind, radiusMm: featureDefaults.filletRadiusMm, edges: 'all' };
    case 'chamfer':
      return { kind, distanceMm: featureDefaults.chamferDistanceMm, edges: 'all' };
    case 'shell':
      return { kind, thicknessMm: featureDefaults.shellThicknessMm, open: 'top' };
    case 'linearPattern':
      return { kind, ...featureDefaults.linearPattern, axis: 'x' };
    case 'circularPattern':
      return { kind, ...featureDefaults.circularPattern, centreX: 0, centreY: 0 };
    case 'hardware':
      return { kind, ...chosen(firstChoice('insert'), {}), own: false, point: [0, 0, 0], normal: [0, 0, 1], turnDeg: 0 };
  }
}

export const featureCommands = {
  /** Add a sketch-based solid. The sketch must be valid; its profile is checked by the kernel. */
  addSketchNode(store: DocumentStore, opts: { name?: string; sketch?: SketchData; operation?: SketchOperation; transform: Transform }): NodeId {
    const sketch = opts.sketch ?? emptySketch();
    const operation = opts.operation ?? { kind: 'extrude', depthMm: featureDefaults.extrudeDepthMm, draftDeg: 0, symmetric: false };
    check(validateSketchData(sketch) ?? validateSketchOperation(operation));
    const n: SketchNode = { ...base(store, opts.name ?? 'Sketch', opts.transform), kind: 'sketch', sketch: structuredClone(sketch), operation: { ...operation } };
    store.transact(`Add ${n.name}`, (d) => {
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    });
    return n.id;
  },

  updateSketchNode(store: DocumentStore, id: NodeId, patch: { sketch?: SketchData; operation?: SketchOperation }, label = 'Edit sketch'): void {
    const n = node(store, id);
    if (n.kind !== 'sketch') throw new Error('Not a sketch.');
    if (patch.sketch) check(validateSketchData(patch.sketch));
    if (patch.operation) check(validateSketchOperation(patch.operation));
    store.transact(label, (d) => {
      const m = d.nodes[id] as SketchNode;
      if (patch.sketch) m.sketch = structuredClone(patch.sketch);
      if (patch.operation) m.operation = { ...patch.operation };
    });
  },

  addLoft(store: DocumentStore, opts: { name?: string; sections: LoftSection[]; ruled?: boolean; transform: Transform }): NodeId {
    const ruled = opts.ruled ?? false;
    check(validateLoftSections(opts.sections, ruled));
    const n: LoftNode = { ...base(store, opts.name ?? 'Loft', opts.transform), kind: 'loft', sections: structuredClone(opts.sections), ruled };
    store.transact(`Add ${n.name}`, (d) => {
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    });
    return n.id;
  },

  updateLoft(store: DocumentStore, id: NodeId, patch: { sections?: LoftSection[]; ruled?: boolean }, label = 'Edit loft'): void {
    const n = node(store, id);
    if (n.kind !== 'loft') throw new Error('Not a loft.');
    check(validateLoftSections(patch.sections ?? n.sections, patch.ruled ?? n.ruled));
    store.transact(label, (d) => {
      const m = d.nodes[id] as LoftNode;
      if (patch.sections) m.sections = structuredClone(patch.sections);
      if (patch.ruled !== undefined) m.ruled = patch.ruled;
    });
  },

  addSweep(store: DocumentStore, opts: { name?: string; profile: SketchData; path: SketchData; transform: Transform }): NodeId {
    check(validateSketchData(opts.profile) ?? validateSketchData(opts.path));
    const n: SweepNode = { ...base(store, opts.name ?? 'Sweep', opts.transform), kind: 'sweep', profile: structuredClone(opts.profile), path: structuredClone(opts.path) };
    store.transact(`Add ${n.name}`, (d) => {
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    });
    return n.id;
  },

  /** A bolt, a nut and the like, on the plate. It is named by what it is. */
  addMechanical(store: DocumentStore, opts: { part: MechanicalPart; transform: Transform }): NodeId {
    check(validateMechanical(opts.part));
    const n: MechanicalNode = { ...base(store, mechName(opts.part), opts.transform), kind: 'mechanical', part: structuredClone(opts.part) };
    store.transact(`Add ${n.name}`, (d) => {
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    });
    return n.id;
  },

  /** Other numbers for it. `key`: changes with the same one, close together, are one step back. A name of one's own stays. */
  updateMechanical(store: DocumentStore, id: NodeId, part: MechanicalPart, key?: string): void {
    const n = node(store, id);
    if (n.kind !== 'mechanical') throw new Error('Not a mechanical part.');
    if (isEffectivelyLocked(store.project, id)) throw new Error(`"${n.name}" is locked. Unlock it to change it.`);
    check(validateMechanical(part));
    const was = mechName(n.part), auto = n.name === was || (n.name.startsWith(`${was} `) && /^\d+$/.test(n.name.slice(was.length + 1))), next = mechName(part);
    store.transact(`Change ${n.name}`, (d) => {
      const m = d.nodes[id] as MechanicalNode;
      m.part = structuredClone(part);
      if (auto && next !== was) m.name = uniqueName(store.project, next);
    }, key ? { coalesceKey: `mechanical:${id}:${key}` } : {});
  },

  updateSweep(store: DocumentStore, id: NodeId, patch: { profile?: SketchData; path?: SketchData }, label = 'Edit sweep'): void {
    const n = node(store, id);
    if (n.kind !== 'sweep') throw new Error('Not a sweep.');
    if (patch.profile) check(validateSketchData(patch.profile));
    if (patch.path) check(validateSketchData(patch.path));
    store.transact(label, (d) => {
      const m = d.nodes[id] as SweepNode;
      if (patch.profile) m.profile = structuredClone(patch.profile);
      if (patch.path) m.path = structuredClone(patch.path);
    });
  },

  /** Append a feature to an object's history; returns the feature id. */
  addFeature(store: DocumentStore, id: NodeId, f: NewFeature): string {
    const n = node(store, id);
    const feature = { ...f, id: newId(), suppressed: f.suppressed ?? false } as Feature;
    check(validateFeature(feature));
    checkOverhang(store, id, feature);
    if ((n.features?.length ?? 0) >= 100) throw new Error('At most 100 features per object.');
    store.transact(`Add ${feature.kind === 'linearPattern' || feature.kind === 'circularPattern' ? 'pattern' : feature.kind === 'hardware' ? 'hole' : feature.kind}`, (d) => {
      const m = d.nodes[id]!;
      m.features = [...(m.features ?? []), feature];
    });
    return feature.id;
  },

  /** Change a feature's parameters (kind and id stay). */
  updateFeature(store: DocumentStore, id: NodeId, featureId: string, patch: Partial<Feature>, coalesceKey?: string): void {
    const n = node(store, id);
    const old = n.features?.find((f) => f.id === featureId);
    if (!old) throw new Error('The feature no longer exists.');
    const next = { ...old, ...patch, id: old.id, kind: old.kind } as Feature;
    check(validateFeature(next));
    checkOverhang(store, id, next);
    store.transact(
      'Edit feature',
      (d) => {
        const m = d.nodes[id]!;
        m.features = m.features!.map((f) => (f.id === featureId ? next : f));
      },
      coalesceKey ? { coalesceKey } : {},
    );
  },

  removeFeature(store: DocumentStore, id: NodeId, featureId: string): void {
    const n = node(store, id);
    if (!n.features?.some((f) => f.id === featureId)) return;
    store.transact('Delete feature', (d) => {
      const m = d.nodes[id]!;
      m.features = m.features!.filter((f) => f.id !== featureId);
      if (m.features.length === 0) delete m.features;
    });
  },

  /** Move a feature earlier (-1) or later (+1) in the history. */
  moveFeature(store: DocumentStore, id: NodeId, featureId: string, delta: -1 | 1): void {
    const n = node(store, id);
    const list = n.features ?? [];
    const i = list.findIndex((f) => f.id === featureId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    store.transact('Reorder features', (d) => {
      const m = d.nodes[id]!;
      const l = m.features!.slice();
      [l[i], l[j]] = [l[j]!, l[i]!];
      m.features = l;
    });
  },
};
