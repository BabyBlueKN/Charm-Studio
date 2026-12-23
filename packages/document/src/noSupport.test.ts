/** No-support fixes for parts made in Charm (W-62c): the overhang chamfer and teardrop holes. */
import { describe, expect, it } from 'vitest';
import { mat4, vec3, type Vec3 } from '@charm-studio/core';
import {
  commands,
  createProject,
  CURRENT_SCHEMA_VERSION,
  defaultFeature,
  DocumentStore,
  edgeSelectorsFor,
  localUp,
  migrations,
  parseProject,
  primitiveDefs,
  serializeProject,
  teardropProblem,
  validateFeature,
  validatePrimitiveParams,
  worldMatrix,
  type NodeId,
  type PrimitiveNode,
} from './index';

const near = (a: readonly number[], b: readonly number[], eps = 1e-9) => a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(eps));
const nodeOf = (s: DocumentStore, id: NodeId) => s.project.nodes[id] as PrimitiveNode;
/** A cylinder hole with the given size and placement. */
function hole(s: DocumentStore, params: Record<string, number>, rotation: Vec3, position: Vec3 = [0, 0, 0]): NodeId {
  const id = commands.addPrimitive(s, 'cylinder', { params });
  commands.setTransform(s, id, { rotation, position });
  commands.setRole(s, [id], 'hole');
  return id;
}
/** The world axis and middle of a cylinder. */
function axisAndMiddle(s: DocumentStore, id: NodeId): { axis: Vec3; middle: Vec3 } {
  const w = worldMatrix(s.project, id);
  return { axis: vec3.normalize(mat4.transformDirection(w, [0, 0, 1])), middle: mat4.transformPoint(w, [0, 0, nodeOf(s, id).params.height! / 2]) };
}

