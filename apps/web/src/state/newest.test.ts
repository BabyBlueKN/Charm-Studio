import 'fake-indexeddb/auto';
import { commands, createProject, DocumentStore, type Project } from '@charm-studio/document';
import { stepOf, tick, type KeptLink, type RecoveryInfo } from '@charm-studio/persistence';
import { beforeEach, expect, it, vi } from 'vitest';
import { useApp } from './app';
import { designName, designs, entryWith } from './designs';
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
const snapshot = (project: Project, savedAt: string, kept?: KeptLink): RecoveryInfo => ({ project, savedAt, name: project.name, sessionId: 'S', step: stepOf(project), tick: tick(), ...(kept && { kept }) });
/** From before there were steps. */
const old = ({ step: _, tick: __, kept, ...s }: RecoveryInfo): RecoveryInfo => ({ ...s, ...(kept && { kept: { id: kept.id, version: kept.version } }) });
const keep = async (p: Project, link: KeptLink | null = null) => (await designs.keep(p, { name: p.name, about: '', picture: null }, link)).link;
const widths = async () => (await Promise.all((await designs.list()).map(async (c) => wide((await designs.open(c.id))!.project)))).sort((a, b) => a! - b!);
const row = (id: string | null, when: string, more: Partial<Saved['tabs'][number]> = {}): Saved => ({ session: 'S', active: 0, at: when, tick: tick(), tabs: [{ id, name: 'Toy', spaces: ['editor'], ...more }], last: {} });

beforeEach(async () => {
  for (const c of await designs.list()) await designs.remove(c.id, c.version);
  useApp.setState({ toasts: [] });
});

it.each([1000, -1000])('a snapshot with a later change is opened, whatever the clock says (%i ms)', async (ms) => {
  const p = design(10), link = await keep(p), got = await newest(snapshot(design(20, p), at(ms), link));
  expect([wide(got.project), got.kept, got.safe]).toEqual([20, link, false]);
  expect(await widths()).toEqual([10]);
});
it.each([1000, -1000])('My designs is opened when it has a later change than the snapshot, whatever the clock says (%i ms)', async (ms) => {
  const p = design(10), s = snapshot(p, at(ms)), link = await keep(design(30, p), await keep(p)), got = await newest({ ...s, kept: link });
  expect([wide(got.project), got.kept?.version, got.safe]).toEqual([30, link.version, true]);
  expect(await widths()).toEqual([30]);
  expect(useApp.getState().toasts).toEqual([]);
});
it.each([1000, -1000])('when another window went on with it and this one too, both are kept and that is said (%i ms)', async (ms) => {
  const p = design(10), link = await keep(p), mine = design(15, p), theirs = await keep(design(40, p), link), got = await newest(snapshot(mine, at(ms), link));
  expect(wide(got.project)).toBe(ms > 0 ? 15 : 40);
  if (ms < 0) expect(got.kept?.version).toBe(theirs.version);
  expect(await widths()).toEqual([15, 40]);
  expect(useApp.getState().toasts).toHaveLength(1);
});
it('when only the other window went on with it, that is opened and nothing is kept twice', async () => {
  const p = design(10), link = await keep(p);
  await keep(design(40, p), link);
  expect(wide((await newest(snapshot(p, at(1000), link))).project)).toBe(40);
  expect(await widths()).toEqual([40]);
  expect(useApp.getState().toasts).toEqual([]);
});
it.each([at(1000), at(-1000), ''])('from before there were steps: when they differ, both are kept (%s)', async (when) => {
  const p = design(10), link = await keep(design(30, p), await keep(p)), got = await newest(old(snapshot(design(12, p), when, link)));
  expect(await widths()).toEqual([12, 30]);
  expect(got.kept).toBeDefined();
  // The next writing is over the entry of what is open.
  await keep(got.project, got.kept);
  expect(await widths()).toEqual([12, 30]);
});
it('when My designs cannot be written, the snapshot is opened and never goes over what is there', async () => {
  const p = design(10), link = await keep(p), mine = design(15, p);
  await keep(design(40, p), link);
  const full = vi.spyOn(designs, 'keep').mockRejectedValue(new Error('full')), got = await newest(snapshot(mine, at(1000), link));
  full.mockRestore();
  expect(wide(got.project)).toBe(15);
  await keep(got.project, got.kept);
  expect(await widths()).toEqual([15, 40]);
});
it('a design that moved apart just before the page ended is found where it is now, also after a second move', async () => {
  const p = design(10), link = await keep(p), s = snapshot(p, at(0), link), moved = (await designs.moveApart(link, 'Toy (phone)'))!;
  // The entry it was has something else now, from the other device.
  await keep(design(40, p), link);
  expect([wide((await newest(s)).project), (await newest(s)).kept?.id]).toEqual([10, moved.id]);
  const again = (await designs.moveApart(moved, 'Toy (phone 2)'))!;
  expect((await newest(s)).kept?.id).toBe(again.id);
  expect(await widths()).toEqual([10, 40]);
});
it('a design whose page ended right after its first keeping is not kept twice', async () => {
  const p = design(10), link = await keep(p), got = await newest(snapshot(p, at(0)));
  expect(got.kept?.id).toBe(link.id);
  expect(got.safe).toBe(true);
});
it('a snapshot whose design is not in My designs is opened as it is', async () => {
  const p = design(10);
  expect(wide((await newest(snapshot(p, at(-1000), { id: 'gone', version: 'v', step: 0 }))).project)).toBe(10);
  expect(wide((await newest(snapshot(p, at(-1000)))).project)).toBe(10);
});
it('without a snapshot, or with that of the tab before, the design that was on screen is opened, and what is only in the snapshot is kept', async () => {
  const first = design(10), was = await keep(first), link = await keep(design(50));
  const own = snapshot(design(11, first), at(1000), was), late = row(link.id, at(0));
  for (const s of [null, snapshot(first, at(0), was), own]) expect(wide((await onScreenBefore(s, s ? row(link.id, at(0)) : late))?.project)).toBe(50);
  expect(await widths()).toEqual([11, 50]);
});
it('a snapshot from after the tabs were written is what was on screen', async () => {
  const link = await keep(design(50)), late = row(link.id, at(5000)), p = design(10);
  expect(wide((await onScreenBefore(snapshot(p, at(0)), late))?.project)).toBe(10);
});
it('a plate that was empty stays empty, and what is only in the snapshot is kept', async () => {
  const link = await keep(design(50)), p = design(10), own = snapshot(p, at(0));
  expect(await onScreenBefore(own, row(null, at(0), { empty: true }))).toBeNull();
  expect(await widths()).toEqual([10, 50]);
  expect(await onScreenBefore(null, row(link.id, at(0), { empty: true }))).toBeNull();
  expect(await onScreenBefore(null, null)).toBeNull();
});
it('finds a design of several names that was kept under the first of them', async () => {
  const s = new DocumentStore(createProject()), art = [{ outer: [[0, 0], [20, 0], [20, 10], [0, 10]] as [number, number][], holes: [] }];
  for (const name of ['Lily', 'Noah']) commands.addCookieSet(s, { name, artwork: { detail: art, silhouette: art, source: null } });
  expect(designName(s.project)).not.toBe('Lily');
  const { link } = await designs.keep(s.project, { name: 'Lily', about: '', picture: null }, null);
  expect((await entryWith(s.project))?.id).toBe(link.id);
});
