/** The test piece that is to settle small necks against touching only (W-65), as a file for the chosen printer. Nothing of it has been printed yet. */
import { slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { figureInWorker } from '../export/client';
import { saveMade } from '../printing/madeFiles';
import { askModel } from '../split/model';
import { toast } from '../state/app';

export async function saveContactPiece(catalog: BambuCatalog, printerId: string): Promise<void> {
  const pla = catalog.filaments.find((f) => f.name === 'Bambu PLA Basic')!, blocks = await askModel((a) => a.contactPiece());
  const f = await figureInWorker({ title: 'Support contact test', catalog, printerId, filaments: [slotFor(pla, pla.colours[0]!)], parts: blocks.map((b) => ({ name: b.letter, filament: 1, support: false as const, ...b.part, ...(b.support && { beside: b.support }) })) });
  if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The test piece could not be made.');
  const file = 'Support contact test.3mf';
  await saveMade({ files: [{ file, bytes: f.bytes, type: 'application/octet-stream' }], told: () => toast(`Saved ${file}. Open it in Bambu Studio and slice it there.`, 'success') });
}
