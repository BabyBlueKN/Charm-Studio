/** The switch between every brand and the filaments someone has, and the way to the list itself (W-23a, W-71). */
import './filamentPicker.css';
import { useEffect, useState } from 'react';
import { isVendorId, type FilamentColour } from '@charm-studio/catalog';
import { openInventory } from '../inventory/open';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { useOwned } from '../printing/ownedFilaments';
import { loadVendorCatalog } from '../printing/printing';

/** A spool's colours: hard edges for several colours side by side, a blend for a gradient. */
export function paint(c: FilamentColour): string {
  if (c.hex.length < 2) return c.hex[0] ?? 'transparent';
  if (c.kind === 'gradient') return `linear-gradient(135deg, ${c.hex.join(', ')})`;
  const step = 100 / c.hex.length;
  return `linear-gradient(135deg, ${c.hex.map((h, i) => `${h} ${i * step}% ${(i + 1) * step}%`).join(', ')})`;
}

/** Whether only the own filaments are shown: what was chosen last, else yes as soon as there are some. */
export const useMine = (): boolean => useOwned((s) => s.mine ?? s.list.length > 0);

/** Other brands on the list need their data to be shown. */
export function useOwnedData(): void {
  const wants = useOwned((s) => s.list.some((o) => isVendorId(o.productId)));
  useEffect(() => { if (wants) void loadVendorCatalog(); }, [wants]);
}

export function MineSwitch({ onChange }: { onChange?: () => void }) {
  const mine = useMine();
  const set = (v: boolean) => { useOwned.setState({ mine: v }); onChange?.(); };
  return (
    <div className="segmented mine-switch" role="group" aria-label="Which filaments to show">
      <button type="button" className={mine ? '' : 'on'} aria-pressed={!mine} onClick={() => set(false)} data-testid="filaments-all">All brands</button>
      <button type="button" className={mine ? 'on' : ''} aria-pressed={mine} onClick={() => set(true)} data-testid="filaments-mine">My filaments</button>
    </div>
  );
}

/** The number can be cleared while a new one is typed; the list changes with every whole number. */
export function Rolls({ rolls, set, label }: { label?: string; rolls: number; set: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input type="number" aria-label={label} className="text-input" min={1} max={ROLLS_MAX} value={draft ?? rolls} onKeyDown={(e) => e.stopPropagation()} onBlur={() => setDraft(null)} onChange={(e) => { setDraft(e.target.value); if (e.target.valueAsNumber >= 1) set(e.target.valueAsNumber); }} data-testid="filament-rolls" />;
}

/** Under the own filaments in every picker: where they are kept, and how to have more of them. */
export function AddFilaments() {
  const none = useOwned((s) => s.list.length === 0);
  return (
    <div className="mine-inventory">
      {none && <p className="hint" data-testid="mine-none">No filaments on your list yet.</p>}
      <button type="button" className={`btn${none ? ' btn-primary' : ''}`} onClick={openInventory} data-testid="mine-open">{none ? 'Add filaments' : 'Open my inventory'}</button>
    </div>
  );
}
