/** Locking parts, on the page: the lock beside a part, and the way out when a lock is in the way of something. */
import { Lock, LockOpen } from 'lucide-react';
import { lockAsked, lockPart, unlockParts, useModel } from './model';

/** Keeps a finished part as it is, or lets go of it. */
export function LockButton({ of, name }: { of: string; name: string }) {
  const on = useModel((s) => of in s.locks), off = useModel((s) => !!s.busy || !!s.quick || !!s.staged);
  return (
    <button type="button" className={`icon-btn part-lock${on ? ' on' : ''}`} aria-pressed={on} title={on ? 'Locked. Click to unlock' : 'Lock: keep this part as it is'} aria-label={`Lock ${name}`} disabled={off} data-testid="part-lock" onClick={() => void lockPart(of, !on)}>
      {on ? <Lock size={16} /> : <LockOpen size={16} />}
    </button>
  );
}
/** Beside a line that says that a locked part was in the way. `text`: that line. */
export function UnlockOffer({ text }: { text: string | null }) {
  const s = useModel(), keys = lockAsked(s, text);
  if (!keys?.some((k) => k in s.locks)) return null;
  return <button type="button" className="btn" disabled={!!s.busy} data-testid="unlock-offer" onClick={() => unlockParts(keys)}><LockOpen aria-hidden /> Unlock</button>;
}
