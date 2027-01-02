/** The Print page for parts of several files on shared plates (W-83 a). See docs/design/PRINT_WORKSPACE.md, "Many files, many plates". */
import { useEffect, useMemo, useRef, useState } from 'react';
import { filamentById, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { arrangeDefaults, splitterDefaults } from '@charm-studio/defaults';
import type { StrategyKind } from '@charm-studio/document';
import type { Risk } from '@charm-studio/bambu3mf';
import { sheetFileInWorker, sheetPaintCostInWorker, sheetPaintEndInWorker, sheetPaintInWorker } from '../export/client';
import type { ArrangeBy, SheetStay } from '../export/sheetRuns';
import { useOwned } from '../printing/ownedFilaments';
import { nearness, spoolFor } from '../printing/spools';
import { riskHere, tipLimitFor } from './ruleTest';
import { saveMade, type Made } from '../printing/madeFiles';
import { BALANCED, FIGURE_QUALITIES, choosePrinter, chooseSplitWay, useSplitPrinter } from '../split/plates';
import { fileFacts } from '../split/fileFacts';
import { useOwnedData } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS } from '../ui/printerChoice';
import { useNeeds } from '../inventory/NeedLine';
import { toast } from '../state/app';
import { aboutTime, costGrams, costNote, littleSaved } from './costs';
import { ArrangeWays, ShareWith } from './ArrangeWays';
import { FewestButton } from './FewestButton';
import { CareRow, EdgeRow, HowCost, HowParts, HowRows, ShowOn } from './HowParts';
import { WallOrder } from './WallOrder';
import { Cards, ColourRow, Fact, Group, Pick } from './parts';
import { PrintPage } from './PrintTab';
import { PAIR } from './TwoPrinters';
import { CompareWays } from './CompareWays';
import { GoesWhere } from './GoesWhere';
import { keepHows } from './partHow';
import { savePlatesPicture } from './platesPicture';
import { InOrder } from './InOrder';
import { LayParts } from './LayParts';
import { helpedBy } from './layWords';
import { lidLeft } from './ownSupportWords';
import { OwnSupport } from './OwnSupport';
import { LeftNozzle, PrinterRows } from './PrinterRows';
import { laySheet, laySheetBack, sheetLaid, stopSheetLay, useSheetLay } from './sheetLay';
import { saveContactPiece } from './contactFile';
import type { HeldPart } from './HoldCheck';
import { OneCheck } from './OneCheck';
import { answersOf, type CheckFix } from './checkRules';
import { sameOf, useLayers } from './layers';
import { looksOf } from './looks';
import { markOnly, shakyWords, stopsSave, worstFirst, type ShakyPart } from './standWords';
import { SupportStage } from './SupportStage';
import { SheetDesigns } from './SheetDesigns';
import { SheetList, AddFiles, useFileDrop, type PlaceOf } from './SheetList';
import { changeOwns, choiceOf, giveSpool, holdParts, itemKey, itemName, openSheet, painted, partNames, rearrange, runNames, setHow, setSupport, SHEET, smallApart, stay, takeFewest, turnAway, undoArrange, useSheet } from './sheet';
import { clashWords } from './clashWords';
import { useSheetHow } from './useSheetHow';
import { drawnOf, FEWEST, placesNow, profileWay, shortPrinter, useSheetPlates } from './useSheetPlates';
import type { PrintCost } from '../export/shownPart';
import { shortSpool } from './words';

/** What waits in the Inventory after saving belongs to this. */
const SUBJECT = SHEET, FILE = 'Several files.3mf';

