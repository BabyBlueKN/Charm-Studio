/** The Print page for a design of the Cookie Cutter or the 3D Editor. Saves with `exportBambu`, like the older windows. */
import { useMemo, useState } from 'react';
import { filamentWhenNone } from '@charm-studio/bambu3mf';
import { plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { commands, joinedSet, sideOf, type PartSupport, type StrategyKind } from '@charm-studio/document';
import { fileInUse, fitting, NO_CHANGES } from '@charm-studio/printopt';
import { useOwned } from '../printing/ownedFilaments';
import { EXPORT_QUALITIES, type ExportQuality } from '../printing/exportQuality';
import { choosePrintOrder, offersOrder, usePrintOrder } from '../printing/printOrder';
import { designSubject, fixedIds, holdsCookieParts, useOwnOf } from '../printing/ownPrint';
import { arrangeAll, checkProject, exportBambu, makeBambu, exportReport, planFor, requiresGeometryOnly, runPrinting, savesHandles, savesShapesOnly, setApart, setExportQuality, setPrinter, usePrinting } from '../printing/printing';
import { saveMade, type Made } from '../printing/madeFiles';
import type { Order } from '../split/plates';
import { docStore, toast, useApp } from '../state/app';
import { designName } from '../state/designs';
import { goToTab } from '../ui/AppTabs';
import { MineSwitch, useOwnedData } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS, setupForModel } from '../ui/printerChoice';
import { CutterNote, HandleNozzle, HandlesTogether, SidesTogether } from '../ui/save/HandleNotes';
import { changeDesign, changesOf, designColours, type DesignColour, DESIGN_QUALITIES, OWN_QUALITY, printedNodes, printWith, setDesignChanges, setSupportOfAll, settableNodes, supportOf, withoutExtras } from './designChoices';
import { Cards, ColourGroup, ColourRow, Fact, Group, Pick } from './parts';
import { Nothing, PrintPage, type Sliced } from './PrintTab';
import { ChangeRows, MyRows, SettingGroups, SupportRows } from './SettingGroups';
import { useBase, type SettingsHost } from './SettingRows';
import { shortSpool } from './words';
import { useDesignPlates } from './useDesignPlates';

/** Short enough for a card; the whole meaning is in the standard and in the older window. */
const COOKIE_TEXT: Record<ExportQuality, string> = { fast: 'Thick layers, you see them', fine: 'Fine where it shows', ultra: 'Takes much longer', shapes: 'Without print settings' };
const COOKIE_QUALITIES = EXPORT_QUALITIES.map((q) => ({ id: q.id, name: q.name, text: COOKIE_TEXT[q.id], ...(q.id === 'shapes' && { wide: true }) }));

export const ORDERS: readonly { id: 'layers' | 'normal' | 'plates'; name: string }[] = [{ id: 'layers', name: 'All together' }, { id: 'normal', name: 'One after another' }, { id: 'plates', name: 'One on each plate' }];
export const PIECES: readonly { id: Exclude<Order, 'layers' | 'plates'>; name: string }[] = [{ id: 'normal', name: 'Normal' }, { id: 'medium', name: 'Medium' }, { id: 'small', name: 'Small, least filament' }];

