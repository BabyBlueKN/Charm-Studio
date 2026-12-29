import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { bounds, rect, regionArea, type Region } from '@charm-studio/contours';
import { commands, createProject, defaultTextSpec, type SceneNode, type StampNode } from '@charm-studio/document';

/** The engine of these tests: a cookie can be made when `makes` says so. */
let makes: (s: StampNode) => boolean = () => true;
const tried: StampNode[] = [];
let closedMm2: (s: StampNode) => number = () => 0;
vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class {
  update() {}
  cookiePreview(s: StampNode) { return Promise.resolve({ outline: [], top: [], thin: [], behindMm2: closedMm2(s) }); }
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
const add = (detail: Region[], text: ReturnType<typeof defaultTextSpec> | null = null) => commands.addCookieSet(docStore, { name: 'Bear', artwork: { detail, silhouette: [rect(-20, -12, 20, 12)], source: null, text } }).stampId;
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
  closedMm2 = (s) => (longest(s) > 43 ? 0 : 450);
  const way = (await findWayOut(id, () => true, 'opens'))!;
  expect(way.label).toBe('Make the cookie 20% larger');
  way.apply();
  expect(longest(stamp())).toBeCloseTo(48, 6);
  closedMm2 = () => 450;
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
