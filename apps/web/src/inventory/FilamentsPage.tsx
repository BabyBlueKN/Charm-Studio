/** Inventory, Filaments (W-71): what someone has at home, with brand, colour, rolls and grams left, and the ways to add to it. The list is Filaments.csv; stock.ts keeps it. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Bot, ChevronDown, Download, FileUp, ImagePlus, ListPlus, PenLine, Plus, Search, Trash2, TriangleAlert } from 'lucide-react';
import { downloadBytes } from '@charm-studio/io';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { useOwned } from '../printing/ownedFilaments';
import { toast } from '../state/app';
import { useLists } from '../state/sharedLists';
import { MenuButton } from '../ui/ContextMenu';
import { FilamentPicker } from '../ui/FilamentPicker';
import { HelpMark } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { SharedLine } from '../ui/SharedLine';
import { useAssistant } from './assistant';
import { CheckTable, type Asked } from './CheckTable';
import { Draft, Fields, GramsLeft, Rolls } from './Fields';
import { decodeText } from './csv';
import { FILAMENTS, gramsLeft, usableGrams, NEW_FILAMENT, enteredLeft, type Filament } from './filaments';
import { FromPicture, picturesIn } from './FromPicture';
import { readGiven, type Given, type Reading } from './given';
import { canChoose, noColour, rowOf, type Ref } from './known';
import { tell, useInventory, type View } from './open';
import { Heads, kilos, spoken, StockName, words } from './parts';
import { forgetAdded, noteAdded } from './readBefore';
import { Done, putBack, WaitingAll } from './SavedPrints';
import { plannedByRow, plannedFor, setLow, useLow, useWaiting } from './waiting';
import { addRows, removeRow, setLefts, setRow, takeList, useStock, type Change, type Row } from './stock';
import { writeTable } from './table';
import { WithAssistant } from './WithAssistant';

const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** PLA is always on top (owner, 2026-12-24). */
const ease = (f: Filament): number => { const m = f.material || f.product; return /^PLA\+?$/i.test(m) ? 0 : /^PLA\b/i.test(m) ? 1 : /^PETG$/i.test(m) ? 2 : 3; };
const byName = (a: Row, b: Row): number => ease(a.item) - ease(b.item) || a.item.brand.localeCompare(b.item.brand) || a.item.product.localeCompare(b.item.product) || a.item.colour.localeCompare(b.item.colour, undefined, { numeric: true }) || (a.key < b.key ? -1 : 1);
const kept = (r: Pick<Change, 'why'>): void => { if (r.why) toast(r.why, 'warning', 8000); };
const show = (view: View): void => useInventory.setState({ view });
const NONE: readonly File[] = [];

