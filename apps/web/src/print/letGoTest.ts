/** The test of supports that let go: small numbered samples as a file for Bambu Studio, and what the person found, kept with what the app learned from prints. Nothing of it was printed yet. */
import { create } from 'zustand';
import { filamentById, printerById, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { letGoDefaults } from '@charm-studio/defaults';
import { LET_GO, type LetGoShape, type LetGoWay } from '@charm-studio/mesh';
import { bestWays, letGoAnswers, letGoEntries, ribsBetter, type LetGoAnswer } from '@charm-studio/learning';
import { figureInWorker } from '../export/client';
import { saveMade } from '../printing/madeFiles';
import { askModel } from '../split/model';
import { toast } from '../state/app';
import { wordCode } from '../state/learnedUse';
import { samplePart } from './samplePart';
import { decisionsInUse, keepDecisions } from '../state/learning';

export const useLetGoTest = create<{ open: boolean }>(() => ({ open: false }));
export const openLetGoTest = (): void => useLetGoTest.setState({ open: true });
export const closeLetGoTest = (): void => useLetGoTest.setState({ open: false });

export const SHAPE_NAMES: Record<LetGoShape, string> = { strands: 'Strands of hair', flat: 'Flat ceiling' };
export const WAY_NAMES: Record<LetGoWay, string> = { tree: 'support of Bambu Studio', points: 'our thin ribs with points', teeth: 'wavy wall with small teeth', wave: 'wavy wall, one empty layer', touch: 'wavy wall that touches', bridge: 'three ribs, thick slow lines across', free: 'nothing below, thick slow lines', usual: 'nothing below, usual lines', lid: 'closed smooth lid' };
export { LET_GO };
/** Nothing stands below this one, so there is nothing to pull off or to crush: only how smooth it is, is asked. */
export const standsFree = (sample: number): boolean => ['free', 'usual'].includes(LET_GO[sample - 1]?.way ?? '');
export interface LetGoOn { printerId: string; productId: string }
/** Printer and filament as codes, or null where one is not known. */
export function letGoPlace(catalog: BambuCatalog | null, on: LetGoOn): { printer: string; material: string } | null {
  const printer = catalog && printerById(catalog, on.printerId)?.name, material = catalog && filamentById(catalog, on.productId)?.name;
  return printer && material ? { printer: wordCode(printer), material: wordCode(material) } : null;
}
export const answersFor = (catalog: BambuCatalog | null, on: LetGoOn): LetGoAnswer[] => { const p = letGoPlace(catalog, on); return p ? letGoAnswers(decisionsInUse(), p, LET_GO) : []; };
export const ribsWereBetter = (catalog: BambuCatalog | null, on: LetGoOn): boolean | null => ribsBetter(answersFor(catalog, on));
export const bestNow = (catalog: BambuCatalog | null, on: LetGoOn): LetGoAnswer[] => bestWays(answersFor(catalog, on));
/** False when learning is off or this browser does not keep it. */
export function keepLetGo(catalog: BambuCatalog | null, on: LetGoOn, sample: number, said: Pick<LetGoAnswer, 'easy' | 'smooth' | 'weak' | 'moved'>): boolean {
  const p = letGoPlace(catalog, on), s = LET_GO[sample - 1];
  return !!p && !!s && keepDecisions(letGoEntries({ sample, ...s, ...said }, p));
}

export async function saveLetGoPiece(catalog: BambuCatalog, { printerId, productId }: LetGoOn): Promise<void> {
  const product = filamentById(catalog, productId);
  if (!product) throw new Error('Choose a filament first.');
  const samples = await askModel((a) => a.letGoPiece());
  const f = await figureInWorker({ title: 'Support test', catalog, printerId, filaments: [slotFor(product, product.colours[0] ?? null)], own: { layer_height: String(letGoDefaults.layerMm) },
    parts: samples.map(samplePart) });
  if (!f.ok) throw new Error(f.issues.find((i) => i.severity === 'error')?.message ?? 'The test piece could not be made.');
  const file = 'Support test.3mf';
  await saveMade({ files: [{ file, bytes: f.bytes, type: 'application/octet-stream' }], told: () => toast(`Saved ${file}. Open it in Bambu Studio and slice it there.`, 'success') });
}
