import { describe, expect, it } from 'vitest';
import { aabb, type Aabb } from '@charm-studio/core';
import {
  CURRENT_SCHEMA_VERSION,
  commands,
  createProject,
  DocumentStore,
  matrixToTransform,
  parseProject,
  primitiveDefs,
  primitiveKinds,
  primitiveLocalBounds,
  serializeProject,
  transformToMatrix,
  worldMatrix,
  type BoundsProvider,
  type NodeId,
  type Project,
} from './index';

it('opens schema 19 with supports off and saves a choice per part', () => {
  const store = new DocumentStore(createProject());
  const id = commands.addPrimitive(store, 'box');
  const old = parseProject(serializeProject({ ...store.project, schemaVersion: 19 }));
  expect(old.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  expect(old.nodes[id]!.support).toBeUndefined();
  commands.setSupport(store, id, 'tree');
  const saved = serializeProject(store.project);
  expect(parseProject(saved).nodes[id]!.support).toBe('tree');
  expect(() => parseProject(saved.replace('"tree"', '"bad"'))).toThrow();
  store.undo();
  expect(store.project.nodes[id]!.support).toBeUndefined();
});

it('keeps long duplicate chains distinct and readable after saving', () => {
  const store = new DocumentStore(createProject());
  let id = commands.addPrimitive(store, 'box');
  commands.rename(store, id, 'x'.repeat(120));
  for (let i = 0; i < 24; i++) id = commands.duplicate(store, [id])[0]!;
  commands.duplicate(store, [id]);
  const reopened = parseProject(serializeProject(store.project));
  const names = Object.values(reopened.nodes).map((node) => node.name);
  expect(new Set(names).size).toBe(26);
  expect(names).toContain('x'.repeat(120) + ' copy');
  expect(reopened).toEqual(store.project);
});

/** Exact-for-axis-aligned bounds from the analytic primitive sizes (no kernel needed). */
function analyticBounds(p: Project): BoundsProvider {
  return (id: NodeId) => {
    const n = p.nodes[id];
    if (!n || n.kind !== 'primitive') return undefined;
    return aabb.transform(primitiveLocalBounds(n.primitive, n.params), worldMatrix(p, id));
  };
}

const boundsOf = (s: DocumentStore, id: NodeId): Aabb => analyticBounds(s.project)(id)!;

describe('DocumentStore undo/redo', () => {
  it('returns to the exact initial state after random commands and full undo', () => {
    const s = new DocumentStore(createProject('t'));
    const initial = JSON.stringify(s.project);
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const ids: NodeId[] = [];
    let steps = 0;
    for (let i = 0; i < 120; i++) {
      const r = rnd();
      const before = s.canUndo();
      if (r < 0.3 || ids.length === 0) {
        ids.push(commands.addPrimitive(s, primitiveKinds[Math.floor(rnd() * primitiveKinds.length)]!, { offset: [rnd() * 50, rnd() * 50, 0] }));
      } else {
        const id = ids[Math.floor(rnd() * ids.length)]!;
        if (!s.project.nodes[id]) continue;
        if (r < 0.5) commands.setTransform(s, id, { position: [rnd() * 100, rnd() * 100, rnd() * 10], rotation: [0, 0, Math.round(rnd() * 360)] });
        else if (r < 0.6) commands.rename(s, id, `name ${i}`);
        else if (r < 0.7) commands.setRole(s, [id], rnd() < 0.5 ? 'hole' : 'solid');
        else if (r < 0.8) commands.duplicate(s, [id]).forEach((d) => ids.push(d));
        else if (r < 0.9 && s.project.rootIds.includes(id)) commands.mirror(s, [id], 1, analyticBounds(s.project));
        else commands.delete(s, [id]);
      }
      void before;
      steps++;
    }
    expect(steps).toBeGreaterThan(50);
    while (s.undo());
    expect(JSON.stringify(s.project)).toBe(initial);
    while (s.redo());
    expect(Object.keys(s.project.nodes).length).toBeGreaterThan(0);
  });

  it('coalesces continuous edits into one undo step', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box');
    for (let i = 1; i <= 10; i++) commands.setParams(s, id, { width: 20 + i }, 'drag');
    s.endCoalesce();
    expect((s.project.nodes[id] as { params: Record<string, number> }).params.width).toBe(30);
    s.undo();
    expect((s.project.nodes[id] as { params: Record<string, number> }).params.width).toBe(20);
  });

  it('makes one step of a choice that takes several commands, also when one of them fails', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box'), width = () => (s.project.nodes[id] as { params: Record<string, number> }).params.width, was = s.project, mark = s.historyMark();
    const twice = () => s.oneStep(() => {
      commands.setParams(s, id, { width: width()! + 1 }, 'drag');
      s.oneStep(() => commands.rename(s, id, 'Wide'));
      commands.setParams(s, id, { width: width()! + 1 });
      return width();
    });
    expect(twice()).toBe(22);
    // The next choice is a step of its own.
    expect(twice()).toBe(24);
    commands.setParams(s, id, { width: 25 });
    expect(s.stepsSince(mark)).toBe(3);
    s.undo(); s.undo();
    expect(width()).toBe(22);
    s.undo();
    expect(s.project).toEqual(was);
    s.redo();
    expect([width(), s.project.nodes[id]!.name]).toEqual([22, 'Wide']);
    expect(() => s.oneStep(() => { commands.setParams(s, id, { width: 30 }); commands.setParams(s, id, { width: -1 }); })).toThrow();
    commands.setParams(s, id, { width: 31 });
    s.undo();
    expect(width()).toBe(30);
    s.undo();
    expect(width()).toBe(22);
  });

  it('rejects invalid parameters without changing state', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'roundedBox');
    const before = JSON.stringify(s.project);
    expect(() => commands.setParams(s, id, { radius: 50 })).toThrow(/radius/);
    expect(() => commands.setParams(s, id, { width: -1 })).toThrow();
    expect(JSON.stringify(s.project)).toBe(before);
  });
});

