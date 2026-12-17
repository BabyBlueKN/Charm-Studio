/**
 * A real filament as a part's colour (W-23a): every brand, to look at one before buying it, or the
 * filaments someone has. A choice sets the colour and finish in 3D and the filament in the project.
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { filamentById, isVendorId, slotFor, type FilamentColour, type FilamentProduct } from '@charm-studio/catalog';
import { commands, type NodeId } from '@charm-studio/document';
import { changeOwned, ownedProducts, ROLLS_MAX, useOwned, withRolls } from '../printing/ownedFilaments';
import { coloursFor, searchFilaments } from '../printing/filamentSearch';
import { loadCatalog, loadVendorCatalog, slotOf, usePrinting } from '../printing/printing';
import { docStore, toast, useApp } from '../state/app';
import { ColourRow } from './ColourRow';
import { MineSwitch, MyFilamentTools, paint, useMine, useOwnedData } from './MyFilaments';
import './filamentPicker.css';

const PRODUCTS = 12;
const COLOURS = 8;
const shortName = (name: string) => name.replace(/^Bambu /, '');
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
  const rolls = useOwned((s) => s.list.find((o) => o.productId === product.id && o.colour === colour.name)?.rolls ?? 0);
  const set = (n: number) => { if (!changeOwned((l) => withRolls(l, product.id, colour.name, n))) toast('This browser does not keep data, so your list is gone when you close the page.', 'warning'); };
  // The list that is shown now stays, also when the first filament is marked.
  const mark = (on: boolean) => { useOwned.setState((s) => ({ mine: s.mine ?? s.list.length > 0 })); set(on ? 1 : 0); };
  const note = product.vendorData?.notes[0];
  return (
    <div className="filament-chosen" data-testid="filament-chosen">
      <span className="swatch" style={{ background: paint(colour) }} aria-hidden />
      <div>
        <strong>{product.name}</strong>
        <span>{colour.name}{product.finish ? ` · ${product.finish}` : ''}</span>
        <div className="filament-have">
          <label className="check"><input type="checkbox" checked={rolls > 0} onChange={(e) => mark(e.target.checked)} data-testid="filament-have" /> I have this one</label>
          {rolls > 0 && <label className="filament-rolls">Rolls <input type="number" className="text-input" min={1} max={ROLLS_MAX} value={rolls} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 1) set(n); }} data-testid="filament-rolls" /></label>}
        </div>
        {note && <p className="hint">{note.text}</p>}
      </div>
    </div>
  );
}

export function FilamentChoice({ ids, disabled }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const cat = usePrinting((s) => s.catalog);
  const vendors = usePrinting((s) => s.vendors);
  const owned = useOwned((s) => s.list);
  const mine = useMine();
  const slot = useSlot(ids);
  const [text, setText] = useState('');
  const [limit, setLimit] = useState(PRODUCTS);
  const [open, setOpen] = useState<readonly string[]>([]);
  useOwnedData();
  useEffect(() => void (mine ? loadCatalog() : loadVendorCatalog()), [mine]);

  const list = useMemo(() => (cat ? searchFilaments(mine ? ownedProducts(cat.filaments, owned) : cat.filaments.filter((f) => !f.support && f.colours.length), { text, brand: '', material: '' }) : []), [cat, mine, owned, text]);
  const have = useMemo(() => new Map(owned.map((o) => [`${o.productId} ${o.colour}`, o.rolls])), [owned]);
  const product = slot?.productId && cat ? filamentById(cat, slot.productId) : undefined;
  const colour = product?.colours.find((c) => c.name === slot!.colourName);
  const loading = !cat || (vendors === 'loading' && (!mine || owned.some((o) => isVendorId(o.productId))));
  const first = () => { setLimit(PRODUCTS); setOpen([]); };

  const pick = (f: FilamentProduct, c: FilamentColour) => attempt(() => {
    const p = docStore.project;
    const others = !p.printing.filaments.length && p.rootIds.some((id) => !ids.includes(id));
    commands.printWith(docStore, ids, slotFor(f, c));
    if (others) toast('The other parts show this filament too, until you choose one for them.', 'info');
  });

  return (
    <div className="filament-choice" data-testid="filament-choice">
      {product && colour && <Chosen product={product} colour={colour} />}
      <MineSwitch onChange={first} />
      {(!mine || owned.length > 0) && (
        <label className="filament-search">
          <Search aria-hidden="true" />
          <input type="search" className="text-input" placeholder="Brand, name or colour" aria-label="Search filaments by brand, name or colour" value={text} onChange={(e) => { setText(e.target.value); first(); }} onKeyDown={(e) => e.stopPropagation()} data-testid="choice-search" />
        </label>
      )}
      {(!mine || owned.length > 0) && <div className="filament-groups" data-testid="filament-groups">
        {list.slice(0, limit).map((f) => {
          const { colours } = coloursFor(f, text);
          const shown = mine || open.includes(f.id) ? colours : colours.slice(0, COLOURS);
          return (
            <section key={f.id} aria-label={f.name}>
              <h4>{shortName(f.name)}</h4>
              <div className="filament-chips">
                {shown.map((c) => {
                  const on = f.id === slot?.productId && c.name === slot.colourName;
                  const rolls = have.get(`${f.id} ${c.name}`) ?? 0;
                  return (
                    <button key={`${c.code} ${c.name}`} type="button" className={`filament-colour${on ? ' on' : ''}`} aria-pressed={on} disabled={disabled} title={`${f.name} ${c.name}${c.code ? ` (${c.code})` : ''}${rolls ? `, you have ${rolls === 1 ? '1 roll' : `${rolls} rolls`}` : ''}`} aria-label={`${f.name} ${c.name}${rolls && !mine ? ', you have this one' : ''}`} onClick={() => pick(f, c)}>
                      <span className={`swatch${c.translucent ? ' see-through' : ''}`} style={{ background: paint(c) }} />
                      <span className="filament-colour-name">{c.name}</span>
                      {rolls > 0 && !mine && <Check className="filament-owned" aria-hidden />}
                      {rolls > 1 && mine && <small>×{rolls}</small>}
                    </button>
                  );
                })}
              </div>
              {shown.length < colours.length && <button type="button" className="link-btn" onClick={() => setOpen((o) => [...o, f.id])} aria-label={`All ${colours.length} colours of ${f.name}`}>All {colours.length} colours</button>}
            </section>
          );
        })}
        {list.length > limit && <button type="button" className="btn" onClick={() => setLimit(limit + PRODUCTS)}>Show more</button>}
        {loading ? <p className="hint">Loading the filaments…</p> : !list.length && <p className="hint">No filament matches. Try fewer words.</p>}
        {!mine && vendors === 'failed' && <p className="hint">The other brands did not load. Reload the page to try again.</p>}
      </div>}
      {mine && <MyFilamentTools />}
      <p className="hint">Colours are the maker's values. A real print can look a little different.</p>
    </div>
  );
}

/** For Cookie Cutter: any colour, or a filament. */
export function ColourOrFilament({ ids, disabled }: { ids: readonly NodeId[]; disabled?: boolean }) {
  const used = useApp((s) => s.project.printing.filaments.length > 0);
  const [filament, setFilament] = useState(used);
  useEffect(() => setFilament(used), [used]);
  return (
    <>
      <div className="segmented" role="group" aria-label="What sets the colour">
        <button type="button" className={filament ? '' : 'on'} aria-pressed={!filament} onClick={() => setFilament(false)} data-testid="colour-any">Any colour</button>
        <button type="button" className={filament ? 'on' : ''} aria-pressed={filament} onClick={() => setFilament(true)} data-testid="colour-filament">Filament</button>
      </div>
      {filament ? <FilamentChoice ids={ids} disabled={disabled} /> : used ? (
        <div className="filament-off">
          <p className="hint">The parts show their filaments now.</p>
          <button type="button" className="btn" onClick={() => commands.clearFilaments(docStore)} data-testid="filament-clear">Use any colour instead</button>
        </div>
      ) : <ColourRow ids={ids} disabled={disabled} />}
    </>
  );
}
