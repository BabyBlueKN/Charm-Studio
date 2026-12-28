/** Whether the same order was added from a picture before (W-71). Only a number made from filaments, rolls and day is kept, on this device: no picture, no text, no order number. */
import type { Given } from './given';
import { FILAMENTS } from './filaments';

const KEY = 'charm-studio:pictures-added', MOST = 100;
export function markOf(rows: readonly Given[]): string {
  const text = [rows[0]?.item.bought ?? '', ...rows.map((r) => `${FILAMENTS.keyOf(r.item)} x${r.item.rolls}`).sort()].join('\n');
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}
const all = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } };
export const wasAdded = (mark: string): boolean => all().includes(mark);
export function noteAdded(mark: string): void { try { localStorage.setItem(KEY, JSON.stringify([...all().filter((m) => m !== mark), mark].slice(-MOST))); } catch { /* Then it is not noticed the next time. */ } }
export function forgetAdded(mark: string): void { try { localStorage.setItem(KEY, JSON.stringify(all().filter((m) => m !== mark))); } catch { /* As above. */ } }
