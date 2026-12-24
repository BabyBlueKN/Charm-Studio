/** The Print page for a design of the Cookie Cutter or the 3D Editor. Saves with `exportBambu`, like the older windows. */
import { useState } from 'react';
import { plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { commands, joinedSet, sideOf, type PartSupport, type StrategyKind } from '@charm-studio/document';
import { fileInUse } from '@charm-studio/printopt';
import { EXPORT_QUALITIES, type ExportQuality } from '../printing/exportQuality';
import { choosePrintOrder, offersOrder, usePrintOrder } from '../printing/printOrder';
import { arrangeAll, exportBambu, runPrinting, setApart, setExportQuality, setPrinter, usePrinting } from '../printing/printing';
import { saveMade, type Made } from '../printing/madeFiles';
import type { Order } from '../split/plates';
import { docStore, useApp } from '../state/app';
import { designName } from '../state/designs';
import { goToTab } from '../ui/AppTabs';
import { MineSwitch } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS, setupForModel } from '../ui/printerChoice';
import { CutterNote, HandleNozzle, HandlesTogether, SidesTogether } from '../ui/save/HandleNotes';
import { type DesignColour, DESIGN_QUALITIES, OWN_QUALITY, printedNodes, setSupportOfAll, supportOf } from './designChoices';
import { printColourWith, useDesignPrint } from './designSource';
import { Cards, ColourGroup, ColourRow, Fact, Group, Pick } from './parts';
import { Nothing, PrintPage } from './PrintTab';

/** Short enough for a card; the whole meaning is in the standard and in the older window. */
const COOKIE_TEXT: Record<ExportQuality, string> = { fast: 'Thick layers, you see them', fine: 'Fine where it shows', ultra: 'Takes much longer', shapes: 'Without print settings' };
const COOKIE_QUALITIES = EXPORT_QUALITIES.map((q) => ({ id: q.id, name: q.name, text: COOKIE_TEXT[q.id], ...(q.id === 'shapes' && { wide: true }) }));

export const ORDERS: readonly { id: 'layers' | 'normal' | 'plates'; name: string }[] = [{ id: 'layers', name: 'All together' }, { id: 'normal', name: 'One after another' }, { id: 'plates', name: 'One on each plate' }];
export const PIECES: readonly { id: Exclude<Order, 'layers' | 'plates'>; name: string }[] = [{ id: 'normal', name: 'Normal' }, { id: 'medium', name: 'Medium' }, { id: 'small', name: 'Small, least filament' }];

export function DesignPrint({ catalog, failed: noList }: { catalog: BambuCatalog | null; failed: boolean }) {
  const { project, quality, order, shapes, rep, placement, plates, colours, parts, printer, handlesOnly, cookie, ask, issues, wait, sliced } = useDesignPrint(catalog, noList), exporting = usePrinting((s) => s.exporting);
  const [open, setOpen] = useState<string | null>(null), [saved, setSaved] = useState<{ project: object; quality: string; order: string; files: string[] } | null>(null);
  if (!parts.length) return <Nothing title="All parts are hidden" go="your design" onGo={() => goToTab(useApp.getState().project.rootIds.length ? 'editor' : 'cookie')}>Show a part first, then come back here.</Nothing>;

  const file = fileInUse(project), strategy = project.printing.optimisation.strategy;
  const done = saved && saved.project === project && saved.quality === quality && saved.order === order ? saved.files : null;
  const save = async (made: Made | null): Promise<void> => {
    const files = made ? await saveMade(made) : await exportBambu();
    if (files) setSaved({ project: useApp.getState().project, quality, order, files });
  };
  /** One row for each filament, with all that is printed with it. */
  const rows = [...colours.reduce((m, c) => { const k = c.now ? `${c.now.productId} ${c.now.name} ${c.now.colour}` : c.key; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map<string, DesignColour[]>())];
  const row = (c: DesignColour, in_: boolean) => <ColourRow key={c.key} line={in_ ? { ...c, have: null } : c} open={open === c.key} disabled={exporting} onOpen={() => setOpen(open === c.key ? null : c.key)} onPick={(s) => pick(c.on, s.productId, s.colour)} />;
  const pick = (on: DesignColour['on'], productId: string, colour: string): void => { if (printColourWith(catalog, on, productId, colour)) setOpen(null); };
  return (
    <PrintPage name={designName(project)} sliced={sliced} shown={plates.shown} stage={plates.problem ?? (plates.working ? 'Working on the plates…' : null)}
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
              : <Cards<StrategyKind> label="How should it print?" value={strategy} options={strategy === 'custom' ? [...DESIGN_QUALITIES, OWN_QUALITY] : DESIGN_QUALITIES} disabled={exporting} testId="print-quality" onChoose={(s) => s !== strategy && void runPrinting('Print quality', () => commands.setOptimisation(docStore, { strategy: s, custom: project.printing.optimisation.custom }))} />}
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
      <Group title="Order and support"><OrderAndSupport /></Group>
      {!ask && !handlesOnly && printer && (
        <details className="print-more" data-testid="print-more">
          <summary><span>More</span><small>{printer.modelName}, {[...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ')} mm</small></summary>
          <DesignPrinter catalog={catalog} />
        </details>
      )}
    </PrintPage>
  );
}
/** In which order the parts are printed, and what holds them up. Also in the last step on the phone. */
export function OrderAndSupport() {
  const project = useApp((s) => s.project), current = useApp((s) => s.resultsProject === s.project), exporting = usePrinting((s) => s.exporting), order = usePrintOrder((s) => s.order), parts = printedNodes(project), support = supportOf(project), inTurn = order !== 'layers' && order !== 'plates';
  const sides = new Set(parts.map((n) => sideOf(project, n.id))).size > 1 && !joinedSet(project) && parts.some((n) => n.kind === 'cutter');
  return (
    <>
      {offersOrder(project) ? (
        <>
          <Pick label="Print the parts" value={inTurn ? 'normal' : order as 'layers' | 'plates'} options={ORDERS} disabled={exporting} testId="print-order-choice" onChoose={choosePrintOrder} />
          {inTurn && <Pick label="Purge piece" help={PURGE_WORDS} value={order} options={PIECES} disabled={exporting} testId="print-purge" onChoose={choosePrintOrder} />}
        </>
      ) : sides ? (
        <Pick label="Print the parts" value={project.printing.apart ? 'apart' : 'together'} options={[{ id: 'together', name: 'All together' }, { id: 'apart', name: 'Stamps and cutters apart' }]} disabled={exporting || !current} testId="print-sides" onChoose={(v) => void setApart(v === 'apart')} />
      ) : parts.length > 1 && <Fact label="Print the parts">All together</Fact>}
      {support === null ? <Fact label="Support" testId="print-support-fact">None needed</Fact> : (
        <Pick label="Support" value={support} options={[{ id: 'off', name: 'None' }, { id: 'normal', name: 'From Bambu Studio' }, { id: 'tree', name: 'From Bambu Studio, like a tree' }, ...(support === 'mixed' ? [{ id: 'mixed' as const, name: 'Different for each part' }] : [])]} disabled={exporting} testId="print-support" onChoose={(v) => { if (v !== 'mixed') void runPrinting('Support', () => setSupportOfAll(v as PartSupport)); }} />
      )}
    </>
  );
}
export const PURGE_WORDS = 'Each part that changes colour gets a block beside it that takes the first plastic after every change. Throw the block away afterwards.';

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
