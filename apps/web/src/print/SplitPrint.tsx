/** The Print page for the model in the 3D Splitter. Saves with `saveSplit`, like "Colours and filaments" there. */
import { lidLeft, offeredFor } from './ownSupportWords';
import { useEffect, useMemo, useState } from 'react';
import { filamentById, plateTypesFor, printerById, type BambuCatalog, type Spool } from '@charm-studio/catalog';
import { fanGap, planFigure, type Hold, type PieceShape, type UsefulShape } from '@charm-studio/bambu3mf';
import { holdBy } from '@charm-studio/bambu3mf/hold';
import { fanDefaults, holdDefaults, lessChangingDefaults, printEstimateDefaults, secondNozzleDefaults, shapeLayerEnds } from '@charm-studio/defaults';
import type { StrategyKind } from '@charm-studio/document';
import { fineFrom, fitting, glossCounts, HOW_KEYS } from '@charm-studio/printopt';
import { useOwned } from '../printing/ownedFilaments';
import { changeOwn, setOwn, useOwnOf } from '../printing/ownPrint';
import { nearness, spoolFor, spoolsToPrint } from '../printing/spools';
import type { ShownPlate } from '../printing/shownLayers';
import { saveMade, type Made } from '../printing/madeFiles';
import { alikeNow, canUseTower, keepNow, printAlike, useMeeting, withoutOurs, splitJob, joinedNow, joinInks, joinOkNow, joinSupport, makeSplit, paintedNow, splitSubject, undoJoin, saveSplit, setInks, useFoundInks, useInkPlan, useInks, useMissing, useSaid, losingColors, mainInks, missingWords, neededOf } from '../split/inkChoice';
import { openFitTest } from '../split/fitTest';
import { jointWays } from '../split/jointWays';
import { HARD_TO_CLEAN, ownWay, tooSmallForOurs } from '../split/holdWords';
import { SmallKept, StillOurs } from '../split/StillOurs';
import { chooseHold, costNow, holdsNow, layFlat, layForPrint, noSlicerNow, oursChosen, oursFor, partNamed, selectPart, setPartsDown, setPartsWay, useModel } from '../split/model';
import { BALANCED, chooseOrder, choosePrinter, chooseSplitWay, FIGURE_QUALITIES, profileName, splitProfile, splitWayFor, useOrder, usePieceShape, chooseTowerUse, useSecondNozzle, useSplitPrinter, useSplitWay, useTowerUse } from '../split/plates';
import { goToTab } from '../ui/AppTabs';
import { useOwnedData } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS } from '../ui/printerChoice';
import { figureCostInWorker } from '../export/client';
import { putPiece } from '../printing/purgePlaces';
import { useNeeds } from '../inventory/NeedLine';
import { backToUsual, holdLimitFor, wordCode, type SupportKind } from '../state/learnedUse';
import { useLearning } from '../state/learning';
import { BeforePrint, FilamentNotes } from './BeforePrint';
import { FileLine } from './FileLine';
import type { PrintsOn } from './filamentNote';
import type { MoreFilament, PrintCost } from '../export/shownPart';
import { leaveOut, useLeftOut } from '../printing/printedAlready';
import { keepFigure, loseFigure, othersOf, useFigureSet } from './figureSet';
import { PartsToPrint } from './PartsToPrint';
import { addHeld } from './sheet';
import { costNote, layerTimes, littleSaved, moreTime, postNote, useCosts } from './costs';
import { isTurns, ORDER_NAMES, PrintOrders, PurgeChoice, turnsFrom, turnsId, wholeId, type OrderId } from './PrintOrders';
import { TowerUse } from './TowerUse';
import { SHAPE_WORDS, USEFUL_WORDS } from './pieceShapes';
import { AlikeShades } from './AlikeShades';
import { LessChanging, type DoneRow, type LessRow } from './LessChanging';
import { bestSaving, fasterBy, savedBy } from './savings';
import { takeFine, takeOrder, takeTurn, useLessDone } from './lessDone';
import { useAwayTries } from './useAwayTries';
import { WasteLine } from './WasteLine';
import { awayNumber, setAway, useAwayOf } from '../printing/colorAway';
import { useWaysUp } from './useWaysUp';
import { alikeOffers, alikeSaving, insteadOf, LESS, type AlikeOffer, type Meets } from './alike';
import { fewerFilaments, fewerWords, joinedWords, spoolNames, wasteful } from './fewer';
import { WallOrder } from './WallOrder';
import { Cards, ColourGroup, ColourRow, Fact, Group, Pick, type ColourLine } from './parts';
import { GoesWhere, type Loaded } from './GoesWhere';
import { HardSupportBefore, heldSaidOf, HoldSays, movedHint, saidBefore, type Here } from './BeforeHints';
import { ByPrintsLine } from './ByPrintsLine';
import { usePrinterName } from './byPrints';
import { listed, StuckSupport, TinyWarning, type HeldPart } from './HoldCheck';
import { holdSaysIt, shakyWords, stopsSave, worstFirst, type ShakyPart } from './standWords';
import { turnSafely } from './turnSafely';
import { toast } from '../state/app';
import { saveContactPiece } from './contactFile';
import { openLetGoTest, ribsWereBetter } from './letGoTest';
import { careWasBetter, risksOn } from './ruleTest';
import { activeContact, filamentAt } from './filamentAt';
import { OwnSupport } from './OwnSupport';
import { SecondNozzle } from './SecondNozzle';
import { TinyFile, TinyNote } from './TinyFile';
import { canFine, TwoPrinters, useSharing } from './TwoPrinters';
import { HoldTouch } from './HoldTouch';
import type { FinLayers } from '../export/position';
import type { TiltLayers } from '../export/tilted';
import { fineMm } from './fineStart';
import { howChanged, HowParts, useHow } from './HowParts';
import { laidNow, sharedOrderWords } from './laidNow';
import { finsWanted, layAll, saidNow, useLayAll } from './layAll';
import { answersOf, type CheckFix } from './checkRules';
import { OneCheck } from './OneCheck';
import { PartWay, PartWays } from './PartWays';
import { helpedBy } from './layWords';
import { PositionForMe } from './PositionForMe';
import { Nothing, PrintPage } from './PrintTab';
import { ChangeRows, MyRows, SettingGroups, SupportRows } from './SettingGroups';
import { useBase, valueOf, withThin, type SettingsHost } from './SettingRows';
import { isHandInk } from '../split/handPaint';
import { printTimes } from '../split/splitsKept';
import { useSplitPlates, wayOf } from './useSplitPlates';
import { useSplitPaint } from './SplitPaint';
import { useMarksOf } from '../printing/splitMarks';
import { PEGS, usePlatesOfHand } from '../printing/handPlaces';
import { useHandPlates, withTakes, type HandFile } from './useHandPlates';
import { slicedOf, useLayers, sameOf } from './layers';
import { looksOf } from './looks';
import type { PostFix } from './lookFixes';
import { PostRows } from './PostRows';
import { contactMissing, contactOf, contactOn, contactRolls, ownNozzles, rinseStops } from '../printing/contact';
import { ContactSaid, SupportContact } from './SupportContact';
import { shortSpool } from './words';
import { EDITOR_NAME } from '../state/uiMode';

