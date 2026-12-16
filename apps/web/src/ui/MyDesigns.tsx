/**
 * "My designs" (W-38): everything made in this browser, as pictures. One click opens a design; the one
 * that was open is kept too. A design saved as a file is opened from here as well.
 */
import { useEffect, useState } from 'react';
import { Copy, FolderOpen, Images, Trash2, X } from 'lucide-react';
import type { DesignCard } from '@charm-studio/persistence';
import * as A from '../state/actions';
import { toast, useApp } from '../state/app';
import { designs, keepDesign, openDesignId } from '../state/designs';
import { closePages } from '../state/pages';
import { withDetails } from '../state/wording';
import { dialogFocus } from './dialogFocus';
import { useOpenProject } from './Welcome';

/** With more designs than this, a field to find one by name is shown. */
const SEARCH_FROM = 9;

/** "Today at 14:05", "Yesterday", or the date. */
export function whenKept(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `Today at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
  if (days === 1) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

/** The designs in this browser, newest first; null while they are read. Read again when `key` changes. */
export function useDesigns(key: unknown): DesignCard[] | null {
  const [cards, setCards] = useState<DesignCard[] | null>(null);
  useEffect(() => {
    let live = true;
    designs.list().then((c) => { if (live) setCards(c); }, () => { if (live) setCards([]); });
    return () => { live = false; };
  }, [key]);
  return cards;
}

export function DesignPictureView({ card }: { card: DesignCard }) {
  const p = card.picture;
  if (p?.kind === 'cookie') {
    return (
      <svg className="part-picture" viewBox={p.box} aria-hidden="true">
        <path className="pp-dough" d={p.outline} strokeWidth={p.size * 0.015} />
        <path className="pp-line" d={p.detail} fillRule="evenodd" />
      </svg>
    );
  }
  if (p?.kind === 'image' && p.url.startsWith('data:image/png')) return <img src={p.url} alt="" draggable={false} />;
  return <Images aria-hidden />;
}

export function MyDesignsPage() {
  return useApp((s) => s.designsOpen) ? <MyDesigns /> : null;
}

function MyDesigns() {
  const [turn, setTurn] = useState(0);
  const cards = useDesigns(turn);
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const [input, openFile] = useOpenProject('designs-open-input');
  // The open design is shown as it is now.
  useEffect(() => { void keepDesign().then(() => setTurn((t) => t + 1)); }, []);

  const act = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(withDetails(what, e), 'error', 8000); }
    setBusy(false);
    setTurn((t) => t + 1);
  };
  const remove = (c: DesignCard) => {
    if (confirm(`Delete “${c.name}”? It cannot be brought back.`)) void act('The design was not deleted.', () => designs.remove(c.id));
  };

  const open = openDesignId();
  const words = find.trim().toLowerCase();
  const shown = cards?.filter((c) => c.name.toLowerCase().includes(words)) ?? [];
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal finish-page" role="dialog" aria-labelledby="designs-title" data-testid="designs-page">
        <div className="modal-head">
          <h2 id="designs-title"><Images size={18} aria-hidden /> My designs</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={closePages}><X size={18} /></button>
        </div>
        <div className="designs-body">
          <div className="designs-top">
            <p>Your designs are kept here by themselves, in this browser on this computer. Use Save to also keep one as a file.</p>
            {(cards?.length ?? 0) >= SEARCH_FROM && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a design" aria-label="Find a design by its name" data-testid="designs-find" />}
            <button type="button" className="btn" onClick={openFile} data-testid="designs-open-file"><FolderOpen aria-hidden /> Open a file</button>
            {input}
          </div>
          {cards && !cards.length && <p className="designs-none" data-testid="designs-none">You have no designs yet. Everything you make will show up here.</p>}
          {!!cards?.length && !shown.length && <p className="designs-none">No design has “{find.trim()}” in its name.</p>}
          <ul className="designs-grid" data-testid="designs-list">
            {shown.map((c) => (
              <li key={c.id} className={`design-card${c.id === open ? ' on' : ''}`} data-testid="design-card">
                <button type="button" className="design-open" onClick={() => void A.openDesign(c.id)} disabled={busy} aria-label={c.id === open ? `${c.name}, open now` : `Open ${c.name}`}>
                  <span className="design-picture"><DesignPictureView card={c} /></span>
                  <strong title={c.name}>{c.name}</strong>
                  <span>{c.about}</span>
                  <span>{c.id === open ? 'Open now' : whenKept(c.savedAt)}</span>
                </button>
                <div className="design-tools">
                  <button type="button" className="icon-btn" title="Make a copy" aria-label={`Make a copy of ${c.name}`} disabled={busy} onClick={() => void act('The copy was not made.', () => designs.copy(c.id, `${c.name} copy`))}><Copy size={16} /></button>
                  {c.id !== open && <button type="button" className="icon-btn" title="Delete" aria-label={`Delete ${c.name}`} disabled={busy} onClick={() => remove(c)}><Trash2 size={16} /></button>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