describe('schema 25', () => {
  it('has a migration, and a schema 24 project opens unchanged', () => {
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(25);
    expect(migrations[24]).toBeTypeOf('function');
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box', { params: { width: 31, depth: 12.5, height: 7 } });
    commands.addFeature(s, b, { ...defaultFeature('chamfer'), distanceMm: 0.75, edges: 'top' } as never);
    hole(s, { width: 6, depth: 6, height: 40 }, [0, 90, 0], [-20, 0, 3.5]);
    const raw = JSON.parse(serializeProject(s.project));
    raw.schemaVersion = 24;
    raw.project.schemaVersion = 24;
    const back = parseProject(JSON.stringify(raw));
    expect(back.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(back.nodes).toEqual(s.project.nodes);
    expect(back.rootIds).toEqual(s.project.rootIds);
  });

  it('keeps an overhang chamfer and a teardrop through save and reopen', () => {
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box');
    commands.addFeature(s, b, { ...defaultFeature('chamfer'), distanceMm: 1.75, edges: 'overhang' } as never);
    const t = commands.addPrimitive(s, 'teardrop', { params: { diameter: 6.5, length: 33, tipAngle: 40 } });
    commands.setRole(s, [t], 'hole');
    const back = parseProject(serializeProject(s.project));
    expect(back).toEqual(s.project);
    expect(back.nodes[b]!.features![0]).toMatchObject({ kind: 'chamfer', distanceMm: 1.75, edges: 'overhang' });
    expect(back.nodes[t]).toMatchObject({ primitive: 'teardrop', role: 'hole', params: { diameter: 6.5, length: 33, tipAngle: 40 } });
  });

  it('refuses bad teardrop sizes and point angles, in a command and in a saved file', () => {
    const ok = { diameter: 10, length: 20, tipAngle: 45 };
    expect(validatePrimitiveParams('teardrop', ok)).toBeNull();
    for (const bad of [{ diameter: 0 }, { diameter: -2 }, { diameter: NaN }, { length: 0 }, { length: -1 }, { tipAngle: 29.9 }, { tipAngle: 60.1 }, { tipAngle: NaN }])
      expect(validatePrimitiveParams('teardrop', { ...ok, ...bad }), JSON.stringify(bad)).not.toBeNull();
    expect(validatePrimitiveParams('teardrop', { ...ok, tipAngle: 30 })).toBeNull();
    expect(validatePrimitiveParams('teardrop', { ...ok, tipAngle: 60 })).toBeNull();
    const s = new DocumentStore(createProject());
    expect(() => commands.addPrimitive(s, 'teardrop', { params: { tipAngle: 75 } })).toThrow(/Point angle must be at most 60/);
    const t = commands.addPrimitive(s, 'teardrop');
    expect(() => commands.setParams(s, t, { diameter: 0 })).toThrow(/Diameter must be at least/);
    const file = (patch: Record<string, unknown>) => {
      const raw = JSON.parse(serializeProject(s.project));
      Object.assign(raw.project.nodes[t].params, patch);
      return JSON.stringify(raw);
    };
    expect(() => parseProject(file({ tipAngle: 20 }))).toThrow(/Point angle must be at least 30/);
    expect(() => parseProject(file({ diameter: null }))).toThrow(/non-numeric/);
    expect(() => parseProject(file({ length: -5 }))).toThrow(/Length/);
    expect(() => parseProject(file({ diameter: 8 }))).not.toThrow();
  });
});

describe('teardrop primitive', () => {
  it('lies along X, point up: size, volume and resizing keep its section', () => {
    const d = primitiveDefs.teardrop;
    expect(d.defaults).toEqual({ diameter: 10, length: 20, tipAngle: 45 });
    near(d.size(d.defaults), [20, 10, 5 + 5 * Math.SQRT2]);
    // Circle less the quarter between the touching points, plus the kite with the point: r²(3π/4 + 1) at 45°.
    expect(d.volume(d.defaults)).toBeCloseTo(25 * (0.75 * Math.PI + 1) * 20, 9);
    // 30°: the point is 2r above the centre; the section is r²(π/2 + π/6 + √3).
    const steep = { diameter: 7, length: 12, tipAngle: 30 };
    near(d.size(steep), [12, 7, 3.5 * 3]);
    expect(d.volume(steep)).toBeCloseTo(3.5 ** 2 * (Math.PI / 2 + Math.PI / 6 + Math.sqrt(3)) * 12, 9);
    const s = new DocumentStore(createProject());
    const t = commands.addPrimitive(s, 'teardrop', { params: { diameter: 6, length: 25, tipAngle: 50 } });
    commands.resize(s, t, [2, 1.5, 1]);
    expect(nodeOf(s, t).params).toEqual({ diameter: 9, length: 50, tipAngle: 50 });
    commands.resize(s, t, [1, 1, 0.5]);
    expect(nodeOf(s, t).params).toEqual({ diameter: 4.5, length: 50, tipAngle: 50 });
  });
});

describe('overhang chamfer in the document', () => {
  it('is a chamfer choice; a fillet refuses it, with the reason', () => {
    expect(edgeSelectorsFor('chamfer')).toContain('overhang');
    expect(edgeSelectorsFor('fillet')).not.toContain('overhang');
    expect(validateFeature({ id: 'a', suppressed: false, kind: 'chamfer', distanceMm: 2.5, edges: 'overhang' })).toBeNull();
    expect(validateFeature({ id: 'a', suppressed: false, kind: 'fillet', radiusMm: 2.5, edges: 'overhang' })).toMatch(/flat underside.*Bevel/);
    const s = new DocumentStore(createProject());
    const b = commands.addPrimitive(s, 'box');
    const f = commands.addFeature(s, b, { ...defaultFeature('fillet'), radiusMm: 1.5 } as never);
    expect(() => commands.updateFeature(s, b, f, { edges: 'overhang' } as never)).toThrow(/Bevel/);
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[b].features[0].edges = 'overhang';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Bevel/);
  });

  it('is never put on a cookie part, in a command or in a saved file', () => {
    const s = new DocumentStore(createProject());
    const [h] = commands.addHandles(s, [{ revision: 'V7.1', at: [0, 0] }]);
    expect(() => commands.addFeature(s, h!, { ...defaultFeature('chamfer'), edges: 'overhang' } as never)).toThrow(/Cookie parts/);
    const f = commands.addFeature(s, h!, { ...defaultFeature('chamfer'), distanceMm: 0.3, edges: 'top' } as never);
    expect(() => commands.updateFeature(s, h!, f, { edges: 'overhang' } as never)).toThrow(/Cookie parts/);
    // Joined with something else, the cookie part still decides.
    const b = commands.addPrimitive(s, 'box', { offset: [60, 0, 0] });
    const g = commands.group(s, [h!, b]);
    expect(() => commands.addFeature(s, g, { ...defaultFeature('chamfer'), edges: 'overhang' } as never)).toThrow(/Cookie parts/);
    s.undo();
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[h!].features[0].edges = 'overhang';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Invalid overhang chamfer/);
  });

  it('refuses a saved file with an overhang chamfer on any part grouped with a cookie part, as the command does', () => {
    const s = new DocumentStore(createProject());
    const [h] = commands.addHandles(s, [{ revision: 'V7.1', at: [0, 0] }]);
    const b = commands.addPrimitive(s, 'box', { offset: [60, 0, 0] });
    commands.addFeature(s, b, { ...defaultFeature('chamfer'), distanceMm: 0.75, edges: 'top' } as never);
    const g = commands.group(s, [h!, b]);
    // The command refuses an overhang chamfer on the plain child of that group.
    const f = s.project.nodes[b]!.features![0]!.id;
    expect(() => commands.updateFeature(s, b, f, { edges: 'overhang' } as never)).toThrow(/Cookie parts/);
    expect(() => commands.addFeature(s, b, { ...defaultFeature('chamfer'), edges: 'overhang' } as never)).toThrow(/Cookie parts/);
    // The same chamfer written into the file by hand is refused on open.
    const raw = JSON.parse(serializeProject(s.project));
    expect(raw.project.nodes[g].kind).toBe('group');
    raw.project.nodes[b].features[0].edges = 'overhang';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Invalid overhang chamfer/);
    // Outside the group the box may carry it.
    const alone = new DocumentStore(createProject());
    const box = commands.addPrimitive(alone, 'box');
    commands.addFeature(alone, box, { ...defaultFeature('chamfer'), distanceMm: 0.75, edges: 'overhang' } as never);
    expect(() => parseProject(serializeProject(alone.project))).not.toThrow();
  });

  it('knows which way is up in a part: its turn and mirroring and those of its groups, not its place', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addPrimitive(s, 'box');
    near(localUp(s.project.nodes, a), [0, 0, 1]);
    commands.setTransform(s, a, { rotation: [0, 30, 0], position: [12, -4, 7] });
    near(localUp(s.project.nodes, a), [-0.5, 0, Math.sqrt(3) / 2], 1e-12);
    commands.setTransform(s, a, { mirror: [true, false, false] });
    near(localUp(s.project.nodes, a), [0.5, 0, Math.sqrt(3) / 2], 1e-12);
    const b = commands.addPrimitive(s, 'box', { offset: [40, 0, 0] });
    commands.setTransform(s, b, { rotation: [0, 0, 90] });
    const g = commands.group(s, [b]);
    commands.setTransform(s, g, { rotation: [90, 0, 0], position: [3, 3, 3] });
    // Up in the world is +Y in the group's frame (turned 90° about X), which is +X in the box's (turned 90° about Z).
    near(localUp(s.project.nodes, b), [1, 0, 0], 1e-12);
  });
});

