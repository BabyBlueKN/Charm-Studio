/** The test of supports that let go: small numbered samples as a file for Bambu Studio, and what the person found, kept with what the app learned from prints. Nothing of it was printed yet. */
import { create } from 'zustand';
import { filamentById, printerById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { LET_GO, type LetGoShape, type LetGoWay } from '@charm-studio/mesh';
import { letGoAnswers, letGoEntries, ribsBetter, type LetGoAnswer } from '@charm-studio/learning';
import { figureInWorker } from '../export/client';
import { saveMade } from '../printing/madeFiles';
import { askModel } from '../split/model';
import { toast } from '../state/app';
import { wordCode } from '../state/learnedUse';
import { decisionsInUse, keepDecisions } from '../state/learning';

export const useLetGoTest = create<{ open: boolean }>(() => ({ open: false }));
export const openLetGoTest = (): void => useLetGoTest.setState({ open: true });
export const closeLetGoTest = (): void => useLetGoTest.setState({ open: false });

export const SHAPE_NAMES: Record<LetGoShape, string> = { ceiling: 'Flat ceiling', arm: 'Thin arm', shell: 'Shell on its edge', leaning: 'Small part that leans' };
export const WAY_NAMES: Record<LetGoWay, string> = { tree: 'support of Bambu Studio', gap: 'thin ribs', points: 'thin ribs with points' };
export { LET_GO };
export interface LetGoOn { printerId: string; productId: string }
/** Printer and filament as codes, or null where one is not known. */
export function letGoPlace(catalog: BambuCatalog | null, on: LetGoOn): { printer: string; material: string } | null {
  const printer = catalog && printerById(catalog, on.printerId)?.name, material = catalog && filamentById(catalog, on.productId)?.name;
  return printer && material ? { printer: wordCode(printer), material: wordCode(material) } : null;
}
export const answersFor = (catalog: BambuCatalog | null, on: LetGoOn): LetGoAnswer[] => { const p = letGoPlace(catalog, on); return p ? letGoAnswers(decisionsInUse(), p) : []; };
export const ribsWereBetter = (catalog: BambuCatalog | null, on: LetGoOn): boolean | null => ribsBetter(answersFor(catalog, on));
/** False when learning is off or this browser does not keep it. */
export function keepLetGo(catalog: BambuCatalog | null, on: LetGoOn, sample: number, said: Pick<LetGoAnswer, 'easy' | 'smooth' | 'weak' | 'moved'>): boolean {
  const p = letGoPlace(catalog, on), s = LET_GO[sample - 1];
  return !!p && !!s && keepDecisions(letGoEntries({ sample, ...s, ...said }, p));
}

export async function saveLetGoPiece(catalog: BambuCatalog, { printerId, productId }: LetGoOn): Promise<void> {
  const product = filamentById(catalog, productId);
  if (!product) throw new Error('Choose a filament first.');
  const samples = await askModel((a) => a.letGoPiece());
  const f = await figureInWorker({ title: 'Support test', catalog, printerId, filaments: [slotFor(product, product.colours[0] ?? null)],
    parts: samples.map((s) => ({ name: `Sample ${s.number}`, filament: 1, positions: s.positions, indices: s.indices, ...(s.way !== 'tree' && { hidden: s.hidden, fanAnyway: true as const, own: { own_cradle: s.way === 'gap' ? '2' : '3' } }) })) });
  if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The test piece could not be made.');
  const file = 'Support test.3mf';
  await saveMade({ files: [{ file, bytes: f.bytes, type: 'application/octet-stream' }], told: () => toast(`Saved ${file}. Open it in Bambu Studio and slice it there.`, 'success') });
}
