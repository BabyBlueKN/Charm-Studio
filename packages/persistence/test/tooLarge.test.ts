/** A design that is too large, and a copy that does not open: neither is passed over in silence, and nothing that was kept goes (brief 73, fault 1). */
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, parseProject, type Project } from '@charm-studio/document';
import { DesignLibrary, ProjectStorage } from '../src/index';

class MemStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}
beforeEach(() => { vi.stubGlobal('localStorage', new MemStorage()); vi.stubGlobal('sessionStorage', new MemStorage()); });
afterEach(() => { vi.unstubAllGlobals(); });

function small(): Project {
  const s = new DocumentStore(createProject('Cat'));
  commands.addPrimitive(s, 'box', { params: { width: 7, depth: 5, height: 5 } });
  return s.project;
}
/** The same design with more in it than a file can have. The parts share their text in memory. */
function tooLarge(p: Project): Project {
  const positions = packed(new Float32Array(24_000_000)), indices = packed(Uint32Array.of(0, 1, 2)), next: Project = { ...p, nodes: { ...p.nodes }, rootIds: [...p.rootIds] };
  for (let i = 0; i < 6; i++) { const n = { ...makePrimitiveNode('box', `Part ${i}`, '#abcdef'), kind: 'mesh' as const, positions, indices }; next.nodes[n.id] = n; next.rootIds.push(n.id); }
  return next;
}
const card = { name: 'Cat', about: '', picture: null };

it('a design that is too large leaves the kept copies as they are, and says so', { timeout: 60_000 }, async () => {
  const s = new ProjectStorage({ sessionId: 'A', dbName: 'large-1' }), lib = new DesignLibrary('large-1d'), p = small(), big = tooLarge(p);
  await s.beginSession();
  expect(await s.saveNow(p)).toBeTruthy();
  const { link } = await lib.keep(p, card, null);
  expect(await s.saveNow(big)).toBeNull();
  expect(s.tooLarge).toMatch(/too large to save/);
  expect(s.unsaved).toBe(true);
  expect(s.backUp(big)).toBe(false);
  await expect(lib.keep(big, card, link)).rejects.toThrow(/too large to save/);
  // The page closes: that does not fail either.
  expect(() => s.endSession(big)).not.toThrow();
  expect((await s.loadAutosave())!.project.rootIds).toHaveLength(1);
  expect((await lib.open(link.id))!.project).toEqual(p);
  // Smaller again: it is stored, and nothing is wrong any more.
  expect(await s.saveNow(small())).toBeTruthy();
  expect(s.tooLarge).toBeNull();
  s.dispose();
});

/** What a window left that is gone, as a newer version of the app would have written it. */
async function leave(name: string, key: string, data: string): Promise<void> {
  const s = new ProjectStorage({ sessionId: 'first', dbName: name });
  await s.beginSession();
  s.dispose();
  const db = await openDB(name);
  await db.put('autosave', { key, savedAt: '2026-12-29T10:00:00.000Z', projectId: 'p1', name: 'Cat', data, clean: false, step: 3, tick: 4 });
  db.close();
}

it.each([['another window', 'gone'], ['this window before its reload', 'B']])('a copy that cannot be opened is told, with why, and can be had as it is: of %s', async (_, key) => {
  const name = `large-2-${key}`, text = '{"format":"charm-studio-project","schemaVersion":9999,"project":{}}';
  await leave(name, key, text);
  const s = new ProjectStorage({ sessionId: 'B', dbName: name });
  expect(await s.beginSession()).toBeNull();
  expect(await s.loadAutosave()).toBeNull();
  expect(await s.leftovers()).toEqual([]);
  const [one, ...more] = s.refused();
  expect(more).toEqual([]);
  expect(one).toMatchObject({ name: 'Cat', savedAt: '2026-12-29T10:00:00.000Z' });
  expect(one!.why).toMatch(/newer version/);
  // The design that is opened now does not take its place, also when it is the same one.
  await s.saveNow({ ...small(), id: 'p1' });
  await s.saveNow({ ...small(), id: 'p2' });
  expect(await s.textOf(one!)).toBe(text);
  // Once it is saved as a file it is not told again, and it is still there.
  await s.toldOf(one!);
  s.dispose();
  const later = new ProjectStorage({ sessionId: 'C', dbName: name });
  await later.beginSession();
  await later.leftovers();
  expect(later.refused()).toEqual([]);
  expect(await later.textOf(one!)).toBe(text);
  later.dispose();
});

