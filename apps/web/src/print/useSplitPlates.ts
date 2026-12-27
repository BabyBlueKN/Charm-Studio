/** The plates of the split model in view, as the file would have them. Worked out beside the page, again after every change. */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { BambuCatalog } from '@charm-studio/catalog';
import { dropFigureInWorker, figureLookInWorker } from '../export/client';
import type { CradleSaid, TinyColour, Hold } from '@charm-studio/bambu3mf';
import type { FigureLook } from '../export/shownPart';
import type { InkPlan } from '../printing/spools';
import { usePiecesOf, type PiecePlaces } from '../printing/purgePlaces';
import { splitJob, splitSubject, useInks } from '../split/inkChoice';
import { orderOf, partsToPrint, useModel } from '../split/model';
import { plateOf, useOrder, usePieceShape, useSplitPrinter, useSplitWay } from '../split/plates';
import { useOwnOf } from '../printing/ownPrint';
import { shownPiece, shownPost, type PlatesShown } from './plates';

interface Look { of: readonly unknown[]; /** The parts by their keys, and the name the worker keeps them under: as long as `basis` is the same. */ basis: readonly unknown[]; key: string; keys: readonly string[]; hexes: readonly string[]; look: FigureLook; /** How many parts bring support of their own, or a brim. */ own: number }
/** Kept while the page is open, so that coming back shows it at once. */
const useLook = create<{ last: Look | null; working: boolean }>(() => ({ last: null, working: false }));
useModel.subscribe((s, was) => { if (s.phase !== was.phase && s.phase !== 'open') { useLook.setState({ last: null }); dropFigureInWorker(); } });
let looks = 0;
const NO_KEYS: readonly string[] = [], NO_NUMBERS: readonly number[] = [], NO_HOLDS: readonly Hold[] = [], NO_CRADLES: readonly CradleSaid[] = [], NO_TINY: readonly TinyColour[][] = [];
const same = (a: readonly unknown[], b: readonly unknown[] | undefined): boolean => !!b && a.length === b.length && a.every((v, i) => v === b[i]);