export function SheetPrint({ catalog, failed, back }: { catalog: BambuCatalog | null; failed: boolean; /** Where one came from. */ back: string }) {
  const sheet = useSheet(), printer = useSplitPrinter((s) => s.id), owned = useOwned((o) => o.list);
  const [open, setOpen] = useState<string | null>(null), [colour, setColour] = useState<string | null>(null), [saving, setSaving] = useState(false), [saved, setSaved] = useState<{ of: readonly unknown[]; text: string } | null>(null), [over, drop] = useFileDrop();
  const { held, full } = sheet, lay = useSheetLay();
  useEffect(() => stopSheetLay, []);
  const p = useSheetPlates(catalog, held), { items, seenItems, seen, ready, shown, plateAt } = p, second = sheet.other && sheet.other !== printer ? sheet.other : null, { sides } = p;
  /** The part whose support is painted, and whether two ways are compared. */
  const [paint, setPaint] = useState<string | null>(null), [compare, setCompare] = useState(false);
  useOwnedData();
  const parts = useMemo(() => new Map(sheet.files.flatMap((f) => f.parts).map((q) => [q.id, q])), [sheet.files]), names = useMemo(() => partNames(sheet.files), [sheet.files]), nameOf = (id: string): string => names.get(id) ?? 'A part', nameAt = (i: number): string => { const item = seenItems[i]; return item ? itemName(names, item) : 'A part'; };
  const now = useMemo(() => Object.fromEntries(Object.entries(seen ? placesNow(seen, seenItems) : {}).map(([k, s]) => [k, full.has(k) ? { ...s, full: true as const } : s])), [seen, seenItems, full]), placed = Object.keys(sheet.stays).length > 0;
  const keysOf = (id: string): string[] => items.filter((i) => i.id === id).map(itemKey);
  const placeOf = (id: string): PlaceOf => {
    const on = new Set(seenItems.flatMap((q, i) => (q.id === id && plateAt.has(i) ? [plateAt.get(i)!] : []))), keys = keysOf(id);
    const plate = on.size === 1 ? [...on][0]! : null;
    return { plate, name: plate === null ? null : shown?.plates[plate]?.name ?? null, held: keys.length > 0 && keys.every((k) => held.has(k)) };
  };
  const last = shown?.plates.length ?? 0;
  /** The file of a plate, and which one it is there. A new plate is in the file `or`. */
  const inFile = (plate: number, or: number): { file: number; plate: number } => { const s = sides.find((q) => plate >= q.first && plate < q.first + q.count) ?? sides.find((q) => q.file === or) ?? sides[0]; return { file: s?.file ?? 0, plate: plate < last ? plate - (s?.first ?? 0) : s?.count ?? 0 }; };
  const isOn = (s: SheetStay, at: { file: number; plate: number }): boolean => s.plate === at.plate && (s.file ?? 0) === at.file;
  /** Everything stays where it is now, but for these. */
  const put = (change: Parameters<typeof stay>[0]): void => stay({ ...now, ...change });
  const move = (part: string, by: readonly [number, number]): void => { const item = seenItems[Number(part)], key = item && itemKey(item), at = key ? now[key] : undefined; if (key && at?.at) put({ [key]: { ...at, at: { ...at.at, x: at.at.x + by[0], y: at.at.y + by[1] } } }); };
  const keysTo = (keys: readonly string[], plate: number): void => put(Object.fromEntries(keys.flatMap((k) => { const s = now[k], to = s && inFile(plate, s.file ?? 0); return !s || !to || isOn(s, to) ? [] : [[k, { plate: to.plate, ...(to.file && { file: to.file as 1 | 2 }) }]]; })));
  const toPlate = (id: string, plate: number): void => keysTo(keysOf(id), plate);
  const hold = (keys: readonly string[], on: boolean, plate = false): void => {
    holdParts(keys, on, plate);
    // What is held stays; so does the rest, until it is arranged again.
    if (on) put(plate ? Object.fromEntries(keys.flatMap((k) => (now[k] ? [[k, { ...now[k], full: true as const }]] : []))) : {});
  };
  const arrange = (): void => stay(Object.fromEntries([...Object.keys(sheet.stays), ...Object.keys(now)].map((k) => [k, held.has(k) ? now[k] ?? sheet.stays[k] ?? null : null])));
  /** Another way to arrange them all, but for what is held. */
  const take = (change: Parameters<typeof rearrange>[0]): void => {
    // Without the second printer, or with another one, nothing stays there.
    const stays = change.other === undefined ? held : new Set([...held].filter((k) => (now[k] ?? sheet.stays[k])?.file !== 1));
    rearrange(change, stays);
  };
  const plateKeys = (plate: number): string[] => { const on = inFile(plate, 0); return Object.entries(now).filter(([, s]) => isOn(s, on)).map(([k]) => k); };

  const picked = open === null ? null : seenItems.findIndex((i) => i.id === open), pick = picked === null || picked < 0 ? null : String(picked);
  useEffect(() => { if (open !== null && !parts.has(open)) setOpen(null); }, [parts, open]);
  // One that was turned, made larger or taken away is not painted as it was.
  const work = paint === null ? undefined : parts.get(paint), begun = useRef(work);
  useEffect(() => { if (paint !== null && begun.current && work !== begun.current) setPaint(null); begun.current = work; }, [paint, work]);
  const printing = useMemo(() => [...parts.values()].filter((q) => !choiceOf(sheet.choices, q.id).done), [parts, sheet.choices]), called = printing.map(({ id }) => ({ id, name: nameOf(id) })), each = useSheetHow({ catalog, plates: p, parts: printing, open, onOpen: setOpen, disabled: saving || !!work }), { h, how } = each, blocked = how.orders.some((o) => o.clashes.length);
  const costs = useMemo(() => { const { job } = p; return job && (() => sheetPaintCostInWorker(job)); }, [p.job]); // eslint-disable-line react-hooks/exhaustive-deps
  const common = COMMON_PRINTERS.flatMap((id) => catalog?.printers.find((q) => q.id === id) ?? []), printers = [...common, ...(catalog?.printers.filter((q) => !COMMON_PRINTERS.includes(q.id)) ?? [])].map(({ id, name }) => ({ id, name })), name = catalog && printer ? printerById(catalog, printer)?.name : undefined;
  /** What a profile takes, as the parts are arranged now. */
  const takes = (q: StrategyKind): PrintCost | undefined => (q === p.strategy ? (ready ? seen!.cost : undefined) : p.costs[profileWay(q)]);
  const clashes = ready ? seen!.runs.flatMap((r) => r.clashes) : [], wrong = clashes.filter((c) => c.why !== 'room' && c.why !== 'left'), cost = ready && !('problem' in seen!.cost) ? seen!.cost : null, needs = useNeeds(cost ?? undefined, SUBJECT, [...new Set(ready ? seen!.runs.map((r) => r.printerId) : printer ? [printer] : [])]), fewest = sheet.arrange === 'plates' ? sheet.before?.fewest ?? null : null, smalls = printing.filter((q) => Math.max(...q.sizeMm) <= arrangeDefaults.smallMm).length, byHand = Object.keys(sheet.stays).some((k) => !held.has(k)), small = p.job?.arrange === 'small';
  /** What the plates are for: the printers that have something to do, and the nozzle where it is not the chosen one. */
  const of = ready ? seen!.runs : [], printersOf = [...new Set(of.map((r) => r.printerId))], nozzles = [...new Set(of.map((r) => r.nozzleMm ?? p.way.nozzleMm))], on = printersOf.length ? `${printersOf.map((id) => printerById(catalog!, id)?.name ?? id).join(' and ')}${nozzles.length === 1 ? `, ${nozzles[0]} mm nozzle` : ''}` : name ? `${name}, ${p.way.nozzleMm} mm nozzle` : null;
  const wait = failed ? 'The list of printers did not load. Reload the page to try again.' : !catalog ? 'Getting the printers…' : !printer ? 'Choose your printer first.' : sheet.reading ? 'Reading the files…' : !items.length ? 'Tick a part to print.' : p.problem ? 'Something needs fixing first, see above.' : !p.job ? 'Choose a filament for each color.' : !ready ? 'Laying out the plates…' : work ? 'Finish painting the support first.' : blocked ? 'Change the print order first: the printer would hit a part that is done.' : wrong.length ? 'Two parts are in each other’s way, see above.' : null;
  const make = async (): Promise<Made | null> => {
    const { job, of } = p;
    if (!job) return null;
    const files = await sheetFileInWorker(job), tags = runNames(files, job, (id) => shortPrinter(job.catalog, id), !!job.other), all: Made['files'] = [], names: string[] = [];
    let n = 0;
    for (const [k, { result: f, printerId, nozzleMm }] of files.entries()) {
      if (!f.ok) { toast(f.issues.find((i) => i.severity === 'error')?.message ?? 'The project could not be made.', 'error'); return null; }
      // Each printer and nozzle has a file of its own, with a name that says so.
      const file = FILE.replace('.3mf', `${tags[k] ? `, ${tags[k]}` : ''}.3mf`);
      n += f.plates.length;
      names.push(file);
      all.push({ file, bytes: f.bytes, type: 'application/octet-stream', pieces: f.pieces, ...(f.needs && { job: { subject: SUBJECT, printer: { id: printerId, name: printerById(job.catalog, printerId)?.name ?? printerId }, name: 'Several files', about: true, uses: f.needs, facts: fileFacts(printerById(job.catalog, printerId)?.name ?? printerId, nozzleMm ?? splitterDefaults.project.nozzleMm, f) } }) });
    }
    return { files: all, told: () => { keepHows([...parts.values()].filter((q) => !choiceOf(sheet.choices, q.id).done), sheet.hows); setSaved({ of, text: `${names.join(' and ')}, ${n} ${n === 1 ? 'plate' : 'plates'}.` }); toast(`Saved ${names.join(' and ')}. Open ${names.length > 1 ? 'them' : 'it'} in Bambu Studio and slice ${names.length > 1 ? 'them' : 'it'} there.`, 'success'); } };
  };
  const save = async (made: Made | null): Promise<void> => { setSaving(true); try { await saveMade(made ?? (await make())); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } finally { setSaving(false); } };
  // How each part prints, once for each, however many of it there are: the one that stands worst.
  const lying = [...(ready ? seen!.runs : []).flatMap((r) => { const { look } = r; return look.ok ? look.holds.flatMap((hold, k): (HeldPart & { risk: Risk | null })[] => { const i = r.items[k], item = i === undefined ? undefined : seenItems[i]; return item ? [{ key: item.id, part: String(i), name: nameOf(item.id), hold, feet: true, stand: look.stands[k] ?? null, risk: look.risks[k] ?? null }] : []; }) : []; })
    .reduce((m, q) => { const was = m.get(q.key); return was && (was.risk || !q.risk) ? m : m.set(q.key, q); }, new Map<string, HeldPart & { risk: Risk | null }>()).values()];
  // Stricter where a tip fell in the test of the limits.
  const tipMm2 = tipLimitFor(catalog, printer, p.to.spools.map((q) => q.productId));
  const risky = worstFirst(lying.flatMap(({ risk, ...q }): ShakyPart[] => (risk ? [{ key: q.key, part: q.part, name: q.name, risk: riskHere(risk, q.hold, tipMm2), stand: q.stand }] : [])));
  /** Our own support: what is said of it for each part, where one can be made, and the parts that have it. */
  const smooth = new Map((ready ? seen!.runs : []).flatMap(({ look, items: of }) => (look.ok ? look.cradles.flatMap((said, k) => { const item = seenItems[of[k]!]; return item ? [[item.id, said] as const] : []; }) : []))), oursOn = (id: string): boolean => ['1', '6'].includes(sheet.hows[id]?.own?.own_cradle ?? ''), ours = (id: string): (() => void) | null => (smooth.get(id)?.can && !oursOn(id) ? () => changeOwns(id, 'own_cradle', '1') : null);
  const laid = useMemo(() => sheetLaid(lay, sheet.files), [lay, sheet.files]), /** Copies lie alike: with one of them held, none is turned. */ free = called.filter(({ id }) => !keysOf(id).some((k) => held.has(k))).map(({ id, name }) => ({ key: id, name }));
  const kept = useLayers((l) => l.kept), sliced = kept && sameOf(p.of, kept.of) ? kept : null, answers = answersOf({
    parts: lying, risky, moved: [], tiny: [], support: sheet.support ? 'studio' : 'none', laid: (id) => laid.some((q) => q.key === id) || lay.still.includes(id), ways: { ours: (id) => !!ours(id), cut: false }, clash: wrong.length > 0, alone: true,
    layers: sliced && { seen: [...sliced.plates].flatMap(([key, plate]) => looksOf(plate).map((row) => ({ row, plate, key }))), whole: !!shown?.plates.every((q) => sliced.plates.has(q.key)) },
  });
  const putRight = (fix: CheckFix, ids: readonly string[]): void => { if (fix === 'lay') return void laySheet(ids); for (const id of ids) if (fix === 'ours') ours(id)?.(); else setHow(id, { foot: true }); };
  const spools = new Map(p.to.spools.map((s) => [s.hex.toUpperCase(), shortSpool(s.product, s.colour)])), field = <><Pick label="Printer" value={printer ?? ''} options={[...(printer ? [] : [{ id: '', name: 'Choose…' }]), ...printers]} testId="print-printer" onChoose={(id) => choosePrinter(id || null)} />
    {sheet.files.map((f) => f.printerNote && <p key={f.id} className="sheet-problem" role="alert">{f.printerNote}</p>)}</>;
  const whose = (hex: string): string => { const of = [...parts.values()].filter((q) => q.hexes.includes(hex)); return of.length > 1 ? `${nameOf(of[0]!.id)} and ${of.length - 1} more` : of[0] ? nameOf(of[0].id) : 'A part'; };
  if (!sheet.files.length) return (
    <div className="print-nothing sheet-start" data-testid="sheet-start" data-over={over} {...drop}>
      <h2>Print several files together</h2>
      <p>Add 3MF, STL, OBJ or GLB files, or designs you saved. Their parts share plates, so there is less to change and to wait for.</p>
      {sheet.problems.map((t) => <p key={t} className="sheet-problem" role="alert" data-testid="sheet-problem">{t}</p>)}
      <p role="status" hidden={!sheet.reading}>{sheet.reading && `Reading ${sheet.reading}…`}</p>
      <div className="sheet-tools"><AddFiles primary disabled={!!sheet.reading}>Add files</AddFiles><SheetDesigns disabled={!!sheet.reading} /><button type="button" className="btn" data-testid="sheet-back" onClick={() => openSheet(false)}>Back</button></div>
    </div>
  );
  return (
    <div className="sheet-page" data-testid="sheet-page" data-over={over} {...drop}>
      <PrintPage subject={SUBJECT} needs={needs} name="Several files" on={on} shown={shown} back={{ label: back, go: () => openSheet(false) }}
        stage={sheet.reading ? `Reading ${sheet.reading}…` : p.job && !ready && !p.problem ? 'Laying out the plates…' : null}
        over={work && <SupportStage key={work.id} name={work.name} hides={!!work.hides} off={!sheet.support || sheet.hows[work.id]?.support === 'none'} begin={() => sheetPaintInWorker(work.id)} costs={costs} onEnd={(keep) => void sheetPaintEndInWorker(keep).catch(() => null).then((q) => { setPaint(null); if (q) painted(q); })} />}
        how={{ ...how.look, onPart: (id) => { const on = id === null ? undefined : seenItems[Number(id)]?.id; if (on !== undefined) setOpen(on); } }}
        hand={{ pick, movable: (id) => { const item = seenItems[Number(id)]; return !!item && !!now[itemKey(item)]; }, disabled: !ready || saving, move, drop: (id, plate) => toPlate(id, plate), choose: (part) => { const id = seenItems[Number(part)]?.id; if (id !== undefined) setOpen(open === id ? null : id); }, picked: (part) => open !== null && seenItems[Number(part)]?.id === open, to: (part, plate) => { const item = seenItems[Number(part)]; if (item) keysTo([itemKey(item)], plate); }, held: (plate) => { const keys = plateKeys(plate); return keys.length > 0 && keys.every((k) => held.has(k)); }, hold: (plate, on) => hold(plateKeys(plate), on, true) }}
        sliced={{ subject: SUBJECT, of: p.of, make, printer: on, names: spools }}
        saving={{ wait: saving ? null : wait, busy: saving, save: (made) => void save(made), said: saved?.of === p.of ? `Saved. ${saved.text}` : null, risky: risky.filter(stopsSave).map(shakyWords), warn: ready && lying.length > 0 && <OneCheck answers={answers} idOf={(id) => lying.find((q) => q.key === id)?.part ?? ''} onFix={putRight} disabled={saving || !!work} subject={SUBJECT} told={{ stands: risky.some((q) => !markOnly(q)) && <InOrder shaky={risky.filter((q) => !markOnly(q))} ways={{ turn: (id) => turnAway(id, true), foot: (id) => setHow(id, { foot: true }), ours: () => null, cut: null }} disabled={saving || !!work} /> }} /> }}>
        {(p.problem || clashes.length > 0) && <div className="print-problems" data-testid="print-problems">{p.problem && <Problem severity="error" message={p.problem} />}{clashes.map((c) => <Problem key={`${c.why} ${c.parts.join()}`} severity={c.why === 'room' ? 'warning' : 'error'} message={clashWords(c, nameAt)} />)}{wrong.length > 0 && <button type="button" className="btn" data-testid="sheet-fix" onClick={arrange}>Arrange again</button>}</div>}
        {!printer && catalog && <Group title="Which printer do you have?">{field}</Group>}
        {printer && catalog && <LeftNozzle catalog={catalog} printer={printer} way={p.way} disabled={saving} />}
        {printer && printing.length > 0 && <LayParts parts={free} picked={open} idOf={(id) => String(seenItems.findIndex((i) => i.id === id))} state={{ busy: lay.busy, problem: lay.problem, said: laid.length ? laid : null }} helped={(id, stands) => helpedBy(stands, { ours: oursOn(id) && !smooth.get(id)?.lid, contact: false, fins: false, asked: false, foot: !!sheet.hows[id]?.foot, left: lidLeft(smooth.get(id)) })} left={(id) => lidLeft(smooth.get(id)) ?? 0} stays="Parts that you hold in their place stay as they are, with all their copies."
          ways={{ lay: (keys) => void laySheet(keys), stop: stopSheetLay, undo: () => void laySheetBack(free.map((p) => p.key), true), back: (id) => void laySheetBack([id], false), foot: (id) => setHow(id, { foot: true }), ours }} disabled={saving || !!work || !!sheet.reading} />}
        <SheetList sheet={sheet} plates={last} placeOf={placeOf} open={open} onOpen={setOpen} onPlate={toPlate} onHold={(id, on) => hold(keysOf(id), on)} onArrange={arrange} placed={placed} sides={second && !small ? [printer!, second].map((id) => shortPrinter(catalog, id)) : null} plateNames={sides.length > 1 || sides[0]?.name ? shown?.plates.map((q) => q.name) ?? null : null} disabled={saving || !!work} onSend={(id, k) => take({ sent: { ...sheet.sent, [id]: k } })} onPaint={setPaint} tall={new Set(risky.filter(markOnly).map((q) => q.key))}
          prints={each.part !== null && h.base && <><HowRows brief h={h} how={how} parts={called} layers={each.layers} whyEven={null} />{(how.view !== 'colors' || h.own.parts[each.part]) && <ShowOn brief how={how} />}<HowCost h={h} before={each.before} after={each.after} /></>} more={each.part !== null && h.base && <div className="sheet-prints"><EdgeRow h={h} how={how} part={each.part} /><CareRow h={h} how={how} part={each.part} better={false} /></div>} />
        {items.length > 1 && p.job ? (
          <ArrangeWays ways={p.ways} value={p.job.arrange} took={ready && p.job.arrange === 'fast' ? seen!.way : null} costs={p.costs} hand={byHand ? (ready ? seen!.cost : null) : undefined} undo={!!sheet.before && !fewest} disabled={saving} onChoose={(arrange) => take({ arrange })} onUndo={undoArrange} onCompare={() => setCompare(true)}
            first={<FewestButton now={ready ? seen!.cost : null} then={p.costs[FEWEST]} words={p.joined.words} done={fewest} small={p.job.fine?.nozzleMm && smalls ? { parts: smalls, nozzleMm: p.job.fine.nozzleMm } : null} disabled={saving || !!work || (!ready && !p.problem)} onUndo={undoArrange} onSmall={smallApart}
              onTake={() => { if (p.better) takeFewest(held, p.better, p.joined.words, ready ? seen!.cost : null); }} />}>
            <ShareWith on={!!second} other={second ?? PAIR.find((id) => id !== printer)!} printers={printers.filter((q) => q.id !== printer)} sides={second && ready ? p.sides : []} small={small} disabled={saving} onChoose={(other) => take({ other })} />
          </ArrangeWays>
        ) : cost && <Fact label="It takes" testId="sheet-cost">{aboutTime(cost.seconds)}, {costGrams(cost)}</Fact>}
        <Group title="How should it print?"><Cards<StrategyKind> label="How should it print?" value={p.strategy} options={FIGURE_QUALITIES.map((q) => ({ ...q, note: costNote(takes(q.id)) }))} disabled={saving} testId="print-quality" onChoose={(strategy) => chooseSplitWay({ strategy })} />{littleSaved(takes('figure-speed'), takes(BALANCED)) && <p className="print-hint" data-testid="print-quality-little">{littleSaved(takes('figure-speed'), takes(BALANCED))}</p>}{shown && <WallOrder strategy={p.strategy} between={shown.plates.flatMap((q) => q.parts.map((x) => !!x.between))} />}</Group>
        {printing.length > 0 && <HowParts list h={h} how={how} parts={called} layers={each.layers} before={each.before} after={each.after} even={each.even.map(nameOf)} whyEven={null} over={ready ? each.over : []} together={!ready || printing.some((q) => q.painted) ? null : { words: items.length > 1 ? 'one color on each plate' : 'only one part' }} colorOf={(hex) => p.to.spools.find((q) => q.hex.slice(0, 7).toLowerCase() === hex.toLowerCase())?.colour ?? null} />}
        <Group title="Colors" testId="print-colours">
          <ul className="print-colour-list">{p.plan.map((ink) => {
            const best = spoolFor(ink);
            return <ColourRow key={ink.hex} open={colour === ink.hex} disabled={saving} onOpen={() => setColour(colour === ink.hex ? null : ink.hex)} onPick={(s) => { giveSpool(ink.hex, s); setColour(null); }} line={{ key: ink.hex, where: whose(ink.hex), hex: ink.hex, now: best ? { name: best.spool.product, colour: best.spool.colour, hex: best.spool.hex, productId: catalog && filamentById(catalog, best.spool.productId) ? best.spool.productId : null } : null, have: !owned.length || !best ? null : ink.has, near: !ink.has && ink.own ? { spool: ink.own.spool, words: nearness(ink.own.distance) } : null }} />;
          })}</ul>
        </Group>
        <Pick<'studio' | 'none'> label="Support" value={sheet.support ? 'studio' : 'none'} options={[{ id: 'none', name: 'None' }, { id: 'studio', name: 'From Bambu Studio' }]} disabled={saving} testId="print-support" onChoose={(v) => setSupport(v === 'studio')} />
        {printer && !p.problem && <OwnSupport parts={called.flatMap(({ id, name }) => { const said = smooth.get(id); return said ? [{ key: id, name, said, on: oursOn(id), ribs: false }] : []; })} better={null} disabled={saving || !!work} onSet={(ids, on) => { for (const id of ids) changeOwns(id, 'own_cradle', on ? '1' : null); }} onKind={(id, legs) => changeOwns(id, 'own_cradle', legs ? '6' : '1')} onRibs={null} onTest={() => void saveContactPiece(catalog!, printer).catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'))} />}
        {printer && catalog && <PrinterRows catalog={catalog} printer={printer} way={p.way} disabled={saving}>{field}</PrinterRows>}
        {ready && shown && (
          <details className="sheet-printer" data-testid="sheet-at-printer">
            <summary>At the printer</summary>
            {seen!.runs.map((r, k) => r.look.ok && <GoesWhere key={sides[k]!.file} inside printer={sides[k]!.name || shortPrinter(catalog, r.printerId)} plates={r.look.plates.map((filaments, i) => ({ filaments, outside: r.look.ok ? r.look.outside?.[i] ?? null : null }))} filaments={r.look.given.map((g) => { const s = p.to.spools[g - 1]; return { name: s?.product ?? 'Filament', colour: s?.colour ?? '', hex: s?.hex ?? '#888888', have: null, near: null }; })} />)}
            <button type="button" className="btn" data-testid="sheet-picture" onClick={() => void savePlatesPicture(shown, 'Several files').catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), 'error'))}>Save a picture of the plates</button>
          </details>
        )}
      </PrintPage>
      {compare && ready && p.asked && <CompareWays ways={p.ways} now={byHand ? 'hand' : p.job!.arrange as ArrangeBy} here={{ shown, cost: seen!.cost }} asked={p.asked} draw={(q) => drawnOf(q, p.drawnFor).shown} onTake={(arrange) => { setCompare(false); take({ arrange }); }} onClose={() => setCompare(false)} />}
    </div>
  );
}
