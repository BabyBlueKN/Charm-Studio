import { describe, expect, it } from 'vitest';
import { commands, defaultHandleSettings, createProject, DocumentStore, setPartsOf, type NodeId } from './index';

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
function set() {
  const s = new DocumentStore(createProject('Copy'));
  const made = commands.addCookieSet(s, { name: 'Goat', artwork: { detail: [square(5)], silhouette: [square(20)], source: null } });
  return { s, stampId: made.stampId, cutterId: made.cutterId!, handleId: made.handleId! };
}
const link = (s: DocumentStore, id: NodeId) => (s.project.nodes[id] as { stampId?: NodeId }).stampId;

describe('copying a cookie set', () => {
  it('makes a set of its own: the copied cutter and handle follow the copied stamp', () => {
    const { s, stampId, cutterId, handleId } = set();
    // The order of the selection must not matter.
    const [cutter, handle, stamp] = commands.duplicate(s, [cutterId, handleId, stampId]) as [NodeId, NodeId, NodeId];
    expect(setPartsOf(s.project, stamp)).toEqual({ cutterIds: [cutter], handleIds: [handle] });
    expect(setPartsOf(s.project, stampId)).toEqual({ cutterIds: [cutterId], handleIds: [handleId] });
    s.undo();
    expect(Object.keys(s.project.nodes)).toHaveLength(3);
  });

  it('also inside a copied group', () => {
    const { s, stampId, cutterId, handleId } = set();
    const group = commands.group(s, [stampId, cutterId, handleId])!;
    commands.duplicate(s, [group]);
    const stamp = Object.values(s.project.nodes).find((n) => n.kind === 'stamp' && n.id !== stampId)!;
    const own = setPartsOf(s.project, stamp.id);
    expect(own.cutterIds).toHaveLength(1);
    expect(own.handleIds).toHaveLength(1);
    expect([...own.cutterIds, ...own.handleIds]).not.toContain(cutterId);
    expect(setPartsOf(s.project, stampId)).toEqual({ cutterIds: [cutterId], handleIds: [handleId] });
  });

  it('a cutter copied on its own stays with its stamp', () => {
    const { s, stampId, cutterId } = set();
    expect(link(s, commands.duplicate(s, [cutterId])[0]!)).toBe(stampId);
  });

  it('an older handle without a link is told apart from its copy', () => {
    const { s, stampId, cutterId, handleId } = set();
    s.transact('Older file', (d) => { const h = d.nodes[handleId]!; if (h.kind === 'handle') { h.settings = defaultHandleSettings('V7'); delete h.stampId; } });
    const [stamp, , handle] = commands.duplicate(s, [stampId, cutterId, handleId]) as [NodeId, NodeId, NodeId];
    expect(setPartsOf(s.project, stampId).handleIds).toEqual([handleId]);
    expect(setPartsOf(s.project, stamp).handleIds).toEqual([handle]);
  });
});
