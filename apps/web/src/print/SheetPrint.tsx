/** The Print page for parts of several files on shared plates (W-83 a). See docs/design/PRINT_WORKSPACE.md, "Many files, many plates". */
import { useEffect, useMemo, useState } from 'react';
import { filamentById, printerById, type BambuCatalog } from '@charm-studio/catalog';
import type { StrategyKind } from '@charm-studio/document';
import { sheetFileInWorker } from '../export/client';
import { useOwned } from '../printing/ownedFilaments';
import { nearness, spoolFor } from '../printing/spools';
import { saveMade, type Made } from '../printing/madeFiles';
import { SPLIT_PROFILES, choosePrinter, chooseSplitWay, useSplitPrinter } from '../split/plates';
import { useOwnedData } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS } from '../ui/printerChoice';
import { useNeeds } from '../inventory/NeedLine';
import { toast } from '../state/app';
import { aboutTime, costGrams } from './costs';
import { DESIGN_QUALITIES } from './designChoices';
import { ArrangeWays, ShareWith } from './ArrangeWays';
import { Cards, ColourRow, Fact, Group, Pick } from './parts';
import { PrintPage } from './PrintTab';
import { PAIR } from './TwoPrinters';
import { SheetList, AddFiles, useFileDrop, type PlaceOf } from './SheetList';
import { giveSpool, itemKey, openSheet, rearrange, runNames, setSupport, stay, undoArrange, useSheet } from './sheet';
import { clashWords, placesNow, shortPrinter, useSheetPlates } from './useSheetPlates';
import { shortSpool } from './words';

/** What waits in the Inventory after saving belongs to this. */
const SUBJECT = 'several files', FILE = 'Several files.3mf';