export function useSplitPlates(catalog: BambuCatalog | null, plan: readonly InkPlan[] | null): { shown: PlatesShown | null; problem: string | null; working: boolean; own: number; /** What the figures of other ways to print it are worked out from, once it is there. */ basis: readonly unknown[]; key: string | null; places: PiecePlaces; /** The parts by their keys, in the order of the plates. */ keys: readonly string[]; /** Those with a thin post beside them. */ posts: readonly string[]; /** How each part holds on the plate, in the order of the keys. */ holds: readonly Hold[]; /** Support of our own for each. */ cradles: readonly CradleSaid[]; tiny: readonly TinyColour[][]; /** Of each filament of the file, its number among those of the job, from 1; and whether a roll outside feeds the second nozzle. */ given: readonly number[]; outside: boolean } {
  const { now, pegs, hollow, lay, names, phase, health, id } = useModel(), { left, painted, noSupport, most } = useInks(), printer = useSplitPrinter((s) => s.id), order = useOrder((s) => s.order), piece = usePieceShape((s) => s.shape), way = useSplitWay(), changes = useOwnOf(splitSubject(id)), places = usePiecesOf(splitSubject(id)), { last, working } = useLook();
  const basis = [now, pegs, hollow, lay, names, plan, left, noSupport, most, printer, way.nozzleMm, way.bedType, changes], of = [...basis, painted, order, piece, way, places], fresh = same(of, last?.of);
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
      const was = useLook.getState().last, hexes = job.filaments.map((f) => f.hex);
      let look: FigureLook | null = null, own = 0, keys: readonly string[] = [], key = '';
      try {
        const way = (): Parameters<typeof figureLookInWorker>[0] => ({ title: '', key, plain: !job.painted, catalog, printerId: job.printerId, filaments: job.filaments, spots: keys.map((k) => job.pieceAt?.[k]), ...orderOf(job) });
        // Only another order or profile: the parts are still there.
        if (was && same(basis, was.basis) && was.look.ok) {
          ({ own, keys, key } = was);
          look = await figureLookInWorker(way());
        }
        if (!look && !gone) {
          // The plates look the same however the support holds.
          const r = await partsToPrint({ ...job, painted: true, touch: false, touchSeen: false }, () => gone);
          if (!r || gone) return;
          own = r.list.filter((l) => l.held || l.brimMm).length;
          keys = r.list.map((l) => l.key);
          key = String(++looks);
          look = await figureLookInWorker({ ...way(), parts: r.parts.map(({ pieceAt: _, ...p }) => p) });
        }
      } catch (e) {
        look = { ok: false, issues: [{ severity: 'error', message: e instanceof Error ? e.message : String(e) }] };
      }
      if (!gone && look) useLook.setState({ last: { of, basis, key, keys, hexes, look, own }, working: false });
    }, 250);
    return () => { gone = true; clearTimeout(soon); useLook.setState({ working: false }); };
  }, [...of, catalog, phase, health, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = last?.look, plate = plateOf(catalog, printer), shown = useMemo((): PlatesShown | null => look?.ok ? {
    widthMm: plate.widthMm, depthMm: plate.depthMm, ...(look.headMm && { headMm: look.headMm }),
    plates: look.plates.map((filaments, k) => ({
      key: String(k), plate: k + 1, name: `Plate ${k + 1}`, filaments: filaments.length, uses: filaments, outside: look.outside?.[k] ?? null,
      parts: look.parts.flatMap((p, i) => (p.plate === k ? [{ id: String(i), name: p.name, shape: p.shape, tint: p.tint, ...(p.hidden && { hidden: p.hidden }), ...(!!look.holds[i]?.has.brimMm && !look.holds[i].has.foot && { ringMm: look.holds[i].has.brimMm }), at: [p.by[0], p.by[1], lowest(p.shape.positions) + (look.cradles[i]?.made?.liftMm ?? 0)] as [number, number, number] }] : [])),
      ...(look.feet.some((b) => b.plate === k) && { feet: look.feet.filter((b) => b.plate === k).map((b) => shownPost(b, last!.keys[b.part] ?? String(b.part), look.parts[b.part]!.name, last!.hexes)) }),
      ...(look.posts.some((b) => b.plate === k) && { posts: look.posts.filter((b) => b.plate === k).map((b) => shownPost(b, last!.keys[b.part] ?? String(b.part), look.parts[b.part]!.name, last!.hexes)) }),
      ...(look.blocks.some((b) => b.plate === k) && { pieces: look.blocks.filter((b) => b.plate === k).map((b) => { const id = last!.keys[b.part] ?? String(b.part); return shownPiece(b, id, look.parts[b.part]!.name, last!.hexes, !!places[id]); }) }),
    })),
  } : null, [look, plate.widthMm, plate.depthMm]); // eslint-disable-line react-hooks/exhaustive-deps
  const posts = useMemo(() => (look?.ok ? look.posts.map((b) => last!.keys[b.part] ?? String(b.part)) : NO_KEYS), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  return { shown, problem: fresh && look && !look.ok ? look.issues.find((i) => i.severity === 'error')?.message ?? 'The plates could not be laid out.' : null, working: working || !fresh, own: last?.own ?? 0, basis, places, keys: last?.keys ?? NO_KEYS, posts, holds: look?.ok ? look.holds : NO_HOLDS, cradles: look?.ok ? look.cradles : NO_CRADLES, tiny: look?.ok ? look.tiny : NO_TINY, given: look?.ok ? look.given : NO_NUMBERS, outside: !!look?.ok && !!look.outside, key: fresh && look?.ok ? last!.key : null };
}
/** Parts lie on the plate, whatever height they were given at. */
function lowest(p: Float32Array): number {
  let z = Infinity;
  for (let i = 2; i < p.length; i += 3) if (p[i]! < z) z = p[i]!;
  return Number.isFinite(z) ? -z : 0;
}
