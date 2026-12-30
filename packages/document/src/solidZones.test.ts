import { describe, expect, it } from 'vitest';
import { mechanicalDefaults as D } from '@charm-studio/defaults';
import { chosen, commands, createProject, DocumentStore, firstChoice, hingeOf, insertOf, knobOf, nutOf, packed, parseProject, postOf, serializeProject, solidRound, solidZones, type HoleChoice, type HoleType, type Project, type SceneNode, type SolidZone } from './index';

const hole = (type: HoleType, more: Partial<HoleChoice> = {}) => chosen(firstChoice(type), more);
const at = (position: number[], rotation = [0, 0, 0]) => ({ position, rotation, mirror: [false, false, false] });
const part = (id: string, type: HoleType, more: object = {}) => ({ id, name: id, kind: 'primitive', role: 'solid', visible: true, parentId: null, transform: at([0, 0, 0]), features: [{ kind: 'hardware', id: 'f', ...hole(type), point: [1, 2, 10], normal: [0, 0, 1], turnDeg: 0 }], ...more }) as unknown as SceneNode;
const design = (...nodes: SceneNode[]) => ({ nodes: Object.fromEntries(nodes.map((n) => [n.id, n])) }) as unknown as Project;

describe('solid plastic round what holds a thread', () => {
  it('is there for inserts, for screws that cut their thread and for printed threads, and for nothing else', () => {
    expect((['insert', 'tapped', 'threaded'] as const).every((t) => solidRound(hole(t)))).toBe(true);
    expect((['through', 'countersunk', 'counterbored', 'nut', 'bearing'] as const).map((t) => solidRound(hole(t)))).toEqual([null, null, null, null, null]);
  });
  it('is twice as wide as an insert, and as thick round a thread as the screw', () => {
    const i = hole('insert', { size: 'M4' }), t = hole('tapped', { size: 'M4' });
    expect(solidRound(i)!.wideMm).toBeCloseTo(Math.max(2 * insertOf('M4').outer, i.holeMm + 2 * insertOf('M4').wall));
    expect(solidRound(t)!.wideMm).toBeCloseTo(t.holeMm + 8);
    expect(D.solid.insertWide).toBe(2);
  });
  it('is there in a post or a knob with an insert and in a printed nut, not in a spacer or a hinge', () => {
    const own = (p: object): number => solidZones(design({ id: 'm', name: 'm', kind: 'mechanical', role: 'solid', visible: true, parentId: null, transform: at([0, 0, 0]), part: p } as unknown as SceneNode), 'm').length;
    expect([own(postOf()), own(knobOf()), own(nutOf('M8', 'hex')), own(hingeOf())]).toEqual([1, 1, 1, 0]);
  });
  it('moves and turns with the part and the group it is in', () => {
    const inside = part('a', 'insert', { transform: at([10, 0, 0], [90, 0, 0]), parentId: 'g' }), group = { id: 'g', name: 'g', kind: 'group', op: 'union', role: 'solid', visible: true, parentId: null, childIds: ['a'], transform: at([0, 0, 5]) } as unknown as SceneNode;
    const [z] = solidZones(design(inside, group), 'g');
    // Turned a quarter about x, up points to the front.
    z!.at.forEach((v, k) => expect(v).toBeCloseTo([11, -10, 7][k]!));
    z!.n.forEach((v, k) => expect(v).toBeCloseTo([0, -1, 0][k]!));
  });
  it('goes away with the hole, and is not in what is taken away from a part', () => {
    expect(solidZones(design(part('a', 'insert', { features: [] })), 'a')).toEqual([]);
    expect(solidZones(design(part('a', 'insert', { role: 'hole' })), 'a')).toEqual([]);
    const off = part('a', 'insert'); (off.features![0] as { suppressed?: boolean }).suppressed = true;
    expect(solidZones(design(off), 'a')).toEqual([]);
  });
  const cube = { positions: packed(new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10])), indices: packed(new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3])) }, zone: SolidZone = { at: [1, 2, 10], n: [0, 0, 1], holeMm: 4, wideMm: 9.2, depthMm: 6 };
  const model = (id: string, more: object = {}) => ({ id, name: id, kind: 'mesh', role: 'solid', visible: true, locked: false, color: '#808080', parentId: null, transform: at([0, 0, 0]), ...cube, ...more }) as unknown as SceneNode;
  const store = (...nodes: SceneNode[]): DocumentStore => { const p = createProject(); return new DocumentStore({ ...p, nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), rootIds: nodes.map((n) => n.id) }); };
  it('stays with a part that comes back from the 3D Splitter, also in a saved design and at another size', () => {
    const s = store(model('m', { transform: at([50, 0, 0]), solid: [zone] })), text = serializeProject(s.project);
    expect(solidZones(s.project, 'm')).toEqual([{ ...zone, at: [51, 2, 10] }]);
    expect(JSON.parse(text).project?.schemaVersion ?? JSON.parse(text).schemaVersion).toBe(35);
    expect(solidZones(parseProject(text), 'm')).toEqual([{ ...zone, at: [51, 2, 10] }]);
    commands.resize(s, 'm', [2, 2, 2]);
    expect(solidZones(s.project, 'm')).toMatchObject([{ at: [52, 4, 20], holeMm: expect.closeTo(8, 6), depthMm: expect.closeTo(12, 6) }]);
    s.undo();
    expect(solidZones(s.project, 'm')).toEqual([{ ...zone, at: [51, 2, 10] }]);
    // What a damaged file says about them is left out, and the model opens.
    for (const wrong of [[], 'x', [{ ...zone, at: [0, 0] }], [{ ...zone, wideMm: 1 }], [{ ...zone, n: [0, 0, 3] }]]) {
      const file = JSON.parse(text, (k, v: unknown) => (k === 'solid' ? wrong : v)) as object;
      expect(solidZones(parseProject(JSON.stringify(file)), 'm')).toEqual([]);
    }
  });
  it('stays when a model is joined with a part that has an insert, where that part was', () => {
    const s = store(model('m', { transform: at([50, 0, 0], [0, 0, 90]), solid: [zone] }), part('a', 'insert', { transform: at([5, 0, 0]) }));
    const was = [...solidZones(s.project, 'm'), ...solidZones(s.project, 'a')];
    commands.joinModel(s, 'm', ['a'], cube);
    const now = solidZones(s.project, 'm');
    expect(now).toHaveLength(2);
    now.forEach((z, i) => { z.at.forEach((v, k) => expect(v).toBeCloseTo(was[i]!.at[k]!, 6)); expect(z.wideMm).toBe(was[i]!.wideMm); });
  });
  it('stays when a text is put on a part with a hole, and moves with it', () => {
    const was = [part('a', 'insert')], s = design(model('a', { transform: at([0, 0, 3]), texts: { list: [], plain: { was } } }));
    expect(solidZones(s, 'a')).toMatchObject([{ at: [1, 2, 13] }]);
    const holes = { list: [{ ...hole('insert'), id: 'h', point: [1, 2, 10], normal: [0, 0, 1] }], plain: { sum: 1 } };
    expect(solidZones(design(model('a', { holes })), 'a')).toHaveLength(1);
  });
});
