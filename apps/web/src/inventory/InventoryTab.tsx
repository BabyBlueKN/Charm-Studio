/** The Inventory (W-71): what someone has at home, one kind of thing on each sub tab. A new kind is one more entry in KINDS. See docs/design/INVENTORY.md. */
import { useState, type ComponentType } from 'react';
import { ChevronLeft } from 'lucide-react';
import { dialogFocus, trapTab } from '../ui/dialogFocus';
import { FilamentsPage } from './FilamentsPage';
import { useInventory } from './open';
import './inventory.css';

const KINDS: readonly { id: string; label: string; Page: ComponentType }[] = [{ id: 'filaments', label: 'Filaments', Page: FilamentsPage }];

function Kinds() {
  const [id, setId] = useState(KINDS[0]!.id), { Page } = KINDS.find((k) => k.id === id)!;
  return (
    <>
      <div className="inventory-kinds" role="tablist" aria-label="What you have"
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          const next = KINDS[(KINDS.findIndex((k) => k.id === id) + step + KINDS.length) % KINDS.length]!;
          setId(next.id);
          e.currentTarget.querySelector<HTMLElement>(`#inventory-tab-${next.id}`)?.focus();
        }}>
        {KINDS.map((k) => <button key={k.id} type="button" role="tab" id={`inventory-tab-${k.id}`} aria-selected={k.id === id} aria-controls="inventory-kind" tabIndex={k.id === id ? 0 : -1} data-testid={`inventory-${k.id}`} onClick={() => setId(k.id)}>{k.label}</button>)}
      </div>
      <div className="inventory-body" role="tabpanel" id="inventory-kind" aria-labelledby={`inventory-tab-${id}`} tabIndex={0}><Page /></div>
    </>
  );
}

export function InventoryTab({ inert }: { inert: boolean }) {
  return <section className="inventory" aria-label="Inventory" data-testid="inventory" inert={inert}><Kinds /></section>;
}

/** Over the page of the phone, until it is closed. */
export function PhoneInventory() {
  const close = (): void => useInventory.setState({ onPhone: false });
  return (
    <section ref={dialogFocus} tabIndex={-1} className="inventory phone-inventory" role="dialog" aria-modal="true" aria-labelledby="inventory-title" data-testid="inventory" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) close(); trapTab(e, e.currentTarget); }}>
      <header><button type="button" aria-label="Back" data-testid="inventory-close" onClick={close}><ChevronLeft aria-hidden /></button><h2 id="inventory-title">Inventory</h2></header>
      <Kinds />
    </section>
  );
}
