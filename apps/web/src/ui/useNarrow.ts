/** Whether the window is a narrow one (a tablet held upright, or a small window), where a panel that is always open leaves no room for the cookie. */
import { useSyncExternalStore } from 'react';

const query = () => (typeof matchMedia === 'function' ? matchMedia('(max-width: 900px)') : null);

export const useNarrow = (): boolean => useSyncExternalStore((notify) => {
  const q = query();
  q?.addEventListener('change', notify);
  return () => q?.removeEventListener('change', notify);
}, () => query()?.matches ?? false, () => false);
