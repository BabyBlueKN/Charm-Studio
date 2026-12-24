/**
 * The short lessons (W-38), as data. A lesson teaches one action in at most three small steps, in the real app:
 * each step says what to do, which control it is about, and when it has been done. `LessonCard` shows them and
 * `run.ts` starts and ends them, so a new lesson is a new entry here and its walk in `e2e/lessons.spec.ts`.
 *
 * Nothing here needs the app: the facts a step looks at are read in `world.ts`.
 */

/** What a step can look at. Read again a few times a second while a lesson is on. */
export interface World {
  /** The page that fills the window, if any (`state/pages.ts`). */
  page: string | null;
  /** A ready-made shape is chosen on the "Pick a shape" page. */
  shapePicked: boolean;
  /** The words typed on the "Write a name" page, once they are no longer the ones it starts with. */
  typed: string | null;
  hasCutter: boolean;
  /** The words on a stamp of the design. */
  stampWords: string | null;
  /** The kind of the one chosen part. */
  chosen: string | null;
  /** The longest side of the picture on the first stamp, mm. */
  size: number | null;
  /** The page for saving says that a file was saved. */
  saved: boolean;
  /** Parts of the 3D model that is open. */
  parts: number;
  /** A straight cut is set up and goes through the model. */
  cutReady: boolean;
  /** How far the parts are shown apart, 0 to 1. */
  apart: number;
  /** The dots of a cut line: another list after every change to them. */
  dots: readonly unknown[] | null;
}

/** A CSS selector, or `DOT`: a dot of the cut line in the 3D view. */
export type Target = string;
export const DOT: Target = '@dot';
const id = (testId: string): Target => `[data-testid="${testId}"]`;

export interface LessonStep {
  /** What to do: one short sentence. */
  text: string;
  /** Where to look, or another way to do it. */
  hint?: string;
  /** The control it is about. The others are where to go when that one is folded away or not there. */
  target: readonly [Target, ...Target[]];
  /** It has been done. `was`: how things were when the lesson started. */
  done: (now: World, was: World) => boolean;
  /** Something that is typed or dragged: it counts once it has been left alone for a moment. */
  rest?: boolean;
}

export interface Lesson {
  id: string;
  space: 'cookie' | 'splitter';
  title: string;
  /** What you will have done, in the list of lessons. */
  about: string;
  /** What it starts with: a new empty design, a practice cookie, a practice model, or that model with a cut line on it. */
  start: 'empty' | 'cookie' | 'model' | 'line';
  steps: readonly [LessonStep, ...LessonStep[]];
  /** Said when it is finished. */
  end: string;
}

export const PRACTICE_COOKIE = 'Practice heart';
export const PRACTICE_MODEL = 'Practice figure';

const READY = 'It can take a moment before the button is ready.';