it.each([[1], [6]])('the last state of this window, in the small store, does not open: %s changes of the same design do not take it', async (changes) => {
  const name = `large-5-${changes}`, text = '{"format":"charm-studio-project","schemaVersion":9999,"project":{}}', p = { ...small(), id: 'p1' };
  // As a page that closes leaves it, with the name it gives it.
  const first = new ProjectStorage({ sessionId: 'B', dbName: `${name}-first` });
  expect(first.backUp(p)).toBe(true);
  first.dispose();
  const at = localStorage.key(0)!;
  localStorage.setItem(at, JSON.stringify({ key: 'B', savedAt: '2026-12-29T10:00:00.000Z', projectId: 'p1', name: 'Cat', data: text, clean: false, step: 3, tick: 4 }));
  const s = new ProjectStorage({ sessionId: 'B', dbName: name });
  expect([await s.beginSession(), await s.loadAutosave(), await s.leftovers()]).toEqual([null, null, []]);
  const [one, ...more] = s.refused(), doc = new DocumentStore(p);
  expect([one?.name, more]).toEqual(['Cat', []]);
  for (let i = 0; i < changes; i++) commands.addPrimitive(doc, 'box', { params: { width: 9 + i, depth: 5, height: 5 } });
  expect(await s.saveNow(doc.project)).toBeTruthy();
  s.backUp(doc.project);
  expect(await s.textOf(one!)).toBe(text);
  s.dispose();
  // Told again after a reload, once, and the design is there beside it.
  const again = new ProjectStorage({ sessionId: 'B', dbName: name });
  await again.beginSession();
  expect((await again.loadAutosave())!.project.id).toBe('p1');
  await again.leftovers();
  expect(again.refused()).toHaveLength(1);
  expect(await again.textOf(again.refused()[0]!)).toBe(text);
  again.dispose();
});

it('the entry of a design that grew too large under another name is not left without its design', { timeout: 60_000 }, async () => {
  const lib = new DesignLibrary('large-3'), p = small(), { link } = await lib.keep(p, card, null);
  const db = await openDB('large-3');
  // Not readable any more: neither a copy nor moving it may leave half an entry.
  await db.put('data', { id: link.id, text: '{' });
  await expect(lib.copy(link.id, 'Cat 2')).rejects.toThrow();
  await expect(lib.moveApart(link, 'Cat 3')).rejects.toThrow();
  const cards = await lib.list(), data = await db.getAllKeys('data');
  expect(cards.map((c) => c.id)).toEqual([link.id]);
  expect(data).toEqual([link.id]);
  db.close();
  expect(() => parseProject('{')).toThrow();
});

it('a design of more than 127 MB is kept, copied, moved apart and brought back: the database never gets it as one text', { timeout: 120_000 }, async () => {
  const p = small(), n = { ...makePrimitiveNode('box', 'Large', '#abcdef'), kind: 'mesh' as const, positions: packed(new Float32Array(25_999_992).fill(1)), indices: packed(Uint32Array.of(0, 1, 2)) };
  const big: Project = { ...p, nodes: { ...p.nodes, [n.id]: n }, rootIds: [...p.rootIds, n.id] };
  const lib = new DesignLibrary('large-4'), s = new ProjectStorage({ sessionId: 'A', dbName: 'large-4a' });
  const { link } = await lib.keep(big, card, null);
  await lib.copy(link.id, 'Copy');
  const moved = (await lib.moveApart(link, 'Moved'))!;
  await s.beginSession();
  expect(await s.saveNow(big)).toBeTruthy();
  s.dispose();
  for (const [name, store, field] of [['large-4', 'data', 'text'], ['large-4a', 'autosave', 'data']] as const) {
    const db = await openDB(name), all = await db.getAll(store) as Record<string, unknown>[];
    expect(all.length).toBeGreaterThan(0);
    for (const r of all) expect(r[field]).toBeInstanceOf(Blob);
    db.close();
  }
  const same = (q: Project | undefined): boolean => { const m = q?.nodes[n.id]; return m?.kind === 'mesh' && m.positions === n.positions; };
  const names = await lib.list();
  expect(names.map((c) => c.name).sort()).toEqual(['Copy', 'Moved']);
  for (const c of names) expect(same((await lib.open(c.id))?.project)).toBe(true);
  expect(moved.id).not.toBe(link.id);
  const again = new ProjectStorage({ sessionId: 'A', dbName: 'large-4a' });
  expect(same((await again.loadAutosave())?.project)).toBe(true);
  again.dispose();
});
