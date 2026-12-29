import { useEffect, useState } from 'react';

/** A phone, upright or on its side. On its side it is as wide as a small window, but no window worked with a mouse counts for being low. */
const SMALL_SCREEN = '(width < 768px), (height < 500px) and (pointer: coarse)';

/** Whether the screen is one of a phone, also while the computer layout is asked for (`small.css`). */
export function useSmallScreen(): boolean {
  const [query] = useState(() => window.matchMedia(SMALL_SCREEN));
  const [small, setSmall] = useState(query.matches);
  useEffect(() => {
    const resize = () => setSmall(query.matches);
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, [query]);
  return small;
}