describe('alignment, distribution and placement', () => {
  it('aligns minimum X to the selection bounds and to a key object', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { offset: [0, 0, 0] }); // x: -10..10
    const b = commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [40, 5, 0] }); // x: 35..45
    commands.align(s, [a, b], 0, 'min', analyticBounds(s.project));
    expect(boundsOf(s, b).min[0]).toBeCloseTo(-10, 9);
    commands.align(s, [a, b], 0, 'max', analyticBounds(s.project), b);
    expect(boundsOf(s, a).max[0]).toBeCloseTo(boundsOf(s, b).max[0], 9);
    commands.align(s, [a, b], 1, 'center', analyticBounds(s.project));
    expect(aabb.center(boundsOf(s, a))[1]).toBeCloseTo(aabb.center(boundsOf(s, b))[1], 9);
  });

  it('distributes three objects with equal gaps', () => {
    const s = new DocumentStore(createProject());
    const ids = [
      commands.addPrimitive(s, 'box', { params: { width: 10, depth: 10, height: 10 }, offset: [0, 0, 0] }),
      commands.addPrimitive(s, 'box', { params: { width: 4, depth: 10, height: 10 }, offset: [12, 0, 0] }),
      commands.addPrimitive(s, 'box', { params: { width: 6, depth: 10, height: 10 }, offset: [60, 0, 0] }),
    ];
    commands.distribute(s, ids, 0, analyticBounds(s.project));
    const b = ids.map((id) => boundsOf(s, id)).sort((x, y) => x.min[0] - y.min[0]);
    const gap1 = b[1]!.min[0] - b[0]!.max[0];
    const gap2 = b[2]!.min[0] - b[1]!.max[0];
    expect(gap1).toBeCloseTo(gap2, 9);
    expect(gap1).toBeCloseTo((63 - -5 - 20) / 2, 9);
  });

  it('drops objects onto the build plate exactly', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'cylinder', { offset: [0, 0, 17.3] });
    commands.dropToPlate(s, [a], analyticBounds(s.project));
    expect(boundsOf(s, a).min[2]).toBe(0);
  });
});

describe('grouping, mirroring and transforms', () => {
  it('group then ungroup preserves world placement exactly', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box', { offset: [10, 20, 0] });
    const b = commands.addPrimitive(s, 'cone', { offset: [-30, 5, 2] });
    commands.setTransform(s, b, { rotation: [0, 30, 45] });
    const wa = worldMatrix(s.project, a);
    const wb = worldMatrix(s.project, b);
    const g = commands.group(s, [a, b], analyticBounds(s.project));
    expect(s.project.rootIds).toEqual([g]);
    worldMatrix(s.project, a).forEach((v, i) => expect(v).toBeCloseTo(wa[i]!, 9));
    worldMatrix(s.project, b).forEach((v, i) => expect(v).toBeCloseTo(wb[i]!, 9));
    // Move and rotate the group, then ungroup: children keep their (new) world placement.
    commands.setTransform(s, g, { position: [5, 5, 5], rotation: [0, 0, 90] });
    const movedA = worldMatrix(s.project, a);
    const movedB = worldMatrix(s.project, b);
    commands.ungroup(s, [g]);
    expect(s.project.rootIds).toEqual([a, b]);
    expect(s.project.nodes[g]).toBeUndefined();
    worldMatrix(s.project, a).forEach((v, i) => expect(v).toBeCloseTo(movedA[i]!, 9));
    worldMatrix(s.project, b).forEach((v, i) => expect(v).toBeCloseTo(movedB[i]!, 9));
  });

  it('ungroup of a mirrored group keeps child placement', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'wedge', { offset: [10, 3, 0] });
    commands.setTransform(s, a, { rotation: [0, 0, 30] });
    const g = commands.group(s, [a], analyticBounds(s.project));
    commands.setTransform(s, g, { mirror: [true, false, false] });
    const before = worldMatrix(s.project, a);
    commands.ungroup(s, [g]);
    worldMatrix(s.project, a).forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 9));
  });

  it('mirror flips the right axis and keeps rotation simple', () => {
    const s = new DocumentStore(createProject());
    const w = commands.addPrimitive(s, 'wedge', { offset: [10, 0, 0] });
    commands.mirror(s, [w], 1, analyticBounds(s.project));
    const t = s.project.nodes[w]!.transform;
    expect(t.mirror).toEqual([false, true, false]);
    expect(t.rotation).toEqual([0, 0, 0]);
    expect(t.position).toEqual([10, 0, 0]);
    commands.mirror(s, [w], 1, analyticBounds(s.project));
    expect(s.project.nodes[w]!.transform.mirror).toEqual([false, false, false]);
  });

  it('matrixToTransform round-trips rotations and reflections', () => {
    const cases = [
      { position: [1, 2, 3], rotation: [10, 20, 30], mirror: [false, false, false] },
      { position: [-5, 0, 7.5], rotation: [0, 0, 135], mirror: [true, false, false] },
      { position: [0, 0, 0], rotation: [90, 0, 0], mirror: [false, false, true] },
    ] as const;
    for (const c of cases) {
      const m = transformToMatrix({ position: [...c.position], rotation: [...c.rotation], mirror: [...c.mirror] });
      const back = transformToMatrix(matrixToTransform(m));
      back.forEach((v, i) => expect(v).toBeCloseTo(m[i]!, 9));
    }
  });

  it('resize maps gizmo factors onto parameters', () => {
    const s = new DocumentStore(createProject());
    const c = commands.addPrimitive(s, 'cylinder');
    commands.resize(s, c, [2, 1, 0.5]);
    expect((s.project.nodes[c] as { params: Record<string, number> }).params).toMatchObject({ width: 40, depth: 20, height: 10 });
    const t = commands.addPrimitive(s, 'tube');
    commands.resize(s, t, [2, 1.5, 1]);
    expect((s.project.nodes[t] as { params: Record<string, number> }).params.diameter).toBe(40);
  });
});