export const LESSONS: readonly Lesson[] = [
  {
    id: 'shape', space: 'cookie', start: 'empty',
    title: 'Make a cutter from a shape',
    about: 'Pick a ready-made cookie and turn it into a cutter.',
    steps: [
      { text: 'Press “Pick a shape”.', target: [id('welcome-shape')], done: (w) => w.page === 'studio' || w.page === 'picture' || w.hasCutter },
      { text: 'Click a cookie you like.', hint: 'They are under “Ready-made cookies”.', target: ['.studio .shape-grid:has([data-testid^="studio-library-"])', id('studio-search')], done: (w) => w.shapePicked || w.page === 'picture' /* a ready-made cookie on the start page opens there */ || w.hasCutter },
      { text: 'Press “Make my cookie cutter”.', hint: READY, target: [id('studio-create'), id('import-add')], done: (w) => w.hasCutter },
    ],
    end: 'You have a cookie cutter, and a stamp to go with it. You can change everything later.',
  },
  {
    id: 'name', space: 'cookie', start: 'empty',
    title: 'Put a name on the stamp',
    about: 'Type a name and get a stamp that presses it into the dough.',
    steps: [
      { text: 'Press “Write a name”.', target: [id('welcome-name')], done: (w) => w.page === 'text' || !!w.stampWords },
      { text: 'Type a name.', hint: 'Any name will do, such as Emma.', target: [id('text-content')], done: (w) => !!w.typed || !!w.stampWords, rest: true },
      { text: 'Press “Make my cookie cutter”.', hint: READY, target: [id('text-apply')], done: (w) => !!w.stampWords },
    ],
    end: 'The name is on the stamp. To change it later, click the stamp and type in the Words box on the right.',
  },
  {
    id: 'size', space: 'cookie', start: 'cookie',
    title: 'Change the size',
    about: 'Make a cookie bigger or smaller.',
    steps: [
      { text: 'Click the stamp in the list of parts.', target: [id(`tree-${PRACTICE_COOKIE} stamp`), id('parts-tile')], done: (w) => w.chosen === 'stamp' },
      { text: 'Change the cookie size.', hint: 'Drag the slider. Or type a number and press Enter.', target: ['.field:has([data-testid="cookie-size"])', id('section-simple-size')], done: (w, was) => w.size !== null && was.size !== null && Math.abs(w.size - was.size) > 0.01, rest: true },
    ],
    end: 'The cookie has a new size, and its cutter changed with it.',
  },
  {
    id: 'save', space: 'cookie', start: 'cookie',
    title: 'Save the files',
    about: 'Get the files for your 3D printer.',
    steps: [
      { text: 'Press “Save for printing” at the top.', target: [id('export-menu')], done: (w) => w.page === 'export' },
      { text: 'Look at what you get, then press “Save for printing”.', hint: READY, target: [id('export-3mf')], done: (w) => w.saved },
    ],
    end: 'It is saved on your computer. This page says what to do next. Look the parts over in the app of your printer before you print.',
  },
  {
    id: 'split', space: 'splitter', start: 'model',
    title: 'Split a model into parts',
    about: 'Cut a 3D model in two and look at the parts.',
    steps: [
      { text: 'Press “Top and bottom”.', hint: 'This chooses which way to cut. A red line shows where.', target: [id('model-cut-flat'), id('section-model-cut'), id('side-cut')], done: (w) => w.cutReady || w.parts > 1 },
      { text: 'Press “Cut here”.', hint: 'You can move the cut first, with the slider above the button.', target: [id('model-cut-go'), id('section-model-cut'), id('side-cut')], done: (w) => w.parts > 1 },
      { text: 'Drag the slider a bit towards “Apart”.', hint: 'It is under the model.', target: [id('apart')], done: (w) => w.apart >= 0.35 /* a cut leaves it at 0.25 */, rest: true },
    ],
    end: 'The model is in two parts. “Save the parts” at the top gives you a file for each one.',
  },
  {
    id: 'dots', space: 'splitter', start: 'line',
    title: 'Move a cut line',
    about: 'Change where a model is cut by moving the dots of the line.',
    steps: [
      { text: 'Drag a dot up or down.', hint: 'The line shows where the model will be cut. Without a mouse: choose a dot by its number on the right and press Delete.', target: [DOT], done: (w, was) => !!w.dots && w.dots !== was.dots, rest: true },
      { text: 'Press “Cut along the loop”.', target: [id('dots-use'), id('section-model-cut'), id('side-cut')], done: (w) => w.parts > 1 || (!w.dots && w.cutReady) },
      { text: 'Press “Cut here”.', target: [id('model-cut-go'), id('section-model-cut'), id('side-cut')], done: (w) => w.parts > 1 },
    ],
    end: 'The model is cut along the line you moved. On your own model, “Draw dots” starts a line like this one.',
  },
];
export const lessonOf = (lessonId: string): Lesson | undefined => LESSONS.find((l) => l.id === lessonId);

/** The step to do now: past every step that has been done, one after the other. As many as there are steps: finished. */
export function stepNow(lesson: Lesson, step: number, now: World, was: World, /** Nothing has changed for a moment. */ still: boolean): number {
  for (; step < lesson.steps.length; step++) {
    const s = lesson.steps[step]!;
    if (!s.done(now, was) || (s.rest && !still)) break;
  }
  return step;
}

/** An earlier step that has come undone, such as a page that was closed again: the last one whose control is there. */
export function stepBack(lesson: Lesson, step: number, now: World, was: World, there: (t: Target) => boolean): number | null {
  for (let i = step - 1; i >= 0; i--) {
    const s = lesson.steps[i]!;
    if (!s.done(now, was) && s.target.some(there)) return i;
  }
  return null;
}

/** The lesson to offer next: the first one after it that has not been done, or else before it. */
export function lessonAfter(lessonId: string, done: readonly string[]): Lesson | undefined {
  const at = LESSONS.findIndex((l) => l.id === lessonId);
  return [...LESSONS.slice(at + 1), ...LESSONS.slice(0, at)].find((l) => !done.includes(l.id));
}
