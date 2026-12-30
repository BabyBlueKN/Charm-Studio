/** Look behind while a line is drawn: what stands in the way is faded, and dots go on the skin behind it. Only the view. */
import { create } from 'zustand';

/** `next`: the next click says behind what; `none`: there was nothing behind the place that was clicked. */
export type LookBehind = 'off' | 'next' | 'on' | 'none';
interface View { setLookBehind(how: 'off' | 'next' | 'here'): void }

export const useLookBehind = create<{ look: LookBehind; /** By the key: only while it is held. */ held: boolean }>(() => ({ look: 'off', held: false }));
let view: View | null = null;
export const viewOfBehind = (v: View | null): void => { view = v; useLookBehind.setState({ look: 'off', held: false }); };
/** The view found something behind, or not. */
export const foundBehind = (found: boolean): void => useLookBehind.setState({ look: found ? 'on' : 'none' });
export function toggleBehind(): void {
  const on = useLookBehind.getState().look === 'off' || useLookBehind.getState().look === 'none';
  useLookBehind.setState({ look: on ? 'next' : 'off', held: false });
  view?.setLookBehind(on ? 'next' : 'off');
}
export function stopBehind(): void {
  if (useLookBehind.getState().look === 'off') return;
  useLookBehind.setState({ look: 'off', held: false });
  view?.setLookBehind('off');
}
/** The key goes down or up: behind what is under the pointer, as long as it is held. Not while the button did it. */
export function holdBehind(down: boolean): void {
  const { look, held } = useLookBehind.getState();
  if (down ? held || look === 'on' || look === 'next' : !held) return;
  if (!down) return stopBehind();
  useLookBehind.setState({ held: true });
  view?.setLookBehind('here');
}
