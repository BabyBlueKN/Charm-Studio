/** Trying a change before it is offered: a small cookie has no room for the lock beside the handle, a larger one has. */
import { beforeAll, expect, it } from 'vitest';
import { rect } from '@charm-studio/contours';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { canMake } from '../src/occt/stampNodes';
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
