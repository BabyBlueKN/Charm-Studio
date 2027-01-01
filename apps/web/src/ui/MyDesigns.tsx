/**
 * "My designs" (W-38): everything made in this browser, as pictures. One click opens a design; the one
 * that was open is kept too. A design saved as a file is opened from here as well. Several can be
 * chosen and opened together, to print their stamps on some plates and their cutters on others.
 */
import { useEffect, useState } from 'react';
import { Check, FolderOpen, Images, LayoutGrid, X } from 'lucide-react';
import { printingDefaults } from '@charm-studio/defaults';
import type { DesignCard } from '@charm-studio/persistence';
import * as A from '../state/actions';
import { toast, useApp } from '../state/app';
import type { ListedDesign } from '../state/designList';
import { allKept, designs, keepDesign, openDesignId, readDesign, tellOlder } from '../state/designs';
import { closePages } from '../state/pages';
import { allDesigns, copyDesigns, deleteDesign, useShared } from '../state/sharedDesigns';
import { onPhone, thisDevice } from '../state/thisDevice';
import { renameDesign, tabOfDesign, useTabs } from '../state/tabs';
import { copyName, plural, withDetails } from '../state/wording';
import { dialogFocus } from './dialogFocus';
import { KeptModels, useKeptModels } from '../split/OpenModel';
import { roomForModel } from './openFiles';
import { useOpenProject } from './Welcome';
import { Tap } from './Tap';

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

/** Where a file goes that is opened. Designs are copied to the folder on the computer when there is one (`sharedDesigns.ts`); a kept 3D model is not. */
export const useStays = (): string => useShared((s) => s.offered) && onPhone() ? 'It stays on this phone. Designs are also kept on your computer.' : `It stays on ${thisDevice()}.`;
/** Under a design that is not in the folder yet. */
export const onlyHere = (): string => (onPhone() ? 'Only on this phone' : 'Only in this browser');

/** The designs in this browser, and in the folder on the computer when there is one, newest first; null while they are read. Read again when `key` changes. */
export function useDesigns(key: unknown): ListedDesign[] | null {
  const [cards, setCards] = useState<ListedDesign[] | null>(null), turn = useShared((s) => s.turn);
  useEffect(() => {
    let live = true;
    allKept().then(allDesigns).then((c) => { if (live) setCards(c); }, () => { if (live) setCards([]); });
    return () => { live = false; };
  }, [key, turn]);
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

/** The name of a design, to change where it stands. Enter or Save keeps it, Escape or Cancel leaves it. */
function NameField({ name, busy, save, cancel }: { name: string; busy: boolean; save: (to: string) => void; cancel: () => void }) {
  const [to, setTo] = useState(name), ready = !!to.trim();
  return (
    <form className="design-name" onSubmit={(e) => { e.preventDefault(); if (!busy && ready) { if (to.trim() === name) cancel(); else save(to.trim()); } }}>
      <input className="text-input" aria-label={`New name for ${name}`} autoFocus maxLength={120} value={to} onFocus={(e) => e.target.select()} onChange={(e) => setTo(e.target.value)} data-testid="design-name"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } }} />
      <button type="button" className="btn" onClick={cancel} data-testid="design-name-cancel">Cancel</button>
      <button type="submit" className="btn btn-primary" disabled={busy || !ready} title={ready ? undefined : 'Write a name first'} data-testid="design-name-save">Save</button>
    </form>
  );
}

export function MyDesignsPage() {
  return useApp((s) => s.designsOpen) ? <MyDesigns /> : null;
}

