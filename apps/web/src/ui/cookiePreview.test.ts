import { defaultCutterSettings, stampSettingsForMount } from '@charm-studio/document';
import type { CookiePreviewRegions } from '@charm-studio/kernel/browser';
import { expect, it, vi } from 'vitest';

vi.mock('../state/app', () => ({ kernel: {}, useApp: () => null, viewportRef: { current: null } }));
vi.mock('../printing/printing', () => ({ geometryFor: () => null, usePrinting: () => null }));
const { planNow } = await import('./cookiePreview');

const square = [{ outer: [[0, 0], [9, 0], [9, 9], [0, 9]] as [number, number][], holes: [] }];
const art = { detail: square, silhouette: square }, settings = stampSettingsForMount('deboss', 'none'), cutter = defaultCutterSettings();
const plan: CookiePreviewRegions = { outline: square, top: [], thin: [] };

it('the picture page works on a cutter until it is known, or until it cannot be made', () => {
  expect(planNow(null, art, settings, cutter)).toEqual({ plan: null, working: true });
  expect(planNow({ art, settings, cutter, plan }, art, settings, cutter)).toEqual({ plan, working: false });
  expect(planNow({ art, settings, cutter, plan: null }, art, settings, cutter)).toEqual({ plan: null, working: false });
  // The answer for the picture before is not the one for this picture.
  expect(planNow({ art, settings, cutter, plan }, { ...art }, settings, cutter)).toEqual({ plan: null, working: true });
  // Without a picture there is nothing to wait for.
  expect(planNow(null, null, settings, cutter).working).toBe(false);
  expect(planNow(null, { detail: [], silhouette: [] }, settings, cutter).working).toBe(false);
});
