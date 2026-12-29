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
import { Cards, ColourRow, Fact, Group, Pick } from './parts';
import { PrintPage } from './PrintTab';
import { SheetList, AddFiles, useFileDrop, type PlaceOf } from './SheetList';
import { giveSpool, itemKey, openSheet, setSupport, stay, useSheet } from './sheet';
import { clashWords, placesNow, useSheetPlates } from './useSheetPlates';
import { shortSpool } from './words';

/** What waits in the Inventory after saving belongs to this. */
const SUBJECT = 'several files', FILE = 'Several files.3mf';

export function SheetPrint({ catalog, failed, back }: { catalog: BambuCatalog | null; failed: boolean; /** Where one came from. */ back: string }) {
  const sheet = useSheet(), p = useSheetPlates(catalog), { items, seenItems, seen, ready, shown } = p, printer = useSplitPrinter((s) => s.id), owned = useOwned((o) => o.list);
  const [open, setOpen] = useState<string | null>(null), [colour, setColour] = useState<string | null>(null), [saving, setSaving] = useState(false), [saved, setSaved] = useState<{ of: readonly unknown[]; text: string } | null>(null), [over, drop] = useFileDrop();
  /** The parts that stay when the rest is arranged again. The others that were only not moved are in `sheet.stays` too. */
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set());
  /** Those whose whole plate is held: nothing else comes onto it by itself. */
  const [full, setFull] = useState<ReadonlySet<string>>(new Set());
  useOwnedData();
  const parts = useMemo(() => new Map(sheet.files.flatMap((f) => f.parts).map((q) => [q.id, q])), [sheet.files]), nameAt = (i: number): string => { const item = seenItems[i], name = item && parts.get(item.id)?.name; return name ? (item.copy > 1 ? `${name} ${item.copy}` : name) : 'A part'; };
  const now = useMemo(() => Object.fromEntries(Object.entries(seen ? placesNow(seen, seenItems) : {}).map(([k, s]) => [k, full.has(k) ? { ...s, full: true as const } : s])), [seen, seenItems, full]), placed = Object.keys(sheet.stays).length > 0;
  const keysOf = (id: string): string[] => items.filter((i) => i.id === id).map(itemKey);
  const placeOf = (id: string): PlaceOf => {
    const on = seen?.look.ok ? new Set(seen.look.parts.flatMap((q, i) => (seenItems[i]?.id === id ? [q.plate] : []))) : new Set<number>(), keys = keysOf(id);
    return { plate: on.size === 1 ? [...on][0]! : null, held: keys.length > 0 && keys.every((k) => held.has(k)) };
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
  const plateKeys = (plate: number): string[] => Object.entries(now).filter(([, s]) => s.plate === plate).map(([k]) => k);

  const picked = open === null ? null : seenItems.findIndex((i) => i.id === open), pick = picked === null || picked < 0 ? null : String(picked);
  useEffect(() => { if (open !== null && !parts.has(open)) setOpen(null); }, [parts, open]);
  const common = COMMON_PRINTERS.flatMap((id) => catalog?.printers.find((q) => q.id === id) ?? []), printers = [...common, ...(catalog?.printers.filter((q) => !COMMON_PRINTERS.includes(q.id)) ?? [])].map(({ id, name }) => ({ id, name })), name = catalog && printer ? printerById(catalog, printer)?.name : undefined;
  const clashes = ready ? seen!.clashes : [], wrong = clashes.filter((c) => c.why !== 'room'), cost = ready && seen!.cost && !('problem' in seen!.cost) ? seen!.cost : null, needs = useNeeds(cost ?? undefined, SUBJECT, printer ? [printer] : []);
  const wait = failed ? 'The list of printers did not load. Reload the page to try again.' : !catalog ? 'Getting the printers…' : !printer ? 'Choose your printer first.' : sheet.reading ? 'Reading the files…' : !items.length ? 'Tick a part to print.' : p.problem ? 'Something needs fixing first, see above.' : !p.job ? 'Choose a filament for each colour.' : !ready ? 'Laying out the plates…' : wrong.length ? 'Two parts are in each other’s way, see above.' : null;
  const make = async (): Promise<Made | null> => {
    const { job, of } = p;
    if (!job) return null;
    const f = await sheetFileInWorker(job);
    if (!f.ok) { toast(f.issues.find((i) => i.severity === 'error')?.message ?? 'The project could not be made.', 'error'); return null; }
    const plates = `${f.plates.length} ${f.plates.length === 1 ? 'plate' : 'plates'}`;
    return { files: [{ file: FILE, bytes: f.bytes, type: 'application/octet-stream', pieces: f.pieces, ...(f.needs && { job: { subject: SUBJECT, printer: { id: job.printerId, name: name ?? job.printerId }, name: 'Several files', about: true, uses: f.needs } }) }], told: () => { setSaved({ of, text: `${FILE}, ${plates}.` }); toast(`Saved ${FILE}. Open it in Bambu Studio and slice it there.`, 'success'); } };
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
      <PrintPage subject={SUBJECT} needs={needs} name="Several files" on={name ?? null} shown={shown} back={{ label: back, go: () => openSheet(false) }}
        stage={sheet.reading ? `Reading ${sheet.reading}…` : p.job && !ready && !p.problem ? 'Laying out the plates…' : null}
        hand={{ pick, movable: (id) => { const item = seenItems[Number(id)]; return !!item && !!now[itemKey(item)]; }, disabled: !ready || saving, move, drop: (id, plate) => toPlate(id, plate), held: (plate) => { const keys = plateKeys(plate); return keys.length > 0 && keys.every((k) => held.has(k)); }, hold: (plate, on) => hold(plateKeys(plate), on, true) }}
        sliced={{ subject: SUBJECT, of: p.of, make, printer: name ?? null, names }}
        saving={{ wait: saving ? null : wait, busy: saving, save: (made) => void save(made), said: saved?.of === p.of ? `Saved. ${saved.text}` : null }}>
        {(p.problem || clashes.length > 0) && <div className="print-problems" data-testid="print-problems">{p.problem && <Problem severity="error" message={p.problem} />}{clashes.map((c) => <Problem key={`${c.why} ${c.parts.join()}`} severity={c.why === 'room' ? 'warning' : 'error'} message={clashWords(c, nameAt)} />)}{wrong.length > 0 && <button type="button" className="btn" data-testid="sheet-fix" onClick={arrange}>Arrange again</button>}</div>}
        {!printer && catalog && <Group title="Which printer do you have?">{field}</Group>}
        <SheetList sheet={sheet} plates={last} placeOf={placeOf} open={open} onOpen={setOpen} onPlate={toPlate} onHold={(id, on) => hold(keysOf(id), on)} onArrange={arrange} placed={placed} />
        {cost && <Fact label="It takes" testId="sheet-cost">{aboutTime(cost.seconds)}, {costGrams(cost)}</Fact>}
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
