import { colourDescription, colourLine, FinishFilter, Swatch, withFinish } from './FilamentFinish';
/**
 * A real filament as a part's colour (W-23a): every brand, to look at one before buying it, or the
 * filaments someone has. A choice sets the colour and finish in 3D and the filament in the project.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { filamentById, isVendorId, slotFor, type FilamentColour, type FilamentProduct } from '@charm-studio/catalog';
import { commands, type MeshNode, type NodeId } from '@charm-studio/document';
import { ownedProducts, useOwned } from '../printing/ownedFilaments';
import { plainCatalogue, spoolOfSlot } from '../inventory/known';
import { nameWith } from '../inventory/filaments';
import { setRolls } from '../inventory/stock';
import { coloursFor, searchFilaments } from '../printing/filamentSearch';
import { loadCatalog, loadVendorCatalog, slotOf, usePrinting } from '../printing/printing';
import { docStore, toast, useApp } from '../state/app';
import { ColourRow } from './ColourRow';
import { AddFilaments, MineSwitch, Rolls, useMine, useOwnedData } from './MyFilaments';
import './filamentPicker.css';

const PRODUCTS = 12;
const COLOURS = 8;
const attempt = (fn: () => void) => {
  try {
    fn();
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'warning');
  }
};

/** The parts' filament, when they all have the same one. */
function useSlot(ids: readonly NodeId[]) {
  const project = useApp((s) => s.project);
  const slots = ids.map((id) => slotOf(project, id));
  return slots.length && slots.every((s) => s?.id === slots[0]?.id) ? slots[0]! : null;
}

function Chosen({ product, colour }: { product: FilamentProduct; colour: FilamentColour }) {
  const had = useOwned((s) => s.list.find((o) => o.productId === product.id && o.colour === colour.name)?.rolls ?? 0);
  /** What was just chosen shows at once, while the list waits for its turn. */
  const [want, setWant] = useState<number | null>(null), rolls = want ?? had;
  const set = async (n: number) => { setWant(n); const r = await setRolls({ productId: product.id, colour: colour.name }, n).finally(() => setWant(null)); if (!r.kept) toast(r.why ?? 'This browser does not keep data, so your list is gone when you close the page.', 'warning'); };
  // The list that is shown now stays, also when the first filament is marked.
  const mark = (on: boolean) => { useOwned.setState((s) => ({ mine: s.mine ?? s.list.length > 0 })); void set(on ? 1 : 0); };
  const note = product.vendorData?.notes[0];
  return (
    <div className="filament-chosen" data-testid="filament-chosen">
      <Swatch p={product} c={colour} />
      <div>
        <strong>{nameWith(product.vendor, product.name)}</strong>
        <span>{colour.name} · {colourDescription(product, colour)}</span>
        <span><code>{colour.hex.join(' ')}</code></span>
        <div className="filament-have">
          <label className="check"><input type="checkbox" checked={rolls > 0} onChange={(e) => mark(e.target.checked)} data-testid="filament-have" /> I have this one</label>
          {rolls > 0 && <label className="filament-rolls">Rolls <Rolls key={`${product.id} ${colour.name}`} rolls={rolls} set={(n) => void set(n)} /></label>}
        </div>
        {note && <p className="hint">{note.text}</p>}
      </div>
    </div>
  );
}

export function MeshColours({ node, disabled }: { node: MeshNode; disabled: boolean }) {
  const slots = useApp(s => s.project.printing.filaments);
  const [index, choose] = useState<number>();
  return <>
    <p className="hint">The circle shows the file colour, the square shows the filament. Choose a row to change it. We check My filaments first, then all brands.</p>
    {node.paint?.colours.map((c,i) => {
      const slot = slots.find(f => f.id === c.filamentId);
      return <button key={i} type="button" disabled={disabled} className="btn" data-testid="mesh-colour"
        style={{width:'100%', minHeight:36, height:'auto', whiteSpace:'normal', justifyContent:'start', textAlign:'left'}}
        aria-expanded={index === i} onClick={() => choose(index === i ? undefined : i)}>
        <span title={'File colour ' + c.hex} style={{background:c.hex, width:20, height:20, borderRadius:'50%', flexShrink:0, border:'1px solid #888'}} />
        <span style={{background:slot?.hex, width:20, height:20, borderRadius:4, flexShrink:0, border:'1px solid #888'}} />
        {slot ? slot.name + ' ' + slot.colourName : 'Choose a filament'}
      </button>;
    })}
    {index !== undefined && <FilamentChoice ids={[node.id]} disabled={disabled} ink={index} />}
  </>;
}

