/**
 * Starting, leaving and finishing a short lesson (W-38). A lesson runs in a design or a 3D model of its own, so nothing
 * the person made is touched: their design stays in its tab, their 3D model in "Your 3D models", and both are one press
 * away when the lesson ends. Which lessons are done is kept in this browser; a lesson that was stopped goes on where it
 * was for as long as its design is open, and else starts again.
 */
import { create } from 'zustand';
import type { Vec3 } from '@charm-studio/core';
import { followGrooves, leaveModel, modelInView, modelLibrary, openKeptModel, openModelFile, showModel, useModel } from '../split/model';
import { readRecipe } from '../split/recipe';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { designs, keepDesign, openDesignId } from '../state/designs';
import { closePages, openedPage } from '../state/pages';
import { showTab, useTabs } from '../state/tabs';
import { useUiMode, type AppTab } from '../state/uiMode';
import { goToStep } from '../split/side';
import { goToTab } from '../ui/AppTabs';
import { unfold } from '../ui/Section';
import { lessonAfter, lessonOf, LESSONS, stepNow, type Lesson, type World } from './lessons';
import { addPracticeCookie, neckDots, practiceModel } from './practice';
import { readWorld } from './world';

/* ------------------------------------------------------------------ what this browser remembers (before the state, which starts with it) */

const KEY = 'charm-studio:lessons';
/** `cookie`, `model`: what was practised on, in My designs and in Your 3D models, to use it again instead of making another. */
interface Kept { done: string[]; cookie?: string; model?: string }
function read(): Kept {
  try {
    const k = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') as Partial<Kept> | null, word = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const cookie = word(k?.cookie), model = word(k?.model);
    return { done: Array.isArray(k?.done) ? LESSONS.map((l) => l.id).filter((id) => k.done!.includes(id)) : [], ...(cookie && { cookie }), ...(model && { model }) };
  } catch {
    return { done: [] };
  }
}
function remember(change: Partial<Kept>): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...read(), ...change }));
  } catch {
    /* private mode: remembered until the page closes */
  }
}

/* ------------------------------------------------------------------ the lesson that is on */

/** What was on screen before the lesson. */
interface Before { name: string; place: AppTab; tab?: number; model?: string }
/** Where a lesson runs: a design in a tab, or a 3D model as it was opened. */
type Place = { tab: number; project: string } | { model: object };
export interface Run {
  lesson: string;
  /** The step to do now; as many as there are steps when it is finished. */
  step: number;
  /** null while what it starts with is being made. */
  place: Place | null;
  was: World | null;
  before: Before | null;
}
export const useLessons = create<{ /** The list of lessons is open. */ open: boolean; run: Run | null; done: string[]; /** Stopped, and can go on. */ paused: Record<string, Run> }>(() => ({ open: false, run: null, done: read().done, paused: {} }));
const get = useLessons.getState, set = useLessons.setState;
export const finished = (r: Run): boolean => r.step >= lessonOf(r.lesson)!.steps.length;

/* ------------------------------------------------------------------ places */

export function inPlace(p: Place | null): boolean {
  if (!p) return false;
  const { tab } = useUiMode.getState();
  // A page over a 3D model is never part of a lesson; over a design it can be.
  if ('model' in p) return tab === 'splitter' && modelInView() && useModel.getState().info === p.model && !openedPage();
  return tab === 'cookie' && docStore.project.id === p.project;
}
/** Shows where the lesson runs. False when that was closed. */
async function goTo(p: Place): Promise<boolean> {
  closePages();
  if ('model' in p) {
    if (useModel.getState().info !== p.model) return false;
    goToTab('splitter');
    showModel();
  } else {
    if (!useTabs.getState().tabs.some((t) => t.key === p.tab)) return false;
    goToTab('cookie');
    await showTab(p.tab);
  }
  return inPlace(p);
}

/** What is on screen now, to come back to; null when that is nothing, or something to practise on. */
function onScreen(): Before | null {
  const { tab: place } = useUiMode.getState(), kept = read(), m = useModel.getState();
  if (place === 'splitter' && modelInView()) return m.id && m.id !== kept.model ? { name: m.name, place, model: m.id } : null;
  const { active, tabs } = useTabs.getState(), t = tabs.find((x) => x.key === active);
  return !t || t.empty || (kept.cookie && openDesignId() === kept.cookie) ? null : { name: t.name, place, tab: active };
}

export async function backToMine(): Promise<void> {
  const before = get().run?.before;
  set({ run: null });
  if (!before) return;
  closePages();
  if (before.model) {
    goToTab('splitter');
    if (useModel.getState().id === before.model) showModel();
    else await openKeptModel(before.model);
  } else {
    leaveModel();
    goToTab(before.place);
    if (useTabs.getState().tabs.some((t) => t.key === before.tab)) await showTab(before.tab!);
    else toast(`“${before.name}” was closed. It is in My designs.`);
  }
}

/* ------------------------------------------------------------------ what a lesson starts with */

/** Only one 3D model can be open. Why the open one cannot make way now without losing something; null when it can. */
export function modelInTheWay(): string | null {
  const s = useModel.getState();
  if (s.phase === 'none') return null;
  if (s.phase === 'opening' || s.busy || (!s.id && !s.unsaved)) return `Wait until “${s.name}” is ready. Then start the lesson.`;
  if (s.id && s.id === read().model) return null;
  if (s.unsaved) return `“${s.name}” could not be kept in this browser, and the lesson needs its place. Save its parts and close it first.`;
  if (s.dots || s.plan || s.choice || s.spots || s.mend || s.base || s.around || s.dividing) return `You are in the middle of something with “${s.name}”. Finish it or cancel it first. Then start the lesson.`;
  return null;
}

