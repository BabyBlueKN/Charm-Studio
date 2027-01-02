/** The plates of the split model in view, as the file would have them. Worked out beside the page, again after every change. */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { BambuCatalog } from '@charm-studio/catalog';
import { dropFigureInWorker, figureLookInWorker } from '../export/client';
import type { CradleSaid, TinyColour, Hold, Risk, Stand } from '@charm-studio/bambu3mf';
import type { FigureLook, MoreFilament } from '../export/shownPart';
import { contactOf } from '../printing/contact';
import { useOwned } from '../printing/ownedFilaments';
import { spoolsToPrint, type InkPlan } from '../printing/spools';
import { useLeftOut } from '../printing/printedAlready';
import { usePiecesOf, type PiecePlaces } from '../printing/purgePlaces';
import { useMarksOf } from '../printing/splitMarks';
import type { MarksFit, OnBare } from '../export/partMarks';
import { PEGS, usePlatesOfHand } from '../printing/handPlaces';
import { useAwayOf } from '../printing/colorAway';
import { useFigureSet } from './figureSet';
import { splitJob, splitSubject, useInks, neededOf, useMissing } from '../split/inkChoice';
import { orderOf, partsToPrint, useModel, type PrintJob } from '../split/model';
import { plateOf, useOrder, usePieceShape, useSecondNozzle, useSplitPrinter, useSplitWay, useTowerUse } from '../split/plates';
import type { Over } from './laidNow';
import { useOwnOf } from '../printing/ownPrint';
import { shownPiece, shownPost, type PlatesShown } from './plates';

interface Look { /** What was put by hand comes last. */ of: readonly unknown[]; /** The parts by their keys, and the name the worker keeps them under: as long as `basis` is the same. */ basis: readonly unknown[]; key: string; keys: readonly string[]; hexes: readonly string[]; look: FigureLook; /** How many parts bring support of their own, or a brim. */ own: number; /** Those whose support should only touch them, but would be joined. */ stuck: readonly string[]; /** There are loose pegs. */ loose: boolean; /** Of parts with painted support, whether it still fits; and which parts get none by themselves. */ fits: Readonly<Record<string, MarksFit>>; /** Parts whose own support lost places, as they were below red. */ lost: Readonly<Record<string, OnBare['lost']>>; bare: readonly string[]; /** Which of the held parts are on the plates. */ only: readonly number[] }
/** A job as the export worker is asked for it: the picture, the figures, the shares and the file are all of the same one. `keys`: the parts it holds under `key`, in their order. */
export const wayOf = (job: PrintJob, key: string, keys: readonly string[]) => ({ title: '', key, plain: !job.painted, catalog: job.catalog, printerId: job.printerId, filaments: job.filaments, spots: keys.map((k) => job.pieceAt?.[k]), ...(job.stays && { stays: [...keys, PEGS].map((k) => job.stays![k]) }), ...skipOf(job, keys), ...orderOf(job) });
/** The parts that are left out, by their place among the held ones. The loose pegs come after the parts. */
const skipOf = ({ leave }: PrintJob, keys: readonly string[]): { skip?: number[] } => { const skip = [...keys.flatMap((k, i) => (leave?.keys.includes(k) ? [i] : [])), ...(leave?.pegs ? [keys.length] : [])]; return skip.length ? { skip } : {}; };
/** Kept while the page is open, so that coming back shows it at once. `there`: the key of the parts the worker has now: one figure at a time. */
const useLook = create<{ last: Look | null; working: boolean; there: string }>(() => ({ last: null, working: false, there: '' }));
useModel.subscribe((s, was) => { if (s.phase !== was.phase && s.phase !== 'open') { useLook.setState({ last: null }); dropFigureInWorker(); } });
let looks = 0;
/** So often it is asked again when other work ended it, before the page says so. */
const MOST_TURNS = 10;
const NO_OVER: readonly Over[] = [], NO_KEYS: readonly string[] = [], NO_NUMBERS: readonly number[] = [], NO_FITS: Look['fits'] = {}, NO_LOST: Look['lost'] = {}, NO_HOLDS: readonly Hold[] = [], NO_RISKS: readonly (Risk | null)[] = [], NO_STANDS: readonly (Stand | null)[] = [], NO_CRADLES: readonly CradleSaid[] = [], NO_TINY: readonly TinyColour[][] = [], NO_MORE: readonly MoreFilament[] = [];
const same = (a: readonly unknown[], b: readonly unknown[] | undefined): boolean => !!b && a.length === b.length && a.every((v, i) => v === b[i]);

