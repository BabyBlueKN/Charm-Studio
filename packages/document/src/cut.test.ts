/** Cut pieces as documents (W-61): always whole, always of one part, and put back together. The solids are checked in the kernel package. */
import { describe, expect, it } from 'vitest';
import { commands, createProject, cutPieceOfSet, DocumentStore, isPiece, joinDesigns, migrations, parseProject, serializeProject, type CutterNode, type GroupNode, type NodeId, type Project } from './index';

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
const box = { min: [-25, -25, 0] as [number, number, number], max: [25, 25, 8] as [number, number, number] };
function set() {
  const s = new DocumentStore(createProject());
  const ids = commands.addCookieSet(s, { name: 'Goat', handle: false, artwork: { source: null, detail: [square(8)], silhouette: [square(25)] } });
  return { s, stampId: ids.stampId, cutterId: ids.cutterId! };
}
const reads = (s: DocumentStore): Project => parseProject(serializeProject(s.project));
const cutter = (s: DocumentStore, id: NodeId) => s.project.nodes[id] as CutterNode;
const names = (s: DocumentStore) => s.project.rootIds.map((id) => s.project.nodes[id]!.name);

describe('cut pieces', () => {
  it('go as a whole when their part is deleted, never leaving the keeping box behind', () => {
    const { s, stampId, cutterId } = set();
    const [a] = commands.cutStraight(s, cutterId, 0, 0, box);
    // The box of one piece: that piece goes.
    commands.delete(s, [(s.project.nodes[a] as GroupNode).childIds[1]!]);
    expect(names(s)).toEqual(['Goat stamp', 'Goat cutter part 2']);
    // The stamp: the cutter that follows it goes too, and the piece it is in.
    commands.delete(s, [stampId]);
    expect(Object.keys(s.project.nodes)).toEqual([]);
    s.undo();
    expect(names(s)).toEqual(['Goat stamp', 'Goat cutter part 2']);
    reads(s);
  });

  it('hand what follows the stamp to the other piece, and take it along with the last one', () => {
    const { s, stampId, cutterId } = set();
    const [a, b] = commands.cutStraight(s, stampId, 0, 0, box);
    commands.delete(s, [a]);
    expect(cutter(s, cutterId).stampId).toBe((s.project.nodes[b] as GroupNode).childIds[0]);
    commands.delete(s, [b]);
    expect(s.project.rootIds).toEqual([]);
  });

  it('are put back together from either piece, with what follows it, also after a second cut', () => {
    for (const k of [0, 1] as const) {
      const { s, stampId, cutterId } = set();
      const before = s.project.nodes[stampId]!;
      const pieces = commands.cutStraight(s, stampId, 0, 5, box);
      const [part] = commands.ungroup(s, [pieces[k]]);
      const now = s.project.nodes[part!]!;
      expect(now).toEqual({ ...before, id: part, transform: now.transform });
      now.transform.position.forEach((v, i) => expect(v).toBeCloseTo(before.transform.position[i]!, 9));
      expect(cutter(s, cutterId).stampId).toBe(part);
      expect(Object.keys(s.project.nodes)).toHaveLength(2);
      reads(s);
    }
    const { s, stampId, cutterId } = set();
    const [a, b] = commands.cutStraight(s, stampId, 0, 5, box);
    const [c, d] = commands.cutStraight(s, b, 1, 0, box);
    // One step back: the second cut is undone, the first stays.
    expect(commands.ungroup(new DocumentStore(s.project), [c, d])).toHaveLength(1);
    const [whole] = commands.ungroup(s, [a]);
    expect(Object.keys(s.project.nodes).sort()).toEqual([whole, cutterId].sort());
  });

  it('hold a whole group that is cut, and its stamp keeps its cutter', () => {
    const { s, stampId, cutterId } = set();
    const g = commands.group(s, [stampId, cutterId]);
    const [a, b] = commands.cutStraight(s, g, 0, 0, box);
    expect(isPiece(s.project.nodes[a])).toBe(true);
    commands.delete(s, [a]);
    const follow = Object.values(s.project.nodes).find((n) => n.kind === 'cutter') as CutterNode;
    expect(s.project.nodes[follow.stampId!]?.kind).toBe('stamp');
    commands.ungroup(s, [b]);
    expect(Object.values(s.project.nodes).map((n) => n.kind).sort()).toEqual(['cutter', 'group', 'stamp']);
  });

  it('refuse a change that only one of them would get, and anything put in or taken out', () => {
    const { s, stampId, cutterId } = set();
    const other = commands.addPrimitive(s, 'box');
    const [a] = commands.cutStraight(s, cutterId, 0, 0, box);
    const [part, keep] = (s.project.nodes[a] as GroupNode).childIds as [NodeId, NodeId];
    expect(cutPieceOfSet(s.project, stampId)).toBe(a);
    const before = s.project;
    for (const change of [
      () => commands.setStampSettings(s, stampId, { backingMm: 6 }), () => commands.setCutterSettings(s, part, { heightMm: 20 }),
      () => commands.setSetParts(s, stampId, { cutter: false }), () => commands.setSetParts(s, stampId, { handle: true }), () => commands.resize(s, stampId, [2, 2, 1]),
      () => commands.addSetSizes(s, stampId, [{ name: 'Big', artwork: { text: null, source: null, detail: [square(8)], silhouette: [square(30)] } }]),
      () => commands.reparent(s, other, a), () => commands.reparent(s, part, null), () => commands.duplicate(s, [part]),
      () => commands.group(s, [part, keep]), () => commands.setGroupOp(s, a, 'union'),
    ]) expect(change).toThrow(/cut/);
    expect(commands.setStampDesign(s, stampId, null)[0]?.code).toBe('locked');
    expect(s.project).toBe(before);
  });

  it('never take anything along that the user was not asked about', () => {
    const s = new DocumentStore(createProject());
    const part = commands.addPrimitive(s, 'box'), ball = commands.addPrimitive(s, 'sphere'), third = commands.addPrimitive(s, 'box');
    const [a, b] = commands.cutStraight(s, part, 0, 0, box);
    const g = commands.group(s, [b, ball]);
    const [c, d] = commands.cutStraight(s, g, 1, 0, box);
    const before = s.project, inner = g;
    for (const change of [
      // The other piece is in a cut group with something else; and from inside that group.
      () => commands.ungroup(s, [a]), () => commands.ungroup(s, [b]), () => commands.ungroup(s, [inner]), () => commands.delete(s, [ball]),
      () => commands.duplicate(s, [ball]), () => commands.reparent(s, third, inner), () => commands.reparent(s, ball, null),
    ]) expect(change).toThrow(/cut/);
    expect(s.project).toBe(before);
    // In order it works: the group first, then the part.
    commands.ungroup(s, [d]);
    expect(s.project.nodes[c]).toBeUndefined();
    const [whole] = commands.ungroup(s, [a]);
    expect(Object.values(s.project.nodes).map((n) => n.kind).sort()).toEqual(['group', 'primitive', 'primitive', 'primitive']);
    expect(s.project.rootIds).toContain(whole);
    reads(s);
  });

  it('keep locked parts, also when the part is put back together', () => {
    const { s, cutterId } = set();
    const [a, b] = commands.cutStraight(s, cutterId, 0, 0, box);
    commands.setLocked(s, [(s.project.nodes[b] as GroupNode).childIds[0]!], true);
    expect(() => commands.ungroup(s, [a])).toThrow(/locked/);
  });

  it('copied, belong to the copy', () => {
    const { s, cutterId } = set();
    const [a, b] = commands.cutStraight(s, cutterId, 0, 0, box);
    const [c, d] = commands.duplicate(s, [a, b]) as [NodeId, NodeId];
    const cutOf = (id: NodeId) => (s.project.nodes[id] as GroupNode).cut;
    expect(cutOf(c)).toBe(cutOf(d));
    expect(cutOf(c)).not.toBe(cutOf(a));
    commands.ungroup(s, [c]);
    expect(s.project.nodes[a] && s.project.nodes[b]).toBeTruthy();
    expect(s.project.nodes[d]).toBeUndefined();
    const joined = joinDesigns([s.project, s.project], 'Two');
    expect(new Set(Object.values(joined.nodes).flatMap((n) => (n.kind === 'group' ? [n.cut] : []))).size).toBe(2);
  });

  it('keep a name the file can hold, and a saved design from before has no pieces', () => {
    const { s, cutterId } = set();
    commands.rename(s, cutterId, 'x'.repeat(200));
    commands.cutStraight(s, cutterId, 0, 0, box);
    reads(s);
    expect(migrations[17]!({ a: 1 })).toEqual({ a: 1, schemaVersion: 18 });
  });
});
