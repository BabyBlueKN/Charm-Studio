/** The parts in view with their colours clean: asked for whenever the parts, their pegs or the choice change, a moment later and beside everything else. */
import { create } from 'zustand';
import type { PartPicture } from '@charm-studio/mesh';
import { colourAsk, type TidyColours } from './colourAsk';
import { ask, chooseTidy, cleanShape, useModel, type ModelState } from './model';
import { inOneColour, withOneColour } from './partColour';
import type { PartColours } from './partPaint';

interface Clean { now: ModelState['now']; joined: ModelState['joined']; tidy: TidyColours; shapes: Record<string, PartPicture> }
export const useClean = create<{ made: Clean | null; /** What is known of the parts `of`. */ about: Record<string, PartColours> | null; of: ModelState['now'] | null; failed: boolean }>(() => ({ made: null, about: null, of: null, failed: false }));

const coloured = (s: ModelState): boolean => s.phase === 'open' && !!s.info?.coloured && !s.info.pictureMissing;
/** The clean pictures, as long as they are of what is in view. */
export function cleanShapes(s: ModelState, made: Clean | null): Record<string, PartPicture> | null {
  return made && made.now === s.now && made.joined === s.joined && made.tidy === s.tidyColours ? made.shapes : null;
}

cleanShape.of = (key) => cleanShapes(useModel.getState(), useClean.getState().made)?.[key];

let soon = 0, turn = 0;
function look(): void {
  const s = useModel.getState(), { now, joined, tidyColours: tidy } = s, keys = now.parts.map((p) => p.key), mine = ++turn;
  if (!coloured(s) || keys.length < 2) return;
  // While steps follow each other, only the last one is looked at.
  if (s.busy || s.splitting) return;
  const wanted = colourAsk(tidy, keys);
  // Off, and no part of one colour: everything shows as it was cut, at once and without any work.
  if (!wanted) return useClean.setState({ made: { now, joined, tidy, shapes: {} }, about: null, of: null, failed: false });
  const still = (): boolean => mine === turn && useModel.getState().now === now;
  void ask((a) => a.cleanParts(wanted, joined ? Object.keys(joined.shapes) : [])).then((r) => {
    if (still() && r) useClean.setState({ made: { now, joined, tidy, shapes: r.shapes }, about: r.about, of: now, failed: false });
  }, () => { if (still()) useClean.setState({ made: null, failed: true }); });
}
useModel.subscribe((s, was) => {
  if (s.now === was.now && s.joined === was.joined && s.tidyColours === was.tidyColours && s.phase === was.phase && !s.busy === !was.busy && !s.splitting === !was.splitting) return;
  clearTimeout(soon);
  if (s.phase !== 'open') { turn++; if (useClean.getState().of || useClean.getState().made) useClean.setState({ made: null, about: null, of: null, failed: false }); return; }
  const { made } = useClean.getState();
  if (s.busy || s.splitting || s.now.parts.length < 2 || (made && made.now === s.now && made.joined === s.joined && made.tidy === s.tidyColours)) return;
  // A choice shows at once; after a cut the picture of the cut itself comes first.
  soon = window.setTimeout(look, s.tidyColours !== was.tidyColours ? 0 : 150);
});

export const setCleanColours = (on: boolean): void => { const { tidyColours: t } = useModel.getState(); if (t.on !== on) chooseTidy({ ...t, on }); };
export function setOneColour(key: string, on: boolean): void {
  const { tidyColours: t, now } = useModel.getState();
  if (inOneColour(t, key) !== on) chooseTidy(withOneColour(t, key, on, now.parts.map((p) => p.key)));
}
