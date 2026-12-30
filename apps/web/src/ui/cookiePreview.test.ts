import { defaultCutterSettings, stampSettingsForMount } from '@charm-studio/document';
import type { CookiePreviewRegions } from '@charm-studio/kernel/browser';
import { expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ kernel: {}, useApp: () => null, viewportRef: { current: null } }));
vi.mock('../state/actions', () => ({ keepCookieInView: () => undefined }));
vi.mock('../printing/printing', () => ({ geometryFor: () => null, usePrinting: () => null }));
const { planNow } = await import('./cookiePreview');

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
