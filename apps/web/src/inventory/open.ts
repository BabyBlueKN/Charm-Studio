/** Opening the Inventory from anywhere (W-71): its tab on the computer, over the page on a phone. */
import { create } from 'zustand';
import { goToTab } from '../ui/AppTabs';

/** What the filaments show: the list, or one of the ways to add to it. */
export type View = 'list' | 'picture' | 'assistant' | 'text' | 'catalogue' | 'free';
/** What was just done, and how to take it back. It stands in the line over the list, where it covers nothing. */
export interface Done { text: string; /** A few words about one row. They take the place of others, so that the list below does not move under the hand. */ brief?: true; /** False: it did not work, so it is still offered. */ undo: () => Promise<boolean> }
export const useInventory = create<{ onPhone: boolean; view: View; done: Done | null }>(() => ({ onPhone: false, view: 'list', done: null }));
/** Long enough to read it and to reach Undo (ms). */
const DONE_MS = 20_000;
let forget: ReturnType<typeof setTimeout> | undefined;
export function tell(done: Done | null): void {
  clearTimeout(forget);
  useInventory.setState({ done });
  if (done) forget = setTimeout(() => useInventory.setState({ done: null }), DONE_MS);
}

export function openInventory(): void {
  if (document.querySelector('.phone')) useInventory.setState({ onPhone: true });
  else goToTab('inventory');
}