export function FilamentsPage() {
  const view = useInventory((s) => s.view), cat = usePrinting((s) => s.catalog), vendors = usePrinting((s) => s.vendors), failed = usePrinting((s) => s.catalogError);
  const [reading, setNow] = useState<Reading | null>(null), [pictures, setPictures] = useState(NONE), cuts = useRef<string[]>([]);
  /** The pieces of a picture are let go with the table that shows them. */
  const letGo = (): void => { cuts.current.forEach((c) => URL.revokeObjectURL(c)); cuts.current = []; };
  const setReading = (r: Reading | null): void => { letGo(); cuts.current = r?.rows.flatMap((x) => x.cut || []) ?? []; setPictures(NONE); setNow(r); };
  useEffect(() => { void loadCatalog(); return () => { letGo(); show('list'); tell(null); }; }, []);  
  // What an assistant proposes opens here to check, but never over another table.
  const proposed = useAssistant((s) => s.proposed);
  useEffect(() => {
    if (proposed && !reading) { setReading(proposed); useAssistant.setState({ proposed: null, page: 'checking' }); } else useAssistant.setState({ page: reading ? 'checking' : 'open' });
  }, [proposed, reading]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => useAssistant.setState({ page: 'closed' }), []);
  // A picture can be dropped or pasted anywhere here, but not over a table that is being checked.
  useEffect(() => {
    if (reading) return;
    const take = (e: Event, d: DataTransfer | null): void => {
      const all = document.querySelector('.inventory[inert]') ? [] : picturesIn(d);
      if (!all.length) return;
      e.preventDefault();
      setPictures(all);
      show('picture');
    };
    const drop = (e: DragEvent): void => take(e, e.dataTransfer), over = (e: DragEvent): void => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    // Cells copied from Excel come as text and as a picture: then the text is meant.
    const paste = (e: ClipboardEvent): void => { if (!e.clipboardData?.types.includes('text/plain')) take(e, e.clipboardData); };
    window.addEventListener('drop', drop);
    window.addEventListener('dragover', over);
    window.addEventListener('paste', paste);
    return () => { window.removeEventListener('drop', drop); window.removeEventListener('dragover', over); window.removeEventListener('paste', paste); };
  }, [reading]);
  const back = (): void => { setReading(null); show('list'); };
  /** Grams that were approved go to exactly the rows that were shown. One that is not as it was then is asked about again, and nothing is changed yet. */
  const change = async (rows: readonly Given[]): Promise<Asked> => {
    const r = await setLefts(rows.flatMap((g) => (g.left?.was ? [{ key: g.left.key, was: g.left.was, grams: gramsLeft(g.item) }] : [])));
    if (r.changed.size) return {
      why: `${words(r.changed.size, 'filament')} changed on your list meanwhile. Look at the marked ones again. Nothing was changed yet.`,
      again: new Map(rows.flatMap((g): [number, Partial<Given>][] => {
        const now = g.left && r.changed.get(g.left.key);
        return now === undefined ? [] : [[g.id, { on: false, left: { key: g.left!.key, was: now }, ...(now ? { item: enteredLeft(now, gramsLeft(g.item)), unsure: ['It was changed meanwhile. Are these grams still right?'] } : { unsure: ['It is not on your list any more.'] }) }]];
      })),
    };
    if (r.why) return { why: r.why };
    kept(r);
    tell({ text: `${words(rows.length, 'filament')} changed.`, undo: () => putBack(r.undo) });
    back();
    return null;
  };
  const add = async (items: readonly Filament[], stock: boolean, mark?: string): Promise<Asked> => {
    // On a picture what belongs together has been joined: what is there twice are two purchases.
    const r = await (stock ? takeList(items) : addRows(items, !!mark));
    if (r.why) return { why: r.why };
    useOwned.setState({ mine: true });
    kept(r);
    tell({ text: `${[r.added.length && `${words(r.added.length, 'filament')} added`, r.more.length && `${words(r.more.length, 'filament')} ${stock ? 'changed' : 'had more rolls added'}`].filter(Boolean).join(', ')}.`, undo: async () => { const did = await putBack(r.undo); if (did && mark) forgetAdded(mark); return did; } });
    if (mark) noteAdded(mark);
    back();
    return null;
  };
  const open = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    if (f.size > 2_000_000) return toast('This file is too big to be a list of filaments.', 'warning');
    const all = await loadVendorCatalog();
    if (!all) return toast('The list of all filaments did not load. Reload the page and try again.', 'warning');
    const r = readGiven(decodeText(new Uint8Array(await f.arrayBuffer())), all);
    if ('problem' in r) return toast(r.problem, 'warning');
    setReading(r);
  };
  if (failed) return <p className="hint">The list of filaments did not load. Reload the page to try again.</p>;
  if (reading) return <CheckTable reading={reading} onBack={() => setReading(null)} onAdd={(rows) => (rows.some((r) => r.left) ? change(rows) : add(rows.map((r) => r.item), reading.stock, reading.mark))} />;
  if (view === 'picture') return <FromPicture first={pictures} onRead={setReading} onBack={back} />;
  if (view === 'assistant') return <WithAssistant onBack={back} />;
  if (view === 'text') return <FromText onRead={setReading} onBack={back} />;
  if (view === 'free') return <ByHand onAdd={(f) => void add([f], false).then((no) => { if (no) toast(no.why, 'warning', 8000); })} onBack={() => show('catalogue')} />;
  if (view === 'catalogue') return (
    <section className="stock-hand" aria-label="Choose from the catalog" data-testid="stock-catalogue">
      <div className="stock-say"><button type="button" className="btn" data-testid="stock-back" onClick={back}>Back to the list</button><button type="button" className="link-btn" data-testid="stock-not-listed" onClick={() => show('free')}>It is not in the catalog</button></div>
      {cat && vendors !== 'idle' ? null : <p className="hint" role="status">Loading the filaments…</p>}
      {cat && <FilamentPicker cat={cat} own to="your filaments" onAdd={async (slot) => {
        const p = cat.filaments.find((f) => f.id === slot.productId), c = p?.colours.find((x) => x.name === slot.colourName);
        if (!p || !c) { toast('Choose a color.', 'warning'); return false; }
        useOwned.setState({ mine: true });
        const r = await addRows([rowOf(p, c)]);
        kept(r);
        return !r.why;
      }} />}
    </section>
  );
  return <List onOpen={(f) => void open(f)} />;
}