async function openCookie(): Promise<boolean> {
  const { cookie } = read();
  if (cookie && (await designs.has(cookie).catch(() => false))) {
    await A.openDesign(cookie);
    const kinds = Object.values(docStore.project.nodes).filter((n) => n.visible).map((n) => n.kind);
    if (openDesignId() === cookie && kinds.includes('stamp') && kinds.includes('cutter')) {
      useApp.setState({ selection: [] });
      return true;
    }
  }
  A.newProject();
  if (!(await addPracticeCookie())) return false;
  await keepDesign();
  const made = openDesignId();
  if (made) remember({ cookie: made });
  return true;
}

async function openModel(): Promise<boolean> {
  const { model } = read(), kept = model ? await modelLibrary.open(model).catch(() => null) : null, was = useModel.getState().info;
  // One that was cut before stays as it is, in Your 3D models.
  if (kept && readRecipe(kept.recipe)?.cuts.length === 0) await openKeptModel(model!);
  else await openModelFile(practiceModel());
  const s = useModel.getState();
  return s.phase === 'open' && !!s.info && s.info !== was && !!s.health?.ready;
}

/** The practice model with a cut line already around its neck. */
function putLine(): void {
  const part = useModel.getState().now.parts[0]!;
  useModel.setState({ selected: part.key, dots: { part: part.key, points: neckDots(part) as Vec3[], closed: true, groove: false, seam: null } });
  followGrooves(false); // works the line out
}

async function prepare(lesson: Lesson): Promise<Place | null> {
  closePages();
  if (lesson.space === 'cookie') {
    leaveModel();
    goToTab('cookie');
    if (lesson.start === 'empty') A.newProject();
    else if (!(await openCookie())) return null;
    return { tab: useTabs.getState().active, project: docStore.project.id };
  }
  goToTab('splitter');
  if (!(await openModel())) return null;
  goToStep('cut');
  unfold('model-cut');
  if (lesson.start === 'line') putLine();
  return { model: useModel.getState().info! };
}

/** The library gives the practice model its entry a moment after it was opened: that may be before or after the lesson is ready. */
function rememberModel(): void {
  const place = get().run?.place, { id, info } = useModel.getState();
  if (id && place && 'model' in place && place.model === info) remember({ model: id });
}
useModel.subscribe((s, old) => { if (s.id !== old.id) rememberModel(); });

/* ------------------------------------------------------------------ start, stop, finish */

/** Starts a lesson, or goes on with one that was stopped. `again`: from the beginning. */
export async function startLesson(id: string, again = false): Promise<void> {
  const lesson = lessonOf(id), { run: old, paused } = get();
  if (!lesson || (old && !old.place)) return;
  const before = old && inPlace(old.place) ? old.before : onScreen();
  const { [id]: rest, ...others } = paused;
  if (rest?.place && !again && (await goTo(rest.place))) return set({ open: false, paused: others, run: { ...rest, before: before ?? rest.before } });
  const blocked = lesson.space === 'splitter' && modelInTheWay();
  if (blocked) return toast(blocked, 'warning', 8000);
  const run: Run = { lesson: id, step: 0, place: null, was: null, before };
  set({ open: false, paused: others, run });
  let place: Place | null = null;
  try {
    place = await prepare(lesson);
  } catch (e) {
    console.warn('A lesson could not start:', e);
  }
  if (get().run !== run) return; // stopped meanwhile
  if (!place) {
    set({ run: null });
    return toast('The lesson could not start. Please try again.', 'error');
  }
  set({ run: { ...run, place, was: readWorld() } });
  rememberModel();
}

export function stopLesson(): void {
  const { run, paused } = get();
  if (!run) return;
  if (run.place && !finished(run)) {
    set({ paused: { ...paused, [run.lesson]: run } });
    const mine = run.before;
    toast('Lesson stopped. You can go on with it under Help, Short lessons.', 'info', 7000, mine ? { label: `Back to “${mine.name}”`, run: () => { if (!get().run) { set({ run: { ...run, before: mine } }); void backToMine(); } } } : undefined);
  }
  set({ run: null });
}

export async function returnToLesson(): Promise<void> {
  const { run } = get();
  if (run?.place && !(await goTo(run.place)) && get().run === run) await startLesson(run.lesson, true);
}

/** Moves on past the steps that have been done. */
export function advance(now: World, still: boolean): void {
  const { run, done } = get();
  if (!run?.was || finished(run)) return;
  const step = stepNow(lessonOf(run.lesson)!, run.step, now, run.was, still);
  if (step === run.step) return;
  const next = { ...run, step };
  if (!finished(next)) return set({ run: next });
  const all = LESSONS.map((l) => l.id).filter((l) => l === run.lesson || done.includes(l));
  remember({ done: all });
  set({ run: next, done: all });
}
export const goBackTo = (step: number): void => { const { run } = get(); if (run) set({ run: { ...run, step } }); };
export const nextLesson = (run: Run): Lesson | undefined => lessonAfter(run.lesson, get().done);
