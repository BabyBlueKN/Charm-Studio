/** The lock between a stamp and its cutter: on or off, and the cutter's two holes for it (owner, 2026-12-16). */
export function LockChoices({ value, onChange, prefix, disabled }: {
  value: { cutter: boolean; duoLock: boolean; keepLockHoles: boolean };
  onChange: (v: { duoLock?: boolean; keepLockHoles?: boolean }) => void;
  prefix: string;
  disabled?: boolean;
}) {
  const lockHelp = value.duoLock ? 'Two small locks hold them together. Make their parts on the Handles page, under Locks. Not yet tested in print.' : 'Off: the stamp sits loose in the cutter.';
  const holesHelp = 'For this same cookie, if you give its stamp the lock later. Another picture needs its lock holes in other places.';
  return (
    <div className="handle-choices lock-choices" data-testid={`${prefix}-lock`}>
      <label className="check" title={lockHelp}>
        <input aria-description={lockHelp} type="checkbox" checked={value.duoLock} disabled={disabled} onChange={(e) => onChange({ duoLock: e.target.checked })} data-testid={`${prefix}-with-duolock`} />
        <span>{prefix === 'set' ? 'Lock to cutter' : <>Lock the stamp to the cutter<small>{lockHelp}</small></>}</span>
      </label>
      {!value.duoLock && value.cutter && (
        <label className="check" title={holesHelp}>
          <input aria-description={holesHelp} type="checkbox" checked={value.keepLockHoles} disabled={disabled} onChange={(e) => onChange({ keepLockHoles: e.target.checked })} data-testid={`${prefix}-keep-lock-holes`} />
          <span>{prefix === 'set' ? 'Keep lock holes' : <>Keep the lock holes in the cutter<small>{holesHelp}</small></>}</span>
        </label>
      )}
    </div>
  );
}
