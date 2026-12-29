/** Beside "Undo" on a part that cannot be made: a small change with which it can. */
import { useEffect, useState } from 'react';
import type { StampNode } from '@charm-studio/document';
import { findWayOut, type WayOut } from '../state/wayOut';

export function WayOutButton({ stamp }: { stamp: StampNode }) {
  const [found, setFound] = useState<{ stamp: StampNode; way: WayOut | null } | null>(null);
  useEffect(() => {
    let live = true;
    findWayOut(stamp.id, () => live).catch(() => null).then((way) => { if (live) setFound({ stamp, way }); });
    return () => { live = false; };
  }, [stamp]);
  const way = found?.stamp === stamp ? found.way : undefined;
  if (way === null) return null;
  return way ? <><p>We tried a small change that works.</p><button type="button" className="btn btn-small" data-testid={`way-out-${way.kind}`} onClick={way.apply}>{way.label}</button></>
    : <p role="status" className="hint">Looking for a small change that works…</p>;
}
