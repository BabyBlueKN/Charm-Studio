import { expect, it, vi } from 'vitest';
import { browserHere, openWindow } from './windows.testing';

it('keeps one design when its tab opens during a rename', async () => {
  browserHere();
  const { tabs, doc, designs, app } = await openWindow();
  const project = doc.createProject('1');
  const { link } = await designs.designs.keep(project, { name: project.name, about: '', picture: null }, null);
  const card = (await designs.designs.list())[0]!;
  await tabs.restoreTabs({ session: '', active: 0, last: {}, tabs: [
    { id: null, name: '', spaces: ['editor'] }, { id: link.id, name: project.name, spaces: ['editor'] },
  ] });
  const key = tabs.tabOfDesign(link.id)!;
  let resume!: () => void;
  vi.spyOn(designs.outside, 'bring').mockImplementationOnce(() => new Promise<void>((resolve) => { resume = resolve; }));
  const rename = tabs.renameDesign(card, '2');
  await tabs.showTab(key);
  expect(designs.openDesignId()).toBe(link.id);
  resume();
  expect(await rename).toBe(true);
  doc.commands.addPrimitive(app.docStore, 'box');
  await designs.keepDesign();
  expect((await designs.designs.list()).map((c) => c.id)).toEqual([link.id]);
  expect((await designs.readDesign(link.id))!.project.name).toBe('2');
});
