/** The right side of the 3D Splitter in four steps, so that each fits without scrolling (W-69). */
import { create } from 'zustand';

export type SideStep = 'ready' | 'cut' | 'join' | 'save';
export const SIDE_STEPS: readonly { id: SideStep; name: string }[] = [
  { id: 'ready', name: 'Prepare' },
  { id: 'cut', name: 'Cut' },
  { id: 'join', name: 'Join' },
  { id: 'save', name: 'Print' },
];
export const useSide = create<{ step: SideStep }>(() => ({ step: 'ready' }));
export const goToStep = (step: SideStep): void => useSide.setState({ step });
