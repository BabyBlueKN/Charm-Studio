/** The switch between every brand and the filaments someone has, and the tools to fill that list (W-23a). */
import './filamentPicker.css';
import { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen } from 'lucide-react';
import { downloadBytes } from '@charm-studio/io';
import { isVendorId, type FilamentColour } from '@charm-studio/catalog';
import { changeOwned, LIST_MAX, ownedFileText, readList, ROLLS_MAX, useOwned, withRead, type ReadList } from '../printing/ownedFilaments';
import { loadVendorCatalog, usePrinting } from '../printing/printing';
import { SharedLine } from './SharedLine';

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

const colours = (n: number) => `${n} ${n === 1 ? 'colour' : 'colours'}`;

/** Fill the list from text or a file, and save it. Open when the list is empty. */
export function MyFilamentTools() {
  const list = useOwned((s) => s.list);
  const [open, setOpen] = useState(list.length === 0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<(ReadList & { kept: boolean }) | { problem: string } | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);

  const read = async (given: string) => {
    if (!given.trim()) return;
    if (given.length > LIST_MAX) return setSaid({ problem: 'This text is too long to be a list of filaments.' });
    setBusy(true);
    const cat = await loadVendorCatalog();
    setBusy(false);
    // Without the other brands their filaments would be read as something else.
    if (!cat) return setSaid({ problem: 'The list of all filaments did not load, so nothing was added. Reload the page and try again.' });
    const r = readList(given, cat.filaments);
    const kept = !r.found.length || changeOwned((l) => withRead(l, r));
    if (r.found.length) { setText(''); useOwned.setState({ mine: true }); }
    setSaid({ ...r, kept });
    box.current?.focus();
  };
  const openFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 1_000_000) return setSaid({ problem: 'This file is too big to be a list of filaments.' });
    await read(await f.text());
  };

  const rolls = list.reduce((n, o) => n + o.rolls, 0);
  return (
    <>
    {list.length > 0 && <p className="hint" data-testid="mine-count">You have {colours(list.length)}, {rolls} {rolls === 1 ? 'roll' : 'rolls'}.</p>}
    <SharedLine kind="filaments" />
    <details className="disclosure mine-tools" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} data-testid="mine-tools">
      <summary>Add from a list or an order</summary>
      <p className="hint">Paste your order, or type one filament on each line, for example "Bambu PLA Matte Plum x2".</p>
      <textarea ref={box} className="text-input" rows={4} aria-label="Your filaments, one on each line" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-testid="mine-text" />
      <div className="mine-buttons">
        <button type="button" className="btn btn-primary" disabled={!text.trim() || busy} onClick={() => void read(text)} data-testid="mine-add">{busy ? 'Reading…' : 'Add to my filaments'}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => file.current!.click()}><FolderOpen aria-hidden /> Open a list</button>
        {list.length > 0 && <button type="button" className="btn" onClick={() => downloadBytes(new TextEncoder().encode(ownedFileText(list, usePrinting.getState().catalog?.filaments ?? [])), 'my-filaments.json', 'application/json')} data-testid="mine-save"><Download aria-hidden /> Save my list</button>}
        <input ref={file} type="file" hidden accept=".json,.txt,.csv,text/plain" data-testid="mine-file" onChange={(e) => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div role="status" data-testid="mine-said">
        {said && ('problem' in said ? <p>{said.problem}</p> : (
          <>
            <p>{said.found.length ? `Added ${colours(said.found.length)}, ${said.found.reduce((n, o) => n + o.rolls, 0)} rolls.`.replace(' 1 rolls', ' 1 roll') : 'No filament was recognised. Write the brand, the name and the colour.'}{said.kept ? '' : ' This browser does not keep data, so the list is gone when you close the page. Save it to a file.'}</p>
            {said.unknown.length > 0 && <p>Not recognised: {said.unknown.slice(0, 5).join('; ')}{said.unknown.length > 5 ? ` and ${said.unknown.length - 5} more` : ''}</p>}
          </>
        ))}
      </div>
    </details>
    </>
  );
}
