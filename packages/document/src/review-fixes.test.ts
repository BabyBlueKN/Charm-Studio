/**
 * Regression tests for the Phase 1 independent review (Codex, 2026-12-09). Each block names the
 * finding it pins down. Non-default parameters are used deliberately.
 */
import { describe, expect, it } from 'vitest';
import { aabb, mat4, type Aabb, type Vec3 } from '@charm-studio/core';
import {
  commands,
  createProject,
  DocumentStore,
  matrixToTransform,
  parseProject,
  primitiveLocalBounds,
  restOnFace,
  transformToMatrix,
  worldMatrix,
  type BoundsProvider,
  type NodeId,
  type Project,
} from './index';

function analyticBounds(p: Project): BoundsProvider {
  return (id: NodeId) => {
    const n = p.nodes[id];
    if (!n || n.kind !== 'primitive') return undefined;
    return aabb.transform(primitiveLocalBounds(n.primitive, n.params), worldMatrix(p, id));
  };
}
const params = (s: DocumentStore, id: NodeId) => (s.project.nodes[id] as { params: Record<string, number> }).params;
const expectMatClose = (a: readonly number[], b: readonly number[], eps = 1e-9) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, -Math.log10(eps)));

describe('rotation decomposition near ±90° (major: wrong branch taken early)', () => {
  it('round-trips [0, 89.98, 90] and keeps the end of a 500 mm part within 1e-6 mm', () => {
    for (const rot of [[0, 89.98, 90], [10, -89.999, 30], [45, 89.9999, -60], [0, 90, 0]] as Vec3[]) {
      for (const mirror of [[false, false, false], [true, false, false]] as [boolean, boolean, boolean][]) {
        const m = transformToMatrix({ position: [1, 2, 3], rotation: rot, mirror });
        const back = transformToMatrix(matrixToTransform(m));
        const end: Vec3 = [500, 0, 0];
        const a = mat4.transformPoint(m, end);
        const b = mat4.transformPoint(back, end);
        for (let i = 0; i < 3; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(1e-6);
      }
    }
  });
});

describe('resize keeps untouched dimensions and never adjusts other parameters silently (major)', () => {
  it('an X-only factor leaves a non-integer depth exactly as it was', () => {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 20.4, height: 7.3 } });
    commands.resize(s, b, [0.5, 1, 1]);
    expect(params(s, b)).toMatchObject({ width: 15, depth: 20.4, height: 7.3 });
  });
  it('shrinking only X on a circular tube shrinks it (the untouched Y factor does not win)', () => {
    const s = new DocumentStore(createProject());
    const t = commands.addPrimitive(s, 'tube', { params: { diameter: 30, wall: 2.4, height: 12 } });
    commands.resize(s, t, [0.5, 1, 1]);
    expect(params(s, t)).toMatchObject({ diameter: 15, wall: 2.4, height: 12 });
  });
  it('a rounded box resize the corner radius no longer fits is rejected, not clamped', () => {
    const s = new DocumentStore(createProject());
    const r = commands.addPrimitive(s, 'roundedBox', { params: { width: 30, depth: 30, height: 10, radius: 6 } });
    const before = JSON.stringify(s.project);
    expect(() => commands.resize(s, r, [0.3, 1, 1])).toThrow(/radius/i);
    expect(JSON.stringify(s.project)).toBe(before);
  });
  it('a torus resize that would make an invalid ring is rejected, not clamped', () => {
    const s = new DocumentStore(createProject());
    const t = commands.addPrimitive(s, 'torus', { params: { majorRadius: 12, minorRadius: 4 } });
    const before = JSON.stringify(s.project);
    expect(() => commands.resize(s, t, [0.3, 0.3, 1])).toThrow(/Tube radius/);
    expect(JSON.stringify(s.project)).toBe(before);
  });
});

