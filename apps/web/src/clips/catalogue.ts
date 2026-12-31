/**
 * The short clips of the tools (W-77), found by the name of the tool. They are recorded in the real app on a figure of our own (`npm run clips`,
 * apps/web/clips) and come with the app, so they play without the internet; one is only loaded when it is shown.
 */
export interface Tool { /** Its buttons, by the names they have for tests. */ buttons: readonly string[]; name: string; about: string; /** It opens a window that shows the clip itself. */ own?: true }

export const TOOLS = {
  split: { buttons: ['tool-split'], name: 'Split it for me', about: 'The app plans the cuts. You look at them before anything is cut.' },
  click: { buttons: ['tool-click'], name: 'Click a part', about: 'Click an arm, a tail or an eye, and it comes off.', own: true },
  draw: { buttons: ['tool-draw'], name: 'Draw around it', about: 'Put dots around it, and it is cut along that line.', own: true },
  straight: { buttons: ['tool-straight'], name: 'Straight cut', about: 'Cut straight through: level, upright or at a slant.', own: true },
  touch: { buttons: ['touch-start'], name: 'Touch up colours', about: 'Click a wrong colour, and it takes the colour around it.' },
  paint: { buttons: ['tile-paint'], name: 'Paint with filaments', about: 'See the model in real filaments, and choose which.' },
  sculpt: { buttons: ['sculpt-start'], name: 'Brush the shape', about: 'Brush over a bump or a dent until it is smooth.' },
  spot: { buttons: ['spot-start'], name: 'Smooth a spot', about: 'Click a bump, and the app takes it away.' },
  pose: { buttons: ['tool-pose'], name: 'Pose', about: 'Lift an arm, bend a leg or turn a head: two clicks and a drag.' },
  free: { buttons: ['free-start'], name: 'Free what touches', about: 'Gives an arm or a braid that lies against the body a gap of its own.' },
} as const satisfies Record<string, Tool>;
export type ToolName = keyof typeof TOOLS;

const URLS = import.meta.glob<string>('./files/*.{mp4,webp}', { eager: true, query: '?url', import: 'default' });
/** Where its clip and the still picture are, or null while there is none. */
export function clipOf(name: string, theme: 'light' | 'dark'): { clip: string; still: string } | null {
  const clip = URLS[`./files/${name}-${theme}.mp4`], still = URLS[`./files/${name}-${theme}.webp`];
  return clip && still ? { clip, still } : null;
}
export const toolNamed = (name: string): Tool | null => (Object.hasOwn(TOOLS, name) ? TOOLS[name as ToolName] : null);
const BY_BUTTON = new Map<string, ToolName>(Object.entries(TOOLS).flatMap(([name, t]) => t.buttons.map((b): [string, ToolName] => [b, name as ToolName])));
/** The tool whose button this is, or is in. */
export function toolAt(target: EventTarget | null): { name: ToolName; button: HTMLButtonElement } | null {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-testid]') : null, name = button && BY_BUTTON.get(button.dataset.testid!);
  return name && !button.disabled ? { name, button } : null;
}
