import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bounds, rect, regionArea, silhouetteCutter, stampBacking, type Region } from '@charm-studio/contours';
import { commands, createProject, type CookieSetOptions, type CutterNode, type StampNode } from '@charm-studio/document';
import { stampParams } from '../../../../packages/kernel/src/occt/stampNodes';

vi.mock('@charm-studio/kernel/browser', () => ({ KernelClient: class { update() {} whenIdle() { return Promise.resolve(true); } } }));
const { docStore } = await import('./app');
const { canMakeSeparate, makeSeparateCookies } = await import('./cookiesApart');

/** Two cookies 3 mm apart, each with a frame and an eye, and a heart floating above the right one. */
const body = (x: number): Region[] => [rect(x, -14, x + 28, 14)];
const eye = (x: number): Region[] => [rect(x + 10, -3, x + 16, 3)];
const heart = [rect(20, 16, 25, 20)];
const art = { detail: [...eye(-29.5), ...eye(1.5), ...heart], silhouette: [...body(-29.5), ...body(1.5), ...heart], source: null };
const add = (more: Partial<CookieSetOptions> = {}) => commands.addCookieSet(docStore, { name: 'Bears', artwork: art, ...more });
const stamps = () => Object.values(docStore.project.nodes).filter((n): n is StampNode => n.kind === 'stamp');
const cutters = () => Object.values(docStore.project.nodes).filter((n): n is CutterNode => n.kind === 'cutter');
const area = (rs: Region[]) => rs.reduce((a, g) => a + Math.abs(regionArea(g)), 0);

beforeEach(() => { docStore.load(createProject()); });

describe('separate cookies', () => {
  it('each cookie gets its own stamp, cutter and handle, at its own size, in one undo step', () => {
    const { stampId, cutterId } = add({ cutterSettings: { heightMm: 25 } }), before = docStore.project;
    expect(canMakeSeparate(before, stamps()[0]!)).toBe(true);
    makeSeparateCookies(stampId);
    expect(stamps().map((s) => s.name)).toEqual(['Bears stamp', 'Bears stamp 2']);
    expect(cutters().map((c) => [c.stampId, c.settings.heightMm])).toEqual(stamps().map((s) => [s.id, 25]));
    expect(cutters()[0]!.id).toBe(cutterId);
    expect(Object.values(docStore.project.nodes).filter((n) => n.kind === 'handle').map((h) => h.stampId)).toEqual(stamps().map((s) => s.id));
    const [left, right] = stamps() as [StampNode, StampNode];
    expect([left.artwork.detail.length, right.artwork.detail.length]).toEqual([1, 2]);
    expect(area(left.artwork.silhouette)).toBeCloseTo(28 * 28, 3);
    expect(area(right.artwork.silhouette)).toBeCloseTo(28 * 28 + 20, 3);
    const b = bounds(left.artwork.silhouette)!;
    [b.min[0] + b.max[0], b.min[1] + b.max[1]].forEach((v) => expect(v).toBeCloseTo(0, 6));
    expect(right.transform.position[1]).toBeLessThan(left.transform.position[1] - 30);
    // Each has one plate and one cutter, and none can be taken apart again.
    for (const [i, s] of [left, right].entries()) {
      expect(silhouetteCutter(stampBacking(s.artwork.detail, s.artwork.silhouette, stampParams(s.settings, s.artwork)), cutters()[i]!.settings).solids).toHaveLength(1);
      expect(canMakeSeparate(docStore.project, s)).toBe(false);
    }
    docStore.undo();
    expect(docStore.project.nodes).toEqual(before.nodes);
    expect(docStore.project.rootIds).toEqual(before.rootIds);
  });

  it('is not offered for words, a stamp of a fixed shape, one cookie, or anything locked', () => {
    const no = (more: Partial<CookieSetOptions>) => { docStore.load(createProject()); add(more); return canMakeSeparate(docStore.project, stamps()[0]!); };
    expect(no({})).toBe(true);
    expect(no({ backing: { shape: 'circle' } })).toBe(false);
    expect(no({ artwork: { ...art, detail: eye(0), silhouette: body(-5) } })).toBe(false);
    docStore.load(createProject());
    const { cutterId } = add();
    docStore.transact('Lock', (d) => { d.nodes[cutterId!]!.locked = true; });
    expect(canMakeSeparate(docStore.project, stamps()[0]!)).toBe(false);
  });
});
