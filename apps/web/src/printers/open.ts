/** Opening the printers from anywhere (W-85): their tab on the computer, over the page on a phone. */
import { create } from 'zustand';
import { goToTab } from '../ui/AppTabs';

export const usePrintersOnPhone = create<{ on: boolean }>(() => ({ on: false }));
export function openPrinters(): void {
  if (document.querySelector('.phone')) usePrintersOnPhone.setState({ on: true });
  else goToTab('printers');
}
