import { defaultCutterSettings, stampSettingsForMount } from '@charm-studio/document';
import type { CookiePreviewRegions } from '@charm-studio/kernel/browser';
import { expect, it, vi } from 'vitest';
import type { Impression } from './cookiePreview';

vi.mock('../state/app', () => ({ kernel: {}, useApp: () => null, viewportRef: { current: null } }));
vi.mock('../state/actions', () => ({ keepCookieInView: () => undefined }));
vi.mock('../printing/printing', () => ({ geometryFor: () => null, usePrinting: () => null }));
const { impressionOf, planNow } = await import('./cookiePreview');

const square = [{ outer: [[0, 0], [9, 0], [9, 9], [0, 9]] as [number, number][], holes: [] }];
const art = { detail: square, silhouette: square }, settings = stampSettingsForMount('deboss', 'none'), cutter = defaultCutterSettings();
const plan: CookiePreviewRegions = { outline: square, top: [], thin: [] };

it('the picture page works on a cutter until it is known, or until it cannot be made', () => {
  expect(planNow(null, art, settings, cutter, true)).toEqual({ plan: null, working: true });
  expect(planNow({ art, settings, cutter, withCutter: true, plan }, art, settings, cutter, true)).toEqual({ plan, working: false });
  expect(planNow({ art, settings, cutter, withCutter: true, plan: null }, art, settings, cutter, true)).toEqual({ plan: null, working: false });
  // The answer for the picture before is not the one for this picture.
  expect(planNow({ art, settings, cutter, withCutter: true, plan }, { ...art }, settings, cutter, true)).toEqual({ plan: null, working: true });
  // Nor is the outline alone the answer when the cutter is shown too.
  expect(planNow({ art, settings, cutter, withCutter: false, plan }, art, settings, cutter, true).working).toBe(true);
  // Without a picture there is nothing to wait for.
  expect(planNow(null, null, settings, cutter, true).working).toBe(false);
  expect(planNow(null, { detail: [], silhouette: [] }, settings, cutter, true).working).toBe(false);
});

it('the letters stand there until their cookie is known, and when it cannot be made', () => {
  const ell = [{ outer: [[0, 0], [9, 0], [9, 2], [2, 2], [2, 9], [0, 9]] as [number, number][], holes: [] }], letters = { detail: ell, silhouette: [] };
  const xs = (i: Pick<Impression, 'pressed'>) => i.pressed.flatMap((r) => r.outer.map(([x]) => x));
  // Nothing is known yet: the letters as they are, or turned when the stamp prints them turned.
  const first = impressionOf(null, true, null, letters, settings);
  expect([first.now, first.outline, Math.min(...xs(first)), Math.max(...xs(first))]).toEqual([false, [], 0, 9]);
  const off = { ...settings, mirror: false }, back = impressionOf(null, true, null, letters, off);
  expect([Math.min(...xs(back)), Math.max(...xs(back)) + 0]).toEqual([-9, 0]);
  const mirrored = { ...letters, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], mirror: [true, false, false] } } as unknown as typeof letters;
  expect(Math.max(...xs(impressionOf(null, true, null, mirrored, off)))).toBe(9);
  // The cookie of the picture before stays while the next one is worked out: no flicker. It is not taken for the new one.
  expect(impressionOf(null, true, plan, letters, settings)).toEqual({ outline: square, pressed: square, now: false });
  expect(impressionOf(plan, false, null, letters, settings)).toEqual({ outline: square, pressed: square, now: true });
  // It cannot be made: the letters, for good, and not the cookie of other letters.
  expect(impressionOf(null, false, plan, letters, settings).pressed).toEqual(ell);
  expect(impressionOf(null, true, plan, null, settings).pressed).toEqual([]);
});
