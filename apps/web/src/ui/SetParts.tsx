/**
 * Which parts a cookie set gets: the cutter, the hole for a handle in the back of the stamp, the design
 * and size of the handle it is for, and the handle itself. A set starts without a handle, because a
 * plate of handles prints quicker (owner, 2026-12-16); with no hole the stamp can be thinner and the
 * flat handle is glued on. Used by the start pages and the set card, in the same plain words.
 */
import { HANDLE_OWN, HANDLES_WHERE, holeNote } from './handleWords';
import { HandleChoices } from './HandleChoice';

export interface SetPartsValue { cutter: boolean; hole: boolean; handle: boolean; lock: boolean; /** Diameter of the handle and its hole. */ sizeMm: number }

export function SetParts({ value, onChange, prefix, cutterLabel = 'Cookie cutter', showCutter = true, glued = value.lock, plate = value.lock, shared = false }: {
  value: SetPartsValue;
  onChange: (v: SetPartsValue) => void;
  prefix: string;
  cutterLabel?: string;
  showCutter?: boolean;
  /** An existing stamp: its hole is for a glued handle, a handle from a plate fits it, it uses another set's handle. */
  glued?: boolean;
  plate?: boolean;
  shared?: boolean;
}) {
  const set = (patch: Partial<SetPartsValue>) => onChange({ ...value, ...patch });
  const handleHelp = value.handle ? 'One handle, in this design.' : shared ? 'Off. This stamp uses the handle of another cookie in this design.' : `Off. ${!value.hole || plate ? HANDLES_WHERE : HANDLE_OWN}`;
  return (
    <div className="set-parts">
      {showCutter && (
        <label className="check"><input type="checkbox" checked={value.cutter} onChange={(e) => set({ cutter: e.target.checked })} data-testid={`${prefix}-with-cutter`} /> {cutterLabel}</label>
      )}
      <HandleChoices value={value} onChange={set} prefix={prefix} holeNote={holeNote(value.hole, glued)} />
      <label className="check" title={handleHelp}>
        <input aria-description={handleHelp} type="checkbox" checked={value.handle} onChange={(e) => set({ handle: e.target.checked })} data-testid={`${prefix}-with-handle`} />
        <span>{prefix === 'set' ? 'Include handle' : <>Make a handle with this stamp<small>{handleHelp}</small></>}</span>
      </label>
    </div>
  );
}
