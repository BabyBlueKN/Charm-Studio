import { bounds, silhouetteCutter, type Region } from '@charm-studio/contours';
import type { CutterNode, StampNode } from '@charm-studio/document';
import { backingOf } from '../../state/stampOutline';
import type { Drawing } from './estimate';

// Follow buildCutterNode's backing and bore, in local mm, before plate placement.
self.onmessage = ({ data: { stamp, cutter } }: MessageEvent<{ stamp: StampNode; cutter: CutterNode }>) => {
  const { artwork: art, settings: s } = stamp;
  const { inner } = silhouetteCutter(backingOf(stamp), cutter.settings);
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