describe('hierarchy commands on overlapping selections (major)', () => {
  function nested() {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { offset: [10, 0, 0] });
    const b = commands.addPrimitive(s, 'cylinder', { offset: [-20, 5, 0] });
    commands.setTransform(s, b, { rotation: [0, 0, 30] });
    const c = commands.addPrimitive(s, 'wedge', { offset: [0, 30, 0] });
    const inner = commands.group(s, [a, b], analyticBounds(s.project));
    commands.setTransform(s, inner, { rotation: [0, 0, 45], position: [3, 4, 0] });
    const outer = commands.group(s, [inner, c], analyticBounds(s.project));
    commands.setTransform(s, outer, { rotation: [0, 0, 90], position: [-7, 2, 1] });
    return { s, a, b, c, inner, outer };
  }
  for (const order of ['outer-first', 'inner-first'] as const) {
    it(`ungrouping outer and inner together works (${order}) and keeps world placement`, () => {
      const { s, a, b, c, inner, outer } = nested();
      const before = [a, b, c].map((id) => worldMatrix(s.project, id));
      const ids = order === 'outer-first' ? [outer, inner] : [inner, outer];
      const released = commands.ungroup(s, ids);
      expect(s.project.nodes[outer]).toBeUndefined();
      expect(s.project.nodes[inner]).toBeUndefined();
      expect(new Set(released)).toEqual(new Set([a, b, c]));
      [a, b, c].forEach((id, i) => expectMatClose(worldMatrix(s.project, id), before[i]!));
    });
  }
  it('mirroring a group together with its child reflects the child once', () => {
    // Reference: mirroring the group alone. Selecting the child as well must give the same result.
    const { s, a, outer } = nested();
    const s2 = new DocumentStore(structuredClone(s.project) as Project);
    commands.mirror(s, [outer, a], 0, analyticBounds(s.project));
    commands.mirror(s2, [outer], 0, analyticBounds(s2.project));
    expectMatClose(worldMatrix(s.project, a), worldMatrix(s2.project, a));
  });
  it('align and drop move a group and its selected child once', () => {
    const { s, a, outer } = nested();
    const s2 = new DocumentStore(structuredClone(s.project) as Project);
    commands.dropToPlate(s, [outer, a], analyticBounds(s.project));
    commands.dropToPlate(s2, [outer], analyticBounds(s2.project));
    expectMatClose(worldMatrix(s.project, a), worldMatrix(s2.project, a));
  });
});

describe('duplicate inside a rotated or mirrored group (major: offset applied in group frame)', () => {
  for (const variant of ['rotated', 'mirrored'] as const) {
    it(`offsets the copy by +5, +5 in world space (${variant} parent)`, () => {
      const s = new DocumentStore(createProject());
      const a = commands.addPrimitive(s, 'box', { offset: [10, 0, 0] });
      const b = commands.addPrimitive(s, 'box', { offset: [-10, 0, 0] });
      const g = commands.group(s, [a, b], analyticBounds(s.project));
      commands.setTransform(s, g, variant === 'rotated' ? { rotation: [0, 0, 90] } : { mirror: [true, false, false] });
      const [copy] = commands.duplicate(s, [a]);
      const pa = mat4.transformPoint(worldMatrix(s.project, a), [0, 0, 0]);
      const pc = mat4.transformPoint(worldMatrix(s.project, copy!), [0, 0, 0]);
      expect(pc[0] - pa[0]).toBeCloseTo(5, 9);
      expect(pc[1] - pa[1]).toBeCloseTo(5, 9);
      expect(pc[2] - pa[2]).toBeCloseTo(0, 9);
    });
  }
});

describe('locks are enforced by the commands, including inherited locks (major)', () => {
  it('a child of a locked group cannot be edited through any command', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const b = commands.addPrimitive(s, 'cylinder', { offset: [30, 0, 0] });
    const free = commands.addPrimitive(s, 'sphere', { offset: [80, 0, 0] });
    const g = commands.group(s, [a, b], analyticBounds(s.project));
    commands.setLocked(s, [g], true);
    const before = JSON.stringify(s.project.nodes);
    const bp = analyticBounds(s.project);
    expect(() => commands.setParams(s, a, { width: 33 })).toThrow(/locked/);
    expect(() => commands.resize(s, a, [2, 1, 1])).toThrow(/locked/);
    expect(() => commands.setTransform(s, a, { position: [1, 1, 1] })).toThrow(/locked/);
    expect(() => commands.setColor(s, [free, a], '#123456')).toThrow(/locked/);
    expect(() => commands.setRole(s, [a], 'hole')).toThrow(/locked/);
    expect(() => commands.reparent(s, a, null)).toThrow(/locked/);
    expect(() => commands.reparent(s, free, g)).toThrow(/locked/);
    expect(() => commands.delete(s, [a])).toThrow(/locked/);
    expect(() => commands.ungroup(s, [g])).toThrow(/locked/);
    expect(() => commands.mirror(s, [a], 0, bp)).toThrow(/locked/);
    expect(() => commands.dropToPlate(s, [g], bp)).toThrow(/locked/);
    expect(JSON.stringify(s.project.nodes)).toBe(before);
    // Rename, show/hide and unlock stay available.
    commands.rename(s, a, 'Renamed');
    commands.setLocked(s, [g], false);
    commands.setParams(s, a, { width: 33 });
    expect(params(s, a).width).toBe(33);
  });
});

