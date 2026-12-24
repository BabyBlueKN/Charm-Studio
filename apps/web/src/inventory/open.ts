/** Opening the Inventory from anywhere (W-71): its tab on the computer, over the page on a phone. */
import { create } from 'zustand';
import { goToTab } from '../ui/AppTabs';

/** What the filaments show: the list, or one of the ways to add to it. */
export type View = 'list' | 'text' | 'catalogue' | 'free';
export const useInventory = create<{ onPhone: boolean; view: View }>(() => ({ onPhone: false, view: 'list' }));

export function openInventory(): void {
  if (document.querySelector('.phone')) useInventory.setState({ onPhone: true });
  else goToTab('inventory');
}
