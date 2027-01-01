import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { bounds, difference, rect, regionArea, union, type Region } from '@charm-studio/contours';
import { commands, createProject, defaultTextSpec, type SceneNode, type StampNode } from '@charm-studio/document';

/** The engine of these tests: a cookie can be made when `makes` says so. */
let makes: (s: StampNode) => boolean = () => true;
const tried: StampNode[] = [];
let lost: (s: StampNode) => Region[] = () => [];
vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class {
  update() {}
  cookiePreview(s: StampNode, _: unknown, withCutter?: boolean) { if (!withCutter) throw new Error('The cutting edge was not looked at.'); return Promise.resolve({ outline: [], top: [], thin: [], lost: lost(s) }); }
  canMake(nodes: Record<string, SceneNode>) { const s = Object.values(nodes).find((n) => n.kind === 'stamp') as StampNode; tried.push(s); return Promise.resolve(makes(s)); }
} }));
vi.mock('./artworkSources', async () => {
  const c = await import('./designOps');
  return { designChecks: () => ({
    thinPieces: (d: Parameters<typeof c.thinPieceIds>[0]) => Promise.resolve(c.thinPieceIds(d)),
    fixThin: (d: Parameters<typeof c.thinPieceIds>[0]) => { const design = structuredClone(d), r = c.thickenThinPieces(design); return Promise.resolve({ design, ...r, removedMm2: 0 }); },
  }) };
});
vi.mock('../text/fonts', () => ({ fonts: () => ({ outlines: (_: string, t: { capHeightMm: number }) => Promise.resolve({ regions: [rect(0, 0, 3 * t.capHeightMm, t.capHeightMm)], notes: [] }) }) }));
const { docStore } = await import('./app');
const { findWayOut } = await import('./wayOut');

const longest = (s: StampNode) => { const b = bounds(s.artwork.silhouette)!; return b.max[0] - b.min[0]; };
const area = (rs: Region[]) => rs.reduce((a, g) => a + Math.abs(regionArea(g)), 0);
const stamp = () => Object.values(docStore.project.nodes).find((n): n is StampNode => n.kind === 'stamp')!;
const add = (detail: Region[], text: ReturnType<typeof defaultTextSpec> | null = null, silhouette = [rect(-20, -12, 20, 12)]) => commands.addCookieSet(docStore, { name: 'Bear', artwork: { detail, silhouette, source: null, text } }).stampId;
beforeEach(() => { docStore.load(createProject()); tried.length = 0; });

it('offers the smallest larger cookie that works, tries nothing on the design itself, and is one undo step', async () => {
  const id = add([rect(-8, -3, 8, 3)]), before = docStore.project;
  makes = (s) => longest(s) >= 43;
  const way = (await findWayOut(id, () => true))!;
  expect(way).toMatchObject({ kind: 'larger', label: 'Make the cookie 10% larger' });
  expect(docStore.project).toBe(before);
  way.apply();
  expect(longest(stamp())).toBeCloseTo(44, 6);
  docStore.undo();
  expect(docStore.project.nodes).toEqual(before.nodes);
});

it('a smoother edge comes before a larger cookie, and leaves the picture and the size alone', async () => {
  const id = add([rect(-8, -3, 8, 3)]);
  makes = (s) => area(s.artwork.silhouette) < 40 * 24 - 0.1;
  const way = (await findWayOut(id, () => true))!;
  expect(way.kind).toBe('smoother');
  way.apply();
  expect(longest(stamp())).toBeCloseTo(40, 2);
  expect(area(stamp().artwork.detail)).toBeCloseTo(96, 6);
});

it.each([
  ['a tail', () => union([rect(-20, -12, 20, 12)], [rect(19, -0.45, 32, 0.45)])],
  ['a ring on a thin tail', () => union(union([rect(-20, -12, 20, 12)], [rect(19, -0.45, 32, 0.45)]), [rect(31, -5, 41, 5)])],
  ['an open space behind a narrow neck', () => difference([rect(-20, -12, 20, 12)], [rect(-6, -6, 6, 6), rect(0, -0.45, 21, 0.45)])],
  ['a narrow slit', () => difference([rect(-20, -12, 20, 12)], [rect(0, -0.45, 21, 0.45)])],
])('a smoother edge that would change more than corners is not offered: %s', async (_, shape) => {
  const id = add([rect(-19, -11, -8, 11)], null, shape()), was = area(shape()), wide = longest(stamp());
  // An engine that takes any other edge of the same size.
  makes = (s) => longest(s) > wide + 0.5 || Math.abs(area(s.artwork.silhouette) - was) > 0.1;
  expect((await findWayOut(id, () => true))!.kind).toBe('larger');
});

