/** The Print page for a design of the Cookie Cutter or the 3D Editor. Saves with `exportBambu`, like the older windows. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { isBetween } from '@charm-studio/bambu3mf';
import { plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { commands, joinedSet, sideOf, type PartSupport, type StrategyKind } from '@charm-studio/document';
import { fileInUse, fileRules, fitting, NO_CHANGES } from '@charm-studio/printopt';
import { EXPORT_QUALITIES, thinLinesIn, type ExportQuality } from '../printing/exportQuality';
import { choosePrintOrder, offersOrder, usePrintOrder } from '../printing/printOrder';
import { designSubject, fixedIds, holdsCookieParts } from '../printing/ownPrint';
import { putPiece } from '../printing/purgePlaces';
import { arrangeAll, checkProject, exportBambu, planFor, runPrinting, setApart, setExportQuality, setPrinter, usePrinting } from '../printing/printing';
import { saveMade, type Made } from '../printing/madeFiles';
import type { PrintCost } from '../export/shownPart';
import { usePieceShape } from '../split/plates';
import { docStore, useApp } from '../state/app';
import { designName } from '../state/designs';
import { goToTab } from '../ui/AppTabs';
import { Problem } from '../ui/Problem';
import { ByPrintsLine } from './ByPrintsLine';
import { COMMON_PRINTERS, setupForModel } from '../ui/printerChoice';
import { CutterNote, HandleNozzle, HandlesTogether, SidesTogether } from '../ui/save/HandleNotes';
import { WordsBackwards } from '../ui/WordsBackwards';
import { changeDesign, changesOf, type DesignColour, DESIGN_QUALITIES, OWN_QUALITY, printedNodes, setDesignChanges, setSupportOfAll, settableNodes, supportOf, withoutExtras } from './designChoices';
import { ownPrintDefaults } from '@charm-studio/defaults';
import { holdWith } from '@charm-studio/bambu3mf/hold';
import { HoldCheck, weakOf, type HeldPart } from './HoldCheck';
import { OneLine } from './OneCheck';
import { useDesignHolds } from './useDesignHolds';
import { designLaid, layable, layDesign, layDesignBack, stopDesignLay, useDesignLay } from './designLay';
import { LayParts } from './LayParts';
import { addOpenDesign } from './sheet';
import { GoesWhere, type Loaded } from './GoesWhere';
import { BeforePrint, FilamentNotes } from './BeforePrint';
import type { PrintsOn } from './filamentNote';
import { useNeeds } from '../inventory/NeedLine';
import { costNote } from './costs';
import { costId, ORDERS, rowOrder, shapeId, useDesignCosts } from './designCosts';
import { isTurns, PrintOrders, PurgeChoice } from './PrintOrders';
import { SHAPE_WORDS } from './pieceShapes';
import type { ShownPiece } from './plates';
import { printColourWith, useDesignPrint } from './designSource';
import { FileLine } from './FileLine';
import { WallOrder } from './WallOrder';
import { Cards, ColourGroup, ColourRow, Fact, Group, Pick } from './parts';
import { Nothing, PrintPage } from './PrintTab';
import { fileRinse, rinseStops } from '../printing/contact';
import { ChangeRows, MyRows, SettingGroups, SupportRows } from './SettingGroups';
import { useBase, type SettingsHost } from './SettingRows';

/** Short enough for a card; the whole meaning is in the standard and in the older window. */
const COOKIE_TEXT: Record<ExportQuality, string> = { fast: 'Thick layers, you see them', fine: 'Fine where it shows', ultra: 'Takes much longer', shapes: 'Without print settings' };
const COOKIE_QUALITIES = EXPORT_QUALITIES.map((q) => ({ id: q.id, name: q.name, text: COOKIE_TEXT[q.id], ...(q.id === 'shapes' && { wide: true }) }));

