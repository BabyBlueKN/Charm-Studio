/** Beside "Undo" on a part that cannot be made, and on a cookie whose open space is not cut out: a small change that solves it. */
import { useEffect, useState } from 'react';
import type { StampNode } from '@charm-studio/document';
import { findWayOut, type WayOut } from '../state/wayOut';
import type { WayOutGoal } from './partNotices';

export function WayOutButton({ stamp, goal }: { stamp: StampNode; goal: WayOutGoal }) {
  const [found, setFound] = useState<{ stamp: StampNode; goal: WayOutGoal; way: WayOut | null } | null>(null);
  useEffect(() => {
    let live = true;
    findWayOut(stamp.id, () => live, goal).catch(() => null).then((way) => { if (live) setFound({ stamp, goal, way }); });
    return () => { live = false; };
  }, [stamp, goal]);
  const way = found?.stamp === stamp && found.goal === goal ? found.way : undefined;
  if (way === null) return null;
  return way ? <><p>{goal === 'opens' ? 'We tried a larger cookie: at that size the open space is cut out.' : 'We tried a small change that works.'}</p><button type="button" className="btn btn-small" data-testid={`way-out-${way.kind}`} onClick={way.apply}>{way.label}</button></>
    : <p role="status" className="hint">Looking for a small change that works…</p>;
}