export function useSplitPlates(catalog: BambuCatalog | null, plan: readonly InkPlan[] | null): { shown: PlatesShown | null; problem: string | null; working: boolean; own: number; /** As the worker laid them, and which of the held parts these are. */ look: Extract<FigureLook, { ok: true }> | null; only: readonly number[]; /** What the figures of other ways to print it are worked out from, once it is there. */ basis: readonly unknown[]; key: string | null; /** The same, also while only the plates are laid anew after a part was put elsewhere: the parts are still there. */ lookKey: string | null; places: PiecePlaces; /** The roll for the contact of the support, as it is at home now. */ roll: string | null; /** The parts that are on the plates by their keys, in the order of `holds`. */ keys: readonly string[]; /** All that are held, as their numbers on the plates go. */ held: readonly string[]; /** There are loose pegs. */ loose: boolean; /** As in `Look`. */ lost: Look['lost']; /** As in `Look`. */ fits: Look['fits']; bare: readonly string[]; /** Filaments that only other figures have. */ more: readonly MoreFilament[]; /** Those with a thin post beside them. */ posts: readonly string[]; /** Places of denser filling over the top of their part. */ over: readonly Over[]; /** How each part holds on the plate, in the order of the keys. */ /** What speaks against each standing while it prints, in the same order. */ risks: readonly (Risk | null)[]; /** Measured for their order. */ stands: readonly (Stand | null)[]; holds: readonly Hold[]; /** Support of our own for each. */ cradles: readonly CradleSaid[]; tiny: readonly TinyColour[][]; /** Of each filament of the file, its number among those of the job, from 1; and whether a roll outside feeds the second nozzle. */ given: readonly number[]; outside: boolean; /** Painted parts are on more plates, as their colours cannot be loaded at once. */ parted: boolean; /** Parts whose support should only touch them, but would be joined: to be asked about. */ stuck: readonly string[]; /** Those whose layers stay even though they should follow the shape. */ even: readonly string[] } {
  const { now, pegs, hollow, lay, names, phase, health, id } = useModel(), { left, painted, noSupport, touch, touchSeen, contact, most } = useInks(), printer = useSplitPrinter((s) => s.id), order = useOrder((s) => s.order), piece = usePieceShape((s) => s.shape), use = useTowerUse((s) => s.use), way = useSplitWay(), partsToo = useSecondNozzle((s) => s.partsToo), changes = useOwnOf(splitSubject(id)), places = usePiecesOf(splitSubject(id)), paints = useMarksOf(splitSubject(id)), away = useAwayOf(splitSubject(id)), aside = useLeftOut(splitSubject(id)), hand = usePlatesOfHand(splitSubject(id)), others = useFigureSet((s) => s.list), { last, working, there } = useLook();
  const none = !!plan && !neededOf(plan, left).length, stuck = useMissing(plan).length > 0 || none, owned = useOwned((o) => o.list), home = useMemo(() => (catalog && plan && neededOf(plan, left).length ? contactOf(contact, owned, spoolsToPrint(plan, left).spools, catalog, printer) : null), [catalog, plan, left, contact, owned, printer]), roll = home && `${home.productId} ${home.colour}`;
  const basis = [now, pegs, hollow, lay, names, plan, left, noSupport, touch, touchSeen, most, printer, partsToo, way.nozzleMm, way.bedType, changes, paints], of = [...basis, roll, painted, order, piece, use, way, places, aside.done, aside.pegs, others, away, hand], fresh = same(of, last?.of) && (!last!.look.ok || last!.key === there), settled = same(of.slice(0, -1), last?.of.slice(0, -1));
  // Changed and changed back while the plates for the change were laid out: they are not shown, but the worker has those parts now, and could tell nothing about these.
  useEffect(() => {
    if (fresh || stuck || !catalog || !plan || !printer || phase !== 'open' || !health?.ready) return;
    let gone = false;
    // Several changes in a row are one.
    const soon = setTimeout(async () => {
      useLook.setState({ working: true });
      // Another job first. What follows says itself what it is busy with, so that does not start it again.
      while (!gone && useModel.getState().busy) await new Promise((r) => setTimeout(r, 200));
      const job = gone ? null : splitJob(catalog, plan);
      if (!job) return;
      const was = useLook.getState().last, hexes = job.filaments.map((f) => f.hex);
      let look: FigureLook | null = null, own = 0, loose = false, fits: Look['fits'] = NO_FITS, lost: Look['lost'] = NO_LOST, bare: readonly string[] = [], keys: readonly string[] = [], stuck: readonly string[] = [], key = '';
      try {
        const way = (): Parameters<typeof figureLookInWorker>[0] => wayOf(job, key, keys);
        // Only another order or profile: the parts are still there.
        if (was && same(basis, was.basis) && was.look.ok) {
          ({ own, keys, stuck, key, loose, fits, lost, bare } = was);
          look = await figureLookInWorker(way());
        }
        if (!look && !gone) {
          // Nothing although it is still wanted: something else, such as saving, needed the same work and ended it. Then again, or the page would wait for ever.
          let r: Awaited<ReturnType<typeof partsToPrint>> = null;
          for (let turn = 0; !gone && !(r = await partsToPrint({ ...job, leave: undefined, stays: undefined, painted: true } as PrintJob, () => gone)); turn++) {
            if (turn === MOST_TURNS) throw new Error('The plates could not be laid out, as other work kept coming between. Change something here to try again.');
            await new Promise((next) => setTimeout(next, 300));
          }
          if (!r || gone) return;
          own = r.list.filter((l) => l.held || l.brimMm).length;
          keys = r.list.map((l) => l.key);
          stuck = r.parts.flatMap((p) => (p.stuck && p.key ? [p.key] : []));
          loose = r.loose;
          fits = r.fits;
          lost = Object.fromEntries(r.list.flatMap((l, i) => (r.parts[i]?.lost ? [[l.key, r.parts[i].lost]] : [])));
          bare = r.list.flatMap((l, i) => (r.parts[i]?.support === false || r.parts[i]?.noSlicer ? [l.key] : []));
          key = String(++looks);
          useLook.setState({ there: key });
          look = await figureLookInWorker({ ...way(), parts: r.parts.map(({ pieceAt: _, ...p }) => p) });
        }
      } catch (e) {
        look = { ok: false, issues: [{ severity: 'error', message: e instanceof Error ? e.message : String(e) }] };
      }
      if (!gone && look) useLook.setState({ last: { of, basis, key, keys, hexes: [...hexes, ...(look.ok ? look.more ?? [] : []).map((f) => f.hex)], look, own, stuck, loose, fits, lost, bare, only: [...keys.map((_, i) => i), ...(loose ? [keys.length] : [])].filter((i) => !skipOf(job, keys).skip?.includes(i)) }, working: false });
    }, 250);
    return () => { gone = true; clearTimeout(soon); useLook.setState({ working: false }); };
  }, [...of, catalog, phase, health, fresh, stuck]); // eslint-disable-line react-hooks/exhaustive-deps
  const look = last?.look, plate = plateOf(catalog, printer), shown = useMemo(() => (look?.ok ? platesOf(look, { keys: last!.keys, hexes: last!.hexes, places, widthMm: plate.widthMm, depthMm: plate.depthMm, only: last!.only }) : null), [look, plate.widthMm, plate.depthMm]); // eslint-disable-line react-hooks/exhaustive-deps
  // Without what is left out, and without the parts of other figures, which come last.
  const keys = useMemo(() => (last ? last.only.flatMap((i) => last.keys[i] ?? []) : NO_KEYS), [last]), mine = <T,>(list: readonly T[]): readonly T[] => (list.length > keys.length ? list.slice(0, keys.length) : list);
  const posts = useMemo(() => (look?.ok ? look.posts.map((b) => last!.keys[last!.only[b.part] ?? -1] ?? String(b.part)) : NO_KEYS), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = useMemo(() => (look?.ok ? (look.over ?? []).flatMap(({ part, ...o }) => { const key = last!.keys[last!.only[part] ?? -1]; return key === undefined ? [] : [{ key, ...o }]; }) : NO_OVER), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  const even = useMemo(() => (look?.ok ? (look.even ?? []).flatMap((i) => last!.keys[last!.only[i] ?? -1] ?? []) : NO_KEYS), [look]); // eslint-disable-line react-hooks/exhaustive-deps
  return { shown, even, problem: fresh && look && !look.ok ? look.issues.find((i) => i.severity === 'error')?.message ?? 'The plates could not be laid out.' : null, working: !stuck && (working || !fresh), own: last?.own ?? 0, basis: [...basis, hand], look: look?.ok ? look : null, only: last?.only ?? NO_NUMBERS, places, roll, keys, held: last?.keys ?? NO_KEYS, loose: !!last?.loose, fits: last?.fits ?? NO_FITS, lost: last?.lost ?? NO_LOST, bare: last?.bare ?? NO_KEYS, more: (look?.ok && look.more) || NO_MORE, posts, over, holds: look?.ok ? mine(look.holds) : NO_HOLDS, risks: look?.ok ? mine(look.risks) : NO_RISKS, stands: look?.ok ? mine(look.stands) : NO_STANDS, cradles: look?.ok ? mine(look.cradles) : NO_CRADLES, tiny: look?.ok ? mine(look.tiny) : NO_TINY, given: look?.ok ? look.given : NO_NUMBERS, outside: !!look?.ok && !!look.outside, parted: !!look?.ok && !!look.parted, stuck: fresh ? last?.stuck ?? NO_KEYS : NO_KEYS, key: fresh && look?.ok ? last!.key : null, lookKey: settled && look?.ok ? last!.key : null };
}
/** The plates to draw. `hexes`: the colour of each filament of the job. `only`: which of the held parts these are; without, all. */
export function platesOf(look: FigureLook & { ok: true }, { keys, hexes, places, widthMm, depthMm, only }: { keys: readonly string[]; hexes: readonly string[]; places: PiecePlaces; widthMm: number; depthMm: number; only?: readonly number[] }): PlatesShown {
  // Those of other figures come after the ones that are held.
  const at = (i: number): number | string => (only ? only[i] ?? `other ${i}` : i), idOf = (i: number): string => keys[Number(at(i))] ?? String(at(i)), /** What is printed with a part is found by the id the part has here (`lookParts`), a post by its key. */ blocks = (list: typeof look.posts, k: number, id = idOf) => list.filter((b) => b.plate === k).map((b) => shownPost(b, id(b.part), look.parts[b.part]!.name, hexes));
  return {
    widthMm, depthMm, ...(look.headMm && { headMm: look.headMm }), ...(look.room && { room: look.room }),
    // The file numbers only the filaments it uses, pieces and posts those of the job.
    plates: look.plates.map((filaments, k) => {
      const feet = blocks(look.feet, k, (i) => String(at(i))), posts = blocks(look.posts, k), pieces = look.blocks.filter((b) => b.plate === k).map((b) => shownPiece(b, idOf(b.part), look.parts[b.part]!.name, hexes, !!places[idOf(b.part)]));
      return {
        key: String(k), plate: k + 1, name: `Plate ${k + 1}`, filaments: filaments.length, uses: filaments, colours: filaments.map((f) => hexes[(look.given[f - 1] ?? 0) - 1] ?? '#888888'), outside: look.outside?.[k] ?? null,
        parts: look.parts.flatMap((p, i) => (p.plate === k ? [{ id: String(at(i)), name: p.name, shape: p.shape, tint: p.tint, ...(look.thin && { thin: look.thin[i]! }), ...(look.between?.[i] && { between: true }), ...(p.hidden && { hidden: p.hidden }), ...(look.layering?.[i] && { layers: look.layering[i]! }), ...(look.slopes?.[i] && { slopes: look.slopes[i]! }), ...(look.dense && { dense: look.dense[i]!, full: look.full![i]! }), ...(look.fits?.[i] && { fit: look.fits[i]! }), ...(look.cares?.[i] && { care: look.cares[i]! }), ...(look.tines?.[i] && { tines: look.tines[i]! }), ...(!!look.holds[i]?.has.brimMm && !look.holds[i].has.foot && look.holds[i].has.small !== 'inside' && !look.ownBrims?.[i] && { ringMm: look.holds[i].has.brimMm }), at: [p.by[0], p.by[1], lowest(p.shape.positions) + (look.cradles[i]?.made?.liftMm ?? 0)] as [number, number, number] }] : [])),
        ...(look.objects && { objects: look.objects.filter((o) => o.plate === k).map(({ parts, plate: _, ...o }) => ({ ...o, ids: parts.map((i) => String(at(i))) })) }), ...(feet.length > 0 && { feet }), ...(posts.length > 0 && { posts }), ...(pieces.length > 0 && { pieces }),
      };
    }),
  };
}
/** Parts lie on the plate, whatever height they were given at. */
function lowest(p: Float32Array): number {
  let z = Infinity;
  for (let i = 2; i < p.length; i += 3) if (p[i]! < z) z = p[i]!;
  return Number.isFinite(z) ? -z : 0;
}
