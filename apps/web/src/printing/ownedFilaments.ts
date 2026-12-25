/**
 * The filaments someone has at home, for every picker (W-23a, W-71). The list itself is in the Inventory (inventory/stock.ts), which
 * keeps this one up to date; it is stored too, so that the pickers know it before the catalogue is there.
 */
import { create } from 'zustand';
import { parseOwned, type OwnedFilament } from './ownedList';

export { ownedProducts, parseOwned, type OwnedFilament } from './ownedList';
export const OWNED_KEY = 'charm-studio:my-filaments';
/** Where the Splitter kept its own list on 2026-12-17, before there was one for the whole app. */
export const OLD_KEY = 'charm-studio:my-spools';

export function storedOwned(): OwnedFilament[] {
  try {
    return parseOwned(localStorage.getItem(OWNED_KEY) ?? localStorage.getItem(OLD_KEY));
  } catch {
    return []; // storage is off in this browser
  }
}

export const useOwned = create<{ list: OwnedFilament[]; /** The switch: null follows the list (mine when there is one). */ mine: boolean | null }>(() => ({ list: storedOwned(), mine: null }));
