import 'fake-indexeddb/auto';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import type { KeptLink, RecoveryInfo } from '@charm-studio/persistence';
import { beforeEach, expect, it, vi } from 'vitest';
import { useApp } from './app';
import { designs } from './designs';
import { newest, onScreenBefore } from './newest';
import type { Saved } from './tabs';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} } }));

/** A design with one box this wide; `of`: the same design at another step. */
function design(width: number, of?: Project): Project {
  const s = new DocumentStore(createProject('Toy'));
  commands.addPrimitive(s, 'box', { params: { width } });
  return of ? { ...s.project, id: of.id } : s.project;
}
const wide = (p: Project | undefined) => p && (p.nodes[p.rootIds[0]!] as unknown as { params: { width: number } }).params.width;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
const snapshot = (project: Project, savedAt: string, kept?: KeptLink): RecoveryInfo => ({ project, savedAt, name: project.name, sessionId: 'S', ...(kept && { kept }) });
const keep = async (p: Project, link: KeptLink | null = null) => (await designs.keep(p, { name: p.name, about: '', picture: null }, link)).link;
const widths = async () => (await Promise.all((await designs.list()).map(async (c) => wide((await designs.open(c.id))!.project)))).sort((a, b) => a! - b!);
const row = (id: string | null, when: string, more: Partial<Saved['tabs'][number]> = {}): Saved => ({ session: 'S', active: 0, at: when, tabs: [{ id, name: 'Toy', spaces: ['editor'], ...more }], last: {} });

beforeEach(async () => {
  for (const c of await designs.list()) await designs.remove(c.id);
  useApp.setState({ toasts: [] });
});

it('the snapshot is opened when it is newer than My designs', async () => {
  const p = design(10), link = await keep(p), got = await newest(snapshot(design(20, p), at(1000), link));
  expect([wide(got.project), got.kept]).toEqual([20, link]);
});
it('My designs is opened when it is newer than the snapshot, and stays as it is', async () => {
  const p = design(10), link = await keep(design(30, p), await keep(p)), got = await newest(snapshot(p, at(-1000), link));
  expect([wide(got.project), got.kept]).toEqual([30, link]);
  expect(await widths()).toEqual([30]);
  expect(useApp.getState().toasts).toEqual([]);
});
it('when another window went on with it, the newest is opened, the other is kept too, and that is said', async () => {
  const p = design(10), link = await keep(p), theirs = await keep(design(40, p), link), got = await newest(snapshot(design(15, p), at(-1000), link));
  expect([wide(got.project), got.kept]).toEqual([40, theirs]);
  expect(await widths()).toEqual([15, 40]);
  expect(useApp.getState().toasts).toHaveLength(1);
});
it('a snapshot whose design is not in My designs is opened as it is', async () => {
  const p = design(10);
  expect(wide((await newest(snapshot(p, at(-1000), { id: 'gone', version: 'v' }))).project)).toBe(10);
  expect(wide((await newest(snapshot(p, at(-1000)))).project)).toBe(10);
});
it('without a snapshot, or with that of the tab before, the design that was on screen is opened', async () => {
  const first = design(10), was = await keep(first), link = await keep(design(50)), late = row(link.id, at(0));
  for (const own of [null, snapshot(first, at(-1000), was), snapshot(first, at(-1000))]) expect(wide((await onScreenBefore(own, late))?.project)).toBe(50);
  expect(await widths()).toEqual([10, 50]);
});
it('a snapshot from after the tabs were written is what was on screen', async () => {
  const link = await keep(design(50)), p = design(10);
  expect(wide((await onScreenBefore(snapshot(p, at(1000)), row(link.id, at(0))))?.project)).toBe(10);
  // Rows of an older version of the app do not say when.
  const { at: _, ...old } = row(link.id, '');
  expect(wide((await onScreenBefore(snapshot(p, at(-1000)), old))?.project)).toBe(10);
});
it('a plate that was empty stays empty', async () => {
  const link = await keep(design(50));
  expect(await onScreenBefore(null, row(link.id, at(0), { empty: true }))).toBeNull();
  expect(await onScreenBefore(null, row(null, at(0)))).toBeNull();
  expect(await onScreenBefore(null, null)).toBeNull();
});
