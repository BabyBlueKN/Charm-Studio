/** Another way up for parts of several colors that saves changes, for a full estimate of each (W-70d): found in the worker that holds the parts. */
import { useEffect, useState } from 'react';
import type { Turn } from '@charm-studio/bambu3mf';
import { lessChangingDefaults } from '@charm-studio/defaults';
import { figureFewerInWorker } from '../export/client';
import { layOf, useModel } from '../split/model';

/** `part`: its place among the held ones. `down`: which side of the part lies on the plate then, in the part as it was cut. */
export interface PartUp { key: string; part: number; turn: Turn; down: [number, number, number] }
/** Parts turned at once: printed together, one that stays as it is keeps changing on every layer. `id`: for the list of costs. */
export interface WayUp { id: string; parts: readonly PartUp[] }
const NONE: readonly WayUp[] = [];

/** `held`: the parts under `key`, by their keys. Empty while nothing is known, or when no way saves enough changes. */
export function useWaysUp({ on, key, held, layerMm }: { on: boolean; key: string | null; held: readonly string[]; layerMm: number }): readonly WayUp[] {
  const [found, setFound] = useState<{ of: string; list: readonly WayUp[] }>({ of: '', list: NONE }), asked = on && key && held.length ? `${key} ${layerMm} ${held.join()}` : '';
  useEffect(() => {
    if (!asked) return;
    let gone = false;
    const s = useModel.getState(), lays = held.map((k) => (s.lay.on ? layOf(s, k) : null));
    void figureFewerInWorker(key!, layerMm, held.map((_, i) => i)).then((ways) => {
      if (gone || !ways) return;
      const list = ways.flatMap((w, part): (PartUp & { less: number })[] => {
        const t = lays[part]?.turn;
        // One that leans on support of ours stays so: turned, it would get the slicer's again.
        if (!w || (s.lay.on && !t) || s.lay.tilt?.[held[part]!]) return [];
        // From how it lies to how it was cut.
        const down = (t ? [0, 1, 2].map((k) => t.reduce((n, row, j) => n + row[k]! * w.down[j]!, 0)) : [...w.down]) as [number, number, number], long = Math.hypot(...down);
        return [{ key: held[part]!, part, turn: w.turn, down: down.map((v) => v / long) as typeof down, less: w.now - w.then }];
      }).sort((a, b) => b.less - a.less);
      setFound({ of: asked, list: [...(list.length > 1 ? [{ id: 'all', parts: list }] : []), ...list.map((p) => ({ id: String(p.part), parts: [p] }))].slice(0, lessChangingDefaults.turns) });
    }).catch(() => { /* No hint then; the page says itself when the plates cannot be made. */ });
    return () => { gone = true; };
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  return found.of === asked ? found.list : NONE;
}
