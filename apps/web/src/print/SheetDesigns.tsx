/** Saved designs for the list of several files: chosen by their pictures, several at once. None of them is opened, and none is changed. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Images, X } from 'lucide-react';
import { keepDesign, openDesignId, readDesign, tellOlder } from '../state/designs';
import { plural } from '../state/wording';
import { dialogFocus } from '../ui/dialogFocus';
import { DesignPictureView, useDesigns, whenKept } from '../ui/MyDesigns';
import { addDesigns } from './sheet';

export function SheetDesigns({ disabled }: { disabled: boolean }) {
  const [on, setOn] = useState(false);
  return (
    <>
      <button type="button" className="btn" disabled={disabled} data-testid="sheet-designs" onClick={() => setOn(true)}><Images aria-hidden /> My designs</button>
      {on && createPortal(<Choose onClose={() => setOn(false)} />, document.body)}
    </>
  );
}

function Choose({ onClose }: { onClose: () => void }) {
  const [turn, setTurn] = useState(0), cards = useDesigns(turn), [find, setFind] = useState(''), [chosen, setChosen] = useState<readonly string[]>([]);
  // The design that is open is taken as it is now.
  useEffect(() => { let live = true; void keepDesign().then(() => { if (live) setTurn(1); }); return () => { live = false; }; }, []);
  const words = find.trim().toLowerCase(), shown = cards?.filter((c) => c.name.toLowerCase().includes(words)) ?? [], open = openDesignId();
  const add = (): void => {
    void addDesigns(chosen.flatMap((id) => { const c = cards?.find((x) => x.id === id); return c ? [{ name: c.name, read: async () => { const d = await readDesign(id); if (!d) throw new Error('It is not there any more.'); if (d.older) tellOlder(id, d.older); return d.project; } }] : []; }));
    onClose();
  };
  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogFocus} tabIndex={-1} className="modal sheet-designs" role="dialog" aria-modal="true" aria-labelledby="sheet-designs-title" data-testid="sheet-designs-page" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
        <div className="modal-head">
          <h2 id="sheet-designs-title"><Images size={18} aria-hidden /> Print saved designs</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="designs-body">
          {(cards?.length ?? 0) > 6 && <div className="designs-top"><input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a design" aria-label="Find a design by its name" data-testid="sheet-designs-find" /></div>}
          {cards && !shown.length && <p className="designs-none">{cards.length ? `No design has “${find.trim()}” in its name.` : 'You have no designs yet.'}</p>}
          <ul className="designs-grid">
            {shown.map((c) => {
              const here = chosen.includes(c.id);
              return (
                <li key={c.id} className={`design-card${here ? ' on' : ''}`} data-testid="sheet-design">
                  <button type="button" className="design-open" aria-pressed={here} onClick={() => setChosen(here ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])}>
                    <span className="design-picture"><DesignPictureView card={c} /></span>
                    <strong title={c.name}>{c.name}</strong>
                    <span>{c.about}</span>
                    <span>{c.id === open ? 'Open now' : whenKept(c.savedAt)}</span>
                  </button>
                  <span className="design-tick" aria-hidden>{here && <Check size={16} />}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={!chosen.length} data-testid="sheet-designs-add" onClick={add}>{chosen.length ? `Add ${plural(chosen.length, 'design')}` : 'Choose a design'}</button>
        </div>
      </div>
    </div>
  );
}
