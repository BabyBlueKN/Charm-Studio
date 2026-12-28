/** How the parts of a design hold on the plate: worked out beside the page, part by part, from the very meshes that are saved. A change stops it. */
import { useEffect, useMemo, useState } from 'react';
import type { Hold } from '@charm-studio/bambu3mf';
import type { Project } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { holdInWorker } from '../export/client';
import { kernel } from '../state/app';

const known = new Map<string, Hold>(), MOST = 200;
/** `ids`: the parts to look at; none while nobody would see it. */
export function useDesignHolds(project: Project, results: ReadonlyMap<string, NodeResult>, ids: readonly string[], current: boolean): ReadonlyMap<string, Hold> {
  const [, again] = useState(0), of = (id: string): string => `${results.get(id)?.meshKey} ${JSON.stringify(project.nodes[id]?.transform)} ${project.nodes[id]?.support ?? 'off'}`, keys = ids.map(of), list = keys.join('|');
  useEffect(() => {
    const todo = ids.filter((id) => !known.has(of(id)));
    if (!todo.length || !current) return;
    let gone = false;
    const soon = setTimeout(async () => {
      for (const id of todo) {
        if (gone) return;
        // Only a remark: without it everything works as before.
        try {
          const [m] = await kernel.exportMeshes(project, [id]);
          if (gone || !m) continue;
          const hold = await holdInWorker({ positions: Float32Array.from(m.positions), indices: Uint32Array.from(m.indices) }, (project.nodes[id]?.support ?? 'off') !== 'off');
          if (known.size >= MOST) known.delete(known.keys().next().value!);
          known.set(of(id), hold);
          if (!gone) again((n) => n + 1);
        } catch { return; }
      }
    }, 400);
    return () => { gone = true; clearTimeout(soon); };
  }, [list, current]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = keys.filter((k) => known.has(k)).length;
  return useMemo(() => new Map(ids.flatMap((id, i) => { const h = known.get(keys[i]!); return h ? [[id, h] as const] : []; })), [list, count]); // eslint-disable-line react-hooks/exhaustive-deps
}
