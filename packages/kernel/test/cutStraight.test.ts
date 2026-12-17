/** The straight cut of the 3D Splitter (W-61): the two pieces are exactly the part, divided. */
import { beforeAll, describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, parseProject, serializeProject, type NodeId } from '@charm-studio/document';
import { Evaluator } from '../src/occt/evaluator';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

let gen = 0;
const solve = async (s: DocumentStore) => {
  const r = await new Evaluator().evaluate({ generation: ++gen, nodes: s.project.nodes, rootIds: s.project.rootIds, quality: 'quality', knownMeshKeys: [] });
  return (id: NodeId) => r.results.find((x) => x.id === id)!;
};
const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });

describe('cut straight', () => {
  it('divides a turned part exactly, on every axis, in one undo step', async () => {
    for (const axis of [0, 1, 2] as const) {
      const s = new DocumentStore(createProject());
      const id = commands.addPrimitive(s, 'cylinder', { params: { width: 20, depth: 20, height: 30 }, offset: [12, -7, 3] });
      commands.setTransform(s, id, { rotation: [20, 35, 10] });
      const before = s.project, was = (await solve(s))(id), b = was.bounds!;
      const at = b.min[axis] + (b.max[axis] - b.min[axis]) * 0.3;
      const [low, high] = commands.cutStraight(s, id, axis, at, b);
      const get = await solve(parseProjectStore(s)), l = get(low), h = get(high);
      expect(l.error ?? h.error).toBeUndefined();
      expect(l.volume! + h.volume!).toBeCloseTo(was.volume!, 4);
      expect(l.bounds!.max[axis]).toBeCloseTo(at, 5);
      // The top of a part that is cut into top and bottom comes down to where the part stood.
      const down = axis === 2 ? at - b.min[2] : 0;
      expect(h.bounds!.min[axis]).toBeCloseTo(at - down, 5);
      expect(l.bounds!.min[axis]).toBeCloseTo(b.min[axis], 5);
      expect(h.bounds!.max[axis]).toBeCloseTo(b.max[axis] - down, 5);
      // Put back together, it is the part it was.
      const again = new DocumentStore(s.project), [whole] = commands.ungroup(again, [low]);
      const back = (await solve(again))(whole!);
      expect(back.volume!).toBeCloseTo(was.volume!, 4);
      for (const k of [0, 1, 2] as const) expect(back.bounds!.min[k]).toBeCloseTo(b.min[k], 5);
      s.undo();
      expect(s.project.nodes).toEqual(before.nodes);
      expect(s.project.rootIds).toEqual(before.rootIds);
    }
  });

  it('cuts a stamp, and one of the pieces again; names and ids are never used twice', async () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'Goat', artwork: { source: null, detail: [square(8)], silhouette: [square(25)] } });
    const whole = (await solve(s))(stampId);
    const [a, b] = commands.cutStraight(s, stampId, 0, 5, whole.bounds!);
    const half = (await solve(s))(b);
    const [c, d] = commands.cutStraight(s, b, 1, 1, half.bounds!);
    const get = await solve(s);
    expect(get(a).volume! + get(c).volume! + get(d).volume!).toBeCloseTo(whole.volume!, 3);
    const roots = s.project.rootIds.map((id) => s.project.nodes[id]!.name);
    expect(new Set(roots).size).toBe(roots.length);
    expect(Object.values(s.project.nodes).filter((n) => n.kind === 'stamp')).toHaveLength(3);
  });

  it('refuses a cut at the edge, a locked part and a part in a group, and changes nothing', async () => {
    const s = new DocumentStore(createProject());
    const id = commands.addPrimitive(s, 'box', { params: { width: 20, depth: 20, height: 20 } }), b = (await solve(s))(id).bounds!;
    const before = s.project;
    expect(() => commands.cutStraight(s, id, 0, b.min[0], b)).toThrow(/edge/);
    expect(s.project).toBe(before);
    commands.setLocked(s, [id], true);
    expect(() => commands.cutStraight(s, id, 0, 0, b)).toThrow();
    commands.setLocked(s, [id], false);
    const [low] = commands.cutStraight(s, id, 0, 0, b);
    expect(() => commands.cutStraight(s, id, 0, -5, b)).toThrow(/group/);
    expect(s.project.nodes[id]!.parentId).toBe(low);
  });
});

/** The design as it comes back from a file. */
function parseProjectStore(s: DocumentStore): DocumentStore {
  return new DocumentStore(parseProject(serializeProject(s.project)));
}