describe('workplane and drop placement are single undoable steps (major)', () => {
  it('setting the workplane is undoable', () => {
    const s = new DocumentStore(createProject());
    commands.setWorkplane(s, { origin: [0, 0, 10], normal: [0, 0, 1], xDir: [1, 0, 0] });
    expect(s.project.settings.workplane).not.toBeNull();
    s.undo();
    expect(s.project.settings.workplane).toBeNull();
    s.redo();
    expect(s.project.settings.workplane?.origin).toEqual([0, 0, 10]);
  });
  it('a primitive created directly on a face is one undo step', () => {
    const s = new DocumentStore(createProject());
    const t = restOnFace([10, 0, 5], [1, 0, 0], primitiveLocalBounds('cone', { bottomDiameter: 12, topDiameter: 4, height: 9 }), [false, false, false]);
    const id = commands.addPrimitive(s, 'cone', { params: { bottomDiameter: 12, topDiameter: 4, height: 9 }, transform: t });
    expect(s.project.nodes[id]).toBeDefined();
    s.undo();
    expect(s.project.nodes[id]).toBeUndefined();
    expect(s.canUndo()).toBe(false);
  });
});

describe('placing on a face uses the exact support extent (major: mirrored object sank into face)', () => {
  const box: Aabb = { min: [-10, -6, 0], max: [10, 6, 8] };
  for (const [label, normal] of [['top face', [0, 0, 1]], ['side face', [1, 0, 0]], ['slanted face', [0.6, 0, 0.8]]] as const) {
    for (const mirror of [[false, false, false], [false, false, true], [true, true, true]] as [boolean, boolean, boolean][]) {
      it(`rests on the ${label} with mirror ${mirror.map(Number).join('')}`, () => {
        const point: Vec3 = [5, -3, 12];
        const t = restOnFace(point, [...normal], box, mirror);
        const m = transformToMatrix(t);
        const corners: Vec3[] = [];
        for (let i = 0; i < 8; i++) corners.push(mat4.transformPoint(m, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]));
        const along = corners.map((c) => (c[0] - point[0]) * normal[0] + (c[1] - point[1]) * normal[1] + (c[2] - point[2]) * normal[2]);
        expect(Math.min(...along)).toBeCloseTo(0, 9); // touches the face, never penetrates
        expect(Math.max(...along)).toBeCloseTo(8, 9);
      });
    }
  }
});

describe('schema 0 migration keeps scale magnitudes (major: 40 mm box became 20 mm)', () => {
  const v0 = (node: Record<string, unknown>) =>
    JSON.stringify({
      format: 'web-cad-project',
      schemaVersion: 0,
      project: { id: 'p_x', name: 'Old', units: 'mm', rootIds: ['n_a'], createdAt: 'x', modifiedAt: 'y', nodes: { n_a: { id: 'n_a', name: 'A', parentId: null, visible: true, locked: false, role: 'solid', color: '#112233', ...node } } },
    });
  it('folds a [2, 1, 1] scale into the box width', () => {
    const p = parseProject(v0({ kind: 'primitive', primitive: 'box', params: { width: 20, depth: 3, height: 4 }, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [2, 1, 1] } }));
    expect((p.nodes.n_a as { params: Record<string, number> }).params).toMatchObject({ width: 40, depth: 3, height: 4 });
    expect(p.nodes.n_a!.transform.mirror).toEqual([false, false, false]);
  });
  it('keeps magnitude and reflection together for a [-1.5, 1.5, 1.5] torus', () => {
    const p = parseProject(v0({ kind: 'primitive', primitive: 'torus', params: { majorRadius: 10, minorRadius: 2 }, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [-1.5, 1.5, 1.5] } }));
    expect((p.nodes.n_a as { params: Record<string, number> }).params).toMatchObject({ majorRadius: 15, minorRadius: 3 });
    expect(p.nodes.n_a!.transform.mirror).toEqual([true, false, false]);
  });
  it('rejects a legacy scale the current model cannot represent, with a readable message', () => {
    expect(() => parseProject(v0({ kind: 'primitive', primitive: 'tube', params: { diameter: 20, wall: 2, height: 5 }, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [2, 1, 1] } }))).toThrow(/elliptical/);
  });
});

