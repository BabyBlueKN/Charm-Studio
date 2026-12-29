/** The parts in view with their colours clean: asked for whenever the parts, their pegs or the choice change, a moment later and beside everything else. */
import { create } from 'zustand';
import type { PartPicture } from '@charm-studio/mesh';
import { colourAsk, type TidyColours } from './colourAsk';
import { ask, chooseTidy, cleanShape, partIsLocked, useModel, type ModelState } from './model';
import { inOneColour, withOneColour } from './partColour';
import { deletedOf } from './recipe';
import type { PartColours } from './partPaint';

interface Clean { now: ModelState['now']; joined: ModelState['joined']; tidy: TidyColours; locks: ModelState['locks']; shapes: Record<string, PartPicture> }
export const useClean = create<{ made: Clean | null; /** What is known of the parts `of`. */ about: Record<string, PartColours> | null; of: ModelState['now'] | null; failed: boolean; /** It has been at it long enough to say so. */ working: boolean }>(() => ({ made: null, about: null, of: null, failed: false, working: false }));

const coloured = (s: ModelState): boolean => s.phase === 'open' && !!s.info?.coloured && !s.info.pictureMissing;
/** The clean pictures, as long as they are of what is in view. */
export function cleanShapes(s: ModelState, made: Clean | null): Record<string, PartPicture> | null {
  return made && made.now === s.now && made.joined === s.joined && made.tidy === s.tidyColours ? made.shapes : null;
}

cleanShape.of = (key) => cleanShapes(useModel.getState(), useClean.getState().made)?.[key];

let soon = 0, turn = 0, saying = 0, under = 0;
/** A short one is not worth a word. */
const SAY_AFTER_MS = 400;
const ended = (): void => { under = 0; clearTimeout(saying); if (useClean.getState().working) useClean.setState({ working: false }); };
/** What is under way is of parts that are no longer in view, or not wanted: the worker is free for what comes next. */
function drop(): void {
  if (!under) return;
  turn++;
  ended();
  void ask((a) => a.noClean()).catch(() => undefined);
}
function look(): void {
  const s = useModel.getState(), { now, joined, tidyColours: tidy, locks } = s, keys = now.parts.map((p) => p.key), gone = deletedOf(now.cuts), mine = ++turn;
  if (!coloured(s) || keys.length + gone.length < 2) return;
  // While steps follow each other, only the last one is looked at.
  if (s.busy || s.splitting) return;
  const wanted = colourAsk(tidy, keys, gone, locks);
  // Off, and no part of one colour: everything shows as it was cut, at once and without any work.
  if (!wanted) return useClean.setState({ made: { now, joined, tidy, locks, shapes: {} }, about: null, of: null, failed: false });
  const still = (): boolean => mine === turn && useModel.getState().now === now;
  under = mine;
  clearTimeout(saying);
  saying = window.setTimeout(() => { if (under === mine) useClean.setState({ working: true }); }, SAY_AFTER_MS);
  void ask((a) => a.cleanParts(wanted, joined ? Object.keys(joined.shapes) : [])).then((r) => {
    if (still() && r) useClean.setState({ made: { now, joined, tidy, locks, shapes: r.shapes }, about: r.about, of: now, failed: false });
  }, () => { if (still()) useClean.setState({ made: null, failed: true }); }).finally(() => { if (under === mine) ended(); });
}
useModel.subscribe((s, was) => {
  if (s.now === was.now && s.joined === was.joined && s.tidyColours === was.tidyColours && s.locks === was.locks && s.phase === was.phase && !s.busy === !was.busy && !s.splitting === !was.splitting) return;
  clearTimeout(soon);
  if (s.phase !== 'open') { turn++; ended(); if (useClean.getState().of || useClean.getState().made) useClean.setState({ made: null, about: null, of: null, failed: false }); return; }
  const { made } = useClean.getState();
  // A cut has the worker to itself; what was under way is asked for again once it is through, or was stopped.
  if (s.now !== was.now || (s.splitting && !was.splitting) || !colourAsk(s.tidyColours, s.now.parts.map((p) => p.key), deletedOf(s.now.cuts), s.locks)) drop();
  if (s.busy || s.splitting || s.now.parts.length + deletedOf(s.now.cuts).length < 2 || (made && made.now === s.now && made.joined === s.joined && made.tidy === s.tidyColours && made.locks === s.locks)) return;
  // A choice shows at once; after a cut the picture of the cut itself comes first.
  soon = window.setTimeout(look, s.tidyColours !== was.tidyColours ? 0 : 150);
});

export const setCleanColours = (on: boolean): void => { const { tidyColours: t } = useModel.getState(); if (t.on !== on) chooseTidy({ ...t, on }); };
/** Stops it for this model: the parts show as they were cut, and the box is off. The next model is cleaned as before. Undo starts it again. */
export function stopClean(): void {
  if (!under) return;
  drop();
  const { tidyColours: t } = useModel.getState();
  // Without the parts in one colour too: they would start it all over again.
  if (t.on || t.one.length) chooseTidy({ ...t, on: false, one: [] }, false);
}
export function setOneColour(key: string, on: boolean): void {
  const { tidyColours: t, now } = useModel.getState();
  if (inOneColour(t, key) !== on && !partIsLocked(key)) chooseTidy(withOneColour(t, key, on, now.parts.map((p) => p.key)));
}
/** One place takes the colour round it: a step of its own to undo. */
export function cleanPlace({ at, hex, areaMm2 }: PartColours['left'][number]): void {
  const { tidyColours: t } = useModel.getState();
  if (!t.places?.some((p) => samePlace(p, at))) chooseTidy({ ...t, places: [...(t.places ?? []), { at, hex, mm2: areaMm2 }] });
}
const samePlace = (p: { at: readonly number[] }, at: readonly number[]): boolean => p.at.every((v, k) => v === at[k]);
/** The places that still show the colour of another part, the largest first: not those of a part in one colour, nor what is being cleaned just now. */
export function placesLeft(s: ModelState, about: Record<string, PartColours> | null, of: ModelState['now'] | null): { key: string; place: PartColours['left'][number] }[] {
  if (!s.tidyColours.on || !about || of !== s.now) return [];
  return s.now.parts.filter((p) => !inOneColour(s.tidyColours, p.key)).flatMap((p) => (about[p.key]?.left ?? []).map((place) => ({ key: p.key, place })))
    .filter(({ place }) => !s.tidyColours.places?.some((p) => samePlace(p, place.at))).sort((a, b) => b.place.areaMm2 - a.place.areaMm2);
}
