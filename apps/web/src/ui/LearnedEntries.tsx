/** Under What I learned (W-72): results from outside, and each entry it goes by with where it is from, one by one to remove. */
import { useEffect, useRef, useState } from 'react';
import { EVIDENCE_MAX } from '@charm-studio/learning';
import { decisionsKept, forget, isLearning, photoKey, unreadCount, useLearning } from '../state/learning';
import { bringIn } from '../state/learnedUse';
import { entryWords, fromWords } from '../state/learnedLines';
import { photoOf, tidyPhotos } from '../state/printPhotos';
import { plural } from '../state/wording';
import { useLengths } from '../state/units';
import './learnedEntries.css';

type Say = (text: string, error?: boolean) => void;
const STEP = 8;

export function BringIn({ say }: { say: Say }) {
  const file = useRef<HTMLInputElement>(null);
  const read = async (f: File): Promise<void> => {
    if (!isLearning()) return say('Learning is off, so nothing was brought in.', true);
    if (f.size > EVIDENCE_MAX) return say('This file is too big for a list of results.', true);
    const { facts, refused, kept } = bringIn(await f.text());
    if (!facts.length) return say('There are no results in this file that can be used.', true);
    if (!kept) return say('This browser could not store that. Nothing was changed.', true);
    say(`${plural(facts.length, 'result')} brought in.${refused.length ? ` ${plural(refused.length, 'line')} left out: not measured, or not readable.` : ''}`);
  };
  return (
    <>
      <button type="button" className="btn" onClick={() => file.current?.click()} data-testid="learned-bring">Choose file</button>
      <input ref={file} type="file" hidden accept=".jsonl,.json,.txt" aria-label="File with results" data-testid="learned-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
    </>
  );
}

function Photo({ of }: { of: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let gone = false, made: string | null = null;
    void photoOf(of).then((b) => { if (b && !gone) setUrl((made = URL.createObjectURL(b))); });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [of]);
  return url ? <img src={url} alt="Your photo of this print" /> : null;
}

export function LearnedEntries({ say }: { say: Say }) {
  const { rev } = useLearning(), lengths = useLengths(), [open, setOpen] = useState(false), [most, setMost] = useState(STEP), [photos, setPhotos] = useState<readonly string[]>([]), toggle = useRef<HTMLButtonElement>(null);
  const all = [...decisionsKept()].reverse(), shown = all.slice(0, most);
  useEffect(() => { let gone = false; void tidyPhotos().then((l) => { if (!gone) setPhotos(l); }); return () => { gone = true; }; }, [rev]);
  const unread = unreadCount();
  return (
    <>
      {unread > 0 && <p data-testid="learned-unread">{unread === 1 ? '1 result could not be read. It is kept, but not used.' : `${unread} results could not be read. They are kept, but not used.`}</p>}
      {all.length > 0 && <button ref={toggle} type="button" className="link-btn" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="learned-each">{open ? 'Hide' : `Show each one (${all.length})`}</button>}
      {open && (
        <ul className="learned-each" data-testid="learned-entries">
          {shown.map((d) => {
            const key = `${d.about}|${d.of}`, photo = photoKey(d), text = entryWords(d, (mm) => lengths.len(mm));
            return (
              <li key={key}>
                {photo !== null && photos.includes(photo) && <Photo of={photo} />}
                <span title={text}>{text}</span><small>{fromWords(d)}</small>
                <button type="button" className="link-btn" aria-label={`Remove: ${text}`} onClick={() => { const ok = forget(d.about, d.of); say(ok ? 'Removed.' : 'This browser could not store that. Nothing was changed.', !ok); toggle.current?.focus(); }}>Remove</button>
              </li>
            );
          })}
        </ul>
      )}
      {open && all.length > most && <button type="button" className="link-btn" onClick={() => setMost(most + 25)} data-testid="learned-more">Show more</button>}
    </>
  );
}