export function SheetPrint({ catalog, failed, back }: { catalog: BambuCatalog | null; failed: boolean; /** Where one came from. */ back: string }) {
  const sheet = useSheet(), printer = useSplitPrinter((s) => s.id), owned = useOwned((o) => o.list);
  const [open, setOpen] = useState<string | null>(null), [colour, setColour] = useState<string | null>(null), [saving, setSaving] = useState(false), [saved, setSaved] = useState<{ of: readonly unknown[]; text: string } | null>(null), [over, drop] = useFileDrop();
  /** The parts that stay when the rest is arranged again. The others that were only not moved are in `sheet.stays` too. */
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  const p = useSheetPlates(catalog, held), { items, seenItems, seen, ready, shown, plateAt } = p, second = sheet.other && sheet.other !== printer ? sheet.other : null, several = !!second || (seen?.runs.length ?? 0) > 1 || !!seen?.runs[0]?.elsewhere;
  /** Those whose whole plate is held: nothing else comes onto it by itself. */
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  useOwnedData();
  const parts = useMemo(() => new Map(sheet.files.flatMap((f) => f.parts).map((q) => [q.id, q])), [sheet.files]), nameAt = (i: number): string => { const item = seenItems[i], name = item && parts.get(item.id)?.name; return name ? (item.copy > 1 ? `${name} ${item.copy}` : name) : 'A part'; };
  const now = useMemo(() => Object.fromEntries(Object.entries(seen ? placesNow(seen, seenItems) : {}).map(([k, s]) => [k, full.has(k) ? { ...s, full: true as const } : s])), [seen, seenItems, full]), placed = Object.keys(sheet.stays).length > 0;
  const keysOf = (id: string): string[] => items.filter((i) => i.id === id).map(itemKey);
  const placeOf = (id: string): PlaceOf => {
    const on = new Set(seenItems.flatMap((q, i) => (q.id === id && plateAt.has(i) ? [plateAt.get(i)!] : []))), keys = keysOf(id);
    const plate = on.size === 1 ? [...on][0]! : null;
    return { plate, name: plate === null ? null : shown?.plates[plate]?.name ?? null, held: keys.length > 0 && keys.every((k) => held.has(k)) };
  };
  const last = shown?.plates.length ?? 0;
  /** Everything stays where it is now, but for these. */
  const put = (change: Parameters<typeof stay>[0]): void => stay({ ...now, ...change });
  const move = (part: string, by: readonly [number, number]): void => { const item = seenItems[Number(part)], key = item && itemKey(item), at = key ? now[key] : undefined; if (key && at?.at) put({ [key]: { ...at, at: { ...at.at, x: at.at.x + by[0], y: at.at.y + by[1] } } }); };
  const toPlate = (id: string, plate: number): void => put(Object.fromEntries(keysOf(id).filter((k) => now[k] && now[k].plate !== plate).map((k) => [k, { plate }])));
  const hold = (keys: readonly string[], on: boolean, plate = false): void => {
    const change = (h: ReadonlySet<string>): ReadonlySet<string> => new Set(on ? [...h, ...keys] : [...h].filter((k) => !keys.includes(k)));
    setHeld(change);
    if (plate || !on) setFull(change);
    // What is held stays; so does the rest, until it is arranged again.
    if (on) put(plate ? Object.fromEntries(keys.flatMap((k) => (now[k] ? [[k, { ...now[k], full: true as const }]] : []))) : {});
  };
  const arrange = (): void => stay(Object.fromEntries([...Object.keys(sheet.stays), ...Object.keys(now)].map((k) => [k, held.has(k) ? now[k] ?? sheet.stays[k] ?? null : null])));
  /** Another way to arrange them all, but for what is held. */
  const take = (change: Parameters<typeof rearrange>[0]): void => rearrange(change, held);
  const plateKeys = (plate: number): string[] => Object.entries(now).filter(([, s]) => s.plate === plate).map(([k]) => k);

  const picked = open === null ? null : seenItems.findIndex((i) => i.id === open), pick = picked === null || picked < 0 ? null : String(picked);
  useEffect(() => { if (open !== null && !parts.has(open)) setOpen(null); }, [parts, open]);
  const common = COMMON_PRINTERS.flatMap((id) => catalog?.printers.find((q) => q.id === id) ?? []), printers = [...common, ...(catalog?.printers.filter((q) => !COMMON_PRINTERS.includes(q.id)) ?? [])].map(({ id, name }) => ({ id, name })), name = catalog && printer ? printerById(catalog, printer)?.name : undefined;
  const clashes = ready ? seen!.runs.flatMap((r) => r.clashes) : [], wrong = clashes.filter((c) => c.why !== 'room'), cost = ready && !('problem' in seen!.cost) ? seen!.cost : null, needs = useNeeds(cost ?? undefined, SUBJECT, [...new Set(ready ? seen!.runs.map((r) => r.printerId) : printer ? [printer] : [])]), byHand = Object.keys(sheet.stays).some((k) => !held.has(k)), small = p.job?.arrange === 'small';
  /** What the plates are for: the printers that have something to do, and the nozzle where it is not the chosen one. */
  const of = ready ? seen!.runs : [], printersOf = [...new Set(of.map((r) => r.printerId))], on = printersOf.length ? `${printersOf.map((id) => printerById(catalog!, id)?.name ?? id).join(' and ')}${of.length === 1 && of[0]!.nozzleMm && of[0]!.nozzleMm !== p.job?.nozzleMm ? `, ${of[0]!.nozzleMm} mm nozzle` : ''}` : name ?? null;
  const wait = failed ? 'The list of printers did not load. Reload the page to try again.' : !catalog ? 'Getting the printers…' : !printer ? 'Choose your printer first.' : sheet.reading ? 'Reading the files…' : !items.length ? 'Tick a part to print.' : p.problem ? 'Something needs fixing first, see above.' : !p.job ? 'Choose a filament for each colour.' : !ready ? 'Laying out the plates…' : wrong.length ? 'Two parts are in each other’s way, see above.' : null;
  const make = async (): Promise<Made | null> => {
    const { job, of } = p;
    if (!job) return null;
    const files = await sheetFileInWorker(job), tags = runNames(files, job, (id) => shortPrinter(job.catalog, id), !!job.other), all: Made['files'] = [], names: string[] = [];
    let n = 0;
    for (const [k, { result: f, printerId }] of files.entries()) {
      if (!f.ok) { toast(f.issues.find((i) => i.severity === 'error')?.message ?? 'The project could not be made.', 'error'); return null; }
      // Each printer and nozzle has a file of its own, with a name that says so.
      const file = FILE.replace('.3mf', `${tags[k] ? `, ${tags[k]}` : ''}.3mf`);
      n += f.plates.length;
      names.push(file);
      all.push({ file, bytes: f.bytes, type: 'application/octet-stream', pieces: f.pieces, ...(f.needs && { job: { subject: SUBJECT, printer: { id: printerId, name: printerById(job.catalog, printerId)?.name ?? printerId }, name: 'Several files', about: true, uses: f.needs } }) });
    }
    return { files: all, told: () => { setSaved({ of, text: `${names.join(' and ')}, ${n} ${n === 1 ? 'plate' : 'plates'}.` }); toast(`Saved ${names.join(' and ')}. Open ${names.length > 1 ? 'them' : 'it'} in Bambu Studio and slice ${names.length > 1 ? 'them' : 'it'} there.`, 'success'); } };
  };
  const save = async (made: Made | null): Promise<void> => { setSaving(true); try { await saveMade(made ?? (await make())); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); } finally { setSaving(false); } };
  const names = new Map(p.to.spools.map((s) => [s.hex.toUpperCase(), shortSpool(s.product, s.colour)])), field = <Pick label="Printer" value={printer ?? ''} options={[...(printer ? [] : [{ id: '', name: 'Choose…' }]), ...printers]} testId="print-printer" onChoose={(id) => choosePrinter(id || null)} />;
  const whose = (hex: string): string => { const of = [...parts.values()].filter((q) => q.hexes.includes(hex)); return of.length > 1 ? `${of[0]!.name} and ${of.length - 1} more` : of[0]?.name ?? 'A part'; };
  if (!sheet.files.length) return (
    <div className="print-nothing sheet-start" data-testid="sheet-start" data-over={over} {...drop}>
      <h2>Print several files together</h2>
      <p>Add 3MF, STL, OBJ or GLB files. Their parts share plates, so there is less to change and to wait for.</p>
      {sheet.problems.map((t) => <p key={t} className="sheet-problem" role="alert" data-testid="sheet-problem">{t}</p>)}
      <p role="status" hidden={!sheet.reading}>{sheet.reading && `Reading ${sheet.reading}…`}</p>
      <div className="sheet-tools"><AddFiles primary disabled={!!sheet.reading}>Add files</AddFiles><button type="button" className="btn" data-testid="sheet-back" onClick={() => openSheet(false)}>Back</button></div>
    </div>
  );
  return (
    <div className="sheet-page" data-testid="sheet-page" data-over={over} {...drop}>
      <PrintPage subject={SUBJECT} needs={needs} name="Several files" on={on} shown={shown} back={{ label: back, go: () => openSheet(false) }}
        stage={sheet.reading ? `Reading ${sheet.reading}…` : p.job && !ready && !p.problem ? 'Laying out the plates…' : null}
        hand={{ pick, apart: several, movable: (id) => { const item = seenItems[Number(id)]; return !!item && !!now[itemKey(item)]; }, disabled: !ready || saving || several, move, drop: (id, plate) => toPlate(id, plate), held: (plate) => { const keys = plateKeys(plate); return keys.length > 0 && keys.every((k) => held.has(k)); }, hold: (plate, on) => hold(plateKeys(plate), on, true) }}
        sliced={{ subject: SUBJECT, of: p.of, make, printer: on, names }}
        saving={{ wait: saving ? null : wait, busy: saving, save: (made) => void save(made), said: saved?.of === p.of ? `Saved. ${saved.text}` : null }}>
        {(p.problem || clashes.length > 0) && <div className="print-problems" data-testid="print-problems">{p.problem && <Problem severity="error" message={p.problem} />}{clashes.map((c) => <Problem key={`${c.why} ${c.parts.join()}`} severity={c.why === 'room' ? 'warning' : 'error'} message={clashWords(c, nameAt)} />)}{wrong.length > 0 && <button type="button" className="btn" data-testid="sheet-fix" onClick={arrange}>Arrange again</button>}</div>}
        {!printer && catalog && <Group title="Which printer do you have?">{field}</Group>}
        <SheetList sheet={sheet} plates={last} placeOf={placeOf} open={open} onOpen={setOpen} onPlate={toPlate} onHold={(id, on) => hold(keysOf(id), on)} onArrange={arrange} placed={placed} sides={second && !small ? [printer!, second].map((id) => shortPrinter(catalog, id)) : null} hand={!several} onSend={(id, k) => take({ sent: { ...sheet.sent, [id]: k } })} />
        {items.length > 1 && p.job ? (
          <ArrangeWays ways={p.ways} value={p.job.arrange} took={ready && p.job.arrange === 'fast' ? seen!.way : null} costs={p.costs} hand={byHand ? (ready ? seen!.cost : null) : undefined} undo={!!sheet.before} disabled={saving} onChoose={(arrange) => take({ arrange })} onUndo={undoArrange}>
            <ShareWith on={!!second} other={second ?? PAIR.find((id) => id !== printer)!} printers={printers.filter((q) => q.id !== printer)} sides={second && ready ? p.sides : []} small={small} disabled={saving} onChoose={(other) => take({ other })} />
          </ArrangeWays>
        ) : cost && <Fact label="It takes" testId="sheet-cost">{aboutTime(cost.seconds)}, {costGrams(cost)}</Fact>}
        <Group title="How should it print?"><Cards<StrategyKind> label="How should it print?" value={p.strategy} options={DESIGN_QUALITIES.filter((q) => SPLIT_PROFILES.includes(q.id))} disabled={saving} testId="print-quality" onChoose={(strategy) => chooseSplitWay({ strategy })} /></Group>
        <Group title="Colours" testId="print-colours">
          <ul className="print-colour-list">{p.plan.map((ink) => {
            const best = spoolFor(ink);
            return <ColourRow key={ink.hex} open={colour === ink.hex} disabled={saving} onOpen={() => setColour(colour === ink.hex ? null : ink.hex)} onPick={(s) => { giveSpool(ink.hex, s); setColour(null); }} line={{ key: ink.hex, where: whose(ink.hex), hex: ink.hex, now: best ? { name: best.spool.product, colour: best.spool.colour, hex: best.spool.hex, productId: catalog && filamentById(catalog, best.spool.productId) ? best.spool.productId : null } : null, have: !owned.length || !best ? null : ink.has, near: !ink.has && ink.own ? { spool: ink.own.spool, words: nearness(ink.own.distance) } : null }} />;
          })}</ul>
        </Group>
        <Pick<'studio' | 'none'> label="Support" value={sheet.support ? 'studio' : 'none'} options={[{ id: 'studio', name: 'From Bambu Studio' }, { id: 'none', name: 'None' }]} disabled={saving} testId="print-support" onChoose={(v) => setSupport(v === 'studio')} />
        {printer && field}
      </PrintPage>
    </div>
  );
}
