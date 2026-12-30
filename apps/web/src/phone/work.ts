/**
 * The work on the cookie of the phone page. What the design has is shown; what somebody asks for is drawn
 * first and then put in the design as one step, so Undo takes back one choice at a time.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { studioDefaults } from '@charm-studio/defaults';
import type { StampNode } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { designName } from '../state/designs';
import { sizeNow } from '../state/setSizes';
import { commit, draw, madeFrom, near, onlyCookie, sorry, source, startOver, usualReading, type Made, type Quick, type Source, type Want } from './cookie';

/** A size that is dragged or typed is drawn once it has been still for this long (ms). */
const STILL = 250;
/** After this long (ms) the page says why it takes so long. */
const LONG = 12_000;
/** The finished stamp comes this close to the size that was asked for (mm). */
const CLOSE = 0.5;

/** `fresh`: a new cookie, which is not in the design yet. */
interface Asked extends Want { fresh: boolean }

export interface Work {
  /** The cookie in the design, when the phone can change it. */
  n: StampNode | null;
  made: Made | null;
  /** A new cookie on its way: it is not the one in the design. */
  fresh: Source | null;
  quick: Quick | null;
  /** The size as asked for, or as it is; null while it is measured. */
  mm: number | null;
  reading: Want['reading'] | null;
  busy: boolean;
  slow: boolean;
  error: string | null;
  choose: (from: Source) => void;
  ask: (change: Partial<Want>) => void;
  /** Whatever was asked for is no longer wanted. True when there was something. */
  cancel: () => boolean;
  /** Back to the cookies: a new one that is not in the design yet is given up. */
  leave: () => void;
}

export function useWork(): Work {
  useState(startOver);
  const project = useApp((s) => s.project), epoch = docStore.loadEpoch;
  const n = useMemo(() => onlyCookie(project), [project]);
  const made = useMemo(() => (n && madeFrom(n)) ?? null, [n]);
  const name = designName(project), id = n?.id;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one for each design that is opened
  const opened = useMemo(() => source({ name, opened: true }), [id, epoch]);

  const [want, setWant] = useState<Asked | null>(null);
  const [quick, setQuick] = useState<{ of: number; q: Quick } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [measured, setMeasured] = useState<{ id: string; epoch: number; mm: number } | null>(null);
  const [slow, setSlow] = useState(false);

  const artwork = n?.artwork, settings = n?.settings;
  useEffect(() => {
    if (!n) return;
    let live = true;
    sizeNow(n).then((s) => { if (live) setMeasured({ id: n.id, epoch, mm: s.stamp }); }, () => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- its name and its place do not change its size
  }, [artwork, settings, epoch]);
  const is = measured && measured.id === id && measured.epoch === epoch ? measured.mm : null;
  const size = made && (is === null || Math.abs(is - made.mm) < CLOSE) ? made.mm : is;

  const target = want?.fresh ? null : n;
  useEffect(() => {
    if (!want || error) return;
    const work = new AbortController(), here = () => !work.signal.aborted;
    const wrong = (text: string) => {
      setError(text);
      // The cookie stays as it was, and the page shows that again. A new one can be tried in another size.
      if (!want.fresh) setWant(null);
    };
    const timer = setTimeout(() => {
      draw(want, target, work.signal, (q) => { if (here()) setQuick({ of: want.from.key, q }); }).then((d) => {
        if (!here()) return;
        const stop = d?.notes.find((x) => x.tone === 'stop')?.text;
        if (!d || stop) return wrong(stop ?? sorry(want.from, new Error('nothing')));
        commit(want, d, target);
        setWant(null);
      }).catch((e: unknown) => { if (here()) wrong(sorry(want.from, e)); });
    }, want.fresh && want.mm === studioDefaults.stampFootprintMm ? 0 : STILL);
    return () => { clearTimeout(timer); work.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- drawn again when the stamp it is for changes
  }, [want, error, want?.fresh ? null : artwork, want?.fresh ? null : settings]);

  const busy = !!want && !error;
  useEffect(() => {
    setSlow(false);
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), LONG);
    return () => clearTimeout(timer);
  }, [busy, want]);
  // Another design was opened.
  useEffect(() => docStore.subscribe((p, kind) => {
    if (kind !== 'load' || !p.rootIds.length) return;
    setWant(null);
    setError(null);
  }), []);

  const choose = useCallback((from: Source) => {
    setError(null);
    setWant({ from, mm: studioDefaults.stampFootprintMm, reading: usualReading(), fresh: true });
  }, []);
  const ask = (change: Partial<Want>) => {
    setError(null);
    const has: Asked | null = n && size !== null ? { from: made?.from ?? opened, mm: size, reading: made?.reading ?? usualReading(), fresh: false } : null;
    const next = want ?? has;
    if (!next) return;
    const w = { ...next, ...change };
    setWant(!w.fresh && has && w.from === has.from && w.reading === has.reading && near(w.mm, has.mm) ? null : w);
  };
  const cancel = () => {
    setError(null);
    if (!want || want.fresh) return false;
    setWant(null);
    return true;
  };
  /** Back from a new cookie that is not in the design yet, or that could not be made: it is given up. */
  const leave = () => {
    setError(null);
    if (want?.fresh) setWant(null);
  };
  const fresh = want?.fresh ? want.from : null;
  return { n, made, fresh, quick: fresh && quick?.of === fresh.key ? quick.q : null, mm: want?.mm ?? size, reading: want?.reading ?? made?.reading ?? null, busy, slow, error, choose, ask, cancel, leave };
}
