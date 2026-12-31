/** The controls of a filament on the list (W-71): numbers with − and +, and every column to change. */
import { useId, useState, type ReactNode } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { FilamentColour } from '@charm-studio/catalog';
import { ROLLS_MAX } from '../printing/ownedLimits';
import { HelpMark } from '../ui/HelpMark';
import { FILAMENTS, gramsLeft, capacityWarning, enteredLeft, withRolls, type Filament } from './filaments';

/** Text that counts when one is done with it: on Enter, or when another field is chosen. Escape leaves it as it was. */
export function Draft({ value, set, ...rest }: { value: string; /** Why it cannot be, or nothing. */ set: (v: string) => string | null } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onBlur'>) {
  const [draft, setDraft] = useState<string | null>(null), [why, setWhy] = useState<string | null>(null), id = useId();
  const done = (): void => {
    if (draft === null) return;
    const no = draft === value ? null : set(draft);
    setWhy(no);
    if (!no) setDraft(null);
  };
  return (
    <>
      <input type="text" autoComplete="off" spellCheck={false} {...rest} className="text-input" value={draft ?? value} aria-invalid={why ? true : undefined} aria-describedby={why ? id : undefined}
        onChange={(e) => setDraft(e.target.value)} onBlur={done}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done();
          else if (e.key === 'Escape' && draft !== null) { e.stopPropagation(); setDraft(null); setWhy(null); }
        }} />
      {why && <span id={id} role="alert" className="stock-why">{why}</span>}
    </>
  );
}

const readRolls = FILAMENTS.columns.find((c) => c.id === 'rolls')!.read, readLeft = FILAMENTS.columns.find((c) => c.id === 'left')!.read;
/** `step`: one more or fewer than there are, not a number that was written. */
export function Rolls({ item, set, name }: { item: Filament; set: (f: Filament, step?: number) => void; name: string }) {
  return (
    <span className="stock-count" role="group" aria-label={`Rolls of ${name}`}>
      <button type="button" className="icon-btn" aria-label="One roll fewer" title="One roll fewer" disabled={item.rolls < 1} data-testid="rolls-less" onClick={() => set(withRolls(item, item.rolls - 1), -1)}><Minus aria-hidden /></button>
      <Draft value={String(item.rolls)} inputMode="numeric" aria-label={`Rolls of ${name}`} data-testid="stock-rolls" set={(v) => { const r = readRolls(v.trim()); if ('why' in r) return r.why; set(withRolls(item, r.value as number)); return null; }} />
      <button type="button" className="icon-btn" aria-label="One roll more" title="One roll more" disabled={item.rolls >= ROLLS_MAX} data-testid="rolls-more" onClick={() => set(withRolls(item, item.rolls + 1), 1)}><Plus aria-hidden /></button>
    </span>
  );
}
export function GramsLeft({ item, set, name }: { item: Filament; set: (f: Filament) => void; name: string }) {
  const warning = capacityWarning(item);
  if (!item.grams) return <span className="stock-fixed">Set weight</span>;
  return (
    <span className="stock-grams">
      <Draft value={String(gramsLeft(item))} inputMode="numeric" aria-label={`Grams left of ${name}`} data-testid="stock-left" set={(v) => { const r = readLeft(v.trim()); if ('why' in r) return r.why; set(enteredLeft(item, r.value as number | null)); return null; }} />
      <span aria-hidden>g</span>
      {warning && <span className="stock-why" role="alert">{warning}</span>}
    </span>
  );
}

/** What a column of the file is called here, where it is another word. */
const NAMES: { [K in keyof Filament]?: string } = { product: 'Name' };
const TYPES = ['PLA', 'PLA-CF', 'PETG', 'PETG-CF', 'TPU', 'ABS', 'ASA', 'PC', 'PVA'];
/** `maker`: the colour as the catalogue has it, which is not changed here. `numbers`: rolls and grams left are asked here too; else only the rolls, where the row has no room for them. */
export function Fields({ item, set, maker, numbers = true }: { item: Filament; set: (f: Filament, step?: number) => string | null; maker?: FilamentColour | undefined; numbers?: boolean }) {
  const list = useId(), name = [item.product, item.colour].filter(Boolean).join(' ') || 'this filament';
  const column = (id: keyof Filament, wide?: boolean, more?: { list?: string; inputMode?: 'numeric' }, help?: ReactNode): ReactNode => {
    const c = FILAMENTS.columns.find((q) => q.id === id)!;
    return (
      <label className={`stock-field${wide ? ' wide' : ''}`}>
        <span>{NAMES[id] ?? c.name}{help}</span>
        <Draft {...more} value={id === 'grams' && !item.grams ? '' : c.write(item[id])} data-testid={`stock-${id}`} set={(v) => { if (id === 'grams' && !v.trim()) return 'Enter the weight of a full roll.'; const r = c.read(v.trim()); return 'why' in r ? r.why : set({ ...item, [id]: r.value }); }} />
      </label>
    );
  };
  return (
    <div className="stock-fields">
      {column('brand')}{column('product')}{column('material', false, { list })}{column('colour')}
      <datalist id={list}>{TYPES.map((t) => <option key={t} value={t} />)}</datalist>
      {maker ? <div className="stock-field"><span>Hex <HelpMark name="Where does this color come from?">It is the maker's own value for this filament.</HelpMark></span><code className="stock-hex" data-testid="stock-maker-hex">{maker.hex.join(' ')}</code></div> : (
        <div className={`stock-field stock-pick${item.hex.length > 1 ? ' several' : ''}`}>
          <span>Hex</span>
          <span>
            <input type="color" aria-label={`Color of ${name}`} value={(item.hex[0] ?? '#9E9E9E').toLowerCase()} data-testid="stock-colour-pick" onChange={(e) => set({ ...item, hex: [e.target.value.toUpperCase(), ...item.hex.slice(1)] })} />
            <Draft value={item.hex.join(' ')} aria-label="Hex" placeholder="#1F79E5" data-testid="stock-hex" set={(v) => { const r = FILAMENTS.columns.find((c) => c.id === 'hex')!.read(v.trim()); return 'why' in r ? r.why : set({ ...item, hex: r.value as string[] }); }} />
          </span>
        </div>
      )}
      <div className={`stock-field${numbers ? '' : ' stock-narrow'}`}><span>Rolls</span><Rolls item={item} set={set} name={name} /></div>
      {numbers && <div className="stock-field"><span>Grams left</span><GramsLeft item={item} set={set} name={name} /></div>}
      {column('grams', false, { inputMode: 'numeric' })}
      {column('code')}{column('price')}{column('bought')}{column('shop')}{column('notes', true)}
    </div>
  );
}