describe('analytic primitive definitions', () => {
  it('size() agrees with local bounds for every primitive', () => {
    for (const k of primitiveKinds) {
      const p = primitiveDefs[k].defaults;
      const b = primitiveLocalBounds(k, p);
      const sz = primitiveDefs[k].size(p);
      for (let a = 0; a < 3; a++) expect(b.max[a]! - b.min[a]!).toBeCloseTo(sz[a]!, 9);
    }
  });
});

describe('project files', () => {
  it('round-trips through serialize/parse', () => {
    const s = new DocumentStore(createProject('Round trip'));
    const a = commands.addPrimitive(s, 'torus');
    const b = commands.addPrimitive(s, 'box');
    commands.setRole(s, [b], 'hole');
    commands.group(s, [a, b]);
    const text = serializeProject(s.project);
    expect(parseProject(text)).toEqual(s.project);
  });

  it('writes the Charm Studio format and still opens files saved as Web CAD', () => {
    const s = new DocumentStore(createProject());
    commands.addPrimitive(s, 'box');
    const file = JSON.parse(serializeProject(s.project));
    expect(file.format).toBe('charm-studio-project');
    expect(file.app.name).toBe('Charm Studio');
    expect(parseProject(JSON.stringify({ ...file, format: 'web-cad-project' }))).toEqual(s.project);
  });

  it('migrates schema 0 files', () => {
    const v0 = {
      format: 'web-cad-project',
      schemaVersion: 0,
      project: {
        id: 'p_x', name: 'Old', units: 'mm', rootIds: ['n_a'], createdAt: 'x', modifiedAt: 'y',
        nodes: {
          n_a: { id: 'n_a', kind: 'primitive', primitive: 'box', params: { width: 1, depth: 2, height: 3 }, name: 'B', parentId: null,
            transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [-1, 1, 1] }, visible: true, locked: false, role: 'solid', color: '#112233' },
        },
      },
    };
    const p = parseProject(JSON.stringify(v0));
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION); // migrated through every schema to the current one
    expect(p.nodes.n_a!.transform.mirror).toEqual([true, false, false]);
    expect(p.settings.snapMm).toBe(1);
  });

  it('rejects corrupted and hostile files with readable errors', () => {
    expect(() => parseProject('{not json')).toThrow(/not valid JSON/);
    expect(() => parseProject(JSON.stringify({ format: 'other' }))).toThrow(/Not a Charm Studio/);
    expect(() => parseProject(JSON.stringify({ format: 'web-cad-project', schemaVersion: 99, project: {} }))).toThrow(/newer version/);
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box');
    const good = JSON.parse(serializeProject(s.project));
    const cyc = structuredClone(good);
    cyc.project.nodes[id].parentId = id;
    expect(() => parseProject(JSON.stringify(cyc))).toThrow(/Invalid project file/);
    const bad = structuredClone(good);
    bad.project.nodes[id].params.width = '<script>';
    expect(() => parseProject(JSON.stringify(bad))).toThrow(/non-numeric/);
    const proto = structuredClone(good);
    proto.project.nodes[id].color = 'red; background:url(x)';
    expect(() => parseProject(JSON.stringify(proto))).toThrow(/colour/);
  });
});
