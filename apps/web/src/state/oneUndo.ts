/**
 * One Undo and one Redo for all tiles of the 3D workspace (W-82, docs/design/ONE_3D_EDITOR.md). The design of the tile Edit and the model of
 * the other tiles each keep their own steps, as before. Here is only when each step was made or taken back: the last one goes first, on
 * whichever side it was made, and the hand-over between the tiles brings the result to the tile that is open.
 */
import { useSyncExternalStore } from 'react';
import type { ParkedDocument } from '@charm-studio/document';
import { useCutTool } from '../split/cutTool';
import { modelInView, openingNow, redoModel, stepModel, undoModel, useModel, viewOfModel, type ModelState } from '../split/model';
import * as A from './actions';
import { docStore, useApp, viewportRef } from './app';
import { closePages } from './pages';
import { broughtSteps, designOfModel, designsBeside, handingOver, keptApart, linkedNow, nothingAhead, onTheWay, pairWith, personsSteps, redoCounts, toEditor, toSplitter, stepTime, useShared } from './sharedModel';
import { showTab, stepsOfTab, useTabs } from './tabs';
import { placeNow, useUiMode } from './uiMode';

type Way = 'undo' | 'redo';
let count = 0, working = false;
/** When the last new step was made: what was taken back before it is not done again. */
let newest = 0;
/** When each step was made (for Undo) or taken back (for Redo). */
const when = new WeakMap<object, number>();
const mark = (step: object | undefined): void => { if (step) when.set(step, ++count); };
/** States of the model from before a step that a hand-over made there, and not the person. */
const carried = new WeakSet<object>();
const at = (step: object | undefined): number => (step ? when.get(step) ?? 0 : -1);

stepTime.now = () => count;
useModel.subscribe((s, was) => {
  // Opened again: these are as old as they were then, not newer than what was done in Edit since.
  if (stepTime.of !== null) { for (const p of s.past) if (!when.has(p)) when.set(p, stepTime.of); }
  // A piece taken from a kept split shows that split anew, so it has fewer steps than before, and this one is still new.
  else if (s.past !== was.past && s.past.at(-1) !== was.past.at(-1) && (s.past.length >= was.past.length || (!!s.past.at(-1)?.split && !when.has(s.past.at(-1)!)))) {
    mark(s.past.at(-1));
    if (handingOver.now) carried.add(s.past.at(-1)!);
    else if (!working && !onTheWay() && !s.future.length) { newest = count; nothingAhead(); }
  }
  if (s.future !== was.future && s.future.length > was.future.length) mark(s.future.at(-1));
});
redoCounts.now = () => { const top = useModel.getState().future.at(-1); return !!top && at(top) > newest; };
/** A step that is still being added to, such as a drag, is as late as its last change. */
const lastTime = new WeakMap<object, number>();
docStore.subscribe((_, kind) => {
  const { undo, redo } = docStore.steps(), top = undo.at(-1);
  if (kind === 'undo') return mark(redo.at(-1));
  if (kind === 'redo') return mark(top);
  if (kind !== 'edit' || !top || lastTime.get(top) === top.time) return;
  lastTime.set(top, top.time);
  mark(top);
  if (working) return;
  const { past, future } = useModel.getState(), before = at(undo.at(-2));
  if (handingOver.now && (at(past.at(-1)) > before || at(future.at(-1)) > before)) return;
  if (handingOver.now) personsSteps.add(top);
  newest = count;
  nothingAhead();
});

/** The last step of the person in a design, and how many there are up to it with those of hand-overs. */
function inDesign(steps: Pick<ParkedDocument, Way> | null, way: Way): { at: number; many: number } {
  const all = steps?.[way] ?? [], i = all.map((e) => !broughtSteps.has(e) || personsSteps.has(e)).lastIndexOf(true);
  return { at: at(all[i]), many: all.length - i };
}
/** The same for the model. */
function inModel(s: ModelState, way: Way): { at: number; many: number } {
  if (way === 'redo') return { at: at(s.future.at(-1)), many: 1 };
  const i = s.past.map((e) => !carried.has(e)).lastIndexOf(true);
  return { at: at(s.past[i]), many: s.past.length - i };
}
/** Something is open in the tile that has steps of its own, or ends with Undo. */
const ownSteps = (s: ModelState): boolean => !!(useCutTool.getState().kind || s.handSteps || s.dots || s.plan || s.staged);

