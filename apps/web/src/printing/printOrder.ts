/**
 * The print order of painted parts in a design of the 3D Editor: all together, each on a plate, or one after another with a purge piece.
 * The same choice as in Save for Bambu Studio of the 3D Splitter, kept apart from it. Cookie parts and files with settings of their own stay as they are.
 */
import { create } from 'zustand';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Project } from '@charm-studio/document';
import { fileInUse } from '@charm-studio/printopt';
import type { Ordered, PieceShape, PrintOrder } from '@charm-studio/bambu3mf';
import { designSubject } from './ownPrint';
import { piecesOf } from './purgePlaces';
import { isOrder, turnsOf, type Order } from '../split/plates';

const KEY = 'charm-studio:editor-order';
function kept(): Order {
  try {
    const v = localStorage.getItem(KEY);
    return isOrder(v) ? v : 'layers';
  } catch {
    return 'layers'; // storage is off in this browser
  }
}
/** `said`: about the last file saved in an order, for the design and the order it was saved with. */
export const usePrintOrder = create<{ order: Order; said: { project: Project; order: Order; text: string } | null }>(() => ({ order: kept(), said: null }));
export function choosePrintOrder(order: Order): void {
  usePrintOrder.setState({ order });
  try {
    localStorage.setItem(KEY, order);
  } catch { /* kept until the page is closed */ }
}

const COOKIE: ReadonlySet<string> = new Set(['stamp', 'cutter', 'handle', 'lockPart']);
/** Whether there is an order to choose: several parts, one of them painted with several filaments, and no cookie part. */
export function offersOrder(p: Project): boolean {
  const nodes = Object.values(p.nodes);
  if (p.printing.apart || fileInUse(p) || nodes.some((n) => COOKIE.has(n.kind) || (n.kind === 'primitive' && n.fitStep !== undefined))) return false;
  const parts = p.rootIds.map((id) => p.nodes[id]!).filter((n) => n.visible && n.role === 'solid');
  return parts.length > 1 && parts.some((n) => n.kind === 'mesh' && !!n.paint && new Set(n.paint.colours.map((c) => c.filamentId)).size > 1);
}
/** What the file is made with, or undefined when the parts are printed all together as they lie. `order`: another one than is chosen. */
export function orderFor(p: Project, order: Order = usePrintOrder.getState().order, shape?: PieceShape): PrintOrder | undefined {
  if (order === 'layers' || !offersOrder(p)) return undefined;
  return order === 'plates' ? { alone: true } : { ...turnsOf(order, shape), ...(Object.keys(piecesOf(designSubject(p))).length > 0 && { pieceAt: piecesOf(designSubject(p)) }) };
}
/** What to know about a file that was saved in an order. */
export function orderSaid({ plates, turns }: Pick<Ordered, 'plates' | 'turns'>): string {
  const grams = Math.max(1, Math.round((turns.purgeMm3 / 1000) * splitterDefaults.purge.gramsPerCm3));
  return [
    `Saved on ${plates.length} ${plates.length === 1 ? 'plate' : 'plates'}.`,
    ...(turns.pieces ? [`${turns.plates === 1 ? 'One plate prints its' : `${turns.plates} plates print their`} parts one after another, with ${turns.pieces === 1 ? 'a purge piece' : `${turns.pieces} purge pieces`} of about ${grams} g in all${turns.shaped ? '' : ' to throw away'}.`] : []),
  ].join(' ');
}
