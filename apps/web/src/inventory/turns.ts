/**
 * One window of this browser at a time (W-71). A lock alone does not do: windows can run in different processes, and what one stored reaches the storage of the other
 * a moment after the lock has. So each turn gets a number. It is stored after everything else of that turn, and named by a second lock that every window sees at once.
 * The next turn begins when that number has arrived in its own storage, and with it all that was stored before it.
 */
export interface Around {
  locks: Pick<LockManager, 'request' | 'query'>;
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  /** Called when another window has stored something; gives back how to stop. */
  heard: (then: () => void) => () => void;
}
/** So long a turn waits for what another window stored. Usually it is there within a few ms. */
export const LONGEST_MS = 1000;
export interface Turns {
  /** False: another window has stored something that did not arrive here, so nothing was done. Written now, it would be written over. */
  take: (work: () => void) => Promise<boolean>;
  /** Something is known to be stored that is not here yet. */
  behind: () => boolean;
}

export function makeTurns(name: string, around: () => Around, longestMs = LONGEST_MS): Turns {
  const key = `${name}-turn`, prefix = `${name}:`;
  let release: (() => void) | null = null, /** The number this window named last. */ mine = 0, behind = false;
  /** The highest number that a window names. */
  const named = async (a: Around): Promise<number> => Math.max(0, ...((await a.locks.query()).held ?? []).flatMap((l) => (l.name?.startsWith(prefix) ? [Number(l.name.slice(prefix.length)) || 0] : [])));
  const stored = (a: Around): number => Number(a.storage.getItem(key)) || 0;
  const arrived = (a: Around, n: number): Promise<void> => new Promise((done) => {
    let stop = (): void => undefined;
    const end = (): void => { clearTimeout(late); done(); stop(); }, late = setTimeout(end, longestMs), look = (): void => { if (stored(a) >= n) end(); };
    stop = a.heard(look);
    look();
  });
  /** Named until this window names a later one. */
  const tell = (a: Around, n: number): Promise<void> => new Promise((done) => {
    // Where the storage was emptied meanwhile the number is stored again, or the others would wait for it in vain.
    if (!mine) a.heard(() => { if (stored(a) < mine) try { a.storage.setItem(key, String(mine)); } catch { /* storage is off */ } });
    mine = n;
    a.locks.request(`${prefix}${n}`, () => new Promise<void>((free) => { release?.(); release = free; done(); })).catch(() => done());
  });
  /** The highest number, once it is here. Null: it did not come. */
  const ready = async (a: Around): Promise<number | null> => {
    const n = await named(a);
    behind = n !== mine && stored(a) < n;
    if (!behind) return n;
    await arrived(a, n);
    // A window that was closed names nothing any more: what it stored has had its time.
    behind = stored(a) < n && (await named(a)) > stored(a);
    return behind ? null : n;
  };
  return {
    behind: () => behind,
    take: async (work) => {
      const a = around();
      let did = true;
      await a.locks.request(name, async () => {
        let n: number | null = 0;
        // A browser that does not list its locks: the turn goes on with the lock alone.
        try { n = await ready(a); } catch { behind = false; }
        if (n === null) { did = false; return; }
        work();
        try { n = Math.max(n, stored(a)) + 1; a.storage.setItem(key, String(n)); } catch { return; }
        await tell(a, n);
      });
      return did;
    },
  };
}
