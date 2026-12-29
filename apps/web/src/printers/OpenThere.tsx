/** "Open on the computer", beside Save on the Print page (W-85): the same file, looked at in the same way, opens in Bambu Studio on the computer. Only there where that is switched on. */
import { useEffect, useRef, useState } from 'react';
import { MonitorUp } from 'lucide-react';
import { sameOf } from '../print/layers';
import { madeTo } from '../printing/madeFiles';
import { NotOpened, openedWords, openInStudio, studioThere } from './studio';

export interface Opening {
  there: boolean;
  /** A file is on its way to the computer. */
  busy: boolean;
  /** The next save goes to the computer (true) or into the downloads. */
  want: (there: boolean) => void;
  /** Right before the file is made. */
  arm: () => void;
  /** What became of it, while nothing has changed since. */
  said: string | null;
}
/** `making`: a file is being made or saved. `of`: what the file is of; another one, and nothing is said any more. */
export function useOpenThere(making: boolean, of: readonly unknown[]): Opening {
  const [there, setThere] = useState(false), [end, setEnd] = useState<{ says: string | null; of: readonly unknown[] } | null>(null), wanted = useRef(false), now = useRef(of), was = useRef(making);
  now.current = of;
  useEffect(() => { let on = true; void studioThere().then((t) => { if (on) setThere(t); }); return () => { on = false; madeTo.take = null; }; }, []);
  // A file that could not be made leaves nothing behind for the next one.
  useEffect(() => { if (was.current && !making) madeTo.take = null; was.current = making; }, [making]);
  return {
    there,
    busy: end?.says === null,
    want: (t) => { wanted.current = t; setEnd(null); },
    arm: () => {
      const mine = now.current;
      madeTo.take = wanted.current ? async (files) => {
        setEnd({ says: null, of: mine });
        try {
          await openInStudio(files);
          setEnd({ says: openedWords(files.length), of: mine });
          return true;
        } catch (e) {
          setEnd({ says: e instanceof NotOpened ? e.message : 'Bambu Studio could not be opened.', of: mine });
          return false;
        }
      } : null;
    },
    said: end && sameOf(end.of, of) ? end.says : null,
  };
}

export function OpenThere({ opening, disabled, held, press }: { opening: Opening; disabled: boolean; held: boolean; press: () => void }) {
  if (!opening.there) return null;
  return <button type="button" className="btn" disabled={disabled || opening.busy} title="Opens this file in Bambu Studio on the computer. Nothing prints until you press Print there." data-testid="print-open-there" onClick={() => { opening.want(true); press(); }}><MonitorUp aria-hidden /> {opening.busy ? 'Opening…' : held ? 'Open anyway' : 'Open on the computer'}</button>;
}
