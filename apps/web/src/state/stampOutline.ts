/** The plate of a stamp as the engine builds it, in its own millimetres (buildCutterNode). Plain 2D, so a page or a small worker can work it out without the engine. */
import { stampBacking, type Region } from '@charm-studio/contours';
import { isBalancedMount, isTwistLock, twistLockSpec, type TwistLockRevision } from '@charm-studio/defaults';
import { stampHandleSize, type StampNode } from '@charm-studio/document';

export function backingOf({ artwork: art, settings: s }: Pick<StampNode, 'artwork' | 'settings'>): Region[] {
  const seat = s.recess.enabled && isBalancedMount(s.standard)
    ? twistLockSpec(s.standard as TwistLockRevision, stampHandleSize(s)) : null;
  return stampBacking(art.detail, art.silhouette, {
    ...s,
    ...(art.detailHeights && { detailHeights: art.detailHeights }),
    backingShape: s.backing.shape === 'auto' ? null : s.backing,
    recess: s.recess.enabled && !isTwistLock(s.standard) ? { ...s.recess, pin: null } : null,
    recessPose: s.recess.manual && !isBalancedMount(s.standard)
      ? { center: [s.recess.manual.x, s.recess.manual.y], angleDeg: s.recess.manual.angleDeg } : null,
    mount: seat && { circular: true, widthMm: seat.diameter, lengthMm: seat.diameter, depthMm: seat.depth, marginMm: s.recess.marginMm },
  });
}