function List({ onOpen }: { onOpen: (f: File | undefined) => void }) {
  const rows = useStock((s) => s.rows), refs = useStock((s) => s.refs), offered = useLists((s) => s.offered), bad = useLists((s) => s.file.bad);
  const planned = usePlanned(rows), lowGrams = useLow((s) => s.grams), [onlyLow, setOnlyLow] = useState(false);
  /** What is used up is no longer running low. */
  const low = rows.filter((r) => usableGrams(r.item) > 0 && usableGrams(r.item) - planned(r) < lowGrams), some = onlyLow && low.length > 0 ? low : rows;
  const [text, setText] = useState(''), [open, setOpen] = useState<string | null>(null), file = useRef<HTMLInputElement>(null), order = useRef<string[]>([]);
  const shown = useMemo(() => {
    const want = fold(text).split(/\s+/).filter(Boolean), hex = (r: Row): string => (refs.get(r.key)?.spool.hex ?? r.item.hex).join(' ');
    const all = some.filter((r) => { const has = fold([r.item.brand, r.item.product, r.item.material, r.item.colour, r.item.code, hex(r), r.item.shop, r.item.notes].join(' ')); return want.every((w) => has.includes(w)); }).sort(byName);
    // While one is open, nothing moves under the hand: a new name is sorted in later.
    if (open) all.sort((a, b) => { const at = (r: Row) => { const i = order.current.indexOf(r.key); return i < 0 ? Infinity : i; }; const x = at(a), y = at(b); return x === y ? 0 : x - y; });
    order.current = all.map((r) => r.key);
    return all;
  }, [some.map((r) => r.key).join(), rows, refs, text, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = async (key: string, item: Filament, was: Filament, step?: number): Promise<void> => {
    const r = await setRow(key, item, was, step);
    kept(r);
    // Always the last thing: an Undo of something before it would be taken for this one.
    if (!r.why) tell({ brief: true, text: `${item.colour || item.product || item.material || item.brand}: ${item.rolls !== was.rolls ? words(item.rolls, 'roll') : gramsLeft(item) !== gramsLeft(was) ? `${gramsLeft(item)} g left` : 'changed'}.`, undo: () => putBack(r.undo) });
    if (r.key !== key) { order.current = order.current.map((k) => (k === key ? r.key : k)); setOpen((o) => (o === key ? r.key : o)); }
  };
  const set = (key: string, item: Filament, was: Filament, step?: number): string | null => {
    if (!FILAMENTS.keyOf(item)) return 'A filament needs a name, a material or a color.';
    void change(key, item, was, step);
    return null;
  };
  const remove = async (r: Row): Promise<void> => {
    const done = await removeRow(r.key);
    kept(done);
    if (done.why) return;
    setOpen(null);
    tell({ text: `Removed ${spoken(r.item)}.`, undo: () => putBack(done.undo) });
  };
  const rolls = rows.reduce((n, r) => n + r.item.rolls, 0), grams = rows.reduce((n, r) => n + usableGrams(r.item), 0);
  const save = (): void => downloadBytes(new TextEncoder().encode(writeTable(FILAMENTS, new Map(rows.map((r) => [r.key, r])), null)), FILAMENTS.file, 'text/csv');
  const ways = [
    { label: 'From a picture', hint: 'An order, a receipt or a label', icon: ImagePlus, testId: 'add-picture', run: () => show('picture') },
    { label: 'From a list', hint: 'Paste an order, or one filament on each line', icon: ListPlus, testId: 'add-text', run: () => show('text') },
    { label: 'With Claude or Codex', hint: 'It reads an order for you, and you check it', icon: Bot, testId: 'add-assistant', run: () => show('assistant') },
    { label: 'By hand', hint: 'Choose it from the catalog, or write it yourself', icon: BookOpen, testId: 'add-hand', run: () => show('catalogue') },
    { label: 'Open a CSV', hint: 'A list from Excel or another program', icon: FileUp, testId: 'open-csv', run: () => file.current?.click() },
  ];
  const add = (
    <MenuButton className="btn btn-primary stock-add" title="Add filaments" menu="Add filaments" testId="stock-add" label={<><Plus aria-hidden /> Add filaments</>} entries={() => [...ways.slice(0, -1), 'separator', ways.at(-1)!, { label: 'Save as CSV', icon: Download, testId: 'save-csv', run: save }]} />
  );
  const input = <input ref={file} type="file" hidden accept=".csv,.txt,.tsv,.json,text/csv,text/plain" data-testid="stock-file" onChange={(e) => { onOpen(e.target.files?.[0]); e.target.value = ''; }} />;
  const ready = useStock((s) => s.ready), off = useStock((s) => s.off), back = useStock((s) => s.back), over = useStock((s) => s.over), faults = <>{off && <Problem severity="warning" testId="stock-off" message={off} />}{over && <Problem severity="warning" testId="stock-over" message={over} />}{back && <Problem severity="warning" testId="stock-back-again" message={back} />}{bad.length > 0 && (
    <Problem severity="warning" testId="stock-bad" message={`${words(bad.length, 'line')} of Filaments.csv cannot be read and ${bad.length === 1 ? 'is' : 'are'} left as ${bad.length === 1 ? 'it is' : 'they are'}.`}>
      <ul>{bad.slice(0, 3).map((b) => <li key={b.line}>Line {b.line}: {b.why}</li>)}{bad.length > 3 && <li>And {bad.length - 3} more.</li>}</ul>
    </Problem>
  )}</>;
  if (!ready) return <p className="hint" role="status">Loading your filaments…</p>;
  // Not "No filaments yet": they may be there.
  if (off && !rows.length) return faults;
  if (!rows.length) return (
    <div className="stock-none" data-testid="stock-none">
      <h2>No filaments yet</h2>
      <p>Add what you have at home, and every filament choice in the app can show only those.</p>
      <Done />
      <ul className="stock-ways" aria-label="Ways to add filaments">
        {ways.map(({ label, hint, icon: Icon, testId, run }) => <li key={testId}><button type="button" data-testid={testId} onClick={run}><Icon aria-hidden /><strong>{label}</strong><span>{hint}</span></button></li>)}
      </ul>
      {input}{faults}
      <SharedLine kind="filaments" />
    </div>
  );
  return (
    <section className="stock" aria-label="Filaments" data-testid="stock">
      <div className="stock-head">
        <label className="filament-search"><Search aria-hidden /><input type="search" className="text-input" placeholder="Brand, name, color or hex" aria-label="Search your filaments" value={text} data-testid="stock-search" onChange={(e) => setText(e.target.value)} /></label>
        <p className="stock-sum"><Done /><span className="stock-all" data-testid="stock-sum"><strong>{words(rows.length, 'filament')}</strong>, {words(rolls, 'roll')}, {kilos(grams)} left</span></p>
        {offered ? <SharedLine kind="filaments" /> : <p className="stock-where">Kept in this browser <HelpMark name="Where is my list?">The list is in this browser, on this device only. Save it as a CSV to have it in Excel or elsewhere, and open it again here.</HelpMark></p>}
        {add}{input}
      </div>
      {faults}
      <WaitingAll />
      <Low low={low} only={onlyLow && low.length > 0} setOnly={setOnlyLow} />
      {shown.length > 0 && <Heads />}
      <ul className="stock-list" data-testid="stock-list">
        {shown.map((r) => <Line key={r.key} r={r} planned={planned(r)} low={low.includes(r)} at={refs.get(r.key)} open={open === r.key} onOpen={() => setOpen(open === r.key ? null : r.key)} set={(f, step) => set(r.key, f, r.item, step)} remove={() => void remove(r)} />)}
      </ul>
      {!shown.length && <p className="hint" role="status">Nothing on your list matches. Try fewer words.</p>}
    </section>
  );
}

/** What is planned for each row, g: what saved prints that wait still take of it. */
function usePlanned(rows: readonly Row[]): (r: Row) => number {
  const jobs = useWaiting((s) => s.jobs), cat = usePrinting((s) => s.catalog), refs = useStock((s) => s.refs);
  return useMemo(() => { const byRow = plannedByRow(rows, refs, plannedFor(jobs, cat)); return (r) => byRow.get(r.key) ?? 0; }, [rows, jobs, cat, refs]);
}

/** Which filaments are running low, and from how many grams on. */
function Low({ low, only, setOnly }: { low: readonly Row[]; only: boolean; setOnly: (on: boolean) => void }) {
  const grams = useLow((s) => s.grams), names = low.slice(0, 2).map((r) => `${r.item.product || r.item.material} ${r.item.colour}`.trim());
  return (
    <div className={`stock-low${low.length ? ' some' : ''}`} data-testid="stock-low">
      {low.length > 0 ? <TriangleAlert aria-hidden /> : null}
      <span role="status">{low.length ? <><strong>Running low:</strong> {names.join(', ')}{low.length > 2 && ` and ${low.length - 2} more`}</> : 'Nothing is running low'}</span>
      {(low.length > 2 || only) && <button type="button" className="link-btn" aria-pressed={only} data-testid="stock-low-only" onClick={() => setOnly(!only)}>{only ? 'Show all' : 'Show them'}</button>}
      <label>Low is below <Draft value={String(grams)} inputMode="numeric" aria-label="Running low below, in grams" data-testid="stock-low-grams" set={(v) => { const n = Number(v.trim()); if (!/^\d{1,4}$/.test(v.trim()) || n > 5000) return 'Write the grams, from 0 to 5000.'; setLow(n); return null; }} /> g</label>
    </div>
  );
}

function Line({ r, planned, low, at, open, onOpen, set, remove }: { r: Row; planned: number; low: boolean; at: Ref | undefined; open: boolean; onOpen: () => void; set: (f: Filament, step?: number) => string | null; remove: () => void }) {
  const f = r.item, name = spoken(f);
  return (
    <li className={`stock-row${usableGrams(f) ? '' : ' used'}${open ? ' open' : ''}`} data-testid="stock-row">
      <div className="stock-line">
        <StockName item={f} at={at} planned={planned} low={low} onOpen={onOpen} />
        <Rolls item={f} set={set} name={name} />
        <GramsLeft item={f} set={set} name={name} />
        <button type="button" className="icon-btn stock-open" aria-expanded={open} aria-label={`More about ${name}`} title="More about it" data-testid="stock-open" onClick={onOpen}><ChevronDown aria-hidden /></button>
      </div>
      {!usableGrams(f) && <p className="stock-note">Used up. It is not offered for printing.</p>}
      {open && (
        <div className="stock-more">
          {at?.guessed && <p className="stock-note warn">{noColour(at) ? 'Its color is not known. Pick it beside Hex.' : 'Its color is a guess from the name. Pick the right one beside Hex.'}</p>}
          <Fields item={f} set={set} maker={at && !at.own ? at.spool : undefined} numbers={false} />
          <div className="stock-foot">
            {at?.own && <p className="stock-note" data-testid="stock-own">{!canChoose(at.product) ? `Bambu Studio has no general settings for ${f.material ? `“${f.material}”` : 'a filament without a material'}, so it cannot be chosen for a print.` : at.product.own!.like ? 'This color is not in the catalog. It prints with the settings of the same filament.' : `Not in the catalog. It prints with Bambu Studio's general ${at.product.type} settings.`}</p>}
            <button type="button" className="btn" data-testid="stock-remove" onClick={remove}><Trash2 aria-hidden /> Remove</button>
          </div>
        </div>
      )}
    </li>
  );
}

function FromText({ onRead, onBack }: { onRead: (r: Reading) => void; onBack: () => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null);
  const read = async (): Promise<void> => {
    setBusy(true);
    // Without the other brands their filaments would be read as something else.
    const cat = await loadVendorCatalog();
    setBusy(false);
    if (!cat) return setSaid('The list of all filaments did not load, so nothing was read. Reload the page and try again.');
    const r = readGiven(text, cat);
    if ('problem' in r) setSaid(r.problem);
    else if (!r.rows.length && !r.bad.length) setSaid('No filament was recognized. Write the brand, the name and the color.');
    else onRead(r);
  };
  return (
    <section className="stock-text" aria-label="From a list" data-testid="stock-text">
      <h2>From a list</h2>
      <label><span>Paste your order, or type one filament on each line, for example “Bambu PLA Matte Plum x2”.</span>
        <textarea autoFocus className="text-input" rows={8} value={text} onChange={(e) => { setText(e.target.value); setSaid(null); }} data-testid="mine-text" /></label>
      <p role="status" data-testid="mine-said">{said}</p>
      <div className="stock-foot"><button type="button" className="btn" onClick={onBack} data-testid="stock-back">Back</button><button type="button" className="btn btn-primary" disabled={!text.trim() || busy} onClick={() => void read()} data-testid="mine-read">{busy ? 'Reading…' : 'Read it'}</button></div>
    </section>
  );
}

function ByHand({ onAdd, onBack }: { onAdd: (f: Filament) => void; onBack: () => void }) {
  const [item, setItem] = useState<Filament>({ ...NEW_FILAMENT, more: {} }), ready = !!FILAMENTS.keyOf(item);
  return (
    <section className="stock-free" aria-label="Write it yourself" data-testid="stock-free">
      <h2>Write it yourself</h2>
      <Fields item={item} set={(f) => { setItem(f); return null; }} />
      <p className="stock-note"><PenLine aria-hidden /> {ready ? 'With a material Bambu Studio knows, such as PLA or PETG, you can also print with it.' : 'Write at least a name, a material or a color.'}</p>
      <div className="stock-foot"><button type="button" className="btn" onClick={onBack} data-testid="stock-back">Back</button><button type="button" className="btn btn-primary" disabled={!ready} onClick={() => onAdd(item)} data-testid="stock-free-add">Add it</button></div>
    </section>
  );
}
