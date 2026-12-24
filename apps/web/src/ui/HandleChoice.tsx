/** Choosing a handle: the design from a list with pictures, and its size in steps of 1 mm. Used by the stamp's settings and the Handles page. */
import { useId } from 'react';
import { ChevronDown, Minus, Plus } from 'lucide-react';
import { fixedHandleSpec, handleSizes, handleType, handleTypes, twistLock, type HandleTypeId } from '@charm-studio/defaults';
import { MenuButton } from './ContextMenu';
import { NumberField } from './NumberField';

/** The handle from the side, standing on a piece of stamp cut through the middle. */
export function HandleThumb({ type }: { type: HandleTypeId }) {
  const hole = type !== 'flat';
  const r = fixedHandleSpec(twistLock.revision).diameter / 2, back = hole ? 4 : 2, deep = twistLock.depth, above = 15.1;
  return (
    <svg className="handle-pic" viewBox={`-15 ${-above - 2} 30 ${above + 8}`} aria-hidden>
      <path className="handle-pic-stamp" d={hole ? `M-14 0H${-r}V${deep}H${r}V0H14V${back}H-14Z` : `M-14 0H14V${back}H-14Z`} />
      {type === 'twist' && <rect className="handle-pic-part" x={-6.5} y={0} width={13} height={2.12} />}
      {type === 'pin' ? (
        <>
          <path className="handle-pic-part" d={`M-7 ${deep - 0.3}V${-above + 6}Q-7 ${-above} 0 ${-above}Q7 ${-above} 7 ${-above + 6}V${deep - 0.3}H1.7V-2H-1.7V${deep - 0.3}Z`} />
          <rect className="handle-pic-stamp" x={-1.1} y={-1.2} width={2.2} height={deep + 1.2} />
        </>
      ) : (
        <path className="handle-pic-part" fillRule="evenodd" d={`M${-r} 0V-.4Q-3.4 -2.4 -3.2 -6Q-3.4 -8.6 -6.6 -10V${-above + 2}Q-6.6 ${-above} -4.6 ${-above}H4.6Q6.6 ${-above} 6.6 ${-above + 2}V-10Q3.4 -8.6 3.2 -6Q3.4 -2.4 ${r} -.4V0ZM-2 -10.5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0Z`} />
      )}
    </svg>
  );
}
const ICONS = { twist: () => <HandleThumb type="twist" />, flat: () => <HandleThumb type="flat" />, pin: () => <HandleThumb type="pin" /> } as const;

/** `plateOnly`: only the designs the Handles page makes. */
export function HandleTypeSelect({ value, onChange, testId, disabled, plateOnly, short }: { /** Without the word "handle", where the card already says it. */ short?: boolean; value: HandleTypeId; onChange: (id: HandleTypeId) => void; testId: string; disabled?: boolean; plateOnly?: boolean }) {
  const t = handleType(value);
  return (
    <MenuButton className="handle-select" menu="Handle design" title="Choose the handle design" testId={testId} disabled={disabled}
      label={<><HandleThumb type={value} /><span className="handle-words" aria-description={t.text}><span className="sr-only">Handle design: </span><b>{short ? t.name.replace(/ handle$/, '') : t.name}</b><small>{t.text}</small></span><ChevronDown size={18} aria-hidden /></>}
      entries={() => handleTypes.filter((h) => h.plate || !plateOnly).map((h) => ({ label: h.name, hint: h.text, icon: ICONS[h.id], checked: h.id === value, testId: `handle-type-${h.id}`, run: () => { if (h.id !== value) onChange(h.id); } }))} />
  );
}

/** A number with a button to either side. */
export function Stepper({ label, value, min, max, unit, onChange, testId, disabled }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void; testId: string; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="stepper" role="group" aria-labelledby={id}>
      <span className="stepper-label" id={id}>{label}</span>
      <div>
        <button type="button" className="btn" aria-label={`${label}: one less`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)} data-testid={`${testId}-less`}><Minus size={16} aria-hidden /></button>
        <NumberField label={label} value={value} unit={unit} alwaysMm integer min={min} max={max} step={1} disabled={disabled} testId={testId} onCommit={onChange} />
        <button type="button" className="btn" aria-label={`${label}: one more`} disabled={disabled || value >= max} onClick={() => onChange(value + 1)} data-testid={`${testId}-more`}><Plus size={16} aria-hidden /></button>
      </div>
    </div>
  );
}

export const HandleSize = (p: { value: number; onChange: (mm: number) => void; testId: string; disabled?: boolean }) => <Stepper label="Handle size" unit="mm" min={handleSizes.min} max={handleSizes.max} {...p} />;

/** Said wherever another size is chosen: only one size has been printed. */
export const sizeNote = (mm: number): string | null =>
  mm === handleSizes.standard ? null : `Only the ${handleSizes.standard} mm size has been printed and tried. Print one ${mm} mm handle with its stamp first.`;

/** The hole in the stamp and the handle it is for. The design decides both, so they always go together. */
export function HandleChoices({ value, onChange, prefix, disabled, holeNote }: {
  value: { hole: boolean; lock: boolean; sizeMm: number };
  onChange: (v: { hole?: boolean; lock?: boolean; sizeMm?: number }) => void;
  prefix: string;
  disabled?: boolean;
  holeNote: string;
}) {
  const type: HandleTypeId = !value.hole ? 'flat' : value.lock ? 'twist' : 'pin';
  const note = type === 'pin' ? null : sizeNote(value.sizeMm);
  return (
    <div className="handle-choices">
      <label className="check" title={holeNote}>
        <input type="checkbox" aria-description={holeNote} checked={value.hole} disabled={disabled} onChange={(e) => onChange({ hole: e.target.checked })} data-testid={`${prefix}-with-hole`} />
        <span>{prefix === 'set' ? 'Hole for the handle' : <>Hole for the handle<small>{holeNote}</small></>}</span>
      </label>
      <HandleTypeSelect value={type} disabled={disabled} testId={`${prefix}-handle-type`} onChange={(id) => onChange(id === 'flat' ? { hole: false } : { hole: true, lock: id === 'twist' })} />
      {type !== 'pin' && <HandleSize value={value.sizeMm} disabled={disabled} testId={`${prefix}-handle-size`} onChange={(sizeMm) => onChange({ sizeMm })} />}
      {note && <p className="hint" data-testid={`${prefix}-size-note`}>{note}</p>}
    </div>
  );
}
