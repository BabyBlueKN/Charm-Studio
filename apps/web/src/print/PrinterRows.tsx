/** The printer, its nozzle and its plate for parts of several files. All three are kept from print to print (split/plates.ts), so they are always shown here, and a nozzle that is only left from an earlier print is said at the top. */
import { plateTypesFor, printerById, type BambuCatalog } from '@charm-studio/catalog';
import type { ReactNode } from 'react';
import { chooseSplitWay, type SplitWay } from '../split/plates';
import { Group, Pick } from './parts';
import { keepNozzle, leftNozzle, USUAL_NOZZLE as USUAL, useSheet } from './sheet';

export function PrinterRows({ catalog, printer, way, disabled, children }: { catalog: BambuCatalog; printer: string; way: SplitWay; disabled: boolean; /** The choice of the printer itself. */ children: ReactNode }) {
  const model = printerById(catalog, printer), sizes = [...new Set(model?.presets.map((p) => p.nozzleMm) ?? [way.nozzleMm])].sort((a, b) => a - b);
  return (
    <Group title="Printer" testId="print-machine">
      {children}
      <Pick label="Nozzle" value={String(way.nozzleMm)} options={sizes.map((d) => ({ id: String(d), name: `${d} mm` }))} disabled={disabled} testId="print-nozzle" onChoose={(d) => { chooseSplitWay({ nozzleMm: Number(d) }); keepNozzle(printer, Number(d)); }} />
      {model && <Pick label="Plate" value={way.bedType ?? model.bedTypes.default} options={plateTypesFor(model).map((b) => ({ id: b, name: b }))} disabled={disabled} testId="print-bed" onChoose={(bedType) => chooseSplitWay({ bedType })} />}
    </Group>
  );
}
export function LeftNozzle({ catalog, printer, way, disabled }: { catalog: BambuCatalog; printer: string; way: SplitWay; disabled: boolean }) {
  const chosen = useSheet((s) => s.nozzle), usual = !!printerById(catalog, printer)?.presets.some((p) => p.nozzleMm === USUAL);
  if (!leftNozzle(chosen, printer, way.nozzleMm)) return null;
  return (
    <p className="print-hint hand-said" role="status" data-testid="left-nozzle"><span>The {way.nozzleMm} mm nozzle is still chosen from an earlier print.</span>
      {usual && <button type="button" className="btn" disabled={disabled} data-testid="left-nozzle-usual" onClick={() => { chooseSplitWay({ nozzleMm: USUAL }); keepNozzle(printer, USUAL); }}>Use {USUAL} mm</button>}
      <button type="button" className="link-btn" disabled={disabled} data-testid="left-nozzle-keep" onClick={() => keepNozzle(printer, way.nozzleMm)}>Keep {way.nozzleMm} mm</button>
    </p>
  );
}
