import { bounds, silhouetteCutter, stampBacking, type Region } from '@charm-studio/contours';
import { isBalancedMount, isTwistLock, twistLockSpec, type TwistLockRevision } from '@charm-studio/defaults';
import { stampHandleSize, type CutterNode, type StampNode } from '@charm-studio/document';
import type { Drawing } from './estimate';

// Follow buildCutterNode's backing and bore, in local mm, before plate placement.
self.onmessage = ({ data: { stamp, cutter } }: MessageEvent<{ stamp: StampNode; cutter: CutterNode }>) => {
  const { artwork: art, settings: s } = stamp;
  const seat = s.recess.enabled && isBalancedMount(s.standard)
    ? twistLockSpec(s.standard as TwistLockRevision, stampHandleSize(s)) : null;
  const backing = stampBacking(art.detail, art.silhouette, {
    ...s,
    ...(art.detailHeights && { detailHeights: art.detailHeights }),
    backingShape: s.backing.shape === 'auto' ? null : s.backing,
    recess: s.recess.enabled && !isTwistLock(s.standard) ? { ...s.recess, pin: null } : null,
    recessPose: s.recess.manual && !isBalancedMount(s.standard)
      ? { center: [s.recess.manual.x, s.recess.manual.y], angleDeg: s.recess.manual.angleDeg } : null,
    mount: seat && { circular: true, widthMm: seat.diameter, lengthMm: seat.diameter, depthMm: seat.depth, marginMm: s.recess.marginMm },
  });
  const { inner } = silhouetteCutter(backing, cutter.settings);
  const { min, max } = bounds(inner)!;
  // Reflect the working face once for the cookie. Artwork is already readable by default.
  function path(regions: Region[], reflect: boolean) {
    return regions.flatMap(r => [r.outer, ...r.holes]).map(ring =>
      'M' + ring.map(([x, y]) => [max[0] - (reflect ? -x : x), max[1] - y].join(',')).join('L') + 'Z'
    ).join('');
  }
  self.postMessage({
    width: max[0] - min[0], height: max[1] - min[1],
    edge: path(inner, false), detail: path(art.detail, s.mirror),
  } satisfies Drawing);
};
