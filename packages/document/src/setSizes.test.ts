import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, setPartsOf, sharedHandleOf, type CutterNode, type NodeId, type StampNode } from './index';

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
const art = (r: number) => ({ detail: [square(r / 4)], silhouette: [square(r)], source: null, text: null });
function set(o: object = {}) {
  const s = new DocumentStore(createProject('Sizes'));
  return { s, ...commands.addCookieSet(s, { name: 'Goat', artwork: art(30), ...o }) };
}
const stampOf = (s: DocumentStore, id: NodeId) => s.project.nodes[id] as StampNode;

describe('one cookie in more sizes', () => {
  it('a glued handle is copied for each size; a saved V7 handle still fits every size', () => {
    const { s, stampId, handleId } = set();
    const ids = commands.addSetSizes(s, stampId, [{ name: 'Goat small', artwork: art(20) }, { name: 'Goat large', artwork: art(40) }]);
    for (const id of ids) {
      const { handleIds } = setPartsOf(s.project, id);
      expect(handleIds).toHaveLength(1);
      expect(handleIds[0]).not.toBe(handleId);
      expect(s.project.nodes[handleIds[0]!]).toMatchObject({ kind: 'handle', stampId: id, settings: { standard: stampOf(s, id).settings.standard } });
    }
    const old = set({ standard: 'V7' });
    const [next] = commands.addSetSizes(old.s, old.stampId, [{ name: 'Goat', artwork: art(20) }]) as [NodeId];
    expect(setPartsOf(old.s.project, next).handleIds).toEqual([]);
    expect(sharedHandleOf(old.s.project, next)).toBe(old.handleId);
  });

  it('push-on handle: a stamp and a cutter for each size, sharing the handle, in one undo step', () => {
    const { s, stampId, cutterId, handleId } = set({ lock: false });
    commands.setCutterSettings(s, cutterId!, { heightMm: 20 });
    commands.setStampSettings(s, stampId, { detailMm: 2 });
    const before = JSON.stringify(s.project);
    const [small, large] = commands.addSetSizes(s, stampId, [{ name: 'Goat small', artwork: art(20) }, { name: 'Goat large', artwork: art(40) }]) as [NodeId, NodeId];
    for (const [id, r] of [[small, 20], [large, 40]] as const) {
      expect(stampOf(s, id).settings).toEqual(stampOf(s, stampId).settings);
      expect(stampOf(s, id).artwork.silhouette).toEqual([square(r)]);
      const { cutterIds, handleIds } = setPartsOf(s.project, id);
      expect(cutterIds).toHaveLength(1);
      expect((s.project.nodes[cutterIds[0]!] as CutterNode).settings).toEqual((s.project.nodes[cutterId!] as CutterNode).settings);
      expect(handleIds).toEqual([]);
      expect(sharedHandleOf(s.project, id)).toBe(handleId);
    }
    expect(Object.values(s.project.nodes).map((n) => n.name)).toEqual(expect.arrayContaining(['Goat small stamp', 'Goat small cutter', 'Goat large stamp', 'Goat large cutter']));
    s.undo();
    expect(JSON.stringify(s.project)).toBe(before);
  });

  it('makes only what the first cookie has, and links an older handle', () => {
    const none = set({ cutter: false, handle: false });
    const [id] = commands.addSetSizes(none.s, none.stampId, [{ name: 'Goat', artwork: art(20) }]) as [NodeId];
    expect(setPartsOf(none.s.project, id)).toEqual({ cutterIds: [], handleIds: [] });
    expect(sharedHandleOf(none.s.project, id)).toBeNull();

    const old = set({ lock: false });
    old.s.transact('Older file', (d) => { delete (d.nodes[old.handleId!] as { stampId?: NodeId }).stampId; });
    const [next] = commands.addSetSizes(old.s, old.stampId, [{ name: 'Goat', artwork: art(20) }]) as [NodeId];
    expect(setPartsOf(old.s.project, old.stampId).handleIds).toEqual([old.handleId]);
    expect(sharedHandleOf(old.s.project, next)).toBe(old.handleId);
  });

  it('stays in its group, keeps names apart and is refused without changing anything', () => {
    const { s, stampId, cutterId, handleId } = set();
    const group = commands.group(s, [stampId, cutterId!, handleId!]);
    const ids = commands.addSetSizes(s, stampId, [{ name: 'Goat', artwork: art(20) }, { name: 'Goat', artwork: art(25) }]);
    expect((s.project.nodes[group] as { childIds: string[] }).childIds).toEqual(expect.arrayContaining(ids));
    const names = Object.values(s.project.nodes).map((n) => n.name);
    expect(new Set(names).size).toBe(names.length);
    const before = JSON.stringify(s.project);
    expect(() => commands.addSetSizes(s, stampId, [])).toThrow();
    expect(() => commands.addSetSizes(s, stampId, [{ name: 'Bad', artwork: { ...art(20), silhouette: [] } }])).toThrow();
    expect(() => commands.addSetSizes(s, cutterId!, [{ name: 'Bad', artwork: art(20) }])).toThrow();
    expect(JSON.stringify(s.project)).toBe(before);
  });
});
