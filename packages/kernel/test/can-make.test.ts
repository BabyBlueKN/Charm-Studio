/** Trying a change before it is offered: a small cookie has no room for the lock beside the handle, a larger one has. */
import { beforeAll, expect, it } from 'vitest';
import { difference, rect } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, type StampNode } from '@charm-studio/document';
import { canMake, cookiePreviewRegions } from '../src/occt/stampNodes';
import { setupOCCT } from './helpers';

beforeAll(setupOCCT);

it('says whether a stamp and its cutter can be made', () => {
  const parts = (w: number, h: number, duoLock: boolean) => {
    const store = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(store, { name: 'Bear', artwork: { detail: [rect(-6, -2, 6, 2)], silhouette: [rect(-w / 2, -h / 2, w / 2, h / 2)], source: null } });
    if (duoLock) commands.setSetParts(store, stampId, { duoLock: true });
    return store.project.nodes;
  };
  expect(canMake(parts(30, 18, true))).toBe(false);
  expect(canMake(parts(30, 18, false))).toBe(true);
  expect(canMake(parts(36, 21.6, true))).toBe(true);
  // A cutter whose stamp is gone cannot be made either.
  expect(canMake(Object.fromEntries(Object.entries(parts(30, 30, false)).filter(([, n]) => n.kind === 'cutter')))).toBe(false);
});

it('a cookie with an open space behind a narrow neck: a little larger, the space is cut out', () => {
  // A square cookie of 64 mm with a space of 24 mm that opens to the right through a neck of 6.5 mm.
  const at = (by: number) => {
    const r = (x0: number, y0: number, x1: number, y1: number) => rect(by * x0, by * y0, by * x1, by * y1), store = new DocumentStore(createProject());
    const silhouette = difference([r(-32, -32, 32, 32)], [r(-12, -12, 12, 12), r(0, -3.25, 40, 3.25)]);
    const { stampId } = commands.addCookieSet(store, { name: 'C', hole: false, artwork: { detail: [r(-26, -20, -18, 20)], silhouette, source: null } });
    return { space: cookiePreviewRegions(store.project.nodes[stampId] as StampNode, defaultCutterSettings()).behindMm2, made: canMake(store.project.nodes) };
  };
  const now = at(1), larger = [1.05, 1.1, 1.2, 1.3].map(at);
  expect(now.made).toBe(true);
  expect(now.space).toBeGreaterThan(100);
  expect(larger.map((x) => x.made)).toEqual([true, true, true, true]);
  expect(larger.map((x) => !x.space)).toEqual([false, true, true, true]);
}, 60000);
