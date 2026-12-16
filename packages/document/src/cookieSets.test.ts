import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, setPartsOf, sharedCutterOf, sharedHandleOf } from './index';

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
const pill = { shape: 'pill' as const, sizing: 'manual' as const, widthMm: 60, heightMm: 30 };
const named = (name: string, r = 5) => ({ name, artwork: { detail: [square(r)], silhouette: [square(r)], source: null }, backing: pill });
const kinds = (s: DocumentStore) => s.project.rootIds.map((id) => s.project.nodes[id]!.kind);

describe('several cookies at once', () => {
  it('a glued handle is never shared: each name gets its own', () => {
    const s = new DocumentStore(createProject('Names'));
    const ids = commands.addCookieSets(s, [named('Mia'), named('Leo'), named('Bo')], { cutter: true, handle: true });
    expect(kinds(s)).toEqual(['stamp', 'cutter', 'handle', 'stamp', 'handle', 'stamp', 'handle']);
    for (const { stampId, handleId } of ids) {
      expect(setPartsOf(s.project, stampId).handleIds).toEqual([handleId]);
      expect(sharedHandleOf(s.project, stampId)).toBeNull();
    }
    // A stamp whose handle is deleted does not borrow the neighbour's.
    commands.setSetParts(s, ids[1]!.stampId, { handle: false });
    commands.setSetParts(s, ids[1]!.stampId, { handle: true });
    expect(setPartsOf(s.project, ids[1]!.stampId).handleIds).toHaveLength(1);
  });

  it('a push-on handle: one stamp per name with one cutter and one handle, in one undo step', () => {
    const s = new DocumentStore(createProject('Names'));
    const ids = commands.addCookieSets(s, [named('Mia'), named('Leo', 6), named('Mia')].map((x) => ({ ...x, lock: false })), { cutter: true, handle: true });
    expect(kinds(s)).toEqual(['stamp', 'cutter', 'handle', 'stamp', 'stamp']);
    expect(new Set(s.project.rootIds.map((id) => s.project.nodes[id]!.name)).size).toBe(5);
    for (const { stampId } of ids.slice(1)) {
      const n = s.project.nodes[stampId]!;
      expect(n.kind === 'stamp' && n.settings.recess.enabled).toBe(true);
      expect(sharedHandleOf(s.project, stampId)).toBe(ids[0]!.handleId);
      expect(sharedCutterOf(s.project, stampId)).toBe(ids[0]!.cutterId);
    }
    // The first has its own.
    expect(sharedHandleOf(s.project, ids[0]!.stampId)).toBeNull();
    expect(sharedCutterOf(s.project, ids[0]!.stampId)).toBeNull();
    s.undo();
    expect(s.project.rootIds).toEqual([]);
  });

  it('refuses one cutter for stamps of different shapes or sizes, and changes nothing', () => {
    const s = new DocumentStore(createProject('Names'));
    const other = { ...named('Leo'), backing: { ...pill, widthMm: 61 } };
    expect(() => commands.addCookieSets(s, [named('Mia'), other], { cutter: true })).toThrow(/same shape and size/);
    expect(() => commands.addCookieSets(s, [named('Mia'), { ...named('Leo'), backing: { shape: 'auto' } }], { cutter: true })).toThrow(/same shape and size/);
    expect(s.project.rootIds).toEqual([]);
  });

  it('a stamp that shares a handle gets its own cutter without a second handle', () => {
    const s = new DocumentStore(createProject('Names'));
    const leo = commands.addCookieSets(s, [named('Mia'), named('Leo')].map((x) => ({ ...x, lock: false })), { cutter: true, handle: true })[1]!.stampId;
    commands.setSetParts(s, leo, { cutter: true });
    expect(setPartsOf(s.project, leo)).toMatchObject({ cutterIds: [expect.any(String)], handleIds: [] });
    // Switched on by name, it gets its own.
    commands.setSetParts(s, leo, { handle: true });
    expect(setPartsOf(s.project, leo).handleIds).toHaveLength(1);
  });

  it('no hole means no place for a handle in any stamp', () => {
    const s = new DocumentStore(createProject('Names'));
    const ids = commands.addCookieSets(s, [named('Mia'), named('Leo')].map((x) => ({ ...x, handle: false, hole: false })), { cutter: true, handle: true });
    for (const { stampId } of ids) {
      const n = s.project.nodes[stampId]!;
      expect(n.kind === 'stamp' && n.settings.recess.enabled).toBe(false);
      expect(sharedHandleOf(s.project, stampId)).toBeNull();
    }
  });
});
