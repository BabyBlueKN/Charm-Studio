/** The way from an older window to the Print page, where the same choices are all in one place (W-65). */
import { Printer } from 'lucide-react';
import { goToTab } from './AppTabs';

export function ToPrint() {
  return <p className="hint to-print"><button type="button" className="link-btn" data-testid="to-print" onClick={() => goToTab('print')}><Printer size={14} aria-hidden /> See it all on the Print page</button></p>;
}
