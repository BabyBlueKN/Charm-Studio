import { useEffect, useState } from 'react';
import { splitterDefaults } from '@charm-studio/defaults';
import { useHandCut } from './handCut';

const { secondMs, minuteSeconds, escapeAfterMs } = splitterDefaults.handCutTime;

export function HandWorking() {
  const active = useHandCut((s) => s.active), [, tick] = useState(0);
  const stop = active?.stop, since = active?.since ?? 0;
  useEffect(() => {
    if (!stop) return;
    const timer = setInterval(() => tick((n) => n + 1), secondMs);
    const escape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      // A key pressed twice, or meant for the tool that has just closed, does not throw a cut away that has only begun.
      if (performance.now() - since >= escapeAfterMs) stop();
    };
    window.addEventListener('keydown', escape, true);
    return () => { clearInterval(timer); window.removeEventListener('keydown', escape, true); };
  }, [stop, since]);
  if (!active) return null;
  const seconds = Math.floor((performance.now() - active.since) / secondMs);
  return <span className="model-busy" data-testid="hand-cut-working">
    <span className="spinner" aria-hidden="true" />
    {active.note}, {seconds < minuteSeconds ? seconds + ' s' : Math.floor(seconds / minuteSeconds) + ' min'} so far
    <button type="button" className="btn" data-testid="hand-cut-stop" onClick={active.stop}>Stop</button>
  </span>;
}
