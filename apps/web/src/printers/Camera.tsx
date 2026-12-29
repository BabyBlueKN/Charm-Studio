/** The camera of a printer at home (W-85, tools/camera.ts): a new picture every few seconds, only while it is looked at. No picture is kept or saved. */
import { useEffect, useState } from 'react';
import { PRINTERS_AT, refused } from './printers';

/** Between two pictures, and after so many without one it is said (ms). */
const EVERY = 2000, MISSED = 6;
export function Camera({ id, name }: { id: string; name: string }) {
  const [at, setAt] = useState<string | null>(null), [missed, setMissed] = useState(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, now: string | null = null, without = 0;
    const stop = new AbortController();
    const show = (next: string | null): void => { const old = now; now = next; setAt(next); if (old) URL.revokeObjectURL(old); };
    const next = async (): Promise<void> => {
      if (!document.hidden) {
        try {
          const r = await fetch(`${PRINTERS_AT}/${id}/picture`, { redirect: 'error', cache: 'no-store', headers: { 'X-Charm-Printers': '1' }, signal: stop.signal });
          if (stop.signal.aborted) return;
          // Not for this person any more: nothing stays, neither the picture nor what the printers say.
          if (r.status === 401 || r.status === 403) { show(null); return refused(); }
          if (!r.ok) throw new Error();
          const blob = await r.blob();
          if (stop.signal.aborted) return;
          show(URL.createObjectURL(blob));
          setMissed(without = 0);
        } catch {
          if (stop.signal.aborted) return;
          // An old picture would look like now.
          setMissed(++without);
          if (without >= MISSED) show(null);
        }
      }
      timer = setTimeout(() => void next(), EVERY);
    };
    void next();
    return () => { stop.abort(); clearTimeout(timer); if (now) URL.revokeObjectURL(now); };
  }, [id]);
  return (
    <div className="printer-camera" data-testid="printer-camera">
      {at ? <img src={at} alt={`${name}: what its camera sees now`} data-testid="printer-picture" /> : <p role="status">{missed >= MISSED ? 'No picture from the camera.' : 'Getting the camera picture…'}</p>}
    </div>
  );
}
