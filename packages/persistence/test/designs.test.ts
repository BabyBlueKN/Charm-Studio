import 'fake-indexeddb/auto';
import { commands, createProject, DocumentStore, serializeProject, type Project } from '@charm-studio/document';
import { describe, expect, it } from 'vitest';
import { DesignLibrary } from '../src/index';

let n = 0;
const library = () => new DesignLibrary(`designs-${n++}`);
const box = (width: number, name = 'Box'): Project => {
  const s = new DocumentStore(createProject(name));
  commands.addPrimitive(s, 'box', { params: { width } });
  return s.project;
};
const card = (name: string) => ({ name, about: '1 part', picture: null });
const width = (p: Project) => (p.nodes[p.rootIds[0]!] as unknown as { params: { width: number } }).params.width;
const soon = () => new Promise((r) => setTimeout(r, 5));

describe('my designs', () => {
  it('keeps a design once, however often it changes, and lists the newest first', async () => {
    const l = library();
    const a = await l.keep(box(10), card('A'), null);
    await soon();
    await l.keep(box(20), card('B'), null);
    await soon();
    const a2 = await l.keep(box(11), card('A'), a.link);
    expect(a2).toMatchObject({ apart: false, link: { id: a.link.id } });
    expect((await l.list()).map((c) => c.name)).toEqual(['A', 'B']);
    const back = (await l.open(a.link.id))!;
    expect(width(back.project)).toBe(11);
    // What is opened has nothing that its entry does not: it starts at the beginning (`steps.ts`).
    expect(back.link).toEqual({ ...a2.link, step: 0 });
  });

  it('two windows with the same design never overwrite each other', async () => {
    const l = library();
    const first = await l.keep(box(10), card('A'), null);
    await l.keep(box(11), card('A'), first.link);
    const other = await l.keep(box(12), card('A'), first.link); // still at the first version
    expect(other.apart).toBe(true);
    expect((await Promise.all((await l.list()).map(async (c) => width((await l.open(c.id))!.project)))).sort()).toEqual([11, 12]);
  });

  it('keeps the last picture when a new one is not ready', async () => {
    const l = library(), picture = { kind: 'image' as const, url: 'data:image/png;base64,AA==' };
    const a = await l.keep(box(10), { ...card('A'), picture }, null);
    await l.keep(box(11), card('A'), a.link);
    expect((await l.list())[0]!.picture).toEqual(picture);
  });

  it('knows what the folder on the computer has, through changes, copies and a design that went apart', async () => {
    const l = library(), at = async (id: string) => (await l.list()).find((c) => c.id === id);
    const a = (await l.keep(box(10), card('A'), null)).link;
    expect((await at(a.id))!.copied).toBeUndefined();
    await l.setCopied(a.id, a.version);
    const a2 = (await l.keep(box(11), card('A'), a)).link;
    expect(await at(a.id)).toMatchObject({ version: a2.version, copied: a.version });
    // Changes that were not copied yet are neither replaced by the folder's version nor deleted with it.
    const theirs = { ...(await at(a.id))!, version: 'v9', name: 'Theirs' }, text = serializeProject(box(99, 'Theirs'));
    await l.take(theirs, text, a.version);
    await l.removeCopied(a.id);
    expect(width((await l.open(a.id))!.project)).toBe(11);
    await l.copy(a.id, 'A copy');
    expect((await l.list()).find((c) => c.name === 'A copy')!.copied).toBeUndefined();

    expect(await l.moveApart(a, 'old')).toBeNull(); // changed since
    const apart = (await l.moveApart(a2, 'A (from the phone)'))!;
    expect(await at(a.id)).toBeUndefined();
    expect((await at(apart.id))!.copied).toBeUndefined();
    expect((await l.open(apart.id))!.project).toMatchObject({ name: 'A (from the phone)' });
    await l.take(theirs, text, null);
    expect(await at(a.id)).toMatchObject({ name: 'Theirs', version: 'v9', copied: 'v9' });
    await expect(l.take({ ...theirs, version: 'v10' }, 'not a design', 'v9')).rejects.toThrow();
    expect((await at(a.id))!.version).toBe('v9');
    await l.removeCopied(a.id);
    expect(await at(a.id)).toBeUndefined();
  });

  it('a download that comes late does not take the place of what came here since it was asked for', async () => {
    const l = library(), at = async (id: string) => (await l.list()).find((c) => c.id === id), text = (w: number) => serializeProject(box(w));
    const a = (await l.keep(box(10), card('A'), null)).link;
    await l.setCopied(a.id, a.version);
    const theirs = (version: string) => ({ ...card('A'), id: a.id, version, savedAt: '2026-12-28T10:00:00.000Z' });
    // Two windows ask, one after the other; the answer to the first comes last.
    await l.take(theirs('v3'), text(30), a.version);
    await l.take(theirs('v2'), text(20), a.version);
    expect([(await at(a.id))!.version, width((await l.open(a.id))!.project)]).toEqual(['v3', 30]);
    // Nor of one that was not here when it was asked for.
    await l.take(theirs('v2'), text(20), null);
    expect((await at(a.id))!.version).toBe('v3');
    // Deleted here meanwhile: it does not come back.
    await l.removeCopied(a.id);
    await l.take(theirs('v2'), text(20), 'v3');
    expect(await at(a.id)).toBeUndefined();
  });

  it('copies and deletes, and an open design that was deleted elsewhere is kept again', async () => {
    const l = library();
    const a = await l.keep(box(10), card('A'), null);
    await l.copy(a.link.id, 'A copy');
    const copy = (await l.list()).find((c) => c.name === 'A copy')!;
    expect((await l.open(copy.id))!.project).toMatchObject({ name: 'A copy' });
    expect(await l.remove(a.link.id, 'an earlier one')).toBe(false);
    expect(await l.remove(a.link.id, a.link.version)).toBe(true);
    expect(await l.open(a.link.id)).toBeNull();
    expect((await l.list()).map((c) => c.id)).toEqual([copy.id]);
    expect(await l.keep(box(13), card('A'), a.link)).toMatchObject({ apart: false, link: { id: a.link.id } });
    expect(await l.list()).toHaveLength(2);
  });
});