export function DesignPrint({ catalog, failed: noList }: { catalog: BambuCatalog | null; failed: boolean }) {
  const project = useApp((s) => s.project), results = useApp((s) => s.results), current = useApp((s) => s.resultsProject === s.project), quality = usePrinting((s) => s.exportQuality), exporting = usePrinting((s) => s.exporting), order = usePrintOrder((s) => s.order), owned = useOwned((s) => s.list);
  const [open, setOpen] = useState<string | null>(null), [saved, setSaved] = useState<{ project: object; quality: string; order: string; changes: object; files: string[] } | null>(null);
  useOwnedData();
  const changes = useOwnOf(designSubject(project)), inFile = !!fileInUse(project);
  const shapesOnly = savesShapesOnly(project, quality);
  // The quality, the print order and the changed settings are read inside.
  const rep = useMemo(() => exportReport(project, results, current, catalog), [project, results, current, catalog, quality, order, changes]); // eslint-disable-line react-hooks/exhaustive-deps
  const fixed = useMemo(() => fixedIds(project), [project]), handles = savesHandles(project);
  const profile = useMemo(() => (shapesOnly || handles ? null : planFor(inFile ? project : withoutExtras(project), results, catalog, NO_CHANGES)), [project, results, catalog, quality, order, inFile, shapesOnly, handles]); // eslint-disable-line react-hooks/exhaustive-deps
  const known = useBase(profile, fixed), wanted = useMemo(() => (inFile ? changes : changesOf(project, changes)), [project, changes, inFile]), own = useMemo(() => (known.plan ? fitting(wanted, known.plan.machinePreset, known.process) : wanted), [wanted, known]);
  const placement = useMemo(() => (catalog ? checkProject(project, results, catalog).placement : []), [project, results, catalog]);
  const none = useMemo(() => (catalog && rep.plan?.ok ? filamentWhenNone(catalog, rep.plan.plan) : null), [catalog, rep]);
  const plates = useDesignPlates(catalog, shapesOnly ? null : none?.hex ?? null);
  const colours = useMemo(() => designColours(project, catalog, owned, none), [project, catalog, owned, none]);
  const parts = printedNodes(project), printer = project.printing.printer, handlesOnly = savesHandles(project), cookie = requiresGeometryOnly(project), shapes = shapesOnly;
  const host: SettingsHost = { ...known, own, wanted, disabled: exporting, change: (part, key, value) => void runPrinting('Print setting', () => changeDesign(part, key, value, inFile)), setAll: (next) => void runPrinting('Print settings', () => setDesignChanges(next, inFile)) };
  if (!parts.length) return <Nothing title="All parts are hidden" go="your design" onGo={() => goToTab(useApp.getState().project.rootIds.length ? 'editor' : 'cookie')}>Show a part first, then come back here.</Nothing>;

  const failed = current ? parts.filter((n) => results.get(n.id)?.error) : [], ask = !printer && !handlesOnly && !(cookie && quality === 'shapes');
  const ready = shapes ? current && !failed.length && parts.length === rep.parts : rep.ready;
  const issues = shapes ? failed.map((n) => ({ severity: 'error' as const, message: `"${n.name}" has a geometry problem: ${results.get(n.id)!.error}` })) : rep.issues.filter((i) => i.severity !== 'info' && (printer || !/Choose a printer/.test(i.message)));
  const wait = noList ? 'The list of printers did not load. Reload the page to try again.' : !catalog || !current ? 'Getting your parts ready…' : ask ? 'Choose your printer first.' : !ready ? issues.some((i) => i.severity === 'error') ? 'Something needs fixing first, see above.' : 'Getting your parts ready…' : plates.problem ? 'Choose another print order first.' : null;
  const file = fileInUse(project), strategy = project.printing.optimisation.strategy, support = supportOf(project);
  const sides = new Set(parts.map((n) => sideOf(project, n.id))).size > 1 && !joinedSet(project) && parts.some((n) => n.kind === 'cutter');
  const done = saved && saved.project === project && saved.quality === quality && saved.order === order && saved.changes === changes ? saved.files : null;
  const save = async (made: Made | null): Promise<void> => {
    const files = made ? await saveMade(made) : await exportBambu();
    if (files) setSaved({ project: useApp.getState().project, quality, order, changes, files });
  };
  const inTurn = order !== 'layers' && order !== 'plates', settable = !shapes && !handlesOnly && !!printer, together = plates.shown.plates.some((p) => p.filaments > 1);
  const setStrategy = (s: StrategyKind): void => { if (s !== strategy) void runPrinting('Print quality', () => commands.setOptimisation(docStore, { strategy: s, custom: project.printing.optimisation.custom })); };
  /** One row for each filament, with all that is printed with it. */
  const rows = [...colours.reduce((m, c) => { const k = c.now ? `${c.now.productId} ${c.now.name} ${c.now.colour}` : c.key; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map<string, DesignColour[]>())];
  const row = (c: DesignColour, in_: boolean) => <ColourRow key={c.key} line={in_ ? { ...c, have: null } : c} open={open === c.key} disabled={exporting} onOpen={() => setOpen(open === c.key ? null : c.key)} onPick={(s) => pick(c.on, s.productId, s.colour)} />;
  const pick = (on: DesignColour['on'], productId: string, colour: string): void => {
    const f = catalog?.filaments.find((q) => q.id === productId), k = f?.colours.find((q) => q.name === colour);
    try {
      if (f && k) printWith(on, f, k);
      setOpen(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'warning');
    }
  };
  const slotNames = new Map(project.printing.filaments.map((f) => [f.hex.toUpperCase(), shortSpool(f.name, f.colourName)]));
  if (none) slotNames.set(none.hex.toUpperCase(), shortSpool(none.name, none.colourName));
  const sliced: Sliced = shapes ? { none: 'Only the shapes are saved, without print settings. So there are no layers to show.' } : { subject: `design ${project.id}`, of: [project, quality, order, changes], make: () => makeBambu(), printer: printer?.modelName ?? null, names: slotNames };
  return (
    <PrintPage name={designName(project)} on={printer && `${printer.modelName}, ${[...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ')} mm`} sliced={sliced} shown={plates.shown} stage={plates.problem ?? (plates.working ? 'Working on the plates…' : null)}
      saving={{ wait, busy: exporting, save: (made) => void save(made), said: done && `Saved ${done.join(', ')}. Open ${done.length > 1 ? 'them' : 'it'} in Bambu Studio from your Downloads folder.` }}>
      {(issues.length > 0 || !shapes) && (
        <div className="print-problems" data-testid="print-problems">
          {!ask && issues.map((i, k) => <Problem key={k} severity={i.severity} message={i.message} />)}
          {placement.length > 0 && !shapes && <button type="button" className="btn" data-testid="print-arrange" onClick={() => void arrangeAll()}>Arrange for me</button>}
          <SidesTogether /><HandleNozzle /><HandlesTogether />
        </div>
      )}
      {ask && <Group title="Which printer do you have?"><DesignPrinter catalog={catalog} only /></Group>}
      <Group title="How should it print?">
        {handlesOnly ? <p className="print-fact">Fine layers for the part that goes into the stamp, normal ones above. Handles have only this one.</p>
          : cookie ? <><Cards label="How should it print?" value={quality} options={COOKIE_QUALITIES} disabled={exporting} testId="print-quality" onChoose={setExportQuality} />{!shapes && <CutterNote plan={rep.plan} />}</>
            : file ? <p className="print-fact">With the settings that came with {file.name}.</p>
              : <Cards<StrategyKind> label="How should it print?" value={strategy} options={strategy === 'custom' ? [...DESIGN_QUALITIES, OWN_QUALITY] : DESIGN_QUALITIES} disabled={exporting} testId="print-quality" onChoose={setStrategy} />}
        {settable && <MyRows h={host} tested={cookie && holdsCookieParts(project)} profile={file ? { kind: 'design', id: 'file' } : cookie ? { kind: 'cookie', id: quality } : { kind: 'design', id: strategy }} onProfile={(id) => { if (file) return; if (cookie) { if (COOKIE_QUALITIES.some((q) => q.id === id)) setExportQuality(id as ExportQuality); } else if (DESIGN_QUALITIES.some((q) => q.id === id)) setStrategy(id as StrategyKind); }} />}
      </Group>
      {!shapes && (
        <Group title="Colours" testId="print-colours">
          <MineSwitch />
          <ul className="print-colour-list">
            {rows.map(([k, all]) => {
              if (all.length < 2) return row(all[0]!, false);
              const where = all.map((c) => c.where), hexes = [...new Set(all.flatMap((c) => c.hex ?? []))];
              return (
                <ColourGroup key={k} line={{ ...all[0]!, where: `${where.slice(0, -1).join(', ')} and ${where.at(-1)!.replace(/^(Stamp|Cookie|Handle|Lock)/, (w) => w.toLowerCase())}`, ...(hexes.length > 1 && { dots: hexes }) }} says={`${all.length} ${hexes.length ? 'colours' : 'kinds of part'}`} open={open === k} disabled={exporting} onOpen={() => setOpen(open === k ? null : k)} onPick={(s) => pick(all.flatMap((q) => q.on), s.productId, s.colour)}>
                  {all.map((c) => row(c, true))}
                </ColourGroup>
              );
            })}
          </ul>
        </Group>
      )}
      <Group title="Order and support">
        {offersOrder(project) ? (
          <>
            <Pick label="Print the parts" value={inTurn ? 'normal' : order as 'layers' | 'plates'} options={ORDERS} disabled={exporting} testId="print-order-choice" onChoose={choosePrintOrder} />
            {inTurn && <Pick label="Purge piece" help={PURGE_WORDS} value={order} options={PIECES} disabled={exporting} testId="print-purge" onChoose={choosePrintOrder} />}
          </>
        ) : sides ? (
          <Pick label="Print the parts" value={project.printing.apart ? 'apart' : 'together'} options={[{ id: 'together', name: 'All together' }, { id: 'apart', name: 'Stamps and cutters apart' }]} disabled={exporting || !current} testId="print-sides" onChoose={(v) => void setApart(v === 'apart')} />
        ) : parts.length > 1 && <Fact label="Print the parts">All together</Fact>}
        {settable && together && <ChangeRows h={host} tower={!offersOrder(project) || !inTurn} />}
        {support === null ? <Fact label="Support" testId="print-support-fact">None needed</Fact> : (
          <Pick label="Support" value={support} options={[{ id: 'off', name: 'None' }, { id: 'normal', name: 'From Bambu Studio' }, { id: 'tree', name: 'From Bambu Studio, like a tree' }, ...(support === 'mixed' ? [{ id: 'mixed' as const, name: 'Different for each part' }] : [])]} disabled={exporting} testId="print-support" onChoose={(v) => { if (v !== 'mixed') void runPrinting('Support', () => setSupportOfAll(v as PartSupport)); }} />
        )}
        {settable && support !== null && support !== 'off' && <SupportRows h={host} />}
      </Group>
      {settable && <SettingGroups h={host} parts={settableNodes(project, fixed).filter((n) => !known.plan?.fromFile?.partOf.some((pair) => pair.includes(n.id))).map((n) => ({ id: n.id, name: n.name }))} />}
      {!ask && !handlesOnly && printer && <Group title="Printer" testId="print-machine"><DesignPrinter catalog={catalog} /></Group>}
    </PrintPage>
  );
}
export const PURGE_WORDS = 'Each part that changes colour gets a block beside it that takes the first plastic after every change. Throw the block away afterwards.';

/** The printer of the design, its nozzle and its plate. `only`: none is chosen yet. */
function DesignPrinter({ catalog, only }: { catalog: BambuCatalog | null; only?: boolean }) {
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
