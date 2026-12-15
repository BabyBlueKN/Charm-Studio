/**
 * Which parts a new cookie set gets (owner 2026-12-15): the cutter, the handle, and under the handle
 * its lock. No handle means the stamp gets no recess. Without the lock the handle is the R23.3-P1
 * push-fit handle with a locating pin; the V7 WedgeLock twist lock is the current standard.
 */
import { charm, twistLock } from '@charm-studio/defaults';

export interface SetPartsValue { cutter: boolean; handle: boolean; lock: boolean }

export function SetParts({ value, onChange, prefix, cutterLabel = 'Cutter', showCutter = true }: {
  value: SetPartsValue;
  onChange: (v: SetPartsValue) => void;
  prefix: string;
  cutterLabel?: string;
  showCutter?: boolean;
}) {
  const set = (patch: Partial<SetPartsValue>) => onChange({ ...value, ...patch });
  return (
    <div className="set-parts">
      {showCutter && (
        <label className="check"><input type="checkbox" checked={value.cutter} onChange={(e) => set({ cutter: e.target.checked })} data-testid={`${prefix}-with-cutter`} /> {cutterLabel}</label>
      )}
      <label className="check"><input type="checkbox" checked={value.handle} onChange={(e) => set({ handle: e.target.checked })} data-testid={`${prefix}-with-handle`} /> Handle</label>
      {value.handle ? (
        <label className="check sub" title={value.lock ? `${twistLock.revision} ${twistLock.name}: push in and turn a quarter turn to lock` : `${charm.revision} handle: pushed onto a locating pin, no lock`}>
          <input type="checkbox" checked={value.lock} onChange={(e) => set({ lock: e.target.checked })} data-testid={`${prefix}-with-lock`} />
          <span>{value.lock ? <>Twist lock · {twistLock.revision} {twistLock.name} <small>(geometry only, print on hold)</small></> : <>Twist lock off: push-fit handle on a pin ({charm.revision})</>}</span>
        </label>
      ) : (
        <p className="hint sub" data-testid={`${prefix}-no-handle`}>No handle: the stamp has no recess.</p>
      )}
    </div>
  );
}
