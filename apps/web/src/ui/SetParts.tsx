/**
 * Which parts a cookie set gets: the cutter, the hole for a handle in the back of the stamp (with the
 * kind of handle it is for) and the handle itself. A set starts without a handle, because a plate of
 * handles prints quicker (owner, 2026-12-16); with no hole the stamp can be thinner and the flat
 * handle is glued on. Used by the start pages and the set card, in the same plain words; the
 * revisions are in the tooltips.
 */
import { charm, flatHandle, twistLock } from '@charm-studio/defaults';
import { HANDLE_OWN, HANDLES_WHERE } from './handleWords';

export interface SetPartsValue { cutter: boolean; hole: boolean; handle: boolean; lock: boolean }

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
  return (
    <div className="set-parts">
      {showCutter && (
        <label className="check"><input type="checkbox" checked={value.cutter} onChange={(e) => set({ cutter: e.target.checked })} data-testid={`${prefix}-with-cutter`} /> {cutterLabel}</label>
      )}
      <label className="check">
        <input type="checkbox" checked={value.hole} onChange={(e) => set({ hole: e.target.checked })} data-testid={`${prefix}-with-hole`} />
        <span>Hole for the handle<small>{value.hole ? `In the back of the stamp.${glued ? ' The handle is glued in.' : ''}` : 'Off: the back of the stamp is flat and can be thinner. The flat handle is glued on.'}</small></span>
      </label>
      {value.hole && (
        <label className="check sub" title={value.lock ? `${twistLock.revision} ${twistLock.name}: push in, turn until it stops, glued` : `${charm.revision} handle: pushed onto a locating pin, no lock`}>
          <input type="checkbox" checked={value.lock} onChange={(e) => set({ lock: e.target.checked })} data-testid={`${prefix}-with-lock`} />
          <span>Twist lock<small>{value.lock ? 'Push the handle in and turn it until it stops.' : 'Off: the handle pushes on and does not lock.'}</small></span>
        </label>
      )}
      <label className="check" title={value.hole ? undefined : `${flatHandle.revision}: flat base, glued on`}>
        <input type="checkbox" checked={value.handle} onChange={(e) => set({ handle: e.target.checked })} data-testid={`${prefix}-with-handle`} />
        <span>{value.hole ? 'Handle' : 'Flat handle'}<small>{value.handle ? 'One handle with this stamp.' : shared ? 'Off. This stamp uses the handle of another cookie in this design.' : `Off. ${!value.hole || plate ? HANDLES_WHERE : HANDLE_OWN}`}</small></span>
      </label>
    </div>
  );
}