describe('teardrop hole', () => {
  it('turns a flat round hole into a teardrop: same diameter, length, axis and middle, point up, one undo step', () => {
    const s = new DocumentStore(createProject());
    const id = hole(s, { width: 8, depth: 8, height: 40 }, [0, 90, 0], [-20, 0, 10]);
    const before = structuredClone(s.project.nodes[id]);
    const { axis, middle } = axisAndMiddle(s, id);
    expect(teardropProblem(s.project, id)).toBeNull();
    commands.teardropHole(s, id);
    const n = nodeOf(s, id);
    expect(n).toMatchObject({ primitive: 'teardrop', role: 'hole', params: { diameter: 8, length: 40, tipAngle: 45 }, name: 'Teardrop' });
    const w = worldMatrix(s.project, id);
    near(mat4.transformPoint(w, [0, 0, 4]), middle, 1e-9);
    expect(Math.abs(vec3.dot(mat4.transformDirection(w, [1, 0, 0]), axis))).toBeCloseTo(1, 12);
    near(mat4.transformDirection(w, [0, 0, 1]), [0, 0, 1], 1e-12);
    s.undo();
    expect(s.project.nodes[id]).toEqual(before);
  });

  it('works inside a turned, mirrored group, and keeps a name the user chose', () => {
    const s = new DocumentStore(createProject());
    const id = hole(s, { width: 5.5, depth: 5.5, height: 17 }, [90, 0, 0], [4, 6, 9]);
    commands.rename(s, id, 'Axle hole');
    const g = commands.group(s, [id]);
    commands.setTransform(s, g, { rotation: [0, 0, 30], mirror: [true, false, false], position: [10, -3, 2] });
    const { axis, middle } = axisAndMiddle(s, id);
    expect(Math.abs(axis[2])).toBeLessThan(1e-12);
    commands.teardropHole(s, id);
    const n = nodeOf(s, id);
    expect(n.name).toBe('Axle hole');
    expect(n.params).toEqual({ diameter: 5.5, length: 17, tipAngle: 45 });
    const w = worldMatrix(s.project, id);
    near(mat4.transformPoint(w, [0, 0, 2.75]), middle, 1e-9);
    expect(Math.abs(vec3.dot(mat4.transformDirection(w, [1, 0, 0]), axis))).toBeCloseTo(1, 12);
    near(mat4.transformDirection(w, [0, 0, 1]), [0, 0, 1], 1e-12);
  });

  it('refuses what is not a flat round hole, with the reason, and changes nothing', () => {
    const s = new DocumentStore(createProject());
    const cases: Array<[NodeId, RegExp]> = [
      [hole(s, { width: 8, depth: 8, height: 20 }, [0, 0, 0]), /stands upright/],
      [hole(s, { width: 8, depth: 8, height: 20 }, [0, 180, 0]), /stands upright/],
      [hole(s, { width: 8, depth: 8, height: 20 }, [0, 45, 0]), /tilted/],
      [hole(s, { width: 8, depth: 9, height: 20 }, [0, 90, 0]), /oval/],
      [commands.addPrimitive(s, 'cylinder'), /hole first/],
      [commands.addPrimitive(s, 'box'), /cylinder/],
    ];
    const shaped = hole(s, { width: 8, depth: 8, height: 20 }, [90, 0, 0]);
    commands.addFeature(s, shaped, { ...defaultFeature('chamfer'), distanceMm: 0.5 } as never);
    cases.push([shaped, /extra shaping/]);
    const locked = hole(s, { width: 8, depth: 8, height: 20 }, [90, 0, 0]);
    commands.setLocked(s, [locked], true);
    cases.push([locked, /locked/]);
    const [handle] = commands.addHandles(s, [{ revision: 'V7.1', at: [80, 0] }]);
    const cookie = hole(s, { width: 3, depth: 3, height: 30 }, [0, 90, 0], [80, 0, 5]);
    commands.group(s, [handle!, cookie]);
    cases.push([cookie, /Cookie parts/]);
    const before = structuredClone(s.project.nodes);
    for (const [id, why] of cases) expect(() => commands.teardropHole(s, id), why.source).toThrow(why);
    expect(s.project.nodes).toEqual(before);
    // Within the level tolerance it still counts as flat.
    const almost = hole(s, { width: 8, depth: 8, height: 20 }, [0, 89.5, 0]);
    expect(teardropProblem(s.project, almost)).toBeNull();
  });
});
