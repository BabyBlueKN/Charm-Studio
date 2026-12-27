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
/** A window that is gone may never have stored its number: then it goes on with what is there. */
const LONGEST_MS = 1000;

export function makeTurns(name: string, around: () => Around): (work: () => void) => Promise<void> {
  const key = `${name}-turn`, prefix = `${name}:`;
  let release: (() => void) | null = null, /** The number this window named last. */ mine = 0;
  /** The highest number that a window names. */
  const named = async (a: Around): Promise<number> => Math.max(0, ...((await a.locks.query()).held ?? []).flatMap((l) => (l.name?.startsWith(prefix) ? [Number(l.name.slice(prefix.length)) || 0] : [])));
  const stored = (a: Around): number => Number(a.storage.getItem(key)) || 0;
  const arrived = (a: Around, n: number): Promise<void> => new Promise((done) => {
    let stop = (): void => undefined;
    const end = (): void => { clearTimeout(late); stop(); done(); }, late = setTimeout(end, LONGEST_MS), look = (): void => { if (stored(a) >= n) end(); };
    stop = a.heard(look);
    look();
  });
  /** Named until this window names a later one. */
  const tell = (a: Around, n: number): Promise<void> => new Promise((done) => {
    a.locks.request(`${prefix}${n}`, () => new Promise<void>((free) => { release?.(); release = free; done(); })).catch(() => done());
  });
  return async (work) => {
    const a = around();
    await a.locks.request(name, async () => {
      let n = 0;
      // Without it the turn goes on as it is.
      try { n = await named(a); if (n !== mine && stored(a) < n) await arrived(a, n); } catch { /* no list of locks */ }
      work();
      try { n = Math.max(n, stored(a)) + 1; a.storage.setItem(key, String(n)); } catch { return; }
      mine = n;
      await tell(a, n);
    });
  };
}
