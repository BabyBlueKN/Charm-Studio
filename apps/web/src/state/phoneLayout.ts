/** Which of the two layouts is shown on a phone: its own, until the person asks for the one of a computer. */
import { create } from 'zustand';

const preference = 'charm-studio:computer-layout';
// A phone on its side is as wide as a small window, but no window worked with a mouse counts for being low.
const query = typeof matchMedia === 'function' ? matchMedia('(width < 768px), (height < 500px) and (pointer: coarse)') : null;
const asked = (): boolean => { try { return localStorage.getItem(preference) === 'yes'; } catch { return false; } };

const useLayout = create<{ small: boolean; computer: boolean }>(() => ({ small: query?.matches ?? false, computer: asked() }));
query?.addEventListener('change', () => useLayout.setState({ small: query.matches }));

export function chooseLayout(layout: 'phone' | 'computer'): void {
  useLayout.setState({ computer: layout === 'computer' });
  try { localStorage.setItem(preference, layout === 'computer' ? 'yes' : 'no'); } catch { /* This visit only. */ }
}
export const usePhone = (): boolean => useLayout((s) => s.small && !s.computer);
/** The layout of a computer on a phone: the way back is at the end of the tabs, at the bottom (`ToPhone`, `phone/small.css`). */
export const useOnPhone = (): boolean => useLayout((s) => s.small);
