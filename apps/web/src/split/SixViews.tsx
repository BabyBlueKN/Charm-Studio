/**
 * The model from six sides, at the bottom right of the 3D view: each button shows the model as it looks from there, and a click or its
 * number looks from there. Always all of the model, but while a cut is checked: there the cut stays in the middle, as near as it was.
 */
import { useEffect, useState } from 'react';
import type { Vec3 } from '@charm-studio/core';
import { keyOverrides } from '../state/keyBindings';
import { keysFor, resolveKey, type ActionId } from '../state/shortcutRegistry';
import { useByHand } from './byHand';
import { useClean } from './cleanParts';
import { useCutTool } from './cutTool';
import { useModel, viewOfModel } from './model';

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

const lookFrom = (way: Vec3): void => viewOfModel.view?.lookFrom(way, useCutTool.getState().step === 'check' && useCutTool.getState().kind !== null);

/** A cube of our own: the lines that meet in front, or for a side that faces away those behind. */
function Cube({ side, seen }: { side: string; seen: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <polygon points={side} fill="var(--accent)" fillOpacity={0.75} stroke="none" />
      <path d={`M12 2.5 20.5 7.2V16.8L12 21.5 3.5 16.8V7.2ZM12 12${seen ? 'V21.5M12 12 3.5 7.2M12 12 20.5 7.2' : 'V2.5M12 12 3.5 16.8M12 12 20.5 16.8'}`} />
    </svg>
  );
}

export function SixViews() {
  const now = useModel((s) => s.now), colours = useClean((c) => c.made), done = useCutTool((s) => s.step === 'done'), [pictures, setPictures] = useState<string[]>([]);
  // In filaments or not: the small pictures show the same as the model.
  const printed = useByHand((h) => h.shown);
  useEffect(() => {
    // Not while the page is still busy putting the model there.
    const wait = setTimeout(() => { const v = viewOfModel.view, { apart } = useModel.getState(); if (v) setPictures(SIDES.map(({ way }) => v.look({ way, apart, box: v.around({ way, apart }) }, PICTURE_PX))); }, 120);
    return () => clearTimeout(wait);
  }, [now, done, printed, colours]);
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null, side = SIDES.find((s) => s.key === resolveKey(keyOverrides(), e, ['model'])?.id);
      // Not for a number that is typed, a window over the model, or what is outside it.
      if (!side || t?.matches('input:not([type="checkbox"], [type="radio"], [type="range"]), textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') || (t && t !== document.body && !t.closest('.model-split'))) return;
      e.preventDefault();
      lookFrom(side.way);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  return (
    <div className="six-views" role="group" aria-label="Look from" data-testid="six-views">
      {SIDES.map(({ key, name, way, side, seen }, i) => {
        const press = keysFor(keyOverrides(), key)[0];
        return <button key={key} type="button" title={press ? `${name} (${press})` : name} aria-label={`Look from the ${name.toLowerCase()}`} aria-keyshortcuts={press} data-testid={`view-${name.toLowerCase()}`} onClick={() => lookFrom(way)}>{pictures[i] ? <img src={pictures[i]} alt="" /> : <Cube side={side} seen={seen} />}<span>{name}</span></button>;
      })}
    </div>
  );
}
