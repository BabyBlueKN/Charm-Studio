/** Makes a bar fit its window whatever the font: it is laid out in full, then one step tighter until nothing is cut off. */
import { useLayoutEffect, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Returns the ref for the bar and the step (0: everything, `max`: tightest). `content` changes when
 * the bar shows something else, so it is measured again. Runs before the browser paints.
 */
export function useFit<T extends HTMLElement>(max: number, content: string): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState('');
  const [step, setStep] = useState({ at: 0, for: '' });
  const key = `${content}|${width}|${max}`;
  const at = step.for === key ? step.at : 0;
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && at < max && el.scrollWidth > el.clientWidth) setStep({ at: at + 1, for: key });
  }, [at, max, key]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Larger letters and one tab more (Printers) make what is in it wider, but not the bar itself.
    const measure = (why = '') => setWidth(`${el.clientWidth} ${getComputedStyle(el).getPropertyValue('--fs-md')} ${el.querySelector<HTMLElement>('.app-tabs')?.dataset['count'] ?? ''}${why}`);
    const seen = new ResizeObserver(() => measure());
    for (const e of [el, ...el.children]) seen.observe(e);
    // A font that arrives late changes every width.
    void document.fonts?.ready.then(() => measure('f'));
    return () => seen.disconnect();
  }, []);
  return [ref, at];
}

/** The classes for a step: `fit-1 fit-2` at step 2, so a rule for a step also holds for the tighter ones. */
export const fitClass = (step: number): string => Array.from({ length: step }, (_, i) => ` fit-${i + 1}`).join('');