/** `other`: for something that is not in the design, such as a colour of a split model: what it has now, and what to do with a choice. */
export function FilamentChoice({ ids, disabled, ink, other }: { ids: readonly NodeId[]; disabled?: boolean; ink?: number; other?: { now: { productId: string | null; colourName: string } | null; pick: (f: FilamentProduct, c: FilamentColour) => void } }) {
  const cat = usePrinting((s) => s.catalog);
  const failed = usePrinting((s) => s.catalogError);
  const vendors = usePrinting((s) => s.vendors);
  const owned = useOwned((s) => s.list);
  const mine = useMine();
  const partSlot = useSlot(ids);
  const inkSlot = useApp(s => {
    const n = s.project.nodes[ids[0]!];
    if (n?.kind !== 'mesh' || ink === undefined) return;
    return s.project.printing.filaments.find(f => f.id === n.paint?.colours[ink]?.filamentId);
  });
  const chosen = other ? undefined : ink === undefined ? partSlot : inkSlot, at = other ? null : spoolOfSlot(cat, chosen);
  const slot = other ? other.now : at && { productId: at.productId, colourName: at.colour };
  const [finish, setFinish] = useState('');
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(PRODUCTS);
  const [open, setOpen] = useState<readonly string[]>([]);
  useOwnedData();
  useEffect(() => { if (mine) { setText(''); setLimit(PRODUCTS); setOpen([]); } }, [mine, owned]);
  useEffect(() => void (mine ? loadCatalog() : loadVendorCatalog()), [mine]);

  const source = useMemo(() => !cat ? [] : mine ? ownedProducts(cat.filaments, owned) : plainCatalogue(cat).filter((f) => !f.support && f.colours.length), [cat, mine, owned]);
  const list = useMemo(() => searchFilaments(withFinish(source, finish), { text, brand: '', material: '' }), [source, finish, text]);
  const have = useMemo(() => new Map(owned.map((o) => [`${o.productId} ${o.colour}`, o.rolls])), [owned]);
  const product = slot?.productId && cat ? filamentById(cat, slot.productId) : undefined;
  const colour = product?.colours.find((c) => c.name === slot!.colourName);
  const others = owned.some((o) => isVendorId(o.productId));
  const loading = (!cat && !failed) || (vendors === 'loading' && (!mine || others));
  const first = () => { setLimit(PRODUCTS); setOpen([]); };

  const pick = (f: FilamentProduct, c: FilamentColour) => attempt(() => {
    if (other) return other.pick(f, c);
    const p = docStore.project;
    const alone = !p.printing.filaments.length && p.rootIds.some((id) => !ids.includes(id));
    commands.printWith(docStore, ids, slotFor(f, c), ink);
    if (alone) toast('The other parts show this filament too, until you choose one for them.', 'info');
  });

  return (
    <div className="filament-choice" data-testid="filament-choice">
      {product && colour && <Chosen product={product} colour={colour} />}
      <MineSwitch onChange={() => { first(); setFinish(''); }} />
      {(!mine || owned.length > 0) && (
        <label className="filament-search">
          <Search aria-hidden="true" />
          <input type="search" className="text-input" placeholder="Brand, name or colour" aria-label="Search filaments by brand, name or colour" value={text} onChange={(e) => { setText(e.target.value); first(); }} onKeyDown={(e) => e.stopPropagation()} data-testid="choice-search" />
        </label>
      )}
      {source.length > 0 && <FinishFilter products={source} value={finish} change={(v) => { setFinish(v); first(); }} />}
      {(!mine || owned.length > 0) && <div className="filament-groups" data-testid="filament-groups">
        {list.slice(0, limit).map((f) => {
          const { colours } = coloursFor(f, text);
          const shown = mine || open.includes(f.id) ? colours : colours.slice(0, COLOURS);
          return (
            <section key={f.id} aria-label={f.name}>
              <h4>{nameWith(f.vendor, f.name)}</h4>
              <div className="filament-chips">
                {shown.map((c) => {
                  const on = f.id === slot?.productId && c.name === slot.colourName;
                  const rolls = have.get(`${f.id} ${c.name}`) ?? 0;
                  return (
                    <button key={`${c.code} ${c.name}`} type="button" className={`filament-colour${on ? ' on' : ''}`} aria-pressed={on} disabled={disabled} title={`${f.name} ${c.name} · ${colourDescription(f, c)}${c.code ? ` (${c.code})` : ''}${rolls ? `, you have ${rolls === 1 ? '1 roll' : `${rolls} rolls`}` : ''}`} aria-description={colourDescription(f, c)} aria-label={`${f.name} ${c.name}${rolls && !mine ? ', you have this one' : rolls > 1 ? ` ×${rolls}` : ''}`} onClick={() => pick(f, c)}>
                      <Swatch p={f} c={c} />
                      <span className="filament-colour-name" data-finish={colourLine(f, c)}>{c.name}</span>
                      {rolls > 0 && !mine && <Check className="filament-owned" aria-hidden />}
                      {rolls > 1 && mine && <small>×{rolls}</small>}
                    </button>
                  );
                })}
              </div>
              {shown.length < colours.length && <button type="button" className="link-btn" onClick={(e) => { const all = e.currentTarget.closest('section')!; setOpen((o) => [...o, f.id]); setTimeout(() => all.querySelectorAll<HTMLElement>('.filament-colour')[shown.length]?.focus()); }} aria-label={`All ${colours.length} colours of ${f.name}`}>All {colours.length} colours</button>}
            </section>
          );
        })}
        {list.length > limit && <button type="button" className="btn" onClick={() => setLimit(limit + PRODUCTS)}>Show more</button>}
        {loading ? <p className="hint">Loading the filaments…</p> : failed ? <p className="hint">The filaments did not load. Reload the page to try again.</p> : !list.length && <p className="hint">No filament matches. Try fewer words.</p>}
        {(!mine || others) && vendors === 'failed' && <p className="hint">The other brands did not load. Reload the page to try again.</p>}
      </div>}
      {mine && <AddFilaments />}
      <p className="hint">Colours are the maker's values. A real print can look a little different.</p>
    </div>
  );
}

