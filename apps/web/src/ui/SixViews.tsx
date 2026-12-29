/**
 * What is shown from six sides, at the bottom right of every 3D view: each button shows it as it looks from there, and a click or its
 * number looks from there.
 */
import { useEffect, useState } from 'react';
import type { Vec3 } from '@charm-studio/core';
import { keyOverrides } from '../state/keyBindings';
import { keysFor, resolveKey, type ActionId } from '../state/shortcutRegistry';
import { useShownTheme } from './theme';

/** A little from above or in front, so that the model keeps its upright. `side`: which sides of the small cube are filled until there is a picture. */
const SIDES: readonly { key: ActionId; name: string; way: Vec3; side: string; seen: boolean }[] = [
  { key: 'modelFront', name: 'Front', way: [0, -1, 0.12], side: '3.5,7.2 12,12 12,21.5 3.5,16.8', seen: true },
  { key: 'modelBack', name: 'Back', way: [0, 1, 0.12], side: '12,2.5 20.5,7.2 20.5,16.8 12,12', seen: false },
  { key: 'modelLeft', name: 'Left', way: [-1, 0, 0.12], side: '12,2.5 3.5,7.2 3.5,16.8 12,12', seen: false },
  { key: 'modelRight', name: 'Right', way: [1, 0, 0.12], side: '20.5,7.2 12,12 12,21.5 20.5,16.8', seen: true },
  { key: 'modelTop', name: 'Top', way: [0, -0.02, 1], side: '12,2.5 20.5,7.2 12,12 3.5,7.2', seen: true },
  { key: 'modelBottom', name: 'Bottom', way: [0, -0.02, -1], side: '12,12 20.5,16.8 12,21.5 3.5,16.8', seen: false },
];
/** Twice as large as shown, for sharp screens. */
const PICTURE_PX = 128;

export const SIX_WAYS: readonly Vec3[] = SIDES.map((s) => s.way);

/** A cube of our own: the lines that meet in front, or for a side that faces away those behind. */
function Cube({ side, seen }: { side: string; seen: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <polygon points={side} fill="var(--accent)" fillOpacity={0.75} stroke="none" />
      <path d={`M12 2.5 20.5 7.2V16.8L12 21.5 3.5 16.8V7.2ZM12 12${seen ? 'V21.5M12 12 3.5 7.2M12 12 20.5 7.2' : 'V2.5M12 12 3.5 16.8M12 12 20.5 16.8'}`} />
    </svg>
  );
}

/**
 * `pictures` makes them, `of` tells when they are out of date. `within`: what a key may be pressed in, as a selector; null when the
 * numbers mean something else here.
 */
export function SixViews({ of, pictures: make, look, within }: { of: readonly unknown[]; pictures: (ways: readonly Vec3[], sizePx: number) => string[]; look: (way: Vec3) => void; within: string | null }) {
  const [pictures, setPictures] = useState<string[]>([]), theme = useShownTheme();
  useEffect(() => {
    // Not while the page is still busy putting the parts there.
    const wait = setTimeout(() => setPictures(make(SIX_WAYS, PICTURE_PX)), 120);
    return () => clearTimeout(wait);
  }, [...of, theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!within) return;
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null, side = SIDES.find((s) => s.key === resolveKey(keyOverrides(), e, ['model'])?.id);
      // Not for a number that is typed, a window over the view, or what is outside it.
      if (!side || t?.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') || (t && t !== document.body && !t.closest(within))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      look(side.way);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [within]); // eslint-disable-line react-hooks/exhaustive-deps -- `look` only reads what is there now
  return (
    <div className="six-views" role="group" aria-label="Look from" data-testid="six-views">
      {SIDES.map(({ key, name, way, side, seen }, i) => {
        const press = within ? keysFor(keyOverrides(), key)[0] : undefined;
        return <button key={key} type="button" title={press ? `${name} (${press})` : name} aria-label={`Look from the ${name.toLowerCase()}`} aria-keyshortcuts={press} data-testid={`view-${name.toLowerCase()}`} onClick={() => look(way)}>{pictures[i] ? <img src={pictures[i]} alt="" /> : <Cube side={side} seen={seen} />}<span>{name}</span></button>;
      })}
    </div>
  );
}