/** Which side goes next. Null: only the one on screen has steps, so it is the Undo of that side alone. */
function next(way: Way): { side: 'design' | 'model' | 'none'; many: number; tab: number } | null {
  const place = placeNow(), s = useModel.getState(), pair = designOfModel(), here = useTabs.getState().active;
  // Both were kept: neither side may take away what is on the other.
  if (keptApart()) return null;
  if (!pair || pair.tab === null || s.phase !== 'open' || (place !== 'editor' && place !== 'splitter')) return null;
  if (place === 'splitter' ? !modelInView(s) || ownSteps(s) : here !== pair.tab || docStore.project.id !== pair.project) return null;
  // A design the model came from, or one that came from it, has steps of the same work.
  const d = [{ project: pair.project, tab: pair.tab }, ...designsBeside(way)].map((x) => ({ ...inDesign(stepsOfTab(x.tab), way), ...x })).reduce((a, b) => (b.at > a.at ? b : a)), m = inModel(s, way);
  if (Math.max(d.at, m.at) < (way === 'redo' ? newest : 0)) return { side: 'none', many: 0, tab: pair.tab };
  return d.at > m.at ? { side: 'design', many: d.many, tab: d.tab } : { side: 'model', many: m.many, tab: pair.tab };
}

/** The design with its later steps, as it was before a step of the model was taken back in Edit: Redo of that step brings it back whole. */
let before: { opening: number | null; steps: number; now: ModelState['now']; doc: ParkedDocument; link: () => void }[] = [];
async function across(way: Way, to: NonNullable<ReturnType<typeof next>>): Promise<void> {
  const inEdit = placeNow() === 'editor';
  if (inEdit && to.side === 'design') {
    closePages();
    await showTab(to.tab);
    if (useTabs.getState().active !== to.tab) return;
    pairWith(docStore.project.id);
    for (let i = 0; i < to.many; i++) A[way]();
    return;
  }
  if (inEdit) {
    const project = docStore.project.id, link = linkedNow(project), opening = openingNow(), { past, now } = useModel.getState();
    closePages();
    if (way === 'undo') { if (link) before = [...before.slice(-19), { opening, steps: past.length, now, doc: docStore.park(), link }]; for (let i = 0; i < to.many; i++) stepModel('past'); return toEditor(viewportRef.current?.cameraView() ?? null); }
    stepModel('future');
    const was = before.at(-1), s = useModel.getState();
    if (was?.opening === opening && was.doc.project.id === project && was.steps === s.past.length && was.now === s.now) {
      before.pop();
      docStore.restore(was.doc);
      useApp.setState({ selection: [] });
      return was.link();
    }
    return toEditor(viewportRef.current?.cameraView() ?? null);
  }
  const seen = viewOfModel.view?.cameraView() ?? null;
  await showTab(to.tab);
  if (useTabs.getState().active !== to.tab) return;
  for (let i = 0; i < to.many; i++) docStore[way]();
  return toSplitter(seen, true);
}

/** Undo or Redo of the model alone: taking its last step back or doing it again is no new step, which would end what waits on the other side. */
function alone(way: Way): void {
  working = true;
  try { if (way === 'undo') undoModel(); else redoModel(); } finally { working = false; }
}
function go(way: Way): void {
  if (working || useShared.getState().busy) return;
  const to = next(way), inEdit = placeNow() === 'editor';
  if (to?.side === 'none') return;
  if (!to) return inEdit || !modelInView() ? A[way]() : alone(way);
  if (to.side === 'design' && inEdit && to.tab === useTabs.getState().active) { for (let i = 0; i < to.many; i++) A[way](); return; }
  if (to.side === 'model' && !inEdit) return alone(way);
  if (useModel.getState().busy) return;
  working = true;
  void across(way, to).finally(() => { working = false; });
}
export const undoOne = (): void => go('undo');
export const redoOne = (): void => go('redo');

/** Whether there is a step to take back or to do again, on either side. Null: as the side on screen says. */
const can = (way: Way): boolean | null => { const to = next(way); return to && to.side !== 'none'; };
const listen = (f: () => void): (() => void) => { const all = [useModel.subscribe(f), useApp.subscribe(f), useTabs.subscribe(f), useShared.subscribe(f), useUiMode.subscribe(f), useCutTool.subscribe(f)]; return () => all.forEach((x) => x()); };
/** On which side the next step is. */
export const useNextSide = (way: Way): 'design' | 'model' | 'none' | null => useSyncExternalStore(listen, () => next(way)?.side ?? null);
export const useCan = (way: Way): boolean | null => useSyncExternalStore(listen, () => can(way));
