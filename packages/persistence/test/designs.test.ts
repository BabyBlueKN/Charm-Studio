import 'fake-indexeddb/auto';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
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
    expect(back.link).toEqual(a2.link);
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

  it('copies and deletes, and an open design that was deleted elsewhere is kept again', async () => {
    const l = library();
    const a = await l.keep(box(10), card('A'), null);
    await l.copy(a.link.id, 'A copy');
    const copy = (await l.list()).find((c) => c.name === 'A copy')!;
    expect((await l.open(copy.id))!.project).toMatchObject({ name: 'A copy' });
    await l.remove(a.link.id);
    expect(await l.open(a.link.id)).toBeNull();
    expect((await l.list()).map((c) => c.id)).toEqual([copy.id]);
    expect(await l.keep(box(13), card('A'), a.link)).toMatchObject({ apart: false, link: { id: a.link.id } });
    expect(await l.list()).toHaveLength(2);
  });
});