function MyDesigns() {
  const [turn, setTurn] = useState(0);
  const cards = useDesigns(turn), shared = useShared((s) => s.offered), away = useShared((s) => s.away);
  // Closing a tab here makes its design one that can be deleted.
  useTabs((s) => s.tabs);
  const models = useKeptModels();
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  /** Choosing several to print together: their ids in the order they were chosen; null when not choosing. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  /** The one that gets another name. */
  const [naming, setNaming] = useState<string | null>(null);
  /** Which of them is being built now. */
  const [building, setBuilding] = useState(0);
  const [input, openFile] = useOpenProject('designs-open-input');
  // The open design is shown as it is now.
  useEffect(() => { void keepDesign().then(() => { setTurn((t) => t + 1); void copyDesigns(); }); }, []);

  const act = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast(withDetails(what, e), 'error', 8000); }
    setBusy(false);
    setTurn((t) => t + 1);
  };
  // The keyboard goes on where it was: at Rename of the same design, wherever that stands by now.
  const toRename = (id: string) => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-rename="${CSS.escape(id)}"]`)?.focus());
  const rename = async (c: ListedDesign, to: string) => {
    await act('The name was not changed.', () => renameDesign(c, to));
    setNaming(null);
    toRename(c.id);
  };
  const remove = (c: DesignCard) => {
    const ask = shared ? 'It goes from your phone and your computer. Once it is in the folder on your computer, it is kept there under “deleted” for 30 days.' : 'It cannot be brought back.';
    if (confirm(`Delete “${c.name}”? ${ask}`)) void act('The design was not deleted.', () => deleteDesign(c));
  };

  const toggle = (id: string) => setChosen((c) => c && (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const together = async () => {
    setBusy(true);
    await A.openTogether(chosen!, setBuilding);
    setBusy(false);
    setBuilding(0);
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
            <p>{chosen ? 'Choose the designs you want to put together. Their stamps go on some plates and their cutters on others. The designs themselves stay as they are.' : shared ? `Your designs are the same on your phone and your computer. ${away ? 'The folder on your computer cannot be reached now; it is tried again by itself.' : cards?.some((c) => c.waiting) ? `One marked “${onlyHere()}” is still being copied.` : ''}` : `Your designs are kept here by themselves, in this browser on ${thisDevice()}. Use Save to also keep one as a file.`}</p>
            {(cards?.length ?? 0) >= SEARCH_FROM && <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a design" aria-label="Find a design by its name" data-testid="designs-find" />}
            {!chosen && (cards?.length ?? 0) > 1 && <button type="button" className="btn" onClick={() => { setNaming(null); setChosen([]); }} data-testid="designs-choose"><LayoutGrid aria-hidden /> Put several together</button>}
            {!chosen && <button type="button" className="btn" onClick={openFile} disabled={busy} data-testid="designs-open-file"><FolderOpen aria-hidden /> Open a file</button>}
            {input}
          </div>
          {cards && !cards.length && models && !models.length && <div className="designs-none" data-testid="designs-none"><p>You have no designs yet. Everything you make will show up here.</p><button type="button" className="btn btn-primary" data-testid="designs-start" onClick={closePages}>Start your first one</button></div>}
          {!!cards?.length && !shown.length && <p className="designs-none">No design has “{find.trim()}” in its name.</p>}
          <ul className="designs-grid" data-testid="designs-list">
            {shown.map((c) => (
              <li key={c.id} className={`design-card${chosen ? (chosen.includes(c.id) ? ' on' : '') : c.id === open ? ' on' : ''}`} data-testid="design-card">
                <button type="button" className="design-open" onClick={() => (chosen ? toggle(c.id) : void A.openDesign(c.id))} disabled={busy} aria-pressed={chosen ? chosen.includes(c.id) : undefined}>
                  <span className="design-picture"><DesignPictureView card={c} /></span>
                  <strong title={c.name}>{!chosen && c.id !== open && <span className="sr-only">Open </span>}{c.name}</strong>
                  <span>{c.about}</span>
                  <span>{c.id === open ? 'Open now' : tabOfDesign(c.id) !== null ? 'Open in another tab' : whenKept(c.savedAt)}</span>
                  {shared && c.waiting && <span className="design-waiting">{onlyHere()}</span>}
                </button>
                {chosen ? <span className="design-tick" aria-hidden>{chosen.includes(c.id) && <Check size={16} />}</span> : <>{naming === c.id && <NameField name={c.name} busy={busy} save={(to) => void rename(c, to)} cancel={() => { setNaming(null); toRename(c.id); }} />}<div className="design-tools">
                  <button type="button" title="Make a copy" aria-label={`Make a copy of ${c.name}`} disabled={busy} onClick={() => void act('The copy was not made.', async () => { const d = await readDesign(c.id); if (d?.older) tellOlder(c.id, d.older); await designs.copy(c.id, copyName(c.name, cards?.map((x) => x.name) ?? [])); void copyDesigns(false); })}>Copy</button>
                  <button type="button" title="Give it another name" aria-label={`Rename ${c.name}`} disabled={busy} data-rename={c.id} data-testid="design-rename" onClick={() => setNaming(c.id)}>Rename</button>
                  {tabOfDesign(c.id) === null
                    ? <button type="button" aria-label={`Delete ${c.name}`} disabled={busy} onClick={() => remove(c)}>Delete</button>
                    : <button type="button" title="To delete it, close its tab first" aria-label={`Delete ${c.name}: close its tab first`} aria-disabled disabled={busy} data-testid="design-open-no-delete" onClick={() => toast(`“${c.name}” is open. Close its tab first, then you can delete it.`, 'info', 6000)}>Delete</button>}
                </div></>}
              </li>
            ))}
          </ul>
          {!chosen && <KeptModels before={() => { closePages(); roomForModel(); }} />}
        </div>
        {chosen && (
          <div className="modal-actions finish-actions">
            <span className="hint" role="status" data-testid="designs-chosen"><Tap>{building ? `Getting design ${building} of ${chosen.length} ready…` : chosen.length > printingDefaults.maxJoinedDesigns ? `${plural(chosen.length, 'design')} chosen. Put at most ${printingDefaults.maxJoinedDesigns} together.` : chosen.length ? `${plural(chosen.length, 'design')} chosen` : 'Click the designs you want.'}</Tap></span>
            {building > 0 && <progress value={building - 1} max={chosen.length} aria-label="Designs that are ready" />}
            {shown.length > 1 && !busy && <button type="button" className="btn" onClick={() => setChosen(shown.every((c) => chosen.includes(c.id)) ? [] : [...new Set([...chosen, ...shown.map((c) => c.id)])])} data-testid="designs-all">{shown.every((c) => chosen.includes(c.id)) ? 'Choose none' : 'Choose all'}</button>}
            <button type="button" className="btn" onClick={() => (busy ? closePages() : setChosen(null))} data-testid="designs-cancel">{busy ? 'Stop' : 'Cancel'}</button>
            <button type="button" className="btn btn-primary" disabled={busy || chosen.length < 2 || chosen.length > printingDefaults.maxJoinedDesigns} onClick={() => void together()} data-testid="designs-together"><LayoutGrid size={16} aria-hidden /> Put together</button>
          </div>
        )}
      </div>
    </div>
  );
}