/** A way to lie counts as lower from this share of the height on. */
const LOWER = 0.8;
const NOTHING_MEETS: Meets = { colours: [], parts: [] };
type Support = 'own' | 'studio' | 'none';
/** With and without even gloss: always both worked out here, never one of them by the slicer. */
const GLOSS = ['0', '1'];
/** What was put together, and the way back. */
function Joined({ words }: { words: string }) {
  return <p className="print-hint" role="status" data-testid="print-joined">{words} <button type="button" className="link-btn" data-testid="print-join-undo" onClick={undoJoin}>Undo</button></p>;
}
export function SplitPrint({ catalog, failed }: { catalog: BambuCatalog | null; failed: boolean }) {
  const s = useModel(), { now, busy, health, lay, phase } = s, { left, painted: chosen, noSupport, touch, touchSeen, contact: wanted, most } = useInks(), joinOk = joinOkNow(useInks(), s), printer = useSplitPrinter((p) => p.id), order = useOrder((o) => o.order), shape = usePieceShape((o) => o.shape), owned = useOwned((o) => o.list);
  const found = useFoundInks(), plan = useInkPlan(), missing = useMissing(plan), said = useSaid(plan), plates = useSplitPlates(catalog, plan), [open, setOpen] = useState<string | null>(null), [saving, setSaving] = useState(false);
  useOwnedData();
  useLearning((l) => l.rev);
  const layState = useLayAll();
  const subject = splitSubject(s.id), changes = useOwnOf(subject), chosenWay = useSplitWay(), partsToo = useSecondNozzle((n) => n.partsToo), way = useMemo(() => splitWayFor(catalog, printer, chosenWay), [catalog, printer, chosenWay]);
  const known = useBase(useMemo(() => (catalog && printer ? planFigure(catalog, printer, way) : null), [catalog, printer, way])), own = useMemo(() => (known.plan ? fitting(changes, known.plan.machinePreset, known.process) : changes), [changes, known]);
  // Coming here is asking for the colours.
  useEffect(() => { if (phase === 'open') setInks({ on: true }); }, [phase]);
  const aside = useLeftOut(subject), away = useAwayOf(subject), others = othersOf(useFigureSet((f) => f.list), subject), layOut = phase === 'open' && now.cuts.length > 0 && !aside.stand;
  // The parts lie the best way up, unless someone chose otherwise.
  useEffect(() => { if (layOut) return layForPrint(); }, [layOut, now]);
  const back = () => goToTab('splitter'), many = now.parts.length, painted = paintedNow(chosen, many), several = painted && many > 1, inTurn = isTurns(order), something = useTowerUse((t) => t.use);
  // What the file is made from: also what its layers are of.
  const settled = [...slicedOf(s), JSON.stringify(plan), left.join(), painted, noSupport, touch, touchSeen, plates.roll, joinOk.join(), most, printer, order, shape, something, chosenWay, partsToo, changes, plates.places, useMarksOf(subject), aside.done, aside.pegs, away, ...others], byHand = usePlatesOfHand(subject), of = [...settled, byHand];
  // Each order, and each profile in the order that is chosen: what it takes, before one chooses.
  const row: OrderId = !painted ? 'plain' : inTurn ? 'normal' : order as 'layers' | 'plates', orders: readonly OrderId[] = many > 1 && !!plan && neededOf(plan, left).length > 1 ? ['layers', 'normal', 'plates', 'plain'] : [];
  // A whole figure on a printer that changes tools: what stands in place of its prime tower.
  const offersUse = !!plan && neededOf(plan, left).length > 1 && canUseTower(catalog, printer, { painted, parts: many, others: others.length, contact: false, tower: changes.all.enable_prime_tower !== '0' }), keep = offersUse && something ? keepNow(catalog, plan) : null;
  // One after another with the purge piece that was chosen last.
  const plainId = (o: OrderId): string => (o === 'normal' ? turnsId(inTurn ? order : o, shape) : o), wayId = (o: OrderId, strategy: StrategyKind): string => `${wholeId(plainId(o), o === 'plain' ? null : keep)} ${strategy}`, towerId = (u: UsefulShape | null): string => `${wholeId(plainId(row), u)} ${way.strategy}`, shapeId = (s: PieceShape): string => `${turnsId(order, s)} ${way.strategy} shape`, ways = [...new Set([wayId(row, way.strategy), ...orders.map((o) => wayId(o, way.strategy)), ...FIGURE_QUALITIES.map((q) => wayId(row, q.id)), ...(several && inTurn && order !== 'bare' ? SHAPE_WORDS.map((w) => shapeId(w.id)) : []), ...(offersUse ? [null, ...USEFUL_WORDS.map((w) => w.id)].map(towerId) : []), ...(glossCounts(known.process) ? GLOSS.map((g) => `${wayId(row, way.strategy)} ${g}`) : [])])];
  // A thin post beside each tip that may stay soft in the layers of these choices, and none: both worked out here.
  const kept = useLayers((l) => l.kept), looking = useLayers((l) => l.open) && !!kept, fresh = !!kept && sameOf(of, kept.of), tips = useMemo(() => (fresh ? [...new Set([...kept.plates.values()].flatMap((p) => looksOf(p).flatMap((r) => (r.kind === 'hot' && r.fault?.part?.id ? [r.fault.part.id] : []))))].filter((id) => changes.parts[plates.held[Number(id)] ?? '']?.thin_post !== '1') : []), [fresh, kept, changes, plates.held]);
  // Without what is chosen for how each part prints, and with it: both worked out here, and soon.
  if (printer && howChanged(own)) ways.splice(1, 0, ...['-', '+'].map((f) => `${wayId(row, way.strategy)} how ${f}`));
  // Shades that look alike as one filament, against each its own: both worked out here. What meets is only asked for when there are any.
  const shadesIn = useMemo(() => (plan && found?.inks && found.of === now ? { ...spoolsToPrint(plan, left), hexes: plan.map((p) => p.hex), share: found.inks.map((i) => i.share), left, mains: many > 1 && !painted ? mainInks(found.inks, plan, now.parts, left) : null } : null), [plan, found, now, left, many, painted]);
  const offersFor = (meets: Meets): AlikeOffer[] => (shadesIn ? alikeOffers({ ...shadesIn, have: (f) => !!plan?.some((p, i) => p.has && shadesIn.to[i] === f), meets }) : []), meets = useMeeting(offersFor(NOTHING_MEETS).length > 0), alikes = meets ? offersFor(meets) : [];
  if (alikes.length) ways.push(...['-', ...alikes.map((o) => `${o.from}>${o.into}`)].map((id) => `${wayId(row, way.strategy)} alike ${id}`));
  // Parts whose colors would lie above each other another way up, against how they lie now: both worked out here.
  const waysUp = useWaysUp({ on: painted && phase === 'open' && !busy, key: plates.key, held: plates.held, layerMm: known.plan?.structuralLayerMm ?? 0.2 });
  if (waysUp.length) ways.push(...['-', ...waysUp.map((w) => w.id)].map((id) => `${wayId(row, way.strategy)} turn ${id}`));
  // The parts of one color on plates of their own, and fine layers only where they show.
  const awayTries = useAwayTries({ on: several && row === 'layers' && !away, key: plates.key, only: plates.held.flatMap((k, i) => (plates.keys.includes(k) ? [i] : [])) }), fineId = printer && way.strategy === 'figure-ultra' && !changes.all.layer_height ? `${wayId(row, 'figure-quality')} follow 1` : null;
  ways.push(...awayTries.map((t) => `${wayId(row, way.strategy)} away ${t.filament}`), ...(fineId ? [fineId] : []));
  if (tips.length) ways.splice(1, 0, ...['-', ...tips].map((id) => `${wayId(row, way.strategy)} post ${id}`));
  const costOf = async (id: string): Promise<PrintCost | null> => {
    const [o, strategy, what, tip] = id.split(' ') as [string, StrategyKind, string?, string?], gloss = GLOSS.find((g) => g === what), job = catalog && plan && splitJob(catalog, plan, { painted: o !== 'plain', ...(o !== 'plain' && turnsFrom(o)), strategy });
    return job && figureCostInWorker({ ...wayOf(job, plates.key!, plates.held), ...(gloss && { own: { ...job.way?.own, even_gloss: gloss } }), ...(what === 'how' && tip === '-' && { without: HOW_KEYS }), ...(what === 'how' && tip!.includes(':') && { layers: { fine: Number.parseInt(tip!, 10), part: tip!.endsWith(':') ? null : Number(tip!.split(':')[1]) } }), ...(what === 'follow' && { own: { ...job.way?.own, follow_layers: tip! } }), ...(what === 'post' && tip !== '-' && { post: Number(tip) }), ...(what === 'away' && { away: Number(tip) }), ...(what === 'turn' && tip !== '-' && { turned: waysUp.find((w) => w.id === tip)?.parts ?? [] }), ...(what === 'alike' && tip !== '-' && { as: insteadOf(job.filaments.length, ...(tip!.split('>').map(Number) as [number, number])) }) });
  };
  const costPrinter = usePrinterName(catalog), costBasis = [...plates.basis, plates.roll, aside.done, aside.pegs, away], costs = useCosts({ printer: costPrinter, basis: costBasis, ways, now: wayId(row, way.strategy), of, ready: !!plates.key && !busy, cost: costOf });
  // For comparing two splits: how long all parts of this one take, the way it is chosen.
  const took = costs[wayId(row, way.strategy)], whole = useModel((m) => !m.hidden.length);
  useEffect(() => { if (whole && took && !('problem' in took)) printTimes.set(now.parts, { seconds: took.seconds, about: took.about }); }, [whole, took, now]);
  // The prime tower and the purge pieces have outside walls too.
  const more = printEstimateDefaults.gloss[painted ? 'painted' : 'plain'];
  const post: PostFix = (tip) => {
    const key = plates.held[Number(tip)], cost = (t: string) => costs[`${wayId(row, way.strategy)} post ${t}`], mine = cost(tip), note = postNote(mine, cost('-'));
    if (!key || !tips.includes(tip)) return null;
    return mine && 'problem' in mine ? { none: mine.problem } : note === null ? null : { label: 'Add a thin post', note, run: () => changeOwn(subject, key, 'thin_post', '1') };
  };
  const chooseRow = (o: OrderId): void => { if (o !== 'plain') chooseOrder(o === 'normal' && inTurn ? order : o); setInks({ painted: o !== 'plain' }); };
  // What would save changes of color: the best other order, and the best other way up.
  const orderCost = (o: OrderId): PrintCost | undefined => costs[wayId(o, way.strategy)], turnCost = (id: string): PrintCost | undefined => costs[`${wayId(row, way.strategy)} turn ${id}`];
  // With the layers open, what they throw away has its own button for another order (lookFixes.ts).
  const otherOrder = row === 'plain' || looking ? null : bestSaving(orders.filter((o) => o !== row && o !== 'plain').map((o) => ({ o, saved: savedBy(orderCost(row), orderCost(o)) }))), otherWay = bestSaving(waysUp.map((w) => ({ w, saved: savedBy(turnCost('-'), turnCost(w.id)) })));
  const turning = otherWay?.w.parts ?? [], named = now.parts.filter((p) => turning.some((w) => w.key === p.key)).map((p) => partNamed(s, p)), lessName = named.length > 2 ? `${named.length} parts` : named.join(' and '), them = named.length > 1;
  // The other order last: it stands in the list right above too.
  const orderRows: LessRow[] = [
    ...(otherOrder ? [{ id: 'order', title: `${ORDER_NAMES[otherOrder.o]}.`, saved: otherOrder.saved, button: 'Use it', label: `Use it: ${ORDER_NAMES[otherOrder.o]}`, help: 'An estimate made here for the same parts and colors in the other order.', use: () => takeOrder(subject, otherOrder.o, chooseRow) }] : []),
  ], turnRows: LessRow[] = [
    ...(otherWay && lessName ? [{ id: 'turn', title: `Lay ${lessName} another way up.`, saved: otherWay.saved, button: them ? 'Turn them' : 'Turn it', label: `${them ? 'Turn them' : 'Turn it'}: ${lessName}, for fewer changes of color`, help: `${named.length > 2 ? `${named.join(', ')}. ` : ''}The colors of ${them ? 'each part' : 'the part'} then lie above each other, so fewer layers need a change. ${them ? 'Each has' : 'It has'} a flat side down, passes the check for falling over and needs no more support than now, by an estimate made here. Look at ${them ? 'them' : 'it'} on the plate. You can undo it. Not tested in print yet.`, use: () => takeTurn(subject, lessName, them, () => setPartsDown(Object.fromEntries(turning.map((w) => [w.key, w.down])))) }] : []),
  ];
  const lessDone = useLessDone(subject, row);
  const joined = useInks(joinedNow), to = useMemo(() => (plan ? spoolsToPrint(plan, left) : null), [plan, left]);
  // The rolls at home that Bambu Studio's support can touch the parts with.
  const rolls = useMemo(() => (to && catalog ? contactRolls(owned, to.spools, catalog, printer) : []), [to, owned, catalog, printer]), selectedContact = to && catalog ? contactOf(wanted, owned, to.spools, catalog, printer) : null, contact = activeContact(selectedContact, several && inTurn, noSlicerNow(noSupport, lay)), tools = !!catalog && ownNozzles(catalog, printer);
  /** The parts that have one of these colours, the most of it first, in words. */
  const whereOf = (is: readonly number[], parts = now.parts.filter((q) => is.some((i) => (found!.inks![i]!.parts[q.key] ?? 0) >= 0.005)).sort((a, b) => is.reduce((n, i) => n + (found!.inks![i]!.parts[b.key] ?? 0) - (found!.inks![i]!.parts[a.key] ?? 0), 0))): string =>
    many < 2 ? (is.length > 1 ? `${is.length} colors` : isHandInk(plan![is[0]!]!.hex) ? 'Painted by hand' : `Color ${is[0]! + 1}`) : !parts.length ? 'Small spots' : parts.length > 2 ? `${partNamed(s, parts[0]!)} and ${parts.length - 1} more` : parts.map((q) => partNamed(s, q)).join(' and ');
  const lines = useMemo((): (ColourLine & { at: number })[] => (plan && found?.inks ? plan.flatMap((p, i): (ColourLine & { at: number })[] => {
    const main = many > 1 && !painted ? mainInks(found.inks!, plan, now.parts, left) : null, best = spoolFor(p), out = left.includes(p.hex);
    // With one colour for each part the others are not printed: only what counts is asked.
    const on = main ? now.parts.filter((q) => main.get(q.key) === i) : undefined;
    if (on && !on.length && !out) return [];
    const where = whereOf([i], on);
    return [{
      at: i,
      key: p.hex, where, hex: p.hex.slice(0, 7), now: best && !out ? { name: best.spool.product, colour: best.spool.colour, hex: best.spool.hex, productId: best.spool.productId } : null,
      have: out || !owned.length || !best ? null : p.has, near: !p.has && p.own ? { spool: p.own.spool, words: nearness(p.own.distance) } : null,
    }];
  }) : []), [plan, found, now, left, owned, many, painted, s.names]); // eslint-disable-line react-hooks/exhaustive-deps
  const common = COMMON_PRINTERS.flatMap((id) => catalog?.printers.find((p) => p.id === id) ?? []), printers = [...common, ...(catalog?.printers.filter((p) => !COMMON_PRINTERS.includes(p.id)) ?? [])].map(({ id, name }) => ({ id, name }));
  // Another set of parts keeps the plates of the one before until its own are there: those are not shared.
  const sharedParts = useMemo(() => { const all = plates.held.map((key) => now.parts.find((p) => p.key === key)); return all.length === now.parts.length && all.every((p) => !!p) ? all.map((p, index) => ({ index, key: p!.key, name: partNamed(s, p!), tiny: Math.max(...p!.max.map((v, k) => v - p!.min[k]!)) <= secondNozzleDefaults.smallPartMm })).filter((p) => plates.keys.includes(p.key)) : []; }, [plates.held, plates.keys, now, s.names]); // eslint-disable-line react-hooks/exhaustive-deps
  const sharing = useSharing({ catalog, plan: plates.problem ? null : plan, printer, subject, lookKey: plates.lookKey, stamp: settled, hand: byHand, parts: sharedParts, held: plates.held, pegs: aside.pegs, fineFirst: many > 1 && !painted, places: plates.places, printers, nozzleMm: way.nozzleMm });
  // Saving takes the place of the files for these printers alone; one that waits for another printer still needs its filament.
  const needs = useNeeds(sharing.on ? sharing.takes : costs[wayId(row, way.strategy)], subject, sharing.on ? sharing.to : printer ? [printer] : []);
  const laid = laidNow(plates, sharing, printer);
  const paint = useSplitPaint({ catalog, plan, subject, parts: now.parts.flatMap((p) => (aside.done.includes(p.key) ? [] : [{ key: p.key, name: partNamed(s, p) }])), plates, disabled: !!busy || saving || phase !== 'open' });
  const opening = phase !== 'open' || !health, /** While support is painted, nothing may turn, change or take away the part. */ fixed = saving || opening || paint.painting;
  const speedNo = littleSaved(costs[wayId(row, 'figure-speed')], costs[wayId(row, BALANCED)]);
  const host: SettingsHost = { ...known, base: withThin(known.base, plates.shown?.plates.flatMap((p) => p.parts) ?? [], (id) => plates.held[Number(id)]), own, wanted: changes, disabled: fixed, change: (part, key, value) => changeOwn(subject, part, key, value), setAll: (next) => setOwn(subject, next) };
  const toPrint = now.parts.filter((p) => !aside.done.includes(p.key));
  const how = useHow({ h: host, single: toPrint.length === 1 ? toPrint[0]!.key : null, apart: sharing.on, shown: sharing.on ? null : plates.shown, keyOf: (id) => plates.held[Number(id)] });
  // What variable layers take before they are switched on, for what is chosen there, and the place of their slider that takes least: last, once everything else is worked out. Automatic has no slider, and nothing is said there.
  const layersNow = valueOf(host, 'follow_layers', how.part), follows = layersNow === '1', silent = layersNow === '2' || (follows && Number(valueOf(host, 'follow_fine', how.part) ?? shapeLayerEnds.usual) === 100), fineNow = Number(valueOf(host, 'follow_fine', how.part) ?? shapeLayerEnds.usual), asIs = `${wayId(row, way.strategy)} how +`, layersId = (fine: number): string => `${wayId(row, way.strategy)} how ${fine}:${how.part === null ? '' : plates.held.indexOf(how.part)}`, places = [...new Set([...(follows ? [] : [fineNow]), 100])];
  const layerCosts = useCosts({ printer: costPrinter, basis: costBasis, ways: [asIs, ...places.map(layersId)], now: asIs, of: null, ready: !!printer && !sharing.on && !!plates.key && !plates.working && !busy && !silent && ways.every((w) => costs[w]), cost: costOf });
  const layers = silent ? null : layerTimes(layerCosts[asIs], Object.fromEntries(places.map((v) => [v, layerCosts[layersId(v)]])), fineNow, follows);
  // Over two printers the parts are moved in the list, and what is painted or printed together with other figures gets its place by itself.
  const canPut = toPrint.length > 1 && !painted && !contact && !others.length && (!sharing.on || sharing.fine), laying = plates.working || (sharing.on && !sharing.ready), [marked, setMarked] = useState<string | null>(null), { look: oneLook, only: oneOnly } = plates;
  const files = useMemo((): HandFile[] => (!canPut ? [] : sharing.on ? (sharing.now ?? []).flatMap((q, k) => (q?.look?.ok ? [{ file: k as 0 | 1, look: q.look, only: q.only }] : [])) : oneLook ? [{ file: 0, look: oneLook, only: oneOnly }] : []), [canPut, sharing.on, sharing.now, oneLook, oneOnly]);
  const drawn = sharing.shown ?? plates.shown, shown = useMemo(() => drawn && withTakes(drawn, sharing.on ? Object.fromEntries((sharing.now ?? []).map((q, k) => [k, q?.cost])) : { 0: took }), [drawn, sharing.on, sharing.now, took]);
  const nameOf = (key: string): string => { const p = now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : key === PEGS ? 'The loose pegs' : 'a part'; };
  const moving = useHandPlates({ subject, files, held: plates.held, shown, disabled: laying || fixed || !!busy, nameOf, fileName: sharing.label, picked: sharing.on ? marked : how.look.picked, choose: sharing.on ? setMarked : how.look.onPart }), clear = byHand && canPut && !laying && !moving.wrong && !how.orders.some((o) => o.clashes.length);
  if (health && !health.ready) return <Nothing title="This model needs repair first" go={EDITOR_NAME} onGo={back}>It has faults that would spoil the print. Repair it in {EDITOR_NAME}, under Prepare.</Nothing>;
  if (found?.of === now && found.inks === null) return <Nothing title="The colors of this model are missing" go={EDITOR_NAME} onGo={back}>The picture they are on was not opened with the model, or it cannot be read. Open the model again together with its picture files.</Nothing>;

  const alone = noSlicerNow(noSupport, lay), support: Support = oursChosen(lay) ? 'own' : noSupport ? 'none' : 'studio';
  const setSupport = (to: Support): void => {
    if (to !== 'own') return withoutOurs(to === 'none');
    // A dome gets the better of its two ways, as in the 3D Splitter; laid for a purpose, by that.
    chooseHold({ on: true, props: 'large', slicer: false, ...(!lay.goal && { tilt: Object.fromEntries(Object.entries(holdsNow(s)).flatMap(([k, h]) => { const way = ownWay(h), part = now.parts.find((p) => p.key === k); return way && part && !tooSmallForOurs(part) ? [[k, way]] : []; })) }) });
    setInks({ noSupport: true });
  };
  const off = !!busy || fixed;
  // For a whole figure only: Bambu Studio's support comes for all parts, or for none.
  const letting = tools && rolls[0] && toPrint.length === 1 ? { name: rolls[0].product.replace(/^Bambu /, ''), use: () => { setInks({ contact: { productId: rolls[0]!.productId, colour: rolls[0]!.colour } }); setSupport('studio'); } } : null;
  const stuck = plates.stuck.filter((k) => !joinOk.includes(k));
  const wait = how.orders.some((o) => o.clashes.length) ? 'Change the print order first: the printer would hit a part that is done.' : canPut && moving.wrong ? 'Two parts are in each other’s way, see above.' : failed ? 'The list of printers did not load. Reload the page to try again.' : opening || !catalog ? 'Getting the model ready…' : !printer ? 'Choose your printer first.' : found?.failed ? 'The colors could not be read.' : !plan ? 'Looking at the colors…' : !neededOf(plan, left).length ? 'Choose a filament for one color at least.' : missing.length ? missingWords(plan, missing, (i) => lines.find((c) => c.at === i)?.where) : plates.problem ? 'Something needs fixing first, see above.' : stuck.length ? 'Choose first how it is held.' : sharing.on ? (sharing.problem ? 'The parts could not be shared, see above.' : sharing.ready ? busy ?? null : sharing.fine ? 'Making both files ready…' : 'Sharing the parts over two printers…') : busy ?? null;
  const posts = now.parts.filter((p) => changes.parts[p.key]?.thin_post === '1').map((p) => ({ key: p.key, name: partNamed(s, p), stands: plates.working || !laid.sure || laid.posts.includes(p.key) })), postRows = posts.length > 0 && <PostRows posts={posts} disabled={fixed} onRemove={(key) => changeOwn(subject, key, 'thin_post', null)} />;
  const save = async (made: Made | null): Promise<void> => {
    setSaving(true);
    try {
      if (made) await saveMade(made);
      else if (sharing.on) await saveMade(await sharing.make());
      else await saveSplit(catalog!, plan!);
    } finally {
      setSaving(false);
    }
  };
  /** The parts wait for the next figure, to share its plates. */
  const keepThis = (): void => {
    const job = splitJob(catalog!, plan!), { skip } = wayOf(job!, plates.key!, plates.held);
    void keepFigure({ key: plates.key!, subject, name: s.name, filaments: job!.filaments, ...(skip && { skip }), tiny: plates.held.map((k) => !!sharedParts.find((p) => p.key === k)?.tiny) })
      .then((ok) => toast(ok ? 'Kept. Open another figure, and its parts go on the same plates.' : 'The plates are being made. Try again in a moment.', ok ? 'success' : 'info'))
      .catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'));
  };
  /** The parts go into the list of several files, as they lie here. */
  const toSheet = (): void => {
    const job = splitJob(catalog!, plan!), { skip } = wayOf(job!, plates.key!, plates.held);
    void addHeld({ key: plates.key!, plain: !painted, hexes: job!.filaments.map((f) => f.hex), ...(skip && { skip }) }, s.name, to!.spools, own.all)
      .then((ok) => { if (!ok) toast('The plates are being made. Try again in a moment.', 'info'); }).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'));
  };
  /** These colours of the model get this filament. */
  const give = (keys: readonly string[], spool: { productId: string; colour: string }): void => {
    setInks({ chosen: { ...useInks.getState().chosen, ...Object.fromEntries(keys.map((k) => [k, spool])) }, left: left.filter((h) => !keys.includes(h)) });
    setOpen(null);
  };
  /** One row for each filament: colours that share one are one filament in the file, without a change between them. */
  const rows = [...lines.reduce((m, c) => { const k = to?.to[c.at] ?? 0; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map<number, (typeof lines)[number][]>()).values()];
  const colourRow = (c: (typeof lines)[number], inGroup: boolean) => (
    <ColourRow key={c.key} inOne={inGroup} line={{ ...c, ...(left.includes(c.key) && { where: `${c.where} (takes the nearest)` }), ...(inGroup && { have: null }) }} open={open === c.key} disabled={fixed} onOpen={() => setOpen(open === c.key ? null : c.key)} onPick={(spool) => give([c.key], spool)}>
      <label className="check"><input type="checkbox" checked={left.includes(c.key)} data-testid="print-leave" onChange={(e) => setInks({ left: e.target.checked ? [...left, c.key] : left.filter((h) => h !== c.key) })} /> Leave this color out: it takes the nearest of the others</label>
    </ColourRow>
  );
  /** Each part's first layer against its height, as it lies in the file. */
  // How prints on this printer came out can make the warning stricter, never looser.
  const kinds = [...new Set(to?.spools.map((q) => wordCode(filamentById(catalog!, q.productId)?.name ?? q.product)))], hereAt = (id: string | null): Here => { const on = catalog && id ? printerById(catalog, id)?.name : undefined; return { ...(on && { printer: wordCode(on) }), ...(kinds.length === 1 && { material: kinds[0]! }) }; };
  const printed = catalog && printer ? printerById(catalog, printer)?.name : undefined, here = hereAt(printer), hereOf = (key: string): Here => hereAt(laid.parts.find((p) => p.key === key)?.printer ?? printer);
  const limitsOf = (id: string | null) => {
    const here = hereAt(id);
    return ([['no', holdDefaults.lever.brimFrom], ['yes', holdDefaults.lever.footFrom]] as const).map(([brim, usual]) => ({ ...holdLimitFor({ ...here, brim }, usual), back: () => backToUsual({ ...here, brim }) }));
  };
  const limits = new Map([...new Set([printer, ...laid.parts.map((p) => p.printer)])].map((id) => [id, limitsOf(id)])), learnt = [...new Set(laid.parts.map((p) => p.printer))].flatMap((id) => limits.get(id)!).filter((l) => l.learned), looser = learnt.filter((l) => l.looser !== null);
  const stricter = learnt.length ? { loose: learnt.reduce((n, l) => n + l.loose, 0), back: looser.length ? () => { for (const l of looser) l.back(); } : null } : null;
  const leftOf = (key: string): number | null => lidLeft(laid.parts.find((p) => p.key === key)?.cradle), lidOf = (key: string): boolean => leftOf(key) !== null;
  /** Ours was made for it, the smooth support stands below it, or the slicer supports it, where it may. */
  const supportOf = (key: string): SupportKind => (support === 'own' && oursFor(s, key) ? 'own' : lidOf(key) ? 'lid' : alone ? 'none' : 'studio');
  /** A part like it moved or came loose in a print of this person. */
  const saidOf = (key: string, hold: Hold): boolean => !!saidBefore({ hold }, hereOf(key), supportOf(key));
  const holding = laid.parts.map(({ hold, key, stand, printer: on }): HeldPart => { const [bare, brimmed] = limits.get(on)!, strict = { brimFrom: bare!.limit, footFrom: brimmed!.limit }, p = now.parts.find((q) => q.key === key); return { key, part: String(plates.held.indexOf(key)), name: p ? partNamed(s, p) : 'A part', hold: holdBy(hold, strict, holdDefaults.lowMm), feet: true, stricter: hold.fine, stand, said: saidOf(key, hold) }; });
  // What the test of the limits showed with these filaments, on the printer of each part: a tip that fell there makes the check stricter.
  const spooled = to?.spools.map((q) => q.productId) ?? [], redder = risksOn(catalog, laid.parts.map(({ risk, printer: on }, i) => ({ risk, printer: on, hold: holding[i]!.hold })), spooled), cared = [...new Set(laid.parts.map((p) => p.printer))].map((id) => careWasBetter(catalog, id, spooled));
  // What cannot stand while it prints, whatever support the slicer would make. What a joined foot puts right is said by the check of the plate.
  const risky = printer && !plates.problem && !plates.working && laid.sure ? worstFirst(holding.flatMap((p, i): ShakyPart[] => { const risk = redder[i]; return risk ? [{ key: p.key, part: p.part, name: p.name, risk, stand: p.stand, said: p.said }] : []; })) : [];
  /** Support of ours was chosen for this part, and holds it. */
  const oursNow = (key: string): boolean => { const said = laid.parts.find((p) => p.key === key)?.cradle; return !!said?.asked && !said.lid && said.can; };
  const waysOut = { turn: turnSafely, lower: (key: string) => (liesLower(key) ? () => setPartsWay([key], 'simple') : null), foot: (key: string): void => { helpHold(holding.filter((h) => h.key === key).map((h) => ({ ...h, hold: { ...h.hold, need: 'foot' as const } }))); }, cut: (key: string): void => { selectPart(key); back(); }, fins: (key: string) => ((changes.parts[key]?.fin_hold ?? '0') !== '0' ? null : () => changeOwn(subject, key, 'fin_hold', 'auto')), ours: (key: string, tips = false) => { const kind = offeredFor(laid.parts.find((p) => p.key === key)?.cradle, tips); return kind && (() => changeOwn(subject, key, 'own_cradle', kind)); } };
  const helpHold = (list: readonly HeldPart[]): void => { for (const p of list) { if (!p.hold.has.brimMm) { changeOwn(subject, p.key, 'brim_type', 'outer_only'); changeOwn(subject, p.key, 'brim_width', String(holdDefaults.brimMm)); } if (p.hold.need === 'foot') changeOwn(subject, p.key, 'joined_foot', '1'); } };
  // What cannot stand while it prints says itself what became of parts like it, so no part is named by two warnings of that kind.
  const shaky = risky.filter((p) => !holdSaysIt(p.risk, holding.find((h) => h.key === p.key)?.hold)).map((p): ShakyPart => ({ ...p, before: saidBefore(holding.find((h) => h.key === p.key)!, hereOf(p.key), supportOf(p.key)) }));
  const moved = movedHint(holding.filter((h) => !shaky.some((p) => p.key === h.key)), hereOf, supportOf);
  const liesLower = (k: string): boolean => { const simple = lay.hand?.[k] === 'simple' ? null : costNow(s, k, 'simple'), high = holding.find((p) => p.key === k)!.hold.heightMm; return !!simple && simple.heightMm > 0 && simple.heightMm <= LOWER * high; }, lower = moved?.keys.filter(liesLower) ?? [];
  const helpAsBefore = (keys: readonly string[], by: 'brim' | 'foot'): void => { for (const k of keys) { changeOwn(subject, k, 'brim_type', 'outer_only'); changeOwn(subject, k, 'brim_width', String(holdDefaults.brimMm)); if (by === 'foot') changeOwn(subject, k, 'joined_foot', '1'); } };
  const thin = laid.parts.flatMap(({ tiny: list }, i) => (list.length ? [{ name: holding[i]!.name, colours: list.map((c) => to?.spools[c.filament - 1]?.colour ?? 'One color') }] : []));
  // The eight questions by the button that saves. What the layers show counts while they are those of these choices, and is listed beside them while they are open.
  const seen = kept && sameOf(sharing.on ? [...of, ...sharing.of] : of, kept.of) ? kept : null, looked = saidNow(layState, s), answers = answersOf({
    parts: holding, risky, moved: moved?.keys ?? [], tiny: thin.map((t) => t.name), support, ways: { ours: (key) => !!waysOut.ours(key) }, laid: (key) => !!looked?.parts.some((p) => p.key === key),
    clash: how.orders.some((o) => o.clashes.length > 0) || (canPut && !!moving.wrong),
    layers: seen && { seen: [...seen.plates].flatMap(([key, plate]) => looksOf(plate, support === 'own').map((row) => ({ row, plate, key }))), whole: !!drawn?.plates.every((p) => seen.plates.has(p.key)) },
  });
  /** The layers its fins would be made for: whether they hold is asked with these. */
  const finsIn = (key: string): FinLayers | null => { const layerMm = Number(valueOf(host, 'layer_height', key)), firstMm = Number(valueOf(host, 'initial_layer_print_height')) || layerMm; return layerMm > 0 ? { firstMm, layerMm } : null; };
  /** Lays parts for the best print. One that is laid on its edge in the trust that thin fins hold it gets them with it: without them that side would be the wrong one. */
  const layFor = (ask: Parameters<typeof layAll>[0]): void => void layAll({ ...ask, finsIn }).then((ok) => { if (ok) for (const key of finsWanted(ask.keys)) waysOut.fins(key)?.(); });
  const putRight = (fix: CheckFix, keys: readonly string[]): void => {
    if (fix === 'lay') return layFor({ keys, whole: false });
    if (fix === 'cut') return waysOut.cut(keys[0]!);
    if (fix === 'ours') { for (const key of keys) waysOut.ours(key)?.(); return; }
    for (const key of keys) { changeOwn(subject, key, 'brim_type', 'outer_only'); changeOwn(subject, key, 'brim_width', String(holdDefaults.brimMm)); }
  };
  /** The filaments by their numbers in the file, with what is known of each at home. */
  const loadedOf = (given: readonly number[], more: readonly MoreFilament[] = plates.more, touching: Spool | null = contact): Loaded[] => given.flatMap((g): Loaded[] => { const f = to && filamentAt(g, to.spools, touching, more); if (f && 'more' in f) return [{ ...f.more, have: null, near: null }]; if (f && 'contact' in f) return [{ name: f.contact.product, colour: f.contact.colour, hex: f.contact.hex, have: true, near: null }]; const s = f?.spool, own = lines.filter((c) => to?.to[c.at] === g && !left.includes(c.key)); return s ? [{ name: s.product, colour: s.colour, hex: s.hex, have: own[0]?.have ?? null, near: own[0]?.near ?? null, ...(own.length && { use: ({ productId, colour }) => give(own.map((c) => c.key), { productId, colour }) }) }] : []; }), loaded = loadedOf(plates.given);
  /** The number of the contact filament in the file; 0: no part needs it. */
  const contactNo = contact && to ? plates.given.indexOf(to.spools.length + 1) + 1 : 0, withContact = plates.shown?.plates.filter((p) => p.uses?.includes(contactNo)) ?? [];
  const stops = plates.shown && to && !tools ? rinseStops(plates.shown.plates, (n) => { const g = plates.given[n - 1]; return g === to.spools.length + 1 ? contact?.type : to.spools[(g ?? 0) - 1]?.type; }) : null;
  // Where the contact is printed the layers stay even, for the prime tower.
  // One figure alone may have fine layers from a height up all the same.
  const ownOne = toPrint.length === 1 ? own.parts[toPrint[0]!.key] : undefined, fineOne = ownOne?.fine_from !== undefined;
  // A figure that is not cut may be tilted, on a foot of our own: so much of it hangs in the layers it gets.
  const fineAt = fineFrom(ownOne?.fine_from), printPlan = host.plan, tilting: TiltLayers | null = now.parts.length === 1 && toPrint.length === 1 && printPlan ? { usualMm: printPlan.structuralLayerMm, nozzleMm: printPlan.machinePreset.nozzleMm, gapMm: fanGap(printPlan.structuralLayerMm, 'PLA', fanDefaults), ...(fineAt !== null && { fine: { fromMm: fineAt, mm: fineMm(printPlan.machinePreset.nozzleMm, printPlan.machinePreset.layerHeightMm.min) } }) } : null;
  const evenOn = contactNo && withContact.length && fineOne ? ((valueOf(host, 'follow_layers', toPrint[0]!.key) ?? '0') !== '0' ? 'With contact layers the layers do not follow the shape.' : null) : contactNo && withContact.length ? (withContact.length === plates.shown!.plates.length ? 'With contact layers all layers stay even.' : 'On plates with contact layers all layers stay even.') : null;
  /** Under the figures of a sliced plate, whether the parts are in one file or two. */
  const contactSaid = (plate: ShownPlate, all: readonly ShownPlate[], old: boolean) => {
    const at = (sharing.on ? sharing.shown : plates.shown)?.plates[all.indexOf(plate)], file = at?.key.startsWith('1 ') ? 1 : 0, given = sharing.on ? sharing.now?.[file]?.given : plates.given, roll = sharing.on ? sharing.contacts[file]?.roll : contact, here = !old && roll && to && given ? contactOn(at, given, to.spools.length + 1) : null;
    return here && roll && <ContactSaid plate={plate} n={here.n} outside={here.outside} tools={sharing.on ? !!catalog && ownNozzles(catalog, sharing.pair[file]) : tools} name={shortSpool(roll.product, roll.colour)} />;
  };
  const useNear = (): void => { for (const c of lines) if (c.near && c.have === false) give([c.key], { productId: c.near.spool.productId, colour: c.near.spool.colour }); };
  /** Under the figures of a plate that throws away more than it prints: what would save most. Only while the layers are those of the choices. */
  const note = (plate: ShownPlate, all: readonly ShownPlate[], old: boolean) => {
    if (old || !to || !found?.inks || contactNo || !wasteful(plate)) return joined && <Joined words={joined.words} />;
    const share = to.spools.map((_, f) => found.inks!.reduce((n, ink, i) => (to.to[i] === f + 1 ? n + ink.share : n), 0)), best = fewerFilaments(plate, all, to.spools, share);
    if (!best) return joined && <Joined words={joined.words} />;
    const called = spoolNames(to.spools), into = to.spools[best.into]!;
    return (
      <>
        {joined && <Joined words={joined.words} />}
        <section className="print-fewer" aria-label="What would save most" data-testid="layers-fewer">
          <p>{fewerWords(best, called, all.length)}</p>
          <span className="print-dots" aria-hidden>{best.from.map((f) => <i key={f} style={{ background: to.spools[f]!.hex }} />)}→<i style={{ background: into.hex }} /></span>
          <button type="button" className="btn" disabled={fixed} data-testid="layers-join" onClick={() => joinInks(plan!.flatMap((p, i) => (best.from.includes(to.to[i]! - 1) ? [p.hex] : [])), into, joinedWords(best, called))}>Print {best.from.length > 1 ? 'them' : 'it'} in {called[best.into]}</button>
        </section>
      </>
    );
  };
  const shades = to ? spoolNames(to.spools) : [], awayOn = row === 'layers' && to ? awayNumber(away, to.spools) : 0, bestAway = sharing.on ? null : bestSaving(awayTries.map((t) => ({ t, saved: savedBy(costs[wayId(row, way.strategy)], costs[`${wayId(row, way.strategy)} away ${t.filament}`]) }))), awaySpool = bestAway && to?.spools[bestAway.t.filament - 1];
  const awayDone: DoneRow[] = awayOn ? [{ id: 'away', text: `${shades[awayOn - 1]} is on another plate.`, undo: () => setAway(subject, null) }] : [];
  const awayRows: LessRow[] = bestAway && awaySpool ? [{ id: 'away', title: `Put ${shades[bestAway.t.filament - 1]} on another plate.`, saved: bestAway.saved, button: 'Do it', label: `Do it: put ${shades[bestAway.t.filament - 1]} on another plate`, help: `With it go all parts that have it: ${bestAway.t.parts.map((i) => nameOf(plates.held[i] ?? '')).join(', ')}. The other parts need none of the filaments of ${bestAway.t.parts.length === 1 ? 'this one' : 'these'}, so no layer changes between them any more. You start the second plate yourself when the first is done. An estimate made here. You can undo it. Not tested in print yet.`, use: () => setAway(subject, awaySpool) }] : [];
  // Not where the layers stay even on plates with a tower: then it would only be the coarser profile.
  const fineCost = fineId ? costs[fineId] : undefined, fineSaved = sharing.on || contactNo || !fineCost || 'problem' in fineCost || fineCost.even ? null : fasterBy(costs[wayId(row, way.strategy)], fineCost);
  const fineRows: LessRow[] = fineSaved ? [{ id: 'fine', title: 'Fine layers only on slopes that show.', saved: fineSaved, button: 'Use it', label: 'Use it: fine layers only on slopes that show', help: 'Gentle slopes on the outside get thin layers, where thick ones show as steps. Steep walls, and faces hidden in a joint, get normal layers. It chooses Quality. An estimate made here. You can undo it. Not tested in print yet.', use: () => takeFine(subject) }] : [];
  const alikeRows = alikes.flatMap((o) => { const from = to?.spools[o.from - 1], into = to?.spools[o.into - 1], costOf = (id: string) => costs[`${wayId(row, way.strategy)} alike ${id}`], words = { from: shades[o.from - 1]!, to: shades[o.into - 1]! }; return from && into ? [{ key: `${o.from}>${o.into}`, from: words.from, into: words.to, hexes: [from.hex, into.hex] as const, saving: sharing.on || !printer ? LESS : alikeSaving(costOf('-'), costOf(`${o.from}>${o.into}`)), use: () => printAlike({ hexes: o.hexes, into, ...words }) }] : []; });
  const field = <Pick label="Printer" value={printer ?? ''} options={[...(printer ? [] : [{ id: '', name: 'Choose…' }]), ...printers]} disabled={paint.painting} testId="print-printer" onChoose={(id) => choosePrinter(id || null)} />;
  const problem = plates.problem ?? found?.failed ?? s.problem, name = printers.find((p) => p.id === printer)?.name, model = catalog && printer ? printerById(catalog, printer) : undefined;
  const products = rows.flatMap(([c]) => (c?.now?.productId && !left.includes(c.key) ? [c.now.productId] : []));
  // Pegs and pins that stand up while they are printed, by the filament that their part has most of.
  // One filament for each part: whose other colors do not print is said, with the way to have them all.
  const losing = plan && found?.inks && found.of === now && many > 1 && !painted ? losingColors(found.inks, plan, now.parts, left) : [];
  const mains = plan && found?.inks ? mainInks(found.inks, plan, now.parts, left) : null, standing = jointWays(s).flatMap((j) => { const p = j.stands && j.kind !== 'taper' ? plan?.[mains?.get(j.on) ?? -1] : undefined, id = (p?.has ? p.own : p?.buy[0])?.spool.productId; return id ? [id] : []; });
  const on: PrintsOn | null = model ? { modelId: model.id, nozzleMm: way.nozzleMm, bedType: way.bedType ?? model.bedTypes.default } : null;
  const names = new Map((plan ?? []).flatMap((p) => { const b = p.has ? p.own : p.buy[0]; return b ? [[b.spool.hex.toUpperCase(), shortSpool(b.spool.product, b.spool.colour)] as const] : []; }));
  const finned = { keys: new Set(risky.filter((p) => p.risk.finsHelp && waysOut.fins(p.key)).map((p) => p.key)), add: (keys: readonly string[]): void => { for (const key of keys) waysOut.fins(key)?.(); } };
  const holdSays = (about: 'stands' | 'held') => <HoldSays about={about} fins={finned} parts={holding} shaky={shaky} ways={waysOut} moved={moved} lower={lower} here={hereOf} stricter={stricter} disabled={off} onLower={(keys) => setPartsWay(keys, 'simple')} onHelp={helpAsBefore} onFix={helpHold} onRemove={(keys, none) => { for (const key of keys) if (none) changeOwn(subject, key, 'brim_type', 'no_brim'); else for (const k of ['brim_type', 'brim_width', 'joined_foot', 'fin_hold'] as const) changeOwn(subject, key, k, null); }} />;
  /** Whether there is more to say of how the parts hold, and whether that is seen without asking. */
  const heldSaid = heldSaidOf(holding, shaky, moved, hereOf);
  return (
    <PrintPage over={paint.stage} how={sharing.on ? undefined : how.look} subject={subject} needs={needs} name={s.name} on={name ? `${name}, ${way.nozzleMm} mm` : null} sliced={sharing.on ? { subject: `model ${s.id}`, of: [...of, ...sharing.of], make: sharing.make, printer: null, sides: sharing.sides, names, own: support === 'own' && !!plates.own, note: contactSaid, keyOf: (part) => plates.held[Number(part)] } : { subject: `model ${s.id}`, of, make: () => makeSplit(catalog!, plan!), printer: name ?? null, names, own: support === 'own' && !!plates.own, note: (...a) => <>{note(...a)}{contactSaid(...a)}{postRows}</>, post, keyOf: (part) => plates.held[Number(part)] }} purge={{ disabled: fixed, move: (part, at) => putPiece(subject, part, at), off: () => (keep ? chooseTowerUse(null) : chooseOrder('bare')) }} shown={shown} {...(canPut && files.length > 0 && { hand: moving.hand })} stage={sharing.on && !sharing.shown && !sharing.problem && !plates.problem ? sharing.fine ? 'Making both files ready…' : 'Sharing the parts over two printers…' : plates.problem ? 'The parts do not lie on a plate like this.' : !printer ? (catalog ? 'Choose your printer, and the plates show here.' : null) : plan && !neededOf(plan, left).length ? null : opening ? 'Getting the model ready…' : plates.working ? busy ?? 'Working on the plates…' : null}
      saving={{ wait: saving ? null : paint.painting ? 'Finish painting the support first.' : wait, busy: saving, save: (made) => void save(made), said: said && `Saved. ${said}`, label: sharing.on ? (sharing.files === 1 ? 'Save the file' : 'Save both files') : undefined, warn: (stuck.length > 0 || (!!printer && !plates.problem && !plates.working)) && <><TinyNote sharing={sharing} parts={sharedParts} disabled={off} /><StuckSupport names={stuck.map(nameOf)} disabled={off} onJoin={() => joinSupport(stuck)} onStudio={() => setSupport('studio')} />{!!printer && !plates.problem && !plates.working && laid.sure && <OneCheck answers={answers} idOf={(key) => String(plates.held.indexOf(key))} onFix={putRight} disabled={off} subject={`model ${s.id}`} post={sharing.on ? undefined : post} keyOf={(part) => plates.held[Number(part)]} seen={heldSaid === 'seen' ? ['held'] : []} told={{ stands: shaky.length > 0 && holdSays('stands'), held: heldSaid && holdSays('held'), thin: thin.length > 0 && <TinyWarning parts={thin} /> }} />}</>, risky: risky.filter(stopsSave).map(shakyWords), lay: off || looked?.whole || layState.busy ? undefined : () => layFor({ keys: toPrint.map((p) => p.key), whole: true, tilting }) }}>
      {problem && <div className="print-problems" data-testid="print-problems"><Problem severity="error" message={problem}>{plates.problem && several && order !== 'layers' && <button type="button" className="btn" data-testid="print-together" onClick={() => chooseOrder('layers')}>Print them all together</button>}{plates.problem && several && <button type="button" className="btn" data-testid="print-plain" onClick={() => setInks({ painted: false })}>One color for each part</button>}</Problem></div>}
      {canPut && moving.said && (
        <div className="print-problems" data-testid="hand-plates">
          {!laying && moving.found.map((f) => <Problem key={f.key} severity={f.severity} message={f.message} />)}
          <p className="print-hint hand-said" role="status"><span>{moving.said}{clear && ' Checked again: the print head has room.'}</span><button type="button" className="btn" disabled={fixed} data-testid="hand-back" onClick={moving.back}>Back to the app’s plates</button></p>
        </div>
      )}
      {!printer && catalog && <Group title="Which printer do you have?">{field}</Group>}
      {printer && now.parts.length > 0 && <PositionForMe parts={toPrint.map((p) => p.key)} picked={how.part} idOf={(key) => String(plates.held.indexOf(key))} ways={waysOut} contact={letting} tilting={tilting} finsIn={finsIn} helped={(key, stands) => helpedBy(stands, { ours: oursNow(key), contact: !!letting && !!contactNo, fins: holding.some((h) => h.key === key && !!h.hold.has.fins), asked: (changes.parts[key]?.fin_hold ?? '0') !== '0' && laid.sure && !plates.working, foot: changes.parts[key]?.joined_foot === '1', left: leftOf(key) })} left={(key) => leftOf(key) ?? 0} disabled={off} />}
      <Group title="How should it print?">
        <Cards<StrategyKind> label="How should it print?" value={way.strategy} options={FIGURE_QUALITIES.map((q) => ({ ...q, note: costNote(costs[wayId(row, q.id)]) }))} disabled={fixed} testId="print-quality" onChoose={(strategy) => chooseSplitWay({ strategy })} />
        {speedNo && <p className="print-hint" data-testid="print-quality-little">{speedNo}</p>}
        {shown && <WallOrder strategy={way.strategy} between={shown.plates.flatMap((q) => q.parts.map((x) => !!x.between))} />}
        <FileLine model />
        <ByPrintsLine printer={printed} cost={costs[wayId(row, way.strategy)]} />
        <LessChanging rows={fineRows} done={lessDone.fine} disabled={off} label="Fine layers where they show" testId="print-fine-less" />
        {printer && <MyRows h={host} tested={false} profile={{ kind: 'model', id: profileName(way.strategy) }} onProfile={(id) => { const strategy = splitProfile(id); if (strategy) chooseSplitWay({ strategy }); }} />}
      </Group>
      {printer && <HowParts h={host} how={how} careBetter={cared.includes(true) && !cared.includes(false)} over={plates.working ? [] : laid.over} shared={sharing.on && laid.sure && Object.values(changes.parts).some((p) => p.print_turn) ? sharedOrderWords(laid, sharing.label) : null} parts={toPrint.map((p) => ({ id: p.key, name: partNamed(s, p) }))} before={costs[`${wayId(row, way.strategy)} how -`]} after={costs[`${wayId(row, way.strategy)} how +`]} layers={layers} together={!plates.shown || plates.working ? null : row === 'layers' ? { words: 'all together', ...(orders.includes('normal') && { inTurn: () => chooseRow('normal') }) } : row === 'plates' ? { words: 'one part on each plate' } : { words: toPrint.length > 1 ? 'one color on each plate' : 'only one part' }} even={plates.even.map(nameOf)} whyEven={howChanged(own) || plates.even.length ? evenOn : null} colorOf={(hex) => to?.spools.find((q) => q.hex.slice(0, 7).toLowerCase() === hex.toLowerCase())?.colour ?? null} />}
      {printer && plates.shown && !plates.problem && !sharing.on && !!loaded.length && <GoesWhere printer={(name ?? '').replace(/^Bambu Lab /, '')} plates={plates.shown.plates.map((p) => ({ filaments: p.uses ?? [], outside: p.outside ?? null }))} filaments={loaded} outside={plates.outside} mainNozzle={!partsToo.includes(printer)} parted={plates.parted} disabled={fixed} onUseNear={useNear}>{plates.outside && <SecondNozzle printerId={printer} disabled={fixed} />}</GoesWhere>}
      {printer && !plates.problem && <TwoPrinters sharing={sharing} parts={sharedParts} printers={printers} loadedOf={loadedOf} disabled={off} />}
      {printer && !plates.problem && <TinyFile sharing={sharing} parts={sharedParts} can={canFine(catalog, printer, sharedParts, way.nozzleMm)} printer={(name ?? '').replace(/^Bambu Lab /, '')} loadedOf={loadedOf} disabled={off} />}
      {printer && many > 1 && <PartsToPrint parts={now.parts.map((p) => ({ key: p.key, name: partNamed(s, p), done: aside.done.includes(p.key), hidden: s.hidden.includes(p.key) }))} pegs={plates.loose ? aside.pegs : null} flat={now.cuts.length > 0 ? lay.on : null} others={others} disabled={fixed} onDone={(key, done) => leaveOut(subject, { done: done ? [...aside.done, key] : aside.done.filter((k) => k !== key) }, splitSubject(null))} onPegs={(pegs) => leaveOut(subject, { pegs }, splitSubject(null))} onFlat={(on) => { leaveOut(subject, { stand: !on }, splitSubject(null)); layFlat(on); }} onKeep={painted || !plates.key || plates.problem ? null : keepThis} onSheet={!plates.key || plates.problem ? null : toSheet} onLose={loseFigure} />}
      {now.cuts.length > 0 && <PartWays disabled={off} />}
      <Group title="Colors" testId="print-colours">
        <ul className="print-colour-list">
          {rows.map((all) => {
            if (all.length < 2) return colourRow(all[0]!, false);
            const main = all.find((c) => c.now) ?? all[0]!, key = `all ${to?.to[main.at]}`, own = painted || many < 2 ? undefined : now.parts.filter((q) => all.some((c) => mainInks(found!.inks!, plan!, now.parts, left).get(q.key) === c.at));
            return (
              <ColourGroup key={key} line={{ ...main, where: whereOf(all.map((c) => c.at), own), dots: all.map((c) => c.key.slice(0, 7)) }} says={`${all.length} colors`} open={open === key} disabled={fixed} onOpen={() => setOpen(open === key ? null : key)} onPick={(spool) => give(all.map((c) => c.key), spool)}>
                {all.map((c) => colourRow(c, true))}
              </ColourGroup>
            );
          })}
        </ul>
        {losing.length > 0 && <p className="print-hint" data-testid="print-losing">{listed(losing.map(nameOf))} {losing.length > 1 ? 'have' : 'has'} other colors too, which do not print. <button type="button" className="link-btn" disabled={fixed} data-testid="print-all-colors" title="Takes longer and uses more filament" onClick={() => setInks({ painted: true })}>Print all colors</button></p>}
        <AlikeShades offers={alikeRows} done={alikeNow(useInks.getState())} disabled={fixed} />
        <FilamentNotes catalog={catalog} products={products} on={on} standing={standing} />
        {joined && <Joined words={joined.words} />}
        {!lines.length && <p className="print-hint" role="status">Looking at the colors…</p>}
        {!orders.length && <Pick label="Color the parts" value={painted ? 'painted' : 'plain'} options={[{ id: 'plain', name: many > 1 ? 'One for each part' : 'One for the model' }, { id: 'painted', name: 'Painted like the model' }]} disabled={fixed} testId="print-painted" onChoose={(v) => setInks({ painted: v === 'painted' })} />}
      </Group>
      <Group title="Order and support">
        <StillOurs disabled={off} />
        {orders.length > 0 ? <PrintOrders ids={orders} value={row} costs={Object.fromEntries(orders.map((o) => [o, costs[wayId(o, way.strategy)]]))} disabled={fixed} onChoose={chooseRow} /> : many > 1 && <Fact label="Print the parts">By color, no changes</Fact>}
        {!sharing.on && painted && <WasteLine cost={costs[wayId(row, way.strategy)]} nameOf={(i) => (plates.held[i] ? nameOf(plates.held[i]) : i === plates.held.length ? 'the loose pegs' : 'another figure')} />}
        <LessChanging rows={[...[...turnRows, ...awayRows].sort((a, b) => b.saved.seconds - a.saved.seconds), ...orderRows]} most={Math.max(0, lessChangingDefaults.shown - fineRows.length)} done={[...lessDone.changes, ...awayDone]} disabled={off} />
        {several && inTurn && <PurgeChoice value={order} shape={shape} pieces={plates.working ? null : plates.shown?.plates.flatMap((p) => p.pieces ?? []) ?? null} costs={Object.fromEntries(SHAPE_WORDS.map((w) => [w.id, costs[shapeId(w.id)]]))} headMm={plates.shown?.headMm} disabled={fixed} onChoose={chooseOrder} />}
        {offersUse && <TowerUse value={keep} costs={{ tower: costs[towerId(null)], ...Object.fromEntries(USEFUL_WORDS.map((w) => [w.id, costs[towerId(w.id)]])) }} actual={plates.working || !plates.shown ? undefined : plates.shown.plates.flatMap((q) => q.pieces ?? [])[0]?.piece ?? null} contact={!!contact && !alone} disabled={fixed} />}
        {printer && painted && !!plan && neededOf(plan, left).length > 1 && <ChangeRows h={host} tower={(!several || !inTurn) && !keep} stops={stops} />}
        <Pick<Support> label="Support" value={support} options={[{ id: 'none', name: 'Ours, smooth' }, ...(now.cuts.length ? [{ id: 'own' as const, name: 'Ours, hard to take off' }] : []), { id: 'studio', name: 'From Bambu Studio' }]} disabled={off} testId="print-support" onChoose={setSupport} />
        {printer && !plates.problem && support !== 'none' && <HardSupportBefore here={here} support={support === 'own' ? 'own' : contactNo ? 'contact' : 'studio'} />}
        {support === 'own' && <p className="print-hint" data-testid="print-own">{plates.working ? 'Working out which parts need ours…' : plates.own ? `${plates.own === 1 ? 'One part gets' : `${plates.own} parts get`} help of our own, to break off after printing. What it does not reach on ${plates.own === 1 ? 'that part' : 'those parts'} has no support. The other parts get smooth support where something hangs. ${HARD_TO_CLEAN}` : 'No part needs ours. Bambu Studio makes none either.'}</p>}
        {support === 'own' && <SmallKept />}
        {!looking && postRows}
        {support === 'own' && !!plates.own && <HoldTouch disabled={off} />}
        {printer && !alone && <SupportContact rolls={rolls} missing={support === 'studio' && !!to && !!catalog && contactMissing(rolls, to.spools, catalog, printer)} tools={tools} value={selectedContact} inTurn={several && inTurn} second={!!plates.outside && withContact.length > 0 && withContact.every((p) => p.outside === contactNo)} used={plates.working || contactNo > 0} disabled={off} />}
        {printer && !alone && <SupportRows h={host} contact={!!contact && !(several && inTurn)} />}
        <button type="button" className="link-btn print-fit" data-testid="print-fit" onClick={openFitTest}>Test how tight it fits</button>
        {printer && <button type="button" className="link-btn print-fit" data-testid="print-let-go" onClick={openLetGoTest}>Test which support comes off</button>}
        {printer && !plates.problem && paint.rows}
        {support === 'none' && <p className="print-hint">Smooth support goes under what hangs. What hangs over the part itself has none and may come out rough.</p>}
      </Group>
      {printer && !plates.problem && <OwnSupport parts={laid.parts.flatMap(({ key, cradle: said }, i) => (said ? [{ key, name: holding[i]!.name, said, on: changes.parts[key]?.own_cradle === undefined || ['2', '3'].includes(changes.parts[key].own_cradle) ? null : changes.parts[key].own_cradle !== '0', ribs: ['2', '3'].includes(changes.parts[key]?.own_cradle ?? '') }] : []))} better={products.length ? ribsWereBetter(catalog, { printerId: printer, productId: products[0]! }) : null} disabled={off} onSet={(keys, on) => { for (const k of keys) changeOwn(subject, k, 'own_cradle', on ? '1' : '0'); }} onKind={(key, legs) => changeOwn(subject, key, 'own_cradle', legs ? '6' : '1')} onRibs={(key, on) => changeOwn(subject, key, 'own_cradle', on ? '2' : null)} onTest={() => void saveContactPiece(catalog!, printer).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'))} />}
      {printer && <BeforePrint catalog={catalog} on={on} products={contact && contactNo ? [...products, contact.productId] : products} />}
      {printer && <SettingGroups h={host} one={{ part: how.part, choose: how.setPart }} figure={{ gloss: moreTime(costs[`${wayId(row, way.strategy)} 1`], costs[`${wayId(row, way.strategy)} 0`], more) }} parts={now.parts.map((p) => ({ id: p.key, name: partNamed(s, p), chosen: !!lay.hand?.[p.key] }))} {...(now.cuts.length > 0 && { more: (part: string) => <PartWay part={part} disabled={off} /> })} />}
      {printer && (
        <Group title="Printer" testId="print-machine">
          {field}
          <Pick label="Nozzle" value={String(way.nozzleMm)} options={[...new Set(model?.presets.map((p) => p.nozzleMm) ?? [way.nozzleMm])].sort((a, b) => a - b).map((d) => ({ id: String(d), name: `${d} mm` }))} disabled={fixed} testId="print-nozzle" onChoose={(d) => chooseSplitWay({ nozzleMm: Number(d) })} />
          {model && <Pick label="Plate" value={way.bedType ?? model.bedTypes.default} options={plateTypesFor(model).map((b) => ({ id: b, name: b }))} disabled={fixed} testId="print-bed" onChoose={(bedType) => chooseSplitWay({ bedType })} />}
        </Group>
      )}
    </PrintPage>
  );
}
