/** Beside the plates of a slicer's file: what it takes as its designer made it. It is worked out when asked for, as it takes as long as laying out the plates several times. */
import { useState } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { sheetAsWasInWorker } from '../export/client';
import type { AsWas, SheetJob } from '../export/worker';
import { wasWords } from './asWas';
import type { SheetFile } from './sheet';
import { shortPrinter } from './useSheetPlates';

export function AsWasLine({ catalog, job, file, now, disabled }: { catalog: BambuCatalog; job: SheetJob; file: SheetFile; /** Null: it is being worked out. */ now: { seconds: number; grams: number; plates: number } | null; disabled: boolean }) {
  const { madeOn, size } = file.maker!, made = catalog.printers.find((p) => p.name === madeOn?.printer), nozzleMm = madeOn?.nozzleMm ?? 0, known = made?.presets.some((p) => p.nozzleMm === nozzleMm);
  const key = JSON.stringify([file.id, size, job.printerId, job.nozzleMm, job.filamentOf]), [took, setTook] = useState<{ key: string; of: AsWas | null } | null>(null), [busy, setBusy] = useState(false);
  if (!made || !known) return null;
  const look = (): void => { setBusy(true); sheetAsWasInWorker(job, { printerId: made.id, nozzleMm }, size).catch(() => null).then((of) => { setTook({ key, of }); setBusy(false); }, () => setBusy(false)); };
  const here = took?.key === key ? took : null, said = here?.of && now ? wasWords(here.of, now, { printers: [shortPrinter(catalog, made.id), shortPrinter(catalog, job.printerId)], percent: 100 * size, thinTops: !!file.thinTops }) : null;
  if (!here) return <button type="button" className="btn" disabled={disabled || busy || !now} data-testid="sheet-as-was" onClick={look}>{busy ? 'Working it out…' : 'Compare with the original file'}</button>;
  if (!here.of) return <p className="print-hint" data-testid="sheet-was">What the original file takes cannot be worked out here.</p>;
  return said && (
    <dl className="sheet-was" data-testid="sheet-was">
      <dt>As it was</dt><dd>{said.was}</dd>
      <dt>Here</dt><dd>{said.now}</dd>
      <dt>Why</dt><dd>{said.why.map((t) => <div key={t}>{t}</div>)}</dd>
    </dl>
  );
}