describe('document revision (critical: save must only mark the revision it wrote as clean)', () => {
  it('changes on every edit, undo and load', () => {
    const s = new DocumentStore(createProject());
    const r0 = s.revision;
    const id = commands.addPrimitive(s, 'box');
    const r1 = s.revision;
    commands.setParams(s, id, { width: 21 });
    const r2 = s.revision;
    s.undo();
    const r3 = s.revision;
    s.load(createProject());
    expect(new Set([r0, r1, r2, r3, s.revision]).size).toBe(5);
  });
  it('load epoch changes only when the document is replaced, even by a copy with the same project id (round 2)', () => {
    const p = createProject();
    const s = new DocumentStore(p);
    const e0 = s.loadEpoch;
    commands.addPrimitive(s, 'box');
    s.undo();
    expect(s.loadEpoch).toBe(e0);
    s.load(structuredClone(p) as Project); // same id, e.g. a copy of the same file
    expect(s.loadEpoch).not.toBe(e0);
  });
});

describe('round 2: structural lock checks, align reference, exact resize', () => {
  it('duplicating a child of a locked group is refused (it would add geometry to that group)', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const b = commands.addPrimitive(s, 'cylinder', { offset: [30, 0, 0] });
    const g = commands.group(s, [a, b], analyticBounds(s.project));
    commands.setLocked(s, [g], true);
    const before = JSON.stringify(s.project);
    expect(() => commands.duplicate(s, [a])).toThrow(/locked/);
    expect(JSON.stringify(s.project)).toBe(before);
  });
  it('deleting an unlocked group that contains a locked object is refused', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    const b = commands.addPrimitive(s, 'cylinder', { offset: [30, 0, 0] });
    const g = commands.group(s, [a, b], analyticBounds(s.project));
    commands.setLocked(s, [b], true);
    expect(() => commands.delete(s, [g])).toThrow(/locked/);
    expect(s.project.nodes[b]).toBeDefined();
    commands.setLocked(s, [b], false);
    commands.delete(s, [g]);
    expect(s.project.nodes[b]).toBeUndefined();
  });
  it('align to a reference inside a selected group is refused, so the reference never moves', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { offset: [10, 0, 0] });
    const b = commands.addPrimitive(s, 'cylinder', { offset: [40, 0, 0] });
    const g = commands.group(s, [a, b], analyticBounds(s.project));
    const c = commands.addPrimitive(s, 'sphere', { offset: [-50, 7, 0] });
    const keyBefore = worldMatrix(s.project, a);
    expect(() => commands.align(s, [c, g, a], 1, 'min', analyticBounds(s.project), a)).toThrow(/reference/);
    expectMatClose(worldMatrix(s.project, a), keyBefore);
    // A reference outside the moved subtrees works and stays fixed.
    const cBefore = worldMatrix(s.project, c);
    commands.align(s, [g, c], 1, 'min', analyticBounds(s.project), c);
    expectMatClose(worldMatrix(s.project, c), cBefore);
  });
  it('resize keeps untouched parameters bit for bit, even with more than six decimals', () => {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 30, depth: 12.3456789123, height: 7.000000001 } });
    commands.resize(s, b, [0.5, 1, 1]);
    expect(params(s, b)).toEqual({ width: 15, depth: 12.3456789123, height: 7.000000001 });
  });
});