/** For Cookie Cutter: any colour, or a filament. */
export function ColourOrFilament({ ids, disabled }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const used = useApp((s) => s.project.printing.filaments.length > 0);
  const any = useRef<HTMLButtonElement>(null);
  const haveList = useOwned((s) => s.list.length > 0);
  const [filament, setFilament] = useState(used || haveList);
  useEffect(() => setFilament(used), [used]);
  useEffect(() => { if (haveList) setFilament(true); }, [haveList]);
  return (
    <>
      <div className="segmented" role="group" aria-label="What sets the colour">
        <button ref={any} type="button" className={filament ? '' : 'on'} aria-pressed={!filament} onClick={() => setFilament(false)} data-testid="colour-any">Any colour</button>
        <button type="button" className={filament ? 'on' : ''} aria-pressed={filament} onClick={() => setFilament(true)} data-testid="colour-filament">Filament</button>
      </div>
      {filament ? <FilamentChoice ids={ids} disabled={disabled} /> : used ? (
        <div className="filament-off">
          <p className="hint">The parts show their filaments now. To use any colour, take the filaments off all parts.</p>
          <button type="button" className="btn" disabled={disabled} onClick={() => attempt(() => { commands.clearFilaments(docStore); any.current?.focus(); })} data-testid="filament-clear">Take all filaments off</button>
        </div>
      ) : <ColourRow ids={ids} disabled={disabled} />}
    </>
  );
}
