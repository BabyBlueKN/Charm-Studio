/** "From a picture" (W-71): choose, drop, paste or take pictures of a purchase. They are read on this device and lead to the table to check. */
import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus } from 'lucide-react';
import { pictureDefaults } from '@charm-studio/defaults';
import { loadVendorCatalog } from '../printing/printing';
import { HelpMark } from '../ui/HelpMark';
import type { Progress } from './fromPictures';
import type { Reading } from './given';

const D = pictureDefaults;
/** Pictures among what was dropped or pasted. */
export const picturesIn = (d: DataTransfer | null): File[] => [...(d?.files ?? [])].filter((f) => f.type.startsWith('image/') && f.type !== 'image/svg+xml');

/** `first`: pictures that were dropped or pasted before this was open. */
export function FromPicture({ first, onRead, onBack }: { first: readonly File[]; onRead: (r: Reading) => void; onBack: () => void }) {
  const [now, setNow] = useState<Progress | null>(null), [said, setSaid] = useState<string | null>(null), stop = useRef<AbortController | null>(null), input = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null), done = useRef(onRead);
  done.current = onRead;
  const read = async (files: readonly File[]): Promise<void> => {
    if (!files.length) return;
    stop.current?.abort();
    if (files.length > D.mostPictures) return setSaid(`Choose ${D.mostPictures} pictures at most.`);
    if (files.some((f) => f.size > D.mostBytes)) return setSaid('One of them is too big. Take a screenshot of it, or save it smaller.');
    const mine = (stop.current = new AbortController());
    setSaid(null);
    setNow({ at: 1, of: files.length });
    // What reads them is loaded now, not with the app. Without the other brands their filaments would be read as something else.
    const [cat, pictures] = await Promise.all([loadVendorCatalog(), import('./fromPictures').catch(() => null)]);
    const r = !cat || !pictures ? { problem: 'What reads the pictures did not load. Reload the page and try again.' } : mine.signal.aborted ? null : await pictures.readPictures(files, cat, setNow, mine.signal);
    // Stopped, or closed, while it came.
    if (stop.current !== mine) return void pictures?.letGo(r);
    stop.current = null;
    setNow(null);
    if (!r) return;
    if ('problem' in r) setSaid(r.problem);
    else if (!r.rows.length) setSaid('No filament was recognized. Try a sharper picture with the names in it, or use “From a list”.');
    else done.current(r);
  };
  useEffect(() => { void read(first); }, [first]);  
  useEffect(() => () => { stop.current?.abort(); stop.current = null; }, []);
  const chosen = (e: React.ChangeEvent<HTMLInputElement>): void => { void read([...(e.target.files ?? [])]); e.target.value = ''; };
  return (
    <section className="stock-picture" aria-label="From a picture" data-testid="stock-picture">
      <div className="stock-say"><h2>From a picture</h2><HelpMark name="What happens with the picture?" testId="picture-help">It is read on this device. It is not sent anywhere and not kept. You see everything that was read and can put it right before anything is added.</HelpMark></div>
      <div className="stock-drop" aria-busy={!!now}>
        {now ? (
          <>
            <p role="status" data-testid="picture-busy">{now.of > 1 ? `Reading picture ${now.at} of ${now.of}…` : 'Reading the picture…'}</p>
            <progress aria-label="Reading" {...(now.of > 1 && { value: now.at - 1, max: now.of })} />
            <button type="button" className="btn" data-testid="picture-stop" onClick={() => { stop.current?.abort(); stop.current = null; setNow(null); }}>Stop</button>
          </>
        ) : (
          <>
            <p>A screenshot of an order, a receipt, a packing slip or a label. Several at once are fine.</p>
            <button type="button" className="btn btn-primary" data-testid="picture-choose" onClick={() => input.current?.click()}><ImagePlus aria-hidden /> Choose pictures</button>
            <button type="button" className="btn stock-camera" data-testid="picture-camera" onClick={() => camera.current?.click()}><Camera aria-hidden /> Take a picture</button>
            <p className="stock-drop-hint">Or drop them here, or paste one.</p>
          </>
        )}
        <p role="status" className="stock-note warn" data-testid="picture-said">{said}</p>
      </div>
      <input ref={input} type="file" hidden multiple accept="image/*" data-testid="picture-file" onChange={chosen} />
      <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={chosen} />
      <div className="stock-foot"><button type="button" className="btn" data-testid="stock-back" onClick={onBack}>Back</button></div>
    </section>
  );
}
