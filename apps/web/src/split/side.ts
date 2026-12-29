/** Which tile of the 3D Editor is open beside a 3D model (W-82): each fits without scrolling (W-69). The tile Edit is a place of its own (`uiMode.ts`). */
import { create } from 'zustand';

export type SideStep = 'ready' | 'cut' | 'paint' | 'join' | 'save';
export const SIDE_STEPS: readonly { id: SideStep; name: string; about: string }[] = [
  { id: 'ready', name: 'Prepare', about: 'Get the model ready before you change it.' },
  { id: 'cut', name: 'Split', about: 'Choose how to take a part off.' },
  { id: 'paint', name: 'Paint', about: 'Give every part its filament.' },
  { id: 'join', name: 'Join', about: 'How the parts hold together.' },
  { id: 'save', name: 'Print', about: 'Check it, and save it for your printer.' },
];
/** `wish`: the tile that was pressed while the model was still on its way from the tile Edit. */
export const useSide = create<{ step: SideStep; wish: SideStep | null }>(() => ({ step: 'ready', wish: null }));
export const goToStep = (step: SideStep): void => useSide.setState({ step });
/** Another model starts at Prepare, unless a tile was pressed to get here. */
export const firstStep = (): void => useSide.setState((s) => ({ step: s.wish ?? 'ready' }));
