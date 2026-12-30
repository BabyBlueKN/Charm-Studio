/** Where things were put by hand on the Print page, kept in this browser for each design and split model, so that they are there again when the page is opened again. */
import { splitSubject } from './ownPrint';

const MOST = 100;
/** `read`: one entry of whatever was stored; null: nothing in it can be used. */
export function placesKept<T>(key: string, read: (raw: unknown) => T | null): { read: () => Readonly<Record<string, T>>; write: (of: Readonly<Record<string, T | null>>, was: Readonly<Record<string, T | null>>) => void } {
  const stored = (): Record<string, T> => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(v) ? Object.fromEntries(v.flatMap((e: unknown): [string, T][] => { const one = Array.isArray(e) && typeof e[0] === 'string' ? read(e[1]) : null; return one ? [[(e as [string])[0], one]] : []; })) : {};
    } catch { return {}; }
  };
  return {
    read: stored,
    write: (of, was) => {
      // Only what changed: another window may have others open. A model that is not kept yet has no name: its places last as long as the page.
      const changed = [...new Set([...Object.keys(of), ...Object.keys(was)])].filter((k) => of[k] !== was[k] && k !== splitSubject(null));
      if (!changed.length) return;
      const all = [...Object.entries(stored()).filter(([k]) => !changed.includes(k)), ...changed.flatMap((k) => { const v = of[k]; return v && Object.keys(v).length > 0 ? [[k, v] as const] : []; })];
      try { localStorage.setItem(key, JSON.stringify(all.slice(-MOST))); } catch { /* kept until the page is closed */ }
    },
  };
}
