/** The part that goes with another, and why there is none. */
import { expect, it, vi } from 'vitest';
import { THREAD_SIZES } from '@charm-studio/defaults';
import { boltOf, nutOf, validateMechanical, type BoltPart, type NutPart } from '@charm-studio/document';
vi.mock('../state/app', async () => { const d = await import('@charm-studio/document'); return { docStore: new d.DocumentStore(d.createProject()), toast: () => undefined }; });
vi.mock('../state/actions', () => ({ freePlace: async () => [0, 0, 0], setSelection: () => undefined }));
import { noPartner, partner } from './parts';

it('says why there is no nut or bolt for numbers of one\'s own, and never offers another size instead', () => {
  const fine: BoltPart = { ...boltOf('M6', 'none'), size: null, wideMm: 2, pitchMm: 0.5, roomMm: 0 };
  expect(validateMechanical(fine)).toBeNull();
  expect(noPartner(fine)).toMatch(/^There is no nut for these numbers\. .*nothing left to hold on to/);
  const wide: NutPart = { ...nutOf('M12', 'hex'), size: null, wideMm: 14, pitchMm: 3, acrossMm: 24 };
  expect([noPartner(wide), partner(wide)]).toEqual([null, expect.objectContaining({ type: 'bolt', wideMm: 14, pitchMm: 3 })]);
  for (const size of THREAD_SIZES) expect([noPartner(boltOf(size, 'hex')), noPartner(nutOf(size, 'hex'))]).toEqual([null, null]);
});
