/** Trying a change before it is offered: a small cookie has no room for the lock beside the handle, a larger one has. */
import { beforeAll, expect, it } from 'vitest';
import { difference, rect, regionArea } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, type CutterNode, type StampNode } from '@charm-studio/document';
import { buildCutterNode, canMake, cookiePreviewRegions } from '../src/occt/stampNodes';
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

/** A square cookie of 64 mm with a space of 24 mm that opens to the right through a neck, `by` times as large. */
const withSpace = (neckMm: number, by = 1) => {
  const r = (x0: number, y0: number, x1: number, y1: number) => rect(by * x0, by * y0, by * x1, by * y1), store = new DocumentStore(createProject());
  const silhouette = difference([r(-32, -32, 32, 32)], [r(-12, -12, 12, 12), r(0, -neckMm / 2, 40, neckMm / 2)]);
  const { stampId, cutterId } = commands.addCookieSet(store, { name: 'C', hole: false, artwork: { detail: [r(-26, -20, -18, 20)], silhouette, source: null } });
  const { nodes } = store.project, preview = cookiePreviewRegions(nodes[stampId] as StampNode, defaultCutterSettings(), true);
  return { space: Math.round((preview.lost ?? []).reduce((a, g) => a + Math.abs(regionArea(g)), 0)), made: canMake(nodes), said: buildCutterNode(nodes[cutterId!] as CutterNode, nodes).issues.filter((i) => i.severity === 'warning').map((i) => i.code),
    /** The solid face at the cutting edge. */ face: difference(preview.cutter!.edge, preview.outline).reduce((a, g) => a + Math.abs(regionArea(g)), 0) };
};

it('a cookie with an open space behind a narrow neck: larger, the space is cut out, at the cutting edge too', () => {
  const now = withSpace(6.5), larger = [1.05, 1.1, 1.2, 1.3].map((by) => withSpace(6.5, by));
  expect(now.made).toBe(true);
  expect(now.space).toBeGreaterThan(100);
  expect(larger.map((x) => x.made)).toEqual([true, true, true, true]);
  // At 5 and 10% the outline or the cutting edge is still closed there; a thin wall round everything is under 260 mm².
  expect(larger.map((x) => !x.space)).toEqual(larger.map((x) => x.face < 260 && !x.said.length));
  expect(larger.map((x) => !x.space)).toEqual([false, false, false, true]);
}, 60000);

it.each([[4, 'cutter-space-closed'], [5.6, 'cutter-space-closed'], [6.3, 'cutter-space-closed'], [6.9, 'cutter-space-pressed'], [7.3, 'cutter-space-pressed']])('a neck of %f mm in front of a large open space gets one clear warning', (neckMm, code) => {
  expect(withSpace(neckMm).said).toEqual([code]);
}, 60000);