it('a cutter that several names share: no other size for one of them', async () => {
  const id = add([rect(-8, -3, 8, 3)]), other = add([rect(-8, -3, 8, 3)]);
  docStore.transact('Share', (d) => {
    for (const s of [id, other]) (d.nodes[s] as StampNode).settings.backing = { ...(d.nodes[s] as StampNode).settings.backing, shape: 'circle', sizing: 'manual' };
    for (const c of Object.values(d.nodes)) if (c.kind === 'cutter' && c.stampId === other) delete d.nodes[c.id];
  });
  makes = (s) => longest(s) > 41;
  expect(await findWayOut(id, () => true)).toBeNull();
  expect(await findWayOut(other, () => true)).toBeNull();
});

it('thin lines are made thicker first', async () => {
  const id = add([rect(-8, -0.1, 8, 0.1)]);
  makes = (s) => area(s.artwork.detail) > 5;
  const way = (await findWayOut(id, () => true))!;
  expect(way.label).toBe('Make the thin lines thicker');
  way.apply();
  expect(area(stamp().artwork.detail)).toBeGreaterThan(5);
});

it('open space that is not cut out: the smallest larger cookie that opens it and can be made, nothing else', async () => {
  const id = add([rect(-8, -0.1, 8, 0.1)]);
  makes = (s) => longest(s) > 45;
  lost = (s) => (longest(s) > 43 ? [] : [rect(-10, -10, 10, 10)]);
  const way = (await findWayOut(id, () => true, 'opens'))!;
  expect(way.label).toBe('Make the cookie 20% larger');
  way.apply();
  expect(longest(stamp())).toBeCloseTo(48, 6);
  lost = () => [rect(-10, -10, 10, 10)];
  expect(await findWayOut(id, () => true, 'opens')).toBeNull();
});

it('open space: a small corner that stays closed does not stand in the way, a large space that is still closed does', async () => {
  const id = add([rect(-8, -0.1, 8, 0.1)]), notch = rect(15, 5, 20, 12), space = rect(-13, -5, 9, 5);
  makes = () => true;
  lost = (s) => (longest(s) > 47 ? [notch] : [space, notch]);
  expect((await findWayOut(id, () => true, 'opens'))!.label).toBe('Make the cookie 20% larger');
  // Under 100 mm² of it left at the cutting edge, though its neck is still closed: not opened.
  lost = (s) => (longest(s) > 41 ? [rect(-9, -4, 5, 2)] : [space]);
  expect(await findWayOut(id, () => true, 'opens')).toBeNull();
  // Nothing large is lost now: no reason to change anything.
  lost = () => [notch];
  expect(await findWayOut(id, () => true, 'opens')).toBeNull();
});

it('words stay words: their letters get larger', async () => {
  const id = add([rect(-20, -12, 20, 12)], { ...defaultTextSpec('Mia'), capHeightMm: 10 });
  makes = (s) => s.artwork.text!.capHeightMm > 11.5;
  const way = (await findWayOut(id, () => true))!;
  expect(way.label).toBe('Make the cookie 20% larger');
  way.apply();
  expect(stamp().artwork.text).toMatchObject({ content: 'Mia', capHeightMm: 12 });
});

it('offers nothing when nothing helps, when the reason lies elsewhere, or when something is locked', async () => {
  const id = add([rect(-8, -3, 8, 3)]);
  makes = () => false;
  expect(await findWayOut(id, () => true)).toBeNull();
  expect(tried).toHaveLength(7);
  makes = () => true;
  expect(await findWayOut(id, () => true)).toBeNull();
  makes = (s) => longest(s) > 41;
  docStore.transact('Lock', (d) => { d.nodes[id]!.locked = true; });
  expect(await findWayOut(id, () => true)).toBeNull();
});

it('with Flip picture off the space is compared where the picture has it, also when the picture is not round its middle', async () => {
  const id = add([rect(7, -0.1, 23, 0.1)], null, [rect(5, -12, 45, 12)]);
  commands.setStampSettings(docStore, id, { mirror: false });
  makes = () => true;
  // Places from the left edge of the picture, which is the right edge of the cookie. One size larger a strip of the space is still closed; the next one opens it.
  lost = (s) => {
    const by = longest(s) / 40, left = bounds(s.artwork.silhouette)!.min[0], at = (from: number, to: number, high: number) => [rect(-left - to * by, -high, -left - from * by, high)];
    return by > 1.07 ? [] : by > 1.01 ? at(4, 6, 4) : at(4, 14, 10);
  };
  expect((await findWayOut(id, () => true, 'opens'))!.label).toBe('Make the cookie 10% larger');
});
