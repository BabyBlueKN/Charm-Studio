/** The plates of the split model in view, as the file would have them. Worked out beside the page, again after every change. */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { BambuCatalog } from '@charm-studio/catalog';
import { figureLookInWorker } from '../export/client';
import type { FigureLook } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { splitJob, splitSubject, useInks } from '../split/inkChoice';
import { orderOf, partsToPrint, useModel } from '../split/model';
import { plateOf, useOrder, useSplitPrinter, useSplitWay } from '../split/plates';
import { useOwnOf } from '../printing/ownPrint';
import type { PlatesShown } from './plates';

interface Look { of: readonly unknown[]; look: FigureLook; /** How many parts bring support of their own, or a brim. */ own: number }
/** Kept while the page is open, so that coming back shows it at once. */
const useLook = create<{ last: Look | null; working: boolean }>(() => ({ last: null, working: false }));
useModel.subscribe((s, was) => { if (s.phase !== was.phase && s.phase !== 'open') useLook.setState({ last: null }); });
const same = (a: readonly unknown[], b: readonly unknown[] | undefined): boolean => !!b && a.length === b.length && a.every((v, i) => v === b[i]);

export function useSplitPlates(catalog: BambuCatalog | null, plan: readonly InkPlan[] | null): { shown: PlatesShown | null; problem: string | null; working: boolean; own: number } {
  const { now, pegs, hollow, lay, names, phase, health, id } = useModel(), { left, painted, noSupport, most } = useInks(), printer = useSplitPrinter((s) => s.id), order = useOrder((s) => s.order), way = useSplitWay(), changes = useOwnOf(splitSubject(id)), { last, working } = useLook();
  const of = [now, pegs, hollow, lay, names, plan, left, painted, noSupport, most, printer, order, way, changes], fresh = same(of, last?.of);
  useEffect(() => {
    if (fresh || !catalog || !plan || !printer || phase !== 'open' || !health?.ready) return;
    let gone = false;
    // Several changes in a row are one.
    const soon = setTimeout(async () => {
      useLook.setState({ working: true });
      // Another job first. What follows says itself what it is busy with, so that does not start it again.
      while (!gone && useModel.getState().busy) await new Promise((r) => setTimeout(r, 200));
      const job = gone ? null : splitJob(catalog, plan);
      if (!job) return;
      let look: FigureLook, own = 0;
      try {
        const r = await partsToPrint(job, () => gone);
        if (!r || gone) return;
        own = r.list.filter((l) => l.held || l.brimMm).length;
        look = await figureLookInWorker({ title: '', catalog, printerId: job.printerId, filaments: job.filaments, parts: r.parts, ...orderOf(job) });
      } catch (e) {
        look = { ok: false, issues: [{ severity: 'error', message: e instanceof Error ? e.message : String(e) }] };
      }
      if (!gone) useLook.setState({ last: { of, look, own }, working: false });
    }, 250);
    return () => { gone = true; clearTimeout(soon); useLook.setState({ working: false }); };
  }, [...of, catalog, phase, health, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = last?.look, plate = plateOf(catalog, printer), shown = useMemo((): PlatesShown | null => look?.ok ? {
    widthMm: plate.widthMm, depthMm: plate.depthMm,
    plates: look.plates.map((filaments, k) => ({
      key: String(k), plate: k + 1, name: `Plate ${k + 1}`, filaments: filaments.length,
      parts: look.parts.flatMap((p, i) => (p.plate === k ? [{ id: String(i), name: p.name, shape: p.shape, tint: p.tint, ...(p.hidden && { hidden: p.hidden }), at: [p.by[0], p.by[1], lowest(p.shape.positions)] as [number, number, number] }] : [])),
    })),
  } : null, [look, plate.widthMm, plate.depthMm]);
  return { shown, problem: fresh && look && !look.ok ? look.issues.find((i) => i.severity === 'error')?.message ?? 'The plates could not be laid out.' : null, working: working || !fresh, own: last?.own ?? 0 };
}
/** Parts lie on the plate, whatever height they were given at. */
function lowest(p: Float32Array): number {
  let z = Infinity;
  for (let i = 2; i < p.length; i += 3) if (p[i]! < z) z = p[i]!;
  return Number.isFinite(z) ? -z : 0;
}