export function DesignPrint({ catalog, failed: noList }: { catalog: BambuCatalog | null; failed: boolean }) {
  const { project, results, changes, quality, order, shapes, rep, placement, plates, colours, parts, printer, handlesOnly, cookie, ask, issues, wait, sliced } = useDesignPrint(catalog, noList), exporting = usePrinting((s) => s.exporting), told = usePrinting((s) => s.lastExport);
  const [open, setOpen] = useState<string | null>(null), [saved, setSaved] = useState<{ project: object; quality: string; order: string; changes: object; files: string[] } | null>(null);
  const file = fileInUse(project), inFile = !!file, fixed = useMemo(() => fixedIds(project), [project]);
  // What the profile alone would print, which the settings start from. The quality and the order are read inside.
  const profile = useMemo(() => (shapes || handlesOnly ? null : planFor(inFile ? project : withoutExtras(project), results, catalog, NO_CHANGES)), [project, results, catalog, quality, order, inFile, shapes, handlesOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = useBase(profile, fixed), wanted = useMemo(() => (inFile ? changes : changesOf(project, changes)), [project, changes, inFile]), own = useMemo(() => (known.plan ? fitting(wanted, known.plan.machinePreset, known.process) : wanted), [wanted, known]);
  const host: SettingsHost = { ...known, own, wanted, disabled: exporting, change: (part, key, value) => void runPrinting('Print setting', () => changeDesign(part, key, value, inFile)), setAll: (next) => void runPrinting('Print settings', () => setDesignChanges(next, inFile)) };
  // Of an opened file with the changes made here, by the same rules as the saved one.
  const rules = useMemo(() => (inFile && catalog && rep.plan?.ok && rep.plan.plan.fromFile ? fileRules(project, rep.plan.plan, checkProject(project, results, catalog).plateOf) : null), [inFile, catalog, rep, project, results]);
  // An opened file has its own layers: the slice is compared with them.
  const kept = rep.plan?.ok ? rep.plan.plan.fromFile?.layers : undefined, shown = useMemo(() => (kept && Object.keys(kept).length ? { ...plates.shown, plates: plates.shown.plates.map((p) => ({ ...p, parts: p.parts.map((q) => (kept[q.id] ? { ...q, layers: kept[q.id]! } : q)) })) } : plates.shown), [plates.shown, kept]);
  const rinsing = rules ? fileRinse(rules.rinse, plates.shown.plates.map((p) => p.plate - 1)) : rinseStops(plates.shown.plates, (n) => project.printing.filaments[n - 1]?.type);
  const { costs, now: takes } = useDesignCosts(catalog, wait === null, sliced.none === undefined ? sliced.of : null), shape = usePieceShape((s) => s.shape), strategy = project.printing.optimisation.strategy;
  const subject = designSubject(project), needs = useNeeds(takes, subject);
  // Handles and locks keep the brim of their standard. Their first layer was settled there.
  const checked = useMemo(() => (shapes || handlesOnly || !printer || inFile || plates.problem ? [] : plates.shown.plates.flatMap((p) => p.parts.map((q) => q.id)).filter((id) => !fixed.has(id))), [plates.shown, plates.problem, fixed, shapes, handlesOnly, printer, inFile]), holds = useDesignHolds(project, results, checked, !plates.working);
  const holding = checked.flatMap((id): HeldPart[] => { const h = holds.get(id), n = project.nodes[id]; return h && n ? [{ key: id, part: id, name: n.name, feet: false, hold: holdWith(h, { brimMm: n.brim === 'full' ? Number(changes.parts[id]?.brim_width ?? changes.all.brim_width ?? ownPrintDefaults.usualBrimMm) : 0, foot: false }) }] : []; });
  // Cookie parts keep the side of their standard, and an opened file its own places.
  const lay = useDesignLay(), turnable = useMemo(() => (cookie || shapes || handlesOnly || inFile || !printer ? [] : layable(project)), [cookie, shapes, handlesOnly, inFile, printer, project]), laid = useMemo(() => designLaid(lay, project, results), [lay, project, results]);
  useEffect(() => stopDesignLay, []);
  if (!parts.length) return <Nothing title="All parts are hidden" go="your design" onGo={() => goToTab(useApp.getState().project.rootIds.length ? 'editor' : 'cookie')}>Show a part first, then come back here.</Nothing>;

  const done = saved && saved.project === project && saved.quality === quality && saved.order === `${order} ${shape}` && saved.changes === changes ? saved.files : null;
  const save = async (made: Made | null): Promise<void> => {
    const got = made ? { files: await saveMade(made), of: made.of ?? project } : await exportBambu(), files = got?.files;
    // As it was when the file was made: what was changed since is not in it.
    if (files) setSaved({ project: got!.of, quality, order: `${order} ${shape}`, changes, files });
  };
  // What only the making of the file could tell, such as a second piece of a part under the plate; said here where it was not said before.
  const late = done && told && done.includes(told.file) ? told.issues.filter((i) => i.severity !== 'info' && !issues.some((q) => q.message === i.message)) : [];
  const settable = !shapes && !handlesOnly && !!printer, arachne = settable && !file ? thinLinesIn(rep.plan) : null, together = plates.shown.plates.some((p) => p.filaments > 1), supported = supportOf(project);
  const setStrategy = (s: StrategyKind): void => { if (s !== strategy) void runPrinting('Print quality', () => commands.setOptimisation(docStore, { strategy: s, custom: project.printing.optimisation.custom })); };
  /** One row for each filament, with all that is printed with it. */
  const rows = [...colours.reduce((m, c) => { const k = c.now ? `${c.now.productId} ${c.now.name} ${c.now.colour}` : c.key; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map<string, DesignColour[]>())];
  const sizes = [...new Set(printer?.nozzles.map((n) => n.diameterMm) ?? [])], products = colours.flatMap((c) => c.now?.productId ?? []), on: PrintsOn | null = printer && sizes.length === 1 ? { modelId: printer.modelId, nozzleMm: sizes[0]!, bedType: printer.bedType } : null;
  const row = (c: DesignColour, in_: boolean) => <ColourRow key={c.key} inOne={in_} line={in_ ? { ...c, have: null } : c} open={open === c.key} disabled={exporting} onOpen={() => setOpen(open === c.key ? null : c.key)} onPick={(s) => pick(c.on, s.productId, s.colour)} />;
  const pick = (on: DesignColour['on'], productId: string, colour: string): void => { if (printColourWith(catalog, on, productId, colour)) setOpen(null); };
  /** The filaments by their numbers in the file. */
  const loaded = project.printing.filaments.map((f): Loaded => { const mine = colours.filter((q) => q.now?.name === f.name && q.now.colour === f.colourName), c = mine[0]; return { name: f.name, colour: f.colourName, hex: f.hex, have: c?.have ?? null, near: c?.near ?? null, ...(c && { use: ({ productId, colour }) => { for (const q of mine) pick(q.on, productId, colour); } }) }; });
  return (
    <PrintPage subject={subject} needs={needs} name={designName(project)} on={printer && `${printer.modelName}, ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ')} mm`} sliced={sliced} purge={{ disabled: exporting, move: (part, at) => putPiece(designSubject(project), part, at), off: () => choosePrintOrder('bare') }} shown={shown} stage={plates.problem ?? (plates.working ? 'Working on the plates…' : null)}
      saving={{ wait, busy: exporting, save: (made) => void save(made), said: done && `Saved ${done.join(', ')}. Open ${done.length > 1 ? 'them' : 'it'} in Bambu Studio from your Downloads folder.`, warn: holding.some((h) => !h.hold.fine || h.hold.need !== 'ok') && <OneLine id="held" light={weakOf(holding).length ? 'look' : 'good'} line={weakOf(holding).length ? `${weakOf(holding).length} ${weakOf(holding).length > 1 ? 'parts' : 'part'} may come off the plate` : 'Holds on the plate'}><HoldCheck parts={holding} disabled={exporting} onFix={(weak) => { for (const p of weak) changeDesign(p.key, 'brim_type', 'outer_only', false); }} onRemove={(keys) => { for (const k of keys) changeDesign(k, 'brim_type', null, false); }} /></OneLine> }}>
      <WordsBackwards />
      {late.map((i, k) => <Problem key={k} severity={i.severity} message={i.message} testId="print-late" />)}
      {(issues.length > 0 || !shapes) && (
        <div className="print-problems" data-testid="print-problems">
          {!ask && issues.map((i, k) => <Problem key={k} severity={i.severity} message={i.message} />)}
          {placement.length > 0 && !shapes && <button type="button" className="btn" data-testid="print-arrange" onClick={() => void arrangeAll()}>Arrange for me</button>}
          <SidesTogether /><HandleNozzle /><HandlesTogether />
        </div>
      )}
      {ask && <Group title="Which printer do you have?"><DesignPrinter catalog={catalog} only /></Group>}
      {turnable.length > 0 && <LayParts parts={turnable.map((n) => ({ key: n.id, name: n.name }))} idOf={(id) => id} state={{ busy: lay.busy, problem: lay.problem, said: laid.length ? laid : null }} helped={() => null} stays="Parts that are locked stay as they are. In Edit, Undo takes it back too."
        ways={{ lay: (keys) => void layDesign(keys), stop: stopDesignLay, undo: () => void layDesignBack(), back: (id) => void layDesignBack([id]), ours: (id) => () => void addOpenDesign(designName(project), project, [id]) }} disabled={exporting} />}
      <Group title="How should it print?">
        {handlesOnly ? <p className="print-fact">Fine layers for the part that goes into the stamp, normal ones above. Handles have only this one.</p>
          : cookie ? <><Cards label="How should it print?" value={quality} options={COOKIE_QUALITIES} disabled={exporting} testId="print-quality" onChoose={setExportQuality} />{!shapes && <CutterNote plan={rep.plan} />}{shapes && <p className="print-fact" data-testid="print-walls">In Bambu Studio, set Wall generator to Arachne for small text and artwork.</p>}</>
            : file ? null
              : <Cards<StrategyKind> label="How should it print?" value={strategy} options={(strategy === 'custom' ? [...DESIGN_QUALITIES, OWN_QUALITY] : DESIGN_QUALITIES).map((q) => ({ ...q, note: costNote(costs[costId(order, q.id, shape)]) }))} disabled={exporting} testId="print-quality" onChoose={setStrategy} />}
        {arachne && <Fact label="Wall generator" testId="print-walls">{arachne === 'all' ? 'Arachne' : 'Arachne for text and artwork'}</Fact>}
        {settable && !cookie && !file && rep.plan?.ok && <WallOrder strategy={strategy} between={rep.plan.plan.objects.map((q) => isBetween(q.settings))} />}
        <FileLine />
        <ByPrintsLine printer={printer?.modelName} cost={takes} />
        {settable && <MyRows h={host} tested={cookie && holdsCookieParts(project)} profile={file ? { kind: 'design', id: 'file' } : cookie ? { kind: 'cookie', id: quality } : { kind: 'design', id: strategy }} onProfile={(id) => { if (file) return; if (cookie) { if (COOKIE_QUALITIES.some((q) => q.id === id)) setExportQuality(id as ExportQuality); } else if (DESIGN_QUALITIES.some((q) => q.id === id)) setStrategy(id as StrategyKind); }} />}
      </Group>
      {settable && loaded.length > 0 && !plates.problem && <GoesWhere printer={printer.modelName.replace(/^Bambu Lab /, '')} plates={plates.shown.plates.map((p) => ({ filaments: p.uses ?? [], outside: null }))} names={plates.shown.plates.map((p) => p.name)} filaments={loaded} twoNozzles={printer.nozzles.length > 1 && plates.shown.plates.some((p) => p.filaments > 1)} disabled={exporting} onUseNear={() => { for (const c of colours) if (c.have === false && c.near) pick(c.on, c.near.spool.productId, c.near.spool.colour); }} />}
      {!shapes && (
        <Group title="Colors" testId="print-colours">
          <ul className="print-colour-list">
            {rows.map(([k, all]) => {
              if (all.length < 2) return row(all[0]!, false);
              const where = all.map((c) => c.where), hexes = [...new Set(all.flatMap((c) => c.hex ?? []))];
              return (
                <ColourGroup key={k} line={{ ...all[0]!, where: `${where.slice(0, -1).join(', ')} and ${where.at(-1)!.replace(/^(Stamp|Cookie|Handle|Lock)/, (w) => w.toLowerCase())}`, ...(hexes.length > 1 && { dots: hexes }) }} says={`${all.length} ${hexes.length ? 'colors' : 'kinds of part'}`} open={open === k} disabled={exporting} onOpen={() => setOpen(open === k ? null : k)} onPick={(s) => pick(all.flatMap((q) => q.on), s.productId, s.colour)}>
                  {all.map((c) => row(c, true))}
                </ColourGroup>
              );
            })}
          </ul>
          <FilamentNotes catalog={catalog} products={products} on={on} />
        </Group>
      )}
      <Group title="Order and support">
        <OrderAndSupport costs={costs} pieces={plates.working ? null : plates.shown.plates.flatMap((p) => p.pieces ?? [])} headMm={plates.shown.headMm} changes={settable && together && <ChangeRows h={host} tower={!offersOrder(project) || order === 'layers' || order === 'plates'} stops={rinsing} />} />
        {settable && supported !== null && supported !== 'off' && <SupportRows h={host} back={!!rules?.stuck.size} />}
        {turnable.length > 0 && <p className="print-hint">Our own smooth support is made on the page for several files. <button type="button" className="link-btn" disabled={exporting} data-testid="design-ours" onClick={() => void addOpenDesign(designName(project), project, laid.filter((p) => p.lies.stands === 'held').map((p) => p.key))}>Take this design there</button></p>}
      </Group>
      {settable && <BeforePrint catalog={catalog} on={on} products={products} />}
      {settable && <SettingGroups h={host} parts={settableNodes(project, fixed).filter((n) => !known.plan?.fromFile?.partOf.some((pair) => pair.includes(n.id))).map((n) => ({ id: n.id, name: n.name }))} />}
      {!ask && !handlesOnly && printer && <Group title="Printer" testId="print-machine"><DesignPrinter catalog={catalog} /></Group>}
    </PrintPage>
  );
}

/** The last step on the phone: what each order takes is worked out while this is open. */
export function OrderAndCosts({ catalog, ready, of }: { catalog: BambuCatalog | null; ready: boolean; of: readonly unknown[] | null }) {
  return <OrderAndSupport costs={useDesignCosts(catalog, ready, of).costs} />;
}

/** In which order the parts are printed, and what holds them up. */
function OrderAndSupport({ costs, pieces = null, headMm, changes }: { costs: Readonly<Record<string, PrintCost>>; pieces?: readonly ShownPiece[] | null; headMm?: number | undefined; /** What belongs to changes of colour, below the order. */ changes?: ReactNode }) {
  const project = useApp((s) => s.project), current = useApp((s) => s.resultsProject === s.project), exporting = usePrinting((s) => s.exporting), order = usePrintOrder((s) => s.order), shape = usePieceShape((s) => s.shape), parts = printedNodes(project), support = supportOf(project), strategy = project.printing.optimisation.strategy;
  const sides = new Set(parts.map((n) => sideOf(project, n.id))).size > 1 && !joinedSet(project) && parts.some((n) => n.kind === 'cutter');
  return (
    <>
      {offersOrder(project) ? (
        <>
          <PrintOrders ids={ORDERS} value={isTurns(order) ? 'normal' : order} costs={Object.fromEntries(ORDERS.map((o) => [o, costs[costId(rowOrder(o, order), strategy, shape)]]))} disabled={exporting} onChoose={(o) => choosePrintOrder(rowOrder(o, order))} />
          {isTurns(order) && <PurgeChoice value={order} shape={shape} pieces={pieces} costs={Object.fromEntries(SHAPE_WORDS.map((w) => [w.id, costs[shapeId(order, strategy, w.id)]]))} headMm={headMm} disabled={exporting} onChoose={choosePrintOrder} />}
        </>
      ) : sides ? (
        <Pick label="Print the parts" value={project.printing.apart ? 'apart' : 'together'} options={[{ id: 'together', name: 'All together' }, { id: 'apart', name: 'Stamps and cutters apart' }]} disabled={exporting || !current} testId="print-sides" onChoose={(v) => void setApart(v === 'apart')} />
      ) : parts.length > 1 && <Fact label="Print the parts">All together</Fact>}
      {changes}
      {support === null ? <Fact label="Support" testId="print-support-fact">None needed</Fact> : (
        <Pick label="Support" value={support} options={[{ id: 'off', name: 'None' }, { id: 'normal', name: 'From Bambu Studio' }, { id: 'tree', name: 'From Bambu Studio, like a tree' }, ...(support === 'mixed' ? [{ id: 'mixed' as const, name: 'Different for each part' }] : [])]} disabled={exporting} testId="print-support" onChoose={(v) => { if (v !== 'mixed') void runPrinting('Support', () => setSupportOfAll(v as PartSupport)); }} />
      )}
    </>
  );
}

/** The printer of the design, its nozzle and its plate. `only`: none is chosen yet. */
export function DesignPrinter({ catalog, only }: { catalog: BambuCatalog | null; only?: boolean }) {
  const printer = useApp((s) => s.project.printing.printer), model = catalog && printer ? printerById(catalog, printer.modelId) : undefined;
  if (!catalog) return null;
  const common = COMMON_PRINTERS.flatMap((id) => printerById(catalog, id) ?? []), rest = catalog.printers.filter((p) => !COMMON_PRINTERS.includes(p.id));
  const sizes = [...new Set(printer?.nozzles.map((n) => n.diameterMm) ?? [])], size = sizes.length === 1 ? String(sizes[0]) : 'several';
  const beds = model && printer ? [...new Set([...plateTypesFor(model), printer.bedType])] : [];
  return (
    <>
      <Pick label="Printer" value={printer?.modelId ?? ''} testId="print-printer" onChoose={(id) => { const m = printerById(catalog, id); if (m) void setPrinter(setupForModel(m, printer?.nozzles[0]?.diameterMm)); }}
        options={[...(printer ? model ? [] : [{ id: printer.modelId, name: printer.modelName }] : [{ id: '', name: 'Choose…' }]), ...common, ...rest].map(({ id, name }) => ({ id, name }))} />
      {!only && printer && model && (
        <>
          <Pick label="Nozzle" value={size} testId="print-nozzle" onChoose={(v) => { if (v !== 'several') void setPrinter({ ...printer, nozzles: printer.nozzles.map((n) => ({ ...n, diameterMm: Number(v) })) }); }}
            options={[...(size === 'several' ? [{ id: 'several', name: `${sizes.join(' and ')} mm` }] : []), ...[...new Set([...model.nozzleDiametersMm, ...sizes])].map((d) => ({ id: String(d), name: `${d} mm` }))]} />
          <Pick label="Plate" value={printer.bedType} testId="print-bed" onChoose={(bedType) => void setPrinter({ ...printer, bedType })} options={beds.map((b) => ({ id: b, name: b }))} />
        </>
      )}
    </>
  );
}
