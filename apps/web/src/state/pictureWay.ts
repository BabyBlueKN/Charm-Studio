/**
 * The cookie's preview lies the way round the cookie will read. With "Flip picture" off, or on a stamp that is
 * mirrored itself, that is the other way round than the picture. A page that draws both has to turn one of them.
 */
import { mapRegions, type Region } from '@charm-studio/contours';
import type { StampNode } from '@charm-studio/document';
import type { CookiePreviewRegions } from '@charm-studio/kernel/browser';

type Way = { settings: Pick<StampNode['settings'], 'mirror'>; transform?: StampNode['transform'] };

/** The cookie shows the picture turned: the stamp turns it once, contact once more, and a mirrored part again. */
export const turnsPicture = ({ settings, transform }: Way): boolean => settings.mirror === ((transform?.mirror.filter(Boolean).length ?? 0) % 2 === 1);

export const turned = (rs: readonly Region[]): Region[] => mapRegions([...rs], ([x, y]) => [-x, y], true);

/** The same preview in the direction of the picture, to be drawn round it or compared with it. */
export function planInPicture(plan: CookiePreviewRegions, stamp: Way): CookiePreviewRegions {
  if (!turnsPicture(stamp)) return plan;
  const { outline, top, thin, cutter, lost } = plan;
  return {
    outline: turned(outline), top: turned(top), thin: turned(thin),
    ...(cutter && { cutter: { edge: turned(cutter.edge), lip: turned(cutter.lip) } }),
    ...(lost && { lost: turned(lost) }),
  };
}
